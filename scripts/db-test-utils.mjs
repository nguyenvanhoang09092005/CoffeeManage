const VALID_DB_NAME = /^[a-z][a-z0-9_]{0,62}$/;

export const AUTH_STUB_SQL = `
-- Supabase provides this publication; vanilla local PostgreSQL needs it for migration tests.
do $$ begin
  if not exists(select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;
-- Minimal authorization model for private Realtime topic policies (not a websocket server).
create schema if not exists realtime;
create table if not exists realtime.messages(id bigint generated always as identity, topic text);
alter table realtime.messages enable row level security;
create or replace function realtime.topic() returns text language sql stable as $$
 select nullif(current_setting('realtime.topic',true),'')
$$;
grant usage on schema realtime to public;
grant select,insert on realtime.messages to public;
grant execute on function realtime.topic() to public;
create schema if not exists auth;
create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb,
    jsonb_build_object(
      'sub', nullif(current_setting('request.jwt.claim.sub', true), ''),
      'aal', nullif(current_setting('request.jwt.claim.aal', true), '')
    )
  )
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;
`;

export function assertValidDbName(dbName) {
  if (!VALID_DB_NAME.test(dbName)) {
    throw new Error(`Invalid PostgreSQL database identifier: ${dbName}`);
  }
  return dbName;
}

export function buildTestDatabaseUrl(baseUrl, testDbName) {
  assertValidDbName(testDbName);
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${testDbName}`;
  return parsed.toString();
}

export function parseExpectedPassCount(sql) {
  const match = /^\s*--\s*@expect-pass:\s*(\d+)\s*$/m.exec(sql);
  if (!match) return null;
  const count = Number(match[1]);
  if (!Number.isInteger(count) || count <= 0) return null;
  return count;
}

export function resolveMissingRunnerBehavior(env) {
  if (env.REQUIRE_DB_TESTS === '1') {
    return 'fail';
  }
  if (env.SKIP_DB_TESTS === '1') {
    return 'skip';
  }
  return 'fail';
}

export function evaluateSqlTestOutput(output, exitCode, expectedPassCount) {
  const lines = output.split(/\r?\n/);
  const failLines = lines.filter((line) => line.includes('FAIL'));
  const errorLines = lines.filter((line) => /(^|\s)ERROR:\s/.test(line));
  const passLines = lines.filter((line) => /\bPASS\b/.test(line));

  const validExpected =
    typeof expectedPassCount === 'number' &&
    Number.isInteger(expectedPassCount) &&
    expectedPassCount > 0;

  const passed =
    exitCode === 0 &&
    failLines.length === 0 &&
    errorLines.length === 0 &&
    validExpected &&
    passLines.length === expectedPassCount;

  return {
    passed,
    exitCode,
    passCount: passLines.length,
    expectedPassCount: validExpected ? expectedPassCount : null,
    failLines,
    errorLines,
  };
}
