import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '../auth/auth-context';
import type { AppRole, AuthClient } from '../auth/types';
import { RoleGuard } from './RoleGuard';
import { getRoleRoutes } from './role-routes';
import { getSidebarNavForRole } from '../layouts/navigation';
const roles: AppRole[] = ['staff', 'manager', 'admin'];
afterEach(cleanup);
function clientFor(role: AppRole): AuthClient {
    return {
        getSession: async () => ({ userId: role }),
        onAuthStateChange: () => () => { },
        loadProfile: async () => ({ id: role, role, branchId: 'branch-a', fullName: role, isActive: true, permissionTemplate: 'custom' }),
        getMfaState: async () => ({ currentLevel: 'aal2', verifiedTotpFactorId: 'totp' }),
        signInWithPassword: async () => ({ userId: role, error: null }),
        signOut: async () => { }, enrollTotp: async () => ({ factorId: 'f', qrCode: '', secret: '' }),
        verifyTotp: async () => ({ error: null }), updatePassword: async () => ({ error: null }),
        recordDeniedAccess: vi.fn(async () => { }),
    };
}
describe('role route matrix', () => {
    it('covers every module and never links to another area', () => {
        for (const role of roles) {
            const routes = getRoleRoutes(role);
            expect(routes.length).toBeGreaterThanOrEqual(role === 'staff' ? 16 : 19);
            expect(new Set(routes.map(r => r.path)).size).toBe(routes.length);
            for (const route of routes)
                expect(route.path.startsWith(`/${role}/`)).toBe(true);
            for (const item of getSidebarNavForRole(role))
                expect(routes.some(r => r.path === item.to)).toBe(true);
        }
        expect(getRoleRoutes('staff').some(r => ['reports', 'audit', 'branches'].includes(r.module))).toBe(false);
    });
    for (const area of roles)
        for (const route of getRoleRoutes(area))
            for (const actor of roles) {
                it(`${route.path}: ${actor} ${actor === area ? 'enters' : 'cannot enter'} ${area}`, async () => {
                    const client = clientFor(actor);
                    const load = client.loadProfile;
                    client.loadProfile = async (id) => { const profile = await load(id); return profile ? { ...profile, permissionTemplate: route.module === 'kds' ? 'barista' : route.module === 'cashier' ? 'cashier' : 'standard' } : null; };
                    render(<MemoryRouter initialEntries={[route.path]}><AuthProvider client={client}>
        <Routes><Route element={<RoleGuard allowedRoles={[area]}/>}>
          <Route path={route.path} element={<h1>protected content</h1>}/>
        </Route></Routes>
      </AuthProvider></MemoryRouter>);
                    if (actor === area)
                        expect(await screen.findByText('protected content')).toBeInTheDocument();
                    else if (actor !== area) {
                        expect(await screen.findByText('Không có quyền truy cập')).toBeInTheDocument();
                        expect(screen.queryByText('protected content')).not.toBeInTheDocument();
                        await waitFor(() => expect(client.recordDeniedAccess).toHaveBeenCalledWith(route.path));
                    }
                });
            }
    it('staff without a cashier position gets 403 and a link home', async () => {
      render(<MemoryRouter initialEntries={['/staff/cashier']}><AuthProvider client={clientFor('staff')}><Routes><Route element={<RoleGuard allowedRoles={['staff']} />}><Route path="/staff/cashier" element={<h1>cashier protected</h1>} /></Route></Routes></AuthProvider></MemoryRouter>);
      expect(await screen.findByText('Không có quyền truy cập')).toBeInTheDocument();
      expect(screen.getByRole('link',{name:'Về trang chính'})).toHaveAttribute('href','/staff/overview');
      expect(screen.queryByText('cashier protected')).not.toBeInTheDocument();
    });
});
