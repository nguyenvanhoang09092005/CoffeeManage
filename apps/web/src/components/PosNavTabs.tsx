import { Coffee, CreditCard, Flame } from 'lucide-react';
import { NavLink } from 'react-router';
import { cn } from '../lib/utils';

const POS_TABS = [
  { to: '/staff/order', label: 'Đặt món', icon: Coffee },
  { to: '/staff/kds', label: 'Pha chế (KDS)', icon: Flame },
  { to: '/staff/cashier', label: 'Thu ngân', icon: CreditCard },
];

export function PosNavTabs() {
  return (
    <nav
      aria-label="Màn hình bán hàng"
      className="no-print flex gap-2 overflow-x-auto pb-1"
    >
      {POS_TABS.map((tab) => {
        const Icon = tab.icon;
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
