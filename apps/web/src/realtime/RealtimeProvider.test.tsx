import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/auth-context';
import type { AuthClient, AuthProfile } from '../auth/types';
import {
  RealtimeProvider,
  useRealtimeDomain,
  useRealtimeStatus,
} from './RealtimeProvider';
import type {
  ChannelSubscribeStatus,
  RealtimeChannelLike,
  RealtimeClientLike,
} from './realtime-types';

function createFakeAuthClient(profile: AuthProfile | null) {
  let listener: ((event: string, session: { userId: string } | null) => void) | null = null;
  const client: AuthClient = {
    async getSession() {
      return profile ? { userId: profile.id } : null;
    },
    onAuthStateChange(cb) {
      listener = cb;
      return () => {
        listener = null;
      };
    },
    async signInWithPassword() {
      return { userId: profile?.id ?? null, error: null };
    },
    async signOut() {
      listener?.('SIGNED_OUT', null);
    },
    async loadProfile() {
      return profile;
    },
    async getMfaState() {
      return { currentLevel: 'aal2', verifiedTotpFactorId: 'f-1' };
    },
    async enrollTotp() {
      return { factorId: 'f-1', qrCode: '', secret: '', uri: '', error: null };
    },
    async verifyTotp() {
      return { error: null };
    },
    async updatePassword() {
      return { error: null };
    },
  };
  return {
    client,
    emitSignOut: () => listener?.('SIGNED_OUT', null),
  };
}

function createMockSupabase() {
  const channels: Array<{
    name: string;
    handlers: Array<{ table: string; cb: (p: { eventType: string; new?: Record<string, unknown> }) => void }>;
    subscribeCb?: (status: ChannelSubscribeStatus) => void;
  }> = [];
  const removeChannel = vi.fn(() => Promise.resolve('ok'));

  const supabase: RealtimeClientLike = {
    channel(name) {
      const rec = {
        name,
        handlers: [] as Array<{ table: string; cb: (p: { eventType: string; new?: Record<string, unknown> }) => void }>,
        subscribeCb: undefined as ((status: ChannelSubscribeStatus) => void) | undefined,
      };
      const ch: RealtimeChannelLike = {
        on(t: string, filter: unknown, cb: unknown) {
          if (t === 'postgres_changes') {
            rec.handlers.push({
              table: (filter as { table: string }).table,
              cb: cb as (p: { eventType: string; new?: Record<string, unknown> }) => void,
            });
          }
          return ch;
        },
        subscribe(cb) {
          rec.subscribeCb = cb;
          return ch;
        },
      };
      channels.push(rec);
      return ch;
    },
    removeChannel,
  };

  return { supabase, channels, removeChannel };
}

function StatusProbe() {
  const status = useRealtimeStatus();
  useRealtimeDomain('ops');
  return <div data-testid="rt-status">{status}</div>;
}

describe('RealtimeProvider integration', () => {
  it('reflects connecting -> connected status and dispatches profile-changed on self profile update', async () => {
    const profile: AuthProfile = {
      id: 'u-1',
      fullName: 'Barista Test',
      role: 'staff',
      branchId: 'b-1',
      isActive: true,
      mustChangePassword: false,
    };
    const { client: authClient, emitSignOut } = createFakeAuthClient(profile);
    const { supabase, channels, removeChannel } = createMockSupabase();
    const queryClient = new QueryClient();
    const clearSpy = vi.spyOn(queryClient, 'clear');
    const profileChangedSpy = vi.fn();
    window.addEventListener('coffeemanage:profile-changed', profileChangedSpy);

    render(
      <AuthProvider client={authClient}>
        <QueryClientProvider client={queryClient}>
          <RealtimeProvider supabaseClient={supabase}>
            <StatusProbe />
          </RealtimeProvider>
        </QueryClientProvider>
      </AuthProvider>,
    );

    // Wait for AuthProvider hydration
    await screen.findByTestId('rt-status');
    await vi.waitFor(() => {
      expect(channels.length).toBeGreaterThanOrEqual(2);
    });

    expect(screen.getByTestId('rt-status').textContent).toBe('connecting');

    act(() => {
      for (const ch of channels) {
        ch.subscribeCb?.('SUBSCRIBED');
      }
    });
    expect(screen.getByTestId('rt-status').textContent).toBe('connected');

    // Trigger self profile UPDATE -> notifies AuthProvider immediately
    const selfChannel = channels.find((c) => c.name === 'rt:self:u-1');
    const profileHandler = selfChannel?.handlers.find((h) => h.table === 'profiles');
    act(() => {
      profileHandler?.cb({ eventType: 'UPDATE', new: { id: 'u-1', is_active: false } });
    });
    expect(profileChangedSpy).toHaveBeenCalledTimes(1);

    // Sign out -> clears QueryClient cache & tears down channels
    act(() => {
      emitSignOut();
    });

    await vi.waitFor(() => {
      expect(clearSpy).toHaveBeenCalled();
      expect(removeChannel).toHaveBeenCalled();
    });

    window.removeEventListener('coffeemanage:profile-changed', profileChangedSpy);
  });
});
