import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const databaseUrl = process.env.DATABASE_URL?.trim();
const required = process.env.REQUIRE_DB_TESTS === '1';

if (!databaseUrl) {
  if (required) {
    console.error('[test:db] FAILED: REQUIRE_DB_TESTS=1 is set, but DATABASE_URL is missing.');
    process.exit(1);
  }
  console.log('[test:db] SKIPPED: DATABASE_URL is not set (start docker-compose.dev.yml and set DATABASE_URL to run SQL RLS tests).');
  process.exit(0);
}

const psqlCheck = spawnSync('psql', ['--version'], { encoding: 'utf8' });
if (psqlCheck.error || psqlCheck.status !== 0) {
  if (required) {
    console.error('[test:db] FAILED: psql is not installed.');
    process.exit(1);
  }
  console.log('[test:db] SKIPPED: psql CLI is not installed locally.');
  process.exit(0);
}

function runPsql(args, input) {
  const res = spawnSync('psql', [databaseUrl, ...args], {
    input,
    encoding: 'utf8',
  });
  return {
    status: res.status ?? 1,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

// 1. Bootstrap auth stub when running against plain Postgres (CI / local Docker)
const authStubSql = `
create schema if not exists auth;
create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;
grant usage on schema public to anon, authenticated;
`;

const stubResult = runPsql(['-v', 'ON_ERROR_STOP=1'], authStubSql);
if (stubResult.status !== 0) {
  console.error('[test:db] FAILED applying auth stub:');
  console.error(stubResult.stderr || stubResult.stdout);
  process.exit(1);
}

// 2. Apply migrations in deterministic filename order
const migrationsDir = join(ROOT, 'supabase', 'migrations');
const migrationFiles = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

for (const file of migrationFiles) {
  console.log(`[test:db] Applying migration: ${file}`);
  const result = runPsql(['-v', 'ON_ERROR_STOP=1', '-f', join(migrationsDir, file)]);
  if (result.status !== 0) {
    console.error(`[test:db] FAILED applying migration ${file}:`);
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
}

// 3. Execute RLS & DB tests and fail if any line contains FAIL
const testsDir = join(ROOT, 'supabase', 'tests');
const testFiles = readdirSync(testsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

let hasFailures = false;
for (const file of testFiles) {
  console.log(`[test:db] Running SQL test: ${file}`);
  const result = runPsql(['-f', join(testsDir, file)]);
  const combined = `${result.stdout}\n${result.stderr}`;
  process.stdout.write(combined);

  const failLines = combined
    .split(/\r?\n/)
    .filter((line) => /\bFAIL\b/.test(line));

  if (result.status !== 0 || failLines.length > 0) {
    hasFailures = true;
    console.error(`[test:db] FAILED in ${file} (${failLines.length} FAIL lines, exit=${result.status})`);
  }
}

if (hasFailures) {
  process.exit(1);
}

console.log('[test:db] PASS: all migrations applied and SQL tests passed.');
