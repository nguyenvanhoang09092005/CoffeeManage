import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createAuthClientFromSupabase } from './supabase-auth-client';

function createMockSupabaseForMfa(overrides: {
  allFactors?: Array<{ id: string; factor_type: string; status: string }>;
  enrollDelayMs?: number;
} = {}) {
  const listFactors = vi.fn(async () => ({
    data: {
      all: overrides.allFactors ?? [],
      totp: (overrides.allFactors ?? []).filter((f) => f.status === 'verified'),
    },
    error: null,
  }));

  const unenroll = vi.fn(async () => ({ data: { id: 'removed' }, error: null }));

  const enroll = vi.fn(async () => {
    if (overrides.enrollDelayMs) {
      await new Promise((resolve) => setTimeout(resolve, overrides.enrollDelayMs));
    }
    return {
      data: {
        id: 'factor-fresh',
        totp: {
          qr_code: 'data:image/svg+xml;utf-8,<svg></svg>',
          secret: 'JBSWY3DPEHPK3PXP',
        },
      },
      error: null,
    };
  });

  const supabase = {
    auth: {
      mfa: {
        listFactors,
        unenroll,
        enroll,
      },
    },
  } as unknown as SupabaseClient;

  return { supabase, listFactors, unenroll, enroll };
}

describe('createAuthClientFromSupabase.enrollTotp', () => {
  it('unenrolls stale unverified TOTP factors before enrolling a new factor', async () => {
    const { supabase, unenroll, enroll } = createMockSupabaseForMfa({
      allFactors: [
        { id: 'stale-1', factor_type: 'totp', status: 'unverified' },
        { id: 'verified-1', factor_type: 'totp', status: 'verified' },
      ],
    });

    const authClient = createAuthClientFromSupabase(supabase);
    const result = await authClient.enrollTotp();

    expect(unenroll).toHaveBeenCalledTimes(1);
    expect(unenroll).toHaveBeenCalledWith({ factorId: 'stale-1' });
    expect(enroll).toHaveBeenCalledTimes(1);
    expect(result.factorId).toBe('factor-fresh');
  });

  it('deduplicates concurrent enrollTotp calls (React.StrictMode double-effect)', async () => {
    const { supabase, enroll } = createMockSupabaseForMfa({
      enrollDelayMs: 25,
    });

    const authClient = createAuthClientFromSupabase(supabase);
    const [r1, r2] = await Promise.all([
      authClient.enrollTotp(),
      authClient.enrollTotp(),
    ]);

    expect(enroll).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
  });
});
