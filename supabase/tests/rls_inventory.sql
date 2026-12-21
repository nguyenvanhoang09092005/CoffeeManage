-- @expect-pass: 107
-- Kiểm thử RLS, audit, khóa dòng, sổ cái bất biến, FEFO, giá vốn bình quân gia quyền,
-- trừ kho tự động khi đơn paid, bút toán ngược khi void, hao hụt, chuyển kho, kiểm kê (ngưỡng admin 500.000đ)
-- cho P6 (0007_inventory.sql): 12 bảng kho.
-- Bao phủ: 3 vai trò (admin/manager/staff) + chi nhánh khác (CN2) + tài khoản bị khóa + anon.
\set ON_ERROR_STOP off
set client_min_messages = notice;

-- Seed dữ liệu mẫu (superuser)
insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000b1'),
 ('00000000-0000-0000-0000-0000000000b2'),
 ('00000000-0000-0000-0000-0000000000c1'),
 ('00000000-0000-0000-0000-0000000000d1'),
 ('00000000-0000-0000-0000-0000000000e1');

insert into public.branches(id, name, lat, lng, geofence_m) values
 ('11111111-1111-1111-1111-111111111111', 'CN1', 10.7769, 106.7009, 100),
 ('22222222-2222-2222-2222-222222222222', 'CN2', 10.8231, 106.6297, 100);

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'admin',   'Admin CN1',   true),
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1', true),
 ('00000000-0000-0000-0000-0000000000b2', '22222222-2222-2222-2222-222222222222', 'manager', 'Manager CN2', true),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff CN1',   true),
 ('00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'staff',   'Staff CN2',   true),
 ('00000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 'staff',   'Locked User', false);

insert into public.menu_items(id, branch_id, name, category, price_vnd, is_active) values
 ('33333333-3333-3333-3333-333333333301', '11111111-1111-1111-1111-111111111111', 'Cà phê sữa đá', 'Cà phê', 35000, true),
 ('33333333-3333-3333-3333-333333333302', '22222222-2222-2222-2222-222222222222', 'Trà đào CN2',   'Trà',    40000, true);

create temp table _p6_ids (k text primary key, v uuid);
grant select, insert, update on _p6_ids to authenticated;

-- ===== 0. Cấu trúc: cả 12 bảng kho đều bật RLS =====
select case when count(*) = 12 and bool_and(relrowsecurity)
  then 'PASS' else 'FAIL' end || ' P6-0: cả 12 bảng kho đều tồn tại và bật RLS'
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'inventory_items', 'unit_conversions', 'suppliers',
    'recipes', 'recipe_lines', 'stock_movements', 'stock_levels',
    'purchase_orders', 'po_lines', 'batches',
    'stocktakes', 'stocktake_lines'
  );

-- ===== 1. Danh mục kho: inventory_items, unit_conversions, suppliers, recipes, recipe_lines =====
-- Transaction fixture uses an explicitly authorized workstation test account.
update public.profiles set permission_template='custom',custom_permissions='{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb where role='staff';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

insert into public.inventory_items(id, branch_id, sku, name, base_unit, min_qty, expiry_warning_days) values
 ('aaaaaaaa-1111-1111-1111-000000000001', '11111111-1111-1111-1111-111111111111', 'CF-HAT', 'Cà phê hạt Arabica', 'g',  500, 14),
 ('aaaaaaaa-1111-1111-1111-000000000002', '11111111-1111-1111-1111-111111111111', 'SUA-DAC', 'Sữa đặc',           'ml', 300, 7);

insert into public.unit_conversions(id, item_id, branch_id, unit_name, factor_to_base) values
 ('bbbbbbbb-1111-1111-1111-000000000001', 'aaaaaaaa-1111-1111-1111-000000000001', '11111111-1111-1111-1111-111111111111', 'kg',  1000),
 ('bbbbbbbb-1111-1111-1111-000000000002', 'aaaaaaaa-1111-1111-1111-000000000002', '11111111-1111-1111-1111-111111111111', 'lon', 380);

insert into public.suppliers(id, branch_id, name, contact_name, phone) values
 ('cccccccc-1111-1111-1111-000000000001', '11111111-1111-1111-1111-111111111111', 'NCC Đà Lạt Coffee', 'Anh Minh', '0901000001');

insert into public.recipes(id, branch_id, menu_item_id) values
 ('dddddddd-1111-1111-1111-000000000001', '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333301');

insert into public.recipe_lines(id, recipe_id, item_id, qty_base) values
 ('eeeeeeee-1111-1111-1111-000000000001', 'dddddddd-1111-1111-1111-000000000001', 'aaaaaaaa-1111-1111-1111-000000000001', 30),
 ('eeeeeeee-1111-1111-1111-000000000002', 'dddddddd-1111-1111-1111-000000000001', 'aaaaaaaa-1111-1111-1111-000000000002', 20);

select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' P6-1: manager CN1 tạo và đọc được inventory_items CN1'
from public.inventory_items;

select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' P6-1: manager CN1 tạo và đọc được unit_conversions CN1'
from public.unit_conversions;

select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' P6-1: manager CN1 tạo và đọc được suppliers CN1'
from public.suppliers;

select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' P6-1: manager CN1 tạo và đọc được recipes CN1'
from public.recipes;

select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' P6-1: manager CN1 tạo và đọc được recipe_lines CN1'
from public.recipe_lines;

-- Manager CN1 không thể tạo inventory_items/suppliers/recipes cho CN2
do $$ begin
  begin
    insert into public.inventory_items(branch_id, name, base_unit)
    values ('22222222-2222-2222-2222-222222222222', 'Hàng lậu CN2', 'g');
    raise notice 'FAIL P6-1: manager CN1 chèn được inventory_items CN2';
  exception when insufficient_privilege then
    raise notice 'PASS P6-1: chặn manager CN1 chèn inventory_items CN2';
  end;
end $$;

do $$ begin
  begin
    insert into public.suppliers(branch_id, name)
    values ('22222222-2222-2222-2222-222222222222', 'NCC lậu CN2');
    raise notice 'FAIL P6-1: manager CN1 chèn được suppliers CN2';
  exception when insufficient_privilege then
    raise notice 'PASS P6-1: chặn manager CN1 chèn suppliers CN2';
  end;
end $$;

do $$ begin
  begin
    insert into public.recipes(branch_id, menu_item_id)
    values ('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333302');
    raise notice 'FAIL P6-1: gắn được menu_item CN2 vào recipe CN1';
  exception when others then
    raise notice 'PASS P6-1: chặn gắn menu_item khác chi nhánh vào recipe';
  end;
end $$;

-- Manager CN2 tạo dữ liệu CN2 và không thấy dữ liệu CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
insert into public.inventory_items(id, branch_id, sku, name, base_unit, min_qty) values
 ('aaaaaaaa-2222-2222-2222-000000000001', '22222222-2222-2222-2222-222222222222', 'CF-HAT', 'Cà phê hạt Arabica', 'g', 400);
insert into public.suppliers(id, branch_id, name) values
 ('cccccccc-2222-2222-2222-000000000001', '22222222-2222-2222-2222-222222222222', 'NCC CN2');

select case when count(*) = 1 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' P6-1: manager CN2 chỉ thấy inventory_items CN2'
from public.inventory_items;

select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P6-1: manager CN2 không thấy unit_conversions CN1'
from public.unit_conversions;

select case when count(*) = 1 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' P6-1: manager CN2 chỉ thấy suppliers CN2'
from public.suppliers;

select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P6-1: manager CN2 không thấy recipes CN1'
from public.recipes;

select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P6-1: manager CN2 không thấy recipe_lines CN1'
from public.recipe_lines;

-- Staff CN1 đọc danh mục CN1 nhưng không được ghi
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when count(*) = 2 and bool_and(branch_id = '11111111-1111-1111-1111-111111111111')
  then 'PASS' else 'FAIL' end || ' P6-1: staff CN1 đọc inventory_items CN1, không thấy CN2'
from public.inventory_items;

do $$ begin
  begin
    insert into public.inventory_items(branch_id, name, base_unit)
    values ('11111111-1111-1111-1111-111111111111', 'Staff tạo lậu', 'g');
    raise notice 'FAIL P6-1: staff thêm được inventory_items';
  exception when insufficient_privilege then
    raise notice 'PASS P6-1: chặn staff thêm inventory_items';
  end;
end $$;

do $$ begin
  begin
    insert into public.suppliers(branch_id, name)
    values ('11111111-1111-1111-1111-111111111111', 'Staff NCC');
    raise notice 'FAIL P6-1: staff thêm được suppliers';
  exception when insufficient_privilege then
    raise notice 'PASS P6-1: chặn staff thêm suppliers';
  end;
end $$;

do $$ begin
  begin
    insert into public.recipes(branch_id, menu_item_id)
    values ('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333301');
    raise notice 'FAIL P6-1: staff thêm được recipes';
  exception when insufficient_privilege then
    raise notice 'PASS P6-1: chặn staff thêm recipes';
  end;
end $$;

-- ===== 2. Chặn sửa tồn / sổ cái / lô / PO / kiểm kê trực tiếp =====
do $$ begin
  begin
    insert into public.stock_levels(branch_id, item_id, qty_base, avg_cost_vnd)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-000000000001', 9999, 100);
    raise notice 'FAIL P6-2: staff chèn trực tiếp được stock_levels';
  exception when insufficient_privilege then
    raise notice 'PASS P6-2: chặn staff INSERT trực tiếp stock_levels';
  end;
end $$;

do $$ begin
  begin
    insert into public.stock_movements(branch_id, item_id, movement_type, qty_delta, unit_cost_vnd, total_cost_vnd)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-000000000001', 'in', 100, 100, 10000);
    raise notice 'FAIL P6-2: staff chèn trực tiếp được stock_movements';
  exception when insufficient_privilege then
    raise notice 'PASS P6-2: chặn staff INSERT trực tiếp stock_movements';
  end;
end $$;

do $$ begin
  begin
    insert into public.batches(branch_id, item_id, qty_initial, qty_remaining, unit_cost_vnd)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-000000000001', 100, 100, 100);
    raise notice 'FAIL P6-2: staff chèn trực tiếp được batches';
  exception when insufficient_privilege then
    raise notice 'PASS P6-2: chặn staff INSERT trực tiếp batches';
  end;
end $$;

do $$ begin
  begin
    insert into public.purchase_orders(branch_id, supplier_id)
    values ('11111111-1111-1111-1111-111111111111', 'cccccccc-1111-1111-1111-000000000001');
    raise notice 'FAIL P6-2: staff chèn trực tiếp được purchase_orders';
  exception when insufficient_privilege then
    raise notice 'PASS P6-2: chặn staff INSERT trực tiếp purchase_orders';
  end;
end $$;

do $$ begin
  begin
    insert into public.stocktakes(branch_id)
    values ('11111111-1111-1111-1111-111111111111');
    raise notice 'FAIL P6-2: staff chèn trực tiếp được stocktakes';
  exception when insufficient_privilege then
    raise notice 'PASS P6-2: chặn staff INSERT trực tiếp stocktakes';
  end;
end $$;

-- Manager cũng không được INSERT/UPDATE trực tiếp stock_levels hay stock_movements
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ begin
  begin
    insert into public.stock_levels(branch_id, item_id, qty_base, avg_cost_vnd)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-000000000001', 9999, 100);
    raise notice 'FAIL P6-2: manager chèn trực tiếp được stock_levels';
  exception when insufficient_privilege then
    raise notice 'PASS P6-2: chặn manager INSERT trực tiếp stock_levels';
  end;
end $$;

do $$ begin
  begin
    insert into public.stock_movements(branch_id, item_id, movement_type, qty_delta, unit_cost_vnd, total_cost_vnd)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-000000000001', 'in', 100, 100, 10000);
    raise notice 'FAIL P6-2: manager chèn trực tiếp được stock_movements';
  exception when insufficient_privilege then
    raise notice 'PASS P6-2: chặn manager INSERT trực tiếp stock_movements';
  end;
end $$;

-- ===== 3. PO & receive_goods: quy đổi đơn vị, lô HSD, giá vốn bình quân gia quyền =====
-- Staff không được tạo PO
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin
    perform public.create_purchase_order(
      '11111111-1111-1111-1111-111111111111',
      'cccccccc-1111-1111-1111-000000000001',
      date '2026-12-20',
      'Staff thử tạo PO',
      jsonb_build_array(jsonb_build_object(
        'item_id', 'aaaaaaaa-1111-1111-1111-000000000001',
        'unit_name', 'kg',
        'qty_ordered', 2,
        'unit_cost_vnd', 200000
      ))
    );
    raise notice 'FAIL P6-3: staff tạo được PO';
  exception when others then
    raise notice 'PASS P6-3: chặn staff gọi create_purchase_order';
  end;
end $$;

-- Manager CN1 tạo PO1 (2 kg cà phê @ 200.000đ/kg + 5 lon sữa đặc @ 26.600đ/lon -> 70đ/ml)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_po public.purchase_orders; v_line_cf uuid; v_line_milk uuid; begin
  v_po := public.create_purchase_order(
    '11111111-1111-1111-1111-111111111111',
    'cccccccc-1111-1111-1111-000000000001',
    date '2026-12-20',
    'Đặt hàng đợt 1',
    jsonb_build_array(
      jsonb_build_object('item_id', 'aaaaaaaa-1111-1111-1111-000000000001', 'unit_name', 'kg',  'qty_ordered', 2, 'unit_cost_vnd', 200000),
      jsonb_build_object('item_id', 'aaaaaaaa-1111-1111-1111-000000000002', 'unit_name', 'lon', 'qty_ordered', 5, 'unit_cost_vnd', 26600)
    )
  );
  insert into _p6_ids(k, v) values ('po1', v_po.id);

  select id into v_line_cf from public.po_lines where po_id = v_po.id and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';
  select id into v_line_milk from public.po_lines where po_id = v_po.id and item_id = 'aaaaaaaa-1111-1111-1111-000000000002';
  insert into _p6_ids(k, v) values ('po1_cf', v_line_cf), ('po1_milk', v_line_milk);

  if v_po.status = 'ordered' then
    raise notice 'PASS P6-3: manager CN1 tạo PO thành công (status=ordered)';
  else
    raise notice 'FAIL P6-3: PO status sai: %', v_po.status;
  end if;
end $$;

-- Kiểm tra factor_to_base được áp từ unit_conversions (kg -> 1000, lon -> 380)
select case when count(*) = 2
  and bool_and(
    (item_id = 'aaaaaaaa-1111-1111-1111-000000000001' and factor_to_base = 1000)
    or (item_id = 'aaaaaaaa-1111-1111-1111-000000000002' and factor_to_base = 380)
  )
  then 'PASS' else 'FAIL' end || ' P6-3: po_lines tự quy đổi factor_to_base từ unit_conversions'
from public.po_lines where po_id = (select v from _p6_ids where k = 'po1');

-- Staff không được gọi receive_goods
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ declare v_po uuid; v_l uuid; begin
  select v into v_po from _p6_ids where k = 'po1';
  select v into v_l from _p6_ids where k = 'po1_cf';
  begin
    perform public.receive_goods(
      v_po,
      jsonb_build_array(jsonb_build_object('po_line_id', v_l, 'qty_received', 1, 'unit_cost_vnd', 200000, 'expiry_date', '2027-01-10')),
      'Staff nhận lậu'
    );
    raise notice 'FAIL P6-3: staff nhận được hàng';
  exception when others then
    raise notice 'PASS P6-3: chặn staff gọi receive_goods';
  end;
end $$;

-- Manager CN2 không được nhận PO của CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ declare v_po uuid; v_l uuid; begin
  select v into v_po from _p6_ids where k = 'po1';
  select v into v_l from _p6_ids where k = 'po1_cf';
  begin
    perform public.receive_goods(
      v_po,
      jsonb_build_array(jsonb_build_object('po_line_id', v_l, 'qty_received', 1, 'unit_cost_vnd', 200000, 'expiry_date', '2027-01-10')),
      'CN2 nhận lậu'
    );
    raise notice 'FAIL P6-3: manager CN2 nhận được PO CN1';
  exception when others then
    raise notice 'PASS P6-3: chặn manager CN2 nhận PO CN1';
  end;
end $$;

-- Manager CN1 nhận đợt 1: 1 kg cà phê @ 200.000đ (HSD 2027-01-10) + 5 lon sữa đặc @ 26.600đ (HSD 2027-02-01) -> status=partial
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_po public.purchase_orders; v_po_id uuid; v_l_cf uuid; v_l_milk uuid; begin
  select v into v_po_id from _p6_ids where k = 'po1';
  select v into v_l_cf from _p6_ids where k = 'po1_cf';
  select v into v_l_milk from _p6_ids where k = 'po1_milk';
  v_po := public.receive_goods(
    v_po_id,
    jsonb_build_array(
      jsonb_build_object('po_line_id', v_l_cf,   'qty_received', 1, 'unit_cost_vnd', 200000, 'expiry_date', '2027-01-10', 'lot_code', 'LOT-CF-1'),
      jsonb_build_object('po_line_id', v_l_milk, 'qty_received', 5, 'unit_cost_vnd', 26600,  'expiry_date', '2027-02-01', 'lot_code', 'LOT-MK-1')
    ),
    'Nhận đợt 1'
  );
  if v_po.status = 'partial' then
    raise notice 'PASS P6-3: receive_goods đợt 1 chuyển PO sang partial';
  else
    raise notice 'FAIL P6-3: PO status đợt 1 sai: %', v_po.status;
  end if;
end $$;

-- Manager CN1 nhận đợt 2: 1 kg cà phê còn lại @ 300.000đ (HSD 2027-03-10) -> status=received, avg_cost_vnd = (1000*200 + 300000)/2000 = 250đ/g
do $$ declare v_po public.purchase_orders; v_po_id uuid; v_l_cf uuid; begin
  select v into v_po_id from _p6_ids where k = 'po1';
  select v into v_l_cf from _p6_ids where k = 'po1_cf';
  v_po := public.receive_goods(
    v_po_id,
    jsonb_build_array(
      jsonb_build_object('po_line_id', v_l_cf, 'qty_received', 1, 'unit_cost_vnd', 300000, 'expiry_date', '2027-03-10', 'lot_code', 'LOT-CF-2')
    ),
    'Nhận đợt 2'
  );
  if v_po.status = 'received' then
    raise notice 'PASS P6-3: receive_goods đợt 2 hoàn tất PO (status=received)';
  else
    raise notice 'FAIL P6-3: PO status đợt 2 sai: %', v_po.status;
  end if;
end $$;

select case when count(*) = 1 and bool_and(qty_base = 2000 and avg_cost_vnd = 250)
  then 'PASS' else 'FAIL' end || ' P6-3: tồn kho cà phê = 2000g và giá vốn bình quân gia quyền = 250đ/g'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

select case when count(*) = 1 and bool_and(qty_base = 1900 and avg_cost_vnd = 70)
  then 'PASS' else 'FAIL' end || ' P6-3: tồn kho sữa đặc = 1900ml (5 lon * 380ml) và giá vốn = 70đ/ml'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000002';

-- Staff CN1 không được UPDATE trực tiếp vào stock_levels (dù đã có dữ liệu tồn)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin
    update public.stock_levels set qty_base = 99999 where item_id = 'aaaaaaaa-1111-1111-1111-000000000001';
    raise notice 'FAIL P6-4: staff UPDATE trực tiếp được stock_levels';
  exception when insufficient_privilege then
    raise notice 'PASS P6-4: chặn staff UPDATE trực tiếp stock_levels';
  end;
end $$;

-- ===== 4. Trừ kho tự động FEFO khi đơn paid + chặn âm kho + bút toán ngược khi void =====
-- Staff CN1 tạo đơn 1 (40 ly Cà phê sữa đá -> cần 1200g cà phê, 800ml sữa đặc)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.open_cash_shift(500000);
do $$ declare v_o public.orders; begin
  v_o := public.submit_order(
    '99999999-0000-0000-0000-000000000001',
    'Bàn 1',
    jsonb_build_array(jsonb_build_object('menu_item_id', '33333333-3333-3333-3333-333333333301', 'qty', 40))
  );
  insert into _p6_ids(k, v) values ('order1', v_o.id);
  perform public.advance_order(v_o.id, 'preparing');
  perform public.advance_order(v_o.id, 'ready');
  perform public.advance_order(v_o.id, 'served');
end $$;

-- Ở trạng thái served chưa trừ kho (chỉ trừ khi paid)
select case when count(*) = 1 and bool_and(qty_base = 2000)
  then 'PASS' else 'FAIL' end || ' P6-4: đơn ở trạng thái served chưa trừ kho'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

-- Ghi nhận thanh toán & chuyển paid -> trừ FEFO (1000g từ LOT-CF-1 + 200g từ LOT-CF-2; 800ml từ LOT-MK-1)
do $$ declare v_oid uuid; begin
  select v into v_oid from _p6_ids where k = 'order1';
  perform public.pay_and_complete_order(
    v_oid,
    'cash',
    1400000,
    null,
    (select id from public.cash_shifts where branch_id = '11111111-1111-1111-1111-111111111111' and status = 'open')
  );
end $$;

select case when count(*) = 1 and bool_and(qty_base = 800)
  then 'PASS' else 'FAIL' end || ' P6-4: đơn paid tự trừ 1200g cà phê (còn 800g)'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

select case when count(*) = 1 and bool_and(qty_base = 1100)
  then 'PASS' else 'FAIL' end || ' P6-4: đơn paid tự trừ 800ml sữa đặc (còn 1100ml)'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000002';

select case when count(*) = 2
  and bool_and(
    (lot_code = 'LOT-CF-1' and qty_remaining = 0)
    or (lot_code = 'LOT-CF-2' and qty_remaining = 800)
  )
  then 'PASS' else 'FAIL' end || ' P6-4: xuất đúng thứ tự FEFO (hết LOT-CF-1 HSD 2027-01-10 rồi mới lấy 200g LOT-CF-2)'
from public.batches
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

-- Đơn 2 (30 ly -> cần 900g cà phê, chỉ còn 800g) -> chuyển paid bị chặn, kho không âm
do $$ declare v_o public.orders; begin
  v_o := public.submit_order(
    '99999999-0000-0000-0000-000000000002',
    'Bàn 2',
    jsonb_build_array(jsonb_build_object('menu_item_id', '33333333-3333-3333-3333-333333333301', 'qty', 30))
  );
  insert into _p6_ids(k, v) values ('order2', v_o.id);
  perform public.advance_order(v_o.id, 'preparing');
  perform public.advance_order(v_o.id, 'ready');
  perform public.advance_order(v_o.id, 'served');
  perform public.pay_and_complete_order(v_o.id, 'vietqr', null, 'QR-2');
end $$;

select case when count(*) = 1 and bool_and(status = 'paid')
  then 'PASS' else 'FAIL' end || ' P6-4: đơn 2 chuyển paid và ghi nhận thiếu kho thay vì âm kho'
from public.orders where id = (select v from _p6_ids where k = 'order2');

select case when count(*) = 1 and bool_and(qty_base = 0)
  then 'PASS' else 'FAIL' end || ' P6-4: tồn kho cà phê = 0 sau đơn 2 ghi thiếu 100g'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

-- Manager CN1 hủy/hoàn tiền đơn 1 (paid -> void) -> sinh bút toán ngược in_void khôi phục tồn & batches
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_oid uuid; begin
  select v into v_oid from _p6_ids where k = 'order1';
  perform public.advance_order(v_oid, 'void', 'Khách hủy đơn hoàn tiền');
end $$;

select case when count(*) = 1 and bool_and(qty_base = 1200)
  then 'PASS' else 'FAIL' end || ' P6-4: void đơn paid khôi phục phần tồn đã xuất của đơn 1'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

select case when count(*) = 2
  and bool_and(
    (lot_code = 'LOT-CF-1' and qty_remaining = 1000)
    or (lot_code = 'LOT-CF-2' and qty_remaining = 200)
  )
  then 'PASS' else 'FAIL' end || ' P6-4: void đơn paid khôi phục đúng qty_remaining từng lô'
from public.batches
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

select case when count(*) = 3 and bool_and(movement_type = 'in_void' and qty_delta > 0)
  then 'PASS' else 'FAIL' end || ' P6-4: tồn tại đủ 3 dòng bút toán ngược in_void cho đơn 1'
from public.stock_movements
where ref_type = 'order_void' and ref_id = (select v from _p6_ids where k = 'order1');

-- Hủy đơn 2 đã paid: hoàn thanh toán và ghi bút toán hoàn kho phần đã xuất
do $$ declare v_oid uuid; begin
  select v into v_oid from _p6_ids where k = 'order2';
  perform public.advance_order(v_oid, 'void', 'Hủy đơn có thiếu kho');
end $$;

select case when count(*) >= 1
  then 'PASS' else 'FAIL' end || ' P6-4: void đơn paid thiếu kho sinh bút toán hoàn kho'
from public.stock_movements
where ref_id = (select v from _p6_ids where k = 'order2');

-- ===== 5. record_waste (staff/manager ghi hao hụt, lý do bắt buộc, FEFO, chống âm) =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin
    perform public.record_waste('aaaaaaaa-1111-1111-1111-000000000001', 100, '  ');
    raise notice 'FAIL P6-5: cho phép ghi hao hụt không lý do';
  exception when others then
    raise notice 'PASS P6-5: chặn ghi hao hụt khi lý do rỗng/quá ngắn';
  end;
end $$;

do $$ declare v_res jsonb; begin
  v_res := public.record_waste('aaaaaaaa-1111-1111-1111-000000000001', 100, 'Đổ bể ly pha thử');
  if (v_res->>'new_qty_base')::numeric = 1900 then
    raise notice 'PASS P6-5: staff CN1 ghi hao hụt 100g thành công (còn 1900g)';
  else
    raise notice 'FAIL P6-5: kết quả record_waste sai: %', v_res;
  end if;
end $$;

select case when count(*) = 1 and bool_and(qty_remaining = 900)
  then 'PASS' else 'FAIL' end || ' P6-5: record_waste trừ đúng lô HSD sớm nhất (LOT-CF-1 còn 900g)'
from public.batches
where branch_id = '11111111-1111-1111-1111-111111111111' and lot_code = 'LOT-CF-1';

-- Staff CN1 không được ghi hao hụt vượt tồn
do $$ begin
  begin
    perform public.record_waste('aaaaaaaa-1111-1111-1111-000000000001', 5000, 'Vượt tồn kho');
    raise notice 'FAIL P6-5: cho phép hao hụt vượt tồn';
  exception when others then
    raise notice 'PASS P6-5: chặn record_waste vượt tồn kho';
  end;
end $$;

-- Staff CN2 không được ghi hao hụt nguyên liệu CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin
  begin
    perform public.record_waste('aaaaaaaa-1111-1111-1111-000000000001', 10, 'CN2 phá kho CN1');
    raise notice 'FAIL P6-5: staff CN2 ghi được hao hụt CN1';
  exception when others then
    raise notice 'PASS P6-5: chặn staff CN2 ghi hao hụt cho CN1';
  end;
end $$;

-- ===== 6. transfer (chuyển kho liên chi nhánh, FEFO, bảo toàn HSD & giá vốn) =====
-- Staff CN1 bị chặn gọi transfer
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin
    perform public.transfer(
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
      'aaaaaaaa-1111-1111-1111-000000000001',
      200,
      'Staff tự chuyển kho'
    );
    raise notice 'FAIL P6-6: staff gọi được transfer';
  exception when others then
    raise notice 'PASS P6-6: chặn staff gọi transfer';
  end;
end $$;

-- Manager CN2 bị chặn chuyển kho TỪ CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin
  begin
    perform public.transfer(
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
      'aaaaaaaa-1111-1111-1111-000000000001',
      200,
      'CN2 tự lấy hàng CN1'
    );
    raise notice 'FAIL P6-6: manager CN2 chuyển được hàng từ CN1';
  exception when others then
    raise notice 'PASS P6-6: chặn manager CN2 chuyển hàng từ CN1';
  end;
end $$;

-- Manager CN1 chuyển 300g cà phê từ CN1 sang CN2 -> CN1 còn 1600g (LOT-CF-1 còn 600g), CN2 nhận 300g @ 250đ/g HSD 2027-01-10
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_res jsonb; begin
  v_res := public.transfer(
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
    'aaaaaaaa-1111-1111-1111-000000000001',
    300,
    'Điều chuyển hỗ trợ CN2 cuối tuần'
  );
  if (v_res->>'from_qty_base')::numeric = 1600 and (v_res->>'to_qty_base')::numeric = 300 then
    raise notice 'PASS P6-6: transfer CN1->CN2 300g thành công (CN1=1600g, CN2=300g)';
  else
    raise notice 'FAIL P6-6: kết quả transfer sai: %', v_res;
  end if;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select case when count(*) = 1 and bool_and(qty_base = 300 and avg_cost_vnd = 250)
  then 'PASS' else 'FAIL' end || ' P6-6: tồn kho CN2 tăng đúng 300g với giá vốn 250đ/g'
from public.stock_levels
where branch_id = '22222222-2222-2222-2222-222222222222'
  and item_id = 'aaaaaaaa-2222-2222-2222-000000000001';

select case when count(*) = 1 and bool_and(expiry_date = date '2027-01-10' and qty_remaining = 300)
  then 'PASS' else 'FAIL' end || ' P6-6: lô hàng nhận tại CN2 bảo toàn HSD 2027-01-10'
from public.batches
where branch_id = '22222222-2222-2222-2222-222222222222'
  and item_id = 'aaaaaaaa-2222-2222-2222-000000000001';

-- ===== 7. Kiểm kê: chênh lệch nhỏ -> manager duyệt; vượt ngưỡng >= 500.000đ -> cần admin =====
-- Staff CN1 tạo phiếu kiểm kê 1: đếm cà phê còn 1500g (thiếu 100g * 250đ = 25.000đ < 500.000đ -> pending_approval)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ declare v_st public.stocktakes; begin
  v_st := public.create_stocktake(
    '11111111-1111-1111-1111-111111111111',
    jsonb_build_array(jsonb_build_object('item_id', 'aaaaaaaa-1111-1111-1111-000000000001', 'counted_qty', 1500)),
    'Kiểm kê cuối ca sáng'
  );
  insert into _p6_ids(k, v) values ('st_small', v_st.id);
  if v_st.status = 'pending_approval' and v_st.admin_required = false and v_st.variance_value_vnd = 25000 then
    raise notice 'PASS P6-7: phiếu kiểm kê chênh lệch nhỏ (25.000đ) ở trạng thái pending_approval';
  else
    raise notice 'FAIL P6-7: trạng thái phiếu kiểm kê nhỏ sai: status=%, admin=%, val=%', v_st.status, v_st.admin_required, v_st.variance_value_vnd;
  end if;
end $$;

-- Staff không được duyệt kiểm kê
do $$ declare v_id uuid; begin
  select v into v_id from _p6_ids where k = 'st_small';
  begin
    perform public.approve_stocktake(v_id, true, 'Staff tự duyệt');
    raise notice 'FAIL P6-7: staff tự duyệt được kiểm kê';
  exception when others then
    raise notice 'PASS P6-7: chặn staff gọi approve_stocktake';
  end;
end $$;

-- Manager CN2 không được duyệt phiếu kiểm kê CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ declare v_id uuid; begin
  select v into v_id from _p6_ids where k = 'st_small';
  begin
    perform public.approve_stocktake(v_id, true, 'CN2 duyệt lậu');
    raise notice 'FAIL P6-7: manager CN2 duyệt được kiểm kê CN1';
  exception when others then
    raise notice 'PASS P6-7: chặn manager CN2 duyệt kiểm kê CN1';
  end;
end $$;

-- Manager CN1 duyệt phiếu nhỏ -> tồn cà phê giảm xuống 1500g
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_id uuid; v_st public.stocktakes; begin
  select v into v_id from _p6_ids where k = 'st_small';
  v_st := public.approve_stocktake(v_id, true, 'Duyệt chênh lệch nhỏ');
  if v_st.status = 'approved' then
    raise notice 'PASS P6-7: manager CN1 duyệt kiểm kê chênh lệch nhỏ thành công';
  else
    raise notice 'FAIL P6-7: status sau duyệt sai: %', v_st.status;
  end if;
end $$;

select case when count(*) = 1 and bool_and(qty_base = 1500)
  then 'PASS' else 'FAIL' end || ' P6-7: tồn kho cập nhật đúng 1500g sau duyệt kiểm kê'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

-- Không duyệt lại phiếu kiểm kê đã approved
do $$ declare v_id uuid; begin
  select v into v_id from _p6_ids where k = 'st_small';
  begin
    perform public.approve_stocktake(v_id, true, 'Duyệt lần 2');
    raise notice 'FAIL P6-7: duyệt lại được phiếu đã approved';
  exception when others then
    raise notice 'PASS P6-7: chặn duyệt lại phiếu kiểm kê đã chốt';
  end;
end $$;

-- Phiếu kiểm kê 2 chênh lệch lớn: cà phê đếm 4000g (+2500g * 250đ = 625.000đ >= 500.000đ -> pending_admin)
do $$ declare v_st public.stocktakes; begin
  v_st := public.create_stocktake(
    '11111111-1111-1111-1111-111111111111',
    jsonb_build_array(jsonb_build_object('item_id', 'aaaaaaaa-1111-1111-1111-000000000001', 'counted_qty', 4000)),
    'Kiểm kê phát hiện lệch lớn'
  );
  insert into _p6_ids(k, v) values ('st_big', v_st.id);
  if v_st.status = 'pending_admin' and v_st.admin_required = true and v_st.variance_value_vnd = 625000 then
    raise notice 'PASS P6-7: phiếu lệch >= 500.000đ tự đánh dấu pending_admin (625.000đ)';
  else
    raise notice 'FAIL P6-7: trạng thái phiếu lớn sai: status=%, admin=%, val=%', v_st.status, v_st.admin_required, v_st.variance_value_vnd;
  end if;
end $$;

-- Manager CN1 bị chặn duyệt phiếu vượt ngưỡng
do $$ declare v_id uuid; begin
  select v into v_id from _p6_ids where k = 'st_big';
  begin
    perform public.approve_stocktake(v_id, true, 'Manager cố duyệt');
    raise notice 'FAIL P6-7: manager duyệt được phiếu vượt ngưỡng 500.000đ';
  exception when others then
    raise notice 'PASS P6-7: chặn manager duyệt kiểm kê vượt ngưỡng 500.000đ';
  end;
end $$;

-- Admin duyệt phiếu vượt ngưỡng -> tồn cà phê cập nhật lên 4000g
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ declare v_id uuid; v_st public.stocktakes; begin
  select v into v_id from _p6_ids where k = 'st_big';
  v_st := public.approve_stocktake(v_id, true, 'Admin xác nhận điều chỉnh tăng');
  if v_st.status = 'approved' then
    raise notice 'PASS P6-7: admin duyệt kiểm kê vượt ngưỡng thành công';
  else
    raise notice 'FAIL P6-7: admin duyệt thất bại: %', v_st.status;
  end if;
end $$;

select case when count(*) = 1 and bool_and(qty_base = 4000)
  then 'PASS' else 'FAIL' end || ' P6-7: tồn kho cà phê tăng đúng 4000g sau khi admin duyệt kiểm kê'
from public.stock_levels
where branch_id = '11111111-1111-1111-1111-111111111111'
  and item_id = 'aaaaaaaa-1111-1111-1111-000000000001';

-- Admin đọc được dữ liệu tất cả chi nhánh trên các bảng kho
select case when count(*) = 3 then 'PASS' else 'FAIL' end || ' P6-7: admin thấy inventory_items của cả 2 chi nhánh'
from public.inventory_items;

select case when count(*) = 3 then 'PASS' else 'FAIL' end || ' P6-7: admin thấy stock_levels của cả 2 chi nhánh'
from public.stock_levels;

-- ===== 8. Đối chiếu sổ cái stock_movements == stock_levels + tính bất biến + audit =====
reset role;

select case when count(*) = 3 and bool_and(sl.qty_base = mv.ledger_sum)
  then 'PASS' else 'FAIL' end || ' P6-8: tổng sổ cái stock_movements.qty_delta khớp tuyệt đối stock_levels.qty_base trên mọi nguyên liệu & chi nhánh'
from public.stock_levels sl
join (
  select branch_id, item_id, sum(qty_delta) as ledger_sum
  from public.stock_movements
  group by branch_id, item_id
) mv on mv.branch_id = sl.branch_id and mv.item_id = sl.item_id;

-- stock_movements bất biến kể cả với superuser (trigger deny_mutation)
do $$ begin
  begin
    update public.stock_movements set qty_delta = 1 where id = (select id from public.stock_movements limit 1);
    raise notice 'FAIL P6-8: sửa được dòng stock_movements';
  exception when others then
    raise notice 'PASS P6-8: trigger chặn UPDATE stock_movements (append-only)';
  end;
end $$;

do $$ begin
  begin
    delete from public.stock_movements where id = (select id from public.stock_movements limit 1);
    raise notice 'FAIL P6-8: xóa được dòng stock_movements';
  exception when others then
    raise notice 'PASS P6-8: trigger chặn DELETE stock_movements (append-only)';
  end;
end $$;

-- stock_levels ràng buộc check (qty_base >= 0)
do $$ begin
  begin
    update public.stock_levels set qty_base = -1 where item_id = 'aaaaaaaa-1111-1111-1111-000000000001';
    raise notice 'FAIL P6-8: đặt được stock_levels.qty_base âm';
  exception when check_violation then
    raise notice 'PASS P6-8: ràng buộc CHECK chặn stock_levels.qty_base < 0';
  end;
end $$;

-- Audit log ghi nhận các thao tác kho
select case when count(distinct entity) >= 6
  then 'PASS' else 'FAIL' end || ' P6-8: audit_log đã ghi nhận các bảng kho nhạy cảm'
from public.audit_log
where entity in (
  'inventory_items', 'recipes', 'purchase_orders',
  'stock_movements', 'stock_levels', 'stocktakes'
);

-- ===== 9. RLS cách ly chi nhánh trên bảng giao dịch (stock_levels, stock_movements, batches, purchase_orders, po_lines, stocktakes, stocktake_lines) =====
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';

select case when count(*) = 1 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' P6-9: staff CN2 chỉ thấy stock_levels CN2'
from public.stock_levels;

select case when count(*) >= 1 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' P6-9: staff CN2 chỉ thấy stock_movements CN2'
from public.stock_movements;

select case when count(*) = 1 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' P6-9: staff CN2 chỉ thấy batches CN2'
from public.batches;

select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P6-9: staff CN2 không thấy purchase_orders CN1'
from public.purchase_orders;

select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P6-9: staff CN2 không thấy po_lines CN1'
from public.po_lines;

select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P6-9: staff CN2 không thấy stocktakes CN1'
from public.stocktakes;

select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P6-9: staff CN2 không thấy stocktake_lines CN1'
from public.stocktake_lines;

-- ===== 10. Tài khoản bị khóa (is_active = false) bị thu hồi toàn bộ quyền ngay =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 inventory_items' from public.inventory_items;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 unit_conversions' from public.unit_conversions;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 suppliers' from public.suppliers;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 recipes' from public.recipes;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 recipe_lines' from public.recipe_lines;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 stock_movements' from public.stock_movements;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 stock_levels' from public.stock_levels;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 purchase_orders' from public.purchase_orders;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 po_lines' from public.po_lines;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 batches' from public.batches;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 stocktakes' from public.stocktakes;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P6-10: locked user thấy 0 stocktake_lines' from public.stocktake_lines;

do $$ begin
  begin
    perform public.record_waste('aaaaaaaa-1111-1111-1111-000000000001', 10, 'Tài khoản khóa thử gọi');
    raise notice 'FAIL P6-10: locked user gọi được record_waste';
  exception when others then
    raise notice 'PASS P6-10: chặn locked user gọi record_waste';
  end;
end $$;

do $$ begin
  begin
    perform public.create_stocktake(
      '11111111-1111-1111-1111-111111111111',
      jsonb_build_array(jsonb_build_object('item_id', 'aaaaaaaa-1111-1111-1111-000000000001', 'counted_qty', 100)),
      'Locked thử tạo kiểm kê'
    );
    raise notice 'FAIL P6-10: locked user gọi được create_stocktake';
  exception when others then
    raise notice 'PASS P6-10: chặn locked user gọi create_stocktake';
  end;
end $$;

-- ===== 11. Vai trò anon bị chặn hoàn toàn trên 12 bảng & RPC kho =====
reset role;
set role anon;

do $$ declare t text; begin
  foreach t in array array[
    'inventory_items','unit_conversions','suppliers','recipes','recipe_lines',
    'stock_movements','stock_levels','purchase_orders','po_lines','batches',
    'stocktakes','stocktake_lines'
  ] loop
    begin
      execute format('select count(*) from public.%I', t);
      raise notice 'FAIL P6-11: anon đọc được bảng %', t;
    exception when insufficient_privilege then
      raise notice 'PASS P6-11: chặn anon đọc bảng %', t;
    end;
  end loop;
end $$;

do $$ begin
  begin
    perform public.record_waste('aaaaaaaa-1111-1111-1111-000000000001', 10, 'Anon thử gọi');
    raise notice 'FAIL P6-11: anon gọi được record_waste';
  exception when insufficient_privilege then
    raise notice 'PASS P6-11: chặn anon gọi record_waste';
  end;
end $$;

-- ===== 12. Dòng cuối bắt buộc: MỌI bảng public phải bật RLS =====
reset role;
select case when not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
) then 'PASS' else 'FAIL' end || ' P6-12: mọi bảng trong schema public đều bật RLS';
