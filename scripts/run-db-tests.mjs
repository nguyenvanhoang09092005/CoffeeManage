import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  AUTH_STUB_SQL,
  assertValidDbName,
  buildTestDatabaseUrl,
  evaluateSqlTestOutput,
} from './db-test-utils.mjs';

const ROOT = process.cwd();
const databaseUrl = process.env.DATABASE_URL?.trim();
const required = process.env.REQUIRE_DB_TESTS === '1';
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

const runner = createRunner();

if (!runner) {
  const reason =
    'neither local psql+DATABASE_URL nor running Docker container ' +
    `(${dockerContainer}) is available`;
  if (required) {
    console.error(`[test:db] FAILED: REQUIRE_DB_TESTS=1 is set, but ${reason}.`);
    process.exit(1);
  }
  console.log(
    `[test:db] SKIPPED: ${reason}. Run "docker compose -f docker-compose.dev.yml up -d --wait" to enable local SQL RLS tests.`,
  );
  process.exit(0);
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

let exitCode = 0;

try {
  // 1. Fresh isolated test database
  dropAndRecreateTestDb();

  // 2. Bootstrap auth stub (mirrors Supabase auth schema for plain Postgres)
  const stubResult = runner.runSql('test', AUTH_STUB_SQL, ['-v', 'ON_ERROR_STOP=1']);
  if (stubResult.status !== 0) {
    console.error('[test:db] FAILED applying auth stub:');
    console.error(stubResult.stderr || stubResult.stdout);
    exitCode = 1;
  }

  // 3. Apply migrations in deterministic filename order
  if (exitCode === 0) {
    const migrationFiles = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of migrationFiles) {
      console.log(`[test:db] Applying migration: ${file}`);
      const sql = readFileSync(join(migrationsDir, file), 'utf8');
      const result = runner.runSql('test', sql, ['-v', 'ON_ERROR_STOP=1']);
      if (result.status !== 0) {
        console.error(`[test:db] FAILED applying migration ${file}:`);
        console.error(result.stderr || result.stdout);
        exitCode = 1;
        break;
      }
    }
  }

  // 4. Execute SQL RLS tests and fail on any FAIL / ERROR line or 0 PASS lines
  if (exitCode === 0) {
    const testFiles = readdirSync(testsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    if (testFiles.length === 0) {
      console.error(`[test:db] FAILED: no .sql test files found in ${testsDir}`);
      exitCode = 1;
    }

    for (const file of testFiles) {
      console.log(`[test:db] Running SQL test: ${file}`);
      const sql = readFileSync(join(testsDir, file), 'utf8');
      const result = runner.runSql('test', sql);
      const combined = `${result.stdout}\n${result.stderr}`;
      process.stdout.write(combined);

      const evaluation = evaluateSqlTestOutput(combined, result.status);
      if (!evaluation.passed) {
        exitCode = 1;
        console.error(
          `[test:db] FAILED in ${file}: pass=${evaluation.passCount}, failLines=${evaluation.failLines.length}, errorLines=${evaluation.errorLines.length}, exit=${evaluation.exitCode}`,
        );
        for (const line of evaluation.failLines) {
          console.error(`  [FAIL LINE] ${line}`);
        }
        for (const line of evaluation.errorLines) {
          console.error(`  [ERROR LINE] ${line}`);
        }
      } else {
        console.log(`[test:db] ${file}: ${evaluation.passCount} PASS, 0 FAIL, 0 ERROR`);
      }
    }
  }
} finally {
  dropTestDb();
}

if (exitCode !== 0) {
  process.exit(exitCode);
}

console.log('[test:db] PASS: all migrations applied and SQL tests passed.');
