import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createAdminClient } from '../../scripts/lib/e2e-fixtures.mjs';
import { loadLiveEnvFiles } from '../../scripts/lib/live-env.mjs';
import { generateTotp } from '../../scripts/lib/totp.mjs';

// Opt-in live test: uses existing QA credentials and creates one synthetic employee.
// Never intercept requests, reset the database, or delete employee/audit records.
// The synthetic employee is retained, locked, at the end of a successful run.
const webUrl = process.env.ADMIN_USERS_WEB_URL || 'http://localhost:5173';
const { resolved } = loadLiveEnvFiles();
const apiUrl = resolved.apiUrl;
const credentialsPath = process.env.ADMIN_USERS_QA_CREDENTIALS || 'tmp/qa-credentials.local.json';
const credentials = JSON.parse(fs.readFileSync(credentialsPath, 'utf8'));
assert.match(credentials.users.admin.fullName, /^QA_/);
const chromePath = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(p => fs.existsSync(p));
assert.ok(chromePath, 'Set CHROME_PATH to a Chromium executable');
const db = createAdminClient();
const browser = await chromium.launch({ executablePath: chromePath, headless: true });
const results = [];
const failures = [];
const pageErrors = [];
const apiResponses = [];
let targetId;
const suffix = Date.now().toString(36);
const employeeName = `e2e_hr_network_${suffix}`;
const employeeEmail = `${employeeName}@example.test`;

function record(name) {
  results.push(name);
  console.log(`PASS ${name}`);
}
function safePath(url) {
  return new URL(url).pathname.replace(/[a-f0-9]{8}-[a-f0-9-]{27,}/ig, ':id');
}
async function login(page, user) {
  await page.goto(`${webUrl}/login`, { waitUntil: 'networkidle' });
  await page.fill('#login-email', user.email);
  await page.fill('#login-password', user.password);
  await page.click('button[type="submit"]');
  if (user.totpSecret) {
    await page.waitForURL('**/mfa');
    await page.fill('#totp-code', generateTotp(user.totpSecret));
    await page.click('button[type="submit"]');
  }
  await page.waitForURL(u => !['/login', '/mfa'].includes(u.pathname));
}
async function profile() {
  const { data, error } = await db.from('profiles').select('*').eq('id', targetId).single();
  assert.ifError(error);
  return data;
}
async function waitForDb(check) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await check(await profile())) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.fail('Timed out waiting for persisted employee state');
}

try {
  const preflight = await fetch(`${apiUrl}/admin/users/00000000-0000-4000-8000-000000000001`, {
    method: 'OPTIONS', headers: {
      Origin: webUrl, 'Access-Control-Request-Method': 'PATCH',
      'Access-Control-Request-Headers': 'authorization,content-type',
    },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods'), /PATCH/);
  record('CORS preflight permits PATCH with Authorization and JSON');

  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', message => {
    if (message.type() === 'error') pageErrors.push(message.text());
  });
  page.on('requestfailed', request => {
    if (request.url().startsWith(apiUrl)) failures.push(`${request.method()} ${safePath(request.url())}: ${request.failure()?.errorText}`);
  });
  page.on('response', response => {
    if (response.url().startsWith(apiUrl)) apiResponses.push({ method: response.request().method(), path: safePath(response.url()), status: response.status() });
  });
  await login(page, credentials.users.admin);
  await page.goto(`${webUrl}/admin/users`, { waitUntil: 'networkidle' });
  await page.getByRole('table').waitFor();
  record('employee list loads through real API after admin password + MFA login');

  await page.getByRole('button', { name: 'Thêm nhân viên', exact: true }).click();
  await page.getByLabel('Họ và tên *', { exact: true }).fill(employeeName);
  await page.getByLabel('Email đăng nhập *', { exact: true }).fill(employeeEmail);
  await page.getByLabel(/^Chi nhánh chính/).selectOption(credentials.users.admin.branchId);
  await page.getByLabel('Kích hoạt ngay', { exact: false }).check();
  await page.getByRole('button', { name: 'Tạo nhân viên', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: employeeName });
  await row.waitFor();
  const { data: target, error: targetError } = await db.from('profiles').select('id').eq('full_name', employeeName).single();
  assert.ifError(targetError);
  targetId = target.id;
  record('create employee through UI returns 201 and persists to database');

  async function openDetail() {
    const response = page.waitForResponse(r => r.request().method() === 'GET' && r.url() === `${apiUrl}/admin/users/${targetId}`);
    await page.getByRole('row').filter({ hasText: employeeName }).getByRole('button').first().click();
    const detailResponse = await response;
    assert.equal(detailResponse.status(), 200);
    const detail = (await detailResponse.json()).user;
    assert.equal(detail.id, targetId);
    assert.ok(Array.isArray(detail.audit_history));
    await page.getByLabel('Họ và tên *', { exact: true }).waitFor();
    return detail;
  }
  await openDetail();
  record('open profile and personal information: GET detail 200 with valid schema');

  async function save() {
    const response = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url() === `${apiUrl}/admin/users/${targetId}`);
    const refresh = page.waitForResponse(r => r.request().method() === 'GET' && r.url() === `${apiUrl}/admin/users/${targetId}`);
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    assert.equal((await response).status(), 200);
    assert.equal((await refresh).status(), 200);
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).waitFor({ state: 'visible' });
    assert.equal(await page.getByText('Network error', { exact: true }).count(), 0);
  }
  await page.getByLabel('Chức danh', { exact: true }).fill('E2E HR persisted');
  await page.getByLabel('Địa chỉ', { exact: true }).fill('Synthetic E2E address');
  await page.getByRole('button', { name: 'Cập nhật hợp đồng', exact: true }).click();
  await page.getByLabel('Loại hợp đồng', { exact: true }).selectOption('part_time');
  await page.getByPlaceholder('Mức lương (VND)', { exact: true }).fill('30000');
  await save();
  await waitForDb(p => p.job_title === 'E2E HR persisted' && p.address === 'Synthetic E2E address');
  record('edit and save profile: browser PATCH 200, no Network error, database updated');

  await page.reload({ waitUntil: 'networkidle' });
  const detail = await openDetail();
  assert.equal(await page.getByLabel('Chức danh', { exact: true }).inputValue(), 'E2E HR persisted');
  assert.equal(detail.contract?.base_rate_vnd, 30000);
  const { data: contract, error: contractError } = await db.from('employment_contracts').select('base_rate_vnd').eq('user_id', targetId).single();
  assert.ifError(contractError);
  assert.equal(contract.base_rate_vnd, 30000);
  record('reload preserves profile and contract/pay rate from real database');
  assert.ok(detail.audit_history.some(a => a.action === 'ADMIN_UPDATE_USER_ACCESS'));
  assert.ok(detail.audit_history.some(a => a.action === 'ADMIN_UPDATE_CONTRACT'));
  await page.getByRole('button', { name: /Lịch sử thay đổi/ }).click();
  await page.getByText('Cập nhật hồ sơ / quyền', { exact: true }).first().waitFor();
  await page.getByText('Cập nhật hợp đồng lương', { exact: true }).first().waitFor();
  record('change history renders persisted profile and contract audit events');
  await page.getByRole('button', { name: 'Hồ sơ & Vòng đời', exact: true }).click();

  await page.getByLabel(/^Vai trò/).selectOption('manager');
  await save();
  await waitForDb(p => p.role === 'manager');
  await page.getByLabel(/^Vai trò/).selectOption('staff');
  await save();
  await waitForDb(p => p.role === 'staff');
  record('change permission role staff -> manager -> staff persists through PATCH');

  async function lock() {
    await page.getByRole('button', { name: 'Khóa tài khoản', exact: true }).click();
    const response = page.waitForResponse(r => r.url() === `${apiUrl}/admin/users/${targetId}/lock`);
    await page.getByRole('button', { name: 'Xác nhận thực hiện', exact: true }).click();
    assert.equal((await response).status(), 200);
    await page.getByRole('button', { name: 'Mở khóa / Kích hoạt lại', exact: true }).waitFor();
    await waitForDb(p => !p.is_active && Boolean(p.locked_at));
  }
  await lock();
  const unlockResponse = page.waitForResponse(r => r.url() === `${apiUrl}/admin/users/${targetId}/unlock`);
  await page.getByRole('button', { name: 'Mở khóa / Kích hoạt lại', exact: true }).click();
  assert.equal((await unlockResponse).status(), 200);
  await page.getByRole('button', { name: 'Khóa tài khoản', exact: true }).waitFor();
  await waitForDb(p => p.is_active && !p.locked_at);
  record('lock and unlock work through real authenticated lifecycle endpoints');
  await lock();
  record('synthetic employee retained locked; no employee or audit record deleted');

  await page.reload({ waitUntil: 'networkidle' });
  const finalDetail = await openDetail();
  assert.equal(finalDetail.status, 'locked');
  assert.equal(finalDetail.job_title, 'E2E HR persisted');
  await page.getByRole('button', { name: /Lịch sử thay đổi/ }).click();
  await page.getByText('Khóa tài khoản', { exact: true }).first().waitFor();
  assert.deepEqual(failures, []);
  assert.deepEqual(pageErrors, []);
  assert.ok(apiResponses.some(r => r.method === 'POST' && r.path === '/admin/users' && r.status === 201));
  assert.ok(apiResponses.every(r => r.status < 400));
  record('final reload, browser Network and Console clean');
  const out = path.resolve('tmp/e2e/admin-users-network-result.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ results, apiResponses, failures, pageErrors }, null, 2));
  console.log(`PASS ${results.length} live checks; sanitized results: ${out}`);
} finally {
  await browser.close();
}
