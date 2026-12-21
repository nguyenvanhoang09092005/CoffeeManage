import { useEffect, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { getHomePathForRole } from '../auth/role-home';
import type { AppRole } from '../auth/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';

export interface RoleGuardProps {
  /**
   * UX-only role gate. Real access control is enforced by PostgreSQL RLS and Fastify API.
   */
  allowedRoles?: readonly AppRole[];
}

export function RoleGuard({ allowedRoles }: RoleGuardProps) {
  const { state, recordDeniedAccess } = useAuth();
  const location = useLocation();

  const auditKey = useRef('');
  const wrongPosition = state.profile?.role === 'staff' && ((location.pathname === '/staff/kds' && state.profile.permissionTemplate !== 'barista') || (location.pathname === '/staff/cashier' && state.profile.permissionTemplate !== 'cashier'));
  const denied = state.status === 'authenticated' && !!state.profile && ((!!allowedRoles && !allowedRoles.includes(state.profile.role)) || wrongPosition);
  useEffect(() => {
    const key = `${state.profile?.id}:${location.pathname}`;
    if (denied && auditKey.current !== key) {
      auditKey.current = key;
      void recordDeniedAccess(location.pathname).catch(() => undefined);
    }
  }, [denied, location.pathname, recordDeniedAccess, state.profile?.id]);

  if (state.status === 'loading') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Đang tải phiên làm việc...</p>
      </main>
    );
  }

  if (state.status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  if (state.status === 'mfa_enroll' || state.status === 'mfa_verify') {
    return <Navigate to="/mfa" replace />;
  }

  const profile = state.profile;
  if (!profile) {
    return <Navigate to="/login" replace />;
  }

  if (profile.mustChangePassword && !location.pathname.endsWith('/account') && location.pathname !== '/account') {
    return <Navigate to={`/${profile.role}/account?force_password_change=1`} replace />;
  }

  if ((allowedRoles && !allowedRoles.includes(profile.role)) || wrongPosition) {
    const homePath = getHomePathForRole(profile.role);
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <div className="mb-1 flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                403 · Giới hạn vai trò
              </span>
            </div>
            <CardTitle>Không có quyền truy cập</CardTitle>
            <CardDescription>
              Tài khoản của bạn không có quyền mở mục này.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              to={homePath}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary transition-colors duration-150 hover:bg-secondary"
            >
              Về trang chính
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (profile.kioskPath && location.pathname !== profile.kioskPath && !location.pathname.endsWith('/account')) {
    return <Navigate to={profile.kioskPath} replace />;
  }
  return <Outlet />;
}
