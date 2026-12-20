import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { AuthActor } from './admin-users.js';

const rpcMock = vi.fn();
const maybeSingleMock = vi.fn();

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    rpc: rpcMock,
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        order: vi.fn(() => ({
          limit: vi.fn(() => ({
            maybeSingle: maybeSingleMock,
          })),
        })),
      })),
    })),
  })),
}));

import { createSupabaseReportService } from './reports.js';

const MANAGER_ACTOR: AuthActor = {
  id: '00000000-0000-0000-0000-0000000000b1',
  role: 'manager',
  branchId: '11111111-1111-1111-1111-111111111111',
  isActive: true,
  aal: 'aal1',
  passwordAuthAt: null,
};

const ADMIN_ACTOR: AuthActor = {
  id: '00000000-0000-0000-0000-0000000000a1',
  role: 'admin',
  branchId: '11111111-1111-1111-1111-111111111111',
  isActive: true,
  aal: 'aal2',
  passwordAuthAt: null,
};

describe('createSupabaseReportService caching', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    maybeSingleMock.mockReset();
    rpcMock.mockResolvedValue({ data: [], error: null });
    maybeSingleMock.mockResolvedValue({ data: { refreshed_at: '2026-12-20T00:00:00Z' }, error: null });
  });

  it('caches summary responses per role/branch/date-range and avoids redundant RPCs', async () => {
    const svc = createSupabaseReportService('https://example.supabase.co', 'svc-key', 'anon-key', {
      summaryCacheTtlMs: 15_000,
    });
    const filters = {
      from: '2026-12-01',
      to: '2026-12-20',
      branchId: '11111111-1111-1111-1111-111111111111',
    };

    await svc.getDashboardSummary(MANAGER_ACTOR, 'tok-1', filters);
    expect(rpcMock).toHaveBeenCalledTimes(9);

    // Second identical call should hit cache (0 new RPC calls)
    await svc.getDashboardSummary(MANAGER_ACTOR, 'tok-1', filters);
    expect(rpcMock).toHaveBeenCalledTimes(9);

    // Different role (admin vs manager) MUST NOT share cache entry
    await svc.getDashboardSummary(ADMIN_ACTOR, 'tok-2', filters);
    expect(rpcMock).toHaveBeenCalledTimes(18);
  });

  it('invalidates cached summaries when refreshReports succeeds', async () => {
    const svc = createSupabaseReportService('https://example.supabase.co', 'svc-key', 'anon-key', {
      summaryCacheTtlMs: 15_000,
    });
    const filters = {
      from: '2026-12-01',
      to: '2026-12-20',
      branchId: '11111111-1111-1111-1111-111111111111',
    };

    await svc.getDashboardSummary(MANAGER_ACTOR, 'tok-1', filters);
    expect(rpcMock).toHaveBeenCalledTimes(9);

    rpcMock.mockResolvedValueOnce({
      data: { refreshed_at: '2026-12-20T01:00:00Z', trigger_source: 'manual', duration_ms: 120 },
      error: null,
    });
    await svc.refreshReports(ADMIN_ACTOR, 'tok-2');
    expect(rpcMock).toHaveBeenCalledTimes(10);

    // Next summary call must re-query after refresh invalidation
    await svc.getDashboardSummary(MANAGER_ACTOR, 'tok-1', filters);
    expect(rpcMock).toHaveBeenCalledTimes(19);
  });
});
