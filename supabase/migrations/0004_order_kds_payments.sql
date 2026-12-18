-- 0004_order_kds_payments.sql — Phase P3: menu_categories, cash_shifts, payments, invoices,
-- atomic submit_order (idempotent), advance_order (ràng buộc payment & lý do hủy/hoàn tiền).
-- Quy ước: tiền là int VND; mọi bảng public bật RLS + GRANT tối thiểu + audit; mọi hàm security definer có search_path = ''.

-- ───────────── 1. menu_categories & gắn category_id vào menu_items ─────────────
create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  name text not null check (length(btrim(name)) between 1 and 80),
  sort_order int not null default 0 check (sort_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, name)
);

create index menu_categories_branch_sort_idx
  on public.menu_categories (branch_id, sort_order, name);

alter table public.menu_items
  add column category_id uuid references public.menu_categories(id) on delete set null;

create index menu_items_branch_category_idx
  on public.menu_items (branch_id, category_id, is_active);

create or replace function app.validate_menu_item_category() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.category_id is not null then
    if not exists (
      select 1 from public.menu_categories c
       where c.id = new.category_id and c.branch_id = new.branch_id
    ) then
      raise exception 'menu category does not belong to branch';
    end if;
  end if;
  return new;
end $$;

create trigger menu_items_validate_category
  before insert or update of category_id, branch_id on public.menu_items
  for each row execute function app.validate_menu_item_category();

create trigger menu_categories_set_updated_at
  before update on public.menu_categories
  for each row execute function app.set_updated_at();

create trigger audit_menu_categories
  after insert or update or delete on public.menu_categories
  for each row execute function app.audit();

-- ───────────── 2. cash_shifts (mở/đóng ca két, chênh lệch -> manager duyệt) ─────────────
create type public.cash_shift_status as enum ('open', 'closed', 'pending_approval', 'approved');

create table public.cash_shifts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  opened_by uuid not null default auth.uid() references public.profiles(id),
  opened_at timestamptz not null default now(),
  opening_float_vnd int not null default 0 check (opening_float_vnd >= 0),
  closed_by uuid references public.profiles(id),
  closed_at timestamptz,
  expected_cash_vnd int check (expected_cash_vnd is null or expected_cash_vnd >= 0),
  counted_cash_vnd int check (counted_cash_vnd is null or counted_cash_vnd >= 0),
  variance_vnd int,
  close_note text check (close_note is null or length(close_note) <= 300),
  status public.cash_shift_status not null default 'open',
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  approval_note text check (approval_note is null or length(approval_note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index cash_shifts_one_open_per_branch
  on public.cash_shifts (branch_id)
  where status = 'open';

create index cash_shifts_branch_opened_idx
  on public.cash_shifts (branch_id, opened_at desc);

create or replace function app.guard_cash_shift_immutability() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'cash_shifts cannot be deleted';
  end if;
  if old.status in ('closed', 'approved') then
    raise exception 'finalized cash_shift is immutable';
  end if;
  return new;
end $$;

create trigger cash_shifts_immutable_final
  before update or delete on public.cash_shifts
  for each row execute function app.guard_cash_shift_immutability();

create trigger cash_shifts_set_updated_at
  before update on public.cash_shifts
  for each row execute function app.set_updated_at();

create trigger audit_cash_shifts
  after insert or update or delete on public.cash_shifts
  for each row execute function app.audit();

-- ───────────── 3. payments (tiền mặt / VietQR, bất biến) ─────────────
create type public.payment_method as enum ('cash', 'vietqr');
create type public.payment_status as enum ('completed', 'refunded');

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  branch_id uuid not null references public.branches(id),
  cash_shift_id uuid references public.cash_shifts(id),
  method public.payment_method not null,
  amount_vnd int not null check (amount_vnd > 0),
  cash_tendered_vnd int check (cash_tendered_vnd is null or cash_tendered_vnd >= amount_vnd),
  change_vnd int not null default 0 check (change_vnd >= 0),
  transfer_ref text check (transfer_ref is null or length(transfer_ref) <= 100),
  status public.payment_status not null default 'completed',
  paid_by uuid not null default auth.uid() references public.profiles(id),
  paid_at timestamptz not null default now(),
  refunded_by uuid references public.profiles(id),
  refunded_at timestamptz,
  refund_reason text check (refund_reason is null or length(refund_reason) <= 300),
  created_at timestamptz not null default now(),
  constraint payments_method_fields_check check (
    (method = 'cash' and cash_tendered_vnd is not null and change_vnd = cash_tendered_vnd - amount_vnd)
    or (method = 'vietqr' and cash_tendered_vnd is null and change_vnd = 0)
  )
);

create index payments_order_idx on public.payments (order_id);
create index payments_branch_paid_idx on public.payments (branch_id, paid_at desc);
create index payments_shift_idx on public.payments (cash_shift_id) where cash_shift_id is not null;

create or replace function app.guard_payments_immutability() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'payments cannot be deleted';
  end if;
  if not (
    old.status = 'completed'
    and new.status = 'refunded'
    and new.order_id = old.order_id
    and new.branch_id = old.branch_id
    and new.cash_shift_id is not distinct from old.cash_shift_id
    and new.method = old.method
    and new.amount_vnd = old.amount_vnd
    and new.cash_tendered_vnd is not distinct from old.cash_tendered_vnd
    and new.change_vnd = old.change_vnd
    and new.paid_by = old.paid_by
    and new.paid_at = old.paid_at
  ) then
    raise exception 'payments are immutable';
  end if;
  return new;
end $$;

create trigger payments_immutable
  before update or delete on public.payments
  for each row execute function app.guard_payments_immutability();

create trigger audit_payments
  after insert or update or delete on public.payments
  for each row execute function app.audit();

-- ───────────── 4. invoices (lưu số HĐ/mã tra cứu từ InvoiceProvider) ─────────────
create type public.invoice_status as enum ('pending', 'issued', 'failed', 'cancelled');

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id),
  branch_id uuid not null references public.branches(id),
  provider text not null check (length(btrim(provider)) between 1 and 64),
  invoice_number text check (invoice_number is null or length(btrim(invoice_number)) <= 64),
  lookup_code text check (lookup_code is null or length(btrim(lookup_code)) <= 128),
  status public.invoice_status not null default 'pending',
  total_vnd int not null check (total_vnd >= 0),
  issued_by uuid default auth.uid() references public.profiles(id),
  issued_at timestamptz,
  provider_payload jsonb,
  error_message text check (error_message is null or length(error_message) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index invoices_branch_created_idx on public.invoices (branch_id, created_at desc);
create index invoices_lookup_code_idx on public.invoices (lookup_code) where lookup_code is not null;

create or replace function app.guard_invoices_immutability() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'invoices cannot be deleted';
  end if;
  if old.status = 'issued' and not (
    new.status = 'cancelled'
    and new.order_id = old.order_id
    and new.branch_id = old.branch_id
    and new.provider = old.provider
    and new.invoice_number is not distinct from old.invoice_number
    and new.lookup_code is not distinct from old.lookup_code
    and new.total_vnd = old.total_vnd
    and new.issued_by is not distinct from old.issued_by
    and new.issued_at is not distinct from old.issued_at
  ) then
    raise exception 'issued invoice is immutable';
  end if;
  return new;
end $$;

create trigger invoices_immutable
  before update or delete on public.invoices
  for each row execute function app.guard_invoices_immutability();

create trigger invoices_set_updated_at
  before update on public.invoices
  for each row execute function app.set_updated_at();

create trigger audit_invoices
  after insert or update or delete on public.invoices
  for each row execute function app.audit();

-- ───────────── 5. Bổ sung trường hủy/hoàn tiền trên orders & cập nhật advance_order ─────────────
alter table public.orders
  add column void_reason text check (void_reason is null or length(void_reason) <= 300),
  add column voided_by uuid references public.profiles(id),
  add column voided_at timestamptz;

drop function if exists public.advance_order(uuid, public.order_status);

create or replace function public.advance_order(
  p_order uuid,
  p_to public.order_status,
  p_reason text default null
)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_paid_total bigint;
  v_reason text;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;

  select * into o from public.orders where id = p_order for update;
  if not found or o.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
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
    or (o.status = 'served'    and p_to in ('paid','void'))
    or (o.status = 'paid'      and p_to = 'void')
  ) then
    raise exception 'invalid transition % -> %', o.status, p_to;
  end if;

  if p_to = 'paid' then
    select coalesce(sum(p.amount_vnd), 0) into v_paid_total
      from public.payments p
     where p.order_id = o.id and p.status = 'completed';

    if o.total_vnd <= 0 or v_paid_total < o.total_vnd or not exists (
      select 1 from public.payments p
       where p.order_id = o.id and p.status = 'completed'
    ) then
      raise exception 'valid payment required';
    end if;
  end if;

  if p_to = 'void' then
    if o.status = 'paid' then
      update public.payments
         set status = 'refunded',
             refunded_by = (select auth.uid()),
             refunded_at = now(),
             refund_reason = v_reason
       where order_id = o.id and status = 'completed';

      update public.invoices
         set status = 'cancelled',
             updated_at = now()
       where order_id = o.id and status = 'issued';
    end if;

    update public.orders
       set status = 'void',
           void_reason = v_reason,
           voided_by = (select auth.uid()),
           voided_at = now(),
           updated_at = now()
     where id = p_order
     returning * into o;
  else
    update public.orders
       set status = p_to,
           updated_at = now()
     where id = p_order
     returning * into o;
  end if;

  return o;
end $$;

comment on function public.advance_order(uuid, public.order_status, text) is
  'Chuyển trạng thái hợp lệ; paid yêu cầu bản ghi payments hợp lệ đủ tiền; hủy/hoàn tiền (void) cần manager+ và lý do bắt buộc.';

revoke all on function public.advance_order(uuid, public.order_status, text) from public, anon;
grant execute on function public.advance_order(uuid, public.order_status, text) to authenticated;

-- ───────────── 6. RPC nghiệp vụ P3: submit_order, cash_shifts, record_payment, save_invoice_result ─────────────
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

  -- Idempotency: nếu đã tồn tại client_key cùng chi nhánh -> trả lại đơn cũ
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

  begin
    insert into public.orders (client_key, branch_id, table_label, status, created_by)
    values (p_client_key, v_branch, left(btrim(coalesce(p_table_label, 'Mang đi')), 60), 'open', v_actor)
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
    -- Không đọc unit_price_vnd từ client; trigger order_items_price ép giá server từ menu_items cùng chi nhánh
    insert into public.order_items (order_id, menu_item_id, qty, note)
    values (v_order.id, v_menu_item_id, v_qty, left(v_note, 200));
  end loop;

  update public.orders
     set status = 'sent',
         updated_at = now()
   where id = v_order.id
   returning * into v_order;

  return v_order;
end $$;

revoke all on function public.submit_order(uuid, text, jsonb) from public, anon;
grant execute on function public.submit_order(uuid, text, jsonb) to authenticated;

create or replace function public.open_cash_shift(p_opening_float_vnd int default 0)
returns public.cash_shifts
language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid;
  v_actor uuid;
  v_shift public.cash_shifts;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;
  v_branch := (select app.user_branch());
  v_actor := (select auth.uid());
  if v_branch is null or v_actor is null then
    raise exception 'not allowed';
  end if;
  if p_opening_float_vnd is null or p_opening_float_vnd < 0 then
    raise exception 'invalid opening float';
  end if;

  insert into public.cash_shifts (branch_id, opened_by, opening_float_vnd, status)
  values (v_branch, v_actor, p_opening_float_vnd, 'open')
  returning * into v_shift;

  return v_shift;
end $$;

revoke all on function public.open_cash_shift(int) from public, anon;
grant execute on function public.open_cash_shift(int) to authenticated;

create or replace function public.close_cash_shift(
  p_shift_id uuid,
  p_counted_cash_vnd int,
  p_note text default null
)
returns public.cash_shifts
language plpgsql security definer set search_path = '' as $$
declare
  v_shift public.cash_shifts;
  v_cash_sales bigint;
  v_expected int;
  v_variance int;
  v_next_status public.cash_shift_status;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;
  if p_counted_cash_vnd is null or p_counted_cash_vnd < 0 then
    raise exception 'invalid counted cash';
  end if;

  select * into v_shift from public.cash_shifts where id = p_shift_id for update;
  if not found or v_shift.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;
  if v_shift.status <> 'open' then
    raise exception 'cash shift is not open';
  end if;

  select coalesce(sum(p.amount_vnd), 0) into v_cash_sales
    from public.payments p
   where p.cash_shift_id = v_shift.id
     and p.method = 'cash'
     and p.status = 'completed';

  v_expected := v_shift.opening_float_vnd + v_cash_sales::int;
  v_variance := p_counted_cash_vnd - v_expected;
  v_next_status := case when v_variance = 0 then 'closed'::public.cash_shift_status
                        else 'pending_approval'::public.cash_shift_status end;

  update public.cash_shifts
     set closed_by = (select auth.uid()),
         closed_at = now(),
         expected_cash_vnd = v_expected,
         counted_cash_vnd = p_counted_cash_vnd,
         variance_vnd = v_variance,
         close_note = nullif(btrim(coalesce(p_note, '')), ''),
         status = v_next_status,
         updated_at = now()
   where id = v_shift.id
   returning * into v_shift;

  return v_shift;
end $$;

revoke all on function public.close_cash_shift(uuid, int, text) from public, anon;
grant execute on function public.close_cash_shift(uuid, int, text) to authenticated;

create or replace function public.approve_cash_shift(
  p_shift_id uuid,
  p_note text default null
)
returns public.cash_shifts
language plpgsql security definer set search_path = '' as $$
declare
  v_shift public.cash_shifts;
  v_role public.app_role;
begin
  v_role := (select app.user_role());
  if not (select app.is_manager_up()) then
    raise exception 'manager required';
  end if;

  select * into v_shift from public.cash_shifts where id = p_shift_id for update;
  if not found or (v_role <> 'admin' and v_shift.branch_id is distinct from (select app.user_branch())) then
    raise exception 'not allowed';
  end if;
  if v_shift.status <> 'pending_approval' then
    raise exception 'cash shift does not require approval';
  end if;

  update public.cash_shifts
     set status = 'approved',
         approved_by = (select auth.uid()),
         approved_at = now(),
         approval_note = nullif(btrim(coalesce(p_note, '')), ''),
         updated_at = now()
   where id = v_shift.id
   returning * into v_shift;

  return v_shift;
end $$;

revoke all on function public.approve_cash_shift(uuid, text) from public, anon;
grant execute on function public.approve_cash_shift(uuid, text) to authenticated;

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
  v_shift_id uuid;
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

    if p_cash_shift_id is not null then
      select s.id into v_shift_id
        from public.cash_shifts s
       where s.id = p_cash_shift_id
         and s.branch_id = v_order.branch_id
         and s.status = 'open';
      if v_shift_id is null then
        raise exception 'invalid or closed cash shift';
      end if;
    else
      select s.id into v_shift_id
        from public.cash_shifts s
       where s.branch_id = v_order.branch_id
         and s.status = 'open'
       limit 1;
    end if;

    insert into public.payments (
      order_id, branch_id, cash_shift_id, method, amount_vnd,
      cash_tendered_vnd, change_vnd, paid_by, paid_at
    )
    values (
      v_order.id, v_order.branch_id, v_shift_id, 'cash', v_order.total_vnd,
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

revoke all on function public.record_payment(uuid, public.payment_method, int, text, uuid) from public, anon;
grant execute on function public.record_payment(uuid, public.payment_method, int, text, uuid) to authenticated;

create or replace function public.save_invoice_result(
  p_order_id uuid,
  p_provider text,
  p_invoice_number text,
  p_lookup_code text,
  p_status public.invoice_status,
  p_provider_payload jsonb default null,
  p_error_message text default null
)
returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_existing public.invoices;
  v_inv public.invoices;
  v_provider text := btrim(coalesce(p_provider, ''));
  v_num text := nullif(btrim(coalesce(p_invoice_number, '')), '');
  v_code text := nullif(btrim(coalesce(p_lookup_code, '')), '');
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;
  if v_order.status <> 'paid' then
    raise exception 'order must be paid before issuing invoice';
  end if;
  if length(v_provider) < 1 or length(v_provider) > 64 then
    raise exception 'invalid invoice provider';
  end if;
  if p_status = 'issued' and (v_num is null or v_code is null) then
    raise exception 'invoice number and lookup code required';
  end if;

  select * into v_existing from public.invoices where order_id = v_order.id for update;
  if found then
    if v_existing.status = 'issued' then
      raise exception 'invoice already issued';
    end if;
    update public.invoices
       set provider = v_provider,
           invoice_number = v_num,
           lookup_code = v_code,
           status = p_status,
           total_vnd = v_order.total_vnd,
           issued_by = (select auth.uid()),
           issued_at = case when p_status = 'issued' then now() else null end,
           provider_payload = p_provider_payload,
           error_message = nullif(btrim(coalesce(p_error_message, '')), ''),
           updated_at = now()
     where id = v_existing.id
     returning * into v_inv;
  else
    insert into public.invoices (
      order_id, branch_id, provider, invoice_number, lookup_code,
      status, total_vnd, issued_by, issued_at, provider_payload, error_message
    )
    values (
      v_order.id, v_order.branch_id, v_provider, v_num, v_code,
      p_status, v_order.total_vnd, (select auth.uid()),
      case when p_status = 'issued' then now() else null end,
      p_provider_payload, nullif(btrim(coalesce(p_error_message, '')), '')
    )
    returning * into v_inv;
  end if;

  return v_inv;
end $$;

revoke all on function public.save_invoice_result(uuid, text, text, text, public.invoice_status, jsonb, text) from public, anon;
grant execute on function public.save_invoice_result(uuid, text, text, text, public.invoice_status, jsonb, text) to authenticated;

-- ───────────── 7. RLS & GRANT tối thiểu cho 4 bảng mới ─────────────
alter table public.menu_categories enable row level security;
alter table public.cash_shifts     enable row level security;
alter table public.payments        enable row level security;
alter table public.invoices        enable row level security;

revoke all on public.menu_categories, public.cash_shifts, public.payments, public.invoices from anon, authenticated;

grant select, insert, update, delete on public.menu_categories to authenticated;
-- cash_shifts, payments, invoices: chỉ SELECT trực tiếp; mọi ghi đi qua RPC security definer
grant select on public.cash_shifts, public.payments, public.invoices to authenticated;

create policy menu_categories_read on public.menu_categories for select to authenticated
  using (
    branch_id = (select app.user_branch())
    or (select app.user_role()) = 'admin'
  );

create policy menu_categories_write on public.menu_categories for all to authenticated
  using (
    (select app.is_manager_up())
    and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin')
  )
  with check (
    (select app.is_manager_up())
    and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin')
  );

create policy cash_shifts_read on public.cash_shifts for select to authenticated
  using (
    branch_id = (select app.user_branch())
    or (select app.user_role()) = 'admin'
  );

create policy payments_read on public.payments for select to authenticated
  using (
    branch_id = (select app.user_branch())
    or (select app.user_role()) = 'admin'
  );

create policy invoices_read on public.invoices for select to authenticated
  using (
    branch_id = (select app.user_branch())
    or (select app.user_role()) = 'admin'
  );

-- Đảm bảo service_role có quyền trên các bảng & sequence mới
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on all tables in schema public to service_role;
    grant all on all sequences in schema public to service_role;
  end if;
end $$;
