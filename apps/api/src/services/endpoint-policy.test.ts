import { describe, expect, it } from 'vitest';
import { endpointRoles, enforceEndpointScope } from './endpoint-policy.js';
import type { AuthActor } from './admin-users.js';
const actor = (role: AuthActor['role'], branchId: string | null = 'a'): AuthActor => ({ id: role, role, branchId, isActive: true, aal: 'aal2', passwordAuthAt: null });
describe('deny-by-default endpoint policy', () => {
    it('rejects unknown endpoints and cross-area contexts', () => {
        expect(endpointRoles('GET', '/future/unclassified')).toEqual([]);
        for (const area of ['staff', 'manager', 'admin'] as const)
            for (const role of ['staff', 'manager', 'admin'] as const)
                expect(endpointRoles('GET', `/${area}/context`).includes(role)).toBe(area === role);
    });
    it('rejects branch spoofing for non-admins', () => {
        expect(enforceEndpointScope(actor('staff'), { branch_id: 'b' })).toBe(false);
        expect(enforceEndpointScope(actor('manager'), { branch_id: 'b' })).toBe(false);
        expect(enforceEndpointScope(actor('admin'), { branch_id: 'b' })).toBe(true);
        expect(enforceEndpointScope(actor('manager'), { branch_id: 'a' })).toBe(true);
        expect(enforceEndpointScope({ ...actor('staff'), isActive: false }, {})).toBe(false);
    });
    it('restricts sensitive admin routes and leaves scoped services as a second boundary', () => {
        for (const route of ['/admin/settings', '/admin/audit', '/payroll/contracts'])
            expect(endpointRoles('GET', route)).toEqual(['admin']);
        expect(endpointRoles('GET', '/reports/summary')).toEqual(['manager', 'admin']);
        expect(endpointRoles('POST', '/ops/floorplan/zones')).toEqual(['manager', 'admin']);
        expect(endpointRoles('GET', '/ops/floorplan')).toEqual(['staff', 'manager', 'admin']);
    });
});
