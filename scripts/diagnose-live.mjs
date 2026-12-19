import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import {
  REPO_ROOT,
  decodeJwtMeta,
  extractProjectRefFromUrl,
  loadLiveEnvFiles,
  maskSecret,
} from './lib/live-env.mjs';

const results = [];

function record(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id}: ${detail}`);
}

async function main() {
  console.log('=== LIVE SUPABASE DIAGNOSTICS ===');
  const envData = loadLiveEnvFiles();
  const { files, resolved } = envData;

  // 1a. Check .env files and variable names
  const presentFiles = [];
  if (files.root.exists) presentFiles.push('.env');
  if (files.web.exists) presentFiles.push('apps/web/.env');
  if (files.api.exists) presentFiles.push('apps/api/.env');

  if (files.web.exists) {
    record(
      '1a.env-files',
      'PASS',
      `Found: ${presentFiles.join(', ')}${!files.api.exists ? ' (apps/api/.env absent; root .env used for server/scripts)' : ''}`,
    );
  } else {
    record(
      '1a.env-files',
      'FAIL',
      `apps/web/.env missing. Found: ${presentFiles.join(', ') || 'none'}`,
    );
  }

  const webKeys = Object.keys(files.web.vars);
  const hasViteUrl = Boolean(files.web.vars.VITE_SUPABASE_URL);
  const hasViteAnon = Boolean(files.web.vars.VITE_SUPABASE_ANON_KEY);
  const wrongPrefixKeys = webKeys.filter(
    (k) =>
      k === 'SUPABASE_URL' ||
      k === 'SUPABASE_ANON_KEY' ||
      k === 'NEXT_PUBLIC_SUPABASE_URL' ||
      k === 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  );
  const leakedServiceRoleInWeb = webKeys.some((k) =>
    k.toUpperCase().includes('SERVICE_ROLE'),
  );

  if (hasViteUrl && hasViteAnon && wrongPrefixKeys.length === 0 && !leakedServiceRoleInWeb) {
    record(
      '1a.web-vars',
      'PASS',
      `VITE_SUPABASE_URL=${resolved.supabaseUrl}, VITE_SUPABASE_ANON_KEY=${maskSecret(resolved.anonKey)}, VITE_API_URL=${resolved.apiUrl}`,
    );
  } else {
    const issues = [];
    if (!hasViteUrl) issues.push('missing VITE_SUPABASE_URL');
    if (!hasViteAnon) issues.push('missing VITE_SUPABASE_ANON_KEY');
    if (wrongPrefixKeys.length > 0) issues.push(`wrong prefix keys: ${wrongPrefixKeys.join(', ')}`);
    if (leakedServiceRoleInWeb) issues.push('SERVICE_ROLE key in apps/web/.env');
    record('1a.web-vars', 'FAIL', issues.join('; '));
  }

  if (resolved.serviceRoleKey) {
    record(
      '1a.service-role',
      'PASS',
      `SUPABASE_SERVICE_ROLE_KEY present (${maskSecret(resolved.serviceRoleKey)})`,
    );
  } else {
    record('1a.service-role', 'FAIL', 'SUPABASE_SERVICE_ROLE_KEY not found in apps/api/.env or .env');
  }

  const rootUrl = files.root.vars.SUPABASE_URL || files.api.vars.SUPABASE_URL;
  if (rootUrl && files.web.vars.VITE_SUPABASE_URL && rootUrl !== files.web.vars.VITE_SUPABASE_URL) {
    record(
      '1a.url-consistency',
      'FAIL',
      `URL mismatch: apps/web/.env=${files.web.vars.VITE_SUPABASE_URL} vs root/api=${rootUrl}`,
    );
  } else {
    record('1a.url-consistency', 'PASS', 'Supabase URL consistent across env files');
  }

  // 1b. URL format + key metadata + /auth/v1/health + /rest/v1/
  const urlRef = extractProjectRefFromUrl(resolved.supabaseUrl);
  if (urlRef) {
    record('1b.url-format', 'PASS', `Valid Supabase Cloud URL (ref=${urlRef})`);
  } else {
    record('1b.url-format', 'FAIL', `URL does not match https://<ref>.supabase.co: ${resolved.supabaseUrl}`);
  }

  const anonMeta = decodeJwtMeta(resolved.anonKey);
  const serviceMeta = decodeJwtMeta(resolved.serviceRoleKey);
  const nowSec = Math.floor(Date.now() / 1000);

  if (anonMeta.isJwt) {
    const issues = [];
    if (urlRef && anonMeta.ref && anonMeta.ref !== urlRef) issues.push(`ref mismatch (${anonMeta.ref} vs ${urlRef})`);
    if (anonMeta.role !== 'anon') issues.push(`role=${anonMeta.role}`);
    if (anonMeta.exp && anonMeta.exp < nowSec) issues.push('expired');
    record(
      '1b.anon-key',
      issues.length === 0 ? 'PASS' : 'FAIL',
      issues.length === 0 ? `JWT valid (role=${anonMeta.role}, ref=${anonMeta.ref})` : issues.join('; '),
    );
  } else {
    record(
      '1b.anon-key',
      anonMeta.format === 'sb_publishable' ? 'PASS' : 'FAIL',
      `Key format=${anonMeta.format} (opaque Supabase publishable key)`,
    );
  }

  if (serviceMeta.isJwt) {
    const issues = [];
    if (urlRef && serviceMeta.ref && serviceMeta.ref !== urlRef) issues.push(`ref mismatch (${serviceMeta.ref} vs ${urlRef})`);
    if (serviceMeta.role !== 'service_role') issues.push(`role=${serviceMeta.role}`);
    if (serviceMeta.exp && serviceMeta.exp < nowSec) issues.push('expired');
    record(
      '1b.service-key',
      issues.length === 0 ? 'PASS' : 'FAIL',
      issues.length === 0 ? `JWT valid (role=${serviceMeta.role}, ref=${serviceMeta.ref})` : issues.join('; '),
    );
  } else {
    record(
      '1b.service-key',
      serviceMeta.format === 'sb_secret' ? 'PASS' : 'FAIL',
      `Key format=${serviceMeta.format} (opaque Supabase secret key)`,
    );
  }

  let serverDateHeader = null;
  try {
    const authHealthRes = await fetch(`${resolved.supabaseUrl}/auth/v1/health`, {
      headers: { apikey: resolved.anonKey },
    });
    serverDateHeader = authHealthRes.headers.get('date');
    const body = await authHealthRes.text();
    record(
      '1b.auth-health',
      authHealthRes.ok ? 'PASS' : 'FAIL',
      `GET /auth/v1/health -> ${authHealthRes.status} (${body.slice(0, 80)})`,
    );
  } catch (err) {
    record('1b.auth-health', 'FAIL', `Network error: ${err.message}`);
  }

  if (serverDateHeader) {
    const skewSec = Math.round((Date.now() - Date.parse(serverDateHeader)) / 1000);
    record(
      '1b.clock-skew',
      Math.abs(skewSec) <= 120 ? 'PASS' : 'FAIL',
      `Local vs Supabase server skew = ${skewSec}s`,
    );
  }

  // Test PostgREST with anon/publishable key on a real table (profiles?select=id&limit=1)
  // Note: sb_publishable_* keys are NOT JWTs and must not be sent as Bearer tokens; supabase-js sends only apikey header when no user session exists.
  try {
    const restHeaders = { apikey: resolved.anonKey };
    if (anonMeta.isJwt) {
      restHeaders.Authorization = `Bearer ${resolved.anonKey}`;
    }
    const restRes = await fetch(`${resolved.supabaseUrl}/rest/v1/profiles?select=id&limit=1`, {
      headers: restHeaders,
    });
    const restBody = await restRes.text();
    if (restRes.ok) {
      record(
        '1b.rest-anon-health',
        'PASS',
        `GET /rest/v1/profiles (anon) -> ${restRes.status}, rows=${restBody}`,
      );
    } else if (restRes.status === 401 && restBody.includes('"42501"')) {
      record(
        '1b.rest-anon-health',
        'PASS',
        `PostgREST reachable; anon properly denied (401/42501 no GRANT SELECT on profiles)`,
      );
    } else {
      record(
        '1b.rest-anon-health',
        'FAIL',
        `GET /rest/v1/profiles (anon) -> ${restRes.status}: ${restBody.slice(0, 120)}`,
      );
    }
  } catch (err) {
    record('1b.rest-anon-health', 'FAIL', `Network error: ${err.message}`);
  }

  // 1c. Project pause & Auth settings + CORS
  try {
    const settingsRes = await fetch(`${resolved.supabaseUrl}/auth/v1/settings`, {
      headers: {
        apikey: resolved.anonKey,
        Origin: 'http://localhost:5173',
      },
    });
    const acao = settingsRes.headers.get('access-control-allow-origin');
    if (settingsRes.ok) {
      const s = await settingsRes.json();
      const totpEnroll = s.mfa?.totp?.enroll_enabled ?? s.mfa_enabled ?? 'unknown';
      record(
        '1c.auth-settings',
        'PASS',
        `Active. email=${s.external?.email}, disable_signup=${s.disable_signup}, mailer_autoconfirm=${s.mailer_autoconfirm}, totp=${totpEnroll}, CORS=${acao || 'none'}`,
      );
    } else {
      const txt = await settingsRes.text();
      record('1c.auth-settings', 'FAIL', `GET /auth/v1/settings -> ${settingsRes.status}: ${txt.slice(0, 120)}`);
    }
  } catch (err) {
    record('1c.auth-settings', 'FAIL', `Error: ${err.message}`);
  }

  // 1d & 1e. OpenAPI schema inspection + migrations + profiles/users + RPCs
  if (resolved.supabaseUrl && resolved.serviceRoleKey) {
    const svcHeaders = { apikey: resolved.serviceRoleKey };
    if (serviceMeta.isJwt) {
      svcHeaders.Authorization = `Bearer ${resolved.serviceRoleKey}`;
    }

    let openApiPaths = new Set();
    try {
      const specRes = await fetch(`${resolved.supabaseUrl}/rest/v1/`, { headers: svcHeaders });
      if (specRes.ok) {
        const spec = await specRes.json();
        openApiPaths = new Set(Object.keys(spec.paths || {}));
      }
    } catch {
      // handled below
    }

    const migrationsDir = path.join(REPO_ROOT, 'supabase', 'migrations');
    const localMigrations = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

    const migrationProbes = [
      { file: '0001_foundation.sql', pathKey: '/profiles' },
      { file: '0002_system_legal_mfa.sql', pathKey: '/legal_params' },
      { file: '0003_p1_fixes.sql', pathKey: '/rpc/admin_revoke_user_sessions' },
      { file: '0004_order_kds_payments.sql', pathKey: '/orders' },
      { file: '0005_attendance.sql', pathKey: '/attendance_punches' },
      { file: '0006_scheduling.sql', pathKey: '/shifts' },
      { file: '0007_inventory.sql', pathKey: '/stock_levels' },
      { file: '0008_payroll.sql', pathKey: '/payroll_periods' },
      { file: '0009_reports.sql', pathKey: '/report_refresh_log' },
      { file: '0010_p9_hardening_legal.sql', pathKey: '/data_retention_runs' },
    ];

    const missingMigrations = migrationProbes
      .filter((p) => !openApiPaths.has(p.pathKey))
      .map((p) => `${p.file} (${p.pathKey})`);

    if (openApiPaths.size === 0) {
      record('1d.migrations', 'FAIL', 'Could not read PostgREST OpenAPI spec with service key');
    } else if (missingMigrations.length === 0) {
      record(
        '1d.migrations',
        'PASS',
        `All ${localMigrations.length}/10 migrations detected in live schema (${openApiPaths.size} endpoints)`,
      );
    } else {
      record(
        '1d.migrations',
        'FAIL',
        `Missing migrations (${missingMigrations.length}/${localMigrations.length}): ${missingMigrations.join(', ')}`,
      );
    }

    const coreRpcs = [
      'submit_order',
      'advance_order',
      'record_payment',
      'open_cash_shift',
      'close_cash_shift',
      'punch',
      'register_device',
      'receive_goods',
      'record_waste',
      'offboard_employee',
      'admin_revoke_user_sessions',
    ];
    const missingRpcs = coreRpcs.filter((fn) => !openApiPaths.has(`/rpc/${fn}`));
    record(
      '1e.rpcs',
      missingRpcs.length === 0 ? 'PASS' : 'FAIL',
      missingRpcs.length === 0
        ? `All ${coreRpcs.length} core RPCs exposed in live PostgREST`
        : `Missing RPCs: ${missingRpcs.join(', ')}`,
    );

    const adminClient = createClient(resolved.supabaseUrl, resolved.serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profilesData, error: profErr } = await adminClient
      .from('profiles')
      .select('id, role, branch_id, is_active');
    const { data: usersData, error: usersErr } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 50,
    });

    if (!profErr && !usersErr) {
      const authIds = new Set(usersData.users.map((u) => u.id));
      const profIds = new Set((profilesData || []).map((p) => p.id));
      const usersWithoutProfile = [...authIds].filter((id) => !profIds.has(id)).length;
      const unconfirmed = usersData.users.filter((u) => !u.email_confirmed_at).length;
      const rolesSummary = (profilesData || []).map((p) => `${p.role}(active=${p.is_active})`).join(', ');
      record(
        '1e.profiles-and-users',
        usersWithoutProfile === 0 ? 'PASS' : 'FAIL',
        `auth.users=${usersData.users.length} (unconfirmed=${unconfirmed}), profiles=${profilesData?.length ?? 0} [${rolesSummary || 'none'}], auth users missing profile=${usersWithoutProfile}`,
      );
    } else {
      record(
        '1e.profiles-and-users',
        'FAIL',
        `profilesErr=${profErr?.message || 'none'}, authUsersErr=${usersErr?.message || 'none'}`,
      );
    }
  } else {
    record('1d.migrations', 'FAIL', 'Skipped: missing service key');
  }

  const failCount = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nSummary: ${results.length - failCount} PASS, ${failCount} FAIL`);
  process.exit(failCount > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal diagnose error:', err.message);
  process.exit(1);
});
