import * as z from 'zod/v4-mini';
import { createContext, useContext, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
export type WorkspaceRow = Record<string, string | number | boolean | null>;
export interface WorkspaceData {
    rows: WorkspaceRow[];
    orders?: number;
    pending_orders?: number;
}
export interface WorkspaceClient {
    load(module: string, branchId?: string, offset?: number): Promise<WorkspaceData>;
    sessions(): Promise<WorkspaceRow[]>;
    exportOrders?(filters: Record<string, string>): Promise<Blob>;
    action(name: string, args: Record<string, unknown>): Promise<void>;
}
const Context = createContext<WorkspaceClient | null>(null);
export function WorkspaceProvider({ client, children }: {
    client?: WorkspaceClient;
    children: ReactNode;
}) { return <Context.Provider value={client ?? null}>{children}</Context.Provider>; }
export function useWorkspaceClient() { return useContext(Context); }
const ActionSchemas = {
    clone_branch_menu: z.object({ p_source: z.guid(), p_target: z.guid() }),
    reopen_cash_shift: z.object({ p_shift: z.guid(), p_reason: z.string().check(z.trim(), z.minLength(3), z.maxLength(300)) }),
    apply_order_discount: z.object({ p_order: z.guid(), p_version: z.number().check(z.int()), p_discount: z.number().check(z.int(), z.gte(0)), p_reason: z.string().check(z.trim(), z.minLength(3), z.maxLength(300)) }),
    admin_transition_order: z.object({ p_order: z.guid(), p_to: z.enum(['open', 'sent', 'preparing', 'ready', 'served', 'paid', 'void']), p_expected_version: z.number().check(z.int()), p_reason: z.string().check(z.trim(), z.minLength(3), z.maxLength(300)) }),
    set_branch_discount_limit: z.object({ p_branch: z.guid(), p_limit: z.number().check(z.int(), z.gte(0)) }),
    save_inventory_supplier: z.object({ p_id: z.nullable(z.guid()), p_branch: z.guid(), p_name: z.string().check(z.trim(), z.minLength(1), z.maxLength(120)), p_contact: z.string().check(z.maxLength(100)), p_phone: z.string().check(z.maxLength(30)) }),
    save_inventory_recipe: z.object({ p_menu: z.guid(), p_lines: z.array(z.object({ item_id: z.guid(), qty_base: z.number().check(z.gt(0)) })).check(z.minLength(1), z.maxLength(100)) }),
    revoke_login_session: z.object({ p_session_id: z.guid() }),
    configure_login_device: z.object({ p_session_id: z.guid(), p_kind: z.enum(['personal', 'cashier', 'kds', 'service']), p_kiosk: z.nullable(z.enum(['/staff/cashier', '/staff/kds', '/staff/order'])) }),
    record_workspace_export: z.object({ p_module: z.enum(['order']), p_count: z.number().check(z.int(), z.gte(0), z.lte(10000)) }),
    set_login_device_limit: z.object({ p_limit: z.number().check(z.int(), z.gte(1), z.lte(100)) }),
    prioritize_order: z.object({ p_order: z.guid(), p_version: z.number().check(z.int(), z.gte(1)) }),
    set_branch_kds_enabled: z.object({ p_branch_id: z.guid(), p_enabled: z.boolean(), p_complete_active_kds: z.boolean() }),
    resolve_branch_privacy: z.object({ p_id: z.guid(), p_status: z.enum(['in_review', 'completed', 'rejected']), p_note: z.string().check(z.trim(), z.minLength(3), z.maxLength(1000)) }),
};
export function createWorkspaceClient(db: SupabaseClient, apiUrl = ''): WorkspaceClient {
    return {
        async exportOrders(filters) { const { data } = await db.auth.getSession(); const response = await fetch(`${apiUrl}/admin/orders/export?${new URLSearchParams(filters)}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } }); if (!response.ok)
            throw new Error('Không xuất được Excel.'); return response.blob(); },
        async load(module, branchId, offset = 0) {
            const { data, error } = module === 'audit' ? await db.rpc('get_branch_audit') : await db.rpc('get_role_workspace', { p_module: module, p_branch_id: branchId ?? null, p_offset: offset });
            if (error)
                throw new Error('Không tải được dữ liệu trong phạm vi được cấp.');
            return module === 'audit' ? { rows: data ?? [] } : data;
        },
        async sessions() { const { data, error } = await db.from('login_sessions').select('id,user_id,device_name,device_kind,kiosk_path,last_seen_at,revoked_at').order('last_seen_at', { ascending: false }).limit(100); if (error)
            throw new Error('Không tải được phiên thiết bị.'); return data ?? []; },
        async action(name, args) { const schema = ActionSchemas[name as keyof typeof ActionSchemas]; if (!schema || !schema.safeParse(args).success)
            throw new Error('Dữ liệu thao tác không hợp lệ.'); const { error } = await db.rpc(name, args); if (error)
            throw new Error(error.code === '40001' ? 'Dữ liệu đã thay đổi trên thiết bị khác. Hãy tải lại.' : 'Thao tác bị từ chối. Kiểm tra quyền, dữ liệu và kết nối.'); }
    };
}
