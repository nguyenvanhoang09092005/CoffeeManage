-- AUD-002 (P0): Require explicit open cash shift belonging to branch for cash payments
-- and lock cash_shifts FOR SHARE to prevent race condition with close_cash_shift (which locks FOR UPDATE).
-- Removes implicit "latest open shift" fallback. VietQR payments remain allowed without an open cash shift.

create or replace function public.record_payment(
  p_order_id uuid,
  p_method public.payment_method,
  p_cash_tendered_vnd int default null,
  p_transfer_ref text default null,
  p_cash_shift_id uuid default null
)
returns public.payments
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_shift public.cash_shifts;
  v_change int := 0;
  v_paid_existing bigint;
  v_payment public.payments;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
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
      cash_tendered_vnd, change_vnd, paid_by, paid_at
    )
    values (
      v_order.id, v_order.branch_id, v_shift.id, 'cash', v_order.total_vnd,
      p_cash_tendered_vnd, v_change, (select auth.uid()), now()
    )
    returning * into v_payment;
  else
    insert into public.payments (
      order_id, branch_id, method, amount_vnd,
      cash_tendered_vnd, change_vnd, transfer_ref, paid_by, paid_at
    )
    values (
      v_order.id, v_order.branch_id, 'vietqr', v_order.total_vnd,
      null, 0, nullif(btrim(coalesce(p_transfer_ref, '')), ''), (select auth.uid()), now()
    )
    returning * into v_payment;
  end if;

  return v_payment;
end $$;

comment on function public.record_payment(uuid, public.payment_method, int, text, uuid) is
  'DEPRECATED (AUD-001/AUD-002): Thu hồi quyền execute khỏi authenticated để tránh client cũ/PWA gọi tạo payment mồ côi (đơn vẫn ở trạng thái served). Giữ hàm chỉ để hoàn tác khẩn cấp; dùng public.pay_and_complete_order.';

-- Thu hồi quyền execute khỏi authenticated (và public, anon) để client cũ/PWA không tạo payment mồ côi;
-- giữ nguyên thân hàm để hoàn tác khẩn cấp nếu cần.
revoke all on function public.record_payment(uuid, public.payment_method, int, text, uuid) from public, anon, authenticated;
