-- @expect-pass: 22
-- SQL tests for 0024_table_floorplan.sql:
-- 1. RLS enabled & branch isolation on floor_zones, cafe_tables, floor_decor_items
-- 2. Staff read-only enforcement (cannot CRUD zones/tables/decor or call manager RPCs)
-- 3. Manager CRUD + duplicate table name constraint (same branch blocked, other branch allowed)
-- 4. bulk_create_cafe_tables & save_floorplan_layout (version conflict, atomic save, audit log)
-- 5. submit_order table_id linking, table lock enforcement, and blocking delete/archive on tables/zones with unpaid orders
\set ON_ERROR_STOP off
set client_min_messages = notice;

insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000003a1'),
 ('00000000-0000-0000-0000-0000000003b1'),
 ('00000000-0000-0000-0000-0000000003c1'),
 ('00000000-0000-0000-0000-0000000003d1');

insert into public.branches(id, name) values
 ('11111111-1111-1111-1111-111111111301','CN1-Floorplan'),
 ('22222222-2222-2222-2222-222222222302','CN2-Floorplan');

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000003a1', '11111111-1111-1111-1111-111111111301', 'admin',   'Admin FP',   true),
 ('00000000-0000-0000-0000-0000000003b1', '11111111-1111-1111-1111-111111111301', 'manager', 'Manager FP', true),
 ('00000000-0000-0000-0000-0000000003c1', '11111111-1111-1111-1111-111111111301', 'staff',   'Staff CN1',  true),
 ('00000000-0000-0000-0000-0000000003d1', '22222222-2222-2222-2222-222222222302', 'manager', 'Manager CN2',true);

insert into public.menu_items(id, branch_id, name, category, price_vnd, is_active) values
 ('33333333-3333-3333-3333-333333333301', '11111111-1111-1111-1111-111111111301', 'Espresso', 'Cà phê', 30000, true);

-- 1. RLS enabled on all 3 new tables
select case when count(*) = 3 then 'PASS' else 'FAIL' end
  || ' 0024-1: RLS enabled on floor_zones, cafe_tables, floor_decor_items'
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('floor_zones', 'cafe_tables', 'floor_decor_items')
  and c.relrowsecurity = true;

-- Setup zones as manager CN1 and manager CN2
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003b1';

insert into public.floor_zones (id, branch_id, name, sort_order) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', '11111111-1111-1111-1111-111111111301', 'Tầng 1', 0),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa302', '11111111-1111-1111-1111-111111111301', 'Sân vườn', 1);

insert into public.cafe_tables (id, branch_id, zone_id, name, seats, shape, pos_x, pos_y, sort_order) values
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb301', '11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', 'Bàn 1', 4, 'square', 60, 60, 1),
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb302', '11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', 'Bàn 2', 2, 'round', 220, 60, 2),
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb303', '11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', 'Bàn Khóa', 4, 'sofa', 380, 60, 3);

update public.cafe_tables set is_locked = true where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb303';

insert into public.floor_decor_items (id, branch_id, zone_id, kind, label, pos_x, pos_y, width, height) values
 ('cccccccc-cccc-cccc-cccc-ccccccccc301', '11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', 'counter', 'Quầy bar', 40, 20, 240, 50);

-- Manager CN2 creates zone + same table name 'Bàn 1' in CN2
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003d1';
insert into public.floor_zones (id, branch_id, name, sort_order) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa309', '22222222-2222-2222-2222-222222222302', 'Tầng 1', 0);

insert into public.cafe_tables (id, branch_id, zone_id, name, seats, shape) values
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb309', '22222222-2222-2222-2222-222222222302', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa309', 'Bàn 1', 4, 'square');

-- 2. Same table name allowed in different branch
select case when count(*) = 1 then 'PASS' else 'FAIL' end
  || ' 0024-2: same table name allowed in another branch & branch isolation on select'
from public.cafe_tables where name = 'Bàn 1';

-- 3. Manager CN2 cannot create zone in CN1
do $$ begin
  begin
    insert into public.floor_zones (branch_id, name) values ('11111111-1111-1111-1111-111111111301', 'Hack Zone');
    raise notice 'FAIL 0024-3: manager CN2 inserted zone into CN1';
  exception when insufficient_privilege then
    raise notice 'PASS 0024-3: manager CN2 blocked from writing CN1 floor_zones';
  end;
end $$;

-- The service bridge is atomic and only callable with the private service role.
select case when has_function_privilege('authenticated', 'public.api_save_floorplan_layout(uuid,uuid,uuid,integer,jsonb,jsonb)', 'EXECUTE') = false
             and has_function_privilege('service_role', 'public.api_save_floorplan_layout(uuid,uuid,uuid,integer,jsonb,jsonb)', 'EXECUTE')
       then 'PASS' else 'FAIL' end
  || ' 0024-19: atomic API layout bridge is service-role only';

-- 4. Staff CN1 can read own branch zones/tables/decor (not CN2)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003c1';
select case when (select count(*) from public.floor_zones) = 2
             and (select count(*) from public.cafe_tables) = 3
             and (select count(*) from public.floor_decor_items) = 1
       then 'PASS' else 'FAIL' end
  || ' 0024-4: staff reads only own branch zones, tables, decor';

-- 5. Staff cannot insert cafe_tables
do $$ begin
  begin
    insert into public.cafe_tables (branch_id, zone_id, name)
    values ('11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', 'Staff Table');
    raise notice 'FAIL 0024-5: staff inserted cafe_table';
  exception when insufficient_privilege then
    raise notice 'PASS 0024-5: staff blocked from inserting cafe_tables';
  end;
end $$;

-- 6. Staff cannot call bulk_create_cafe_tables or save_floorplan_layout
do $$ begin
  begin
    perform public.bulk_create_cafe_tables('11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', 'Bàn ', 10, 3, 4, 'square');
    raise notice 'FAIL 0024-6: staff called bulk_create_cafe_tables';
  exception when raise_exception then
    raise notice 'PASS 0024-6: staff blocked from bulk_create_cafe_tables';
  end;
end $$;

do $$ begin
  begin
    perform public.save_floorplan_layout('11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', 1, '[]'::jsonb, '[]'::jsonb);
    raise notice 'FAIL 0024-7: staff called save_floorplan_layout';
  exception when raise_exception then
    raise notice 'PASS 0024-7: staff blocked from save_floorplan_layout';
  end;
end $$;

-- 8. Duplicate active table name in same branch blocked (case-insensitive)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003b1';
do $$ begin
  begin
    insert into public.cafe_tables (branch_id, zone_id, name)
    values ('11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa302', 'bàn 1');
    raise notice 'FAIL 0024-8: duplicate table name allowed';
  exception when unique_violation then
    raise notice 'PASS 0024-8: duplicate active table name blocked case-insensitively';
  end;
end $$;

-- 9. bulk_create_cafe_tables creates new tables and skips existing
do $$
declare
  v_res jsonb;
begin
  v_res := public.bulk_create_cafe_tables(
    '11111111-1111-1111-1111-111111111301',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa302',
    'Bàn ',
    1,
    4,
    4,
    'rectangle'
  );
  if jsonb_array_length(v_res->'created') = 2 and jsonb_array_length(v_res->'skipped') = 2 then
    raise notice 'PASS 0024-9: bulk_create_cafe_tables created 2 new and skipped 2 existing';
  else
    raise notice 'FAIL 0024-9: unexpected bulk result %', v_res;
  end if;
end $$;

-- 10. Staff submit_order with table_id links table_id and table_label
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003c1';
select case when o.table_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb301' and o.table_label = 'Bàn 1'
       then 'PASS' else 'FAIL' end
  || ' 0024-10: submit_order links table_id and canonical table_label'
from public.submit_order(
  '77777777-7777-7777-7777-777777777301',
  'ignored-label',
  '[{"menu_item_id":"33333333-3333-3333-3333-333333333301","qty":1}]'::jsonb,
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb301'
) o;

-- 11. Staff submit_order with only table_label auto-links table_id
select case when o.table_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb302' and o.table_label = 'Bàn 2'
       then 'PASS' else 'FAIL' end
  || ' 0024-11: submit_order with table_label auto-links table_id'
from public.submit_order(
  '77777777-7777-7777-7777-777777777302',
  'Bàn 2',
  '[{"menu_item_id":"33333333-3333-3333-3333-333333333301","qty":1}]'::jsonb
) o;

-- 12. Locked table blocks submit_order
do $$ begin
  begin
    perform public.submit_order(
      '77777777-7777-7777-7777-777777777303',
      'Bàn Khóa',
      '[{"menu_item_id":"33333333-3333-3333-3333-333333333301","qty":1}]'::jsonb,
      'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb303'
    );
    raise notice 'FAIL 0024-12: submit_order succeeded on locked table';
  exception when raise_exception then
    if sqlerrm like '%TABLE_LOCKED%' then
      raise notice 'PASS 0024-12: submit_order rejected on locked table';
    else
      raise notice 'FAIL 0024-12: unexpected error %', sqlerrm;
    end if;
  end;
end $$;

-- 13. Hard delete of table with unpaid order is blocked
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000003b1';
do $$ begin
  begin
    delete from public.cafe_tables where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb301';
    raise notice 'FAIL 0024-13: hard delete succeeded on table with unpaid order';
  exception when raise_exception then
    if sqlerrm like '%TABLE_HAS_OPEN_ORDERS%' then
      raise notice 'PASS 0024-13: hard delete blocked on table with unpaid order';
    else
      raise notice 'FAIL 0024-13: unexpected error %', sqlerrm;
    end if;
  end;
end $$;

-- 14. Soft archive of table with unpaid order is blocked
do $$ begin
  begin
    update public.cafe_tables set archived_at = now() where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb301';
    raise notice 'FAIL 0024-14: archive succeeded on table with unpaid order';
  exception when raise_exception then
    if sqlerrm like '%TABLE_HAS_OPEN_ORDERS%' then
      raise notice 'PASS 0024-14: archive blocked on table with unpaid order';
    else
      raise notice 'FAIL 0024-14: unexpected error %', sqlerrm;
    end if;
  end;
end $$;

-- 15. Archive of zone containing table with unpaid order is blocked
do $$ begin
  begin
    update public.floor_zones set archived_at = now() where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301';
    raise notice 'FAIL 0024-15: archive succeeded on zone with open orders';
  exception when raise_exception then
    if sqlerrm like '%ZONE_HAS_OPEN_ORDERS%' then
      raise notice 'PASS 0024-15: archive blocked on zone with open orders';
    else
      raise notice 'FAIL 0024-15: unexpected error %', sqlerrm;
    end if;
  end;
end $$;

-- 16. save_floorplan_layout saves layout atomically, increments zone version, and blocks stale version
do $$
declare
  v_res jsonb;
begin
  v_res := public.save_floorplan_layout(
    '11111111-1111-1111-1111-111111111301',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301',
    1,
    jsonb_build_array(
      jsonb_build_object('id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb301','name','Bàn 1','seats',6,'shape','rectangle','width',140,'height',90,'pos_x',80,'pos_y',100,'rotation',15,'is_locked',false,'sort_order',1),
      jsonb_build_object('id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb302','name','Bàn 2','seats',2,'shape','round','width',90,'height',90,'pos_x',260,'pos_y',100,'rotation',0,'is_locked',false,'sort_order',2)
    ),
    jsonb_build_array(
      jsonb_build_object('id','cccccccc-cccc-cccc-cccc-ccccccccc301','kind','counter','label','Quầy pha chế','pos_x',40,'pos_y',20,'width',300,'height',50,'rotation',0,'sort_order',0)
    )
  );
  if (v_res->'zone'->>'version')::int = 2 and jsonb_array_length(v_res->'tables') = 2 then
    begin
      perform public.save_floorplan_layout('11111111-1111-1111-1111-111111111301', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301', 1, '[]'::jsonb, '[]'::jsonb);
      raise notice 'FAIL 0024-16: stale version conflict not detected';
    exception when raise_exception then
      if sqlerrm like '%VERSION_CONFLICT%' then
        raise notice 'PASS 0024-16: save_floorplan_layout saved atomically & detected stale version';
      else
        raise notice 'FAIL 0024-16: unexpected error %', sqlerrm;
      end if;
    end;
  else
    raise notice 'FAIL 0024-16: unexpected layout result %', v_res;
  end if;
end $$;

-- 19. Fastify's trusted service wrapper keeps the full layout save in one transaction.
set role service_role;
select case when (public.api_save_floorplan_layout(
  '00000000-0000-0000-0000-0000000003b1',
  '11111111-1111-1111-1111-111111111301',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa301',
  2,
  jsonb_build_array(
    jsonb_build_object('id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb301','name','Bàn 1','seats',4,'shape','square','width',100,'height',90,'pos_x',60,'pos_y',60,'rotation',0,'is_locked',false,'sort_order',1),
    jsonb_build_object('id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb302','name','Bàn 2','seats',2,'shape','round','width',90,'height',90,'pos_x',220,'pos_y',60,'rotation',0,'is_locked',false,'sort_order',2)
  ),
  jsonb_build_array(jsonb_build_object('id','cccccccc-cccc-cccc-cccc-ccccccccc301','kind','counter','label','Quầy bar','pos_x',40,'pos_y',20,'width',240,'height',50,'rotation',0,'sort_order',0))
)->'zone'->>'version')::int = 3 then 'PASS' else 'FAIL' end
  || ' 0024-20: service bridge atomically saved floorplan with verified manager actor';
reset role;

-- 17. After voiding order on Bàn 2, archiving Bàn 2 succeeds
do $$
declare
  v_order_id uuid;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777302';
  perform public.advance_order(v_order_id, 'void', 'Khách hủy test');
  update public.cafe_tables set archived_at = now() where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb302';
  raise notice 'PASS 0024-17: archiving table succeeds after unpaid order is closed';
end $$;

-- 18. Audit log recorded BULK_CREATE_TABLES and SAVE_FLOORPLAN_LAYOUT
reset role;
select case when count(distinct action) = 2 then 'PASS' else 'FAIL' end
  || ' 0024-18: audit_log recorded BULK_CREATE_TABLES and SAVE_FLOORPLAN_LAYOUT'
from public.audit_log
where action in ('BULK_CREATE_TABLES', 'SAVE_FLOORPLAN_LAYOUT');

-- 21. Every public table remains protected by RLS.
select case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' 0024-21: every public table has RLS enabled'
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000003c1';
select case when public.execute_guarded_action('submit_order',jsonb_build_object('p_client_key','77777777-7777-7777-7777-777777773399','p_table_label','Mang đi','p_table_id',null,'p_items',jsonb_build_array(jsonb_build_object('menu_item_id','33333333-3333-3333-3333-333333333301','qty',1))),'88888888-8888-8888-8888-888888883399')->>'id' is not null then 'PASS guarded dispatcher resolves four argument floorplan order RPC' else 'FAIL guarded floorplan overload' end;
reset role;
