-- 0014_inventory_allow_shortage_on_sale.sql
-- Business decision: Do NOT block order payment when book stock is insufficient.
-- Deduct up to available physical stock (keeping stock_levels.qty_base >= 0 and batches.qty_remaining >= 0),
-- and record any unfulfilled quantity in a dedicated public.stock_shortages table for manager reconciliation.
-- Existing stock_movements ledger remains 100% physical (no negative stock leaks into inventory or COGS reports).

create type public.stock_shortage_status as enum ('open', 'resolved', 'voided');

create table public.stock_shortages (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  item_id uuid not null references public.inventory_items(id),
  ref_type text not null default 'order' check (length(btrim(ref_type)) between 1 and 40),
  ref_id uuid not null,
  qty_required numeric(14,3) not null check (qty_required > 0),
  qty_deducted numeric(14,3) not null check (qty_deducted >= 0),
  qty_shortage numeric(14,3) not null check (qty_shortage > 0),
  unit_cost_vnd int not null default 0 check (unit_cost_vnd >= 0),
  estimated_cost_vnd int not null default 0 check (estimated_cost_vnd >= 0),
  cost_unknown boolean not null default false,
  status public.stock_shortage_status not null default 'open',
  reason text check (reason is null or length(reason) <= 300),
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null or length(resolution_note) <= 300),
  updated_at timestamptz not null default now(),
  constraint stock_shortages_qty_sum_check check (qty_deducted + qty_shortage = qty_required)
);

create index stock_shortages_branch_status_idx
  on public.stock_shortages (branch_id, status, created_at desc);

create index stock_shortages_ref_idx
  on public.stock_shortages (ref_type, ref_id);

create index stock_shortages_item_idx
  on public.stock_shortages (branch_id, item_id, created_at desc);

create trigger stock_shortages_set_updated_at
  before update on public.stock_shortages
  for each row execute function app.set_updated_at();

create trigger audit_stock_shortages
  after insert or update or delete on public.stock_shortages
  for each row execute function app.audit();

alter table public.stock_shortages enable row level security;

revoke all on public.stock_shortages from public, anon, authenticated;
grant select on public.stock_shortages to authenticated;

create policy stock_shortages_read on public.stock_shortages
  for select to authenticated
  using (
    (select app.user_role()) = 'admin'
    or (
      (select app.user_role()) = 'manager'
      and branch_id = (select app.user_branch())
    )
  );

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.stock_shortages to service_role;
  end if;
end $$;

-- Drop old 8-arg signature to avoid overload ambiguity, then recreate with optional p_allow_shortage (default false)
drop function if exists app.consume_stock_fefo(
  uuid, uuid, numeric, public.stock_movement_type, text, uuid, text, uuid
);

create or replace function app.consume_stock_fefo(
  p_branch uuid,
  p_item uuid,
  p_qty numeric,
  p_type public.stock_movement_type,
  p_ref_type text,
  p_ref_id uuid,
  p_reason text,
  p_actor uuid,
  p_allow_shortage boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_level public.stock_levels;
  v_qty numeric(14,3) := round(p_qty, 3);
  v_actual numeric(14,3);
  v_shortage numeric(14,3) := 0;
  v_shortage_id uuid := null;
  v_shortage_unit_cost int := 0;
  v_last_in_cost int := null;
  v_cost_unknown boolean := false;
  v_shortage_cost int := 0;
  v_remaining numeric(14,3);
  v_batch record;
  v_take numeric(14,3);
  v_line_cost int;
  v_slices jsonb := '[]'::jsonb;
begin
  if v_qty <= 0 then
    raise exception 'invalid outgoing quantity';
  end if;

  if coalesce(p_allow_shortage, false) then
    v_level := app.ensure_and_lock_stock_level(p_branch, p_item);
    v_actual := least(v_level.qty_base, v_qty);
    v_shortage := v_qty - v_actual;
  else
    select * into v_level
      from public.stock_levels
     where branch_id = p_branch
       and item_id = p_item
     for update;

    if not found or v_level.qty_base < v_qty then
      raise exception 'insufficient stock for item %', p_item;
    end if;

    v_actual := v_qty;
    v_shortage := 0;
  end if;

  if v_actual > 0 then
    v_remaining := v_actual;

    for v_batch in
      select id, expiry_date, lot_code, qty_remaining
        from public.batches
       where branch_id = p_branch
         and item_id = p_item
         and qty_remaining > 0
       order by expiry_date asc nulls last, received_at asc, id asc
       for update
    loop
      exit when v_remaining <= 0;

      v_take := least(v_batch.qty_remaining, v_remaining);
      v_line_cost := round(v_take * v_level.avg_cost_vnd)::int;

      update public.batches
         set qty_remaining = qty_remaining - v_take
       where id = v_batch.id;

      insert into public.stock_movements (
        branch_id, item_id, batch_id, movement_type, qty_delta,
        unit_cost_vnd, total_cost_vnd, ref_type, ref_id, reason, created_by
      )
      values (
        p_branch, p_item, v_batch.id, p_type, -v_take,
        v_level.avg_cost_vnd, v_line_cost, p_ref_type, p_ref_id, p_reason, p_actor
      );

      v_slices := v_slices || jsonb_build_object(
        'batch_id', v_batch.id,
        'expiry_date', v_batch.expiry_date,
        'lot_code', v_batch.lot_code,
        'qty_taken', v_take,
        'total_cost_vnd', v_line_cost
      );

      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      v_line_cost := round(v_remaining * v_level.avg_cost_vnd)::int;
      insert into public.stock_movements (
        branch_id, item_id, batch_id, movement_type, qty_delta,
        unit_cost_vnd, total_cost_vnd, ref_type, ref_id, reason, created_by
      )
      values (
        p_branch, p_item, null, p_type, -v_remaining,
        v_level.avg_cost_vnd, v_line_cost, p_ref_type, p_ref_id, p_reason, p_actor
      );

      v_slices := v_slices || jsonb_build_object(
        'batch_id', null,
        'expiry_date', null,
        'lot_code', null,
        'qty_taken', v_remaining,
        'total_cost_vnd', v_line_cost
      );
    end if;

    update public.stock_levels
       set qty_base = qty_base - v_actual,
           updated_at = now()
     where id = v_level.id
     returning * into v_level;
  end if;

  if v_shortage > 0 then
    v_shortage_unit_cost := coalesce(v_level.avg_cost_vnd, 0);
    v_cost_unknown := false;

    if v_shortage_unit_cost <= 0 then
      select m.unit_cost_vnd
        into v_last_in_cost
        from public.stock_movements m
       where m.branch_id = p_branch
         and m.item_id = p_item
         and m.movement_type = 'in'
         and m.unit_cost_vnd > 0
       order by m.created_at desc, m.id desc
       limit 1;

      if found and coalesce(v_last_in_cost, 0) > 0 then
        v_shortage_unit_cost := v_last_in_cost;
      else
        v_shortage_unit_cost := 0;
        v_cost_unknown := true;
      end if;
    end if;

    v_shortage_cost := case
      when v_cost_unknown then 0
      else round(v_shortage * v_shortage_unit_cost)::int
    end;

    insert into public.stock_shortages (
      branch_id, item_id, ref_type, ref_id,
      qty_required, qty_deducted, qty_shortage,
      unit_cost_vnd, estimated_cost_vnd, cost_unknown,
      status, reason, created_by
    )
    values (
      p_branch, p_item, coalesce(p_ref_type, 'order'), p_ref_id,
      v_qty, v_actual, v_shortage,
      v_shortage_unit_cost, v_shortage_cost, v_cost_unknown,
      'open', p_reason, p_actor
    )
    returning id into v_shortage_id;
  end if;

  if not coalesce(p_allow_shortage, false) then
    return jsonb_build_object(
      'new_qty_base', v_level.qty_base,
      'avg_cost_vnd', v_level.avg_cost_vnd,
      'slices', v_slices
    );
  end if;

  return jsonb_build_object(
    'new_qty_base', v_level.qty_base,
    'avg_cost_vnd', v_level.avg_cost_vnd,
    'qty_deducted', v_actual,
    'shortage_qty', v_shortage,
    'shortage_id', v_shortage_id,
    'cost_unknown', v_cost_unknown,
    'slices', v_slices
  );
end $$;

revoke all on function app.consume_stock_fefo(
  uuid, uuid, numeric, public.stock_movement_type, text, uuid, text, uuid, boolean
) from public, anon, authenticated;

-- Update pay_and_complete_order to pass p_allow_shortage => true and return shortages summary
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

  -- Deduct up to available physical stock; record any shortfall in public.stock_shortages
  for v_ing in
    select rl.item_id, round(sum(oi.qty * rl.qty_base), 3) as req_qty
      from public.order_items oi
      join public.recipes r
        on r.menu_item_id = oi.menu_item_id
       and r.branch_id = v_order.branch_id
       and r.is_active
      join public.recipe_lines rl on rl.recipe_id = r.id
     where oi.order_id = v_order.id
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

    if coalesce((v_consume->>'shortage_qty')::numeric, 0) > 0 then
      v_shortages := v_shortages || jsonb_build_object(
        'shortage_id', v_consume->>'shortage_id',
        'item_id', v_ing.item_id,
        'qty_shortage', (v_consume->>'shortage_qty')::numeric
      );
    end if;
  end loop;

  update public.orders
     set status = 'paid',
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

-- Update advance_order(..., 'void') to also mark any open stock_shortages for that order as 'voided'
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

      update public.stock_shortages
         set status = 'voided',
             resolved_by = v_actor,
             resolved_at = now(),
             resolution_note = v_reason,
             updated_at = now()
       where ref_type = 'order'
         and ref_id = o.id
         and status = 'open';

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

    update public.orders
       set status = 'void',
           void_reason = v_reason,
           voided_by = v_actor,
           voided_at = now(),
           updated_at = now()
     where id = o.id
     returning * into o;
    return o;
  end if;

  update public.orders
     set status = p_to,
         updated_at = now()
   where id = o.id
   returning * into o;

  return o;
end $$;

revoke all on function public.advance_order(uuid, public.order_status, text) from public, anon;
grant execute on function public.advance_order(uuid, public.order_status, text) to authenticated;

comment on function public.advance_order(uuid, public.order_status, text) is
  'Chuyển trạng thái hợp lệ (open -> sent -> preparing -> ready -> served, hoặc void); payments bắt buộc. Không cho chuyển sang paid trực tiếp — bắt buộc dùng public.pay_and_complete_order.';

-- RPC đóng mục thiếu hụt tồn kho (chỉ manager trở lên, cùng chi nhánh hoặc admin, chỉ open -> resolved, ghi chú 3-300 ký tự, tự động ghi audit qua trigger)
create or replace function public.resolve_stock_shortage(
  p_id uuid,
  p_note text
)
returns public.stock_shortages
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.stock_shortages;
  v_note text;
begin
  if not (select app.is_manager_up()) then
    raise exception 'manager required';
  end if;

  v_note := btrim(coalesce(p_note, ''));
  if length(v_note) < 3 or length(v_note) > 300 then
    raise exception 'resolution note must be 3-300 characters';
  end if;

  select * into v_row
    from public.stock_shortages
   where id = p_id
     for update;

  if not found then
    raise exception 'stock shortage not found';
  end if;

  if (select app.user_role()) <> 'admin'
     and v_row.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  if v_row.status <> 'open' then
    raise exception 'only open stock shortage can be resolved';
  end if;

  update public.stock_shortages
     set status = 'resolved',
         resolved_by = (select auth.uid()),
         resolved_at = now(),
         resolution_note = v_note,
         updated_at = now()
   where id = v_row.id
   returning * into v_row;

  return v_row;
end $$;

comment on function public.resolve_stock_shortage(uuid, text) is
  'Đóng mục thiếu hụt tồn kho (open -> resolved) sau khi quản lý nhập kho bù hoặc kiểm kê. Chỉ manager (cùng chi nhánh) hoặc admin; bắt buộc ghi chú 3-300 ký tự; ghi audit tự động.';

revoke all on function public.resolve_stock_shortage(uuid, text) from public, anon;
grant execute on function public.resolve_stock_shortage(uuid, text) to authenticated;
