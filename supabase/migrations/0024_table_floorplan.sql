-- 0024_table_floorplan.sql
-- Additive migration for:
-- (1) Floor zones (floor_zones), Cafe tables (cafe_tables), and decorative elements (floor_decor_items)
-- (2) Safe backfill: migrates hardcoded "Bàn 1"-"Bàn 8" per branch into default zone "Tầng 1" and links existing orders via orders.table_id
-- (3) Strict RLS (all roles read own branch; only admin/manager write), audit triggers, and guards preventing delete/archive of tables with unpaid orders
-- (4) Atomic RPCs: bulk_create_cafe_tables, save_floorplan_layout, and updated submit_order with table_id & lock enforcement
-- Preserves 5-table supabase_realtime publication and integer VND pricing.

-- ───────────── 1. Enums ─────────────
do $$
begin
  if not exists (select 1 from pg_type where typname = 'table_shape' and typnamespace = 'public'::regnamespace) then
    create type public.table_shape as enum ('square', 'rectangle', 'round', 'oval', 'bar', 'sofa');
  end if;
  if not exists (select 1 from pg_type where typname = 'floor_decor_kind' and typnamespace = 'public'::regnamespace) then
    create type public.floor_decor_kind as enum ('wall', 'door', 'counter', 'plant', 'window', 'pillar');
  end if;
end $$;

-- ───────────── 2. floor_zones (Khu vực / Tầng) ─────────────
create table if not exists public.floor_zones (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  name text not null check (length(btrim(name)) between 1 and 80),
  sort_order int not null default 0 check (sort_order >= 0),
  canvas_width int not null default 1200 check (canvas_width between 400 and 4000),
  canvas_height int not null default 800 check (canvas_height between 300 and 3000),
  grid_size int not null default 20 check (grid_size between 10 and 100),
  is_active boolean not null default true,
  archived_at timestamptz,
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists floor_zones_branch_name_active_uq
  on public.floor_zones (branch_id, lower(btrim(name)))
  where archived_at is null;

create index if not exists floor_zones_branch_sort_idx
  on public.floor_zones (branch_id, sort_order, name)
  where archived_at is null;

create trigger floor_zones_set_updated_at
  before update on public.floor_zones
  for each row execute function app.set_updated_at();

create trigger audit_floor_zones
  after insert or update or delete on public.floor_zones
  for each row execute function app.audit();

-- ───────────── 3. cafe_tables (Bàn) ─────────────
create table if not exists public.cafe_tables (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  zone_id uuid not null references public.floor_zones(id),
  name text not null check (length(btrim(name)) between 1 and 60),
  seats int not null default 4 check (seats between 1 and 50),
  shape public.table_shape not null default 'square',
  width int not null default 100 check (width between 40 and 600),
  height int not null default 90 check (height between 40 and 600),
  pos_x int not null default 40 check (pos_x between 0 and 4000),
  pos_y int not null default 40 check (pos_y between 0 and 3000),
  rotation int not null default 0 check (rotation between -360 and 360),
  color text check (color is null or length(btrim(color)) <= 32),
  badge_label text check (badge_label is null or length(btrim(badge_label)) <= 32),
  is_locked boolean not null default false,
  sort_order int not null default 0 check (sort_order >= 0),
  archived_at timestamptz,
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists cafe_tables_branch_name_active_uq
  on public.cafe_tables (branch_id, lower(btrim(name)))
  where archived_at is null;

create index if not exists cafe_tables_branch_zone_sort_idx
  on public.cafe_tables (branch_id, zone_id, sort_order, name)
  where archived_at is null;

create index if not exists cafe_tables_branch_active_idx
  on public.cafe_tables (branch_id, archived_at, is_locked);

create trigger cafe_tables_set_updated_at
  before update on public.cafe_tables
  for each row execute function app.set_updated_at();

create trigger audit_cafe_tables
  after insert or update or delete on public.cafe_tables
  for each row execute function app.audit();

-- ───────────── 4. floor_decor_items (Phần tử trang trí) ─────────────
create table if not exists public.floor_decor_items (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  zone_id uuid not null references public.floor_zones(id),
  kind public.floor_decor_kind not null default 'wall',
  label text check (label is null or length(btrim(label)) <= 60),
  pos_x int not null default 0 check (pos_x between 0 and 4000),
  pos_y int not null default 0 check (pos_y between 0 and 3000),
  width int not null default 120 check (width between 10 and 2000),
  height int not null default 20 check (height between 10 and 2000),
  rotation int not null default 0 check (rotation between -360 and 360),
  color text check (color is null or length(btrim(color)) <= 32),
  sort_order int not null default 0 check (sort_order >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists floor_decor_branch_zone_idx
  on public.floor_decor_items (branch_id, zone_id, sort_order)
  where archived_at is null;

create trigger floor_decor_set_updated_at
  before update on public.floor_decor_items
  for each row execute function app.set_updated_at();

create trigger audit_floor_decor_items
  after insert or update or delete on public.floor_decor_items
  for each row execute function app.audit();

-- ───────────── 5. Link orders.table_id ─────────────
alter table public.orders
  add column if not exists table_id uuid references public.cafe_tables(id) on delete set null;

create index if not exists orders_branch_table_open_idx
  on public.orders (branch_id, table_id, status)
  where table_id is not null and status in ('open', 'sent', 'preparing', 'ready', 'served');

-- ───────────── 6. Integrity & Guard Triggers ─────────────
create or replace function app.validate_floor_zone_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.floor_zones z
     where z.id = new.zone_id
       and z.branch_id = new.branch_id
       and z.archived_at is null
  ) then
    raise exception 'ZONE_BRANCH_MISMATCH: zone does not belong to branch or is archived';
  end if;
  return new;
end $$;

create trigger cafe_tables_validate_zone
  before insert or update of zone_id, branch_id on public.cafe_tables
  for each row execute function app.validate_floor_zone_branch();

create trigger floor_decor_validate_zone
  before insert or update of zone_id, branch_id on public.floor_decor_items
  for each row execute function app.validate_floor_zone_branch();

create or replace function app.guard_cafe_table_delete_or_archive() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_has_open boolean;
begin
  if tg_op = 'DELETE' then
    select exists (
      select 1 from public.orders o
       where o.branch_id = old.branch_id
         and o.status in ('open', 'sent', 'preparing', 'ready', 'served')
         and (
           o.table_id = old.id
           or lower(btrim(coalesce(o.table_label, ''))) = lower(btrim(old.name))
         )
    ) into v_has_open;

    if v_has_open then
      raise exception 'TABLE_HAS_OPEN_ORDERS: Không thể xóa bàn đang có đơn chưa thanh toán';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.archived_at is null and new.archived_at is not null then
    select exists (
      select 1 from public.orders o
       where o.branch_id = old.branch_id
         and o.status in ('open', 'sent', 'preparing', 'ready', 'served')
         and (
           o.table_id = old.id
           or lower(btrim(coalesce(o.table_label, ''))) = lower(btrim(old.name))
         )
    ) into v_has_open;

    if v_has_open then
      raise exception 'TABLE_HAS_OPEN_ORDERS: Không thể lưu trữ bàn đang có đơn chưa thanh toán';
    end if;
  end if;

  return new;
end $$;

create trigger cafe_tables_guard_delete_archive
  before delete or update of archived_at on public.cafe_tables
  for each row execute function app.guard_cafe_table_delete_or_archive();

create or replace function app.guard_floor_zone_delete_or_archive() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_has_open boolean;
begin
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.archived_at is null and new.archived_at is not null) then
    select exists (
      select 1
        from public.cafe_tables t
        join public.orders o
          on o.branch_id = t.branch_id
         and o.status in ('open', 'sent', 'preparing', 'ready', 'served')
         and (
           o.table_id = t.id
           or lower(btrim(coalesce(o.table_label, ''))) = lower(btrim(t.name))
         )
       where t.zone_id = old.id
         and t.archived_at is null
    ) into v_has_open;

    if v_has_open then
      raise exception 'ZONE_HAS_OPEN_ORDERS: Không thể xóa hoặc lưu trữ khu vực có bàn đang phục vụ';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;

create trigger floor_zones_guard_delete_archive
  before delete or update of archived_at on public.floor_zones
  for each row execute function app.guard_floor_zone_delete_or_archive();

-- Sync orders.table_id <-> orders.table_label and block assigning locked tables on open orders
create or replace function app.sync_order_table_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_tbl public.cafe_tables;
  v_label text;
begin
  -- Only enforce when table_id or table_label is explicitly set on insert or changed on update
  if tg_op = 'UPDATE'
     and new.table_id is not distinct from old.table_id
     and new.table_label is not distinct from old.table_label then
    return new;
  end if;

  if new.table_id is not null then
    select * into v_tbl
      from public.cafe_tables t
     where t.id = new.table_id
       and t.branch_id = new.branch_id
       and t.archived_at is null;

    if not found then
      raise exception 'TABLE_NOT_FOUND: Bàn không tồn tại hoặc đã lưu trữ';
    end if;

    if v_tbl.is_locked and new.status in ('open', 'sent', 'preparing', 'ready', 'served') then
      raise exception 'TABLE_LOCKED: Bàn đang tạm khóa';
    end if;

    new.table_label := v_tbl.name;
    return new;
  end if;

  v_label := btrim(coalesce(new.table_label, ''));
  if v_label = '' or lower(v_label) = 'mang đi' then
    new.table_id := null;
    return new;
  end if;

  select * into v_tbl
    from public.cafe_tables t
   where t.branch_id = new.branch_id
     and t.archived_at is null
     and lower(btrim(t.name)) = lower(v_label)
   limit 1;

  if found then
    if v_tbl.is_locked and new.status in ('open', 'sent', 'preparing', 'ready', 'served') then
      raise exception 'TABLE_LOCKED: Bàn đang tạm khóa';
    end if;
    new.table_id := v_tbl.id;
    new.table_label := v_tbl.name;
  end if;

  return new;
end $$;

create trigger orders_sync_table_link
  before insert or update of table_id, table_label on public.orders
  for each row execute function app.sync_order_table_link();

-- ───────────── 7. RLS & Grants ─────────────
alter table public.floor_zones enable row level security;
alter table public.cafe_tables enable row level security;
alter table public.floor_decor_items enable row level security;

revoke all on public.floor_zones from public, anon;
revoke all on public.cafe_tables from public, anon;
revoke all on public.floor_decor_items from public, anon;

grant select, insert, update, delete on public.floor_zones to authenticated;
grant select, insert, update, delete on public.cafe_tables to authenticated;
grant select, insert, update, delete on public.floor_decor_items to authenticated;

create policy floor_zones_read on public.floor_zones
  for select to authenticated
  using (
    (select app.user_role()) = 'admin'
    or branch_id = (select app.user_branch())
  );

create policy floor_zones_write on public.floor_zones
  for all to authenticated
  using (
    (select app.is_manager_up())
    and (
      (select app.user_role()) = 'admin'
      or branch_id = (select app.user_branch())
    )
  )
  with check (
    (select app.is_manager_up())
    and (
      (select app.user_role()) = 'admin'
      or branch_id = (select app.user_branch())
    )
  );

create policy cafe_tables_read on public.cafe_tables
  for select to authenticated
  using (
    (select app.user_role()) = 'admin'
    or branch_id = (select app.user_branch())
  );

create policy cafe_tables_write on public.cafe_tables
  for all to authenticated
  using (
    (select app.is_manager_up())
    and (
      (select app.user_role()) = 'admin'
      or branch_id = (select app.user_branch())
    )
  )
  with check (
    (select app.is_manager_up())
    and (
      (select app.user_role()) = 'admin'
      or branch_id = (select app.user_branch())
    )
  );

create policy floor_decor_read on public.floor_decor_items
  for select to authenticated
  using (
    (select app.user_role()) = 'admin'
    or branch_id = (select app.user_branch())
  );

create policy floor_decor_write on public.floor_decor_items
  for all to authenticated
  using (
    (select app.is_manager_up())
    and (
      (select app.user_role()) = 'admin'
      or branch_id = (select app.user_branch())
    )
  )
  with check (
    (select app.is_manager_up())
    and (
      (select app.user_role()) = 'admin'
      or branch_id = (select app.user_branch())
    )
  );

-- ───────────── 8. Safe Migration Backfill (Bàn 1–8 + link existing orders) ─────────────
do $$
declare
  v_branch record;
  v_zone_id uuid;
  v_i int;
  v_ord_label record;
  v_extra_idx int;
begin
  for v_branch in select id from public.branches loop
    select id into v_zone_id
      from public.floor_zones
     where branch_id = v_branch.id
       and archived_at is null
     order by sort_order asc, created_at asc
     limit 1;

    if v_zone_id is null then
      insert into public.floor_zones (branch_id, name, sort_order, canvas_width, canvas_height, grid_size)
      values (v_branch.id, 'Tầng 1', 0, 1200, 800, 20)
      returning id into v_zone_id;
    end if;

    -- Seed Bàn 1..8 in a clean 4x2 grid if missing
    for v_i in 1..8 loop
      if not exists (
        select 1 from public.cafe_tables
         where branch_id = v_branch.id
           and archived_at is null
           and lower(btrim(name)) = lower('Bàn ' || v_i)
      ) then
        insert into public.cafe_tables (
          branch_id, zone_id, name, seats, shape, width, height, pos_x, pos_y, rotation, sort_order
        )
        values (
          v_branch.id,
          v_zone_id,
          'Bàn ' || v_i,
          4,
          'square',
          110,
          90,
          60 + ((v_i - 1) % 4) * 180,
          60 + ((v_i - 1) / 4) * 160,
          0,
          v_i
        );
      end if;
    end loop;

    -- Preserve any other existing order table_label (excluding 'Mang đi') as table records
    v_extra_idx := 9;
    for v_ord_label in
      select distinct btrim(table_label) as lbl
        from public.orders
       where branch_id = v_branch.id
         and table_label is not null
         and length(btrim(table_label)) > 0
         and lower(btrim(table_label)) <> 'mang đi'
    loop
      if not exists (
        select 1 from public.cafe_tables
         where branch_id = v_branch.id
           and archived_at is null
           and lower(btrim(name)) = lower(v_ord_label.lbl)
      ) then
        insert into public.cafe_tables (
          branch_id, zone_id, name, seats, shape, width, height, pos_x, pos_y, rotation, sort_order
        )
        values (
          v_branch.id,
          v_zone_id,
          left(v_ord_label.lbl, 60),
          4,
          'square',
          110,
          90,
          60 + ((v_extra_idx - 1) % 4) * 180,
          60 + ((v_extra_idx - 1) / 4) * 160,
          0,
          v_extra_idx
        );
        v_extra_idx := v_extra_idx + 1;
      end if;
    end loop;

    -- Backfill orders.table_id without breaking historical orders
    update public.orders o
       set table_id = t.id
      from public.cafe_tables t
     where o.branch_id = v_branch.id
       and o.table_id is null
       and t.branch_id = v_branch.id
       and t.archived_at is null
       and lower(btrim(coalesce(o.table_label, ''))) = lower(btrim(t.name));
  end loop;
end $$;

-- ───────────── 9. Update submit_order (backward compatible + optional p_table_id) ─────────────
-- 4-arg overload (no default to avoid ambiguity with the legacy 3-arg signature kept below)
create or replace function public.submit_order(
  p_client_key uuid,
  p_table_label text,
  p_items jsonb,
  p_table_id uuid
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
  v_resolved_label text;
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
  v_resolved_label := left(btrim(coalesce(p_table_label, 'Mang đi')), 60);

  begin
    insert into public.orders (client_key, branch_id, table_id, table_label, status, created_by, version)
    values (p_client_key, v_branch, p_table_id, v_resolved_label, 'open', v_actor, 1)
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

revoke all on function public.submit_order(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.submit_order(uuid, text, jsonb, uuid) to authenticated;

-- Legacy 3-arg signature (offline queue / old clients) delegates to the 4-arg version
create or replace function public.submit_order(
  p_client_key uuid,
  p_table_label text,
  p_items jsonb
)
returns public.orders
language sql security definer set search_path = '' as $$
  select * from public.submit_order(p_client_key, p_table_label, p_items, null::uuid);
$$;

revoke all on function public.submit_order(uuid, text, jsonb) from public, anon;
grant execute on function public.submit_order(uuid, text, jsonb) to authenticated;

-- ───────────── 10. Bulk Create Tables RPC ─────────────
create or replace function public.bulk_create_cafe_tables(
  p_branch_id uuid,
  p_zone_id uuid,
  p_prefix text default 'Bàn ',
  p_start_num int default 1,
  p_count int default 10,
  p_seats int default 4,
  p_shape public.table_shape default 'square'
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_actor uuid := (select auth.uid());
  v_zone public.floor_zones;
  v_prefix text;
  v_i int;
  v_name text;
  v_created jsonb := '[]'::jsonb;
  v_skipped text[] := array[]::text[];
  v_existing_count int;
  v_row public.cafe_tables;
  v_w int;
  v_h int;
  v_col int;
  v_r int;
begin
  if not (select app.is_manager_up()) or v_actor is null then
    raise exception 'manager required';
  end if;

  if v_role <> 'admin' and p_branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  if p_count is null or p_count < 1 or p_count > 50 then
    raise exception 'invalid count (1..50)';
  end if;
  if p_start_num is null or p_start_num < 1 or p_start_num > 999 then
    raise exception 'invalid start_num (1..999)';
  end if;
  if p_seats is null or p_seats < 1 or p_seats > 50 then
    raise exception 'invalid seats (1..50)';
  end if;

  select * into v_zone
    from public.floor_zones
   where id = p_zone_id
     and branch_id = p_branch_id
     and archived_at is null
   for update;

  if not found then
    raise exception 'ZONE_NOT_FOUND';
  end if;

  v_prefix := left(coalesce(p_prefix, 'Bàn '), 40);
  if length(btrim(v_prefix)) = 0 then
    v_prefix := 'Bàn ';
  end if;

  v_w := case p_shape
    when 'rectangle' then 140
    when 'oval' then 140
    when 'bar' then 180
    when 'sofa' then 150
    else 100
  end;
  v_h := case p_shape
    when 'bar' then 60
    else 90
  end;

  select count(*)::int into v_existing_count
    from public.cafe_tables
   where zone_id = p_zone_id and archived_at is null;

  for v_i in 0..(p_count - 1) loop
    v_name := left(btrim(v_prefix || (p_start_num + v_i)::text), 60);

    if exists (
      select 1 from public.cafe_tables
       where branch_id = p_branch_id
         and archived_at is null
         and lower(btrim(name)) = lower(v_name)
    ) then
      v_skipped := array_append(v_skipped, v_name);
      continue;
    end if;

    v_col := (v_existing_count + jsonb_array_length(v_created)) % 5;
    v_r := (v_existing_count + jsonb_array_length(v_created)) / 5;

    insert into public.cafe_tables (
      branch_id, zone_id, name, seats, shape, width, height,
      pos_x, pos_y, rotation, sort_order
    )
    values (
      p_branch_id,
      p_zone_id,
      v_name,
      p_seats,
      p_shape,
      v_w,
      v_h,
      least(v_zone.canvas_width - v_w, 40 + v_col * (v_w + 50)),
      least(v_zone.canvas_height - v_h, 40 + v_r * (v_h + 50)),
      0,
      v_existing_count + jsonb_array_length(v_created) + 1
    )
    returning * into v_row;

    v_created := v_created || to_jsonb(v_row);
  end loop;

  update public.floor_zones
     set version = version + 1,
         updated_at = now()
   where id = p_zone_id;

  insert into public.audit_log (actor, actor_role, action, entity, entity_id, new_data)
  values (
    v_actor,
    v_role,
    'BULK_CREATE_TABLES',
    'floor_zones',
    p_zone_id::text,
    jsonb_build_object(
      'branch_id', p_branch_id,
      'created_count', jsonb_array_length(v_created),
      'skipped_names', to_jsonb(v_skipped)
    )
  );

  return jsonb_build_object(
    'created', v_created,
    'skipped', to_jsonb(v_skipped)
  );
end $$;

revoke all on function public.bulk_create_cafe_tables(uuid, uuid, text, int, int, int, public.table_shape) from public, anon;
grant execute on function public.bulk_create_cafe_tables(uuid, uuid, text, int, int, int, public.table_shape) to authenticated;

-- ───────────── 11. Atomic Save Floorplan Layout RPC ─────────────
create or replace function public.save_floorplan_layout(
  p_branch_id uuid,
  p_zone_id uuid,
  p_expected_zone_version int default null,
  p_tables jsonb default '[]'::jsonb,
  p_decor jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_actor uuid := (select auth.uid());
  v_zone public.floor_zones;
  v_item jsonb;
  v_id uuid;
  v_keep_table_ids uuid[] := array[]::uuid[];
  v_keep_decor_ids uuid[] := array[]::uuid[];
  v_saved_tables jsonb;
  v_saved_decor jsonb;
  v_archive_row record;
begin
  if not (select app.is_manager_up()) or v_actor is null then
    raise exception 'manager required';
  end if;

  if v_role <> 'admin' and p_branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  if p_tables is null or jsonb_typeof(p_tables) <> 'array' or jsonb_array_length(p_tables) > 300 then
    raise exception 'invalid tables payload';
  end if;
  if p_decor is null or jsonb_typeof(p_decor) <> 'array' or jsonb_array_length(p_decor) > 300 then
    raise exception 'invalid decor payload';
  end if;

  select * into v_zone
    from public.floor_zones
   where id = p_zone_id
     and branch_id = p_branch_id
     and archived_at is null
   for update;

  if not found then
    raise exception 'ZONE_NOT_FOUND';
  end if;

  if p_expected_zone_version is not null and v_zone.version <> p_expected_zone_version then
    raise exception 'VERSION_CONFLICT: Sơ đồ đã được cập nhật từ thiết bị khác (v%)', v_zone.version;
  end if;

  -- Collect IDs that remain in this zone
  for v_item in select * from jsonb_array_elements(p_tables) loop
    if nullif(v_item->>'id', '') is not null then
      v_keep_table_ids := array_append(v_keep_table_ids, (v_item->>'id')::uuid);
    end if;
  end loop;

  -- Archive tables removed from this zone (trigger guards against open orders!)
  for v_archive_row in
    select id from public.cafe_tables
     where zone_id = p_zone_id
       and branch_id = p_branch_id
       and archived_at is null
       and not (id = any(v_keep_table_ids))
  loop
    update public.cafe_tables
       set archived_at = now(),
           version = version + 1,
           updated_at = now()
     where id = v_archive_row.id;
  end loop;

  -- Upsert tables
  for v_item in select * from jsonb_array_elements(p_tables) loop
    v_id := nullif(v_item->>'id', '')::uuid;

    if v_id is not null and exists (
      select 1 from public.cafe_tables
       where id = v_id and branch_id = p_branch_id and archived_at is null
    ) then
      update public.cafe_tables
         set zone_id = p_zone_id,
             name = left(btrim(v_item->>'name'), 60),
             seats = coalesce((v_item->>'seats')::int, 4),
             shape = coalesce((v_item->>'shape')::public.table_shape, 'square'),
             width = coalesce((v_item->>'width')::int, 100),
             height = coalesce((v_item->>'height')::int, 90),
             pos_x = coalesce((v_item->>'pos_x')::int, 40),
             pos_y = coalesce((v_item->>'pos_y')::int, 40),
             rotation = coalesce((v_item->>'rotation')::int, 0),
             color = nullif(btrim(coalesce(v_item->>'color', '')), ''),
             badge_label = nullif(btrim(coalesce(v_item->>'badge_label', '')), ''),
             is_locked = coalesce((v_item->>'is_locked')::boolean, false),
             sort_order = coalesce((v_item->>'sort_order')::int, 0),
             version = version + 1,
             updated_at = now()
       where id = v_id;
    else
      insert into public.cafe_tables (
        branch_id, zone_id, name, seats, shape, width, height,
        pos_x, pos_y, rotation, color, badge_label, is_locked, sort_order
      )
      values (
        p_branch_id,
        p_zone_id,
        left(btrim(v_item->>'name'), 60),
        coalesce((v_item->>'seats')::int, 4),
        coalesce((v_item->>'shape')::public.table_shape, 'square'),
        coalesce((v_item->>'width')::int, 100),
        coalesce((v_item->>'height')::int, 90),
        coalesce((v_item->>'pos_x')::int, 40),
        coalesce((v_item->>'pos_y')::int, 40),
        coalesce((v_item->>'rotation')::int, 0),
        nullif(btrim(coalesce(v_item->>'color', '')), ''),
        nullif(btrim(coalesce(v_item->>'badge_label', '')), ''),
        coalesce((v_item->>'is_locked')::boolean, false),
        coalesce((v_item->>'sort_order')::int, 0)
      );
    end if;
  end loop;

  -- Upsert & archive decor items
  for v_item in select * from jsonb_array_elements(p_decor) loop
    if nullif(v_item->>'id', '') is not null then
      v_keep_decor_ids := array_append(v_keep_decor_ids, (v_item->>'id')::uuid);
    end if;
  end loop;

  update public.floor_decor_items
     set archived_at = now(),
         updated_at = now()
   where zone_id = p_zone_id
     and branch_id = p_branch_id
     and archived_at is null
     and not (id = any(v_keep_decor_ids));

  for v_item in select * from jsonb_array_elements(p_decor) loop
    v_id := nullif(v_item->>'id', '')::uuid;

    if v_id is not null and exists (
      select 1 from public.floor_decor_items
       where id = v_id and branch_id = p_branch_id and archived_at is null
    ) then
      update public.floor_decor_items
         set zone_id = p_zone_id,
             kind = coalesce((v_item->>'kind')::public.floor_decor_kind, 'wall'),
             label = nullif(btrim(coalesce(v_item->>'label', '')), ''),
             pos_x = coalesce((v_item->>'pos_x')::int, 0),
             pos_y = coalesce((v_item->>'pos_y')::int, 0),
             width = coalesce((v_item->>'width')::int, 120),
             height = coalesce((v_item->>'height')::int, 20),
             rotation = coalesce((v_item->>'rotation')::int, 0),
             color = nullif(btrim(coalesce(v_item->>'color', '')), ''),
             sort_order = coalesce((v_item->>'sort_order')::int, 0),
             updated_at = now()
       where id = v_id;
    else
      insert into public.floor_decor_items (
        branch_id, zone_id, kind, label, pos_x, pos_y, width, height, rotation, color, sort_order
      )
      values (
        p_branch_id,
        p_zone_id,
        coalesce((v_item->>'kind')::public.floor_decor_kind, 'wall'),
        nullif(btrim(coalesce(v_item->>'label', '')), ''),
        coalesce((v_item->>'pos_x')::int, 0),
        coalesce((v_item->>'pos_y')::int, 0),
        coalesce((v_item->>'width')::int, 120),
        coalesce((v_item->>'height')::int, 20),
        coalesce((v_item->>'rotation')::int, 0),
        nullif(btrim(coalesce(v_item->>'color', '')), ''),
        coalesce((v_item->>'sort_order')::int, 0)
      );
    end if;
  end loop;

  update public.floor_zones
     set version = version + 1,
         updated_at = now()
   where id = p_zone_id
   returning * into v_zone;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order asc, t.name asc), '[]'::jsonb)
    into v_saved_tables
    from public.cafe_tables t
   where t.zone_id = p_zone_id and t.archived_at is null;

  select coalesce(jsonb_agg(to_jsonb(d) order by d.sort_order asc, d.created_at asc), '[]'::jsonb)
    into v_saved_decor
    from public.floor_decor_items d
   where d.zone_id = p_zone_id and d.archived_at is null;

  insert into public.audit_log (actor, actor_role, action, entity, entity_id, new_data)
  values (
    v_actor,
    v_role,
    'SAVE_FLOORPLAN_LAYOUT',
    'floor_zones',
    p_zone_id::text,
    jsonb_build_object(
      'branch_id', p_branch_id,
      'zone_version', v_zone.version,
      'table_count', jsonb_array_length(v_saved_tables),
      'decor_count', jsonb_array_length(v_saved_decor)
    )
  );

  return jsonb_build_object(
    'zone', to_jsonb(v_zone),
    'tables', v_saved_tables,
    'decor', v_saved_decor
  );
end $$;

revoke all on function public.save_floorplan_layout(uuid, uuid, int, jsonb, jsonb) from public, anon;
grant execute on function public.save_floorplan_layout(uuid, uuid, int, jsonb, jsonb) to authenticated;

-- Fastify has already verified the bearer token and current profile before this
-- service-role-only bridge installs the verified actor for the existing atomic RPC.
create or replace function public.api_save_floorplan_layout(
  p_actor_id uuid,
  p_branch_id uuid,
  p_zone_id uuid,
  p_expected_zone_version int,
  p_tables jsonb,
  p_decor jsonb
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) <> 'service_role' then
    raise exception 'service role required';
  end if;
  if p_actor_id is null then
    raise exception 'verified actor required';
  end if;

  perform set_config('request.jwt.claim.sub', p_actor_id::text, true);
  return public.save_floorplan_layout(
    p_branch_id,
    p_zone_id,
    p_expected_zone_version,
    p_tables,
    p_decor
  );
end $$;

revoke all on function public.api_save_floorplan_layout(uuid, uuid, uuid, int, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.api_save_floorplan_layout(uuid, uuid, uuid, int, jsonb, jsonb) to service_role;
