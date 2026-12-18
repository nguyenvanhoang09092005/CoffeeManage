import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AUTH_STUB_SQL,
  assertValidDbName,
  buildTestDatabaseUrl,
  resolveMissingRunnerBehavior,
} from './db-test-utils.mjs';

export function buildPublicRlsAuditSql() {
  return `
DO $$
DECLARE
  rec RECORD;
  v_anon_select boolean;
  v_anon_write boolean;
  v_anon_blocked boolean;
  v_auth_access boolean;
  v_auth_select boolean;
  v_auth_policies integer;
  v_auth_unauth_rows bigint;
  v_permissive_true integer;
BEGIN
  FOR rec IN
    SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
    ORDER BY c.relname
  LOOP
    v_anon_select := has_table_privilege('anon', format('public.%I', rec.table_name), 'SELECT');
    v_anon_write := has_table_privilege('anon', format('public.%I', rec.table_name), 'INSERT, UPDATE, DELETE, TRUNCATE');
    v_auth_access := has_table_privilege('authenticated', format('public.%I', rec.table_name), 'SELECT, INSERT, UPDATE, DELETE');
    v_auth_select := has_table_privilege('authenticated', format('public.%I', rec.table_name), 'SELECT');

    SELECT count(*)::integer INTO v_auth_policies
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = rec.table_name
      AND ('authenticated' = ANY(p.roles) OR 'public' = ANY(p.roles));

    SELECT count(*)::integer INTO v_permissive_true
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = rec.table_name
      AND p.permissive = 'PERMISSIVE'
      AND (
        lower(btrim(coalesce(p.qual, ''))) IN ('true', '(true)')
        OR lower(btrim(coalesce(p.with_check, ''))) IN ('true', '(true)')
      );

    v_anon_blocked := false;
    BEGIN
      EXECUTE 'SET LOCAL ROLE anon';
      EXECUTE format('SELECT 1 FROM public.%I LIMIT 1', rec.table_name);
      EXECUTE 'RESET ROLE';
    EXCEPTION
      WHEN insufficient_privilege THEN
        v_anon_blocked := true;
        EXECUTE 'RESET ROLE';
    END;

    v_auth_unauth_rows := 0;
    IF v_auth_select THEN
      BEGIN
        EXECUTE 'SET LOCAL ROLE authenticated';
        PERFORM set_config('request.jwt.claim.sub', '', true);
        PERFORM set_config('request.jwt.claims', '', true);
        EXECUTE format('SELECT count(*) FROM public.%I', rec.table_name) INTO v_auth_unauth_rows;
        EXECUTE 'RESET ROLE';
      EXCEPTION
        WHEN insufficient_privilege THEN
          v_auth_unauth_rows := 0;
          EXECUTE 'RESET ROLE';
      END;
    END IF;

    RAISE NOTICE 'RLS_AUDIT|%|%|%|%|%|%|%|%|%',
      rec.table_name,
      rec.rls_enabled,
      v_anon_select,
      v_anon_write,
      v_anon_blocked,
      v_auth_access,
      v_auth_policies,
      v_auth_unauth_rows,
      v_permissive_true;
  END LOOP;
END $$;
`;
}

function parsePgBool(token) {
  return token === 't' || token === 'true';
}

export function parseRlsAuditOutput(output) {
  const rows = [];
  for (const line of output.split(/\r?\n/)) {
    const idx = line.indexOf('RLS_AUDIT|');
    if (idx === -1) continue;
    const parts = line.slice(idx + 'RLS_AUDIT|'.length).trim().split('|');
    if (parts.length !== 9) continue;
    rows.push({
      tableName: parts[0],
      rlsEnabled: parsePgBool(parts[1]),
      anonCanSelect: parsePgBool(parts[2]),
      anonCanWrite: parsePgBool(parts[3]),
      anonProbeBlocked: parsePgBool(parts[4]),
      authCanAccess: parsePgBool(parts[5]),
      authPolicyCount: Number.parseInt(parts[6], 10),
      authUnauthProbeRows: Number.parseInt(parts[7], 10),
      permissiveTruePolicyCount: Number.parseInt(parts[8], 10),
    });
  }
  return rows;
}

export function evaluateRlsAuditRows(rows) {
  const violations = [];
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      passed: false,
      tableCount: 0,
      violations: ['No public tables found to audit'],
    };
  }

  for (const row of rows) {
    if (!row.rlsEnabled) {
      violations.push(`public.${row.tableName}: RLS is NOT enabled`);
    }
    if (row.anonCanSelect) {
      violations.push(`public.${row.tableName}: anon role has SELECT privilege`);
    }
    if (row.anonCanWrite) {
      violations.push(`public.${row.tableName}: anon role has write privilege`);
    }
    if (!row.anonProbeBlocked) {
      violations.push(`public.${row.tableName}: anon SELECT probe was NOT blocked`);
    }
    if (row.authCanAccess && row.authPolicyCount <= 0) {
      violations.push(
        `public.${row.tableName}: authenticated has table privilege without any RLS policy`,
      );
    }
    if (row.authUnauthProbeRows > 0) {
      violations.push(
        `public.${row.tableName}: authenticated without JWT sub read ${row.authUnauthProbeRows} row(s)`,
      );
    }
    if (row.permissiveTruePolicyCount > 0) {
      violations.push(
        `public.${row.tableName}: has ${row.permissiveTruePolicyCount} permissive policy using literal true`,
      );
    }
  }

  return {
    passed: violations.length === 0,
    tableCount: rows.length,
    violations,
  };
}

function isCommandAvailable(cmd, args) {
  const res = spawnSync(cmd, args, { encoding: 'utf8' });
  return !res.error && res.status === 0;
}

function isDockerContainerRunning(name) {
  const res = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', name], {
    encoding: 'utf8',
  });
  return !res.error && res.status === 0 && res.stdout.trim() === 'true';
}

function createRunner(testDbName) {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const dockerContainer = process.env.DOCKER_PG_CONTAINER?.trim() || 'coffee-manage-postgres-dev';
  const dockerPgUser = process.env.DOCKER_PG_USER?.trim() || 'postgres';
  const hasLocalPsql = isCommandAvailable('psql', ['--version']);

  if (hasLocalPsql && databaseUrl) {
    const testUrl = buildTestDatabaseUrl(databaseUrl, testDbName);
    return {
      mode: 'psql',
      runSql(target, sql, extraArgs = []) {
        const url = target === 'maintenance' ? databaseUrl : testUrl;
        const res = spawnSync('psql', [url, ...extraArgs], {
          input: sql,
          encoding: 'utf8',
        });
        return {
          status: res.status ?? 1,
          stdout: res.stdout ?? '',
          stderr: res.stderr ?? '',
        };
      },
    };
  }

  if (isDockerContainerRunning(dockerContainer)) {
    return {
      mode: `docker:${dockerContainer}`,
      runSql(target, sql, extraArgs = []) {
        const db = target === 'maintenance' ? 'postgres' : testDbName;
        const res = spawnSync(
          'docker',
          ['exec', '-i', dockerContainer, 'psql', '-U', dockerPgUser, '-d', db, ...extraArgs],
          {
            input: sql,
            encoding: 'utf8',
          },
        );
        return {
          status: res.status ?? 1,
          stdout: res.stdout ?? '',
          stderr: res.stderr ?? '',
        };
      },
    };
  }

  return null;
}

function main() {
  const root = process.cwd();
  const testDbName = assertValidDbName(
    process.env.RLS_AUDIT_DB_NAME?.trim() || 'coffee_manage_rls_audit',
  );
  const runner = createRunner(testDbName);

  if (!runner) {
    const reason = 'neither local psql+DATABASE_URL nor running Docker Postgres container is available';
    const behavior = resolveMissingRunnerBehavior(process.env);
    if (behavior === 'skip') {
      console.warn(`[check:rls] WARNING: SKIP_DB_TESTS=1 is set — skipping RLS audit (${reason}).`);
      process.exit(0);
    }
    console.error(`[check:rls] FAILED (fail-closed): ${reason}.`);
    process.exit(1);
  }

  console.log(`[check:rls] Using runner: ${runner.mode} (isolated db: ${testDbName})`);
  const migrationsDir = join(root, 'supabase', 'migrations');
  const migrationFiles = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const recreateSql = [
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${testDbName}' AND pid <> pg_backend_pid();`,
    `DROP DATABASE IF EXISTS ${testDbName};`,
    `CREATE DATABASE ${testDbName};`,
  ].join('\n');

  let exitCode = 0;
  try {
    const initRes = runner.runSql('maintenance', recreateSql, ['-v', 'ON_ERROR_STOP=1']);
    if (initRes.status !== 0) {
      console.error('[check:rls] FAILED creating audit DB:', initRes.stderr || initRes.stdout);
      process.exit(1);
    }

    const stubRes = runner.runSql('test', AUTH_STUB_SQL, ['-v', 'ON_ERROR_STOP=1']);
    if (stubRes.status !== 0) {
      console.error('[check:rls] FAILED applying auth stub:', stubRes.stderr || stubRes.stdout);
      process.exit(1);
    }

    for (const file of migrationFiles) {
      const sql = readFileSync(join(migrationsDir, file), 'utf8');
      const res = runner.runSql('test', sql, ['-v', 'ON_ERROR_STOP=1']);
      if (res.status !== 0) {
        console.error(`[check:rls] FAILED applying migration ${file}:`, res.stderr || res.stdout);
        process.exit(1);
      }
    }

    const auditRes = runner.runSql('test', buildPublicRlsAuditSql(), ['-v', 'ON_ERROR_STOP=1']);
    if (auditRes.status !== 0) {
      console.error('[check:rls] FAILED running audit query:', auditRes.stderr || auditRes.stdout);
      process.exit(1);
    }

    const combined = `${auditRes.stdout}\n${auditRes.stderr}`;
    const rows = parseRlsAuditOutput(combined);
    const evaluation = evaluateRlsAuditRows(rows);

    if (!evaluation.passed) {
      exitCode = 1;
      console.error(`[check:rls] FAILED (${evaluation.violations.length} violation(s)):`);
      for (const violation of evaluation.violations) {
        console.error(`  - ${violation}`);
      }
    } else {
      console.log(
        `[check:rls] PASS: audited ${evaluation.tableCount} public tables — all have RLS enabled, anon denied, and authenticated restricted by policies.`,
      );
    }
  } finally {
    const dropSql = [
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${testDbName}' AND pid <> pg_backend_pid();`,
      `DROP DATABASE IF EXISTS ${testDbName};`,
    ].join('\n');
    runner.runSql('maintenance', dropSql);
  }

  if (exitCode !== 0) {
    process.exit(exitCode);
  }
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  main();
}
