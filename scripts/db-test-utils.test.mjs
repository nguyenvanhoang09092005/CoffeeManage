import { describe, expect, it } from 'vitest';
import {
  buildTestDatabaseUrl,
  evaluateSqlTestOutput,
  parseExpectedPassCount,
  resolveMissingRunnerBehavior,
} from './db-test-utils.mjs';

describe('parseExpectedPassCount', () => {
  it('parses valid -- @expect-pass header', () => {
    const sql = '-- test header\n-- @expect-pass: 17\nselect 1;\n';
    expect(parseExpectedPassCount(sql)).toBe(17);
  });

  it('returns null when header is missing or invalid', () => {
    expect(parseExpectedPassCount('select 1;\n')).toBeNull();
    expect(parseExpectedPassCount('-- @expect-pass: 0\n')).toBeNull();
    expect(parseExpectedPassCount('-- @expect-pass: abc\n')).toBeNull();
  });
});

describe('evaluateSqlTestOutput', () => {
  it('passes when all assertions PASS and match expectedPassCount', () => {
    const output = [
      'PASS staff chỉ thấy hồ sơ của mình',
      'NOTICE:  PASS staff không tự nâng quyền',
      'PASS mọi bảng public bật RLS',
    ].join('\n');

    const result = evaluateSqlTestOutput(output, 0, 3);
    expect(result.passed).toBe(true);
    expect(result.passCount).toBe(3);
    expect(result.expectedPassCount).toBe(3);
    expect(result.failLines).toEqual([]);
    expect(result.errorLines).toEqual([]);
  });

  it('fails when passCount does not match expectedPassCount (prevents silent 0-row passes)', () => {
    const output = ['PASS assertion 1', 'PASS assertion 2'].join('\n');

    const tooFew = evaluateSqlTestOutput(output, 0, 3);
    expect(tooFew.passed).toBe(false);
    expect(tooFew.passCount).toBe(2);
    expect(tooFew.expectedPassCount).toBe(3);

    const tooMany = evaluateSqlTestOutput(output, 0, 1);
    expect(tooMany.passed).toBe(false);
  });

  it('fails when expectedPassCount is missing or <= 0', () => {
    const output = 'PASS assertion 1\n';
    expect(evaluateSqlTestOutput(output, 0, null).passed).toBe(false);
    expect(evaluateSqlTestOutput(output, 0, 0).passed).toBe(false);
  });

  it('fails when any line contains FAIL even if exit code is 0', () => {
    const output = [
      'PASS staff chỉ thấy hồ sơ của mình',
      'NOTICE:  FAIL staff tự nâng quyền',
      'PASS mọi bảng public bật RLS',
    ].join('\n');

    const result = evaluateSqlTestOutput(output, 0, 2);
    expect(result.passed).toBe(false);
    expect(result.failLines).toEqual(['NOTICE:  FAIL staff tự nâng quyền']);
  });

  it('fails when output contains FAIL with colon or inline text', () => {
    const output = 'FAIL: unprotected_table mọi bảng public bật RLS\n';
    const result = evaluateSqlTestOutput(output, 0, 1);
    expect(result.passed).toBe(false);
    expect(result.failLines).toHaveLength(1);
  });

  it('fails when output contains a PostgreSQL ERROR line even with exit code 0', () => {
    const output = [
      'PASS staff chỉ thấy hồ sơ của mình',
      'psql:rls_foundation.sql:28: ERROR:  permission denied for schema auth',
    ].join('\n');

    const result = evaluateSqlTestOutput(output, 0, 1);
    expect(result.passed).toBe(false);
    expect(result.errorLines).toHaveLength(1);
  });

  it('fails when exit code is non-zero', () => {
    const result = evaluateSqlTestOutput('PASS ok\n', 2, 1);
    expect(result.passed).toBe(false);
  });

  it('fails when output has zero PASS lines', () => {
    const result = evaluateSqlTestOutput('SET\nINSERT 0 1\n', 0, 1);
    expect(result.passed).toBe(false);
    expect(result.passCount).toBe(0);
  });
});

describe('resolveMissingRunnerBehavior', () => {
  it('fails closed by default when no skip flag is set', () => {
    expect(resolveMissingRunnerBehavior({})).toBe('fail');
  });

  it('skips only when SKIP_DB_TESTS=1 is explicitly set without REQUIRE_DB_TESTS=1', () => {
    expect(resolveMissingRunnerBehavior({ SKIP_DB_TESTS: '1' })).toBe('skip');
  });

  it('fails closed when REQUIRE_DB_TESTS=1 is set even if SKIP_DB_TESTS=1', () => {
    expect(
      resolveMissingRunnerBehavior({ REQUIRE_DB_TESTS: '1', SKIP_DB_TESTS: '1' }),
    ).toBe('fail');
  });
});

describe('buildTestDatabaseUrl', () => {
  const sampleUrl = ['postgresql', '://postgres:', 'postgres_ci_test_only', '@127.0.0.1:54322/postgres'].join('');

  it('replaces database name while preserving host, port, credentials, and query params', () => {
    const result = buildTestDatabaseUrl(`${sampleUrl}?sslmode=disable`, 'coffee_manage_test');
    expect(result).toBe(
      ['postgresql', '://postgres:', 'postgres_ci_test_only', '@127.0.0.1:54322/coffee_manage_test?sslmode=disable'].join(''),
    );
  });

  it('rejects invalid test database identifier to prevent SQL injection', () => {
    expect(() => buildTestDatabaseUrl(sampleUrl, 'bad;drop table')).toThrow();
  });
});
