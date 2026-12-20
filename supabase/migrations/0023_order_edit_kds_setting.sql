-- 0023_order_edit_kds_setting.sql
-- Additive migration for:
-- (1) Branch-level KDS toggle (branches.kds_enabled) + server-enforced RPCs + safe transition of in-flight KDS orders
-- (2) Order optimistic locking (orders.version) + item-level status tracking (order_items.status/cancel_reason/replaced_by_item_id)
-- (3) Atomic edit_order RPC (add/update_qty/update_note/remove/replace/change_table) with idempotency, version check, role/reason guards, and audit log
-- (4) Narrow toggle_menu_item_sold_out RPC so branch staff can mark items sold out without editing prices
-- (5) Hot-query performance indexes for POS/KDS/Cashier
-- Preserves all RLS policies, 5-table supabase_realtime publication, and integer VND pricing.

-- ───────────── 1. Branch KDS setting ─────────────
alter table public.branches
  add column if not exists kds_enabled boolean not null default true;

create or replace function public.get_branch_kds_enabled(
  p_branch_id uuid default null
)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_target_branch uuid;
  v_enabled boolean;
begin
  if v_role is null then
    raise exception 'not allowed';
  end if;

  v_target_branch := coalesce(p_branch_id, (select app.user_branch()));
  if v_target_branch is null then
    raise exception 'not allowed';
  end if;

  if v_role <> 'admin' and v_target_branch is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  select b.kds_enabled into v_enabled
    from public.branches b
   where b.id = v_target_branch;

  if not found then
    raise exception 'branch not found';
  end if;

  return coalesce(v_enabled, true);
end $$;

revoke all on function public.get_branch_kds_enabled(uuid) from public, anon;
grant execute on function public.get_branch_kds_enabled(uuid) to authenticated;

create or replace function public.set_branch_kds_enabled(
  p_branch_id uuid,
  p_enabled boolean,
  p_complete_active_kds boolean default true
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_actor uuid := (select auth.uid());
  v_branch public.branches;
  v_old_enabled boolean;
  v_transitioned int := 0;
begin
  if not (select app.is_manager_up()) or v_actor is null then
    raise exception 'manager required';
  end if;

  if p_branch_id is null or p_enabled is null then
    raise exception 'invalid kds setting payload';
  end if;

  if v_role <> 'admin' and p_branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  select * into v_branch from public.branches where id = p_branch_id for update;
  if not found then
    raise exception 'branch not found';
  end if;

  v_old_enabled := v_branch.kds_enabled;

  update public.branches
     set kds_enabled = p_enabled
   where id = p_branch_id;

  -- When disabling KDS, safely transition in-flight KDS orders to 'served' so no order is stranded
  if p_enabled = false and coalesce(p_complete_active_kds, true) then
    with moved as (
      update public.orders
         set status = 'served',
             version = version + 1,
             updated_at = now()
       where branch_id = p_branch_id
         and status in ('sent', 'preparing', 'ready')
      returning id
    )
    select count(*)::int into v_transitioned from moved;

    if v_transitioned > 0 then
      update public.order_items oi
         set status = 'served',
             updated_at = now()
        from public.orders o
       where oi.order_id = o.id
         and o.branch_id = p_branch_id
         and o.status = 'served'
         and oi.status in ('new', 'preparing', 'ready');
    end if;
  end if;

  insert into public.audit_log (actor, actor_role, action, entity, entity_id, old_data, new_data)
  values (
    v_actor,
    v_role,
    'SET_BRANCH_KDS_ENABLED',
    'branches',
    p_branch_id::text,
    jsonb_build_object('kds_enabled', v_old_enabled),
    jsonb_build_object('kds_enabled', p_enabled, 'transitioned_order_count', v_transitioned)
  );

  return jsonb_build_object(
    'branch_id', p_branch_id,
    'kds_enabled', p_enabled,
    'transitioned_order_count', v_transitioned
  );
end $$;

revoke all on function public.set_branch_kds_enabled(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_branch_kds_enabled(uuid, boolean, boolean) to authenticated;

-- ───────────── 2. Order version & OrderItem status columns ─────────────
alter table public.orders
  add column if not exists version int not null default 1 check (version >= 1);

alter table public.order_items
  add column if not exists status text not null default 'new'
    check (status in ('new', 'preparing', 'ready', 'served', 'cancelled')),
  add column if not exists cancel_reason text
    check (cancel_reason is null or length(cancel_reason) <= 200),
  add column if not exists cancelled_by uuid references public.profiles(id),
  add column if not exists cancelled_at timestamptz,
  add column if not exists replaced_by_item_id uuid references public.order_items(id),
  add column if not exists updated_at timestamptz not null default now();

-- Exclude cancelled items from order total_vnd
create or replace function app.order_total() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid := coalesce(new.order_id, old.order_id);
begin
  update public.orders o
     set total_vnd = coalesce(
           (select sum(qty * unit_price_vnd)
              from public.order_items
             where order_id = v_order
               and status <> 'cancelled'),
           0
         ),
         updated_at = now()
   where o.id = v_order;
  return null;
end $$;

-- ───────────── 3. Update submit_order to enforce branch kds_enabled on server ─────────────
create or replace function public.submit_order(
  p_client_key uuid,
  p_table_label text,
  p_items jsonb
)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid;
  v_actor uuid;
  v_order public.orders;
  v_item jsonb;
  v_menu_item_id uuid;
  v_qty int;
  v_note text;
  v_kds_enabled boolean := true;
  v_target_order_status public.order_status;
  v_target_item_status text;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;
  v_branch := (select app.user_branch());
  v_actor := (select auth.uid());
  if v_branch is null or v_actor is null then
    raise exception 'not allowed';
  end if;
  if p_client_key is null then
    raise exception 'client_key required';
  end if;

  select * into v_order from public.orders where client_key = p_client_key;
  if found then
    if v_order.branch_id is distinct from v_branch then
      raise exception 'not allowed';
    end if;
    return v_order;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid items payload';
  end if;

  select coalesce(b.kds_enabled, true) into v_kds_enabled
    from public.branches b
   where b.id = v_branch;

  v_target_order_status := case when v_kds_enabled then 'sent'::public.order_status else 'served'::public.order_status end;
  v_target_item_status := case when v_kds_enabled then 'new' else 'served' end;

  begin
    insert into public.orders (client_key, branch_id, table_label, status, created_by, version)
    values (p_client_key, v_branch, left(btrim(coalesce(p_table_label, 'Mang đi')), 60), 'open', v_actor, 1)
    returning * into v_order;
  exception when unique_violation then
    select * into v_order from public.orders where client_key = p_client_key;
    if found and v_order.branch_id = v_branch then
      return v_order;
    end if;
    raise exception 'not allowed';
  end;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_menu_item_id := (v_item->>'menu_item_id')::uuid;
    v_qty := (v_item->>'qty')::int;
    v_note := nullif(btrim(coalesce(v_item->>'note', '')), '');
    if v_menu_item_id is null or v_qty is null or v_qty < 1 or v_qty > 99 then
      raise exception 'invalid order item';
    end if;
    insert into public.order_items (order_id, menu_item_id, qty, note, status)
    values (v_order.id, v_menu_item_id, v_qty, left(v_note, 200), v_target_item_status);
  end loop;

  update public.orders
     set status = v_target_order_status,
         updated_at = now()
   where id = v_order.id
   returning * into v_order;

  return v_order;
end $$;

revoke all on function public.submit_order(uuid, text, jsonb) from public, anon;
grant execute on function public.submit_order(uuid, text, jsonb) to authenticated;

-- ───────────── 4. Update advance_order to sync order_items.status & bump version ─────────────
create or replace function public.advance_order(
  p_order uuid,
  p_to public.order_status,
  p_reason text default null
)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_reason text;
  v_actor uuid := (select auth.uid());
  v_mv record;
  v_level public.stock_levels;
  v_restore numeric(14,3);
  v_new_qty numeric(14,3);
  v_new_avg int;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;

  select * into o from public.orders where id = p_order for update;
  if not found or o.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  if p_to = 'paid' then
    raise exception 'use pay_and_complete_order to mark an order as paid';
  end if;

  if p_to = 'void' then
    if not (select app.is_manager_up()) then
      raise exception 'manager required';
    end if;
    v_reason := btrim(coalesce(p_reason, ''));
    if length(v_reason) < 3 or length(v_reason) > 300 then
      raise exception 'void reason required';
    end if;
  end if;

  if not (
       (o.status = 'open'      and p_to in ('sent','void'))
    or (o.status = 'sent'      and p_to in ('preparing','void'))
    or (o.status = 'preparing' and p_to in ('ready','void'))
    or (o.status = 'ready'     and p_to in ('served','void'))
    or (o.status = 'served'    and p_to = 'void')
    or (o.status = 'paid'      and p_to = 'void')
  ) then
    raise exception 'invalid transition % -> %', o.status, p_to;
  end if;

  if p_to = 'void' then
    if o.status in ('served', 'paid') then
      update public.payments
         set status = 'refunded',
             refunded_by = v_actor,
             refunded_at = now(),
             refund_reason = v_reason
       where order_id = o.id and status = 'completed';

      update public.invoices
         set status = 'cancelled',
             updated_at = now()
       where order_id = o.id and status = 'issued';

      if not exists (
        select 1 from public.stock_movements
         where ref_type = 'order_void' and ref_id = o.id
      ) then
        perform 1
          from public.stock_levels sl
         where sl.branch_id = o.branch_id
           and sl.item_id in (
             select distinct m.item_id
               from public.stock_movements m
              where m.branch_id = o.branch_id
                and m.ref_type = 'order'
                and m.ref_id = o.id
                and m.movement_type = 'out_sale'
           )
         order by sl.item_id asc
         for update;

        for v_mv in
          select *
            from public.stock_movements m
           where m.branch_id = o.branch_id
             and m.ref_type = 'order'
             and m.ref_id = o.id
             and m.movement_type = 'out_sale'
           order by m.item_id asc, m.created_at asc, m.id asc
        loop
          v_restore := -v_mv.qty_delta;
          v_level := app.ensure_and_lock_stock_level(o.branch_id, v_mv.item_id);

          if v_mv.batch_id is not null then
            update public.batches
               set qty_remaining = qty_remaining + v_restore
             where id = v_mv.batch_id;
          end if;

          insert into public.stock_movements (
            branch_id, item_id, batch_id, movement_type, qty_delta,
            unit_cost_vnd, total_cost_vnd, ref_type, ref_id, reason, created_by
          )
          values (
            o.branch_id, v_mv.item_id, v_mv.batch_id, 'in_void', v_restore,
            v_mv.unit_cost_vnd, v_mv.total_cost_vnd, 'order_void', o.id, v_reason, v_actor
          );

          v_new_qty := v_level.qty_base + v_restore;
          v_new_avg := case
            when v_new_qty > 0 then round((v_level.qty_base * v_level.avg_cost_vnd + v_mv.total_cost_vnd) / v_new_qty)::int
            else v_level.avg_cost_vnd
          end;

          update public.stock_levels
             set qty_base = v_new_qty,
                 avg_cost_vnd = v_new_avg,
                 updated_at = now()
           where id = v_level.id;
        end loop;
      end if;
    end if;

    update public.order_items
       set status = 'cancelled',
           cancel_reason = left(v_reason, 200),
           cancelled_by = v_actor,
           cancelled_at = now(),
           updated_at = now()
     where order_id = o.id
       and status <> 'cancelled';

    update public.orders
       set status = 'void',
           void_reason = v_reason,
           voided_by = v_actor,
           voided_at = now(),
           version = version + 1,
           updated_at = now()
     where id = o.id
     returning * into o;
    return o;
  end if;

  if p_to = 'preparing' then
    update public.order_items
       set status = 'preparing', updated_at = now()
     where order_id = o.id and status = 'new';
  elsif p_to = 'ready' then
    update public.order_items
       set status = 'ready', updated_at = now()
     where order_id = o.id and status in ('new', 'preparing');
  elsif p_to = 'served' then
    update public.order_items
       set status = 'served', updated_at = now()
     where order_id = o.id and status in ('new', 'preparing', 'ready');
  end if;

  update public.orders
     set status = p_to,
         version = version + 1,
         updated_at = now()
   where id = o.id
   returning * into o;

  return o;
end $$;

revoke all on function public.advance_order(uuid, public.order_status, text) from public, anon;
grant execute on function public.advance_order(uuid, public.order_status, text) to authenticated;

-- ───────────── 5. Update pay_and_complete_order to exclude cancelled order_items from FEFO deduction ─────────────
create or replace function public.pay_and_complete_order(
  p_order_id uuid,
  p_method public.payment_method,
  p_cash_tendered_vnd int default null,
  p_transfer_ref text default null,
  p_cash_shift_id uuid default null,
  p_idempotency_key uuid default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_shift public.cash_shifts;
  v_change int := 0;
  v_paid_existing bigint;
  v_payment public.payments;
  v_actor uuid := (select auth.uid());
  v_ing record;
  v_consume jsonb;
  v_shortages jsonb := '[]'::jsonb;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  if p_idempotency_key is not null then
    select * into v_payment
      from public.payments p
     where p.branch_id = v_order.branch_id
       and p.idempotency_key = p_idempotency_key
     limit 1;

    if found then
      if v_payment.order_id <> v_order.id then
        raise exception 'idempotency key already used for another order';
      end if;
      if v_order.status = 'paid' then
        select coalesce(
          jsonb_agg(jsonb_build_object(
            'shortage_id', ss.id,
            'item_id', ss.item_id,
            'qty_shortage', ss.qty_shortage
          ) order by ss.item_id asc),
          '[]'::jsonb
        )
          into v_shortages
          from public.stock_shortages ss
         where ss.ref_type = 'order' and ss.ref_id = v_order.id;

        return jsonb_build_object(
          'order', to_jsonb(v_order),
          'payment', to_jsonb(v_payment),
          'shortages', v_shortages
        );
      end if;
    end if;
  end if;

  if v_order.status <> 'served' then
    raise exception 'order must be served before payment';
  end if;
  if v_order.total_vnd <= 0 then
    raise exception 'order has no payable total';
  end if;

  select coalesce(sum(p.amount_vnd), 0) into v_paid_existing
    from public.payments p
   where p.order_id = v_order.id and p.status = 'completed';

  if v_paid_existing >= v_order.total_vnd then
    raise exception 'order already paid';
  end if;

  if p_method = 'cash' then
    if p_cash_tendered_vnd is null or p_cash_tendered_vnd < v_order.total_vnd then
      raise exception 'insufficient cash tendered';
    end if;
    v_change := p_cash_tendered_vnd - v_order.total_vnd;

    if p_cash_shift_id is null then
      raise exception 'cash shift required for cash payment';
    end if;

    select * into v_shift
      from public.cash_shifts s
     where s.id = p_cash_shift_id
       and s.branch_id = v_order.branch_id
       for share;

    if not found or v_shift.status <> 'open' then
      raise exception 'cash shift required for cash payment';
    end if;

    insert into public.payments (
      order_id, branch_id, cash_shift_id, method, amount_vnd,
      cash_tendered_vnd, change_vnd, paid_by, paid_at, idempotency_key
    )
    values (
      v_order.id, v_order.branch_id, v_shift.id, 'cash', v_order.total_vnd,
      p_cash_tendered_vnd, v_change, v_actor, now(), p_idempotency_key
    )
    returning * into v_payment;
  else
    insert into public.payments (
      order_id, branch_id, method, amount_vnd,
      cash_tendered_vnd, change_vnd, transfer_ref, paid_by, paid_at, idempotency_key
    )
    values (
      v_order.id, v_order.branch_id, 'vietqr', v_order.total_vnd,
      null, 0, nullif(btrim(coalesce(p_transfer_ref, '')), ''), v_actor, now(), p_idempotency_key
    )
    returning * into v_payment;
  end if;

  for v_ing in
    select rl.item_id, round(sum(oi.qty * rl.qty_base), 3) as req_qty
      from public.order_items oi
      join public.recipes r
        on r.menu_item_id = oi.menu_item_id
       and r.branch_id = v_order.branch_id
       and r.is_active
      join public.recipe_lines rl on rl.recipe_id = r.id
     where oi.order_id = v_order.id
       and oi.status <> 'cancelled'
     group by rl.item_id
     order by rl.item_id asc
  loop
    v_consume := app.consume_stock_fefo(
      v_order.branch_id,
      v_ing.item_id,
      v_ing.req_qty,
      'out_sale',
      'order',
      v_order.id,
      'Xuất bán tự động theo đơn',
      v_actor,
      true
    );

    if coalesce((v_consume->>'qty_shortage')::numeric, 0) > 0 then
      v_shortages := v_shortages || jsonb_build_object(
        'shortage_id', v_consume->>'shortage_id',
        'item_id', v_ing.item_id,
        'qty_shortage', (v_consume->>'qty_shortage')::numeric
      );
    end if;
  end loop;

  update public.orders
     set status = 'paid',
         version = version + 1,
         updated_at = now()
   where id = v_order.id
   returning * into v_order;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'payment', to_jsonb(v_payment),
    'shortages', v_shortages
  );
end $$;

revoke all on function public.pay_and_complete_order(uuid, public.payment_method, int, text, uuid, uuid) from public, anon;
grant execute on function public.pay_and_complete_order(uuid, public.payment_method, int, text, uuid, uuid) to authenticated;

-- ───────────── 6. Atomic edit_order RPC (optimistic locking, idempotency, item-status guards, delta & audit) ─────────────
create or replace function public.edit_order(
  p_order_id uuid,
  p_expected_version int,
  p_idempotency_key uuid,
  p_table_label text default null,
  p_operations jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_branch uuid := (select app.user_branch());
  v_actor uuid := (select auth.uid());
  v_idem_key text;
  v_req_hash text;
  v_idem_row public.idempotency_keys;
  v_order public.orders;
  v_kds_enabled boolean := true;
  v_before_snapshot jsonb;
  v_after_snapshot jsonb;
  v_op jsonb;
  v_op_type text;
  v_item public.order_items;
  v_new_item public.order_items;
  v_menu_item_id uuid;
  v_qty int;
  v_note text;
  v_reason text;
  v_new_status text;
  v_has_new_kds_items boolean := false;
  v_added_delta jsonb := '[]'::jsonb;
  v_cancelled_delta jsonb := '[]'::jsonb;
  v_updated_delta jsonb := '[]'::jsonb;
  v_active_count int := 0;
  v_result jsonb;
begin
  if v_role is null or v_branch is null or v_actor is null then
    raise exception 'not allowed';
  end if;
  if p_order_id is null or p_idempotency_key is null then
    raise exception 'order_id and idempotency_key required';
  end if;
  if p_operations is null or jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) > 50 then
    raise exception 'invalid operations payload';
  end if;

  -- Idempotency check
  v_idem_key := v_actor::text || ':edit_order:' || p_idempotency_key::text;
  v_req_hash := md5(
    p_order_id::text || ':' || coalesce(p_expected_version::text, '') || ':' ||
    coalesce(p_table_label, '') || ':' || p_operations::text
  );
  perform pg_advisory_xact_lock(hashtextextended(v_idem_key, 0));

  select * into v_idem_row from public.idempotency_keys where key = v_idem_key;
  if found then
    if v_idem_row.request_hash <> v_req_hash then
      raise exception 'idempotency key payload mismatch';
    end if;
    return v_idem_row.response_body;
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.branch_id is distinct from v_branch then
    raise exception 'not allowed';
  end if;

  if v_order.status in ('paid', 'void') then
    raise exception 'order is locked and cannot be edited';
  end if;

  if p_expected_version is not null and v_order.version <> p_expected_version then
    raise exception 'VERSION_CONFLICT: expected %, actual %', p_expected_version, v_order.version;
  end if;

  select coalesce(b.kds_enabled, true) into v_kds_enabled
    from public.branches b
   where b.id = v_branch;

  -- Capture before snapshot for audit_log
  select jsonb_build_object(
    'table_label', v_order.table_label,
    'status', v_order.status,
    'total_vnd', v_order.total_vnd,
    'version', v_order.version,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', oi.id, 'menu_item_id', oi.menu_item_id, 'qty', oi.qty,
        'unit_price_vnd', oi.unit_price_vnd, 'note', oi.note, 'status', oi.status
      ) order by oi.id)
      from public.order_items oi where oi.order_id = v_order.id
    ), '[]'::jsonb)
  ) into v_before_snapshot;

  if p_table_label is not null and length(btrim(p_table_label)) > 0 then
    update public.orders
       set table_label = left(btrim(p_table_label), 60)
     where id = v_order.id;
  end if;

  v_new_status := case when v_kds_enabled then 'new' else 'served' end;

  for v_op in select * from jsonb_array_elements(p_operations)
  loop
    v_op_type := coalesce(v_op->>'op', '');

    if v_op_type = 'add' then
      v_menu_item_id := (v_op->>'menu_item_id')::uuid;
      v_qty := (v_op->>'qty')::int;
      v_note := nullif(btrim(coalesce(v_op->>'note', '')), '');
      if v_menu_item_id is null or v_qty is null or v_qty < 1 or v_qty > 99 then
        raise exception 'invalid add operation';
      end if;

      insert into public.order_items (order_id, menu_item_id, qty, note, status)
      values (v_order.id, v_menu_item_id, v_qty, left(v_note, 200), v_new_status)
      returning * into v_new_item;

      if v_kds_enabled then
        v_has_new_kds_items := true;
      end if;
      v_added_delta := v_added_delta || jsonb_build_object(
        'id', v_new_item.id, 'menu_item_id', v_new_item.menu_item_id,
        'qty', v_new_item.qty, 'note', v_new_item.note, 'status', v_new_item.status
      );

    elsif v_op_type = 'update_qty' then
      select * into v_item
        from public.order_items
       where id = (v_op->>'order_item_id')::uuid
         and order_id = v_order.id
         for update;
      if not found or v_item.status = 'cancelled' then
        raise exception 'order item not found or already cancelled';
      end if;

      v_qty := (v_op->>'qty')::int;
      if v_qty is null or v_qty < 1 or v_qty > 99 then
        raise exception 'invalid qty';
      end if;

      if v_item.status = 'new' or not v_kds_enabled then
        update public.order_items
           set qty = v_qty, updated_at = now()
         where id = v_item.id
         returning * into v_item;
        v_updated_delta := v_updated_delta || jsonb_build_object(
          'id', v_item.id, 'qty', v_item.qty, 'status', v_item.status
        );
      elsif v_qty > v_item.qty then
        -- Increasing an in-progress/ready/served item creates a new delta line for KDS
        insert into public.order_items (order_id, menu_item_id, qty, note, status)
        values (v_order.id, v_item.menu_item_id, v_qty - v_item.qty, v_item.note, 'new')
        returning * into v_new_item;
        v_has_new_kds_items := true;
        v_added_delta := v_added_delta || jsonb_build_object(
          'id', v_new_item.id, 'menu_item_id', v_new_item.menu_item_id,
          'qty', v_new_item.qty, 'note', v_new_item.note, 'status', v_new_item.status
        );
      elsif v_qty < v_item.qty then
        v_reason := btrim(coalesce(v_op->>'reason', ''));
        if length(v_reason) < 3 or length(v_reason) > 200 then
          raise exception 'reason required to reduce preparing/ready/served item';
        end if;
        if v_item.status in ('ready', 'served') and not (select app.is_manager_up()) then
          raise exception 'manager required to modify ready or served item';
        end if;
        update public.order_items
           set qty = v_qty, updated_at = now()
         where id = v_item.id
         returning * into v_item;
        v_cancelled_delta := v_cancelled_delta || jsonb_build_object(
          'id', v_item.id, 'menu_item_id', v_item.menu_item_id,
          'reduced_to_qty', v_qty, 'reason', v_reason
        );
      end if;

    elsif v_op_type = 'update_note' then
      select * into v_item
        from public.order_items
       where id = (v_op->>'order_item_id')::uuid
         and order_id = v_order.id
         for update;
      if not found or v_item.status = 'cancelled' then
        raise exception 'order item not found or already cancelled';
      end if;
      v_note := nullif(btrim(coalesce(v_op->>'note', '')), '');
      update public.order_items
         set note = left(v_note, 200), updated_at = now()
       where id = v_item.id
       returning * into v_item;
      v_updated_delta := v_updated_delta || jsonb_build_object(
        'id', v_item.id, 'note', v_item.note
      );

    elsif v_op_type = 'remove' then
      select * into v_item
        from public.order_items
       where id = (v_op->>'order_item_id')::uuid
         and order_id = v_order.id
         for update;
      if not found or v_item.status = 'cancelled' then
        raise exception 'order item not found or already cancelled';
      end if;

      if v_item.status = 'new' then
        delete from public.order_items where id = v_item.id;
        v_cancelled_delta := v_cancelled_delta || jsonb_build_object(
          'id', v_item.id, 'menu_item_id', v_item.menu_item_id, 'qty', v_item.qty, 'status', 'new', 'reason', null
        );
      else
        v_reason := btrim(coalesce(v_op->>'reason', ''));
        if length(v_reason) < 3 or length(v_reason) > 200 then
          raise exception 'reason required to cancel preparing/ready/served item';
        end if;
        if v_item.status in ('ready', 'served') and not (select app.is_manager_up()) then
          raise exception 'manager required to cancel ready or served item';
        end if;
        update public.order_items
           set status = 'cancelled',
               cancel_reason = v_reason,
               cancelled_by = v_actor,
               cancelled_at = now(),
               updated_at = now()
         where id = v_item.id;
        v_cancelled_delta := v_cancelled_delta || jsonb_build_object(
          'id', v_item.id, 'menu_item_id', v_item.menu_item_id, 'qty', v_item.qty, 'status', v_item.status, 'reason', v_reason
        );
      end if;

    elsif v_op_type = 'replace' then
      select * into v_item
        from public.order_items
       where id = (v_op->>'order_item_id')::uuid
         and order_id = v_order.id
         for update;
      if not found or v_item.status = 'cancelled' then
        raise exception 'order item not found or already cancelled';
      end if;

      v_menu_item_id := (v_op->>'new_menu_item_id')::uuid;
      v_qty := coalesce((v_op->>'qty')::int, v_item.qty);
      v_note := nullif(btrim(coalesce(v_op->>'note', '')), '');
      if v_menu_item_id is null or v_qty < 1 or v_qty > 99 then
        raise exception 'invalid replace operation';
      end if;

      if v_item.status <> 'new' then
        v_reason := btrim(coalesce(v_op->>'reason', ''));
        if length(v_reason) < 3 or length(v_reason) > 200 then
          raise exception 'reason required to replace preparing/ready/served item';
        end if;
        if v_item.status in ('ready', 'served') and not (select app.is_manager_up()) then
          raise exception 'manager required to replace ready or served item';
        end if;
      else
        v_reason := nullif(btrim(coalesce(v_op->>'reason', '')), '');
      end if;

      insert into public.order_items (order_id, menu_item_id, qty, note, status)
      values (v_order.id, v_menu_item_id, v_qty, left(v_note, 200), v_new_status)
      returning * into v_new_item;

      if v_kds_enabled then
        v_has_new_kds_items := true;
      end if;

      if v_item.status = 'new' then
        delete from public.order_items where id = v_item.id;
      else
        update public.order_items
           set status = 'cancelled',
               cancel_reason = v_reason,
               cancelled_by = v_actor,
               cancelled_at = now(),
               replaced_by_item_id = v_new_item.id,
               updated_at = now()
         where id = v_item.id;
      end if;

      v_cancelled_delta := v_cancelled_delta || jsonb_build_object(
        'id', v_item.id, 'menu_item_id', v_item.menu_item_id, 'qty', v_item.qty,
        'status', v_item.status, 'reason', v_reason, 'replaced_by_item_id', v_new_item.id
      );
      v_added_delta := v_added_delta || jsonb_build_object(
        'id', v_new_item.id, 'menu_item_id', v_new_item.menu_item_id,
        'qty', v_new_item.qty, 'note', v_new_item.note, 'status', v_new_item.status
      );

    else
      raise exception 'unknown edit operation: %', v_op_type;
    end if;
  end loop;

  select count(*)::int into v_active_count
    from public.order_items
   where order_id = v_order.id
     and status <> 'cancelled';

  if v_active_count < 1 then
    raise exception 'order must have at least one active item';
  end if;

  -- If new KDS items were added to an already ready/served order, bring order back to 'sent' so KDS sees delta
  update public.orders
     set status = case
                    when v_has_new_kds_items and status in ('ready', 'served') then 'sent'::public.order_status
                    else status
                  end,
         version = version + 1,
         updated_at = now()
   where id = v_order.id
   returning * into v_order;

  select jsonb_build_object(
    'table_label', v_order.table_label,
    'status', v_order.status,
    'total_vnd', v_order.total_vnd,
    'version', v_order.version,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', oi.id, 'menu_item_id', oi.menu_item_id, 'qty', oi.qty,
        'unit_price_vnd', oi.unit_price_vnd, 'note', oi.note, 'status', oi.status,
        'cancel_reason', oi.cancel_reason
      ) order by oi.id)
      from public.order_items oi where oi.order_id = v_order.id
    ), '[]'::jsonb)
  ) into v_after_snapshot;

  insert into public.audit_log (actor, actor_role, action, entity, entity_id, old_data, new_data)
  values (
    v_actor,
    v_role,
    'EDIT_ORDER',
    'orders',
    v_order.id::text,
    v_before_snapshot,
    v_after_snapshot
  );

  v_result := jsonb_build_object(
    'order', to_jsonb(v_order),
    'delta', jsonb_build_object(
      'added', v_added_delta,
      'cancelled', v_cancelled_delta,
      'updated', v_updated_delta
    )
  );

  insert into public.idempotency_keys (key, scope, actor_id, request_hash, response_status, response_body)
  values (v_idem_key, 'edit_order', v_actor, v_req_hash, 200, v_result)
  on conflict (key) do nothing;

  return v_result;
end $$;

revoke all on function public.edit_order(uuid, int, uuid, text, jsonb) from public, anon;
grant execute on function public.edit_order(uuid, int, uuid, text, jsonb) to authenticated;

-- ───────────── 7. Narrow RPC for branch staff to toggle item sold-out ("Hết món") ─────────────
create or replace function public.toggle_menu_item_sold_out(
  p_menu_item_id uuid,
  p_is_active boolean
)
returns public.menu_items
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_branch uuid := (select app.user_branch());
  v_item public.menu_items;
begin
  if v_role is null or v_branch is null then
    raise exception 'not allowed';
  end if;
  if p_menu_item_id is null or p_is_active is null then
    raise exception 'invalid parameters';
  end if;

  select * into v_item from public.menu_items where id = p_menu_item_id for update;
  if not found or (v_role <> 'admin' and v_item.branch_id is distinct from v_branch) then
    raise exception 'not allowed';
  end if;

  update public.menu_items
     set is_active = p_is_active
   where id = p_menu_item_id
   returning * into v_item;

  return v_item;
end $$;

revoke all on function public.toggle_menu_item_sold_out(uuid, boolean) from public, anon;
grant execute on function public.toggle_menu_item_sold_out(uuid, boolean) to authenticated;

-- ───────────── 8. Hot-query indexes for POS/KDS/Cashier ─────────────
create index if not exists orders_branch_status_updated_idx
  on public.orders (branch_id, status, updated_at desc);

create index if not exists orders_branch_table_open_idx
  on public.orders (branch_id, table_label, updated_at desc)
  where status not in ('paid', 'void');

create index if not exists order_items_order_status_idx
  on public.order_items (order_id, status);
