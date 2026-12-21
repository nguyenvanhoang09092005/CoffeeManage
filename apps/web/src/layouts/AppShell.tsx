import {
  Coffee,
  Maximize2,
  Menu,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/auth-context';
import type { AppRole } from '../auth/types';
import { rolePath } from '../router/role-routes';
import { getRoleLabel } from '../auth/role-home';
import { Badge } from '../components/ui/badge';
import { cn } from '../lib/utils';
import { useRealtimeStatus } from '../realtime/RealtimeProvider';
import type { RealtimeConnectionStatus } from '../realtime/realtime-types';
import { getDrawerNavForRole, getPrimaryNavForRole, getSidebarNavForRole, filterPositionNav } from './navigation';

const ROUTE_INTENT_EVENT = 'coffeemanage:route-intent';
const SIDEBAR_COLLAPSED_KEY = 'coffeemanage.sidebar.collapsed';
const RAPID_OP_ROUTES = new Set(['/staff/kds', '/staff/cashier']);

function requestRoutePrefetch(to: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>(ROUTE_INTENT_EVENT, { detail: to }));
}

function readSidebarCollapsed(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
    }
  } catch {
    // ignore storage errors in restricted environments
  }
}

const RT_STATUS_META: Record<RealtimeConnectionStatus, readonly [string, string]> = {
  connected: ['Trực tuyến', 'bg-primary'],
  connecting: ['Đang kết nối', 'bg-accent'],
  reconnecting: ['Kết nối lại', 'bg-accent'],
  disconnected: ['Ngoại tuyến', 'bg-muted-foreground'],
};

export interface AppShellProps {
  appEnv: string;
  area?: AppRole;
  title?: string;
}

export function AppShell({ appEnv, area, title }: AppShellProps) {
  const { state } = useAuth();
  const location = useLocation();
  const realtimeStatus = useRealtimeStatus();
  const rtMeta = RT_STATUS_META[realtimeStatus];
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const profile = state.profile;

  const isRapidOpRoute = RAPID_OP_ROUTES.has(location.pathname);

  useEffect(() => {
    if (!isRapidOpRoute && sidebarHidden) {
      setSidebarHidden(false);
    }
  }, [isRapidOpRoute, sidebarHidden]);

  if (!profile) {
    return null;
  }

  const isManagement = profile.role === 'admin' || profile.role === 'manager';
  const showDesktopSidebar = !sidebarHidden;
  const accountPath = rolePath(profile.role, 'account');
  if (area && area !== profile.role) return null;
  const bottomTabs = getPrimaryNavForRole(profile.role);
  const sidebarItems = filterPositionNav(getSidebarNavForRole(profile.role), profile.role, profile.permissionTemplate);
  const drawerItems = filterPositionNav(getDrawerNavForRole(profile.role), profile.role, profile.permissionTemplate);

  const prefetchOnIntent = (to: string) => {
    requestRoutePrefetch(to);
  };

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      writeSidebarCollapsed(next);
      return next;
    });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground md:flex-row">
      {showDesktopSidebar ? (
        <aside
          aria-label="Thanh điều hướng bên"
          className={cn(
            'no-print hidden border-r border-border bg-card transition-[width] duration-150 md:sticky md:top-0 md:flex md:h-dvh md:shrink-0 md:flex-col',
            sidebarCollapsed ? 'md:w-16' : 'md:w-16 lg:w-60',
          )}
        >
          <div
            className={cn(
              'flex h-14 items-center border-b border-border',
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3.5',
            )}
          >
            {!sidebarCollapsed ? (
              <div className="hidden min-w-0 items-center gap-2.5 lg:flex">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
                  <Coffee className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold leading-tight">Cafe ERP</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {getRoleLabel(profile.role)}
                  </p>
                </div>
              </div>
            ) : null}
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              aria-expanded={!sidebarCollapsed}
              title={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <nav
            aria-label={profile.role === 'staff' ? 'Menu nhân viên' : 'Menu quản lý'}
            className="flex flex-1 flex-col gap-1 overflow-y-auto p-2"
          >
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={item.label}
                  aria-label={`Mở ${item.label}`}
                  onMouseEnter={() => prefetchOnIntent(item.to)}
                  onFocus={() => prefetchOnIntent(item.to)}
                  onTouchStart={() => prefetchOnIntent(item.to)}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-11 items-center rounded-lg text-sm font-medium transition-colors duration-150',
                      sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3',
                      isActive
                        ? 'bg-primary text-on-primary'
                        : 'text-foreground hover:bg-muted',
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {!sidebarCollapsed ? <span className="hidden truncate lg:inline">{item.label}</span> : null}
                </NavLink>
              );
            })}
          </nav>

          <div className="border-t border-border p-2">
            <NavLink
              to={accountPath}
              title={sidebarCollapsed ? profile.fullName || 'Tài khoản' : undefined}
              aria-label={sidebarCollapsed ? profile.fullName || 'Tài khoản' : undefined}
              onMouseEnter={() => prefetchOnIntent(accountPath)}
              onFocus={() => prefetchOnIntent(accountPath)}
              onTouchStart={() => prefetchOnIntent(accountPath)}
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center rounded-lg text-sm font-medium transition-colors duration-150',
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3',
                  isActive
                    ? 'bg-primary text-on-primary'
                    : 'text-foreground hover:bg-muted',
                )
              }
            >
              <UserCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!sidebarCollapsed ? (
                <span className="truncate">{profile.fullName || 'Tài khoản'}</span>
              ) : null}
            </NavLink>
          </div>
        </aside>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-border bg-card px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Mở menu điều hướng"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen((prev) => !prev)}
              className={cn(
                'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-foreground hover:bg-muted',
                showDesktopSidebar ? 'md:hidden' : '',
              )}
            >
              {drawerOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <span className="truncate text-base font-bold text-foreground">
              {title ?? 'Quản lý Quán Cà Phê'}
            </span>
            <Badge variant="outline" className="inline-flex">
              {getRoleLabel(profile.role)}
            </Badge>
            {appEnv !== 'production' ? (
              <Badge variant="accent" className="hidden sm:inline-flex">
                {appEnv}
              </Badge>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            {isManagement && isRapidOpRoute ? (
              <button
                type="button"
                onClick={() => setSidebarHidden((prev) => !prev)}
                aria-label={sidebarHidden ? 'Hiện thanh bên' : 'Ẩn thanh bên để mở rộng toàn màn hình'}
                title={sidebarHidden ? 'Hiện thanh bên' : 'Ẩn thanh bên'}
                className="hidden min-h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted md:inline-flex"
              >
                {sidebarHidden ? (
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{sidebarHidden ? 'Hiện thanh bên' : 'Toàn màn hình'}</span>
              </button>
            ) : null}

            <span
              role="status"
              aria-live="polite"
              data-testid="realtime-status-badge"
              data-status={realtimeStatus}
              title={rtMeta[0]}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2 py-1 text-xs font-medium text-muted-foreground"
            >
              <span className={cn('h-2 w-2 rounded-full', rtMeta[1])} aria-hidden="true" />
              <span className="hidden sm:inline">{rtMeta[0]}</span>
            </span>

            <NavLink
              to={accountPath}
              aria-label="Tài khoản và bảo mật"
              onMouseEnter={() => prefetchOnIntent(accountPath)}
              onFocus={() => prefetchOnIntent(accountPath)}
              onTouchStart={() => prefetchOnIntent(accountPath)}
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
          </div>
        </header>

        {drawerOpen ? (
          <div
            className="no-print fixed inset-0 z-40 flex bg-black/40"
            role="dialog"
            aria-modal="true"
            aria-label="Menu điều hướng"
            onClick={() => setDrawerOpen(false)}
          >
            <nav
              aria-label="Danh sách chức năng"
              className="flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-card p-3 shadow-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
                <span className="text-sm font-bold">Chức năng ({getRoleLabel(profile.role)})</span>
                <button
                  type="button"
                  aria-label="Đóng menu"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-muted"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-1 flex-col gap-1 overflow-y-auto">
                {drawerItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setDrawerOpen(false)}
                      onMouseEnter={() => prefetchOnIntent(item.to)}
                      onFocus={() => prefetchOnIntent(item.to)}
                      onTouchStart={() => prefetchOnIntent(item.to)}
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
              </div>
            </nav>
          </div>
        ) : null}

        <main className="min-w-0 flex-1 px-4 py-4 pb-20 sm:px-6 md:py-6 md:pb-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      <nav
        aria-label={isManagement ? 'Điều hướng nhanh' : 'Điều hướng nhân viên'}
        className={cn(
          'no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]',
          'md:hidden',
        )}
      >
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {bottomTabs.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onMouseEnter={() => prefetchOnIntent(item.to)}
                  onFocus={() => prefetchOnIntent(item.to)}
                  onTouchStart={() => prefetchOnIntent(item.to)}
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
          <li><button type="button" onClick={() => setDrawerOpen(true)} className="flex min-h-14 w-full flex-col items-center justify-center gap-1 text-xs"><Menu className="h-5 w-5" aria-hidden="true" />Thêm</button></li>
        </ul>
      </nav>
    </div>
  );
}
