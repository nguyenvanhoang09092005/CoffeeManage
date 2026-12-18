const VALID_DB_NAME = /^[a-z][a-z0-9_]{0,62}$/;

export const AUTH_STUB_SQL = `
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
end $$;
grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function auth.jwt() to anon, authenticated;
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

export function evaluateSqlTestOutput(output, exitCode) {
  const lines = output.split(/\r?\n/);
  const failLines = lines.filter((line) => line.includes('FAIL'));
  const errorLines = lines.filter((line) => /(^|\s)ERROR:\s/.test(line));
  const passLines = lines.filter((line) => /\bPASS\b/.test(line));

  const passed =
    exitCode === 0 &&
    failLines.length === 0 &&
    errorLines.length === 0 &&
    passLines.length > 0;

  return {
    passed,
    exitCode,
    passCount: passLines.length,
    failLines,
    errorLines,
  };
}
