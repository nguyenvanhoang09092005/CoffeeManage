import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  ActionResult,
  AuthClient,
  AuthState,
  TotpEnrollmentResult,
} from './types';
import {
  ChangePasswordSchema,
  GENERIC_LOGIN_ERROR,
  GENERIC_MFA_ERROR,
  GENERIC_PASSWORD_ERROR,
  LoginSchema,
  SESSION_EXPIRED_MESSAGE,
  TotpCodeSchema,
  mapLoginErrorToPublicMessage,
  resolveMfaStatus,
} from './validation';

export interface AuthContextValue {
  state: AuthState;
  signIn(email: string, password: string): Promise<ActionResult>;
  signOut(): Promise<void>;
  enrollTotp(): Promise<TotpEnrollmentResult>;
  verifyTotp(factorId: string, code: string): Promise<ActionResult>;
  changePassword(newPassword: string, confirmPassword: string): Promise<ActionResult>;
  recordDeniedAccess(path: string): Promise<void>;
  clearSessionExpiredMessage(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const INITIAL_STATE: AuthState = {
  status: 'loading',
  profile: null,
  verifiedTotpFactorId: null,
  sessionExpiredMessage: null,
};

export interface AuthProviderProps {
  client: AuthClient;
  children: ReactNode;
}

export function AuthProvider({ client, children }: AuthProviderProps) {
  const [state, setState] = useState<AuthState>(INITIAL_STATE);
  const hydrationEpoch = useRef(0);
  const hadActiveSessionRef = useRef(false);
  const explicitSignOutRef = useRef(false);

  const hydrateAuthenticatedUser = useCallback(
    async (userId: string): Promise<boolean> => {
      const epoch = ++hydrationEpoch.current;
      const profile = await client.loadProfile(userId);
      if (epoch !== hydrationEpoch.current) return false;
      if (!profile || !profile.isActive) {
        explicitSignOutRef.current = true;
        await client.signOut();
        window.dispatchEvent(new Event('coffeemanage:auth-signed-out'));
        hadActiveSessionRef.current = false;
        setState({
          status: 'unauthenticated',
          profile: null,
          verifiedTotpFactorId: null,
          sessionExpiredMessage: null,
        });
        return false;
      }

      const mfaState = await client.getMfaState();
      if (epoch !== hydrationEpoch.current) return false;
      const resolution = resolveMfaStatus(
        profile.role,
        mfaState.currentLevel,
        mfaState.verifiedTotpFactorId,
      );

      hadActiveSessionRef.current = true;

      if (resolution === 'needs_enroll') {
        setState({
          status: 'mfa_enroll',
          profile,
          verifiedTotpFactorId: null,
          sessionExpiredMessage: null,
        });
      } else if (resolution === 'needs_verify') {
        setState({
          status: 'mfa_verify',
          profile,
          verifiedTotpFactorId: mfaState.verifiedTotpFactorId,
          sessionExpiredMessage: null,
        });
      } else {
        setState({
          status: 'authenticated',
          profile,
          verifiedTotpFactorId: mfaState.verifiedTotpFactorId,
          sessionExpiredMessage: null,
        });
      }

      return true;
    },
    [client],
  );

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const session = await client.getSession();
        if (!active) return;

        if (!session) {
          setState({
            status: 'unauthenticated',
            profile: null,
            verifiedTotpFactorId: null,
            sessionExpiredMessage: null,
          });
          return;
        }

        await hydrateAuthenticatedUser(session.userId);
      } catch {
        if (!active) return;
        setState({
          status: 'unauthenticated',
          profile: null,
          verifiedTotpFactorId: null,
          sessionExpiredMessage: null,
        });
      }
    }

    void init();

    const unsubscribe = client.onAuthStateChange((event, session) => {
      if (!active) return;

      if (!session || event === 'SIGNED_OUT') {
        hydrationEpoch.current++;
        const wasLoggedIn = hadActiveSessionRef.current;
        const wasExplicit = explicitSignOutRef.current;
        hadActiveSessionRef.current = false;
        explicitSignOutRef.current = false;
        window.dispatchEvent(new Event('coffeemanage:auth-signed-out'));

        setState({
          status: 'unauthenticated',
          profile: null,
          verifiedTotpFactorId: null,
          sessionExpiredMessage:
            wasLoggedIn && !wasExplicit ? SESSION_EXPIRED_MESSAGE : null,
        });
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void hydrateAuthenticatedUser(session.userId).catch(() => undefined);
      }
    });

    const handleProfileChanged = () => {
      if (!active) return;
      void client.getSession().then((session) => {
        if (!active || !session) return;
        void hydrateAuthenticatedUser(session.userId).catch(() => undefined);
      }).catch(() => undefined);
    };
    window.addEventListener('coffeemanage:profile-changed', handleProfileChanged);
    window.addEventListener('online', handleProfileChanged);

    return () => {
      active = false;
      window.removeEventListener('coffeemanage:profile-changed', handleProfileChanged);
      window.removeEventListener('online', handleProfileChanged);
      unsubscribe();
    };
  }, [client, hydrateAuthenticatedUser]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      const parsed = LoginSchema.safeParse({ email, password });
      if (!parsed.success) {
        return { ok: false, error: GENERIC_LOGIN_ERROR };
      }

      explicitSignOutRef.current = false;
      const result = await client.signInWithPassword(
        parsed.data.email,
        parsed.data.password,
      );

      if (result.error || !result.userId) {
        return { ok: false, error: mapLoginErrorToPublicMessage(result.error) };
      }

      let hydrated = false;
      try { hydrated = await hydrateAuthenticatedUser(result.userId); } catch { return {ok:false,error:GENERIC_LOGIN_ERROR}; }
      if (!hydrated) {
        return { ok: false, error: GENERIC_LOGIN_ERROR };
      }

      return { ok: true };
    },
    [client, hydrateAuthenticatedUser],
  );

  const signOut = useCallback(async () => {
    hydrationEpoch.current++;
    explicitSignOutRef.current = true;
    hadActiveSessionRef.current = false;
    await client.signOut();
    window.dispatchEvent(new Event('coffeemanage:auth-signed-out'));
    setState({
      status: 'unauthenticated',
      profile: null,
      verifiedTotpFactorId: null,
      sessionExpiredMessage: null,
    });
  }, [client]);

  const enrollTotp = useCallback(async () => {
    return client.enrollTotp();
  }, [client]);

  const verifyTotp = useCallback(
    async (factorId: string, code: string): Promise<ActionResult> => {
      const parsed = TotpCodeSchema.safeParse({ code });
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message ?? GENERIC_MFA_ERROR,
        };
      }

      const { error } = await client.verifyTotp(factorId, parsed.data.code);
      if (error) {
        return { ok: false, error: GENERIC_MFA_ERROR };
      }

      const currentProfile = state.profile;
      if (!currentProfile) {
        return { ok: false, error: SESSION_EXPIRED_MESSAGE };
      }

      const hydrated = await hydrateAuthenticatedUser(currentProfile.id);
      if (!hydrated) {
        return { ok: false, error: SESSION_EXPIRED_MESSAGE };
      }

      return { ok: true };
    },
    [client, hydrateAuthenticatedUser, state.profile],
  );

  const changePassword = useCallback(
    async (newPassword: string, confirmPassword: string): Promise<ActionResult> => {
      const parsed = ChangePasswordSchema.safeParse({
        newPassword,
        confirmPassword,
      });
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message ?? GENERIC_PASSWORD_ERROR,
        };
      }

      const { error } = await client.updatePassword(parsed.data.newPassword);
      if (error) {
        return { ok: false, error: GENERIC_PASSWORD_ERROR };
      }

      setState((prev) =>
        prev.profile
          ? {
              ...prev,
              profile: { ...prev.profile, mustChangePassword: false },
            }
          : prev,
      );

      return { ok: true };
    },
    [client],
  );

  const clearSessionExpiredMessage = useCallback(() => {
    setState((prev) => ({ ...prev, sessionExpiredMessage: null }));
  }, []);

  const recordDeniedAccess = useCallback(async (path: string) => { await client.recordDeniedAccess?.(path); }, [client]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      recordDeniedAccess,
      signIn,
      signOut,
      enrollTotp,
      verifyTotp,
      changePassword,
      clearSessionExpiredMessage,
    }),
    [
      state,
      recordDeniedAccess,
      signIn,
      signOut,
      enrollTotp,
      verifyTotp,
      changePassword,
      clearSessionExpiredMessage,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
