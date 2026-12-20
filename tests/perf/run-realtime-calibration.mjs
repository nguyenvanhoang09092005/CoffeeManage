/* global process, console, fetch, AbortSignal, setTimeout, URL */
/* eslint-disable no-console */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { loadLiveEnvFiles } from '../../scripts/lib/live-env.mjs';
import { claimLoadWindow } from './load-config.mjs';

const { Client: PgClient } = pg;
const OUTPUT_JSON = process.env.REALTIME_CALIBRATION_OUTPUT || 'tmp/OPT_P4_REALTIME_CALIBRATION.json';
const REALISTIC_MS = Number(process.env.REALTIME_REALISTIC_MS || 70_000);
const TEST_RATE_MS = Number(process.env.REALTIME_TEST_RATE_MS || 35_000);
const TEST_INTERVAL_MS = Number(process.env.REALTIME_TEST_INTERVAL_MS || 1_000);

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

// offset = DB clock - local clock. Convert a DB commit timestamp to local elapsed time.
export function correctedDeliveryLag(receivedLocalMs, commitDbMs, clockOffsetMs) {
  return receivedLocalMs - commitDbMs + clockOffsetMs;
}

export function summarize(values) {
  const cleaned = values.filter((value) => Number.isFinite(value) && value >= 0);
  if (cleaned.length === 0) return { count: 0, p50: null, p95: null, max: null };
  return {
    count: cleaned.length,
    p50: Number(median(cleaned).toFixed(2)),
    p95: Number(percentile(cleaned, 95).toFixed(2)),
    max: Number(Math.max(...cleaned).toFixed(2)),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function measureClockSkew(pgClient, samples = 9) {
  const observations = [];
  for (let i = 0; i < samples; i += 1) {
    const before = Date.now();
    const result = await pgClient.query("select extract(epoch from clock_timestamp()) * 1000 as db_ms");
    const after = Date.now();
    const dbMs = Number(result.rows[0].db_ms);
    const midpoint = (before + after) / 2;
    observations.push({
      rttMs: after - before,
      offsetMs: dbMs - midpoint,
    });
    await sleep(30);
  }
  const offsets = observations.map((item) => item.offsetMs);
  return {
    samples: observations.length,
    offsetMs: Number(median(offsets).toFixed(2)),
    minOffsetMs: Number(Math.min(...offsets).toFixed(2)),
    maxOffsetMs: Number(Math.max(...offsets).toFixed(2)),
    p95RttMs: Number(percentile(observations.map((item) => item.rttMs), 95).toFixed(2)),
    observations,
  };
}

async function createFixture({ admin, supabaseUrl, anonKey, runId }) {
  const branchName = `loadtest_rt_${runId}`;
  const branch = await admin
    .from('branches')
    .insert({ name: branchName, address: 'Realtime calibration', is_active: true, lat: 10.7769, lng: 106.7009, geofence_m: 100 })
    .select('id')
    .single();
  if (branch.error) throw branch.error;

  const category = await admin
    .from('menu_categories')
    .insert({ branch_id: branch.data.id, name: `loadtest_rt_cat_${runId}`, sort_order: 1, is_active: true })
    .select('id')
    .single();
  if (category.error) throw category.error;

  const menu = await admin
    .from('menu_items')
    .insert({ branch_id: branch.data.id, category_id: category.data.id, name: `loadtest_rt_item_${runId}`, price_vnd: 35_000, is_active: true })
    .select('id')
    .single();
  if (menu.error) throw menu.error;

  const email = `loadtest_rt_${runId}@coffeemanage.local`;
  const password = `Realtime!${crypto.randomBytes(8).toString('hex')}9A`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw created.error ?? new Error('Could not create calibration user');
  const userId = created.data.user.id;
  const profile = await admin.from('profiles').insert({ id: userId, full_name: `loadtest_rt_${runId}`, role: 'staff', branch_id: branch.data.id, is_active: true });
  if (profile.error) throw profile.error;

  const signIn = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const auth = await signIn.json();
  if (!signIn.ok || !auth.access_token) throw new Error(`Calibration sign-in failed: HTTP ${signIn.status}`);

  return {
    branchId: branch.data.id,
    categoryId: category.data.id,
    menuId: menu.data.id,
    userId,
    email,
    password,
    token: auth.access_token,
  };
}

async function openSubscribers({ supabaseUrl, anonKey, token, branchId, count, metadata, clockOffsetMs, samples }) {
  const clients = [];
  const connection = { requested: count, connected: 0, failed: 0 };
  await Promise.all(Array.from({ length: count }, async (_, index) => {
    const client = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
    client.realtime.setAuth(token);
    const channel = client.channel(`rt-calibration-${branchId}-${index}`);
    await new Promise((resolve) => {
      let done = false;
      const finish = (status) => {
        if (done) return;
        done = true;
        if (status === 'SUBSCRIBED') connection.connected += 1;
        else connection.failed += 1;
        resolve();
      };
      channel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `branch_id=eq.${branchId}` }, (payload) => {
          const row = payload?.new ?? {};
          const item = metadata.get(String(row.id ?? '')) ?? metadata.get(String(row.client_key ?? ''));
          if (!item || item.firstEventAt !== null) return;
          const receivedLocalMs = Date.now();
          const commitDbMs = Date.parse(String(payload?.commit_timestamp ?? row.created_at ?? ''));
          const correctedMs = Number.isFinite(commitDbMs)
            ? correctedDeliveryLag(receivedLocalMs, commitDbMs, clockOffsetMs)
            : receivedLocalMs - item.sentLocalMs;
          item.firstEventAt = receivedLocalMs;
          item.firstEventType = String(payload?.eventType ?? 'unknown');
          item.correctedMs = correctedMs;
          item.rawSinceSendMs = receivedLocalMs - item.sentLocalMs;
          item.usedCommitTimestamp = Number.isFinite(commitDbMs);
          samples.push({
            phase: item.phase,
            vu: item.vu,
            orderId: String(row.id ?? ''),
            eventType: item.firstEventType,
            correctedMs,
            rawSinceSendMs: item.rawSinceSendMs,
            usedCommitTimestamp: item.usedCommitTimestamp,
          });
        })
        .subscribe((status) => finish(status));
      setTimeout(() => finish('TIMED_OUT'), 15_000);
    });
    clients.push({ client, channel });
  }));
  return {
    connection,
    async close() {
      await Promise.all(clients.map(async ({ client, channel }) => {
        await client.removeChannel(channel).catch(() => undefined);
        client.realtime.disconnect();
      }));
    },
  };
}

async function submitOrder({ supabaseUrl, anonKey, token, menuId, metadata, phase, vu }) {
  const clientKey = crypto.randomUUID();
  const sentLocalMs = Date.now();
  const item = { phase, vu, sentLocalMs, firstEventAt: null, firstEventType: null, correctedMs: null, rawSinceSendMs: null, usedCommitTimestamp: false };
  metadata.set(clientKey, item);
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/submit_order`, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_client_key: clientKey, p_table_label: `RT-${vu}`, p_items: [{ menu_item_id: menuId, qty: 1 }] }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.id) throw new Error(`submit_order failed: HTTP ${response.status}`);
  metadata.set(String(body.id), item);
  return { id: String(body.id), clientKey };
}

async function runPhase({ vus, phase, durationMs, intervalMs, fixture, supabaseUrl, anonKey, pgClient }) {
  const beforeSkew = await measureClockSkew(pgClient);
  const metadata = new Map();
  const samples = [];
  const subscribers = await openSubscribers({
    supabaseUrl,
    anonKey,
    token: fixture.token,
    branchId: fixture.branchId,
    count: vus,
    metadata,
    clockOffsetMs: beforeSkew.offsetMs,
    samples,
  });
  const startedAt = Date.now();
  const errors = [];
  const workers = Array.from({ length: vus }, async (_, index) => {
    const vu = index + 1;
    if (phase === 'realistic') {
      await sleep(500 + index * 350);
      try {
        await submitOrder({ supabaseUrl, anonKey, token: fixture.token, menuId: fixture.menuId, metadata, phase, vu });
      } catch (error) {
        errors.push(String(error?.message ?? error));
      }
      return;
    }
    const endAt = Date.now() + durationMs;
    await sleep(index * 150);
    while (Date.now() < endAt) {
      try {
        await submitOrder({ supabaseUrl, anonKey, token: fixture.token, menuId: fixture.menuId, metadata, phase, vu });
      } catch (error) {
        errors.push(String(error?.message ?? error));
      }
      await sleep(intervalMs);
    }
  });
  await Promise.all(workers);
  await sleep(phase === 'realistic' ? Math.max(5_000, durationMs - (Date.now() - startedAt)) : 10_000);
  const afterSkew = await measureClockSkew(pgClient);
  await subscribers.close();
  const corrected = samples.map((item) => item.correctedMs);
  const raw = samples.map((item) => item.rawSinceSendMs);
  const orderCount = new Set(metadata.values()).size;
  return {
    phase,
    vus,
    durationMs,
    intervalMs: phase === 'realistic' ? null : intervalMs,
    orders: orderCount,
    eventsMeasured: samples.length,
    eventCoveragePct: orderCount ? Number(((samples.length / orderCount) * 100).toFixed(2)) : 0,
    errors,
    connection: subscribers.connection,
    clockSkewBefore: beforeSkew,
    clockSkewAfter: afterSkew,
    corrected: summarize(corrected),
    rawSinceSend: summarize(raw),
    commitTimestampSamples: samples.filter((item) => item.usedCommitTimestamp).length,
    eventTypes: samples.reduce((acc, item) => ({ ...acc, [item.eventType]: (acc[item.eventType] ?? 0) + 1 }), {}),
  };
}

async function cleanup({ admin, pgClient, fixture }) {
  await pgClient.query('BEGIN');
  try {
    await pgClient.query("SET LOCAL session_replication_role = 'replica'");
    await pgClient.query('DELETE FROM public.order_items WHERE order_id IN (SELECT id FROM public.orders WHERE branch_id=$1)', [fixture.branchId]);
    await pgClient.query('DELETE FROM public.orders WHERE branch_id=$1', [fixture.branchId]);
    await pgClient.query('DELETE FROM public.audit_log WHERE actor=$1 OR entity_id=$2', [fixture.userId, fixture.branchId]);
    await pgClient.query('DELETE FROM public.menu_items WHERE branch_id=$1', [fixture.branchId]);
    await pgClient.query('DELETE FROM public.menu_categories WHERE branch_id=$1', [fixture.branchId]);
    await pgClient.query('DELETE FROM public.profiles WHERE id=$1', [fixture.userId]);
    await pgClient.query('DELETE FROM public.branches WHERE id=$1', [fixture.branchId]);
    await pgClient.query('COMMIT');
  } catch (error) {
    await pgClient.query('ROLLBACK');
    throw error;
  }
  await admin.auth.admin.deleteUser(fixture.userId).catch(() => undefined);
  const result = await pgClient.query(`
    select
      (select count(*) from public.branches where id=$1)::int as branches,
      (select count(*) from public.orders where branch_id=$1)::int as orders,
      (select count(*) from public.profiles where id=$2)::int as profiles,
      (select count(*) from auth.users where id=$2)::int as auth_users
  `, [fixture.branchId, fixture.userId]);
  return result.rows[0];
}

async function main() {
  const { resolved } = loadLiveEnvFiles();
  if (!resolved.supabaseUrl || !resolved.anonKey || !resolved.serviceRoleKey || !resolved.databaseUrl) {
    throw new Error('Missing required Supabase env vars');
  }
  const now = Date.now();
  const markers = [
    path.join(os.tmpdir(), 'coffee-opt-p3-load-window.json'),
    path.join(os.tmpdir(), 'coffee-opt-p4-realtime-window.json'),
  ];
  for (const marker of markers) {
    if (fs.existsSync(marker)) {
      const value = JSON.parse(fs.readFileSync(marker, 'utf8'));
      if (now - Number(value.startedAt) < 30 * 60 * 1000) throw new Error(`Load cooldown active: ${marker}`);
    }
  }
  claimLoadWindow(markers[1], now);

  const admin = createClient(resolved.supabaseUrl, resolved.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const dbUrl = new URL(resolved.databaseUrl);
  const pgClient = new PgClient({ connectionString: resolved.databaseUrl, ssl: dbUrl.hostname === 'localhost' || dbUrl.hostname === '127.0.0.1' ? false : { rejectUnauthorized: true } });
  await pgClient.connect();
  const runId = `${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  const report = { runId, startedAt: new Date().toISOString(), stages: [], cleanup: null, targetDbHost: dbUrl.hostname };
  let fixture = null;
  try {
    fixture = await createFixture({ admin, supabaseUrl: resolved.supabaseUrl, anonKey: resolved.anonKey, runId });
    report.stages.push(await runPhase({ vus: 5, phase: 'realistic', durationMs: REALISTIC_MS, intervalMs: null, fixture, supabaseUrl: resolved.supabaseUrl, anonKey: resolved.anonKey, pgClient }));
    report.stages.push(await runPhase({ vus: 10, phase: 'realistic', durationMs: REALISTIC_MS, intervalMs: null, fixture, supabaseUrl: resolved.supabaseUrl, anonKey: resolved.anonKey, pgClient }));
    report.stages.push(await runPhase({ vus: 5, phase: 'test_rate', durationMs: TEST_RATE_MS, intervalMs: TEST_INTERVAL_MS, fixture, supabaseUrl: resolved.supabaseUrl, anonKey: resolved.anonKey, pgClient }));
    report.stages.push(await runPhase({ vus: 10, phase: 'test_rate', durationMs: TEST_RATE_MS, intervalMs: TEST_INTERVAL_MS, fixture, supabaseUrl: resolved.supabaseUrl, anonKey: resolved.anonKey, pgClient }));
  } finally {
    if (fixture) report.cleanup = await cleanup({ admin, pgClient, fixture });
    await pgClient.end().catch(() => undefined);
  }
  report.finishedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('Realtime calibration failed:', error);
    process.exit(1);
  });
}
