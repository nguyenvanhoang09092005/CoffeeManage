import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  AUTH_STUB_SQL,
  assertValidDbName,
  buildTestDatabaseUrl,
  evaluateSqlTestOutput,
  parseExpectedPassCount,
  resolveMissingRunnerBehavior,
} from './db-test-utils.mjs';
import { runInventoryConcurrencyTest } from './test-inventory-concurrency.mjs';
import { runRefreshConcurrencyTest } from './test-refresh-concurrency.mjs';
import { runGuardedConcurrencyTest } from './test-guarded-concurrency.mjs';

const ROOT = process.cwd();
const databaseUrl = process.env.DATABASE_URL?.trim();
const dockerContainer = process.env.DOCKER_PG_CONTAINER?.trim() || 'coffee-manage-postgres-dev';
const dockerPgUser = process.env.DOCKER_PG_USER?.trim() || 'postgres';
const testDbName = assertValidDbName(process.env.DB_TEST_NAME?.trim() || 'coffee_manage_test');
const testsDir = process.env.DB_TESTS_DIR
  ? resolve(ROOT, process.env.DB_TESTS_DIR)
  : join(ROOT, 'supabase', 'tests');
const migrationsDir = join(ROOT, 'supabase', 'migrations');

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

function createRunner() {
  const hasLocalPsql = isCommandAvailable('psql', ['--version']);

  if (hasLocalPsql && databaseUrl) {
    const testUrl = buildTestDatabaseUrl(databaseUrl, testDbName);
    return {
      mode: 'psql',
      getSpawnSpec(target, extraArgs = []) {
        const url = target === 'maintenance' ? databaseUrl : testUrl;
        return { cmd: 'psql', args: [url, ...extraArgs] };
      },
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
      getSpawnSpec(target, extraArgs = []) {
        const db = target === 'maintenance' ? 'postgres' : testDbName;
        return {
          cmd: 'docker',
          args: ['exec', '-i', dockerContainer, 'psql', '-U', dockerPgUser, '-d', db, ...extraArgs],
        };
      },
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

const runner = createRunner();

if (!runner) {
  const reason =
    'neither local psql+DATABASE_URL nor running Docker container ' +
    `(${dockerContainer}) is available`;
  const behavior = resolveMissingRunnerBehavior(process.env);
  if (behavior === 'skip') {
    console.warn(
      `[test:db] WARNING: SKIP_DB_TESTS=1 is set — skipping SQL RLS tests (${reason}). Do NOT bypass in CI/release.`,
    );
    process.exit(0);
  }
  console.error(
    `[test:db] FAILED (fail-closed): ${reason}. Start Postgres ("docker compose -f docker-compose.dev.yml up -d --wait") or pass SKIP_DB_TESTS=1 explicitly for local-only checks.`,
  );
  process.exit(1);
}

console.log(`[test:db] Using runner: ${runner.mode} (isolated db: ${testDbName})`);

function dropAndRecreateTestDb() {
  const sql = [
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${testDbName}' AND pid <> pg_backend_pid();`,
    `DROP DATABASE IF EXISTS ${testDbName};`,
    `CREATE DATABASE ${testDbName};`,
  ].join('\n');

  const res = runner.runSql('maintenance', sql, ['-v', 'ON_ERROR_STOP=1']);
  if (res.status !== 0) {
    console.error(`[test:db] FAILED recreating isolated test DB ${testDbName}:`);
    console.error(res.stderr || res.stdout);
    process.exit(1);
  }
}

function dropTestDb() {
  if (process.env.KEEP_TEST_DB === '1') return;
  const sql = [
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${testDbName}' AND pid <> pg_backend_pid();`,
    `DROP DATABASE IF EXISTS ${testDbName};`,
  ].join('\n');
  runner.runSql('maintenance', sql);
}

function prepareFreshDb(migrationFiles) {
  dropAndRecreateTestDb();

  const stubResult = runner.runSql('test', AUTH_STUB_SQL, ['-v', 'ON_ERROR_STOP=1']);
  if (stubResult.status !== 0) {
    console.error('[test:db] FAILED applying auth stub:');
    console.error(stubResult.stderr || stubResult.stdout);
    return false;
  }

  for (const file of migrationFiles) {
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    const result = runner.runSql('test', sql, ['-v', 'ON_ERROR_STOP=1']);
    if (result.status !== 0) {
      console.error(`[test:db] FAILED applying migration ${file}:`);
      console.error(result.stderr || result.stdout);
      return false;
    }
  }

  // Reapply the publication-only migration to verify convergence/idempotency against real SQL.
  const prune = migrationFiles.find(f => f === '0019_realtime_publication_prune.sql');
  if (prune) {
    const repeated = runner.runSql('test', readFileSync(join(migrationsDir, prune), 'utf8'), ['-v', 'ON_ERROR_STOP=1']);
    if (repeated.status !== 0) {
      console.error('[test:db] FAILED reapplying publication pruning:', repeated.stderr || repeated.stdout);
      return false;
    }
  }

  return true;
}

let exitCode = 0;

try {
  const migrationFiles = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  console.log(`[test:db] Migrations: ${migrationFiles.join(', ')}`);

  const testFiles = readdirSync(testsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (testFiles.length === 0) {
    console.error(`[test:db] FAILED: no .sql test files found in ${testsDir}`);
    exitCode = 1;
  }

  for (const file of testFiles) {
    const sql = readFileSync(join(testsDir, file), 'utf8');
    const expectedPassCount = parseExpectedPassCount(sql);
    if (expectedPassCount === null) {
      console.error(
        `[test:db] FAILED in ${file}: missing required "-- @expect-pass: <N>" assertion count header.`,
      );
      exitCode = 1;
      continue;
    }

    if (!prepareFreshDb(migrationFiles)) {
      exitCode = 1;
      break;
    }

    console.log(`[test:db] Running SQL test: ${file} (expecting ${expectedPassCount} PASS)`);
    const result = runner.runSql('test', sql);
    const combined = `${result.stdout}\n${result.stderr}`;
    process.stdout.write(combined);

    const evaluation = evaluateSqlTestOutput(combined, result.status, expectedPassCount);
    if (!evaluation.passed) {
      exitCode = 1;
      console.error(
        `[test:db] FAILED in ${file}: pass=${evaluation.passCount}/${evaluation.expectedPassCount}, failLines=${evaluation.failLines.length}, errorLines=${evaluation.errorLines.length}, exit=${evaluation.exitCode}`,
      );
      for (const line of evaluation.failLines) {
        console.error(`  [FAIL LINE] ${line}`);
      }
      for (const line of evaluation.errorLines) {
        console.error(`  [ERROR LINE] ${line}`);
      }
    } else {
      console.log(
        `[test:db] ${file}: ${evaluation.passCount}/${evaluation.expectedPassCount} PASS, 0 FAIL, 0 ERROR`,
      );
    }
  }

  if (exitCode === 0 && !process.env.DB_TESTS_DIR) {
    if (!prepareFreshDb(migrationFiles)) {
      exitCode = 1;
    } else {
      console.log('[test:db] Running concurrent order-paid stock deduction test (2 sessions)...');
      const concResult = await runInventoryConcurrencyTest(runner);
      if (!concResult.passed) {
        exitCode = 1;
        console.error(`[test:db] FAILED concurrency test: ${concResult.message}`);
      } else {
        console.log(`[test:db] ${concResult.message}`);
      }
    }
  }
  if (exitCode === 0 && !process.env.DB_TESTS_DIR && prepareFreshDb(migrationFiles)) {
    const refresh = await runRefreshConcurrencyTest(runner);
    console.log(`[test:db] ${refresh.passed ? 'PASS' : 'FAILED'} ${refresh.message}`);
    if (!refresh.passed) exitCode = 1;
  }
  if (exitCode === 0 && !process.env.DB_TESTS_DIR) {
    if (!prepareFreshDb(migrationFiles)) exitCode=1;
    else {
      const guarded=await runGuardedConcurrencyTest(runner);
      console.log(`[test:db] ${guarded.passed?'PASS':'FAILED'} guarded write herd ${guarded.message}`);
      if (!guarded.passed) exitCode=1;
    }
  }
} finally {
  dropTestDb();
}

if (exitCode !== 0) {
  process.exit(exitCode);
}

console.log('[test:db] PASS: all migrations applied and SQL tests passed with exact assertion counts.');
