import type { FastifyInstance } from 'fastify';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { AuthVerifier } from '../services/admin-users.js';
import { buildXlsxBuffer } from '../services/report-export.js';
const Query = z.object({ branch_id: z.guid().optional(), status: z.enum(['open', 'sent', 'preparing', 'ready', 'served', 'paid', 'void']).optional(), from: z.iso.datetime().optional(), to: z.iso.datetime().optional() }).strict();
export function registerRoleOperationRoutes(app: FastifyInstance, deps: {
    auth: AuthVerifier;
    url: string;
    anon: string;
}) {
    app.get('/admin/orders/export', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
        const token = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')?.[1];
        const actor = token ? await deps.auth.verifyBearerToken(token) : null;
        if (!actor)
            return reply.status(401).send({ error: { code: 'UNAUTHORIZED' } });
        if (actor.role !== 'admin' || actor.aal !== 'aal2')
            return reply.status(403).send({ error: { code: 'FORBIDDEN' } });
        const parsed = Query.safeParse(req.query);
        if (!parsed.success)
            return reply.status(400).send({ error: { code: 'VALIDATION_ERROR' } });
        const db = createClient(deps.url, deps.anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
        const rows: Array<{
            id: string;
            branch_id: string;
            table_label: string | null;
            status: string;
            total_vnd: number;
            created_at: string;
        }> = [];
        for (let offset = 0; offset < 10000; offset += 1000) {
            let q = db.from('orders').select('id,branch_id,table_label,status,total_vnd,created_at').order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 999);
            if (parsed.data.branch_id)
                q = q.eq('branch_id', parsed.data.branch_id);
            if (parsed.data.status)
                q = q.eq('status', parsed.data.status);
            if (parsed.data.from)
                q = q.gte('created_at', parsed.data.from);
            if (parsed.data.to)
                q = q.lte('created_at', parsed.data.to);
            const { data, error } = await q;
            if (error)
                return reply.status(502).send({ error: { code: 'EXPORT_FAILED' } });
            rows.push(...(data ?? []));
            if ((data?.length ?? 0) < 1000)
                break;
        }
        const audit = await db.rpc('record_workspace_export', { p_module: 'order', p_count: rows.length });
        if (audit.error)
            return reply.status(503).send({ error: { code: 'AUDIT_FAILED' } });
        return reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('Content-Disposition', 'attachment; filename="orders.xlsx"').send(buildXlsxBuffer([{ name: 'Orders', headers: ['Mã đơn', 'Chi nhánh', 'Bàn', 'Trạng thái', 'Tổng VND', 'Tạo lúc'], rows: rows.map(r => [r.id, r.branch_id, r.table_label, r.status, r.total_vnd, r.created_at]) }]));
    });
}
