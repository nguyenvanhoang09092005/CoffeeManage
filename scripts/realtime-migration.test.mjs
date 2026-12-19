import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATION_PATH = join(
  process.cwd(),
  'supabase',
  'migrations',
  '0017_realtime_sync.sql',
);

const FORBIDDEN_SENSITIVE_TABLES = [
  'employee_sensitive_profiles',
  'payslips',
  'payslip_lines',
  'employment_contracts',
  'advances',
  'deductions',
  'app_settings',
  'user_invites',
  'audit_log',
  'stock_movements',
];

describe('0017_realtime_sync.sql security & publication verification', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  const sqlWithoutComments = sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');

  it('never adds forbidden sensitive or high-volume log tables to supabase_realtime', () => {
    const publicationBlock = sqlWithoutComments.slice(
      0,
      sqlWithoutComments.indexOf('alter table public.orders replica identity full'),
    );
    for (const table of FORBIDDEN_SENSITIVE_TABLES) {
      expect(publicationBlock).not.toContain(`'${table}'`);
    }
  });

  it('enables REPLICA IDENTITY FULL on tables with DELETE + branch_id filter', () => {
    expect(sqlWithoutComments).toMatch(/alter table public\.orders replica identity full/i);
    expect(sqlWithoutComments).toMatch(/alter table public\.shifts replica identity full/i);
    expect(sqlWithoutComments).toMatch(/alter table public\.menu_items replica identity full/i);
    expect(sqlWithoutComments).toMatch(/alter table public\.menu_categories replica identity full/i);
  });

  it('uses CONCURRENTLY for Materialized View refreshes and revokes public/anon execution', () => {
    expect(sqlWithoutComments).toMatch(/refresh materialized view concurrently reporting\.mv_revenue_daily/i);
    expect(sqlWithoutComments).toMatch(/refresh materialized view concurrently reporting\.mv_labor_cost_monthly/i);
    expect(sqlWithoutComments).toMatch(/revoke all on function public\.refresh_report_views_fast\(\) from public, anon/i);
  });
});
