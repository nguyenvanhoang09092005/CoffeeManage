import { describe, expect, it } from 'vitest';
import {
  buildPublicRlsAuditSql,
  evaluateRlsAuditRows,
  parseRlsAuditOutput,
} from './check-rls-audit.mjs';

describe('check-rls-audit', () => {
  it('generates SQL that inspects all public tables, RLS status, anon privileges, and authenticated policies', () => {
    const sql = buildPublicRlsAuditSql();
    expect(sql).toContain("nspname = 'public'");
    expect(sql).toContain('relrowsecurity');
    expect(sql).toContain("has_table_privilege('anon'");
    expect(sql).toContain("has_table_privilege('authenticated'");
    expect(sql).toContain('pg_policies');
  });

  it('passes when every public table has RLS enabled, anon denied, and authenticated guarded by policies', () => {
    const result = evaluateRlsAuditRows([
      {
        tableName: 'profiles',
        rlsEnabled: true,
        anonCanSelect: false,
        anonCanWrite: false,
        anonProbeBlocked: true,
        authCanAccess: true,
        authPolicyCount: 2,
        authUnauthProbeRows: 0,
        permissiveTruePolicyCount: 0,
      },
      {
        tableName: 'idempotency_keys',
        rlsEnabled: true,
        anonCanSelect: false,
        anonCanWrite: false,
        anonProbeBlocked: true,
        authCanAccess: false,
        authPolicyCount: 0,
        authUnauthProbeRows: 0,
        permissiveTruePolicyCount: 0,
      },
    ]);

    expect(result.passed).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.tableCount).toBe(2);
  });

  it('fails when any public table lacks RLS, grants anon access, or grants authenticated without policy', () => {
    const result = evaluateRlsAuditRows([
      {
        tableName: 'leaky_table',
        rlsEnabled: false,
        anonCanSelect: true,
        anonCanWrite: false,
        anonProbeBlocked: false,
        authCanAccess: true,
        authPolicyCount: 0,
        authUnauthProbeRows: 3,
        permissiveTruePolicyCount: 1,
      },
    ]);

    expect(result.passed).toBe(false);
    expect(result.violations.length).toBeGreaterThanOrEqual(5);
    expect(result.violations.join('\n')).toContain('leaky_table');
  });

  it('fails when zero public tables are inspected', () => {
    const result = evaluateRlsAuditRows([]);
    expect(result.passed).toBe(false);
    expect(result.violations[0]).toContain('No public tables found');
  });

  it('parses structured RLS_AUDIT lines from psql output', () => {
    const raw = [
      'NOTICE:  RLS_AUDIT|profiles|t|f|f|t|t|2|0|0',
      'NOTICE:  RLS_AUDIT|audit_log|t|f|f|t|t|1|0|0',
    ].join('\n');
    const rows = parseRlsAuditOutput(raw);
    expect(rows).toEqual([
      {
        tableName: 'profiles',
        rlsEnabled: true,
        anonCanSelect: false,
        anonCanWrite: false,
        anonProbeBlocked: true,
        authCanAccess: true,
        authPolicyCount: 2,
        authUnauthProbeRows: 0,
        permissiveTruePolicyCount: 0,
      },
      {
        tableName: 'audit_log',
        rlsEnabled: true,
        anonCanSelect: false,
        anonCanWrite: false,
        anonProbeBlocked: true,
        authCanAccess: true,
        authPolicyCount: 1,
        authUnauthProbeRows: 0,
        permissiveTruePolicyCount: 0,
      },
    ]);
  });
});
