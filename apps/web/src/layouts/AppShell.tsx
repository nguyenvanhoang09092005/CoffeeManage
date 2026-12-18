import { Coffee, UserCircle2 } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { getRoleLabel } from '../auth/role-home';
import { Badge } from '../components/ui/badge';
import { cn } from '../lib/utils';
import { getPrimaryNavForRole, getSidebarNavForRole } from './navigation';

export interface AppShellProps {
  appEnv: string;
}

export function AppShell({ appEnv }: AppShellProps) {
  const { state } = useAuth();
  const profile = state.profile;

  if (!profile) {
    return null;
  }

  const isManagement = profile.role === 'admin' || profile.role === 'manager';
  const bottomTabs = getPrimaryNavForRole(profile.role);
  const sidebarItems = getSidebarNavForRole(profile.role);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground md:flex-row">
      {isManagement ? (
        <aside className="no-print hidden border-r border-border bg-card md:flex md:w-60 md:shrink-0 md:flex-col">
          <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Coffee className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight">Cafe ERP</p>
              <p className="truncate text-xs text-muted-foreground">
                {getRoleLabel(profile.role)}
              </p>
            </div>
          </div>

          <nav
            aria-label="Menu quản lý"
            className="flex flex-1 flex-col gap-1 p-3"
          >
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150',
                      isActive
                        ? 'bg-primary text-on-primary'
                        : 'text-foreground hover:bg-muted',
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="border-t border-border p-3">
            <NavLink
              to="/account"
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150',
                  isActive
                    ? 'bg-primary text-on-primary'
                    : 'text-foreground hover:bg-muted',
                )
              }
            >
              <UserCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{profile.fullName || 'Tài khoản'}</span>
            </NavLink>
          </div>
        </aside>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-border bg-card px-4">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-base font-bold text-foreground">
              Quản lý Quán Cà Phê
            </span>
            <Badge variant="outline" className="hidden sm:inline-flex">
              {getRoleLabel(profile.role)}
            </Badge>
            {appEnv !== 'production' ? (
              <Badge variant="accent" className="hidden sm:inline-flex">
                {appEnv}
              </Badge>
            ) : null}
          </div>

          <NavLink
            to="/account"
            aria-label="Tài khoản và bảo mật"
            className={({ isActive }) =>
              cn(
                'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors duration-150',
                isActive
                  ? 'bg-primary text-on-primary'
                  : 'text-foreground hover:bg-muted',
              )
            }
          >
            <UserCircle2 className="h-5 w-5" aria-hidden="true" />
            <span className="hidden sm:inline">Tài khoản</span>
          </NavLink>
        </header>

        <main className="flex-1 px-4 py-4 pb-20 md:p-6 md:pb-6">
          <Outlet />
        </main>
      </div>

      <nav
        aria-label={isManagement ? 'Điều hướng nhanh' : 'Điều hướng nhân viên'}
        className={cn(
          'no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]',
          isManagement ? 'md:hidden' : '',
        )}
      >
        <ul className="mx-auto grid max-w-xl grid-cols-4">
          {bottomTabs.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-1.5 text-xs font-medium transition-colors duration-150',
                      isActive
                        ? 'text-accent'
                        : 'text-muted-foreground hover:text-foreground',
                    )
                  }
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
