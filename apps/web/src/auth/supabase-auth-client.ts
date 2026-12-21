import { getOrCreateLocalDeviceId, getDefaultDeviceLabel } from '../features/attendance/device-id';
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
  let registeredSessionId: string | null = null;
  let inFlightEnroll: Promise<TotpEnrollmentResult> | null = null;

  return {
    async recordDeniedAccess(path) { await client.rpc('record_role_denial', {p_path:path}); },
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
        queueMicrotask(() => cb(event, session?.user?.id ? { userId: session.user.id } : null));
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
      if(registeredSessionId)await client.rpc('revoke_login_session',{p_session_id:registeredSessionId}).then(()=>undefined,()=>undefined);
      registeredSessionId=null;
      await client.auth.signOut({scope:'local'});
    },

    async loadProfile(userId: string): Promise<AuthProfile | null> {
      const session = await client.auth.getSession();
      if (session.data.session) {
        const registered = await client.rpc('touch_login_session', {p_device_id:getOrCreateLocalDeviceId(), p_device_name:getDefaultDeviceLabel()});
        if (registered.data?.session_id) registeredSessionId=registered.data.session_id;
        if (registered.error) { if (registered.error.code === '42501') return null; throw new Error('Không thể kiểm tra phiên.'); }
      }
      const context = await client.rpc('get_my_role_context');
      if (context.error) { if (context.error.code === '42501' || context.error.code === 'PGRST301') return null; throw new Error('Không thể kiểm tra quyền.'); }
      if (!context.data) return null;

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
        permissionTemplate: context.data.permission_template,
        kioskPath: context.data.kiosk_path ?? null,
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
