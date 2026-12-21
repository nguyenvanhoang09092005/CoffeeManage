export type AppRole = 'admin' | 'manager' | 'staff';

export type AssuranceLevel = 'aal1' | 'aal2' | null;

export interface AuthProfile {
  id: string;
  branchId: string | null;
  role: AppRole;
  fullName: string;
  isActive: boolean;
  mustChangePassword?: boolean;
  permissionTemplate?: string;
  kioskPath?: string | null;
}

export interface AuthSessionSummary {
  userId: string;
}

export interface MfaState {
  currentLevel: AssuranceLevel;
  verifiedTotpFactorId: string | null;
}

export interface TotpEnrollmentResult {
  factorId: string;
  qrCode: string;
  secret: string;
}

export type AuthStateChangeCallback = (
  event: string,
  session: AuthSessionSummary | null,
) => void;

export interface AuthClient {
  recordDeniedAccess?(path: string): Promise<void>;
  getSession(): Promise<AuthSessionSummary | null>;
  onAuthStateChange(cb: AuthStateChangeCallback): () => void;
  signInWithPassword(
    email: string,
    password: string,
  ): Promise<{ userId: string | null; error: unknown }>;
  signOut(): Promise<void>;
  loadProfile(userId: string): Promise<AuthProfile | null>;
  getMfaState(): Promise<MfaState>;
  enrollTotp(): Promise<TotpEnrollmentResult>;
  verifyTotp(factorId: string, code: string): Promise<{ error: unknown }>;
  updatePassword(newPassword: string): Promise<{ error: unknown }>;
}

export type AuthStatus =
  | 'loading'
  | 'unauthenticated'
  | 'mfa_enroll'
  | 'mfa_verify'
  | 'authenticated';

export interface AuthState {
  status: AuthStatus;
  profile: AuthProfile | null;
  verifiedTotpFactorId: string | null;
  sessionExpiredMessage: string | null;
}

export type ActionResult = { ok: true } | { ok: false; error: string };
