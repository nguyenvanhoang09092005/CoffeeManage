import { describe, expect, it } from 'vitest';
import {
  buildTestDatabaseUrl,
  evaluateSqlTestOutput,
} from './db-test-utils.mjs';

describe('evaluateSqlTestOutput', () => {
  it('passes when all assertions PASS and there are no FAIL or ERROR lines', () => {
    const output = [
      'PASS staff chỉ thấy hồ sơ của mình',
      'NOTICE:  PASS staff không tự nâng quyền',
      'PASS mọi bảng public bật RLS',
    ].join('\n');

    const result = evaluateSqlTestOutput(output, 0);
    expect(result.passed).toBe(true);
    expect(result.passCount).toBe(3);
    expect(result.failLines).toEqual([]);
    expect(result.errorLines).toEqual([]);
  });

  it('fails when any line contains FAIL even if exit code is 0', () => {
    const output = [
      'PASS staff chỉ thấy hồ sơ của mình',
      'NOTICE:  FAIL staff tự nâng quyền',
      'PASS mọi bảng public bật RLS',
    ].join('\n');

    const result = evaluateSqlTestOutput(output, 0);
    expect(result.passed).toBe(false);
    expect(result.failLines).toEqual(['NOTICE:  FAIL staff tự nâng quyền']);
  });

  it('fails when output contains FAIL with colon or inline text', () => {
    const output = 'FAIL: unprotected_table mọi bảng public bật RLS\n';
    const result = evaluateSqlTestOutput(output, 0);
    expect(result.passed).toBe(false);
    expect(result.failLines).toHaveLength(1);
  });

  it('fails when output contains a PostgreSQL ERROR line even with exit code 0', () => {
    const output = [
      'PASS staff chỉ thấy hồ sơ của mình',
      'psql:rls_foundation.sql:28: ERROR:  permission denied for schema auth',
    ].join('\n');

    const result = evaluateSqlTestOutput(output, 0);
    expect(result.passed).toBe(false);
    expect(result.errorLines).toHaveLength(1);
  });

  it('fails when exit code is non-zero', () => {
    const result = evaluateSqlTestOutput('PASS ok\n', 2);
    expect(result.passed).toBe(false);
  });

  it('fails when output has zero PASS lines', () => {
    const result = evaluateSqlTestOutput('SET\nINSERT 0 1\n', 0);
    expect(result.passed).toBe(false);
    expect(result.passCount).toBe(0);
  });
});

describe('buildTestDatabaseUrl', () => {
  it('replaces database name while preserving host, port, credentials, and query params', () => {
    const result = buildTestDatabaseUrl(
      'postgresql://postgres:secret@127.0.0.1:54322/postgres?sslmode=disable',
      'coffee_manage_test',
    );
    expect(result).toBe(
      'postgresql://postgres:secret@127.0.0.1:54322/coffee_manage_test?sslmode=disable',
    );
  });

  it('rejects invalid test database identifier to prevent SQL injection', () => {
    expect(() =>
      buildTestDatabaseUrl('postgresql://postgres:secret@127.0.0.1:54322/postgres', 'bad;drop table'),
    ).toThrow();
  });
});
