-- @expect-pass: 18
-- SQL tests for 0023_order_edit_kds_setting.sql:
-- 1. Branch KDS setting (get/set, permissions, safe transition of in-flight KDS orders, submit_order skips KDS when OFF, audit log)
-- 2. edit_order (add, update_qty, update_note, remove, replace, change_table, item status guards, paid lock, version conflict, idempotency, audit)
-- 3. toggle_menu_item_sold_out (same-branch staff allowed, cross-branch blocked)
\set ON_ERROR_STOP off
set client_min_messages = notice;

insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000002a1'),
 ('00000000-0000-0000-0000-0000000002b1'),
 ('00000000-0000-0000-0000-0000000002c1'),
 ('00000000-0000-0000-0000-0000000002d1');

insert into public.branches(id, name) values
 ('11111111-1111-1111-1111-111111111201','CN1-EditKds'),
 ('22222222-2222-2222-2222-222222222202','CN2-EditKds');

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000002a1', '11111111-1111-1111-1111-111111111201', 'admin',   'Admin EditKds',   true),
 ('00000000-0000-0000-0000-0000000002b1', '11111111-1111-1111-1111-111111111201', 'manager', 'Manager EditKds', true),
 ('00000000-0000-0000-0000-0000000002c1', '11111111-1111-1111-1111-111111111201', 'staff',   'Staff CN1',       true),
 ('00000000-0000-0000-0000-0000000002d1', '22222222-2222-2222-2222-222222222202', 'staff',   'Staff CN2',       true);

insert into public.menu_items(id, branch_id, name, category, price_vnd, is_active) values
 ('33333333-3333-3333-3333-333333333201', '11111111-1111-1111-1111-111111111201', 'Cà phê sữa', 'Cà phê', 29000, true),
 ('33333333-3333-3333-3333-333333333202', '11111111-1111-1111-1111-111111111201', 'Trà đào', 'Trà', 35000, true),
 ('33333333-3333-3333-3333-333333333203', '11111111-1111-1111-1111-111111111201', 'Bạc xỉu', 'Cà phê', 32000, true);

-- Transaction fixture uses an explicitly authorized workstation test account.
update public.profiles set permission_template='custom',custom_permissions='{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb where role='staff';
set role authenticated;
set request.jwt.claim.aal='aal2';

-- 1. Default KDS enabled = true
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000002c1';
select case when public.get_branch_kds_enabled(null) = true then 'PASS' else 'FAIL' end
  || ' 0023-1: default branch kds_enabled is true';

-- 2. Staff cannot toggle KDS
do $$ begin
  begin
    perform public.set_branch_kds_enabled('11111111-1111-1111-1111-111111111201', false, true);
    raise notice 'FAIL 0023-2: staff toggled kds_enabled';
  exception when raise_exception then
    raise notice 'PASS 0023-2: staff blocked from toggling kds_enabled';
  end;
end $$;

-- 3. Staff submits order while KDS is ON -> status='sent', version=1
select case when o.status = 'sent' and o.version = 1 and o.total_vnd = 29000 then 'PASS' else 'FAIL' end
  || ' 0023-3: submit_order creates sent order when KDS is ON'
from public.submit_order(
  '77777777-7777-7777-7777-777777777201',
  'Bàn 1',
  '[{"menu_item_id":"33333333-3333-3333-3333-333333333201","qty":1}]'::jsonb
) o;

-- 4. edit_order adds item + changes table + bumps version to 2
do $$
declare
  v_order_id uuid;
  v_res jsonb;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  v_res := public.edit_order(
    v_order_id,
    1,
    '88888888-8888-8888-8888-888888888201',
    'Bàn 2',
    '[{"op":"add","menu_item_id":"33333333-3333-3333-3333-333333333202","qty":1,"note":"Ít đá"}]'::jsonb
  );
  if (v_res->'order'->>'version')::int = 2
     and (v_res->'order'->>'table_label') = 'Bàn 2'
     and (v_res->'order'->>'total_vnd')::int = 64000
     and jsonb_array_length(v_res->'delta'->'added') = 1 then
    raise notice 'PASS 0023-4: edit_order adds delta item, updates table and bumps version';
  else
    raise notice 'FAIL 0023-4: unexpected edit_order result %', v_res;
  end if;
end $$;

-- 5. Idempotency: repeating edit_order with same key returns cached result without duplicating item
do $$
declare
  v_order_id uuid;
  v_res jsonb;
  v_cnt int;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  v_res := public.edit_order(
    v_order_id,
    1,
    '88888888-8888-8888-8888-888888888201',
    'Bàn 2',
    '[{"op":"add","menu_item_id":"33333333-3333-3333-3333-333333333202","qty":1,"note":"Ít đá"}]'::jsonb
  );
  select count(*) into v_cnt from public.order_items where order_id = v_order_id and status <> 'cancelled';
  if v_cnt = 2 and (v_res->'order'->>'version')::int = 2 then
    raise notice 'PASS 0023-5: edit_order idempotency prevents duplicate item';
  else
    raise notice 'FAIL 0023-5: idempotency failed count=%', v_cnt;
  end if;
end $$;

-- 6. Version conflict raises VERSION_CONFLICT
do $$
declare
  v_order_id uuid;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  begin
    perform public.edit_order(
      v_order_id,
      1, -- stale version (current is 2)
      '88888888-8888-8888-8888-888888888202',
      'Bàn 9',
      '[]'::jsonb
    );
    raise notice 'FAIL 0023-6: stale version was accepted';
  exception when raise_exception then
    if sqlerrm like 'VERSION_CONFLICT%' then
      raise notice 'PASS 0023-6: stale version rejected with VERSION_CONFLICT';
    else
      raise notice 'FAIL 0023-6: wrong error %', sqlerrm;
    end if;
  end;
end $$;

-- 7. Remove 'new' item freely without reason
do $$
declare
  v_order_id uuid;
  v_item_id uuid;
  v_res jsonb;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  select id into v_item_id from public.order_items where order_id = v_order_id and menu_item_id = '33333333-3333-3333-3333-333333333202' limit 1;
  v_res := public.edit_order(
    v_order_id,
    2,
    '88888888-8888-8888-8888-888888888203',
    null,
    jsonb_build_array(jsonb_build_object('op', 'remove', 'order_item_id', v_item_id))
  );
  if (v_res->'order'->>'total_vnd')::int = 29000 and (v_res->'order'->>'version')::int = 3 then
    raise notice 'PASS 0023-7: remove new item freely without reason';
  else
    raise notice 'FAIL 0023-7: unexpected result %', v_res;
  end if;
end $$;

-- 8. Advance order to preparing -> items become 'preparing', version=4
do $$
declare
  v_order_id uuid;
  v_o public.orders;
  v_st text;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  v_o := public.advance_order(v_order_id, 'preparing', null);
  select status into v_st from public.order_items where order_id = v_order_id and status <> 'cancelled' limit 1;
  if v_o.status = 'preparing' and v_o.version = 4 and v_st = 'preparing' then
    raise notice 'PASS 0023-8: advance_order syncs item status to preparing and bumps version';
  else
    raise notice 'FAIL 0023-8: status=%, ver=%, item_st=%', v_o.status, v_o.version, v_st;
  end if;
end $$;

-- 9. Replacing preparing item without reason fails
do $$
declare
  v_order_id uuid;
  v_item_id uuid;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  select id into v_item_id from public.order_items where order_id = v_order_id and status = 'preparing' limit 1;
  begin
    perform public.edit_order(
      v_order_id,
      4,
      '88888888-8888-8888-8888-888888888204',
      null,
      jsonb_build_array(jsonb_build_object(
        'op', 'replace',
        'order_item_id', v_item_id,
        'new_menu_item_id', '33333333-3333-3333-3333-333333333203',
        'qty', 1
      ))
    );
    raise notice 'FAIL 0023-9: replaced preparing item without reason';
  exception when raise_exception then
    raise notice 'PASS 0023-9: blocked replacing preparing item without reason';
  end;
end $$;

-- 10. Replacing preparing item WITH reason succeeds, cancels old item (keeps audit), adds new item
do $$
declare
  v_order_id uuid;
  v_item_id uuid;
  v_res jsonb;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  select id into v_item_id from public.order_items where order_id = v_order_id and status = 'preparing' limit 1;
  v_res := public.edit_order(
    v_order_id,
    4,
    '88888888-8888-8888-8888-888888888205',
    null,
    jsonb_build_array(jsonb_build_object(
      'op', 'replace',
      'order_item_id', v_item_id,
      'new_menu_item_id', '33333333-3333-3333-3333-333333333203',
      'qty', 1,
      'reason', 'Khách đổi ý'
    ))
  );
  if (v_res->'order'->>'total_vnd')::int = 32000
     and (v_res->'order'->>'version')::int = 5
     and (select status from public.order_items where id = v_item_id) = 'cancelled' then
    raise notice 'PASS 0023-10: replace preparing item with reason cancels old and adds new';
  else
    raise notice 'FAIL 0023-10: unexpected result %', v_res;
  end if;
end $$;

-- 11. Advance to ready -> staff CANNOT cancel ready item (manager required)
do $$
declare
  v_order_id uuid;
  v_item_id uuid;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  perform public.advance_order(v_order_id, 'ready', null);
  select id into v_item_id from public.order_items where order_id = v_order_id and status = 'ready' limit 1;
  begin
    perform public.edit_order(
      v_order_id,
      6,
      '88888888-8888-8888-8888-888888888206',
      null,
      jsonb_build_array(jsonb_build_object(
        'op', 'replace',
        'order_item_id', v_item_id,
        'new_menu_item_id', '33333333-3333-3333-3333-333333333202',
        'qty', 1,
        'reason', 'Khách đổi ý'
      ))
    );
    raise notice 'FAIL 0023-11: staff replaced ready item without manager role';
  exception when raise_exception then
    raise notice 'PASS 0023-11: staff blocked from cancelling/replacing ready item';
  end;
end $$;

-- 12. Manager disables KDS -> active 'ready' order safely transitions to 'served'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000002b1';
do $$
declare
  v_res jsonb;
  v_st public.order_status;
begin
  v_res := public.set_branch_kds_enabled('11111111-1111-1111-1111-111111111201', false, true);
  select status into v_st from public.orders where client_key = '77777777-7777-7777-7777-777777777201';
  if (v_res->>'kds_enabled')::boolean = false
     and (v_res->>'transitioned_order_count')::int = 1
     and v_st = 'served' then
    raise notice 'PASS 0023-12: manager disables KDS and transitions active order safely to served';
  else
    raise notice 'FAIL 0023-12: res=%, status=%', v_res, v_st;
  end if;
end $$;

-- 13. When KDS is OFF, submit_order skips KDS and creates 'served' order directly
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000002c1';
select case when o.status = 'served' and o.total_vnd = 35000 then 'PASS' else 'FAIL' end
  || ' 0023-13: submit_order skips KDS and sets status=served when KDS is OFF'
from public.submit_order(
  '77777777-7777-7777-7777-777777777202',
  'Mang đi',
  '[{"menu_item_id":"33333333-3333-3333-3333-333333333202","qty":1}]'::jsonb
) o;

-- 14. Pay the order -> order becomes 'paid' -> edit_order is locked
do $$
declare
  v_order_id uuid;
begin
  select id into v_order_id from public.orders where client_key = '77777777-7777-7777-7777-777777777202';
  perform public.pay_and_complete_order(v_order_id, 'vietqr', null, 'FT123', null, '99999999-9999-9999-9999-999999999201');
  begin
    perform public.edit_order(
      v_order_id,
      null,
      '88888888-8888-8888-8888-888888888207',
      'Bàn 4',
      '[]'::jsonb
    );
    raise notice 'FAIL 0023-14: paid order was edited';
  exception when raise_exception then
    raise notice 'PASS 0023-14: paid order is locked and cannot be edited';
  end;
end $$;

-- 15. Same-branch staff can toggle sold-out on menu item
select case when m.is_active = false then 'PASS' else 'FAIL' end
  || ' 0023-15: same-branch staff can mark menu item sold out'
from public.toggle_menu_item_sold_out('33333333-3333-3333-3333-333333333202', false) m;

-- 16. Cross-branch staff cannot toggle sold-out on CN1 menu item
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000002d1';
do $$ begin
  begin
    perform public.toggle_menu_item_sold_out('33333333-3333-3333-3333-333333333202', true);
    raise notice 'FAIL 0023-16: cross-branch staff toggled CN1 menu item';
  exception when raise_exception then
    raise notice 'PASS 0023-16: cross-branch staff blocked from toggling CN1 menu item';
  end;
end $$;

-- 17. Audit log captured EDIT_ORDER and SET_BRANCH_KDS_ENABLED
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000002a1';
select case when count(*) >= 3 then 'PASS' else 'FAIL' end
  || ' 0023-17: audit_log records EDIT_ORDER entries'
from public.audit_log where action = 'EDIT_ORDER';

select case when count(*) >= 1 then 'PASS' else 'FAIL' end
  || ' 0023-18: audit_log records SET_BRANCH_KDS_ENABLED entry'
from public.audit_log where action = 'SET_BRANCH_KDS_ENABLED';
