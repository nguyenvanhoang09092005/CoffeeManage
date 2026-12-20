import { describe, expect, it } from 'vitest';
import { getDebounceMsForTable, getQueryKeysForTable, resolveDomainTables } from './query-keys';
describe('publication pruning', () => {
  it('subscribes only to the five retained tables across roles and domains', () => {
    const retained = new Set(['orders','cash_shifts','stock_shortages','alerts','report_refresh_log']);
    for (const role of ['admin','manager','staff'] as const) for (const domain of ['self','ops','workforce','admin'] as const) {
      for (const s of resolveDomainTables(domain, { userId: 'u', branchId: 'b', role })) expect(retained.has(s.table)).toBe(true);
    }
  });
  it('uses orders to refresh payments/invoices and batches changes within 300–500ms', () => {
    expect(getQueryKeysForTable('orders','b')).toEqual(expect.arrayContaining([['cashier-payments','b'],['cashier-invoices','b']]));
    expect(getDebounceMsForTable('orders')).toBeGreaterThanOrEqual(300);
    expect(getDebounceMsForTable('orders')).toBeLessThanOrEqual(500);
  });
});
