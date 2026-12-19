import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppRole,
  AssuranceLevel,
  AuthClient,
  AuthProfile,
  AuthStateChangeCallback,
  MfaState,
  TotpEnrollmentResult,
} from './types';

function isAppRole(value: unknown): value is AppRole {
  return value === 'admin' || value === 'manager' || value === 'staff';
}

function isAssuranceLevel(value: unknown): value is AssuranceLevel {
  return value === 'aal1' || value === 'aal2' || value === null;
}

export function createSharedSupabaseClient(
  supabaseUrl: string,
  supabaseAnonKey: string,
): SupabaseClient {
  return createClient(supabaseUrl, supabaseAnonKey || 'placeholder-anon-key', {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
    realtime: {
      params: { eventsPerSecond: 10 },
      heartbeatIntervalMs: 15_000,
    },
  });
}

export function createAuthClientFromSupabase(client: SupabaseClient): AuthClient {
  let inFlightEnroll: Promise<TotpEnrollmentResult> | null = null;

  return {
    async getSession() {
      const { data, error } = await client.auth.getSession();
      if (error || !data.session?.user?.id) {
        return null;
      }
      return { userId: data.session.user.id };
    },

    onAuthStateChange(cb: AuthStateChangeCallback) {
      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((event, session) => {
        cb(event, session?.user?.id ? { userId: session.user.id } : null);
      });
      return () => {
        subscription.unsubscribe();
      };
    },

    async signInWithPassword(email: string, password: string) {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data.user?.id) {
        return { userId: null, error: error ?? new Error('auth_failed') };
      }

      return { userId: data.user.id, error: null };
    },

    async signOut() {
      await client.auth.signOut();
    },

    async loadProfile(userId: string): Promise<AuthProfile | null> {
      // Auto-reactivate expired suspension if RPC is available
      await client.rpc('sync_my_suspension_status').then(
        () => undefined,
        () => undefined,
      );

      let data: Record<string, unknown> | null = null;
      const extended = await client
        .from('profiles')
        .select('id, branch_id, role, full_name, is_active, must_change_password, deleted_at')
        .eq('id', userId)
        .maybeSingle();

      if (extended.error) {
        const fallback = await client
          .from('profiles')
          .select('id, branch_id, role, full_name, is_active')
          .eq('id', userId)
          .maybeSingle();
        if (fallback.error || !fallback.data) return null;
        data = fallback.data as Record<string, unknown>;
      } else {
        data = extended.data as Record<string, unknown> | null;
      }

      if (!data || !isAppRole(data.role) || data.deleted_at) {
        return null;
      }

      return {
        id: String(data.id),
        branchId: data.branch_id ? String(data.branch_id) : null,
        role: data.role,
        fullName: String(data.full_name ?? ''),
        isActive: Boolean(data.is_active),
        mustChangePassword: Boolean(data.must_change_password),
      };
    },

    async getMfaState(): Promise<MfaState> {
      const [aalRes, factorsRes] = await Promise.all([
        client.auth.mfa.getAuthenticatorAssuranceLevel(),
        client.auth.mfa.listFactors(),
      ]);

      const currentLevel = isAssuranceLevel(aalRes.data?.currentLevel)
        ? aalRes.data.currentLevel
        : null;

      const verifiedTotp = factorsRes.data?.totp?.find(
        (factor) => factor.status === 'verified',
      );

      return {
        currentLevel,
        verifiedTotpFactorId: verifiedTotp?.id ?? null,
      };
    },

    async enrollTotp(): Promise<TotpEnrollmentResult> {
      if (inFlightEnroll) {
        return inFlightEnroll;
      }

      const enrollPromise = (async (): Promise<TotpEnrollmentResult> => {
        const factorsRes = await client.auth.mfa.listFactors();
        const staleUnverified = (factorsRes.data?.all ?? []).filter(
          (factor) =>
            factor.factor_type === 'totp' && factor.status === 'unverified',
        );
        for (const factor of staleUnverified) {
          await client.auth.mfa.unenroll({ factorId: factor.id });
        }

        const { data, error } = await client.auth.mfa.enroll({
          factorType: 'totp',
          friendlyName: 'Cafe ERP',
        });

        if (error || !data?.id || !data.totp?.qr_code || !data.totp?.secret) {
          throw new Error('Không thể khởi tạo mã xác thực hai lớp.');
        }

        const qrCode = data.totp.qr_code;
        if (!qrCode.startsWith('data:image/')) {
          throw new Error('Định dạng mã QR không hợp lệ.');
        }

        return {
          factorId: data.id,
          qrCode,
          secret: data.totp.secret,
        };
      })();

      inFlightEnroll = enrollPromise;
      try {
        return await enrollPromise;
      } finally {
        if (inFlightEnroll === enrollPromise) {
          inFlightEnroll = null;
        }
      }
    },

    async verifyTotp(factorId: string, code: string) {
      const { error } = await client.auth.mfa.challengeAndVerify({
        factorId,
        code: code.trim(),
      });
      return { error };
    },

    async updatePassword(newPassword: string) {
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (!error) {
        await client.rpc('clear_must_change_password').then(
          () => undefined,
          () => undefined,
        );
      }
      return { error };
    },
  };
}

export function createSupabaseAuthClient(
  supabaseUrl: string,
  supabaseAnonKey: string,
): AuthClient {
  return createAuthClientFromSupabase(
    createSharedSupabaseClient(supabaseUrl, supabaseAnonKey),
  );
}
