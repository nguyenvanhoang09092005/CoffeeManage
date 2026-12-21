import type { SupabaseClient } from '@supabase/supabase-js';
import { validateMenuImageFile } from './cloudinary-url';
import { createApiFloorplanClient } from '../floorplan/floorplan-api';
import type {
  BranchBroadcastEvent,
  CashShiftRecord,
  CashShiftStatus,
  CreateMenuCategoryInput,
  CreateMenuItemInput,
  EditOrderInput,
  EditOrderResult,
  InvoiceRecord,
  InvoiceStatus,
  MenuCategory,
  MenuItem,
  OperationsClient,
  OrderEditDelta,
  OrderItemRecord,
  OrderItemStatus,
  OrderRealtimeEvent,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PayAndCompleteOrderInput,
  PayAndCompleteOrderResult,
  SaveInvoiceInput,
  SetBranchKdsResult,
  SubmitOrderInput,
  UpdateMenuCategoryInput,
  UpdateMenuItemInput,
} from './types';

function mapCategory(row: Record<string, unknown>): MenuCategory {
  return {
    id: String(row.id),
    branchId: String(row.branch_id),
    name: String(row.name ?? ''),
    sortOrder: Number(row.sort_order ?? 0),
    isActive: Boolean(row.is_active),
  };
}

function mapMenuItem(row: Record<string, unknown>): MenuItem {
  return {
    id: String(row.id),
    branchId: String(row.branch_id),
    categoryId: row.category_id ? String(row.category_id) : null,
    category: row.category ? String(row.category) : null,
    name: String(row.name ?? ''),
    priceVnd: Number(row.price_vnd ?? 0),
    imageUrl: row.image_url ? String(row.image_url) : null,
    isActive: Boolean(row.is_active),
  };
}

function mapOrderItem(row: Record<string, unknown>): OrderItemRecord {
  const menuRel = row.menu_items as { name?: unknown } | null | undefined;
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    menuItemId: String(row.menu_item_id),
    menuItemName: menuRel?.name ? String(menuRel.name) : undefined,
    qty: Number(row.qty ?? 1),
    unitPriceVnd: Number(row.unit_price_vnd ?? 0),
    note: row.note ? String(row.note) : null,
    status: (row.status ? String(row.status) : 'new') as OrderItemStatus,
    cancelReason: row.cancel_reason ? String(row.cancel_reason) : null,
    replacedByItemId: row.replaced_by_item_id ? String(row.replaced_by_item_id) : null,
  };
}

function mapOrder(row: Record<string, unknown>, items: OrderItemRecord[] = []): OrderRecord {
  const embedded = Array.isArray(row.order_items)
    ? (row.order_items as Record<string, unknown>[]).map(mapOrderItem)
    : items;

  return {
    id: String(row.id),
    clientKey: row.client_key ? String(row.client_key) : null,
    branchId: String(row.branch_id),
    tableLabel: row.table_label ? String(row.table_label) : null,
    tableId: row.table_id ? String(row.table_id) : null,
    status: String(row.status) as OrderStatus,
    priority: Number(row.priority ?? 0),
    version: typeof row.version === 'number' ? row.version : Number(row.version ?? 1),
    createdBy: String(row.created_by ?? ''),
    totalVnd: Number(row.total_vnd ?? 0),
    voidReason: row.void_reason ? String(row.void_reason) : null,
    voidedBy: row.voided_by ? String(row.voided_by) : null,
    voidedAt: row.voided_at ? String(row.voided_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    items: embedded,
  };
}

function mapPayment(row: Record<string, unknown>): PaymentRecord {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    branchId: String(row.branch_id),
    cashShiftId: row.cash_shift_id ? String(row.cash_shift_id) : null,
    method: String(row.method) as PaymentMethod,
    amountVnd: Number(row.amount_vnd ?? 0),
    cashTenderedVnd:
      row.cash_tendered_vnd === null || row.cash_tendered_vnd === undefined
        ? null
        : Number(row.cash_tendered_vnd),
    changeVnd: Number(row.change_vnd ?? 0),
    transferRef: row.transfer_ref ? String(row.transfer_ref) : null,
    status: String(row.status) as PaymentStatus,
    paidBy: String(row.paid_by),
    paidAt: String(row.paid_at),
    refundReason: row.refund_reason ? String(row.refund_reason) : null,
  };
}

function mapCashShift(row: Record<string, unknown>): CashShiftRecord {
  return {
    id: String(row.id),
    branchId: String(row.branch_id),
    openedBy: String(row.opened_by),
    openedAt: String(row.opened_at),
    openingFloatVnd: Number(row.opening_float_vnd ?? 0),
    closedBy: row.closed_by ? String(row.closed_by) : null,
    closedAt: row.closed_at ? String(row.closed_at) : null,
    expectedCashVnd:
      row.expected_cash_vnd === null || row.expected_cash_vnd === undefined
        ? null
        : Number(row.expected_cash_vnd),
    countedCashVnd:
      row.counted_cash_vnd === null || row.counted_cash_vnd === undefined
        ? null
        : Number(row.counted_cash_vnd),
    varianceVnd:
      row.variance_vnd === null || row.variance_vnd === undefined
        ? null
        : Number(row.variance_vnd),
    closeNote: row.close_note ? String(row.close_note) : null,
    status: String(row.status) as CashShiftStatus,
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    approvalNote: row.approval_note ? String(row.approval_note) : null,
  };
}

function mapInvoice(row: Record<string, unknown>): InvoiceRecord {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    branchId: String(row.branch_id),
    provider: String(row.provider),
    invoiceNumber: row.invoice_number ? String(row.invoice_number) : null,
    lookupCode: row.lookup_code ? String(row.lookup_code) : null,
    status: String(row.status) as InvoiceStatus,
    totalVnd: Number(row.total_vnd ?? 0),
    issuedAt: row.issued_at ? String(row.issued_at) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
  };
}

interface SignedCloudinaryResponse {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  allowedFormats: string[];
  maxFileSize: number;
  uploadUrl: string;
}

export function createSupabaseOperationsClient(
  client: SupabaseClient,
  apiUrl: string,
): OperationsClient {
  const broadcasts = new Map<string, {channel:ReturnType<SupabaseClient['channel']>;listeners:Set<(event:BranchBroadcastEvent)=>void>} >();
  async function loadOrderWithItems(orderId: string): Promise<OrderRecord | null> {
    const { data, error } = await client
      .from('orders')
      .select(
        'id, client_key, branch_id, table_id, table_label, status, version, priority, created_by, total_vnd, void_reason, voided_by, voided_at, created_at, updated_at, order_items(id, order_id, menu_item_id, qty, unit_price_vnd, note, status, cancel_reason, replaced_by_item_id, menu_items(name))',
      )
      .eq('id', orderId)
      .maybeSingle();

    if (error || !data) return null;
    return mapOrder(data as Record<string, unknown>);
  }

  return {
    floorplan: createApiFloorplanClient(client, apiUrl),

    async listMenuCategories(branchId: string) {
      const { data, error } = await client
        .from('menu_categories')
        .select('id, branch_id, name, sort_order, is_active')
        .eq('branch_id', branchId)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });

      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapCategory(row as Record<string, unknown>));
    },

    async createMenuCategory(input: CreateMenuCategoryInput) {
      const { data, error } = await client
        .from('menu_categories')
        .insert({
          branch_id: input.branchId,
          name: input.name.trim(),
          sort_order: input.sortOrder ?? 0,
        })
        .select('id, branch_id, name, sort_order, is_active')
        .single();

      if (error || !data) throw new Error(error?.message ?? 'Không thể tạo nhóm món.');
      return mapCategory(data as Record<string, unknown>);
    },

    async updateMenuCategory(id: string, patch: UpdateMenuCategoryInput) {
      const updates: Record<string, unknown> = {};
      if (patch.name !== undefined) updates.name = patch.name.trim();
      if (patch.sortOrder !== undefined) updates.sort_order = patch.sortOrder;
      if (patch.isActive !== undefined) updates.is_active = patch.isActive;

      const { data, error } = await client
        .from('menu_categories')
        .update(updates)
        .eq('id', id)
        .select('id, branch_id, name, sort_order, is_active')
        .single();

      if (error || !data) throw new Error(error?.message ?? 'Không thể cập nhật nhóm món.');
      return mapCategory(data as Record<string, unknown>);
    },

    async listMenuItems(branchId: string, includeInactive = false) {
      let query = client
        .from('menu_items')
        .select('id, branch_id, category_id, category, name, price_vnd, image_url, is_active')
        .eq('branch_id', branchId)
        .order('name', { ascending: true });

      if (!includeInactive) {
        query = query.eq('is_active', true);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapMenuItem(row as Record<string, unknown>));
    },

    async createMenuItem(input: CreateMenuItemInput) {
      const { data, error } = await client
        .from('menu_items')
        .insert({
          branch_id: input.branchId,
          category_id: input.categoryId,
          category: input.category,
          name: input.name.trim(),
          price_vnd: Math.trunc(input.priceVnd),
          image_url: input.imageUrl ?? null,
          is_active: input.isActive ?? true,
        })
        .select('id, branch_id, category_id, category, name, price_vnd, image_url, is_active')
        .single();

      if (error || !data) throw new Error(error?.message ?? 'Không thể thêm món.');
      return mapMenuItem(data as Record<string, unknown>);
    },

    async updateMenuItem(id: string, patch: UpdateMenuItemInput) {
      const updates: Record<string, unknown> = {};
      if (patch.categoryId !== undefined) updates.category_id = patch.categoryId;
      if (patch.category !== undefined) updates.category = patch.category;
      if (patch.name !== undefined) updates.name = patch.name.trim();
      if (patch.priceVnd !== undefined) updates.price_vnd = Math.trunc(patch.priceVnd);
      if (patch.imageUrl !== undefined) updates.image_url = patch.imageUrl;
      if (patch.isActive !== undefined) updates.is_active = patch.isActive;

      const { data, error } = await client
        .from('menu_items')
        .update(updates)
        .eq('id', id)
        .select('id, branch_id, category_id, category, name, price_vnd, image_url, is_active')
        .single();

      if (error || !data) throw new Error(error?.message ?? 'Không thể cập nhật món.');
      return mapMenuItem(data as Record<string, unknown>);
    },

    async toggleMenuItemSoldOut(id: string, isActive: boolean) {
      const { data, error } = await client.rpc('toggle_menu_item_sold_out', {
        p_menu_item_id: id,
        p_is_active: isActive,
      });
      if (error || !data) throw new Error(error?.message ?? 'Không thể cập nhật trạng thái hết món.');
      return mapMenuItem(data as Record<string, unknown>);
    },

    async uploadMenuImage(file: File, branchId: string) {
      const validation = validateMenuImageFile(file);
      if (!validation.ok) {
        throw new Error(validation.message);
      }

      const { data: sessionData, error: sessionErr } = await client.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionErr || !accessToken) {
        throw new Error('Phiên đăng nhập không hợp lệ.');
      }

      const signRes = await fetch(`${apiUrl.replace(/\/$/, '')}/media/cloudinary-signature`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          file_size: validation.size,
          format: validation.format,
          branch_id: branchId,
        }),
      });

      if (!signRes.ok) {
        throw new Error('Không thể xin chữ ký tải ảnh lên Cloudinary.');
      }

      const signed = (await signRes.json()) as SignedCloudinaryResponse;
      const formData = new FormData();
      formData.append('file', file);
      formData.append('api_key', signed.apiKey);
      formData.append('timestamp', String(signed.timestamp));
      formData.append('signature', signed.signature);
      formData.append('folder', signed.folder);
      formData.append('allowed_formats', signed.allowedFormats.join(','));

      const uploadRes = await fetch(signed.uploadUrl, {
        method: 'POST',
        body: formData,
      });

      if (!uploadRes.ok) {
        throw new Error('Tải ảnh lên Cloudinary thất bại.');
      }

      const uploaded = (await uploadRes.json()) as { secure_url?: unknown };
      if (typeof uploaded.secure_url !== 'string' || !uploaded.secure_url.startsWith('https://res.cloudinary.com/')) {
        throw new Error('URL ảnh trả về không hợp lệ.');
      }

      return uploaded.secure_url;
    },

    async submitOrder(input: SubmitOrderInput) {
      const payloadItems = input.items.map((item) => ({
        menu_item_id: item.menuItemId,
        qty: Math.trunc(item.qty),
        ...(item.note ? { note: item.note.trim().slice(0, 200) } : {}),
      }));

      const { data, error } = await client.rpc('submit_order', {
        p_client_key: input.clientKey,
        p_table_label: input.tableLabel.trim() || 'Mang đi',
        p_items: payloadItems,
        ...(input.tableId ? { p_table_id: input.tableId } : {}),
      });

      if (error || !data) {
        throw new Error(error?.message ?? 'Không thể gửi đơn hàng.');
      }

      const row = data as Record<string, unknown>;
      const full = await loadOrderWithItems(String(row.id));
      return full ?? mapOrder(row);
    },

    async editOrder(input: EditOrderInput): Promise<EditOrderResult> {
      const payloadOps = input.operations.map((op) => {
        switch (op.op) {
          case 'add':
            return {
              op: 'add',
              menu_item_id: op.menuItemId,
              qty: Math.trunc(op.qty),
              ...(op.note ? { note: op.note.trim().slice(0, 200) } : {}),
            };
          case 'update_qty':
            return {
              op: 'update_qty',
              order_item_id: op.orderItemId,
              qty: Math.trunc(op.qty),
              ...(op.reason ? { reason: op.reason.trim().slice(0, 200) } : {}),
            };
          case 'update_note':
            return {
              op: 'update_note',
              order_item_id: op.orderItemId,
              note: op.note.trim().slice(0, 200),
            };
          case 'remove':
            return {
              op: 'remove',
              order_item_id: op.orderItemId,
              ...(op.reason ? { reason: op.reason.trim().slice(0, 200) } : {}),
            };
          case 'replace':
            return {
              op: 'replace',
              order_item_id: op.orderItemId,
              new_menu_item_id: op.newMenuItemId,
              qty: Math.trunc(op.qty),
              ...(op.note ? { note: op.note.trim().slice(0, 200) } : {}),
              ...(op.reason ? { reason: op.reason.trim().slice(0, 200) } : {}),
            };
        }
      });

      const { data, error } = await client.rpc('edit_order', {
        p_order_id: input.orderId,
        p_expected_version: input.expectedVersion,
        p_idempotency_key: input.idempotencyKey,
        p_table_label: input.tableLabel?.trim() || null,
        p_operations: payloadOps,
      });

      if (error || !data) {
        throw new Error(error?.message ?? 'Không thể cập nhật đơn hàng.');
      }

      const raw = data as Record<string, unknown>;
      const rawOrder = (raw.order ?? raw) as Record<string, unknown>;
      const rawDelta = (raw.delta ?? {}) as Record<string, unknown>;
      const full = await loadOrderWithItems(String(rawOrder.id));

      const delta: OrderEditDelta = {
        added: Array.isArray(rawDelta.added)
          ? (rawDelta.added as Array<Record<string, unknown>>).map((a) => ({
              id: String(a.id ?? ''),
              menuItemId: String(a.menu_item_id ?? ''),
              qty: Number(a.qty ?? 1),
              note: a.note ? String(a.note) : null,
              status: String(a.status ?? 'new'),
            }))
          : [],
        cancelled: Array.isArray(rawDelta.cancelled)
          ? (rawDelta.cancelled as Array<Record<string, unknown>>).map((c) => ({
              id: String(c.id ?? ''),
              menuItemId: String(c.menu_item_id ?? ''),
              qty: c.qty !== undefined ? Number(c.qty) : undefined,
              status: c.status ? String(c.status) : undefined,
              reason: c.reason ? String(c.reason) : null,
              replacedByItemId: c.replaced_by_item_id ? String(c.replaced_by_item_id) : undefined,
            }))
          : [],
        updated: Array.isArray(rawDelta.updated)
          ? (rawDelta.updated as Array<Record<string, unknown>>).map((u) => ({
              id: String(u.id ?? ''),
              qty: u.qty !== undefined ? Number(u.qty) : undefined,
              note: u.note !== undefined ? (u.note ? String(u.note) : null) : undefined,
              status: u.status ? String(u.status) : undefined,
            }))
          : [],
      };

      return {
        order: full ?? mapOrder(rawOrder),
        delta,
      };
    },

    async listOrders(branchId: string, statuses?: OrderStatus[]) {
      const kds = Boolean(statuses?.length && statuses.every((s) => ['sent', 'preparing', 'ready'].includes(s)));
      let query = client
        .from('orders')
        .select(
          kds
            ? 'id,branch_id,table_id,table_label,status,version,total_vnd,created_at,updated_at,order_items(id,order_id,menu_item_id,qty,unit_price_vnd,note,status,cancel_reason,replaced_by_item_id,menu_items(name))'
            : 'id, client_key, branch_id, table_id, table_label, status, version, priority, created_by, total_vnd, void_reason, voided_by, voided_at, created_at, updated_at, order_items(id, order_id, menu_item_id, qty, unit_price_vnd, note, status, cancel_reason, replaced_by_item_id, menu_items(name))',
        )
        .eq('branch_id', branchId)
        .order('created_at', { ascending: false })
        .limit(50);

      if (statuses && statuses.length > 0) {
        query = query.in('status', statuses);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapOrder(row as unknown as Record<string, unknown>));
    },

    async getBranchKdsEnabled(branchId: string): Promise<boolean> {
      const { data, error } = await client.rpc('get_branch_kds_enabled', {
        p_branch_id: branchId,
      });
      if (error) {
        // Fallback to direct branches select if RPC unavailable
        const res = await client
          .from('branches')
          .select('kds_enabled')
          .eq('id', branchId)
          .maybeSingle();
        if (res.error) return true;
        return (res.data as { kds_enabled?: boolean } | null)?.kds_enabled !== false;
      }
      return data !== false;
    },

    async setBranchKdsEnabled(
      branchId: string,
      enabled: boolean,
      completeActiveKds = true,
    ): Promise<SetBranchKdsResult> {
      const { data, error } = await client.rpc('set_branch_kds_enabled', {
        p_branch_id: branchId,
        p_enabled: enabled,
        p_complete_active_kds: completeActiveKds,
      });
      if (error || !data) {
        throw new Error(error?.message ?? 'Không thể cập nhật cài đặt KDS.');
      }
      const raw = data as Record<string, unknown>;
      return {
        branchId: String(raw.branch_id ?? branchId),
        kdsEnabled: raw.kds_enabled !== false,
        transitionedOrderCount: Number(raw.transitioned_order_count ?? 0),
      };
    },

    subscribeBranchBroadcast(branchId, onEvent) {
      let entry = broadcasts.get(branchId);
      if (!entry) {
        const listeners = new Set<(event:BranchBroadcastEvent)=>void>();
        const channel = client.channel(`pos-broadcast:${branchId}`,{config:{private:true,broadcast:{self:false}}})
          .on('broadcast',{event:'pos_event'},(msg:{payload?:unknown})=>{
            const event=msg.payload as BranchBroadcastEvent|undefined;
            if(event?.branchId===branchId && typeof event.type==='string')for(const listener of listeners)listener(event);
          });
        entry={channel,listeners};broadcasts.set(branchId,entry);channel.subscribe();
      }
      entry.listeners.add(onEvent);
      return ()=>{
        entry.listeners.delete(onEvent);
        if(entry.listeners.size===0 && broadcasts.get(branchId)===entry){broadcasts.delete(branchId);void client.removeChannel(entry.channel);}
      };
    },

    async broadcastBranchEvent(branchId,event) {
      if(event.branchId!==branchId)return;
      const shared=broadcasts.get(branchId);
      const channel=shared?.channel ?? client.channel(`pos-broadcast:${branchId}`,{config:{private:true}});
      try{await channel.send({type:'broadcast',event:'pos_event',payload:event});}
      catch{/* DB version and fallback refresh remain authoritative. */}
      finally{if(!shared)void client.removeChannel(channel);}
    },

    async advanceOrder(orderId: string, to: OrderStatus, reason?: string) {
      const { data, error } = await client.rpc('advance_order', {
        p_order: orderId,
        p_to: to,
        p_reason: reason ?? null,
      });

      if (error || !data) {
        throw new Error(error?.message ?? 'Không thể chuyển trạng thái đơn.');
      }

      const row = data as Record<string, unknown>;
      const full = await loadOrderWithItems(String(row.id));
      return full ?? mapOrder(row);
    },

    subscribeBranchOrders(branchId: string, onChange: (event: OrderRealtimeEvent) => void) {
      const channel = client
        .channel(`branch-orders-${branchId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'orders',
            filter: `branch_id=eq.${branchId}`,
          },
          (payload) => {
            const raw = (payload.new || payload.old) as Record<string, unknown> | undefined;
            if (!raw?.id) return;
            const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
            if (eventType === 'DELETE') {
              onChange({ eventType, order: mapOrder(raw) });
              return;
            }
            void loadOrderWithItems(String(raw.id)).then((full) => {
              if (full) {
                onChange({ eventType, order: full });
              }
            });
          },
        )
        .subscribe();

      return () => {
        void client.removeChannel(channel);
      };
    },

    async payAndCompleteOrder(input: PayAndCompleteOrderInput): Promise<PayAndCompleteOrderResult> {
      const { data, error } = await client.rpc('pay_and_complete_order', {
        p_order_id: input.orderId,
        p_method: input.method,
        p_cash_tendered_vnd: input.cashTenderedVnd ?? null,
        p_transfer_ref: input.transferRef ?? null,
        p_cash_shift_id: input.cashShiftId ?? null,
        p_idempotency_key: input.idempotencyKey ?? null,
      });

      if (error || !data) {
        throw new Error(error?.message ?? 'Không thể hoàn tất thanh toán.');
      }

      const raw = data as Record<string, unknown>;
      const rawOrder = raw.order as Record<string, unknown>;
      const rawPayment = raw.payment as Record<string, unknown>;
      const rawShortages = Array.isArray(raw.shortages)
        ? (raw.shortages as Array<Record<string, unknown>>)
        : [];

      const fullOrder = await loadOrderWithItems(String(rawOrder.id));
      return {
        order: fullOrder ?? mapOrder(rawOrder),
        payment: mapPayment(rawPayment),
        shortages: rawShortages.map((s) => ({
          shortageId: String(s.shortage_id ?? ''),
          itemId: String(s.item_id ?? ''),
          qtyShortage: Number(s.qty_shortage ?? 0),
        })),
      };
    },

    async listPayments(branchId: string) {
      const { data, error } = await client
        .from('payments')
        .select(
          'id, order_id, branch_id, cash_shift_id, method, amount_vnd, cash_tendered_vnd, change_vnd, transfer_ref, status, paid_by, paid_at, refund_reason',
        )
        .eq('branch_id', branchId)
        .order('paid_at', { ascending: false })
        .limit(100);

      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapPayment(row as Record<string, unknown>));
    },

    async getActiveCashShift(branchId: string) {
      const { data, error } = await client
        .from('cash_shifts')
        .select('id,branch_id,opened_by,opened_at,opening_float_vnd,closed_by,closed_at,expected_cash_vnd,counted_cash_vnd,variance_vnd,close_note,status,approved_by,approved_at,approval_note')
        .eq('branch_id', branchId)
        .eq('status', 'open')
        .maybeSingle();

      if (error) throw new Error(error.message);
      return data ? mapCashShift(data as Record<string, unknown>) : null;
    },

    async listCashShifts(branchId: string) {
      const { data, error } = await client
        .from('cash_shifts')
        .select('id,branch_id,opened_by,opened_at,opening_float_vnd,closed_by,closed_at,expected_cash_vnd,counted_cash_vnd,variance_vnd,close_note,status,approved_by,approved_at,approval_note')
        .eq('branch_id', branchId)
        .order('opened_at', { ascending: false })
        .limit(30);

      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapCashShift(row as Record<string, unknown>));
    },

    async openCashShift(openingFloatVnd: number) {
      const { data, error } = await client.rpc('open_cash_shift', {
        p_opening_float_vnd: Math.trunc(openingFloatVnd),
      });
      if (error || !data) throw new Error(error?.message ?? 'Không thể mở ca két.');
      return mapCashShift(data as Record<string, unknown>);
    },

    async closeCashShift(shiftId: string, countedCashVnd: number, note?: string) {
      const { data, error } = await client.rpc('close_cash_shift', {
        p_shift_id: shiftId,
        p_counted_cash_vnd: Math.trunc(countedCashVnd),
        p_note: note ?? null,
      });
      if (error || !data) throw new Error(error?.message ?? 'Không thể đóng ca két.');
      return mapCashShift(data as Record<string, unknown>);
    },

    async approveCashShift(shiftId: string, note?: string) {
      const { data, error } = await client.rpc('approve_cash_shift', {
        p_shift_id: shiftId,
        p_note: note ?? null,
      });
      if (error || !data) throw new Error(error?.message ?? 'Không thể duyệt ca két.');
      return mapCashShift(data as Record<string, unknown>);
    },

    async saveInvoiceResult(input: SaveInvoiceInput) {
      const { data, error } = await client.rpc('save_invoice_result', {
        p_order_id: input.orderId,
        p_provider: input.provider,
        p_invoice_number: input.invoiceNumber,
        p_lookup_code: input.lookupCode,
        p_status: input.status,
        p_provider_payload: input.providerPayload ?? null,
        p_error_message: input.errorMessage ?? null,
      });
      if (error || !data) throw new Error(error?.message ?? 'Không thể lưu hóa đơn.');
      return mapInvoice(data as Record<string, unknown>);
    },

    async listInvoices(branchId: string) {
      const { data, error } = await client
        .from('invoices')
        .select('id, order_id, branch_id, provider, invoice_number, lookup_code, status, total_vnd, issued_at, error_message')
        .eq('branch_id', branchId)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapInvoice(row as Record<string, unknown>));
    },
  };
}
