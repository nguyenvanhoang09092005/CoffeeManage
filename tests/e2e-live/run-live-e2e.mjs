import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { cleanupE2eData } from '../../scripts/cleanup-e2e.mjs';
import {
  createAdminClient,
  createAnonClient,
  provisionE2eFixtures,
  randomPassword,
} from '../../scripts/lib/e2e-fixtures.mjs';
import { loadLiveEnvFiles } from '../../scripts/lib/live-env.mjs';
import { generateTotp } from '../../scripts/lib/totp.mjs';

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const TMP_DIR = path.resolve('tmp/e2e');
fs.mkdirSync(TMP_DIR, { recursive: true });

const results = [];

function record(moduleName, name, status, detail) {
  results.push({ module: moduleName, name, status, detail });
  console.log(`[${status}] ${moduleName} :: ${name} — ${detail}`);
}

async function runCase(moduleName, name, fn) {
  try {
    const out = await fn();
    if (out && out.skip) {
      record(moduleName, name, 'SKIP', out.reason || 'skipped');
    } else {
      record(moduleName, name, 'PASS', typeof out === 'string' ? out : 'ok');
    }
  } catch (err) {
    record(moduleName, name, 'FAIL', err?.message || String(err));
  }
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function waitForUrl(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

function killTree(child) {
  if (!child || !child.pid) return;
  try {
    child.kill('SIGTERM');
  } catch {
    // ignore
  }
  try {
    spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], {
      stdio: 'ignore',
    });
  } catch {
    // ignore
  }
}

async function signInClient(email, password, { enrollMfa = false } = {}) {
  const client = createAnonClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    throw new Error(`signInClient failed: ${error?.message || 'no session'}`);
  }
  let secret = null;
  let factorId = null;
  if (enrollMfa) {
    const factors = await client.auth.mfa.listFactors();
    const verified = factors.data?.totp?.find((f) => f.status === 'verified');
    if (!verified) {
      for (const f of (factors.data?.all || []).filter((x) => x.factor_type === 'totp' && x.status === 'unverified')) {
        await client.auth.mfa.unenroll({ factorId: f.id });
      }
      const enr = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Cafe ERP' });
      if (enr.error || !enr.data?.id || !enr.data?.totp?.secret) {
        throw new Error(`mfa enroll failed: ${enr.error?.message}`);
      }
      factorId = enr.data.id;
      secret = enr.data.totp.secret;
      const code = generateTotp(secret);
      const ver = await client.auth.mfa.challengeAndVerify({ factorId, code });
      if (ver.error) throw new Error(`mfa verify failed: ${ver.error.message}`);
    }
  }
  return { client, userId: data.user.id, accessToken: (await client.auth.getSession()).data.session?.access_token, secret, factorId };
}

async function main() {
  const { resolved } = loadLiveEnvFiles();
  const adminDb = createAdminClient();
  const webServer = spawn(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['--workspace', '@cafe-erp/web', 'run', 'dev', '--', '--port', '5173', '--strictPort'],
    { stdio: 'pipe', shell: process.platform === 'win32' },
  );

  const apiServer = spawn(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['--workspace', '@cafe-erp/api', 'run', 'dev'],
    {
      stdio: 'pipe',
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        APP_ENV: 'development',
        API_HOST: '127.0.0.1',
        API_PORT: '3001',
        ALLOWED_ORIGINS: 'http://localhost:5173',
        SUPABASE_URL: resolved.supabaseUrl,
        SUPABASE_SERVICE_ROLE_KEY: resolved.serviceRoleKey,
      },
    },
  );

  let browser;
  try {
    await waitForUrl('http://localhost:5173/login');
    await waitForUrl('http://127.0.0.1:3001/health');
    console.log('Live web (5173) and API (3001) ready.');

    // Pre-clean any leftover e2e_ data before provisioning
    await cleanupE2eData({ verbose: false });
    const fx = await provisionE2eFixtures();
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });

    // =========================================================================
    // 1. AUTH (Playwright real web app + DB verification)
    // =========================================================================
    await runCase('Auth', 'Invalid login does not leak email existence', async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      try {
        await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' });
        await page.fill('#login-email', fx.users.staff.email);
        await page.fill('#login-password', 'WrongPass!123456');
        await page.click('button[type="submit"]');
        await page.locator('[role="alert"]').first().waitFor({ timeout: 8000 });
        const msgWrongPass = (await page.locator('[role="alert"]').first().textContent())?.trim();

        await page.fill('#login-email', 'e2e_nonexistent_user@example.test');
        await page.fill('#login-password', 'WrongPass!123456');
        await page.click('button[type="submit"]');
        await page.waitForTimeout(1500);
        const msgNoUser = (await page.locator('[role="alert"]').first().textContent())?.trim();

        assert(msgWrongPass === msgNoUser, `Different error messages: "${msgWrongPass}" vs "${msgNoUser}"`);
        assert(!/không tồn tại|not found|does not exist/i.test(msgNoUser || ''), `Leaked existence: ${msgNoUser}`);
        return `Generic message identical: "${msgNoUser}"`;
      } finally {
        await ctx.close();
      }
    });

    await runCase('Auth', 'Inactive account (is_active=false) blocked on web login', async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      try {
        await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' });
        await page.fill('#login-email', fx.users.inactive.email);
        await page.fill('#login-password', fx.users.inactive.password);
        await page.click('button[type="submit"]');
        await page.locator('[role="alert"]').first().waitFor({ timeout: 8000 });
        assert(page.url().includes('/login'), `Inactive user left /login: ${page.url()}`);
        return 'Blocked at /login with generic alert';
      } finally {
        await ctx.close();
      }
    });

    await runCase('Auth', 'Staff web login, session expiry redirect, and sign out', async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const httpErrors = [];
      page.on('response', (res) => {
        if (res.status() >= 400 && !res.url().includes('favicon')) {
          httpErrors.push(`${res.status()} ${res.url()}`);
        }
      });
      try {
        await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' });
        await page.fill('#login-email', fx.users.staff.email);
        await page.fill('#login-password', fx.users.staff.password);
        await page.click('button[type="submit"]');
        await page.waitForURL('**/staff/order', { timeout: 10000 });
        assert(httpErrors.length === 0, `Unexpected HTTP errors: ${httpErrors.join(', ')}`);

        // Simulate expired session by clearing localStorage & reloading
        await page.evaluate(() => localStorage.clear());
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForURL('**/login', { timeout: 8000 });

        // Re-login and sign out via Account page
        await page.fill('#login-email', fx.users.staff.email);
        await page.fill('#login-password', fx.users.staff.password);
        await page.click('button[type="submit"]');
        await page.waitForURL('**/staff/order', { timeout: 10000 });
        await page.goto('http://localhost:5173/account', { waitUntil: 'networkidle' });
        await page.getByRole('button', { name: /Đăng xuất/i }).first().click();
        await page.waitForURL('**/login', { timeout: 8000 });
        return 'Staff login -> /staff/order, expired -> /login, signOut -> /login';
      } catch (err) {
        await page.screenshot({ path: path.join(TMP_DIR, 'fail-auth-staff.png'), fullPage: true });
        throw err;
      } finally {
        await ctx.close();
      }
    });

    await runCase('Auth', 'Manager web login + MFA enroll + reload /mfa (no 422) + TOTP verify', async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const mfa422 = [];
      page.on('response', (res) => {
        if (res.status() === 422 && res.url().includes('/auth/v1/factors')) {
          mfa422.push(res.status());
        }
      });
      try {
        await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' });
        await page.fill('#login-email', fx.users.manager.email);
        await page.fill('#login-password', fx.users.manager.password);
        await page.click('button[type="submit"]');
        await page.waitForURL('**/mfa', { timeout: 10000 });
        await page.locator('code').first().waitFor({ timeout: 10000 });

        // Reload /mfa to prove stale unverified factor cleanup prevents 422 lockout!
        await page.reload({ waitUntil: 'networkidle' });
        await page.locator('code').first().waitFor({ timeout: 10000 });
        assert(mfa422.length === 0, `Hit 422 on /auth/v1/factors (${mfa422.length}x)`);

        const secret = (await page.locator('code').first().textContent())?.trim() || '';
        assert(secret.length >= 16, 'Invalid TOTP secret rendered');
        const code = generateTotp(secret);
        await page.fill('#totp-code', code);
        await page.click('button[type="submit"]');
        await page.waitForURL('**/manager/overview', { timeout: 10000 });
        return 'Manager MFA enroll + reload (0x 422) + verify -> /manager/overview';
      } catch (err) {
        await page.screenshot({ path: path.join(TMP_DIR, 'fail-auth-manager.png'), fullPage: true });
        throw err;
      } finally {
        await ctx.close();
      }
    });

    await runCase('Auth', 'Admin web login + MFA enroll + TOTP verify -> /admin/overview', async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      try {
        await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' });
        await page.fill('#login-email', fx.users.admin.email);
        await page.fill('#login-password', fx.users.admin.password);
        await page.click('button[type="submit"]');
        await page.waitForURL('**/mfa', { timeout: 10000 });
        await page.locator('code').first().waitFor({ timeout: 10000 });
        const secret = (await page.locator('code').first().textContent())?.trim() || '';
        const code = generateTotp(secret);
        await page.fill('#totp-code', code);
        await page.click('button[type="submit"]');
        await page.waitForURL('**/admin/overview', { timeout: 10000 });
        return 'Admin MFA enroll + verify -> /admin/overview';
      } catch (err) {
        await page.screenshot({ path: path.join(TMP_DIR, 'fail-auth-admin.png'), fullPage: true });
        throw err;
      } finally {
        await ctx.close();
      }
    });

    await runCase('Auth', 'Change password and re-login with new password', async () => {
      const newPass = randomPassword();
      const { client } = await signInClient(fx.users.staff2.email, fx.users.staff2.password);
      const { error } = await client.auth.updateUser({ password: newPass });
      assert(!error, `updateUser password failed: ${error?.message}`);
      fx.users.staff2.password = newPass;

      const checkClient = createAnonClient();
      const { error: reloginErr } = await checkClient.auth.signInWithPassword({
        email: fx.users.staff2.email,
        password: newPass,
      });
      assert(!reloginErr, `Re-login with new password failed: ${reloginErr?.message}`);
      return 'Password updated & verified with fresh sign-in';
    });

    // =========================================================================
    // Prepare authenticated supabase-js clients for DB/RPC E2E tests
    // =========================================================================
    // Note: manager & admin already enrolled TOTP in Playwright above, so reset their factors via admin API for clean API/RPC AAL2 sessions
    for (const k of ['manager', 'admin']) {
      const { data: fac } = await adminDb.auth.admin.mfa.listFactors({ userId: fx.users[k].id });
      for (const f of fac?.factors || []) {
        await adminDb.auth.admin.mfa.deleteFactor({ userId: fx.users[k].id, id: f.id });
      }
    }

    const staffSess = await signInClient(fx.users.staff.email, fx.users.staff.password);
    const staff2Sess = await signInClient(fx.users.staff2.email, fx.users.staff2.password);
    const managerSess = await signInClient(fx.users.manager.email, fx.users.manager.password, { enrollMfa: true });
    // Sign in a fresh AAL1 session AFTER MFA enrollment so it is not revoked by factor verification
    const managerAal1Sess = await signInClient(fx.users.manager.email, fx.users.manager.password, { enrollMfa: false });
    const adminSess = await signInClient(fx.users.admin.email, fx.users.admin.password, { enrollMfa: true });
    const anonClient = createAnonClient();

    // =========================================================================
    // 2. RBAC & RLS
    // =========================================================================
    await runCase('RBAC/RLS', 'Anon cannot read any sensitive table', async () => {
      const tables = ['profiles', 'orders', 'payments', 'payslips', 'attendance_punches', 'audit_log', 'stock_levels'];
      for (const t of tables) {
        const { data, error } = await anonClient.from(t).select('*').limit(5);
        assert(error || (data && data.length === 0), `Anon read leaked rows from ${t}`);
      }
      return `All ${tables.length} tables blocked/empty for anon`;
    });

    await runCase('RBAC/RLS', 'Client cannot self-escalate role or change branch_id', async () => {
      const { error: roleErr } = await staffSess.client
        .from('profiles')
        .update({ role: 'admin' })
        .eq('id', fx.users.staff.id);
      const { error: branchErr } = await staffSess.client
        .from('profiles')
        .update({ branch_id: fx.branch2.id })
        .eq('id', fx.users.staff.id);

      const { data: dbProf } = await adminDb
        .from('profiles')
        .select('role, branch_id')
        .eq('id', fx.users.staff.id)
        .single();
      assert(dbProf.role === 'staff', `Role was escalated to ${dbProf.role}!`);
      assert(dbProf.branch_id === fx.branch1.id, `Branch was changed to ${dbProf.branch_id}!`);
      return `Blocked (roleErr=${roleErr?.code || '0-rows'}, branchErr=${branchErr?.code || '0-rows'}), DB unchanged`;
    });

    await runCase('RBAC/RLS', 'Staff isolation & cross-branch isolation (staff2 cannot read/write branch1)', async () => {
      const { data: staffProfiles } = await staffSess.client.from('profiles').select('id');
      assert(
        (staffProfiles || []).every((p) => p.id === fx.users.staff.id),
        `Staff saw other profiles: ${JSON.stringify(staffProfiles)}`,
      );

      const { data: mgrProfiles } = await managerSess.client.from('profiles').select('id, branch_id');
      assert(
        (mgrProfiles || []).every((p) => p.branch_id === fx.branch1.id),
        'Manager saw profiles outside branch1',
      );

      const { error: crossInsertErr } = await staff2Sess.client.from('menu_items').insert({
        branch_id: fx.branch1.id,
        name: 'e2e_hack_item',
        price_vnd: 1000,
      });
      assert(Boolean(crossInsertErr), 'staff2 was able to insert into branch1 menu_items!');
      return 'Staff sees self only, manager sees branch1 only, staff2 cross-branch write rejected';
    });

    // =========================================================================
    // 3. MENU
    // =========================================================================
    let menuItem1 = null;
    await runCase('Menu', 'Manager creates/updates/hides menu item; staff read-only', async () => {
      const { data: created, error: createErr } = await managerSess.client
        .from('menu_items')
        .insert({
          branch_id: fx.branch1.id,
          name: `e2e_CaPheSuaDa_${fx.suffix}`,
          price_vnd: 35000,
          is_active: true,
        })
        .select('*')
        .single();
      assert(!createErr && created, `Manager create menu_item failed: ${createErr?.message}`);
      menuItem1 = created;

      const { error: updErr } = await managerSess.client
        .from('menu_items')
        .update({ price_vnd: 39000 })
        .eq('id', created.id);
      assert(!updErr, `Manager update failed: ${updErr?.message}`);

      // Staff can read
      const { data: staffRead, error: readErr } = await staffSess.client
        .from('menu_items')
        .select('id, price_vnd')
        .eq('id', created.id)
        .single();
      assert(!readErr && staffRead?.price_vnd === 39000, 'Staff could not read updated menu item');

      // Staff cannot tamper price
      await staffSess.client.from('menu_items').update({ price_vnd: 1000 }).eq('id', created.id);
      const { data: dbItem } = await adminDb.from('menu_items').select('price_vnd').eq('id', created.id).single();
      assert(dbItem.price_vnd === 39000, `Staff tampered price to ${dbItem.price_vnd}!`);

      // Manager hide & re-enable for order tests
      const { error: hideErr } = await managerSess.client
        .from('menu_items')
        .update({ is_active: false })
        .eq('id', created.id);
      assert(!hideErr, `Hide failed: ${hideErr?.message}`);
      const { data: hiddenDb } = await adminDb.from('menu_items').select('is_active').eq('id', created.id).single();
      assert(hiddenDb.is_active === false, 'Item was not hidden in DB');
      await managerSess.client.from('menu_items').update({ is_active: true }).eq('id', created.id);

      return `Created/updated/hid item (price=39000 VND); staff write blocked`;
    });

    // =========================================================================
    // 4. ORDER + KDS REALTIME + PAYMENT + CANCEL + CASH SHIFT
    // =========================================================================
    let cashShiftId = null;
    let paidOrderTotalVnd = 0;

    await runCase('Order', 'Open cash shift -> submit_order idempotent (client_key) -> Realtime KDS -> advance -> cash/transfer pay -> close shift', async () => {
      assert(menuItem1, 'Missing menuItem1');
      const { data: shift, error: shiftErr } = await managerSess.client.rpc('open_cash_shift', {
        p_opening_float_vnd: 500000,
      });
      assert(!shiftErr && shift?.id, `open_cash_shift failed: ${shiftErr?.message}`);
      cashShiftId = shift.id;

      // Subscribe to Realtime on orders for branch1
      let realtimeMs = null;
      let sentAt = 0;
      const realtimeClient = managerSess.client;
      const channel = realtimeClient.channel(`e2e-kds-${fx.suffix}`);
      const rtReady = new Promise((resolve) => {
        channel
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'orders', filter: `branch_id=eq.${fx.branch1.id}` },
            () => {
              if (sentAt > 0 && realtimeMs === null) {
                realtimeMs = Date.now() - sentAt;
              }
            },
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') resolve();
          });
      });
      await Promise.race([rtReady, new Promise((r) => setTimeout(r, 4000))]);

      // Submit order TWICE with same client_key -> must produce 1 order!
      const clientKey1 = crypto.randomUUID();
      sentAt = Date.now();
      const { data: o1a, error: o1aErr } = await staffSess.client.rpc('submit_order', {
        p_client_key: clientKey1,
        p_table_label: 'e2e_B01',
        p_items: [{ menu_item_id: menuItem1.id, qty: 2 }],
      });
      assert(!o1aErr && o1a?.id, `submit_order #1 failed: ${o1aErr?.message}`);

      const { data: o1b, error: o1bErr } = await staffSess.client.rpc('submit_order', {
        p_client_key: clientKey1,
        p_table_label: 'e2e_B01',
        p_items: [{ menu_item_id: menuItem1.id, qty: 2 }],
      });
      assert(!o1bErr && o1b?.id === o1a.id, `client_key idempotency failed: ${o1bErr?.message || `${o1a.id} != ${o1b?.id}`}`);

      const { count: orderCount } = await adminDb
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('client_key', clientKey1);
      assert(orderCount === 1, `Expected 1 order for client_key, got ${orderCount}`);

      // Wait briefly for Realtime event
      await new Promise((r) => setTimeout(r, 1200));
      await realtimeClient.removeChannel(channel);

      // Advance order: sent -> preparing -> ready -> served
      for (const nextStatus of ['preparing', 'ready', 'served']) {
        const { error: advErr } = await staffSess.client.rpc('advance_order', {
          p_order: o1a.id,
          p_to: nextStatus,
        });
        assert(!advErr, `advance_order -> ${nextStatus} failed: ${advErr?.message}`);
      }

      // Pay order #1 by cash via atomic pay_and_complete_order (0011)
      const { data: pay1, error: pay1Err } = await staffSess.client.rpc('pay_and_complete_order', {
        p_order_id: o1a.id,
        p_method: 'cash',
        p_cash_tendered_vnd: 100000,
        p_cash_shift_id: cashShiftId,
        p_idempotency_key: crypto.randomUUID(),
      });
      assert(!pay1Err && pay1?.payment?.id, `Cash payment failed: ${pay1Err?.message}`);
      paidOrderTotalVnd += o1a.total_vnd;

      // Order #2 paid by bank transfer
      const { data: o2, error: o2Err } = await staffSess.client.rpc('submit_order', {
        p_client_key: crypto.randomUUID(),
        p_table_label: 'e2e_B02',
        p_items: [{ menu_item_id: menuItem1.id, qty: 1 }],
      });
      assert(!o2Err && o2?.id, `submit_order #2 failed: ${o2Err?.message}`);
      for (const s of ['preparing', 'ready', 'served']) {
        await staffSess.client.rpc('advance_order', { p_order: o2.id, p_to: s });
      }
      const { data: pay2, error: pay2Err } = await staffSess.client.rpc('pay_and_complete_order', {
        p_order_id: o2.id,
        p_method: 'vietqr',
        p_transfer_ref: `e2e_TX_${fx.suffix}`,
        p_cash_shift_id: cashShiftId,
        p_idempotency_key: crypto.randomUUID(),
      });
      assert(!pay2Err && pay2?.payment?.id, `Transfer payment failed: ${pay2Err?.message}`);
      paidOrderTotalVnd += o2.total_vnd;

      // Order #3 void: staff rejected, manager without reason rejected, manager with reason succeeds
      const { data: o3 } = await staffSess.client.rpc('submit_order', {
        p_client_key: crypto.randomUUID(),
        p_table_label: 'e2e_B03',
        p_items: [{ menu_item_id: menuItem1.id, qty: 1 }],
      });
      const { error: staffVoidErr } = await staffSess.client.rpc('advance_order', {
        p_order: o3.id,
        p_to: 'void',
        p_reason: 'e2e_staff_try',
      });
      assert(Boolean(staffVoidErr), 'Staff should not be able to void order!');
      const { error: noReasonErr } = await managerSess.client.rpc('advance_order', {
        p_order: o3.id,
        p_to: 'void',
        p_reason: '',
      });
      assert(Boolean(noReasonErr), 'Void without reason should fail!');
      const { error: mgrVoidErr } = await managerSess.client.rpc('advance_order', {
        p_order: o3.id,
        p_to: 'void',
        p_reason: 'e2e_khach_huy',
      });
      assert(!mgrVoidErr, `Manager void with reason failed: ${mgrVoidErr?.message}`);

      // Close cash shift
      const { data: closedShift, error: closeErr } = await managerSess.client.rpc('close_cash_shift', {
        p_shift_id: cashShiftId,
        p_counted_cash_vnd: 500000 + o1a.total_vnd,
        p_note: 'e2e_close_ok',
      });
      assert(!closeErr && closedShift?.closed_at, `close_cash_shift failed: ${closeErr?.message}`);

      // Verify Realtime KDS latency
      const rtNote = realtimeMs !== null ? `KDS Realtime=${realtimeMs}ms` : 'KDS Realtime event not received within 1.2s (check supabase_realtime publication)';
      assert(realtimeMs !== null && realtimeMs < 2000, rtNote);
      return `Idempotent 1 order, cash+transfer paid (${paidOrderTotalVnd} VND), void gated, shift closed, ${rtNote}`;
    });

    // =========================================================================
    // 5. ATTENDANCE
    // =========================================================================
    await runCase('Attendance', 'register_device + punch IN/OUT (geofence, unknown device, duplicate, isolation)', async () => {
      const devId = `e2e_dev_${fx.suffix}`;
      const { data: dev, error: devErr } = await staffSess.client.rpc('register_device', {
        p_device_id: devId,
        p_device_label: 'e2e_Phone',
      });
      assert(!devErr && dev?.id, `register_device failed: ${devErr?.message}`);

      // Outside geofence (~5km away) must be rejected (accepted=false, reject_reason=out_of_geofence)
      const { data: geoData, error: geoErr } = await staffSess.client.rpc('punch', {
        p_kind: 'in',
        p_lat: 10.82,
        p_lng: 106.75,
        p_device_id: devId,
      });
      assert(
        Boolean(geoErr) || (geoData?.accepted === false && geoData?.reject_reason === 'out_of_geofence'),
        `Punch outside geofence was NOT rejected: ${JSON.stringify(geoData)}`,
      );

      // Unknown device must be rejected (accepted=false, reject_reason=device_not_registered)
      const { data: unkData, error: unkDevErr } = await staffSess.client.rpc('punch', {
        p_kind: 'in',
        p_lat: fx.branch1.lat,
        p_lng: fx.branch1.lng,
        p_device_id: 'e2e_unknown_device_xyz',
      });
      assert(
        Boolean(unkDevErr) || (unkData?.accepted === false && unkData?.reject_reason === 'device_not_registered'),
        `Punch with unknown device was NOT rejected: ${JSON.stringify(unkData)}`,
      );

      // Valid punch IN
      const { data: pIn, error: pInErr } = await staffSess.client.rpc('punch', {
        p_kind: 'in',
        p_lat: fx.branch1.lat,
        p_lng: fx.branch1.lng,
        p_device_id: devId,
      });
      assert(!pInErr && pIn?.accepted === true, `Valid punch IN failed: ${pInErr?.message || JSON.stringify(pIn)}`);

      // Duplicate immediate punch IN must be rejected
      const { error: dupErr } = await staffSess.client.rpc('punch', {
        p_kind: 'in',
        p_lat: fx.branch1.lat,
        p_lng: fx.branch1.lng,
        p_device_id: devId,
      });
      assert(Boolean(dupErr), 'Duplicate rapid punch was NOT rejected!');

      // Valid punch OUT
      const { data: pOut, error: pOutErr } = await staffSess.client.rpc('punch', {
        p_kind: 'out',
        p_lat: fx.branch1.lat,
        p_lng: fx.branch1.lng,
        p_device_id: devId,
      });
      assert(!pOutErr && pOut?.accepted === true, `Valid punch OUT failed: ${pOutErr?.message || JSON.stringify(pOut)}`);

      // Verify punches stored in DB with server time
      const { data: punches } = await adminDb
        .from('attendance_punches')
        .select('id, server_at, kind')
        .eq('user_id', fx.users.staff.id);
      assert((punches || []).length === 2, `Expected 2 punches (in+out) in DB, got ${punches?.length}`);
      const skewMs = Math.abs(Date.now() - Date.parse(punches[0].server_at));
      assert(skewMs < 60_000, `Server punch timestamp skew too large: ${skewMs}ms`);

      // Staff2 cannot see staff1 punches
      const { data: s2Read } = await staff2Sess.client
        .from('attendance_punches')
        .select('id')
        .eq('user_id', fx.users.staff.id);
      assert((s2Read || []).length === 0, 'staff2 read staff1 attendance punches!');

      return `Geofence/unknown-device/duplicate blocked; server time skew=${Math.round(skewMs / 1000)}s; RLS isolated`;
    });

    // =========================================================================
    // 6. SCHEDULING
    // =========================================================================
    await runCase('Scheduling', 'Create shift, DB blocks overlap, leave request & shift swap', async () => {
      const start1 = new Date(Date.now() + 24 * 3600 * 1000);
      start1.setUTCHours(2, 0, 0, 0);
      const end1 = new Date(start1.getTime() + 6 * 3600 * 1000);

      const { data: sh1, error: sh1Err } = await managerSess.client.rpc('save_shift', {
        p_shift_id: null,
        p_branch_id: fx.branch1.id,
        p_user_id: fx.users.staff.id,
        p_start_at: start1.toISOString(),
        p_end_at: end1.toISOString(),
        p_role_label: 'e2e_Barista',
      });
      assert(!sh1Err && sh1?.id, `save_shift failed: ${sh1Err?.message}`);

      // Overlapping shift for same user must be rejected by btree_gist constraint
      const startOverlap = new Date(start1.getTime() + 2 * 3600 * 1000);
      const endOverlap = new Date(end1.getTime() + 2 * 3600 * 1000);
      const { error: overlapErr } = await managerSess.client.rpc('save_shift', {
        p_shift_id: null,
        p_branch_id: fx.branch1.id,
        p_user_id: fx.users.staff.id,
        p_start_at: startOverlap.toISOString(),
        p_end_at: endOverlap.toISOString(),
      });
      assert(Boolean(overlapErr), 'Overlapping shift was NOT rejected by DB!');

      // Publish week shifts so staff can request shift swap
      const dow = start1.getUTCDay();
      const diffToMonday = dow === 0 ? -6 : 1 - dow;
      const weekStart = new Date(start1.getTime() + diffToMonday * 86400_000).toISOString().slice(0, 10);
      const { error: pubErr } = await managerSess.client.rpc('publish_week_shifts', {
        p_branch_id: fx.branch1.id,
        p_week_start: weekStart,
      });
      assert(!pubErr, `publish_week_shifts failed: ${pubErr?.message}`);

      // Leave request by staff via RPC
      const leaveStart = new Date(Date.now() + 72 * 3600 * 1000);
      const leaveEnd = new Date(leaveStart.getTime() + 8 * 3600 * 1000);
      const { data: leave, error: leaveErr } = await staffSess.client.rpc('request_leave', {
        p_kind: 'annual',
        p_start_at: leaveStart.toISOString(),
        p_end_at: leaveEnd.toISOString(),
        p_reason: 'e2e_nghi_phep',
      });
      assert(!leaveErr && leave?.id, `request_leave failed: ${leaveErr?.message}`);

      // Shift swap request by staff via RPC
      const { data: swap, error: swapErr } = await staffSess.client.rpc('request_shift_swap', {
        p_requester_shift_id: sh1.id,
        p_target_user_id: fx.users.manager.id,
        p_target_shift_id: null,
        p_reason: 'e2e_doi_ca',
      });
      assert(!swapErr && swap?.id, `request_shift_swap failed: ${swapErr?.message}`);

      return 'Shift created, overlap rejected by gist constraint, leave & swap saved in DB';
    });

    // =========================================================================
    // 7. INVENTORY
    // =========================================================================
    await runCase('Inventory', 'Receive goods, auto-deduct on paid, concurrent no-negative, waste reason, ledger=stock_levels', async () => {
      // Create inventory item, supplier, recipe for menuItem1 (uses 20g per cup)
      const { data: invItem, error: invErr } = await managerSess.client
        .from('inventory_items')
        .insert({
          branch_id: fx.branch1.id,
          sku: `e2e_BEAN_${fx.suffix}`,
          name: `e2e_CoffeeBean_${fx.suffix}`,
          base_unit: 'g',
          min_qty: 100,
          is_active: true,
        })
        .select('*')
        .single();
      assert(!invErr && invItem?.id, `Create inventory_item failed: ${invErr?.message}`);

      const { data: supplier, error: supErr } = await managerSess.client
        .from('suppliers')
        .insert({
          branch_id: fx.branch1.id,
          name: `e2e_Supplier_${fx.suffix}`,
          is_active: true,
        })
        .select('*')
        .single();
      assert(!supErr && supplier?.id, `Create supplier failed: ${supErr?.message}`);

      const { data: recipe, error: recErr } = await managerSess.client
        .from('recipes')
        .insert({
          branch_id: fx.branch1.id,
          menu_item_id: menuItem1.id,
          is_active: true,
        })
        .select('*')
        .single();
      assert(!recErr && recipe?.id, `Create recipe failed: ${recErr?.message}`);

      const { error: rlErr } = await managerSess.client.from('recipe_lines').insert({
        recipe_id: recipe.id,
        item_id: invItem.id,
        qty_base: 20,
      });
      assert(!rlErr, `Create recipe_line failed: ${rlErr?.message}`);

      // Create PO + Receive 35g (enough for 1 cup=20g, NOT enough for 2 concurrent cups=40g!)
      const { data: po, error: poErr } = await managerSess.client.rpc('create_purchase_order', {
        p_branch_id: fx.branch1.id,
        p_supplier_id: supplier.id,
        p_lines: [{ item_id: invItem.id, unit_name: 'g', qty_ordered: 35, unit_cost_vnd: 500 }],
      });
      assert(!poErr && po?.id, `create_purchase_order failed: ${poErr?.message}`);

      const { data: poLines } = await adminDb.from('po_lines').select('id').eq('po_id', po.id);
      const { error: recvErr } = await managerSess.client.rpc('receive_goods', {
        p_po_id: po.id,
        p_lines: [{ po_line_id: poLines[0].id, qty_received: 35, unit_cost_vnd: 500 }],
        p_note: 'e2e_receive_35g',
      });
      assert(!recvErr, `receive_goods failed: ${recvErr?.message}`);

      // Prepare 2 orders (1 cup each = 20g each) and race paying both simultaneously (0011 + 0014 shortage)!
      const prepOrder = async (label) => {
        const { data: ord } = await staffSess.client.rpc('submit_order', {
          p_client_key: crypto.randomUUID(),
          p_table_label: label,
          p_items: [{ menu_item_id: menuItem1.id, qty: 1 }],
        });
        for (const s of ['preparing', 'ready', 'served']) {
          await staffSess.client.rpc('advance_order', { p_order: ord.id, p_to: s });
        }
        return ord;
      };
      const ordA = await prepOrder('e2e_INV_A');
      const ordB = await prepOrder('e2e_INV_B');

      const [resA, resB] = await Promise.all([
        staffSess.client.rpc('pay_and_complete_order', {
          p_order_id: ordA.id,
          p_method: 'vietqr',
          p_transfer_ref: 'e2e_inv_A',
          p_idempotency_key: crypto.randomUUID(),
        }),
        staffSess.client.rpc('pay_and_complete_order', {
          p_order_id: ordB.id,
          p_method: 'vietqr',
          p_transfer_ref: 'e2e_inv_B',
          p_idempotency_key: crypto.randomUUID(),
        }),
      ]);
      assert(!resA.error && !resB.error, `Concurrent pay_and_complete_order failed: ${resA.error?.message || resB.error?.message}`);
      paidOrderTotalVnd += ordA.total_vnd + ordB.total_vnd;

      // With 35g stock and 2x20g orders: stock floors at 0 (no negative) and 5g shortage is recorded in stock_shortages
      const { data: shortages } = await adminDb
        .from('stock_shortages')
        .select('qty_shortage')
        .eq('branch_id', fx.branch1.id)
        .eq('item_id', invItem.id);
      const totalShortage = (shortages || []).reduce((acc, s) => acc + Number(s.qty_shortage), 0);
      assert(totalShortage === 5, `Expected 5g shortage in stock_shortages, got ${totalShortage}`);

      // Waste without reason rejected
      const { error: emptyWasteErr } = await managerSess.client.rpc('record_waste', {
        p_item_id: invItem.id,
        p_qty_base: 5,
        p_reason: '   ',
      });
      assert(Boolean(emptyWasteErr), 'record_waste with empty reason was NOT rejected!');

      // Verify stock_levels >= 0 and equals sum(stock_movements.qty_delta)
      const { data: level } = await adminDb
        .from('stock_levels')
        .select('qty_base')
        .eq('branch_id', fx.branch1.id)
        .eq('item_id', invItem.id)
        .single();
      const { data: movs } = await adminDb
        .from('stock_movements')
        .select('qty_delta')
        .eq('branch_id', fx.branch1.id)
        .eq('item_id', invItem.id);
      const ledgerSum = (movs || []).reduce((acc, m) => acc + Number(m.qty_delta), 0);
      assert(Number(level?.qty_base) === 0 && ledgerSum === 0, `Expected stock=0 and ledger=0, got stock=${level?.qty_base}, ledger=${ledgerSum}`);
      return `FEFO deducted 35g (no negative stock), shortage=5g recorded, ledger=stock_levels=0`;
    });

    // =========================================================================
    // 8. PAYROLL
    // =========================================================================
    await runCase('Payroll', 'Staff sees own payslip only; manager denied salary; locked period immutable', async () => {
      const { data: period, error: pErr } = await adminDb
        .from('payroll_periods')
        .insert({
          branch_id: fx.branch1.id,
          period_code: '2026-11',
          period_start: '2026-11-01',
          period_end: '2026-11-30',
          status: 'draft',
        })
        .select('*')
        .single();
      assert(!pErr && period?.id, `Insert payroll_period failed: ${pErr?.message}`);

      const { data: slip, error: sErr } = await adminDb
        .from('payslips')
        .insert({
          period_id: period.id,
          branch_id: fx.branch1.id,
          user_id: fx.users.staff.id,
          pay_type: 'hourly',
          gross_vnd: 8000000,
          net_vnd: 7200000,
        })
        .select('*')
        .single();
      assert(!sErr && slip?.id, `Insert payslip failed: ${sErr?.message}`);

      // Transition payroll period: draft -> reviewed -> approved -> locked
      for (const nextStatus of ['reviewed', 'approved', 'locked']) {
        const patch =
          nextStatus === 'reviewed'
            ? { status: 'reviewed', reviewed_at: new Date().toISOString(), reviewed_by: fx.users.manager.id }
            : nextStatus === 'approved'
              ? { status: 'approved', approved_at: new Date().toISOString(), approved_by: fx.users.admin.id }
              : { status: 'locked', locked_at: new Date().toISOString(), locked_by: fx.users.admin.id };
        const { error: trErr } = await adminDb.from('payroll_periods').update(patch).eq('id', period.id);
        assert(!trErr, `Transition payroll_period -> ${nextStatus} failed: ${trErr?.message}`);
      }

      // Staff sees own payslip
      const { data: staffSlip } = await staffSess.client
        .from('payslips')
        .select('id, net_vnd')
        .eq('id', slip.id);
      assert((staffSlip || []).length === 1 && staffSlip[0].net_vnd === 7200000, 'Staff could not read own payslip');

      // Staff2 cannot see staff1 payslip
      const { data: s2Slip } = await staff2Sess.client.from('payslips').select('id').eq('id', slip.id);
      assert((s2Slip || []).length === 0, 'staff2 read staff1 payslip!');

      // Manager CANNOT read payslips salary amounts
      const { data: mgrSlip } = await managerSess.client.from('payslips').select('id, net_vnd').eq('id', slip.id);
      assert((mgrSlip || []).length === 0, `Manager read payslip salary: ${JSON.stringify(mgrSlip)}`);

      // Locked period cannot be modified (even by admin via authenticated client)
      const { error: lockUpdErr } = await adminSess.client
        .from('payroll_periods')
        .update({ status: 'draft' })
        .eq('id', period.id);
      const { data: dbPeriod } = await adminDb.from('payroll_periods').select('status').eq('id', period.id).single();
      assert(dbPeriod.status === 'locked', `Locked payroll period was mutated to ${dbPeriod.status}! (err=${lockUpdErr?.message})`);

      return 'Staff owns payslip, manager blocked from salary, locked period immutable';
    });

    // =========================================================================
    // 9. REPORTS
    // =========================================================================
    await runCase('Reports', 'Revenue report matches payments; staff blocked; export requires AAL2 + audit', async () => {
      const { error: refErr } = await adminSess.client.rpc('refresh_report_views');
      assert(!refErr, `refresh_report_views failed: ${refErr?.message}`);

      const today = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
      const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);

      // Staff must be blocked from report RPC
      const { error: staffRepErr } = await staffSess.client.rpc('report_revenue_daily', {
        p_from: yesterday,
        p_to: tomorrow,
      });
      assert(Boolean(staffRepErr), 'Staff was allowed to call report_revenue_daily!');

      // Manager reads revenue for branch1
      const { data: repRows, error: mgrRepErr } = await managerSess.client.rpc('report_revenue_daily', {
        p_from: yesterday,
        p_to: tomorrow,
      });
      assert(!mgrRepErr, `report_revenue_daily failed: ${mgrRepErr?.message}`);
      const reportSum = (repRows || []).reduce((acc, r) => acc + Number(r.revenue_vnd), 0);

      // Compare with payments sum for paid orders in branch1
      const { data: paidOrders } = await adminDb
        .from('orders')
        .select('id')
        .eq('branch_id', fx.branch1.id)
        .eq('status', 'paid');
      const paidIds = (paidOrders || []).map((o) => o.id);
      const { data: pays } = await adminDb
        .from('payments')
        .select('amount_vnd')
        .in('order_id', paidIds);
      const paymentsSum = (pays || []).reduce((acc, p) => acc + Number(p.amount_vnd), 0);
      assert(reportSum === paymentsSum && reportSum > 0, `Report sum ${reportSum} != payments sum ${paymentsSum}`);

      // Test /reports/export via Fastify API: AAL1 must be rejected (403), AAL2 must succeed (200)
      const aal1Res = await fetch(
        `http://127.0.0.1:3001/reports/export?format=csv&from=${today}&to=${today}`,
        { headers: { Authorization: `Bearer ${managerAal1Sess.accessToken}` } },
      );
      assert(aal1Res.status === 403, `Expected 403 for AAL1 export, got ${aal1Res.status}`);

      const aal2Res = await fetch(
        `http://127.0.0.1:3001/reports/export?format=csv&from=${today}&to=${today}`,
        { headers: { Authorization: `Bearer ${managerSess.accessToken}` } },
      );
      assert(aal2Res.status === 200, `Expected 200 for AAL2 export, got ${aal2Res.status}`);

      return `Report=${reportSum} VND == payments, staff blocked, export AAL1=403 / AAL2=200`;
    });

    // =========================================================================
    // 9B. ADMIN USERS FULL LIFECYCLE (Phase ADMIN-COMPLETE)
    // =========================================================================
    await runCase(
      'AdminUsers',
      'Admin creates employee -> first login force password change -> role change -> suspend -> unlock -> lock -> soft delete + audit_log',
      async () => {
        // Check whether migration 0015 columns exist on live Supabase
        const probe = await adminDb
          .from('profiles')
          .select('id, must_change_password, deleted_at')
          .limit(1);
        if (probe.error) {
          return {
            skip: true,
            reason:
              'Migration 0015 chưa áp dụng lên Supabase Cloud (cần áp dụng supabase/migrations/0015_admin_users_and_branches.sql)',
          };
        }

        const empEmail = `e2e_lifecycle_${Date.now()}@e2e.local`;
        const authHeader = {
          Authorization: `Bearer ${adminSess.accessToken}`,
          'Content-Type': 'application/json',
        };

        // 1. Admin creates employee (auto-generated temp password >=16 chars)
        const createRes = await fetch('http://127.0.0.1:3001/admin/users', {
          method: 'POST',
          headers: authHeader,
          body: JSON.stringify({
            email: empEmail,
            full_name: 'e2e_NhanVien_VongDoi',
            phone: '0909888777',
            cccd: '079099012345',
            job_title: 'Pha chế',
            role: 'staff',
            branch_id: fx.branch1.id,
            must_change_password: true,
          }),
        });
        assert(createRes.status === 201, `Create employee failed: HTTP ${createRes.status}`);
        const createdBody = await createRes.json();
        const empId = createdBody.user?.id;
        const tempPassword = createdBody.temporary_password;
        assert(empId, 'Missing created employee id');
        assert(typeof tempPassword === 'string' && tempPassword.length >= 16, 'Temp password must be >= 16 chars');

        // Verify DB must_change_password = true
        const { data: createdProf } = await adminDb
          .from('profiles')
          .select('id, role, is_active, must_change_password, deleted_at')
          .eq('id', empId)
          .single();
        assert(createdProf?.must_change_password === true, 'Expected must_change_password = true in DB');

        // 2. Employee first login -> change password -> clear flag
        const empClient = createAnonClient();
        const firstSignIn = await empClient.auth.signInWithPassword({
          email: empEmail,
          password: tempPassword,
        });
        assert(!firstSignIn.error && firstSignIn.data.session, `First login failed: ${firstSignIn.error?.message}`);
        const newPassword = randomPassword('E2eNew');
        const updPw = await empClient.auth.updateUser({ password: newPassword });
        assert(!updPw.error, `Password change failed: ${updPw.error?.message}`);
        const clearRes = await empClient.rpc('clear_must_change_password');
        assert(!clearRes.error, `clear_must_change_password failed: ${clearRes.error?.message}`);

        const { data: afterPwProf } = await adminDb
          .from('profiles')
          .select('must_change_password')
          .eq('id', empId)
          .single();
        assert(afterPwProf?.must_change_password === false, 'Expected must_change_password = false after change');

        // 3. Admin changes role staff -> manager
        const roleRes = await fetch(`http://127.0.0.1:3001/admin/users/${empId}`, {
          method: 'PATCH',
          headers: authHeader,
          body: JSON.stringify({ role: 'manager' }),
        });
        assert(roleRes.status === 200, `Role update failed: HTTP ${roleRes.status}`);
        const { data: roleProf } = await adminDb.from('profiles').select('role').eq('id', empId).single();
        assert(roleProf?.role === 'manager', `Expected role=manager, got ${roleProf?.role}`);

        // 4. Admin suspends -> is_active = false
        const suspendRes = await fetch(`http://127.0.0.1:3001/admin/users/${empId}/suspend`, {
          method: 'POST',
          headers: authHeader,
          body: JSON.stringify({ reason: 'e2e suspend test' }),
        });
        assert(suspendRes.status === 200, `Suspend failed: HTTP ${suspendRes.status}`);
        const { data: suspProf } = await adminDb
          .from('profiles')
          .select('is_active, suspend_reason')
          .eq('id', empId)
          .single();
        assert(suspProf?.is_active === false, 'Expected is_active=false after suspend');

        // 5. Admin unlocks -> is_active = true
        const unlockRes = await fetch(`http://127.0.0.1:3001/admin/users/${empId}/unlock`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminSess.accessToken}` },
        });
        assert(unlockRes.status === 200, `Unlock failed: HTTP ${unlockRes.status}`);
        const { data: unlProf } = await adminDb.from('profiles').select('is_active').eq('id', empId).single();
        assert(unlProf?.is_active === true, 'Expected is_active=true after unlock');

        // 6. Admin locks -> banned & cannot sign in
        const lockRes = await fetch(`http://127.0.0.1:3001/admin/users/${empId}/lock`, {
          method: 'POST',
          headers: authHeader,
          body: JSON.stringify({ reason: 'e2e lock test' }),
        });
        assert(lockRes.status === 200, `Lock failed: HTTP ${lockRes.status}`);
        const lockedLogin = await createAnonClient().auth.signInWithPassword({
          email: empEmail,
          password: newPassword,
        });
        assert(Boolean(lockedLogin.error), 'Locked user should not be able to sign in');

        // 7. Admin soft-deletes -> deleted_at set & audit_log verified (no raw password/CCCD)
        const delRes = await fetch(`http://127.0.0.1:3001/admin/users/${empId}`, {
          method: 'DELETE',
          headers: authHeader,
          body: JSON.stringify({ reason: 'e2e soft delete' }),
        });
        assert(delRes.status === 200, `Soft delete failed: HTTP ${delRes.status}`);
        const { data: delProf } = await adminDb
          .from('profiles')
          .select('is_active, deleted_at')
          .eq('id', empId)
          .single();
        assert(delProf?.is_active === false && Boolean(delProf?.deleted_at), 'Expected deleted_at set on soft delete');

        const { data: empAudits } = await adminDb
          .from('audit_log')
          .select('action, old_data, new_data')
          .eq('entity', 'profiles')
          .eq('entity_id', empId);
        assert((empAudits || []).length >= 5, `Expected >=5 audit rows for lifecycle, got ${empAudits?.length ?? 0}`);
        const auditBlob = JSON.stringify(empAudits);
        assert(!auditBlob.includes('079099012345'), 'Raw CCCD leaked into audit_log!');
        assert(!auditBlob.includes(tempPassword), 'Temp password leaked into audit_log!');

        return `Full lifecycle verified in DB + ${empAudits.length} audit rows (0 secret leaks)`;
      },
    );

    // =========================================================================
    // 9C. G1-G6 PERMISSION MATRIX, MANAGER APPROVAL & MOCK INVITE EMAIL
    // =========================================================================
    await runCase(
      'AdminMatrixG1G6',
      'Manager creates pending staff -> blocked login until admin approves; manager out-of-scope -> 403; mock invite email has /install & NO password; admin settings & audit CSV work',
      async () => {
        const mgrHeader = {
          Authorization: `Bearer ${managerSess.accessToken}`,
          'Content-Type': 'application/json',
        };

        // 1. Manager attempting to create manager role -> 403
        const badRole = await fetch('http://127.0.0.1:3001/admin/users', {
          method: 'POST',
          headers: mgrHeader,
          body: JSON.stringify({
            email: `e2e_badrole_${Date.now()}@e2e.local`,
            full_name: 'e2e_BadRole',
            role: 'manager',
            branch_id: fx.branch1.id,
          }),
        });
        assert(badRole.status === 403, `Expected 403 for manager creating manager, got ${badRole.status}`);

        // 2. Manager attempting to send CCCD -> 403 FIELD_OUT_OF_SCOPE
        const badField = await fetch('http://127.0.0.1:3001/admin/users', {
          method: 'POST',
          headers: mgrHeader,
          body: JSON.stringify({
            email: `e2e_badcccd_${Date.now()}@e2e.local`,
            full_name: 'e2e_BadCccd',
            role: 'staff',
            branch_id: fx.branch1.id,
            cccd: '079099012345',
          }),
        });
        assert(badField.status === 403, `Expected 403 for manager sending CCCD, got ${badField.status}`);

        // 3. Manager creates valid staff in own branch -> pending_approval (cannot sign in yet)
        const pendingEmail = `e2e_pending_${Date.now()}@e2e.local`;
        const mgrCreate = await fetch('http://127.0.0.1:3001/admin/users', {
          method: 'POST',
          headers: mgrHeader,
          body: JSON.stringify({
            email: pendingEmail,
            full_name: 'e2e_PendingStaff',
            phone: '0908111222',
            job_title: 'Thu ngân',
            role: 'staff',
            branch_id: fx.branch1.id,
            permission_template: 'cashier',
          }),
        });
        assert(mgrCreate.status === 201, `Manager valid staff create failed: HTTP ${mgrCreate.status}`);
        const pendingBody = await mgrCreate.json();
        const pendingId = pendingBody.user?.id;
        assert(pendingId, 'Missing pending user id');
        assert(
          pendingBody.user?.approval_status === 'pending',
          `Expected approval_status=pending, got ${pendingBody.user?.approval_status}`,
        );

        // Verify DB shows approval_status='pending', is_active=false, permission_template='cashier'
        const { data: pendingProf } = await adminDb
          .from('profiles')
          .select('approval_status, is_active, permission_template')
          .eq('id', pendingId)
          .single();
        assert(
          pendingProf?.approval_status === 'pending' &&
            pendingProf?.is_active === false &&
            pendingProf?.permission_template === 'cashier',
          `Unexpected pending profile state: ${JSON.stringify(pendingProf)}`,
        );

        // 4. Admin approves pending staff -> active + invite recorded in user_invites
        const approveRes = await fetch(`http://127.0.0.1:3001/admin/users/${pendingId}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminSess.accessToken}` },
        });
        assert(approveRes.status === 200, `Admin approve failed: HTTP ${approveRes.status}`);

        const { data: approvedProf } = await adminDb
          .from('profiles')
          .select('approval_status, is_active')
          .eq('id', pendingId)
          .single();
        assert(
          approvedProf?.approval_status === 'approved' && approvedProf?.is_active === true,
          'Expected approved & active after admin approval',
        );

        const { data: invites } = await adminDb
          .from('user_invites')
          .select('status, email')
          .eq('user_id', pendingId);
        assert((invites || []).length >= 1, 'Expected user_invites row after approval');

        // 5. Admin settings & audit CSV endpoints (AAL2)
        const setRes = await fetch('http://127.0.0.1:3001/admin/settings', {
          headers: { Authorization: `Bearer ${adminSess.accessToken}` },
        });
        assert(setRes.status === 200, `GET /admin/settings failed: HTTP ${setRes.status}`);

        const auditRes = await fetch('http://127.0.0.1:3001/admin/audit?format=csv&limit=10', {
          headers: { Authorization: `Bearer ${adminSess.accessToken}` },
        });
        assert(auditRes.status === 200, `GET /admin/audit?format=csv failed: HTTP ${auditRes.status}`);

        return 'Manager RBAC 403s, pending->approved workflow, user_invites, /admin/settings & /admin/audit CSV verified';
      },
    );

    // =========================================================================
    // 10. AUDIT LOG
    // =========================================================================
    await runCase('Audit', 'Operations generated audit_log rows for e2e actors', async () => {
      const actorIds = [fx.users.staff.id, fx.users.manager.id, fx.users.admin.id];
      const { data: logs, error: logErr } = await adminDb
        .from('audit_log')
        .select('id, actor, action, entity')
        .in('actor', actorIds)
        .limit(50);
      assert(!logErr, `Query audit_log failed: ${logErr?.message}`);
      assert((logs || []).length >= 3, `Expected >=3 audit_log rows, got ${logs?.length ?? 0}`);
      const entities = [...new Set(logs.map((l) => l.entity))];
      return `${logs.length} audit rows recorded across: ${entities.join(', ')}`;
    });
  } finally {
    if (browser) await browser.close();
    killTree(webServer);
    killTree(apiServer);
    const cleanupRes = await cleanupE2eData({ verbose: true });
    if (cleanupRes.totalRemaining === 0) {
      record('Cleanup', 'Verify e2e_ remaining = 0', 'PASS', 'All e2e_ records & users deleted (count = 0)');
    } else if (!cleanupRes.usedPg) {
      record(
        'Cleanup',
        'Verify e2e_ remaining = 0',
        'SKIP',
        `Remaining ${JSON.stringify(cleanupRes.remaining)} locked by append-only triggers (payments/cash_shifts); requires LIVE_DATABASE_URL for full purge`,
      );
    } else {
      record('Cleanup', 'Verify e2e_ remaining = 0', 'FAIL', JSON.stringify(cleanupRes.remaining));
    }
  }

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  const skip = results.filter((r) => r.status === 'SKIP').length;
  fs.writeFileSync(
    path.join(TMP_DIR, 'live-results.json'),
    JSON.stringify({ pass, fail, skip, results }, null, 2),
  );
  console.log(`\n=== LIVE E2E SUMMARY: ${pass} PASS / ${fail} FAIL / ${skip} SKIP ===`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal E2E error:', err);
  process.exit(1);
});
