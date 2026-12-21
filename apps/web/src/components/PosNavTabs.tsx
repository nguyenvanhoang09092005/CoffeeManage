import { Coffee, CreditCard, Flame } from 'lucide-react';
import { NavLink } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { useBranchKdsSetting } from '../features/operations/use-branch-kds';
import { cn } from '../lib/utils';

const POS_TABS = [
  { to: '/staff/order', label: 'Đặt món', icon: Coffee, requiresKds: false },
  { to: '/staff/kds', label: 'Pha chế (KDS)', icon: Flame, requiresKds: true },
  { to: '/staff/cashier', label: 'Thu ngân', icon: CreditCard, requiresKds: false },
];

export function PosNavTabs() {
  const { state } = useAuth();
  const branchId = state.profile?.branchId ?? '';
  const { kdsEnabled } = useBranchKdsSetting(branchId);

  return (
    <nav
      aria-label="Màn hình bán hàng"
      className="no-print flex gap-2 overflow-x-auto pb-1"
    >
      {POS_TABS.filter(tab => tab.to !== '/staff/kds' || state.profile?.permissionTemplate === 'barista').filter(tab => tab.to !== '/staff/cashier' || state.profile?.permissionTemplate === 'cashier').map((tab) => {
        const Icon = tab.icon;
        if (tab.requiresKds && !kdsEnabled) {
          return (
            <span
              key={tab.to}
              aria-disabled="true"
              title="Quy trình pha chế (KDS) đang tắt cho chi nhánh này"
              className="inline-flex min-h-11 shrink-0 cursor-not-allowed items-center gap-2 rounded-lg border border-dashed border-border bg-muted/50 px-3.5 text-sm font-medium text-muted-foreground opacity-70"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{tab.label}</span>
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase">
                Tắt
              </span>
            </span>
          );
        }

        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              cn(
                'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors duration-150',
                isActive
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-border bg-card text-foreground hover:bg-muted',
              )
            }
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
