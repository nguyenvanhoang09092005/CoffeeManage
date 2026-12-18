-- 0001_foundation.sql — nền tảng: vai trò, chi nhánh, hồ sơ, audit, menu, order.
-- Chạy trên Supabase (auth.uid() có sẵn). Mọi bảng public PHẢI bật RLS.
-- Tiền luôn là số nguyên VND (int/bigint), KHÔNG dùng float.

create extension if not exists pgcrypto;

create schema if not exists app;                 -- hàm nội bộ, KHÔNG expose qua API
revoke all on schema app from public;
grant usage on schema app to authenticated;

create type public.app_role as enum ('admin', 'manager', 'staff');
create type public.order_status as enum ('open','sent','preparing','ready','served','paid','void');

-- ───────────── Chi nhánh & hồ sơ ─────────────
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  geofence_m int not null default 100 check (geofence_m between 10 and 1000),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  branch_id uuid references public.branches(id),
  role public.app_role not null default 'staff',
  full_name text not null,
  phone text,
  is_active boolean not null default true,       -- khóa tài khoản = mất quyền NGAY (không chờ JWT hết hạn)
  created_at timestamptz not null default now()
);

-- ───────────── Hàm hỗ trợ RLS (đọc DB nên thu hồi quyền có hiệu lực tức thì) ─────────────
create or replace function app.user_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = (select auth.uid()) and p.is_active
$$;

create or replace function app.user_branch() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.branch_id from public.profiles p where p.id = (select auth.uid()) and p.is_active
$$;

create or replace function app.is_manager_up() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app.user_role()) in ('admin','manager'), false)
$$;

grant execute on function app.user_role(), app.user_branch(), app.is_manager_up() to authenticated;

-- ───────────── Audit log: chỉ ghi qua trigger, không sửa/xóa được ─────────────
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_role public.app_role,
  action text not null,
  entity text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb
);

create or replace function app.deny_mutation() returns trigger
language plpgsql as $$ begin raise exception 'append-only table'; end $$;

create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function app.deny_mutation();

create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_new jsonb;
begin
  v_old := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  insert into public.audit_log(actor, actor_role, action, entity, entity_id, old_data, new_data)
  values ((select auth.uid()), (select app.user_role()), tg_op, tg_table_name,
          coalesce(v_new->>'id', v_old->>'id'), v_old, v_new);
  return coalesce(new, old);
end $$;

-- ───────────── Menu & order ─────────────
create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  name text not null,
  category text,
  price_vnd int not null check (price_vnd >= 0),
  image_url text,                                -- ảnh menu (công khai) → Cloudinary
  is_active boolean not null default true
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  client_key uuid unique,                        -- idempotency: chống tạo trùng khi mạng yếu / gửi lại
  branch_id uuid not null references public.branches(id),
  table_label text,
  status public.order_status not null default 'open',
  created_by uuid not null default auth.uid() references public.profiles(id),
  total_vnd int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_branch_open_idx on public.orders (branch_id, created_at desc)
  where status not in ('paid','void');           -- màn hình pha chế chỉ quét đơn đang mở

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id),
  qty int not null check (qty between 1 and 99),
  unit_price_vnd int not null default 0,         -- do trigger gán, client không được tự đặt giá
  note text check (length(note) <= 200)
);
create index order_items_order_idx on public.order_items(order_id);

-- Giá lấy từ menu (server-side) + tính lại tổng tiền
create or replace function app.order_item_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select m.price_vnd into new.unit_price_vnd
  from public.menu_items m
  join public.orders o on o.id = new.order_id and o.branch_id = m.branch_id
  where m.id = new.menu_item_id and m.is_active;
  if new.unit_price_vnd is null then raise exception 'menu item invalid for this order'; end if;
  return new;
end $$;
create trigger order_items_price before insert on public.order_items
  for each row execute function app.order_item_price();

create or replace function app.order_total() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_order uuid := coalesce(new.order_id, old.order_id);
begin
  update public.orders o
     set total_vnd = coalesce((select sum(qty * unit_price_vnd) from public.order_items where order_id = v_order), 0),
         updated_at = now()
   where o.id = v_order;
  return null;
end $$;
create trigger order_items_total after insert or update or delete on public.order_items
  for each row execute function app.order_total();

-- Chuyển trạng thái hợp lệ; thanh toán/hủy đơn cần manager+
create or replace function public.advance_order(p_order uuid, p_to public.order_status)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;
  if p_to in ('void') and not (select app.is_manager_up()) then raise exception 'manager required'; end if;
  if not (
       (o.status = 'open'      and p_to in ('sent','void'))
    or (o.status = 'sent'      and p_to in ('preparing','void'))
    or (o.status = 'preparing' and p_to in ('ready','void'))
    or (o.status = 'ready'     and p_to in ('served','void'))
    or (o.status = 'served'    and p_to in ('paid','void'))
  ) then raise exception 'invalid transition % -> %', o.status, p_to; end if;
  update public.orders set status = p_to, updated_at = now() where id = p_order returning * into o;
  return o;
end $$;
revoke all on function public.advance_order(uuid, public.order_status) from public, anon;
grant execute on function public.advance_order(uuid, public.order_status) to authenticated;

-- ───────────── Audit triggers ─────────────
create trigger audit_profiles   after insert or update or delete on public.profiles   for each row execute function app.audit();
create trigger audit_menu_items after insert or update or delete on public.menu_items for each row execute function app.audit();
create trigger audit_orders     after update or delete           on public.orders     for each row execute function app.audit();

-- ───────────── RLS ─────────────
alter table public.branches    enable row level security;
alter table public.profiles    enable row level security;
alter table public.audit_log   enable row level security;
alter table public.menu_items  enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;

-- Quyền bảng (tối thiểu) — RLS chỉ là lớp thứ hai, GRANT là lớp thứ nhất
revoke all on all tables in schema public from anon, authenticated;
grant select on public.branches, public.menu_items, public.orders, public.order_items, public.profiles to authenticated;
grant select on public.audit_log to authenticated;
grant insert on public.orders, public.order_items to authenticated;
grant insert, update, delete on public.menu_items to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;  -- đổi role/branch/is_active chỉ qua API (service_role) + audit

create policy branches_read on public.branches for select to authenticated
  using (id = (select app.user_branch()) or (select app.user_role()) = 'admin');

create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid())
         or (select app.user_role()) = 'admin'
         or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch())));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy audit_read on public.audit_log for select to authenticated
  using ((select app.user_role()) = 'admin');

create policy menu_read on public.menu_items for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');
create policy menu_write on public.menu_items for all to authenticated
  using ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'))
  with check ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'));

create policy orders_read on public.orders for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');
create policy orders_insert on public.orders for insert to authenticated
  with check (branch_id = (select app.user_branch()) and created_by = (select auth.uid()) and status = 'open');
-- Không có policy UPDATE/DELETE cho orders: đổi trạng thái CHỈ qua public.advance_order()

create policy order_items_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin')));
create policy order_items_insert on public.order_items for insert to authenticated
  with check (exists (select 1 from public.orders o where o.id = order_id
                      and o.branch_id = (select app.user_branch()) and o.status = 'open'));

-- Realtime (chỉ chạy được trên Supabase có publication)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
