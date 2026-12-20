import type {
  RealtimeDomain,
  RealtimeRoleContext,
  TableSubscriptionSpec,
} from './realtime-types';

export const FORBIDDEN_REALTIME_TABLES = new Set([
  'employee_sensitive_profiles',
  'payslips',
  'payslip_lines',
  'employment_contracts',
  'advances',
  'deductions',
  'app_settings',
  'user_invites',
  'audit_log',
  'stock_movements',
]);

const toSpecs = (tables: readonly string[], filter?: string): TableSubscriptionSpec[] =>
  tables.map((table) => (filter ? { table, event: '*', filter } : { table, event: '*' }));

const OPS = ['orders', 'payments', 'cash_shifts', 'invoices', 'menu_items', 'menu_categories', 'stock_levels', 'stock_shortages'];
const WF_STAFF = ['shifts', 'leave_requests', 'shift_swaps'];
const WF_MGR = [...WF_STAFF, 'attendance_punches', 'attendance_corrections', 'devices', 'alerts', 'purchase_orders', 'stocktakes'];
const ADM = ['payroll_periods', 'manager_action_requests', 'profiles'];

export const RETAINED_REALTIME_TABLES = new Set(['orders', 'cash_shifts', 'stock_shortages', 'alerts', 'report_refresh_log']);
export function domainRefreshTables(domain: RealtimeDomain): readonly string[] {
  return domain === 'ops' ? OPS : domain === 'workforce' ? WF_MGR : domain === 'self' ? ['profiles','devices'] : ['report_refresh_log', ...ADM];
}

export function resolveDomainTables(domain: RealtimeDomain, ctx: RealtimeRoleContext): TableSubscriptionSpec[] {
  return resolveOriginalDomainTables(domain, ctx).filter(s => RETAINED_REALTIME_TABLES.has(s.table));
}

function resolveOriginalDomainTables(domain: RealtimeDomain, ctx: RealtimeRoleContext): TableSubscriptionSpec[] {
  const { userId, role, branchId } = ctx;
  const bf = branchId ? `branch_id=eq.${branchId}` : undefined;
  if (domain === 'self') {
    return [
      { table: 'profiles', event: 'UPDATE', filter: `id=eq.${userId}` },
      { table: 'devices', event: '*', filter: `user_id=eq.${userId}` },
    ];
  }
  if (domain === 'ops') return bf ? toSpecs(OPS, bf) : [];
  if (domain === 'workforce') {
    if (!bf) return [];
    return role === 'staff'
      ? [...toSpecs(WF_STAFF, bf), { table: 'attendance_corrections', event: '*', filter: `user_id=eq.${userId}` }]
      : toSpecs(WF_MGR, bf);
  }
  if (domain === 'admin' && role !== 'staff') {
    if (role === 'manager' && !bf) return [];
    return [{ table: 'report_refresh_log', event: 'INSERT' }, ...toSpecs(ADM, role === 'manager' ? bf : undefined)];
  }
  return [];
}

const BRANCH_KEY_MAP: Record<string, readonly string[]> = {
  orders: ['kds-orders', 'cashier-orders', 'cashier-payments', 'cashier-invoices'],
  payments: ['cashier-payments', 'cashier-orders'],
  cash_shifts: ['cash-shifts'],
  invoices: ['cashier-invoices'],
  menu_items: ['order-menu', 'menu-items'],
  menu_categories: ['order-menu', 'menu-categories'],
};

const FAST = new Set(['orders', 'payments', 'cash_shifts', 'invoices']);
const SLOW = new Set(['report_refresh_log', 'payroll_periods', 'manager_action_requests', 'purchase_orders', 'stocktakes']);

export function getQueryKeysForTable(table: string, branchId: string | null): ReadonlyArray<readonly unknown[]> {
  const mapped = BRANCH_KEY_MAP[table];
  return mapped ? mapped.map((k) => branchId ? [k, branchId] : [k]) : [];
}

export function getDebounceMsForTable(table: string): number {
  return table === 'profiles' ? 100 : FAST.has(table) ? 400 : SLOW.has(table) ? 1_200 : 450;
}
