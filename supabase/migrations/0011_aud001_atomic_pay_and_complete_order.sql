-- AUD-001 (P0): Atomic payment + FEFO stock deduction + order paid transition
-- AUD-002 (P0): Explicit open cash shift required + FOR SHARE lock for cash payments
-- Blocks legacy two-step flow: advance_order(..., 'paid') now raises an error directing callers to pay_and_complete_order.
-- Voiding a served/paid order refunds completed payments, cancels issued invoices, and restores out_sale stock via in_void.

alter table public.payments
  add column if not exists idempotency_key uuid;

create unique index if not exists payments_branch_idempotency_key_uq
  on public.payments (branch_id, idempotency_key)
  where idempotency_key is not null;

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
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  -- Idempotency: if the same idempotency key already completed payment for this order, return existing result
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
        return jsonb_build_object(
          'order', to_jsonb(v_order),
          'payment', to_jsonb(v_payment)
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

    -- AUD-002: Require explicit open cash shift belonging to the order's branch, locked FOR SHARE against close_cash_shift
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

  -- Atomic FEFO stock deduction inside the same transaction (locked in item_id ASC order)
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
    perform app.consume_stock_fefo(
      v_order.branch_id,
      v_ing.item_id,
      v_ing.req_qty,
      'out_sale',
      'order',
      v_order.id,
      'Xuất bán tự động theo đơn',
      v_actor
    );
  end loop;

  update public.orders
     set status = 'paid',
         updated_at = now()
   where id = v_order.id
   returning * into v_order;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'payment', to_jsonb(v_payment)
  );
end $$;

comment on function public.pay_and_complete_order(uuid, public.payment_method, int, text, uuid, uuid) is
  'Thanh toán nguyên tử: ghi payments (bắt buộc p_cash_shift_id đang mở nếu tiền mặt), trừ kho FEFO và chuyển đơn sang paid trong 1 transaction.';

revoke all on function public.pay_and_complete_order(uuid, public.payment_method, int, text, uuid, uuid) from public, anon;
grant execute on function public.pay_and_complete_order(uuid, public.payment_method, int, text, uuid, uuid) to authenticated;

-- Update advance_order:
-- 1) Block p_to = 'paid' with guidance to use pay_and_complete_order.
-- 2) Voiding a served OR paid order refunds any completed payments, cancels issued invoices, and restores out_sale stock.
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

comment on function public.advance_order(uuid, public.order_status, text) is
  'Chuyển trạng thái hợp lệ (open -> sent -> preparing -> ready -> served, hoặc void). Không cho chuyển sang paid trực tiếp — bắt buộc dùng pay_and_complete_order.';

revoke all on function public.advance_order(uuid, public.order_status, text) from public, anon;
grant execute on function public.advance_order(uuid, public.order_status, text) to authenticated;
