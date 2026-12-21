import type { AppRole } from '../auth/types';
export const ROLE_MODULES = [{ "key": "overview", "label": "Tổng quan", "roles": ["staff", "manager", "admin"] }, { "key": "order", "label": "Order", "roles": ["staff", "manager", "admin"] }, { "key": "kds", "label": "Pha chế (KDS)", "roles": ["staff", "manager", "admin"] }, { "key": "cashier", "label": "Thu ngân", "roles": ["staff", "manager", "admin"] }, { "key": "menu", "label": "Thực đơn", "roles": ["staff", "manager", "admin"] }, { "key": "floorplan", "label": "Sơ đồ bàn", "roles": ["staff", "manager", "admin"] }, { "key": "users", "label": "Nhân sự", "roles": ["staff", "manager", "admin"] }, { "key": "schedule", "label": "Lịch & Ca", "roles": ["staff", "manager", "admin"] }, { "key": "attendance", "label": "Chấm công", "roles": ["staff", "manager", "admin"] }, { "key": "payroll", "label": "Lương", "roles": ["staff", "manager", "admin"] }, { "key": "inventory", "label": "Kho", "roles": ["staff", "manager", "admin"] }, { "key": "reports", "label": "Báo cáo", "roles": ["manager", "admin"] }, { "key": "branches", "label": "Chi nhánh", "roles": ["manager", "admin"] }, { "key": "settings", "label": "Cài đặt", "roles": ["staff", "manager", "admin"] }, { "key": "audit", "label": "Nhật ký Audit", "roles": ["manager", "admin"] }, { "key": "privacy", "label": "Quyền riêng tư", "roles": ["staff", "manager", "admin"] }, { "key": "notifications", "label": "Thông báo", "roles": ["staff", "manager", "admin"] }, { "key": "account", "label": "Tài khoản", "roles": ["staff", "manager", "admin"] }, { "key": "devices", "label": "Thiết bị & phiên", "roles": ["staff", "manager", "admin"] }] as const;
export type RoleModule = typeof ROLE_MODULES[number]['key'];
export interface RoleRoute {
    role: AppRole;
    module: RoleModule;
    path: string;
    label: string;
}
export function getRoleRoutes(role: AppRole): RoleRoute[] {
    return ROLE_MODULES.filter(m => (m.roles as readonly string[]).includes(role)).map(m => ({
        role, module: m.key, label: m.label,
        path: `/${role}/${role === 'staff' && m.key === 'schedule' ? 'shifts' : role === 'staff' && m.key === 'payroll' ? 'payslips' : m.key}`,
    }));
}
export function rolePath(role: AppRole, module: RoleModule): string {
    return getRoleRoutes(role).find(r => r.module === module)?.path ?? `/${role}/overview`;
}
export function routeOwner(path: string): AppRole | null {
    const area = path.split('/')[1];
    return area === 'staff' || area === 'manager' || area === 'admin' ? area : null;
}
