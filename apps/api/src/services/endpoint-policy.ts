import type { AppRole, AuthActor } from './admin-users.js';
const ALL: AppRole[] = ['staff', 'manager', 'admin'];
const MANAGEMENT: AppRole[] = ['manager', 'admin'];
// Explicit route families; each sensitive handler retains validation, AAL2 and row scope.
export function endpointRoles(method: string, path: string): AppRole[] {
    if (/^\/(staff|manager|admin)\/context$/.test(path))
        return [path.split('/')[1] as AppRole];
    if (path.startsWith('/admin/users/')) {
        if (/\/(approve|reject|lock|unlock|reset-password|force-logout|reset-mfa|offboard)$/.test(path) || path.endsWith('/resolve') || path.endsWith('/export') || method === 'DELETE')
            return ['admin'];
        return MANAGEMENT;
    }
    if (path === '/admin/users')
        return MANAGEMENT;
    if (path === '/admin/branches' && method === 'GET')
        return MANAGEMENT;
    if (path.startsWith('/admin/'))
        return ['admin'];
    if (path.startsWith('/reports/'))
        return MANAGEMENT;
    if (path.startsWith('/payroll/')) {
        if (path.startsWith('/payroll/payslips/') || path === '/payroll/periods' && method === 'GET')
            return ALL;
        if (/\/(hours|review)$/.test(path))
            return MANAGEMENT;
        return ['admin'];
    }
    if (path.startsWith('/ops/floorplan'))
        return method === 'GET' ? ALL : MANAGEMENT;
    if (path === '/ops/kds-setting')
        return method === 'GET' ? ALL : MANAGEMENT;
    if (path === '/auth/check-new-password')
        return ALL;
    if (path.startsWith('/media/'))
        return MANAGEMENT;
    return [];
}
export function enforceEndpointScope(actor: AuthActor, input: unknown): boolean {
    if (!actor.isActive)
        return false;
    if (actor.role === 'admin')
        return true;
    if (!actor.branchId)
        return false;
    if (!input || typeof input !== 'object')
        return true;
    for (const key of ['branch_id', 'branchId', 'p_branch_id']) {
        const value = (input as Record<string, unknown>)[key];
        if (value != null && value !== actor.branchId)
            return false;
    }
    return true;
}
