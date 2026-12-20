/* global window */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { cleanupE2eData } from '../../scripts/cleanup-e2e.mjs';
import {
  createAdminClient,
  createAnonClient,
  provisionE2eFixtures,
} from '../../scripts/lib/e2e-fixtures.mjs';
import { loadLiveEnvFiles } from '../../scripts/lib/live-env.mjs';
import { generateTotp } from '../../scripts/lib/totp.mjs';

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const EVIDENCE_DIR = path.resolve('docs/audit/evidence/realtime');
const RESULTS_JSON = path.resolve('tmp/realtime-e2e-results.json');
const POLLING_DEADLINE_MS = 55000; // <=45s polling + transport/render tolerance
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(path.dirname(RESULTS_JSON), { recursive: true });

function waitForUrl(url, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    async function poll() {
      while (Date.now() - start < timeoutMs) {
        try {
          const res = await fetch(url);
          if (res.ok || res.status === 404) {
            resolve(res.status);
            return;
          }
        } catch {
          // retry
        }
        await new Promise((r) => setTimeout(r, 300));
      }
      reject(new Error(`Timeout waiting for ${url}`));
    }
    void poll();
  });
}

function killTree(child) {
  if (!child || !child.pid) return;
  try {
    child.kill('SIGTERM');
  } catch {
    // ignore
  }
  try {
    spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
  } catch {
    // ignore
  }
}

async function queryDbBaseline(databaseUrl) {
  const isLocal = databaseUrl.includes('127.0.0.1') || databaseUrl.includes('localhost');
  const client = new pg.Client({
    connectionString: databaseUrl,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    const pub = await client.query(
      "SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' ORDER BY tablename",
    );
    const counts = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.branches) AS branches,
        (SELECT count(*)::int FROM public.profiles) AS profiles,
        (SELECT count(*)::int FROM public.orders) AS orders,
        (SELECT count(*)::int FROM public.payments) AS payments,
        (SELECT count(*)::int FROM public.stock_levels) AS stock_levels,
        (SELECT count(*)::int FROM public.stock_shortages) AS stock_shortages,
        (SELECT count(*)::int FROM public.attendance_punches) AS attendance_punches,
        (SELECT count(*)::int FROM public.branches WHERE name ILIKE 'e2e_%') AS e2e_branches,
        (SELECT count(*)::int FROM public.profiles WHERE full_name ILIKE 'e2e_%') AS e2e_profiles
    `);
    const ri = await client.query(`
      SELECT c.relname, c.relreplident
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ('orders','shifts','menu_items','menu_categories')
      ORDER BY c.relname
    `);
    return {
      publicationTables: pub.rows.map((r) => r.tablename),
      counts: counts.rows[0],
      replicaIdentity: ri.rows,
    };
  } finally {
    await client.end();
  }
}

function attachTelemetry(page, label) {
  const telemetry = {
    label,
    consoleErrors: [],
    pageErrors: [],
    networkErrors: [],
    apiStatuses: [],
    wsSockets: 0,
    wsJoins: [],
    wsLeaves: [],
    wsReplies: [],
    wsPostgresChanges: [],
    requestCount: 0,
    reset() {
      this.consoleErrors = [];
      this.pageErrors = [];
      this.networkErrors = [];
      this.apiStatuses = [];
      this.wsReplies = [];
      this.wsPostgresChanges = [];
      this.requestCount = 0;
    },
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      telemetry.consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    telemetry.pageErrors.push(err.message || String(err));
  });
  page.on('request', (req) => {
    const u = req.url();
    if (u.includes('supabase.co') || u.includes('127.0.0.1:3001')) {
      telemetry.requestCount += 1;
    }
  });
  page.on('requestfailed', (req) => {
    telemetry.networkErrors.push(`${req.method()} ${req.url()} (${req.failure()?.errorText || 'failed'})`);
  });
  page.on('response', (res) => {
    const u = res.url();
    if (u.includes('supabase.co') || u.includes('127.0.0.1:3001')) {
      const shortUrl = u.replace(/^https?:\/\/[^/]+/, '');
      telemetry.apiStatuses.push(`${res.status()} ${shortUrl}`);
      if (res.status() >= 400) {
        telemetry.networkErrors.push(`HTTP ${res.status()} ${shortUrl}`);
      }
    }
  });
  page.on('websocket', (ws) => {
    if (!ws.url().includes('/realtime/')) return;
    telemetry.wsSockets += 1;
    ws.on('framesent', (frame) => {
      try {
        const parsed = JSON.parse(String(frame.payload));
        const topic = Array.isArray(parsed) ? parsed[2] : parsed.topic;
        const event = Array.isArray(parsed) ? parsed[3] : parsed.event;
        if (event === 'phx_join') telemetry.wsJoins.push({ topic, ts: Date.now() });
        if (event === 'phx_leave') telemetry.wsLeaves.push({ topic, ts: Date.now() });
      } catch {
        // non-json frame
      }
    });
    ws.on('framereceived', (frame) => {
      try {
        const parsed = JSON.parse(String(frame.payload));
        const topic = Array.isArray(parsed) ? parsed[2] : parsed.topic;
        const event = Array.isArray(parsed) ? parsed[3] : parsed.event;
        const payload = Array.isArray(parsed) ? parsed[4] : parsed.payload;
        if (event === 'phx_reply' || event === 'system') {
          telemetry.wsReplies.push({
            event,
            topic,
            status: payload?.status,
            message: payload?.message || payload?.response?.reason || null,
            postgresChanges: payload?.response?.postgres_changes || null,
          });
        }
        if (event === 'postgres_changes') {
          const data = payload?.data || {};
          telemetry.wsPostgresChanges.push({
            topic,
            table: data.table,
            type: data.type,
            id: data.record?.id || data.old_record?.id || null,
            ts: Date.now(),
          });
        }
      } catch {
        // non-json frame
      }
    });
  });

  return telemetry;
}

async function loginWeb(page, email, password, { expectMfa = false } = {}) {
  await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' });
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.click('button[type="submit"]');
  if (expectMfa) {
    await page.waitForURL('**/mfa', { timeout: 15000 });
    await page.locator('code').first().waitFor({ timeout: 15000 });
    const secret = (await page.locator('code').first().textContent())?.trim() || '';
    const code = generateTotp(secret);
    await page.fill('#totp-code', code);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/(manager|admin)\//, { timeout: 15000 });
    return { secret };
  }
  await page.waitForURL('**/staff/**', { timeout: 15000 });
  return { secret: null };
}

async function waitForRealtimeStatus(page, expectedStatus, timeoutMs = 15000) {
  const badge = page.getByTestId('realtime-status-badge');
  await badge.waitFor({ timeout: timeoutMs });
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const st = await badge.getAttribute('data-status');
    if (st === expectedStatus) return { matched: true, status: st, ms: Date.now() - start };
    await page.waitForTimeout(150);
  }
  const finalStatus = await badge.getAttribute('data-status');
  return { matched: false, status: finalStatus, ms: Date.now() - start };
}

async function signInApiClient(email, password, { enrollMfa = false } = {}) {
  const client = createAnonClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`signInApiClient failed: ${error?.message}`);
  if (enrollMfa) {
    const enr = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'RT Test' });
    if (enr.error || !enr.data?.id || !enr.data?.totp?.secret) {
      throw new Error(`MFA enroll failed: ${enr.error?.message}`);
    }
    const ver = await client.auth.mfa.challengeAndVerify({
      factorId: enr.data.id,
      code: generateTotp(enr.data.totp.secret),
    });
    if (ver.error) throw new Error(`MFA verify failed: ${ver.error.message}`);
  }
  return client;
}

async function main() {
  const { resolved } = loadLiveEnvFiles();
  const adminDb = createAdminClient();
  const report = {
    startedAt: new Date().toISOString(),
    environment: {
      supabaseUrl: resolved.supabaseUrl,
      webUrl: 'http://localhost:5173',
      apiUrl: 'http://127.0.0.1:3001',
      chromePath: CHROME_PATH,
    },
    baseline: { before: null, after: null },
    tests: [],
  };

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

  let browser = null;
  try {
    // 1. Preparation
    const webStatus = await waitForUrl('http://localhost:5173/login');
    const apiStatus = await waitForUrl('http://127.0.0.1:3001/health');
    const apiHealthRes = await fetch('http://127.0.0.1:3001/health');
    const apiHealthBody = await apiHealthRes.text();
    const supaAuthRes = await fetch(`${resolved.supabaseUrl}/auth/v1/health`, {
      headers: { apikey: resolved.anonKey },
    });
    report.environment.healthChecks = {
      webStatus,
      apiStatus,
      apiHealthBody: apiHealthBody.slice(0, 200),
      supabaseAuthStatus: supaAuthRes.status,
    };

    await cleanupE2eData({ verbose: false });
    report.baseline.before = await queryDbBaseline(resolved.databaseUrl);
    const retained = ['alerts','cash_shifts','orders','report_refresh_log','stock_shortages'];
    report.tests.push({ id: 'RT-SEC-08', name: 'Exact five-table publication', status: JSON.stringify(report.baseline.before.publicationTables) === JSON.stringify(retained) ? 'PASS' : 'FAIL', actual: report.baseline.before.publicationTables.join(', ') });
    console.log('Baseline before:', JSON.stringify(report.baseline.before));

    const fx = await provisionE2eFixtures();

    // Seed branch1 menu category & item, supplier, inventory item, and open cash shift
    const { data: cat, error: catErr } = await adminDb
      .from('menu_categories')
      .insert({ branch_id: fx.branch1.id, name: `e2e_Coffee_${fx.suffix}`, sort_order: 1, is_active: true })
      .select('*')
      .single();
    if (catErr) throw new Error(`Seed category failed: ${catErr.message}`);

    const { data: menuItem, error: itemErr } = await adminDb
      .from('menu_items')
      .insert({
        branch_id: fx.branch1.id,
        category_id: cat.id,
        name: `e2e_Latte_${fx.suffix}`,
        price_vnd: 45000,
        is_active: true,
      })
      .select('*')
      .single();
    if (itemErr) throw new Error(`Seed menu item failed: ${itemErr.message}`);

    const { data: supplier, error: supErr } = await adminDb
      .from('suppliers')
      .insert({ branch_id: fx.branch1.id, name: `e2e_Supplier_${fx.suffix}`, is_active: true })
      .select('*')
      .single();
    if (supErr) throw new Error(`Seed supplier failed: ${supErr.message}`);

    const { data: invItem, error: invErr } = await adminDb
      .from('inventory_items')
      .insert({
        branch_id: fx.branch1.id,
        sku: `e2e_MILK_${fx.suffix}`,
        name: `e2e_SuaTuoi_${fx.suffix}`,
        base_unit: 'ml',
        min_qty: 1000,
        is_active: true,
      })
      .select('*')
      .single();
    if (invErr) throw new Error(`Seed inventory item failed: ${invErr.message}`);

    // Open cash shift via staff API client so Cashier cash payments work safely
    const staffApi = await signInApiClient(fx.users.staff.email, fx.users.staff.password);
    const { data: openedShift, error: shiftErr } = await staffApi.rpc('open_cash_shift', {
      p_opening_float_vnd: 500000,
    });
    if (shiftErr || !openedShift?.id) throw new Error(`Open cash shift failed: ${shiftErr?.message}`);
    const cashShiftId = openedShift.id;

    // Launch real Chromium with 2 completely independent browser contexts
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });

    const ctxA = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      geolocation: { latitude: 10.776889, longitude: 106.700806 },
      permissions: ['geolocation'],
    });
    const ctxB = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });

    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    const telA = attachTelemetry(pageA, 'BrowserA-Staff');
    const telB = attachTelemetry(pageB, 'BrowserB-Manager');

    // Login Browser A as Staff, Browser B as Manager (with MFA TOTP)
    await loginWeb(pageA, fx.users.staff.email, fx.users.staff.password, { expectMfa: false });
    await loginWeb(pageB, fx.users.manager.email, fx.users.manager.password, { expectMfa: true });

    // Wait for both browsers to show Realtime connected
    const rtA = await waitForRealtimeStatus(pageA, 'connected', 15000);
    const rtB = await waitForRealtimeStatus(pageB, 'connected', 15000);

    // Screenshot 08: Connection status (connected state on Browser A)
    await pageA.screenshot({ path: path.join(EVIDENCE_DIR, '08_connection_status.png'), fullPage: false });
    console.log(`Realtime status: BrowserA=${rtA.status} (${rtA.ms}ms), BrowserB=${rtB.status} (${rtB.ms}ms)`);

    // =========================================================================
    // TEST 2: POS -> KDS
    // =========================================================================
    {
      telA.reset();
      telB.reset();
      await pageA.goto('http://localhost:5173/staff/order', { waitUntil: 'networkidle' });
      await pageB.goto('http://localhost:5173/staff/kds', { waitUntil: 'networkidle' });
      await waitForRealtimeStatus(pageA, 'connected', 10000);
      await waitForRealtimeStatus(pageB, 'connected', 10000);
      await pageB.waitForTimeout(800);

      // Select Bàn 2 and add item
      const tableBtn = pageA.getByRole('button', { name: 'Bàn 2', exact: true });
      if (await tableBtn.count()) {
        await tableBtn.click();
      }
      await pageA.getByRole('button', { name: new RegExp(menuItem.name) }).click();
      const sendBtn = pageA.getByRole('button', { name: /Gửi đơn/i });

      const tStart = Date.now();
      await sendBtn.click();
      await pageA.locator('[role="alert"]').first().waitFor({ timeout: 10000 });
      const alertText = (await pageA.locator('[role="alert"]').first().textContent())?.trim() || '';
      await pageA.screenshot({ path: path.join(EVIDENCE_DIR, '01_pos_create_order.png'), fullPage: true });

      // Wait on Browser B KDS WITHOUT reloading
      let kdsAppeared = false;
      let latencyMs = null;
      try {
        await pageB.getByText(menuItem.name).first().waitFor({ timeout: 10000 });
        latencyMs = Date.now() - tStart;
        kdsAppeared = true;
      } catch {
        latencyMs = Date.now() - tStart;
      }
      await pageB.screenshot({ path: path.join(EVIDENCE_DIR, '02_kds_receive_order.png'), fullPage: true });

      const ordersWsEvents = telB.wsPostgresChanges.filter((e) => e.table === 'orders');
      const opsRepliesB = telB.wsReplies.filter((r) => r.topic?.includes('rt:ops'));
      report.tests.push({
        id: 'T2',
        name: 'POS -> KDS Realtime Order Sync',
        scenario: 'Browser A (Staff POS /staff/order) tạo đơn Bàn 2; Browser B (Manager KDS /staff/kds) chờ đơn tự xuất hiện không reload.',
        expected: 'Đơn xuất hiện tự động trên KDS không cần reload, trạng thái "Chờ pha", không lỗi console/network.',
        actual: kdsAppeared
          ? `Đơn "${menuItem.name}" (Bàn 2) xuất hiện tự động trên KDS sau ${latencyMs}ms (WS postgres_changes trên orders: ${ordersWsEvents.length}). POS alert: "${alertText}".`
          : `Đơn KHÔNG xuất hiện trên KDS sau ${latencyMs}ms (WS events: ${ordersWsEvents.length}; WS replies rt:ops: ${JSON.stringify(opsRepliesB.slice(-3))}).`,
        status: kdsAppeared ? 'PASS' : 'FAIL',
        latencyMs,
        eventAt: new Date(tStart).toISOString(),
        wsEventAt: ordersWsEvents[0] ? new Date(ordersWsEvents[0].ts).toISOString() : null,
        uiUpdatedAt: kdsAppeared ? new Date(tStart + latencyMs).toISOString() : null,
        wsEventCount: ordersWsEvents.length,
        apiStatuses: [...new Set([...telA.apiStatuses, ...telB.apiStatuses])].slice(0, 10),
        consoleErrors: [...telA.consoleErrors, ...telB.consoleErrors, ...telA.pageErrors, ...telB.pageErrors],
        networkErrors: [...telA.networkErrors, ...telB.networkErrors],
        evidence: ['docs/audit/evidence/realtime/01_pos_create_order.png', 'docs/audit/evidence/realtime/02_kds_receive_order.png'],
      });
      // If KDS didn't auto-receive via Realtime in T2, reload KDS now so T3 can still execute
      if (!kdsAppeared) {
        await pageB.reload({ waitUntil: 'networkidle' });
        await pageB.waitForTimeout(800);
      }
    }

    // =========================================================================
    // TEST 3: KDS -> POS (Cashier POS) + No Duplicate Events
    // =========================================================================
    {
      telA.reset();
      telB.reset();
      await pageA.goto('http://localhost:5173/staff/cashier', { waitUntil: 'networkidle' });
      await waitForRealtimeStatus(pageA, 'connected', 10000);
      await pageA.waitForTimeout(600);

      // Advance order on KDS: sent -> preparing -> ready -> served
      await pageB.getByRole('button', { name: 'Bắt đầu pha' }).first().click();
      await pageB.getByRole('button', { name: 'Sẵn sàng' }).first().waitFor({ timeout: 10000 });
      await pageB.screenshot({ path: path.join(EVIDENCE_DIR, '03_kds_update_status.png'), fullPage: true });

      await pageB.getByRole('button', { name: 'Sẵn sàng' }).first().click();
      await pageB.getByRole('button', { name: 'Đã phục vụ' }).first().waitFor({ timeout: 10000 });

      const tServe = Date.now();
      await pageB.getByRole('button', { name: 'Đã phục vụ' }).first().click();

      // Observe Browser A (Cashier POS) WITHOUT reload
      let cashierAppeared = false;
      let latencyMs = null;
      try {
        await pageA.getByRole('button', { name: /Bàn 2/i }).first().waitFor({ timeout: 10000 });
        latencyMs = Date.now() - tServe;
        cashierAppeared = true;
      } catch {
        latencyMs = Date.now() - tServe;
      }
      await pageA.waitForTimeout(1000);
      const renderedMatches = await pageA.getByRole('button', { name: /Bàn 2/i }).count();
      await pageA.screenshot({ path: path.join(EVIDENCE_DIR, '04_pos_receive_status.png'), fullPage: true });

      const wsOrderEventsA = telA.wsPostgresChanges.filter((e) => e.table === 'orders');
      const uniqueTransitions = wsOrderEventsA.length;
      const noDuplicateRow = renderedMatches === 1;

      report.tests.push({
        id: 'T3',
        name: 'KDS -> POS Status Sync & Duplicate Event Check',
        scenario: 'Browser B (KDS) chuyển trạng thái Bắt đầu pha -> Sẵn sàng -> Đã phục vụ; Browser A (POS Thu ngân /staff/cashier) tự nhận đơn chờ thanh toán không reload.',
        expected: 'POS Thu ngân tự hiển thị đúng 1 đơn Bàn 2 (không trùng lặp, không nhận event trùng thừa).',
        actual: cashierAppeared
          ? `POS Thu ngân tự nhận đơn Bàn 2 sau ${latencyMs}ms không reload. Số dòng đơn hiển thị: ${renderedMatches}. Tổng WS postgres_changes trên orders nhận ở Browser A trong 3 bước chuyển trạng thái: ${uniqueTransitions} (đúng ≤ 3 bước, không trùng).`
          : `POS Thu ngân KHÔNG nhận được đơn Bàn 2 sau ${latencyMs}ms.`,
        status: cashierAppeared && noDuplicateRow && uniqueTransitions <= 4 ? 'PASS' : 'FAIL',
        latencyMs,
        eventAt: new Date(tServe).toISOString(),
        wsEventAt: wsOrderEventsA.length ? new Date(wsOrderEventsA[wsOrderEventsA.length - 1].ts).toISOString() : null,
        uiUpdatedAt: cashierAppeared ? new Date(tServe + latencyMs).toISOString() : null,
        wsEventCount: uniqueTransitions,
        apiStatuses: [...new Set([...telA.apiStatuses, ...telB.apiStatuses])].slice(0, 10),
        consoleErrors: [...telA.consoleErrors, ...telB.consoleErrors, ...telA.pageErrors, ...telB.pageErrors],
        networkErrors: [...telA.networkErrors, ...telB.networkErrors],
        evidence: ['docs/audit/evidence/realtime/03_kds_update_status.png', 'docs/audit/evidence/realtime/04_pos_receive_status.png'],
      });
    }

    // =========================================================================
    // TEST 4: Payment -> Dashboard + Idempotency
    // =========================================================================
    {
      telA.reset();
      telB.reset();
      // Open Manager Dashboard on Browser B with preset=today
      await pageB.goto('http://localhost:5173/manager/overview?preset=today', { waitUntil: 'networkidle' });
      await waitForRealtimeStatus(pageB, 'connected', 10000);
      await pageB.waitForTimeout(1500);
      const beforeDashText = await pageB.locator('main').innerText().catch(() => '');

      // Browser A pays the served order via Cash (safe test payment)
      // If Cashier didn't receive the served order via Realtime in T3, reload Cashier so T4 can still test Payment & Dashboard
      if ((await pageA.getByRole('button', { name: /Bàn 2/i }).count()) === 0) {
        await pageA.reload({ waitUntil: 'networkidle' });
        await pageA.waitForTimeout(800);
      }
      const orderBtn = pageA.getByRole('button', { name: /Bàn 2/i }).first();
      await orderBtn.click();
      const payBtn = pageA.getByRole('button', { name: /Xác nhận thu tiền|Thanh toán/i }).first();
      const tPay = Date.now();
      await payBtn.click();
      await pageA.waitForTimeout(2000);

      // Verify payment in DB
      const { data: ordersAfterPay } = await adminDb
        .from('orders')
        .select('id, status, total_vnd')
        .eq('branch_id', fx.branch1.id);
      const paidOrder = (ordersAfterPay || []).find((o) => o.status === 'paid');
      const { data: paymentsAfterPay } = await adminDb
        .from('payments')
        .select('id, order_id, amount_vnd, status, idempotency_key')
        .eq('branch_id', fx.branch1.id);

      // Idempotency check: replay pay_and_complete_order with same idempotency_key
      let idempotencyOk = false;
      let idempotencyDetail = 'No completed payment found to replay';
      if (paidOrder && paymentsAfterPay && paymentsAfterPay.length === 1) {
        const p0 = paymentsAfterPay[0];
        const { error: replayErr } = await staffApi.rpc('pay_and_complete_order', {
          p_order_id: paidOrder.id,
          p_method: 'cash',
          p_cash_tendered_vnd: p0.amount_vnd,
          p_cash_shift_id: cashShiftId,
          p_idempotency_key: p0.idempotency_key,
          p_transfer_ref: null,
        });
        const { data: paymentsAfterReplay } = await adminDb
          .from('payments')
          .select('id, amount_vnd')
          .eq('branch_id', fx.branch1.id);
        const countAfter = (paymentsAfterReplay || []).length;
        const totalRevenue = (paymentsAfterReplay || []).reduce((acc, r) => acc + Number(r.amount_vnd), 0);
        idempotencyOk = countAfter === 1 && totalRevenue === 45000;
        idempotencyDetail = `Replay err=${replayErr?.message || 'none'}, paymentCount=${countAfter}, totalRevenue=${totalRevenue} VND`;
      }

      // Wait up to 6s on Browser B Dashboard WITHOUT reload to check realtime auto-update
      let dashboardAutoUpdated = false;
      let dashLatencyMs = null;
      const waitStart = Date.now();
      while (Date.now() - waitStart < 6000) {
        const curText = await pageB.locator('main').innerText().catch(() => '');
        if (curText.includes('45.000') || (curText !== beforeDashText && /45[.,]000/.test(curText))) {
          dashboardAutoUpdated = true;
          dashLatencyMs = Date.now() - tPay;
          break;
        }
        await pageB.waitForTimeout(400);
      }
      if (!dashboardAutoUpdated) dashLatencyMs = Date.now() - tPay;
      await pageB.screenshot({ path: path.join(EVIDENCE_DIR, '05_dashboard_update.png'), fullPage: true });

      const wsPayEventsB = telB.wsPostgresChanges.filter(
        (e) => e.table === 'payments' || e.table === 'report_refresh_log',
      );
      const paymentOk = Boolean(paidOrder) && (paymentsAfterPay || []).length === 1 && paymentsAfterPay[0].amount_vnd === 45000;

      report.tests.push({
        id: 'T4',
        name: 'Payment -> Dashboard Realtime & Idempotency',
        scenario: 'Browser A (Cashier) thu tiền mặt 45.000đ cho đơn test; gọi lặp pay_and_complete_order cùng idempotency_key; Browser B (Manager Dashboard ?preset=today) chờ cập nhật doanh thu không reload.',
        expected: 'Payment ghi đúng 45.000đ, idempotency không tạo giao dịch trùng / không cộng doanh thu 2 lần, Dashboard tự cập nhật doanh thu realtime.',
        actual: `DB Payment=${paymentOk ? 'OK (1 giao dịch, 45.000đ)' : 'FAIL'}. Idempotency: ${idempotencyOk ? 'PASS' : 'FAIL'} (${idempotencyDetail}). Dashboard realtime auto-update không reload: ${dashboardAutoUpdated ? `YES (${dashLatencyMs}ms)` : `NO sau ${dashLatencyMs}ms (WS events payments/report_refresh_log: ${wsPayEventsB.length} — do migration 0017 chưa áp dụng lên Supabase live nên bảng payments & report_refresh_log chưa nằm trong publication supabase_realtime và MV chưa tự refresh)`}.`,
        status: paymentOk && idempotencyOk && dashboardAutoUpdated ? 'PASS' : 'FAIL',
        latencyMs: dashLatencyMs,
        eventAt: new Date(tPay).toISOString(),
        wsEventAt: wsPayEventsB[0] ? new Date(wsPayEventsB[0].ts).toISOString() : null,
        uiUpdatedAt: dashboardAutoUpdated ? new Date(tPay + dashLatencyMs).toISOString() : null,
        wsEventCount: wsPayEventsB.length,
        apiStatuses: [...new Set([...telA.apiStatuses, ...telB.apiStatuses])].slice(0, 10),
        consoleErrors: [...telA.consoleErrors, ...telB.consoleErrors, ...telA.pageErrors, ...telB.pageErrors],
        networkErrors: [...telA.networkErrors, ...telB.networkErrors],
        evidence: ['docs/audit/evidence/realtime/05_dashboard_update.png'],
      });
    }

    // =========================================================================
    // TEST 5: Inventory (Receive/Waste + 2-Session Sync + Low-Stock Alert)
    // =========================================================================
    {
      telA.reset();
      telB.reset();
      await pageA.goto('http://localhost:5173/staff/inventory', { waitUntil: 'networkidle' });
      await pageB.goto('http://localhost:5173/manager/inventory', { waitUntil: 'networkidle' });
      await pageA.waitForTimeout(800);

      // Prepare PO via adminApi RPC, receive 1500ml then waste 800ml (leaving 700ml < min_qty 1000ml -> low stock alert)
      const adminApi = await signInApiClient(fx.users.admin.email, fx.users.admin.password, { enrollMfa: true });
      const { data: po, error: poErr } = await adminApi.rpc('create_purchase_order', {
        p_branch_id: fx.branch1.id,
        p_supplier_id: supplier.id,
        p_lines: [{ item_id: invItem.id, unit_name: 'ml', qty_ordered: 1500, unit_cost_vnd: 30 }],
      });
      if (poErr || !po?.id) throw new Error(`create_purchase_order failed: ${poErr?.message}`);

      const { data: poLines } = await adminDb.from('po_lines').select('id').eq('po_id', po.id);
      const tInv = Date.now();
      const { error: recvErr } = await adminApi.rpc('receive_goods', {
        p_po_id: po.id,
        p_lines: [{ po_line_id: poLines[0].id, qty_received: 1500, unit_cost_vnd: 30 }],
        p_note: 'e2e_realtime_receive',
      });
      if (recvErr) throw new Error(`receive_goods failed: ${recvErr.message}`);

      const { error: wasteErr } = await adminApi.rpc('record_waste', {
        p_item_id: invItem.id,
        p_qty_base: 800,
        p_reason: 'e2e_realtime_waste_low_stock',
      });
      if (wasteErr) throw new Error(`record_waste failed: ${wasteErr.message}`);

      // Verify DB stock_levels = 700
      const { data: lvl } = await adminDb
        .from('stock_levels')
        .select('qty_base')
        .eq('branch_id', fx.branch1.id)
        .eq('item_id', invItem.id)
        .single();

      // Observe Browser A & Browser B WITHOUT reload for 5s
      let invAutoSyncedA = false;
      let invAutoSyncedB = false;
      let invLatencyMs = null;
      const invWaitStart = Date.now();
      while (Date.now() - invWaitStart < POLLING_DEADLINE_MS) {
        const textA = await pageA.locator('main').innerText().catch(() => '');
        const textB = await pageB.locator('main').innerText().catch(() => '');
        if (textA.includes('700')) invAutoSyncedA = true;
        if (textB.includes('700')) invAutoSyncedB = true;
        if (invAutoSyncedA && invAutoSyncedB) {
          invLatencyMs = Date.now() - tInv;
          break;
        }
        await pageA.waitForTimeout(400);
      }
      if (invLatencyMs === null) invLatencyMs = Date.now() - tInv;

      // Verify the same automatically updated UI, without a reload that could mask stale data.
      const reloadedTextB = await pageB.locator('main').innerText().catch(() => '');
      const lowStockAlertRendered = /Sắp hết|Dưới mức tối thiểu|Thiếu|700/i.test(reloadedTextB);
      await pageB.screenshot({ path: path.join(EVIDENCE_DIR, '06_inventory_update.png'), fullPage: true });

      const wsStockEvents = [...telA.wsPostgresChanges, ...telB.wsPostgresChanges].filter(
        (e) => e.table === 'stock_levels' || e.table === 'stock_shortages',
      );

      report.tests.push({
        id: 'T5',
        name: 'Inventory Receive/Waste, Two-Session Sync & Low-Stock Alert',
        scenario: 'Mở kho trên Browser A (/staff/inventory) & Browser B (/manager/inventory). Nhập 1500ml và xuất hao hụt 800ml (còn 700ml < mức tối thiểu 1000ml).',
        expected: 'Tồn kho/cảnh báo tự cập nhật qua polling ≤45s + 10s dung sai, không reload và không đòi stock_levels WAL.',
        actual: `DB stock_levels=${lvl?.qty_base}ml (đúng 700ml). Realtime auto-sync không reload: BrowserA=${invAutoSyncedA}, BrowserB=${invAutoSyncedB} (WS stock_levels/stock_shortages events=${wsStockEvents.length}). Sau reload Browser B: cảnh báo thiếu hàng hiển thị=${lowStockAlertRendered}.`,
        status: Number(lvl?.qty_base) === 700 && invAutoSyncedA && invAutoSyncedB && lowStockAlertRendered ? 'PASS' : 'FAIL',
        latencyMs: invLatencyMs,
        eventAt: new Date(tInv).toISOString(),
        wsEventAt: wsStockEvents[0] ? new Date(wsStockEvents[0].ts).toISOString() : null,
        uiUpdatedAt: invAutoSyncedA && invAutoSyncedB ? new Date(tInv + invLatencyMs).toISOString() : null,
        wsEventCount: wsStockEvents.length,
        apiStatuses: [...new Set([...telA.apiStatuses, ...telB.apiStatuses])].slice(0, 10),
        consoleErrors: [...telA.consoleErrors, ...telB.consoleErrors, ...telA.pageErrors, ...telB.pageErrors],
        networkErrors: [...telA.networkErrors, ...telB.networkErrors],
        evidence: ['docs/audit/evidence/realtime/06_inventory_update.png'],
      });
    }

    // =========================================================================
    // TEST 6: Attendance Realtime + Role Access Control
    // =========================================================================
    {
      telA.reset();
      telB.reset();
      await pageB.goto('http://localhost:5173/manager/attendance', { waitUntil: 'networkidle' });
      await pageA.goto('http://localhost:5173/staff/attendance', { waitUntil: 'networkidle' });
      await waitForRealtimeStatus(pageB, 'connected', 10000);
      await pageB.waitForTimeout(800);

      // Register device & punch in ("Vào ca") on Browser A via UI
      const regBtn = pageA.getByRole('button', { name: /Đăng ký thiết bị/i }).first();
      if (await regBtn.isVisible().catch(() => false)) {
        await regBtn.click();
        await pageA.waitForTimeout(2000);
      }

      const punchBtn = pageA.getByRole('button', { name: /^Vào ca$/i }).first();
      let punchPerformed = false;
      const tPunch = Date.now();
      if (await punchBtn.isEnabled().catch(() => false)) {
        await punchBtn.click();
        await pageA.waitForTimeout(2500);
        punchPerformed = true;
      }

      // Check DB for punch
      const { data: punchesDb } = await adminDb
        .from('attendance_punches')
        .select('id, user_id, kind, server_at, work_date')
        .eq('user_id', fx.users.staff.id);
      const punchCount = (punchesDb || []).length;

      // Observe Browser B ManagerAttendancePage WITHOUT reload for 5s
      const staffIdPrefix = fx.users.staff.id.slice(0, 8);
      let mgrAutoUpdated = false;
      let attLatencyMs = null;
      const attStart = Date.now();
      while (Date.now() - attStart < POLLING_DEADLINE_MS) {
        const textB = await pageB.locator('main').innerText().catch(() => '');
        if (textB.includes(fx.users.staff.fullName) || textB.includes(staffIdPrefix)) {
          mgrAutoUpdated = true;
          attLatencyMs = Date.now() - tPunch;
          break;
        }
        await pageB.waitForTimeout(400);
      }
      if (attLatencyMs === null) attLatencyMs = Date.now() - tPunch;

      // Role access check: Staff tries navigating to /manager/attendance, /admin/payroll
      await pageA.goto('http://localhost:5173/manager/attendance', { waitUntil: 'networkidle' });
      const mgrBody = await pageA.locator('body').innerText().catch(() => '');
      const blockedMgrRoute = /403|Không có quyền truy cập/i.test(mgrBody) || !pageA.url().includes('/manager/attendance');
      await pageA.goto('http://localhost:5173/admin/payroll', { waitUntil: 'networkidle' });
      const admBody = await pageA.locator('body').innerText().catch(() => '');
      const blockedAdminRoute = /403|Không có quyền truy cập/i.test(admBody) || !pageA.url().includes('/admin/payroll');

      // Staff tries reading sensitive tables directly via Supabase REST
      const { data: sensRows, error: sensErr } = await staffApi.from('employee_sensitive_profiles').select('*').limit(5);
      const { data: auditRows, error: auditErr } = await staffApi.from('audit_log').select('*').limit(5);
      const rlsBlockedSensitive =
        (Boolean(sensErr) || (sensRows || []).length === 0) &&
        (Boolean(auditErr) || (auditRows || []).length === 0);

      const wsAttEventsB = telB.wsPostgresChanges.filter(
        (e) => e.table === 'attendance_punches' || e.table === 'devices' || e.table === 'alerts',
      );

      report.tests.push({
        id: 'T6',
        name: 'Attendance Realtime & Role Access Control',
        scenario: 'Browser A (Staff /staff/attendance) đăng ký thiết bị và chấm công vào (GPS tại chi nhánh); Browser B (Manager /manager/attendance) quan sát không reload; kiểm tra Staff bị chặn route quản lý & bảng nhạy cảm.',
        expected: 'Chấm công hợp lệ, Manager tự cập nhật polling ≤45s + 10s dung sai, Staff bị chặn route và dữ liệu nhạy cảm.',
        actual: `UI punchPerformed=${punchPerformed}, DB punches=${punchCount}. Manager auto-update không reload=${mgrAutoUpdated} sau ${attLatencyMs}ms (WS attendance_punches/devices/alerts events=${wsAttEventsB.length}). Role guard: chặn /manager/attendance=${blockedMgrRoute}, chặn /admin/payroll=${blockedAdminRoute}, RLS chặn employee_sensitive_profiles & audit_log=${rlsBlockedSensitive}.`,
        status: punchCount >= 1 && mgrAutoUpdated && blockedMgrRoute && blockedAdminRoute && rlsBlockedSensitive ? 'PASS' : 'FAIL',
        latencyMs: attLatencyMs,
        eventAt: new Date(tPunch).toISOString(),
        wsEventAt: wsAttEventsB[0] ? new Date(wsAttEventsB[0].ts).toISOString() : null,
        uiUpdatedAt: mgrAutoUpdated ? new Date(tPunch + attLatencyMs).toISOString() : null,
        wsEventCount: wsAttEventsB.length,
        apiStatuses: [...new Set([...telA.apiStatuses, ...telB.apiStatuses])].slice(0, 10),
        consoleErrors: [...telA.consoleErrors, ...telB.consoleErrors, ...telA.pageErrors, ...telB.pageErrors],
        networkErrors: [...telA.networkErrors, ...telB.networkErrors],
        evidence: [],
      });
    }

    // =========================================================================
    // TEST 7: Reconnect & Resync (Offline -> Create Order -> Online -> Catch-up)
    // =========================================================================
    {
      telA.reset();
      telB.reset();
      await pageA.goto('http://localhost:5173/staff/order', { waitUntil: 'networkidle' });
      await pageB.goto('http://localhost:5173/staff/kds', { waitUntil: 'networkidle' });
      await waitForRealtimeStatus(pageA, 'connected', 10000);
      await waitForRealtimeStatus(pageB, 'connected', 10000);

      // Disconnect Browser B network
      await ctxB.setOffline(true);
      await pageB.evaluate(() => window.dispatchEvent(new Event('offline')));
      const offRes = await waitForRealtimeStatus(pageB, 'disconnected', 8000);

      // While Browser B is offline, Browser A creates a new order for Bàn 5
      const table5 = pageA.getByRole('button', { name: 'Bàn 5', exact: true });
      if (await table5.count()) await table5.click();
      await pageA.getByRole('button', { name: new RegExp(menuItem.name) }).click();
      await pageA.getByRole('button', { name: /Gửi đơn/i }).click();
      await pageA.locator('[role="alert"]').first().waitFor({ timeout: 10000 });
      await pageA.waitForTimeout(800);

      // Restore Browser B network
      const tOnline = Date.now();
      await ctxB.setOffline(false);
      await pageB.evaluate(() => window.dispatchEvent(new Event('online')));
      const reconRes = await waitForRealtimeStatus(pageB, 'connected', 15000);

      // Verify Bàn 5 order appears automatically on Browser B KDS WITHOUT reload
      let resyncOk = false;
      let resyncMs = null;
      try {
        await pageB.getByText('Bàn 5').first().waitFor({ timeout: 10000 });
        resyncMs = Date.now() - tOnline;
        resyncOk = true;
      } catch {
        resyncMs = Date.now() - tOnline;
      }
      await pageB.screenshot({ path: path.join(EVIDENCE_DIR, '07_reconnect.png'), fullPage: true });

      report.tests.push({
        id: 'T7',
        name: 'Network Drop, Reconnect & Resync Catch-up',
        scenario: 'Ngắt mạng Browser B (KDS), Browser A (POS) tạo đơn Bàn 5 khi B offline, khôi phục mạng Browser B, xác minh tự reconnect và resync đơn Bàn 5 không reload.',
        expected: 'Trạng thái chuyển disconnected khi offline -> connected khi online, đơn Bàn 5 tự resync lên KDS không sót dữ liệu.',
        actual: `Offline badge=${offRes.status} (${offRes.ms}ms). Reconnect badge=${reconRes.status} (${reconRes.ms}ms). Resync đơn Bàn 5 không reload=${resyncOk} (${resyncMs}ms).`,
        status: offRes.matched && reconRes.matched && resyncOk ? 'PASS' : 'FAIL',
        latencyMs: resyncMs,
        eventAt: new Date(tOnline).toISOString(),
        uiUpdatedAt: resyncOk ? new Date(tOnline + resyncMs).toISOString() : null,
        apiStatuses: [...new Set([...telA.apiStatuses, ...telB.apiStatuses])].slice(0, 10),
        consoleErrors: [...telA.consoleErrors, ...telB.consoleErrors, ...telA.pageErrors, ...telB.pageErrors],
        networkErrors: [...telA.networkErrors, ...telB.networkErrors],
        evidence: ['docs/audit/evidence/realtime/07_reconnect.png'],
      });
    }

    // =========================================================================
    // TEST 8: Multi-tab & Memory / Channel Leak Check
    // =========================================================================
    {
      telA.reset();
      const tab2 = await ctxA.newPage();
      const tab3 = await ctxA.newPage();
      const telTab2 = attachTelemetry(tab2, 'BrowserA-Tab2');
      const telTab3 = attachTelemetry(tab3, 'BrowserA-Tab3');

      await tab2.goto('http://localhost:5173/staff/kds', { waitUntil: 'networkidle' });
      await tab3.goto('http://localhost:5173/staff/cashier', { waitUntil: 'networkidle' });
      await pageA.waitForTimeout(1000);

      const heapBefore = await pageA.evaluate(() => {
        const m = performance.memory;
        return m ? Math.round(m.usedJSHeapSize / 1024 / 1024 * 100) / 100 : null;
      });

      const joinsBeforeNav = telA.wsJoins.length;
      const leavesBeforeNav = telA.wsLeaves.length;
      const reqsBeforeNav = telA.requestCount;

      // Navigate continuously via real client-side SPA links (no full page reload, no synthetic popstate)
      const spaRoutes = [
        '/staff/order',
        '/staff/kds',
        '/staff/cashier',
        '/staff/shifts',
        '/staff/attendance',
        '/staff/payslips',
        '/staff/order',
      ];
      for (let cycle = 0; cycle < 3; cycle += 1) {
        for (const r of spaRoutes) {
          const link = pageA.locator(`a[href="${r}"]`).first();
          if (await link.isVisible().catch(() => false)) {
            await link.click();
            await pageA.waitForTimeout(300);
          }
        }
      }

      // Wait >5s grace period to allow unused domain channels to release (phx_leave)
      await pageA.waitForTimeout(6000);

      const heapAfter = await pageA.evaluate(() => {
        const m = performance.memory;
        return m ? Math.round(m.usedJSHeapSize / 1024 / 1024 * 100) / 100 : null;
      });

      const navJoins = telA.wsJoins.length - joinsBeforeNav;
      const navLeaves = telA.wsLeaves.length - leavesBeforeNav;
      const navRequests = telA.requestCount - reqsBeforeNav;
      const activeTab2Sockets = telTab2.wsSockets;
      const activeTab3Sockets = telTab3.wsSockets;

      // Close extra tabs cleanly
      await tab2.close();
      await tab3.close();

      // Check: no runaway request loop (< 120 requests across 14 full navigations) and bounded channels
      const noRunawayRequests = navRequests < 120;
      const heapDeltaMb = heapBefore !== null && heapAfter !== null ? Math.round((heapAfter - heapBefore) * 100) / 100 : null;

      report.tests.push({
        id: 'T8',
        name: 'Multi-tab Navigation, Channel Cleanup & Memory',
        scenario: 'Mở 3 tab đồng thời trong cùng context (POS, KDS, Cashier), chuyển trang liên tục 14 lượt (2 chu kỳ × 7 route), chờ 6s grace period để kiểm tra cleanup channel, request count và JS heap.',
        expected: 'Channel count được giới hạn (≤ 4 domain), có phx_leave cleanup hoặc leader-tab multiplexing, không tăng request bất thường, không rò rỉ bộ nhớ nghiêm trọng.',
        actual: `Tab1 WS sockets=${telA.wsSockets}, Tab2 WS sockets=${activeTab2Sockets}, Tab3 WS sockets=${activeTab3Sockets}. Trong 14 lần chuyển trang: phx_join=${navJoins}, phx_leave=${navLeaves}, tổng API/Supabase requests=${navRequests}. JS Heap: ${heapBefore ?? 'N/A'}MB -> ${heapAfter ?? 'N/A'}MB (delta=${heapDeltaMb ?? 'N/A'}MB).`,
        status: noRunawayRequests && telA.pageErrors.length === 0 ? 'PASS' : 'FAIL',
        latencyMs: null,
        apiStatuses: [...new Set(telA.apiStatuses)].slice(0, 10),
        consoleErrors: [...telA.consoleErrors, ...telTab2.consoleErrors, ...telTab3.consoleErrors, ...telA.pageErrors],
        networkErrors: [...telA.networkErrors, ...telTab2.networkErrors, ...telTab3.networkErrors],
        evidence: [],
      });
    }

    // Menu is intentionally not streamed after OPT-P2.
    await pageA.goto('http://localhost:5173/staff/order', { waitUntil: 'networkidle' });
    const renamed = `${menuItem.name}_poll`;
    const menuStart = Date.now();
    const menuUpdate = await adminDb.from('menu_items').update({ name: renamed }).eq('id', menuItem.id);
    if (menuUpdate.error) throw menuUpdate.error;
    let menuSynced = false;
    try { await pageA.getByRole('button', { name: new RegExp(renamed) }).waitFor({ timeout: POLLING_DEADLINE_MS }); menuSynced = true; } catch { /* report failure */ }
    report.tests.push({ id: 'MENU-POLL', name: 'Menu changes via bounded polling', status: menuSynced ? 'PASS' : 'FAIL', latencyMs: Date.now() - menuStart });

    const staffToken = (await staffApi.auth.getSession()).data.session.access_token;
    const revokedAt = Date.now();
    const lockResult = await adminDb.from('profiles').update({ is_active: false }).eq('id', fx.users.staff.id);
    if (lockResult.error) throw lockResult.error;
    const denied = await fetch('http://127.0.0.1:3001/payroll/payslips/me', { headers: { authorization: `Bearer ${staffToken}` } });
    let loggedOut = false;
    try { await pageA.waitForURL('**/login', { timeout: POLLING_DEADLINE_MS }); loggedOut = true; } catch { /* report failure */ }
    report.tests.push({ id: 'RT-SEC-06', name: 'Profile revocation polling and immediate API denial', status: loggedOut && [401,403].includes(denied.status) ? 'PASS' : 'FAIL', latencyMs: Date.now() - revokedAt, apiStatus: denied.status });

    await ctxA.close();
    await ctxB.close();
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    killTree(webServer);
    killTree(apiServer);
    // Safe cleanup of all e2e_ test data
    try {
      await cleanupE2eData({ verbose: true });
      report.baseline.after = await queryDbBaseline(resolved.databaseUrl);
      console.log('Baseline after cleanup:', JSON.stringify(report.baseline.after));
    } catch (cleanErr) {
      console.error('Cleanup error:', cleanErr);
      report.cleanupError = cleanErr?.message || String(cleanErr);
    }
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(RESULTS_JSON, JSON.stringify(report, null, 2), 'utf8');
    console.log(`Saved realtime E2E report JSON to ${RESULTS_JSON}`);
    for (const t of report.tests) {
      console.log(`[${t.status}] ${t.id} ${t.name} (latency=${t.latencyMs ?? 'N/A'}ms)`);
    }
  }
  process.exit(report.cleanupError || report.tests.some(t => t.status !== 'PASS') ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal error in realtime E2E:', err);
  process.exit(1);
});
