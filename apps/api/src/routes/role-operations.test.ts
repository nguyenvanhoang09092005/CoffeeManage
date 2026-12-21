import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => db }));
import { registerRoleOperationRoutes } from './role-operations.js';
function setup(role = 'admin', aal = 'aal2') {
    const query: Record<string, unknown> = {};
    for (const name of ['select', 'order', 'range', 'eq', 'gte', 'lte'])
        query[name] = vi.fn(() => query);
    query.then = (resolve: (v: unknown) => void) => Promise.resolve(resolve({ data: [{ id: 'o', branch_id: 'b', table_label: '=FORMULA', status: 'paid', total_vnd: 30000, created_at: '2026-12-21T00:00:00Z' }], error: null }));
    db.from.mockReturnValue(query);
    db.rpc.mockResolvedValue({ error: null });
    const app = Fastify();
    registerRoleOperationRoutes(app, { auth: { verifyBearerToken: async () => ({ id: 'a', role: role as 'admin', branchId: 'b', isActive: true, aal, passwordAuthAt: null }) }, url: 'http://127.0.0.1', anon: 'test' });
    return app;
}
describe('Admin order export', () => {
    it('requires Admin AAL2', async () => { for (const [role, aal] of [['staff', 'aal2'], ['manager', 'aal2'], ['admin', 'aal1']]) {
        const app = setup(role, aal);
        expect((await app.inject({ url: '/admin/orders/export', headers: { authorization: 'Bearer fake' } })).statusCode).toBe(403);
        await app.close();
    } });
    it('returns XLSX after audit, and fails closed when audit fails', async () => { const app = setup(); const a = await app.inject({ url: '/admin/orders/export', headers: { authorization: 'Bearer fake' } }); expect(a.statusCode).toBe(200); expect(a.headers['content-type']).toContain('spreadsheetml'); expect(a.rawPayload.subarray(0, 2).toString()).toBe('PK'); expect(db.rpc).toHaveBeenCalledWith('record_workspace_export', { p_module: 'order', p_count: 1 }); db.rpc.mockResolvedValue({ error: { code: 'AUDIT_FAILED' } }); expect((await app.inject({ url: '/admin/orders/export', headers: { authorization: 'Bearer fake' } })).statusCode).toBe(503); await app.close(); });
});
