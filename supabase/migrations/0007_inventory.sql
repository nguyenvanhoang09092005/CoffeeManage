-- 0007_inventory.sql — Phase P6: Kho nguyên liệu, đơn vị quy đổi, nhà cung cấp, công thức món,
-- sổ cái bất biến (stock_movements), tồn hiện tại (stock_levels >= 0), PO, lô HSD (batches / FEFO),
-- kiểm kê (stocktakes) với ngưỡng duyệt admin 500.000đ, và tự động trừ kho khi đơn paid / bút toán ngược khi void.
-- Quy ước: tiền là int VND; mọi bảng public bật RLS + GRANT tối thiểu + audit; mọi hàm security definer có search_path = ''.

-- ───────────── 1. Enum types ─────────────
create type public.stock_movement_type as enum (
  'in',
  'out_sale',
  'in_void',
  'waste',
  'transfer_out',
  'transfer_in',
  'adjust'
);

create type public.po_status as enum (
  'draft',
  'ordered',
  'partial',
  'received',
  'cancelled'
);

create type public.stocktake_status as enum (
  'draft',
  'pending_approval',
  'pending_admin',
  'approved',
  'rejected'
);

-- ───────────── 2. Danh mục kho: inventory_items, unit_conversions, suppliers ─────────────
create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  sku text check (sku is null or length(btrim(sku)) between 1 and 40),
  name text not null check (length(btrim(name)) between 1 and 120),
  base_unit text not null check (length(btrim(base_unit)) between 1 and 20),
  min_qty numeric(14,3) not null default 0 check (min_qty >= 0),
  expiry_warning_days int not null default 7 check (expiry_warning_days between 1 and 365),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, name)
);

create index inventory_items_branch_active_idx
  on public.inventory_items (branch_id, is_active, name);

create trigger inventory_items_set_updated_at
  before update on public.inventory_items
  for each row execute function app.set_updated_at();

create trigger audit_inventory_items
  after insert or update or delete on public.inventory_items
  for each row execute function app.audit();

create table public.unit_conversions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  unit_name text not null check (length(btrim(unit_name)) between 1 and 30),
  factor_to_base numeric(14,4) not null check (factor_to_base > 0),
  created_at timestamptz not null default now(),
  unique (item_id, unit_name)
);

create index unit_conversions_branch_item_idx
  on public.unit_conversions (branch_id, item_id);

create or replace function app.validate_unit_conversion_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.inventory_items i
     where i.id = new.item_id and i.branch_id = new.branch_id
  ) then
    raise exception 'unit_conversion item does not belong to branch';
  end if;
  return new;
end $$;

create trigger unit_conversions_validate_branch
  before insert or update of item_id, branch_id on public.unit_conversions
  for each row execute function app.validate_unit_conversion_branch();

create trigger audit_unit_conversions
  after insert or update or delete on public.unit_conversions
  for each row execute function app.audit();

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  name text not null check (length(btrim(name)) between 1 and 120),
  contact_name text check (contact_name is null or length(btrim(contact_name)) <= 100),
  phone text check (phone is null or length(btrim(phone)) <= 30),
  note text check (note is null or length(note) <= 300),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, name)
);

create index suppliers_branch_active_idx
  on public.suppliers (branch_id, is_active, name);

create trigger suppliers_set_updated_at
  before update on public.suppliers
  for each row execute function app.set_updated_at();

create trigger audit_suppliers
  after insert or update or delete on public.suppliers
  for each row execute function app.audit();

-- ───────────── 3. Công thức món: recipes + recipe_lines ─────────────
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  menu_item_id uuid not null unique references public.menu_items(id) on delete cascade,
  is_active boolean not null default true,
  note text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index recipes_branch_menu_idx
  on public.recipes (branch_id, menu_item_id);

create or replace function app.validate_recipe_menu_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.menu_items m
     where m.id = new.menu_item_id and m.branch_id = new.branch_id
  ) then
    raise exception 'recipe menu_item does not belong to branch';
  end if;
  return new;
end $$;

create trigger recipes_validate_branch
  before insert or update of menu_item_id, branch_id on public.recipes
  for each row execute function app.validate_recipe_menu_branch();

create trigger recipes_set_updated_at
  before update on public.recipes
  for each row execute function app.set_updated_at();

create trigger audit_recipes
  after insert or update or delete on public.recipes
  for each row execute function app.audit();

create table public.recipe_lines (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id),
  qty_base numeric(14,3) not null check (qty_base > 0),
  created_at timestamptz not null default now(),
  unique (recipe_id, item_id)
);

create index recipe_lines_recipe_idx on public.recipe_lines (recipe_id);
create index recipe_lines_item_idx on public.recipe_lines (item_id);

create or replace function app.validate_recipe_line_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1
      from public.recipes r
      join public.inventory_items i on i.id = new.item_id
     where r.id = new.recipe_id
       and i.branch_id = r.branch_id
  ) then
    raise exception 'recipe_line item does not belong to recipe branch';
  end if;
  return new;
end $$;

create trigger recipe_lines_validate_branch
  before insert or update of recipe_id, item_id on public.recipe_lines
  for each row execute function app.validate_recipe_line_branch();

create trigger audit_recipe_lines
  after insert or update or delete on public.recipe_lines
  for each row execute function app.audit();

-- ───────────── 4. Đặt hàng & nhập hàng: purchase_orders + po_lines ─────────────
create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  supplier_id uuid not null references public.suppliers(id),
  po_number text check (po_number is null or length(btrim(po_number)) <= 40),
  status public.po_status not null default 'ordered',
  expected_at date,
  note text check (note is null or length(note) <= 300),
  created_by uuid not null default auth.uid() references public.profiles(id),
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index purchase_orders_branch_status_idx
  on public.purchase_orders (branch_id, status, created_at desc);

create trigger purchase_orders_set_updated_at
  before update on public.purchase_orders
  for each row execute function app.set_updated_at();

create trigger audit_purchase_orders
  after insert or update or delete on public.purchase_orders
  for each row execute function app.audit();

create table public.po_lines (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id),
  unit_name text not null check (length(btrim(unit_name)) between 1 and 30),
  factor_to_base numeric(14,4) not null default 1 check (factor_to_base > 0),
  qty_ordered numeric(14,3) not null check (qty_ordered > 0),
  qty_received numeric(14,3) not null default 0 check (qty_received >= 0),
  unit_cost_vnd int not null check (unit_cost_vnd >= 0),
  created_at timestamptz not null default now()
);

create index po_lines_po_idx on public.po_lines (po_id);
create index po_lines_item_idx on public.po_lines (item_id);

create trigger audit_po_lines
  after insert or update or delete on public.po_lines
  for each row execute function app.audit();

-- ───────────── 5. Lô hàng HSD (FEFO), tồn hiện tại & sổ cái bất biến ─────────────
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  item_id uuid not null references public.inventory_items(id),
  po_id uuid references public.purchase_orders(id),
  lot_code text check (lot_code is null or length(btrim(lot_code)) <= 60),
  expiry_date date,
  qty_initial numeric(14,3) not null check (qty_initial > 0),
  qty_remaining numeric(14,3) not null check (qty_remaining >= 0),
  unit_cost_vnd int not null default 0 check (unit_cost_vnd >= 0),
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index batches_fefo_idx
  on public.batches (branch_id, item_id, expiry_date asc nulls last, received_at asc, id asc)
  where qty_remaining > 0;

create index batches_branch_expiry_idx
  on public.batches (branch_id, expiry_date asc)
  where qty_remaining > 0 and expiry_date is not null;

create trigger audit_batches
  after insert or update or delete on public.batches
  for each row execute function app.audit();

create table public.stock_levels (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  item_id uuid not null references public.inventory_items(id),
  qty_base numeric(14,3) not null default 0 check (qty_base >= 0),
  avg_cost_vnd int not null default 0 check (avg_cost_vnd >= 0),
  updated_at timestamptz not null default now(),
  unique (branch_id, item_id)
);

create index stock_levels_branch_item_idx
  on public.stock_levels (branch_id, item_id);

create trigger audit_stock_levels
  after insert or update or delete on public.stock_levels
  for each row execute function app.audit();

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  item_id uuid not null references public.inventory_items(id),
  batch_id uuid references public.batches(id),
  movement_type public.stock_movement_type not null,
  qty_delta numeric(14,3) not null check (qty_delta <> 0),
  unit_cost_vnd int not null default 0 check (unit_cost_vnd >= 0),
  total_cost_vnd int not null default 0 check (total_cost_vnd >= 0),
  ref_type text check (ref_type is null or length(ref_type) <= 40),
  ref_id uuid,
  reason text check (reason is null or length(reason) <= 300),
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create index stock_movements_branch_item_created_idx
  on public.stock_movements (branch_id, item_id, created_at desc);

create index stock_movements_ref_idx
  on public.stock_movements (ref_type, ref_id)
  where ref_id is not null;

-- Sổ cái kho bất biến tuyệt đối (append-only)
create trigger stock_movements_immutable
  before update or delete on public.stock_movements
  for each row execute function app.deny_mutation();

create trigger audit_stock_movements
  after insert on public.stock_movements
  for each row execute function app.audit();

-- ───────────── 6. Kiểm kê: stocktakes + stocktake_lines ─────────────
create table public.stocktakes (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  status public.stocktake_status not null default 'pending_approval',
  note text check (note is null or length(note) <= 300),
  variance_value_vnd bigint not null default 0 check (variance_value_vnd >= 0),
  admin_required boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles(id),
  submitted_at timestamptz default now(),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  approval_note text check (approval_note is null or length(approval_note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index stocktakes_branch_status_idx
  on public.stocktakes (branch_id, status, created_at desc);

create or replace function app.guard_stocktake_immutability() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'stocktakes cannot be deleted';
  end if;
  if old.status in ('approved', 'rejected') then
    raise exception 'finalized stocktake is immutable';
  end if;
  return new;
end $$;

create trigger stocktakes_immutable_final
  before update or delete on public.stocktakes
  for each row execute function app.guard_stocktake_immutability();

create trigger stocktakes_set_updated_at
  before update on public.stocktakes
  for each row execute function app.set_updated_at();

create trigger audit_stocktakes
  after insert or update or delete on public.stocktakes
  for each row execute function app.audit();

create table public.stocktake_lines (
  id uuid primary key default gen_random_uuid(),
  stocktake_id uuid not null references public.stocktakes(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id),
  expected_qty numeric(14,3) not null check (expected_qty >= 0),
  counted_qty numeric(14,3) not null check (counted_qty >= 0),
  variance_qty numeric(14,3) not null,
  unit_cost_vnd int not null default 0 check (unit_cost_vnd >= 0),
  variance_value_vnd bigint not null default 0,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (stocktake_id, item_id)
);

create index stocktake_lines_st_idx on public.stocktake_lines (stocktake_id);
create index stocktake_lines_item_idx on public.stocktake_lines (item_id);

create trigger audit_stocktake_lines
  after insert or update or delete on public.stocktake_lines
  for each row execute function app.audit();

-- ───────────── 7. Hàm nội bộ kho (khóa dòng FOR UPDATE, FEFO, giá vốn bình quân gia quyền) ─────────────
create or replace function app.ensure_and_lock_stock_level(
  p_branch uuid,
  p_item uuid
) returns public.stock_levels
language plpgsql security definer set search_path = '' as $$
declare
  v_level public.stock_levels;
begin
  insert into public.stock_levels (branch_id, item_id, qty_base, avg_cost_vnd)
  values (p_branch, p_item, 0, 0)
  on conflict (branch_id, item_id) do nothing;

  select * into v_level
    from public.stock_levels
   where branch_id = p_branch
     and item_id = p_item
   for update;

  return v_level;
end $$;

create or replace function app.add_stock_batch(
  p_branch uuid,
  p_item uuid,
  p_qty numeric,
  p_total_cost_vnd bigint,
  p_type public.stock_movement_type,
  p_po_id uuid,
  p_expiry_date date,
  p_lot_code text,
  p_ref_type text,
  p_ref_id uuid,
  p_reason text,
  p_actor uuid
) returns public.stock_levels
language plpgsql security definer set search_path = '' as $$
declare
  v_level public.stock_levels;
  v_batch public.batches;
  v_qty numeric(14,3) := round(p_qty, 3);
  v_total_cost bigint := greatest(0, coalesce(p_total_cost_vnd, 0));
  v_unit_cost_base int;
  v_new_qty numeric(14,3);
  v_new_avg int;
begin
  if v_qty <= 0 then
    raise exception 'invalid incoming quantity';
  end if;

  v_level := app.ensure_and_lock_stock_level(p_branch, p_item);
  v_unit_cost_base := round(v_total_cost::numeric / v_qty)::int;

  insert into public.batches (
    branch_id, item_id, po_id, lot_code, expiry_date,
    qty_initial, qty_remaining, unit_cost_vnd
  )
  values (
    p_branch, p_item, p_po_id, nullif(btrim(coalesce(p_lot_code, '')), ''), p_expiry_date,
    v_qty, v_qty, v_unit_cost_base
  )
  returning * into v_batch;

  insert into public.stock_movements (
    branch_id, item_id, batch_id, movement_type, qty_delta,
    unit_cost_vnd, total_cost_vnd, ref_type, ref_id, reason, created_by
  )
  values (
    p_branch, p_item, v_batch.id, p_type, v_qty,
    v_unit_cost_base, v_total_cost::int, p_ref_type, p_ref_id, p_reason, p_actor
  );

  v_new_qty := v_level.qty_base + v_qty;
  v_new_avg := case
    when v_new_qty > 0 then round((v_level.qty_base * v_level.avg_cost_vnd + v_total_cost) / v_new_qty)::int
    else 0
  end;

  update public.stock_levels
     set qty_base = v_new_qty,
         avg_cost_vnd = v_new_avg,
         updated_at = now()
   where id = v_level.id
   returning * into v_level;

  return v_level;
end $$;

create or replace function app.consume_stock_fefo(
  p_branch uuid,
  p_item uuid,
  p_qty numeric,
  p_type public.stock_movement_type,
  p_ref_type text,
  p_ref_id uuid,
  p_reason text,
  p_actor uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_level public.stock_levels;
  v_qty numeric(14,3) := round(p_qty, 3);
  v_remaining numeric(14,3);
  v_batch record;
  v_take numeric(14,3);
  v_line_cost int;
  v_slices jsonb := '[]'::jsonb;
begin
  if v_qty <= 0 then
    raise exception 'invalid outgoing quantity';
  end if;

  select * into v_level
    from public.stock_levels
   where branch_id = p_branch
     and item_id = p_item
   for update;

  if not found or v_level.qty_base < v_qty then
    raise exception 'insufficient stock for item %', p_item;
  end if;

  v_remaining := v_qty;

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
     set qty_base = qty_base - v_qty,
         updated_at = now()
   where id = v_level.id
   returning * into v_level;

  return jsonb_build_object(
    'new_qty_base', v_level.qty_base,
    'avg_cost_vnd', v_level.avg_cost_vnd,
    'slices', v_slices
  );
end $$;

revoke all on function app.ensure_and_lock_stock_level(uuid, uuid) from public, anon, authenticated;
revoke all on function app.add_stock_batch(uuid, uuid, numeric, bigint, public.stock_movement_type, uuid, date, text, text, uuid, text, uuid) from public, anon, authenticated;
revoke all on function app.consume_stock_fefo(uuid, uuid, numeric, public.stock_movement_type, text, uuid, text, uuid) from public, anon, authenticated;

-- ───────────── 8. RPC công khai: PO, receive_goods, record_waste, transfer, stocktake ─────────────
create or replace function public.create_purchase_order(
  p_branch_id uuid,
  p_supplier_id uuid,
  p_expected_at date default null,
  p_note text default null,
  p_lines jsonb default '[]'::jsonb
) returns public.purchase_orders
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_branch uuid := coalesce(p_branch_id, (select app.user_branch()));
  v_actor uuid := (select auth.uid());
  v_po public.purchase_orders;
  v_line jsonb;
  v_item public.inventory_items;
  v_unit_name text;
  v_factor numeric(14,4);
  v_qty numeric(14,3);
  v_cost int;
begin
  if v_role is null or not (select app.is_manager_up()) then
    raise exception 'manager required';
  end if;
  if v_branch is null or (v_role <> 'admin' and v_branch is distinct from (select app.user_branch())) then
    raise exception 'not allowed';
  end if;

  if not exists (
    select 1 from public.suppliers s
     where s.id = p_supplier_id and s.branch_id = v_branch and s.is_active
  ) then
    raise exception 'invalid supplier for branch';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 100 then
    raise exception 'invalid po lines payload';
  end if;

  insert into public.purchase_orders (
    branch_id, supplier_id, po_number, status, expected_at, note, created_by
  )
  values (
    v_branch,
    p_supplier_id,
    'PO-' || to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYYYMMDD-HH24MISS'),
    'ordered',
    p_expected_at,
    nullif(btrim(coalesce(p_note, '')), ''),
    v_actor
  )
  returning * into v_po;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    select * into v_item
      from public.inventory_items
     where id = (v_line->>'item_id')::uuid
       and branch_id = v_branch;

    if not found then
      raise exception 'inventory item does not belong to branch';
    end if;

    v_unit_name := btrim(coalesce(nullif(v_line->>'unit_name', ''), v_item.base_unit));
    v_qty := round((v_line->>'qty_ordered')::numeric, 3);
    v_cost := (v_line->>'unit_cost_vnd')::int;

    if v_qty is null or v_qty <= 0 or v_cost is null or v_cost < 0 then
      raise exception 'invalid po line qty or cost';
    end if;

    if lower(v_unit_name) = lower(v_item.base_unit) then
      v_factor := 1;
    else
      select uc.factor_to_base into v_factor
        from public.unit_conversions uc
       where uc.item_id = v_item.id
         and lower(uc.unit_name) = lower(v_unit_name);
      if v_factor is null then
        raise exception 'unknown unit conversion % for item %', v_unit_name, v_item.name;
      end if;
    end if;

    insert into public.po_lines (
      po_id, item_id, unit_name, factor_to_base, qty_ordered, unit_cost_vnd
    )
    values (
      v_po.id, v_item.id, v_unit_name, v_factor, v_qty, v_cost
    );
  end loop;

  return v_po;
end $$;

revoke all on function public.create_purchase_order(uuid, uuid, date, text, jsonb) from public, anon;
grant execute on function public.create_purchase_order(uuid, uuid, date, text, jsonb) to authenticated;

create or replace function public.receive_goods(
  p_po_id uuid,
  p_lines jsonb,
  p_note text default null
) returns public.purchase_orders
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_actor uuid := (select auth.uid());
  v_po public.purchase_orders;
  v_rec record;
  v_po_line public.po_lines;
  v_qty_unit numeric(14,3);
  v_qty_base numeric(14,3);
  v_unit_cost int;
  v_total_cost bigint;
  v_expiry date;
  v_lot text;
  v_all_received boolean;
begin
  if v_role is null or not (select app.is_manager_up()) then
    raise exception 'manager required';
  end if;

  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found or (v_role <> 'admin' and v_po.branch_id is distinct from (select app.user_branch())) then
    raise exception 'not allowed';
  end if;
  if v_po.status not in ('ordered', 'partial') then
    raise exception 'purchase order cannot receive goods in status %', v_po.status;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 1 then
    raise exception 'receive lines required';
  end if;

  -- Sắp xếp theo item_id ASC để khóa dòng stock_levels theo thứ tự cố định, tránh deadlock
  for v_rec in
    select
      (elem->>'po_line_id')::uuid as po_line_id,
      round((elem->>'qty_received')::numeric, 3) as qty_received,
      nullif(elem->>'unit_cost_vnd', '')::int as unit_cost_vnd,
      nullif(elem->>'expiry_date', '')::date as expiry_date,
      nullif(btrim(coalesce(elem->>'lot_code', '')), '') as lot_code,
      pl.item_id
    from jsonb_array_elements(p_lines) elem
    join public.po_lines pl on pl.id = (elem->>'po_line_id')::uuid and pl.po_id = v_po.id
    order by pl.item_id asc, pl.id asc
  loop
    select * into v_po_line from public.po_lines where id = v_rec.po_line_id for update;

    v_qty_unit := v_rec.qty_received;
    if v_qty_unit is null or v_qty_unit <= 0 then
      raise exception 'invalid qty_received';
    end if;

    v_unit_cost := coalesce(v_rec.unit_cost_vnd, v_po_line.unit_cost_vnd);
    if v_unit_cost < 0 then
      raise exception 'invalid unit_cost_vnd';
    end if;

    v_qty_base := round(v_qty_unit * v_po_line.factor_to_base, 3);
    v_total_cost := round(v_qty_unit * v_unit_cost)::bigint;
    v_expiry := v_rec.expiry_date;
    v_lot := coalesce(v_rec.lot_code, v_po.po_number);

    update public.po_lines
       set qty_received = qty_received + v_qty_unit
     where id = v_po_line.id;

    perform app.add_stock_batch(
      v_po.branch_id,
      v_po_line.item_id,
      v_qty_base,
      v_total_cost,
      'in',
      v_po.id,
      v_expiry,
      v_lot,
      'purchase_order',
      v_po.id,
      coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Nhập hàng theo PO'),
      v_actor
    );
  end loop;

  if not exists (
    select 1
      from jsonb_array_elements(p_lines) elem
      join public.po_lines pl on pl.id = (elem->>'po_line_id')::uuid and pl.po_id = v_po.id
  ) then
    raise exception 'no matching po_lines for purchase order';
  end if;

  select bool_and(qty_received >= qty_ordered) into v_all_received
    from public.po_lines
   where po_id = v_po.id;

  update public.purchase_orders
     set status = case when v_all_received then 'received'::public.po_status else 'partial'::public.po_status end,
         received_at = now(),
         updated_at = now()
   where id = v_po.id
   returning * into v_po;

  return v_po;
end $$;

revoke all on function public.receive_goods(uuid, jsonb, text) from public, anon;
grant execute on function public.receive_goods(uuid, jsonb, text) to authenticated;

create or replace function public.record_waste(
  p_item_id uuid,
  p_qty_base numeric,
  p_reason text,
  p_branch_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_actor uuid := (select auth.uid());
  v_branch uuid := coalesce(p_branch_id, (select app.user_branch()));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_res jsonb;
begin
  if v_role is null or v_actor is null then
    raise exception 'not allowed';
  end if;
  if v_branch is null or (v_role <> 'admin' and v_branch is distinct from (select app.user_branch())) then
    raise exception 'not allowed';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 300 then
    raise exception 'waste reason required (min 3 chars)';
  end if;
  if p_qty_base is null or p_qty_base <= 0 then
    raise exception 'invalid waste quantity';
  end if;

  if not exists (
    select 1 from public.inventory_items i
     where i.id = p_item_id and i.branch_id = v_branch
  ) then
    raise exception 'inventory item does not belong to branch';
  end if;

  v_res := app.consume_stock_fefo(
    v_branch,
    p_item_id,
    p_qty_base,
    'waste',
    'waste',
    null,
    v_reason,
    v_actor
  );

  return jsonb_build_object(
    'branch_id', v_branch,
    'item_id', p_item_id,
    'qty_deducted', round(p_qty_base, 3),
    'new_qty_base', (v_res->>'new_qty_base')::numeric,
    'avg_cost_vnd', (v_res->>'avg_cost_vnd')::int
  );
end $$;

revoke all on function public.record_waste(uuid, numeric, text, uuid) from public, anon;
grant execute on function public.record_waste(uuid, numeric, text, uuid) to authenticated;

create or replace function public.transfer(
  p_from_branch_id uuid,
  p_to_branch_id uuid,
  p_item_id uuid,
  p_qty_base numeric,
  p_reason text,
  p_to_item_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_actor uuid := (select auth.uid());
  v_reason text := btrim(coalesce(p_reason, ''));
  v_from_item public.inventory_items;
  v_to_item_id uuid;
  v_transfer_id uuid := gen_random_uuid();
  v_consume jsonb;
  v_slice jsonb;
  v_to_level public.stock_levels;
begin
  if v_role is null or not (select app.is_manager_up()) then
    raise exception 'manager required';
  end if;
  if p_from_branch_id is null or p_to_branch_id is null or p_from_branch_id = p_to_branch_id then
    raise exception 'invalid transfer branches';
  end if;
  if v_role <> 'admin' and p_from_branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;
  if not exists (select 1 from public.branches where id = p_to_branch_id) then
    raise exception 'destination branch not found';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 300 then
    raise exception 'transfer reason required';
  end if;
  if p_qty_base is null or p_qty_base <= 0 then
    raise exception 'invalid transfer quantity';
  end if;

  select * into v_from_item
    from public.inventory_items
   where id = p_item_id and branch_id = p_from_branch_id;

  if not found then
    raise exception 'source inventory item not found in branch';
  end if;

  if p_to_item_id is not null then
    select id into v_to_item_id
      from public.inventory_items
     where id = p_to_item_id and branch_id = p_to_branch_id;
    if v_to_item_id is null then
      raise exception 'destination inventory item not found in branch';
    end if;
  else
    select id into v_to_item_id
      from public.inventory_items
     where branch_id = p_to_branch_id
       and lower(name) = lower(v_from_item.name)
     limit 1;

    if v_to_item_id is null then
      insert into public.inventory_items (
        branch_id, sku, name, base_unit, min_qty, expiry_warning_days
      )
      values (
        p_to_branch_id, v_from_item.sku, v_from_item.name,
        v_from_item.base_unit, v_from_item.min_qty, v_from_item.expiry_warning_days
      )
      returning id into v_to_item_id;
    end if;
  end if;

  -- Bảo đảm cả 2 dòng stock_levels tồn tại và khóa theo thứ tự (branch_id, item_id) ASC để chống deadlock
  insert into public.stock_levels (branch_id, item_id, qty_base, avg_cost_vnd)
  values (p_from_branch_id, p_item_id, 0, 0), (p_to_branch_id, v_to_item_id, 0, 0)
  on conflict (branch_id, item_id) do nothing;

  perform 1
    from public.stock_levels
   where (branch_id = p_from_branch_id and item_id = p_item_id)
      or (branch_id = p_to_branch_id and item_id = v_to_item_id)
   order by branch_id asc, item_id asc
   for update;

  v_consume := app.consume_stock_fefo(
    p_from_branch_id,
    p_item_id,
    p_qty_base,
    'transfer_out',
    'transfer',
    v_transfer_id,
    v_reason,
    v_actor
  );

  for v_slice in select * from jsonb_array_elements(v_consume->'slices')
  loop
    v_to_level := app.add_stock_batch(
      p_to_branch_id,
      v_to_item_id,
      (v_slice->>'qty_taken')::numeric,
      (v_slice->>'total_cost_vnd')::bigint,
      'transfer_in',
      null,
      nullif(v_slice->>'expiry_date', '')::date,
      nullif(v_slice->>'lot_code', ''),
      'transfer',
      v_transfer_id,
      v_reason,
      v_actor
    );
  end loop;

  return jsonb_build_object(
    'transfer_id', v_transfer_id,
    'from_branch_id', p_from_branch_id,
    'to_branch_id', p_to_branch_id,
    'from_item_id', p_item_id,
    'to_item_id', v_to_item_id,
    'qty_transferred', round(p_qty_base, 3),
    'from_qty_base', (v_consume->>'new_qty_base')::numeric,
    'to_qty_base', v_to_level.qty_base
  );
end $$;

revoke all on function public.transfer(uuid, uuid, uuid, numeric, text, uuid) from public, anon;
grant execute on function public.transfer(uuid, uuid, uuid, numeric, text, uuid) to authenticated;

create or replace function public.create_stocktake(
  p_branch_id uuid,
  p_lines jsonb,
  p_note text default null
) returns public.stocktakes
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_actor uuid := (select auth.uid());
  v_branch uuid := coalesce(p_branch_id, (select app.user_branch()));
  v_st public.stocktakes;
  v_elem jsonb;
  v_item_id uuid;
  v_counted numeric(14,3);
  v_expected numeric(14,3);
  v_avg_cost int;
  v_var_qty numeric(14,3);
  v_var_val bigint;
  v_total_abs_val bigint := 0;
  v_admin_needed boolean := false;
  v_threshold_vnd constant bigint := 500000;
begin
  if v_role is null or v_actor is null then
    raise exception 'not allowed';
  end if;
  if v_branch is null or (v_role <> 'admin' and v_branch is distinct from (select app.user_branch())) then
    raise exception 'not allowed';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 200 then
    raise exception 'stocktake lines required';
  end if;

  insert into public.stocktakes (
    branch_id, status, note, created_by, submitted_at
  )
  values (
    v_branch,
    'pending_approval',
    nullif(btrim(coalesce(p_note, '')), ''),
    v_actor,
    now()
  )
  returning * into v_st;

  for v_elem in select * from jsonb_array_elements(p_lines)
  loop
    v_item_id := (v_elem->>'item_id')::uuid;
    v_counted := round((v_elem->>'counted_qty')::numeric, 3);

    if v_item_id is null or v_counted is null or v_counted < 0 then
      raise exception 'invalid stocktake line';
    end if;

    if not exists (
      select 1 from public.inventory_items i
       where i.id = v_item_id and i.branch_id = v_branch
    ) then
      raise exception 'inventory item does not belong to branch';
    end if;

    select coalesce(sl.qty_base, 0), coalesce(sl.avg_cost_vnd, 0)
      into v_expected, v_avg_cost
      from public.stock_levels sl
     where sl.branch_id = v_branch and sl.item_id = v_item_id;

    v_expected := coalesce(v_expected, 0);
    v_avg_cost := coalesce(v_avg_cost, 0);
    v_var_qty := v_counted - v_expected;
    v_var_val := round(v_var_qty * v_avg_cost)::bigint;
    v_total_abs_val := v_total_abs_val + abs(v_var_val);

    insert into public.stocktake_lines (
      stocktake_id, item_id, expected_qty, counted_qty,
      variance_qty, unit_cost_vnd, variance_value_vnd, note
    )
    values (
      v_st.id, v_item_id, v_expected, v_counted,
      v_var_qty, v_avg_cost, v_var_val,
      nullif(btrim(coalesce(v_elem->>'note', '')), '')
    );
  end loop;

  v_admin_needed := (v_total_abs_val >= v_threshold_vnd);

  update public.stocktakes
     set variance_value_vnd = v_total_abs_val,
         admin_required = v_admin_needed,
         status = case when v_admin_needed then 'pending_admin'::public.stocktake_status
                       else 'pending_approval'::public.stocktake_status end,
         updated_at = now()
   where id = v_st.id
   returning * into v_st;

  return v_st;
end $$;

revoke all on function public.create_stocktake(uuid, jsonb, text) from public, anon;
grant execute on function public.create_stocktake(uuid, jsonb, text) to authenticated;

create or replace function public.approve_stocktake(
  p_stocktake_id uuid,
  p_approve boolean default true,
  p_note text default null
) returns public.stocktakes
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_actor uuid := (select auth.uid());
  v_st public.stocktakes;
  v_line record;
  v_level public.stock_levels;
  v_delta numeric(14,3);
  v_line_val bigint;
  v_live_total_abs bigint := 0;
  v_admin_needed boolean := false;
  v_threshold_vnd constant bigint := 500000;
  v_reason text;
begin
  if v_role is null or not (select app.is_manager_up()) then
    raise exception 'manager required';
  end if;

  select * into v_st from public.stocktakes where id = p_stocktake_id for update;
  if not found or (v_role <> 'admin' and v_st.branch_id is distinct from (select app.user_branch())) then
    raise exception 'not allowed';
  end if;
  if v_st.status not in ('pending_approval', 'pending_admin') then
    raise exception 'stocktake is not pending approval';
  end if;

  if not coalesce(p_approve, true) then
    update public.stocktakes
       set status = 'rejected',
           approved_by = v_actor,
           approved_at = now(),
           approval_note = nullif(btrim(coalesce(p_note, '')), ''),
           updated_at = now()
     where id = v_st.id
     returning * into v_st;
    return v_st;
  end if;

  -- Khóa tất cả dòng stock_levels liên quan theo thứ tự item_id ASC trước khi tính chênh lệch thực tế
  for v_line in
    select stl.*
      from public.stocktake_lines stl
     where stl.stocktake_id = v_st.id
     order by stl.item_id asc
  loop
    v_level := app.ensure_and_lock_stock_level(v_st.branch_id, v_line.item_id);
    v_delta := v_line.counted_qty - v_level.qty_base;
    v_line_val := round(v_delta * v_level.avg_cost_vnd)::bigint;
    v_live_total_abs := v_live_total_abs + abs(v_line_val);
  end loop;

  v_admin_needed := (v_live_total_abs >= v_threshold_vnd) or v_st.admin_required;
  if v_admin_needed and v_role <> 'admin' then
    raise exception 'admin approval required for variance >= 500000 VND';
  end if;

  v_reason := coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Điều chỉnh kiểm kê');

  for v_line in
    select stl.*
      from public.stocktake_lines stl
     where stl.stocktake_id = v_st.id
     order by stl.item_id asc
  loop
    select * into v_level
      from public.stock_levels
     where branch_id = v_st.branch_id and item_id = v_line.item_id;

    v_delta := v_line.counted_qty - v_level.qty_base;
    v_line_val := round(v_delta * v_level.avg_cost_vnd)::bigint;

    if v_delta < 0 then
      perform app.consume_stock_fefo(
        v_st.branch_id,
        v_line.item_id,
        -v_delta,
        'adjust',
        'stocktake',
        v_st.id,
        v_reason,
        v_actor
      );
    elsif v_delta > 0 then
      perform app.add_stock_batch(
        v_st.branch_id,
        v_line.item_id,
        v_delta,
        abs(v_line_val),
        'adjust',
        null,
        null,
        'ST-' || left(v_st.id::text, 8),
        'stocktake',
        v_st.id,
        v_reason,
        v_actor
      );
    end if;

    update public.stocktake_lines
       set expected_qty = v_level.qty_base,
           variance_qty = v_delta,
           unit_cost_vnd = v_level.avg_cost_vnd,
           variance_value_vnd = v_line_val
     where id = v_line.id;
  end loop;

  update public.stocktakes
     set status = 'approved',
         variance_value_vnd = v_live_total_abs,
         admin_required = v_admin_needed,
         approved_by = v_actor,
         approved_at = now(),
         approval_note = nullif(btrim(coalesce(p_note, '')), ''),
         updated_at = now()
   where id = v_st.id
   returning * into v_st;

  return v_st;
end $$;

revoke all on function public.approve_stocktake(uuid, boolean, text) from public, anon;
grant execute on function public.approve_stocktake(uuid, boolean, text) to authenticated;

-- ───────────── 9. Cập nhật advance_order: trừ kho FEFO khi paid, bút toán ngược in_void khi void đơn paid ─────────────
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
  v_actor uuid := (select auth.uid());
  v_ing record;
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

    -- Tự động trừ kho theo công thức (recipes) khi đơn chuyển sang paid, khóa dòng theo item_id ASC
    for v_ing in
      select rl.item_id, round(sum(oi.qty * rl.qty_base), 3) as req_qty
        from public.order_items oi
        join public.recipes r
          on r.menu_item_id = oi.menu_item_id
         and r.branch_id = o.branch_id
         and r.is_active
        join public.recipe_lines rl on rl.recipe_id = r.id
       where oi.order_id = o.id
       group by rl.item_id
       order by rl.item_id asc
    loop
      perform app.consume_stock_fefo(
        o.branch_id,
        v_ing.item_id,
        v_ing.req_qty,
        'out_sale',
        'order',
        o.id,
        'Xuất bán tự động theo đơn',
        v_actor
      );
    end loop;
  end if;

  if p_to = 'void' then
    if o.status = 'paid' then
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

      -- Sinh bút toán ngược in_void khôi phục tồn kho & lô hàng nếu đơn từng xuất bán
      if not exists (
        select 1 from public.stock_movements
         where ref_type = 'order_void' and ref_id = o.id
      ) then
        -- Khóa trước các dòng stock_levels theo thứ tự item_id ASC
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
  'Chuyển trạng thái hợp lệ; paid yêu cầu bản ghi payments hợp lệ và tự trừ kho FEFO theo công thức; hủy/hoàn tiền (void) cần manager+, lý do bắt buộc và sinh bút toán kho ngược in_void.';

revoke all on function public.advance_order(uuid, public.order_status, text) from public, anon;
grant execute on function public.advance_order(uuid, public.order_status, text) to authenticated;

-- ───────────── 10. RLS & GRANT tối thiểu cho 12 bảng kho ─────────────
alter table public.inventory_items  enable row level security;
alter table public.unit_conversions enable row level security;
alter table public.suppliers        enable row level security;
alter table public.recipes          enable row level security;
alter table public.recipe_lines     enable row level security;
alter table public.purchase_orders  enable row level security;
alter table public.po_lines         enable row level security;
alter table public.batches          enable row level security;
alter table public.stock_levels     enable row level security;
alter table public.stock_movements  enable row level security;
alter table public.stocktakes       enable row level security;
alter table public.stocktake_lines  enable row level security;

revoke all on
  public.inventory_items,
  public.unit_conversions,
  public.suppliers,
  public.recipes,
  public.recipe_lines,
  public.purchase_orders,
  public.po_lines,
  public.batches,
  public.stock_levels,
  public.stock_movements,
  public.stocktakes,
  public.stocktake_lines
from anon, authenticated;

-- Danh mục kho: manager+ CRUD chi nhánh mình, staff chỉ đọc
grant select, insert, update, delete on
  public.inventory_items,
  public.unit_conversions,
  public.suppliers,
  public.recipes,
  public.recipe_lines
to authenticated;

-- Bảng tồn kho, sổ cái, lô, PO, kiểm kê: CHỈ SELECT trực tiếp; mọi ghi bắt buộc qua RPC security definer
grant select on
  public.purchase_orders,
  public.po_lines,
  public.batches,
  public.stock_levels,
  public.stock_movements,
  public.stocktakes,
  public.stocktake_lines
to authenticated;

-- Policies cho inventory_items
create policy inventory_items_read on public.inventory_items for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');
create policy inventory_items_write on public.inventory_items for all to authenticated
  using ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'))
  with check ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'));

-- Policies cho unit_conversions
create policy unit_conversions_read on public.unit_conversions for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');
create policy unit_conversions_write on public.unit_conversions for all to authenticated
  using ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'))
  with check ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'));

-- Policies cho suppliers
create policy suppliers_read on public.suppliers for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');
create policy suppliers_write on public.suppliers for all to authenticated
  using ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'))
  with check ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'));

-- Policies cho recipes
create policy recipes_read on public.recipes for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');
create policy recipes_write on public.recipes for all to authenticated
  using ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'))
  with check ((select app.is_manager_up()) and (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin'));

-- Policies cho recipe_lines
create policy recipe_lines_read on public.recipe_lines for select to authenticated
  using (exists (
    select 1 from public.recipes r
     where r.id = recipe_id
       and (r.branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin')
  ));
create policy recipe_lines_write on public.recipe_lines for all to authenticated
  using ((select app.is_manager_up()) and exists (
    select 1 from public.recipes r
     where r.id = recipe_id
       and (r.branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin')
  ))
  with check ((select app.is_manager_up()) and exists (
    select 1 from public.recipes r
     where r.id = recipe_id
       and (r.branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin')
  ));

-- Policies SELECT-only cho các bảng giao dịch & sổ cái kho
create policy purchase_orders_read on public.purchase_orders for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');

create policy po_lines_read on public.po_lines for select to authenticated
  using (exists (
    select 1 from public.purchase_orders po
     where po.id = po_id
       and (po.branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin')
  ));

create policy batches_read on public.batches for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');

create policy stock_levels_read on public.stock_levels for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');

create policy stock_movements_read on public.stock_movements for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');

create policy stocktakes_read on public.stocktakes for select to authenticated
  using (branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin');

create policy stocktake_lines_read on public.stocktake_lines for select to authenticated
  using (exists (
    select 1 from public.stocktakes st
     where st.id = stocktake_id
       and (st.branch_id = (select app.user_branch()) or (select app.user_role()) = 'admin')
  ));

-- Đảm bảo service_role có quyền trên các bảng & sequence mới
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on all tables in schema public to service_role;
    grant all on all sequences in schema public to service_role;
  end if;
end $$;
