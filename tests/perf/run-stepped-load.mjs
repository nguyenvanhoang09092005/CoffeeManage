/* global process, console, setTimeout, clearTimeout, setInterval, clearInterval, fetch, Buffer, URL, AbortSignal */
/* eslint-disable no-console */
/**
 * Stepped Load Test Runner for CoffeeManage (default 5 -> 10 -> 20 VUs).
 * 50/100 VUs require LOAD_STAGES plus LOAD_ALLOW_HIGH_VUS=1.
 *
 * Simulates all 11 core business workflows safely on an isolated `loadtest_` branch:
 * - Login (rate-capped to avoid GoTrue lockout)
 * - POS & Read Menu (menu_categories + menu_items)
 * - Create Order (rpc/submit_order, no real money payment)
 * - KDS Read Orders (orders + nested order_items + menu_items)
 * - Update Order (rpc/advance_order: open -> in_progress -> ready -> served)
 * - Inventory Read (stock_levels + inventory_items)
 * - Attendance Read (attendance_days + attendance_punches)
 * - Dashboard Read (stock_shortages + alerts + open orders)
 * - Reports Summary (Fastify API GET /reports/summary)
 * - Realtime Event Delivery (concurrent order and table-status Broadcast subscribers)
 * - Floorplan admin saves while the branch is under POS/KDS load
 *
 * Always cleans up all `loadtest_` data in `finally` and verifies 0 leftover rows
 * and 9/9 immutable DB triggers remain enabled.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { loadLiveEnvFiles } from '../../scripts/lib/live-env.mjs';
import { loadStages,claimLoadWindow } from './load-config.mjs';
import { runThunderingHerd } from './run-thundering-herd.mjs';
import { correctedDeliveryLag, measureClockSkew } from './run-realtime-calibration.mjs';

const { Client: PgClient } = pg;

const STAGE_DURATION_MS = Number(process.env.LOAD_STAGE_MS || 60_000);
const COOLDOWN_MS = Number(process.env.LOAD_COOLDOWN_MS || 4_000);
const API_PORT = Number(process.env.LOAD_API_PORT || 3099);
const OUTPUT_JSON = process.env.LOAD_OUTPUT_JSON || '';
const STAGES = loadStages();

const IMMUTABLE_TRIGGERS = [
  'payments_immutable',
  'cash_shifts_immutable_final',
  'stock_movements_immutable',
  'attendance_punches_immutable',
  'audit_log_immutable',
  'invoices_immutable',
  'stocktakes_immutable_final',
  'consents_immutable',
  'report_refresh_log_immutable',
];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function summarizeLatencies(samples) {
  if (samples.length === 0) {
    return { count: 0, min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: Number(sorted[0].toFixed(2)),
    avg: Number((sum / sorted.length).toFixed(2)),
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Spawns the compiled Fastify API in a lightweight telemetry wrapper so we capture
 * real process CPU %, RSS MB, heap MB, and event-loop lag without modifying production code.
 */
async function startInstrumentedApi(port) {
  const wrapperCode = `
    import { monitorEventLoopDelay } from 'node:perf_hooks';
    import { buildApp } from './apps/api/dist/app.js';
    import { parseApiEnv } from './apps/api/dist/config/env.js';
    import { loadApiDotEnv } from './apps/api/dist/config/load-env.js';

    loadApiDotEnv();
    process.env.API_PORT = '${port}';
    process.env.API_HOST = '127.0.0.1';
    const config = parseApiEnv(process.env);
    const app = buildApp(config, { logger: false });
    await app.listen({ host: config.host, port: config.port });
    console.log('API_READY ' + config.port);

    const h = monitorEventLoopDelay({ resolution: 20 });
    h.enable();
    let prevCpu = process.cpuUsage();
    let prevTime = process.hrtime.bigint();

    const timer = setInterval(() => {
      const nowCpu = process.cpuUsage(prevCpu);
      const nowTime = process.hrtime.bigint();
      const elapsedUs = Number(nowTime - prevTime) / 1000;
      const cpuPct = elapsedUs > 0 ? ((nowCpu.user + nowCpu.system) / elapsedUs) * 100 : 0;
      prevCpu = process.cpuUsage();
      prevTime = nowTime;
      const mem = process.memoryUsage();
      const metric = {
        ts: Date.now(),
        cpuPct: Number(cpuPct.toFixed(2)),
        rssMb: Number((mem.rss / 1048576).toFixed(2)),
        heapUsedMb: Number((mem.heapUsed / 1048576).toFixed(2)),
        elLagP95Ms: Number((h.percentile(95) / 1e6).toFixed(2)),
      };
      h.reset();
      console.log('API_METRIC ' + JSON.stringify(metric));
    }, 1000);
    timer.unref();
  `;

  const child = spawn(process.execPath, ['--input-type=module', '-e', wrapperCode], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const metrics = [];
  let readyResolve;
  let readyReject;
  const readyPromise = new Promise((resolve, reject) => {
    readyResolve = resolve;
    readyReject = reject;
  });

  let stdoutBuf = '';
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString('utf8');
    const lines = stdoutBuf.split(/\r?\n/);
    stdoutBuf = lines.pop() || '';
    for (const line of lines) {
      if (line.startsWith('API_READY ')) {
        readyResolve();
      } else if (line.startsWith('API_METRIC ')) {
        try {
          metrics.push(JSON.parse(line.slice('API_METRIC '.length)));
        } catch {
          // ignore malformed metric line
        }
      }
    }
  });

  let stderrOut = '';
  child.stderr.on('data', (chunk) => {
    stderrOut += chunk.toString('utf8');
  });

  child.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      readyReject(new Error(`API process exited with code ${code}: ${stderrOut}`));
    }
  });

  await Promise.race([
    readyPromise,
    sleep(10_000).then(() => {
      throw new Error(`API failed to start within 10s. stderr=${stderrOut}`);
    }),
  ]);

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    getMetricsSince(sinceTs) {
      return metrics.filter((m) => m.ts >= sinceTs);
    },
    async stop() {
      if (!child.killed) {
        child.kill('SIGTERM');
        await sleep(300);
        if (!child.killed) child.kill('SIGKILL');
      }
    },
  };
}

async function queryDbSnapshot(pgClient) {
  const [conns, statDb, pss] = await Promise.all([
    pgClient.query(`
      SELECT
        count(*)::int AS total_connections,
        count(*) FILTER (WHERE state = 'active')::int AS active_connections,
        count(*) FILTER (WHERE state = 'idle in transaction')::int AS idle_in_tx,
        count(*) FILTER (WHERE application_name LIKE 'PostgREST%')::int AS postgrest_conns,
        count(*) FILTER (WHERE application_name LIKE 'realtime%')::int AS realtime_conns,
        count(*) FILTER (WHERE application_name LIKE 'Supavisor%' OR usename = 'pgbouncer')::int AS pooler_conns
      FROM pg_stat_activity
      WHERE datname = current_database()
    `),
    pgClient.query(`
      SELECT
        pg_database_size(current_database())::bigint AS db_size_bytes,
        xact_commit::bigint,
        xact_rollback::bigint,
        blks_hit::bigint,
        blks_read::bigint,
        deadlocks::bigint
      FROM pg_stat_database
      WHERE datname = current_database()
    `),
    pgClient
      .query(`
        SELECT
          queryid::text,
          calls::bigint,
          total_exec_time::double precision AS total_ms,
          mean_exec_time::double precision AS mean_ms,
          max_exec_time::double precision AS max_ms,
          left(regexp_replace(query, '\\s+', ' ', 'g'), 110) AS query_snippet
        FROM pg_stat_statements
        WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND query NOT ILIKE '%pg_stat%'
        ORDER BY total_exec_time DESC
        LIMIT 30
      `)
      .catch(() => ({ rows: [] })),
  ]);

  return {
    ts: Date.now(),
    connections: conns.rows[0],
    db: statDb.rows[0],
    statements: pss.rows,
  };
}

function diffStatements(before, after) {
  const prevMap = new Map(before.map((r) => [r.queryid, r]));
  const deltas = [];
  for (const row of after) {
    const prev = prevMap.get(row.queryid);
    const dCalls = Number(row.calls) - (prev ? Number(prev.calls) : 0);
    const dTotalMs = Number(row.total_ms) - (prev ? Number(prev.total_ms) : 0);
    if (dCalls > 0 && dTotalMs > 0) {
      deltas.push({
        calls: dCalls,
        totalMs: Number(dTotalMs.toFixed(1)),
        meanMs: Number((dTotalMs / dCalls).toFixed(2)),
        maxMs: Number(Number(row.max_ms).toFixed(2)),
        query: row.query_snippet,
      });
    }
  }
  deltas.sort((a, b) => b.totalMs - a.totalMs);
  return deltas.slice(0, 8);
}

async function setupTestFixtures({ admin, supabaseUrl, anonKey, runId, pgClient, onCreated }) {
  const users = {};
  const branchName = `loadtest_branch_${runId}`;
  const { data: branch, error: bErr } = await admin
    .from('branches')
    .insert({
      name: branchName,
      address: 'Loadtest Isolated Branch',
      is_active: true,
      lat: 10.7769, lng: 106.7009, geofence_m: 100,
    })
    .select('id, name')
    .single();
  if (bErr || !branch) throw new Error(`Failed to create test branch: ${bErr?.message}`);
  onCreated({branchId:branch.id,branchName,users});

  const { data: floorZone, error: floorZoneErr } = await admin.from('floor_zones').insert({
    branch_id: branch.id, name: `Loadtest floor ${runId}`, canvas_width: 800, canvas_height: 500, grid_size: 20,
  }).select('id,version,canvas_width,canvas_height,grid_size').single();
  if (floorZoneErr || !floorZone) throw new Error(`Failed to create floorplan test zone: ${floorZoneErr?.message}`);
  const { data: floorTable, error: floorTableErr } = await admin.from('cafe_tables').insert({
    branch_id: branch.id, zone_id: floorZone.id, name: `LT Table ${runId.slice(-6)}`, seats: 4,
    shape: 'square', width: 100, height: 90, pos_x: 80, pos_y: 80, sort_order: 1,
  }).select('id,name,seats,shape,width,height,pos_x,pos_y,rotation,color,badge_label,is_locked,sort_order,version').single();
  if (floorTableErr || !floorTable) throw new Error(`Failed to create floorplan test table: ${floorTableErr?.message}`);

  const { data: cat, error: cErr } = await admin
    .from('menu_categories')
    .insert({
      branch_id: branch.id,
      name: `loadtest_cat_${runId}`,
      sort_order: 1,
      is_active: true,
    })
    .select('id')
    .single();
  if (cErr || !cat) throw new Error(`Failed to create menu category: ${cErr?.message}`);

  const itemsPayload = [
    { name: `loadtest_espresso_${runId}`, price_vnd: 35000 },
    { name: `loadtest_latte_${runId}`, price_vnd: 48000 },
    { name: `loadtest_tra_dao_${runId}`, price_vnd: 42000 },
    { name: `loadtest_coldbrew_${runId}`, price_vnd: 50000 },
    { name: `loadtest_matcha_${runId}`, price_vnd: 52000 },
  ].map((it) => ({
    branch_id: branch.id,
    category_id: cat.id,
    name: it.name,
    price_vnd: it.price_vnd,
    is_active: true,
  }));

  const { data: menuItems, error: mErr } = await admin
    .from('menu_items')
    .insert(itemsPayload)
    .select('id, name, price_vnd');
  if (mErr || !menuItems?.length) throw new Error(`Failed to create menu items: ${mErr?.message}`);

  const { data: invItem, error: iErr } = await admin
    .from('inventory_items')
    .insert({
      branch_id: branch.id,
      name: `loadtest_beans_${runId}`,
      sku: `LT-${runId.slice(-6)}`,
      base_unit: 'g',
      min_qty: 500,
      is_active: true,
    })
    .select('id')
    .single();
  if (iErr || !invItem) throw new Error(`Failed to create inventory item: ${iErr?.message}`);

  const password = `LoadTest!${crypto.randomBytes(6).toString('hex')}9A`;
  for (const role of ['staff', 'manager']) {
    const email = `loadtest_${role}_${runId}@coffeemanage.local`;
    const { data: created, error: uErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (uErr || !created?.user) throw new Error(`Failed to create ${role} user: ${uErr?.message}`);
    const userId = created.user.id;
    users[role]={id:userId,email,password};
    const { error: pErr } = await admin.from('profiles').insert({
      id: userId,
      full_name: `loadtest_${role}_${runId}`,
      role,
      branch_id: branch.id,
      is_active: true,
    });
    if (pErr) throw new Error(`Failed to create ${role} profile: ${pErr.message}`);

    // Sign in to obtain JWT
    const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
    const body = await res.json();
    if (!res.ok || !body.access_token) {
      throw new Error(`Failed to sign in ${role}: HTTP ${res.status}`);
    }
    users[role] = { id: userId, email, password, token: body.access_token };
  }

  await pgClient.query("select app.add_stock_batch($1,$2,10000,4500000,'in',null,null,$3,'loadtest',null,'Synthetic fixture',$4)",[branch.id,invItem.id,runId,users.manager.id]);
  for (const menu of menuItems) {
    const recipe=await admin.from('recipes').insert({branch_id:branch.id,menu_item_id:menu.id}).select('id').single();
    if(recipe.error)throw recipe.error;
    const line=await admin.from('recipe_lines').insert({recipe_id:recipe.data.id,item_id:invItem.id,qty_base:1});if(line.error)throw line.error;
  }
  const shift=await fetch(`${supabaseUrl}/rest/v1/rpc/open_cash_shift`,{method:'POST',headers:{apikey:anonKey,Authorization:`Bearer ${users.staff.token}`,'Content-Type':'application/json'},body:JSON.stringify({p_opening_float_vnd:0})});
  const cash=await shift.json();if(!shift.ok)throw Error('Cannot seed cash shift');

  return {
    branchId: branch.id,
    branchName,
    categoryId: cat.id,
    menuItemIds: menuItems.map((m) => m.id),
    inventoryItemId: invItem.id,
    users,
    cashShiftId:cash.id,
    floorplan: { zoneId: floorZone.id, tableId: floorTable.id, tableName: floorTable.name },
  };
}

async function cleanupTestFixtures({ admin, pgClient, fixtures }) {
  const { branchId, users } = fixtures;
  const userIds = Object.values(users).map((u) => u.id);

  await pgClient.query('BEGIN');
  try {
    await pgClient.query("SET LOCAL session_replication_role = 'replica'");
    let sp = 0;
    const step = async (sql, params) => {
      sp += 1;
      const name = `sp_lt_${sp}`;
      try {
        await pgClient.query(`SAVEPOINT ${name}`);
        await pgClient.query(sql, params);
        await pgClient.query(`RELEASE SAVEPOINT ${name}`);
      } catch (err) {
        await pgClient.query(`ROLLBACK TO SAVEPOINT ${name}`).catch(() => {});
        console.warn(`Cleanup step ${sp} warning:`, err.message);
      }
    };

    // Exact fixture ownership only; never sweep another loadtest run.
    await step('DELETE FROM public.idempotency_keys WHERE actor_id=ANY($1::uuid[])',[userIds]);
    await step('DELETE FROM public.po_lines WHERE po_id IN(SELECT id FROM public.purchase_orders WHERE branch_id=$1)',[branchId]);
    await step('DELETE FROM public.recipe_lines WHERE recipe_id IN(SELECT id FROM public.recipes WHERE branch_id=$1)',[branchId]);
    await step('DELETE FROM public.order_items WHERE order_id IN(SELECT id FROM public.orders WHERE branch_id=$1)',[branchId]);
    await step('DELETE FROM public.audit_log WHERE actor = ANY($1::uuid[]) OR entity_id = $2 OR entity_id IN (SELECT id::text FROM public.floor_decor_items WHERE branch_id=$2 UNION SELECT id::text FROM public.cafe_tables WHERE branch_id=$2 UNION SELECT id::text FROM public.floor_zones WHERE branch_id=$2)', [userIds, branchId]);
    const tables=['invoices','payments','stock_shortages','stock_movements','batches','orders','floor_decor_items','cafe_tables','floor_zones','recipes','menu_items','menu_categories','purchase_orders','suppliers','stock_levels','inventory_items','attendance_punches','attendance_days','attendance_corrections','devices','alerts','cash_shifts','report_refresh_log'];
    for(const table of tables)await step(`DELETE FROM public.${table} WHERE branch_id=$1`,[branchId]);
    await step('DELETE FROM public.report_refresh_windows WHERE scope=$1',[branchId]);
    await step('DELETE FROM public.profiles WHERE id = ANY($1::uuid[])', [userIds]);
    await step('DELETE FROM public.branches WHERE id=$1',[branchId]);
    await pgClient.query('COMMIT');
  } catch (err) {
    await pgClient.query('ROLLBACK').catch(() => {});
    throw err;
  }

  for (const uid of userIds) {
    await admin.auth.admin.deleteUser(uid).catch(() => {});
  }

  // Verify triggers & 0 leftovers
  const trigRes = await pgClient.query(
    `SELECT tgname, tgenabled FROM pg_trigger WHERE tgname = ANY($1::text[]) AND NOT tgisinternal`,
    [IMMUTABLE_TRIGGERS],
  );
  const enabledTriggers = trigRes.rows.filter((r) => r.tgenabled === 'O').length;
  let extraLeftovers=0;
  const scopedTables=(await pgClient.query("select table_name from information_schema.columns where table_schema='public' and column_name='branch_id'")).rows;
  for(const {table_name}of scopedTables)extraLeftovers+=Number((await pgClient.query(`select count(*) n from public."${table_name.replaceAll('"','""')}" where branch_id=$1`,[branchId])).rows[0].n);
  const authLeft=Number((await pgClient.query('select count(*) n from auth.users where id=any($1::uuid[])',[userIds])).rows[0].n);
  const leftoverRes = await pgClient.query(
    `SELECT
       (SELECT count(*)::int FROM public.branches WHERE id = $1) AS branches,
       (SELECT count(*)::int FROM public.orders WHERE branch_id = $1) AS orders,
       (SELECT count(*)::int FROM public.profiles WHERE id = ANY($2::uuid[])) AS profiles`,
    [branchId, userIds],
  );

  return {
    enabledTriggers,
    expectedTriggers: IMMUTABLE_TRIGGERS.length,
    leftover: leftoverRes.rows[0],
    extraLeftovers,authUsers:authLeft,
  };
}

async function openRealtimeSubscribers({ supabaseUrl, anonKey, token, branchId, count, sentOrderTimes, rtStats, clockOffsetMs }) {
  const clients = [];
  const connectResults = { requested: count, connected: 0, failed: 0 };

  const batchSize = 10;
  for (let i = 0; i < count; i += batchSize) {
    const batch = [];
    for (let j = i; j < Math.min(i + batchSize, count); j += 1) {
      batch.push(
        new Promise((resolve) => {
          const c = createClient(supabaseUrl, anonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
            realtime: { params: { eventsPerSecond: 20 } },
          });
          c.realtime.setAuth(token);

          let settled = false;
          const timeout = setTimeout(() => {
            if (!settled) {
              settled = true;
              connectResults.failed += 1;
              resolve();
            }
          }, 8000);

          const ch = c
            .channel(`pos-broadcast:${branchId}`, { config: { broadcast: { self: false } } })
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'orders',
                filter: `branch_id=eq.${branchId}`,
              },
              (payload) => {
                rtStats.messagesReceived += 1;
                const payloadBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
                rtStats.egressBytes += payloadBytes;
                const row = payload?.new ?? {};
                const meta = sentOrderTimes.get(String(row.id ?? '')) ?? sentOrderTimes.get(String(row.client_key ?? ''));
                if (!meta || meta.eventSeen || String(payload?.eventType ?? '') !== 'INSERT') return;
                meta.eventSeen = true;
                const commitDbMs = Date.parse(String(payload?.commit_timestamp ?? row.created_at ?? ''));
                const lag = Number.isFinite(commitDbMs)
                  ? correctedDeliveryLag(Date.now(), commitDbMs, clockOffsetMs)
                  : performance.now() - meta.sentAtPerf;
                if (lag >= 0 && lag < 30_000) rtStats.deliveryLatenciesMs.push(lag);
              },
            )
            .on('broadcast', { event: 'pos_event' }, (message) => {
              rtStats.messagesReceived += 1;
              const payload = message?.payload;
              rtStats.egressBytes += Buffer.byteLength(JSON.stringify(payload ?? {}), 'utf8');
              if (payload?.type === 'table_status') {
                const sentAt = rtStats.statusSentAt.get(String(payload.orderId ?? ''));
                if (sentAt !== undefined) rtStats.tableStatusDeliveryMs.push(performance.now() - sentAt);
              } else if (payload?.type === 'floorplan_updated') {
                const sentAt = rtStats.floorplanSentAt.get(Number(payload.version));
                if (sentAt !== undefined) rtStats.floorplanDeliveryMs.push(performance.now() - sentAt);
              }
            })
            .subscribe((status) => {
              if (!settled && status === 'SUBSCRIBED') {
                settled = true;
                clearTimeout(timeout);
                connectResults.connected += 1;
                resolve();
              } else if (!settled && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED')) {
                settled = true;
                clearTimeout(timeout);
                connectResults.failed += 1;
                resolve();
              }
            });

          clients.push({ client: c, channel: ch });
        }),
      );
    }
    await Promise.all(batch);
  }

  return {
    connectResults,
    async closeAll() {
      await Promise.all(
        clients.map(async ({ client, channel }) => {
          try {
            await client.removeChannel(channel);
          } catch {
            // ignore
          }
          try {
            client.realtime.disconnect();
          } catch {
            // ignore
          }
        }),
      );
    },
  };
}

async function runStage({ vus, durationMs, supabaseUrl, anonKey, apiBaseUrl, fixtures, pgClient, apiServer, clockOffsetMs }) {
  console.log(`\n========== STAGE: ${vus} VUs (${durationMs / 1000}s) ==========`);
  const stageStartWall = Date.now();
  const dbBefore = await queryDbSnapshot(pgClient);

  const sentOrderTimes = new Map();
  const rtStats = {
    messagesReceived: 0,
    egressBytes: 0,
    deliveryLatenciesMs: [],
    statusSentAt: new Map(),
    tableStatusDeliveryMs: [],
    floorplanSentAt: new Map(),
    floorplanDeliveryMs: [],
  };
  const rtPool = await openRealtimeSubscribers({
    supabaseUrl,
    anonKey,
    token: fixtures.users.staff.token,
    branchId: fixtures.branchId,
    count: vus,
    sentOrderTimes,
    rtStats,
    clockOffsetMs,
  });
  console.log(`Realtime subscribers: ${rtPool.connectResults.connected}/${rtPool.connectResults.requested} connected (failed=${rtPool.connectResults.failed})`);

  // Shared state across VUs in this stage
  const openOrdersQueue = [];
  const allLatencies = [];
  const opMetrics = {};
  const statusCodes = {};
  let totalRequests = 0;
  let error4xx = 0;
  let error5xx = 0;
  let networkErrors = 0;
  let httpEgressBytes = 0;
  let loginCallsInStage = 0;
  const maxLoginsPerStage = 4; // Safe cap to measure Auth without triggering GoTrue lockout

  const recordOp = (op, latencyMs, status, bytes) => {
    totalRequests += 1;
    allLatencies.push(latencyMs);
    httpEgressBytes += bytes;
    const key = String(status);
    statusCodes[key] = (statusCodes[key] || 0) + 1;
    if (status === 0) networkErrors += 1;
    else if (status >= 400 && status < 500) error4xx += 1;
    else if (status >= 500) error5xx += 1;

    if (!opMetrics[op]) {
      opMetrics[op] = { latencies: [], errors: 0, egressBytes: 0, status429: 0 };
    }
    opMetrics[op].latencies.push(latencyMs);
    opMetrics[op].egressBytes += bytes;
    if (status === 0 || status >= 400) opMetrics[op].errors += 1;
    if (status === 429) opMetrics[op].status429 += 1;
  };

  const timedFetch = async (op, url, options) => {
    const t0 = performance.now();
    try {
      const action=/\/rpc\/(submit_order|advance_order)$/.exec(url)?.[1];
      if(action) {
        const args=JSON.parse(options.body);
        url=url.replace(`/rpc/${action}`,'/rpc/execute_guarded_action');
        options={...options,body:JSON.stringify({p_action:action,p_args:args,p_client_key:args.p_client_key??crypto.randomUUID()})};
      }
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), ...options });
      const buf = Buffer.from(await res.arrayBuffer());
      const dt = performance.now() - t0;
      recordOp(op, dt, res.status, buf.length);
      return { ok: res.ok, status: res.status, text: buf.toString('utf8') };
    } catch {
      const dt = performance.now() - t0;
      recordOp(op, dt, 0, 0);
      return { ok: false, status: 0, text: '' };
    }
  };

  const staffHeaders = {
    apikey: anonKey,
    Authorization: `Bearer ${fixtures.users.staff.token}`,
    'Content-Type': 'application/json',
  };
  const managerHeaders = {
    apikey: anonKey,
    Authorization: `Bearer ${fixtures.users.manager.token}`,
    'Content-Type': 'application/json',
  };

  const broadcastClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 20 } },
  });
  broadcastClient.realtime.setAuth(fixtures.users.manager.token);
  const broadcastChannel = broadcastClient.channel(`pos-broadcast:${fixtures.branchId}`);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out connecting load-test Broadcast publisher')), 8_000);
    broadcastChannel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timeout);
        resolve();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        clearTimeout(timeout);
        reject(new Error(`Broadcast publisher channel ${status}`));
      }
    });
  });

  async function publishBranchEvent(event) {
    if (event.type === 'table_status') rtStats.statusSentAt.set(event.orderId, performance.now());
    if (event.type === 'floorplan_updated') rtStats.floorplanSentAt.set(event.version, performance.now());
    await broadcastChannel.send({ type: 'broadcast', event: 'pos_event', payload: event });
  }

  let floorplanSaveCount = 0;
  let floorplanSaveConflicts = 0;
  let floorplanSaveBusy = false;
  let floorplanEditTask = Promise.resolve();
  const floorplanEditTimer = setInterval(() => {
    if (floorplanSaveBusy) return;
    floorplanSaveBusy = true;
    floorplanEditTask = (async () => {
      try {
        const response = await fetch(`${apiBaseUrl}/ops/floorplan?branch_id=${encodeURIComponent(fixtures.branchId)}`, {
          headers: managerHeaders,
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) return;
        const snapshot = await response.json();
        const zone = snapshot.zones?.find((item) => item.id === fixtures.floorplan.zoneId);
        const table = snapshot.tables?.find((item) => item.id === fixtures.floorplan.tableId);
        if (!zone || !table) return;
        const tables = snapshot.tables.filter((item) => item.zone_id === zone.id).map((item) => ({
          id: item.id, name: item.name, seats: item.seats, shape: item.shape, width: item.width, height: item.height,
          pos_x: item.id === table.id ? (item.pos_x < zone.canvas_width - item.width - 40 ? item.pos_x + 20 : Math.max(0, item.pos_x - 20)) : item.pos_x,
          pos_y: item.pos_y, rotation: item.rotation, color: item.color, badge_label: item.badge_label,
          is_locked: item.is_locked, sort_order: item.sort_order,
        }));
        const decor = snapshot.decor.filter((item) => item.zone_id === zone.id).map((item) => ({
          id: item.id, kind: item.kind, label: item.label, pos_x: item.pos_x, pos_y: item.pos_y,
          width: item.width, height: item.height, rotation: item.rotation, color: item.color, sort_order: item.sort_order,
        }));
        const saved = await timedFetch('floorplan_admin_save', `${apiBaseUrl}/ops/floorplan/zones/${zone.id}/layout`, {
          method: 'POST', headers: managerHeaders,
          body: JSON.stringify({ branch_id: fixtures.branchId, expected_version: zone.version, tables, decor }),
        });
        if (saved.status === 409) {
          floorplanSaveConflicts += 1;
          return;
        }
        if (!saved.ok) return;
        const result = JSON.parse(saved.text);
        floorplanSaveCount += 1;
        await publishBranchEvent({
          type: 'floorplan_updated', branchId: fixtures.branchId, zoneId: zone.id,
          version: Number(result.zone?.version ?? zone.version + 1),
        });
      } catch {
        // Stage metrics record the request failure; do not abort the customer workload.
      } finally {
        floorplanSaveBusy = false;
      }
    })();
  }, 10_000);

  // Poll DB connections every 2s during the stage
  const dbConnSamples = [];
  let running = true;
  const dbPoller = (async () => {
    while (running) {
      try {
        const snap = await pgClient.query(`
          SELECT
            count(*)::int AS total,
            count(*) FILTER (WHERE state = 'active')::int AS active
          FROM pg_stat_activity
          WHERE datname = current_database()
        `);
        dbConnSamples.push(snap.rows[0]);
      } catch {
        // ignore transient poll error
      }
      await sleep(2000);
    }
  })();

  const endAt = performance.now() + durationMs;
  const vuLoop = async (vuId) => {
    // Stagger VU startup over 1.5s to avoid artificial thundering herd at t=0
    await sleep((vuId / Math.max(1, vus)) * 1500);
    let iter = 0;

    while (performance.now() < endAt) {
      iter += 1;
      const roll = Math.random();

      if (roll < 0.20) {
        // 1. POS Read Menu (categories + items)
        await timedFetch(
          'pos_read_menu',
          `${supabaseUrl}/rest/v1/menu_items?select=id,branch_id,category_id,name,price_vnd,is_active&branch_id=eq.${fixtures.branchId}&is_active=eq.true`,
          { headers: staffHeaders },
        );
      } else if (roll < 0.35) {
        // 2. Create Order (rpc/submit_order)
        const itemId = fixtures.menuItemIds[(vuId + iter) % fixtures.menuItemIds.length];
        const clientKey = crypto.randomUUID();
        const tBeforeOrder = performance.now();
        const orderMeta = { sentAtPerf: tBeforeOrder, eventSeen: false };
        sentOrderTimes.set(clientKey, orderMeta);
        const res = await timedFetch('create_order', `${supabaseUrl}/rest/v1/rpc/submit_order`, {
          method: 'POST',
          headers: staffHeaders,
          body: JSON.stringify({
            p_client_key: clientKey,
            p_table_label: fixtures.floorplan.tableName,
            p_table_id: fixtures.floorplan.tableId,
            p_items: [{ menu_item_id: itemId, qty: 1, note: 'loadtest' }],
          }),
        });
        if (res.ok) {
          try {
            const parsed = JSON.parse(res.text);
            if (parsed?.id) {
              const tableOrder = { ...orderMeta, createdAt: String(parsed.created_at ?? new Date().toISOString()), totalVnd: Number(parsed.total_vnd ?? 35_000) };
              sentOrderTimes.set(parsed.id, tableOrder);
              await publishBranchEvent({
                type: 'table_status', branchId: fixtures.branchId, tableKey: fixtures.floorplan.tableName.trim().toLocaleLowerCase(),
                tableId: fixtures.floorplan.tableId, orderId: parsed.id, status: parsed.status || 'sent',
                totalVnd: tableOrder.totalVnd, createdAt: tableOrder.createdAt, updatedAt: new Date().toISOString(),
              });
              if (openOrdersQueue.length < 200) {
                openOrdersQueue.push({ id: parsed.id, status: parsed.status || 'sent' });
              }
            }
          } catch {
            // ignore
          }
        }
      } else if (roll < 0.50) {
        // 3. KDS Read Open Orders
        await timedFetch(
          'kds_read_orders',
          `${supabaseUrl}/rest/v1/orders?select=id,table_label,status,total_vnd,created_at,order_items(id,menu_item_id,qty,note,menu_items(name))&branch_id=eq.${fixtures.branchId}&status=in.(open,sent,preparing,ready)&order=created_at.desc&limit=50`,
          { headers: staffHeaders },
        );
      } else if (roll < 0.65) {
        // 4. Update Order (KDS advance_order)
        const item = openOrdersQueue.shift();
        if (item) {
          if(item.status==='served') {
        await timedFetch('pay_order',`${supabaseUrl}/rest/v1/rpc/execute_guarded_action`,{method:'POST',headers:staffHeaders,body:JSON.stringify({p_action:'pay_and_complete_order',p_client_key:crypto.randomUUID(),p_args:{p_order_id:item.id,p_method:'cash',p_cash_tendered_vnd:100000,p_cash_shift_id:fixtures.cashShiftId,p_idempotency_key:crypto.randomUUID()}})});
            continue;
          }
          const nextMap = { open: 'sent', sent: 'preparing', preparing: 'ready', ready: 'served' };
          const nextStatus = nextMap[item.status];
          if (nextStatus) {
            const res = await timedFetch('update_order', `${supabaseUrl}/rest/v1/rpc/advance_order`, {
              method: 'POST',
              headers: staffHeaders,
              body: JSON.stringify({ p_order: item.id, p_to: nextStatus, p_reason: null }),
            });
            if (res.ok && openOrdersQueue.length < 200) {
              openOrdersQueue.push({ id: item.id, status: nextStatus });
              const meta = sentOrderTimes.get(item.id);
              if (meta) {
                await publishBranchEvent({
                  type: 'table_status', branchId: fixtures.branchId, tableKey: fixtures.floorplan.tableName.trim().toLocaleLowerCase(),
                  tableId: fixtures.floorplan.tableId, orderId: item.id, status: nextStatus,
                  totalVnd: meta.totalVnd, createdAt: meta.createdAt, updatedAt: new Date().toISOString(),
                });
              }
            }
          }
        } else {
          // Fallback to KDS read if queue empty
          await timedFetch(
            'kds_read_orders',
            `${supabaseUrl}/rest/v1/orders?select=id,table_label,status,total_vnd,created_at&branch_id=eq.${fixtures.branchId}&order=created_at.desc&limit=30`,
            { headers: staffHeaders },
          );
        }
      } else if (roll < 0.75) {
        // 5. Inventory Read
        await timedFetch(
          'inventory_read',
          `${supabaseUrl}/rest/v1/stock_levels?select=id,branch_id,item_id,qty_base,avg_cost_vnd,inventory_items(id,name,base_unit,min_qty)&branch_id=eq.${fixtures.branchId}&limit=100`,
          { headers: managerHeaders },
        );
      } else if (roll < 0.85) {
        // 6. Attendance Read
        await timedFetch(
          'attendance_read',
          `${supabaseUrl}/rest/v1/attendance_days?select=id,user_id,work_date,worked_minutes,ot_minutes,late_minutes&branch_id=eq.${fixtures.branchId}&order=work_date.desc&limit=50`,
          { headers: managerHeaders },
        );
      } else if (roll < 0.93) {
        // 7. Dashboard Read (shortages)
        await timedFetch(
          'dashboard_read',
          `${supabaseUrl}/rest/v1/stock_shortages?select=id,item_id,qty_shortage,status,created_at&branch_id=eq.${fixtures.branchId}&status=eq.open&limit=20`,
          { headers: managerHeaders },
        );
      } else if (roll < 0.98) {
        // 8. Reports Summary via local Fastify API
        await timedFetch(
          'reports_summary_api',
          `${apiBaseUrl}/reports/summary?from=2026-12-01&to=2026-12-20&branch_id=${fixtures.branchId}`,
          {
            headers: {
              Authorization: `Bearer ${fixtures.users.manager.token}`,
            },
          },
        );
      } else if (loginCallsInStage < maxLoginsPerStage) {
        // 9. Login (capped per stage)
        loginCallsInStage += 1;
        await timedFetch('auth_login', `${supabaseUrl}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { apikey: anonKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: fixtures.users.staff.email,
            password: fixtures.users.staff.password,
          }),
        });
      }

      // Realistic user think time (250-550ms)
      await sleep(250 + Math.random() * 300);
    }
  };

  const tStageStart = performance.now();
  await Promise.all(Array.from({ length: vus }, (_, i) => vuLoop(i + 1)));
  const actualDurationSec = (performance.now() - tStageStart) / 1000;
  clearInterval(floorplanEditTimer);
  await floorplanEditTask;

  // Brief settle for in-flight Realtime events
  await sleep(1000);
  running = false;
  await dbPoller;
  await broadcastClient.removeChannel(broadcastChannel).catch(() => {});
  broadcastClient.realtime.disconnect();

  const dbAfter = await queryDbSnapshot(pgClient);
  const apiMetrics = apiServer.getMetricsSince(stageStartWall);
  await rtPool.closeAll();

  const peakDbTotal = Math.max(
    dbBefore.connections.total_connections,
    dbAfter.connections.total_connections,
    ...dbConnSamples.map((s) => s.total),
  );
  const peakDbActive = Math.max(
    dbBefore.connections.active_connections,
    dbAfter.connections.active_connections,
    ...dbConnSamples.map((s) => s.active),
  );

  const errorCount = error4xx + error5xx + networkErrors;
  const errorRatePct = totalRequests > 0 ? Number(((errorCount / totalRequests) * 100).toFixed(2)) : 0;
  const serverErrorRatePct = totalRequests > 0 ? Number((((error5xx + networkErrors) / totalRequests) * 100).toFixed(2)) : 0;

  const perOpSummary = {};
  for (const [op, data] of Object.entries(opMetrics)) {
    perOpSummary[op] = {
      ...summarizeLatencies(data.latencies),
      errors: data.errors,
      status429: data.status429,
      egressKb: Number((data.egressBytes / 1024).toFixed(2)),
    };
  }

  const stageResult = {
    vus,
    durationSec: Number(actualDurationSec.toFixed(2)),
    totalRequests,
    rps: Number((totalRequests / actualDurationSec).toFixed(2)),
    latencyMs: summarizeLatencies(allLatencies),
    errorRatePct,
    serverErrorRatePct,
    error4xx,
    error5xx,
    networkErrors,
    statusCodes,
    perOperation: perOpSummary,
    egress: {
      httpBytes: httpEgressBytes,
      realtimeBytes: rtStats.egressBytes,
      totalKb: Number(((httpEgressBytes + rtStats.egressBytes) / 1024).toFixed(2)),
      kbPerSec: Number((((httpEgressBytes + rtStats.egressBytes) / 1024) / actualDurationSec).toFixed(2)),
    },
    realtime: {
      clockOffsetMs,
      requestedConnections: rtPool.connectResults.requested,
      connectedConnections: rtPool.connectResults.connected,
      failedConnections: rtPool.connectResults.failed,
      messagesReceived: rtStats.messagesReceived,
      messagesPerSec: Number((rtStats.messagesReceived / actualDurationSec).toFixed(2)),
      deliveryLatencyMs: summarizeLatencies(rtStats.deliveryLatenciesMs),
      tableStatusDeliveryMs: summarizeLatencies(rtStats.tableStatusDeliveryMs),
      floorplanDeliveryMs: summarizeLatencies(rtStats.floorplanDeliveryMs),
      floorplanSaveCount,
      floorplanSaveConflicts,
    },
    apiProcess: {
      samples: apiMetrics.length,
      peakCpuPct: apiMetrics.length ? Math.max(...apiMetrics.map((m) => m.cpuPct)) : 0,
      avgCpuPct: apiMetrics.length
        ? Number((apiMetrics.reduce((a, m) => a + m.cpuPct, 0) / apiMetrics.length).toFixed(2))
        : 0,
      peakRssMb: apiMetrics.length ? Math.max(...apiMetrics.map((m) => m.rssMb)) : 0,
      peakHeapUsedMb: apiMetrics.length ? Math.max(...apiMetrics.map((m) => m.heapUsedMb)) : 0,
      peakElLagP95Ms: apiMetrics.length ? Math.max(...apiMetrics.map((m) => m.elLagP95Ms)) : 0,
    },
    database: {
      peakTotalConnections: peakDbTotal,
      peakActiveConnections: peakDbActive,
      sizeBytesAfter: Number(dbAfter.db.db_size_bytes),
      deadlocksDelta: Number(dbAfter.db.deadlocks) - Number(dbBefore.db.deadlocks),
      topQueriesDelta: diffStatements(dbBefore.statements, dbAfter.statements),
    },
  };

  console.log(
    `[SUMMARY ${vus} VUs] RPS=${stageResult.rps} | p50=${stageResult.latencyMs.p50}ms | p95=${stageResult.latencyMs.p95}ms | p99=${stageResult.latencyMs.p99}ms | err=${stageResult.errorRatePct}% (4xx=${error4xx}, 5xx=${error5xx}, net=${networkErrors}) | DB conns peak=${peakDbTotal}/60 (active=${peakDbActive}) | RT status p95=${stageResult.realtime.tableStatusDeliveryMs.p95}ms / floorplan p95=${stageResult.realtime.floorplanDeliveryMs.p95}ms (${floorplanSaveCount} admin saves, ${floorplanSaveConflicts} conflicts) | API CPU=${stageResult.apiProcess.peakCpuPct}% RSS=${stageResult.apiProcess.peakRssMb}MB`,
  );

  return stageResult;
}

async function main() {
  const { resolved } = loadLiveEnvFiles();
  if (!resolved.supabaseUrl || !resolved.anonKey || !resolved.serviceRoleKey || !resolved.databaseUrl) {
    throw new Error('Missing required Supabase env vars (SUPABASE_URL, ANON_KEY, SERVICE_ROLE_KEY, LIVE_DATABASE_URL)');
  }

  const admin = createClient(resolved.supabaseUrl, resolved.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const dbUrl = new URL(resolved.databaseUrl);
  const isLocalDb = dbUrl.hostname === '127.0.0.1' || dbUrl.hostname === 'localhost';
  const pgClient = new PgClient({
    connectionString: resolved.databaseUrl,
    ssl: isLocalDb ? false : { rejectUnauthorized: true },
  });
  await pgClient.connect();
  claimLoadWindow(path.join(os.tmpdir(),'coffee-opt-p3-load-window.json'));

  const runId = `${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  console.log(`Starting CoffeeManage Stepped Load Test (runId=${runId}, stages=${STAGES.join(',')}, stageMs=${STAGE_DURATION_MS})`);

  let apiServer = null;
  let fixtures = null;
  const results = {
    runId,
    startedAt: new Date().toISOString(),
    targetSupabaseUrl: resolved.supabaseUrl,
    targetDbHost: dbUrl.hostname,
    stagesConfig: STAGES,
    stageDurationMs: STAGE_DURATION_MS,
    stages: [],
    stoppedEarlyReason: null,
    cleanup: null,
  };

  try {
    apiServer = await startInstrumentedApi(API_PORT);
    console.log(`Instrumented Fastify API started at ${apiServer.baseUrl}`);

    fixtures = await setupTestFixtures({
      admin,
      supabaseUrl: resolved.supabaseUrl,
      anonKey: resolved.anonKey,
      runId,
      pgClient,
      onCreated: value => { fixtures=value; },
    });
    console.log(`Isolated fixtures created: branch=${fixtures.branchName} (${fixtures.branchId})`);

    results.herd = await runThunderingHerd({supabaseUrl:resolved.supabaseUrl,anonKey:resolved.anonKey,fixtures,admin,count:20});
    if(!results.herd.passed)throw Error('Herd invariants failed');
    const clockSkew = await measureClockSkew(pgClient);
    results.clockSkew = clockSkew;
    for (let idx = 0; idx < STAGES.length; idx += 1) {
      const vus = STAGES[idx];
      const stageRes = await runStage({
        vus,
        durationMs: STAGE_DURATION_MS,
        supabaseUrl: resolved.supabaseUrl,
        anonKey: resolved.anonKey,
        apiBaseUrl: apiServer.baseUrl,
        fixtures,
        pgClient,
        apiServer,
        clockOffsetMs: clockSkew.offsetMs,
      });
      results.stages.push(stageRes);

      // Circuit breaker: protect Supabase from overload
      if (stageRes.serverErrorRatePct > 15) {
        results.stoppedEarlyReason = `Stopped after ${vus} VUs: 5xx/network error rate ${stageRes.serverErrorRatePct}% exceeded 15% safety threshold`;
        console.warn(results.stoppedEarlyReason);
        break;
      }
      if (stageRes.database.peakTotalConnections >= 42) {
        results.stoppedEarlyReason = `Stopped after ${vus} VUs: DB connections reached ${stageRes.database.peakTotalConnections}/60 (42 connection cap)`;
        console.warn(results.stoppedEarlyReason);
        break;
      }

      if (idx < STAGES.length - 1) {
        console.log(`Cooldown ${COOLDOWN_MS / 1000}s before next stage...`);
        await sleep(COOLDOWN_MS);
      }
    }
  } catch(error) {
    results.failure=error.message;
  } finally {
    if (apiServer) {
      await apiServer.stop();
    }
    if (fixtures) {
      console.log('\nCleaning up isolated loadtest fixtures...');
      results.cleanup = await cleanupTestFixtures({ admin, pgClient, fixtures });
      console.log('Cleanup verified:', JSON.stringify(results.cleanup));
    }
    await pgClient.end().catch(() => {});
  }

  results.finishedAt = new Date().toISOString();
  const sustained=results.stages.find(s=>s.vus===20);
  results.criteria={sustained20:Boolean(sustained&&sustained.durationSec>=60&&sustained.latencyMs.p95<1500),tableStatusUnder1s:results.stages.every(s=>s.realtime.tableStatusDeliveryMs.count>0&&s.realtime.tableStatusDeliveryMs.p95<1000),floorplanUnder1s:results.stages.every(s=>s.realtime.floorplanDeliveryMs.count>0&&s.realtime.floorplanDeliveryMs.p95<1000),adminFloorplanSaves:results.stages.reduce((n,s)=>n+s.realtime.floorplanSaveCount,0),zero5xx:results.stages.every(s=>s.error5xx===0&&s.networkErrors===0),connectionsUnder42:results.stages.every(s=>s.database.peakTotalConnections<42),herd:Boolean(results.herd?.passed),cleanup:Boolean(results.cleanup&&results.cleanup.enabledTriggers===9&&results.cleanup.extraLeftovers===0&&results.cleanup.authUsers===0&&Object.values(results.cleanup.leftover).every(n=>Number(n)===0))};
  if (OUTPUT_JSON) {
    fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
    fs.writeFileSync(OUTPUT_JSON, JSON.stringify(results, null, 2), 'utf8');
    console.log(`Saved JSON report to ${OUTPUT_JSON}`);
  }
  process.exit(results.failure||!Object.values(results.criteria).every(Boolean)?1:0);
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
