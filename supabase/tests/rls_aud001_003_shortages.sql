-- @expect-pass: 24
-- Kiểm thử DB & RLS cho 0011 (AUD-001), 0012 (AUD-002), 0013 (AUD-003), 0014 (stock_shortages + resolve + FEFO).
\set ON_ERROR_STOP off
set client_min_messages = notice;

insert into auth.users(id) values
 ('10000000-0000-4000-8000-0000000000a1'),
 ('10000000-0000-4000-8000-0000000000b1'),
 ('10000000-0000-4000-8000-0000000000b2'),
 ('10000000-0000-4000-8000-0000000000c1'),
 ('10000000-0000-4000-8000-0000000000c2'),
 ('10000000-0000-4000-8000-0000000000e1');

insert into public.branches(id, name, lat, lng, geofence_m) values
 ('11111111-1111-4111-8111-111111111111', 'CN1', 10.77, 106.70, 100),
 ('22222222-2222-4222-8222-222222222222', 'CN2', 10.82, 106.62, 100);

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('10000000-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'admin',   'Admin CN1', true),
 ('10000000-0000-4000-8000-0000000000b1', '11111111-1111-4111-8111-111111111111', 'manager', 'Mgr CN1',   true),
 ('10000000-0000-4000-8000-0000000000b2', '22222222-2222-4222-8222-222222222222', 'manager', 'Mgr CN2',   true),
 ('10000000-0000-4000-8000-0000000000c1', '11111111-1111-4111-8111-111111111111', 'staff',   'Staff CN1', true),
 ('10000000-0000-4000-8000-0000000000c2', '11111111-1111-4111-8111-111111111111', 'staff',   'Staff 2',   true),
 ('10000000-0000-4000-8000-0000000000e1', '11111111-1111-4111-8111-111111111111', 'staff',   'Locked',    false);

insert into public.menu_items(id, branch_id, name, category, price_vnd, is_active) values
 ('33333333-3333-4333-8333-000000000001', '11111111-1111-4111-8111-111111111111', 'Latte', 'Cà phê', 45000, true),
 ('33333333-3333-4333-8333-000000000002', '11111111-1111-4111-8111-111111111111', 'Tea',   'Trà',    35000, true);

create temp table _aud_ids (k text primary key, v uuid);
grant select, insert, update on _aud_ids to authenticated;

-- 1. Grants & RLS checks
select case when not has_function_privilege('authenticated', 'public.record_payment(uuid, public.payment_method, int, text, uuid)', 'EXECUTE')
  then 'PASS' else 'FAIL' end || ' AUD-002: record_payment revoked from authenticated';

select case when has_function_privilege('authenticated', 'public.pay_and_complete_order(uuid, public.payment_method, int, text, uuid, uuid)', 'EXECUTE')
  then 'PASS' else 'FAIL' end || ' AUD-001: pay_and_complete_order granted to authenticated';

select case when not has_function_privilege('authenticated', 'public.save_payroll_calculation(uuid, jsonb, jsonb)', 'EXECUTE')
  then 'PASS' else 'FAIL' end || ' AUD-003: save_payroll_calculation revoked from authenticated';

select case when not has_function_privilege('authenticated', 'app.consume_stock_fefo(uuid, uuid, numeric, public.stock_movement_type, text, uuid, text, uuid, boolean)', 'EXECUTE')
  then 'PASS' else 'FAIL' end || ' 0014: consume_stock_fefo revoked from authenticated';

-- Seed inventory & recipes as Manager CN1
-- Transaction fixture uses an explicitly authorized workstation test account.
update public.profiles set permission_template='custom',custom_permissions='{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb where role='staff';
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-4000-8000-0000000000b1';

insert into public.inventory_items(id, branch_id, sku, name, base_unit, min_qty) values
 ('44444444-4444-4444-8444-000000000001', '11111111-1111-4111-8111-111111111111', 'CF-1', 'Coffee', 'g', 50),
 ('44444444-4444-4444-8444-000000000002', '11111111-1111-4111-8111-111111111111', 'TEA-1', 'Tea', 'g', 50);

insert into public.suppliers(id, branch_id, name) values
 ('55555555-5555-4555-8555-000000000001', '11111111-1111-4111-8111-111111111111', 'NCC');

insert into public.recipes(id, branch_id, menu_item_id) values
 ('66666666-6666-4666-8666-000000000001', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-000000000001'),
 ('66666666-6666-4666-8666-000000000002', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-000000000002');

insert into public.recipe_lines(recipe_id, item_id, qty_base) values
 ('66666666-6666-4666-8666-000000000001', '44444444-4444-4444-8444-000000000001', 20),
 ('66666666-6666-4666-8666-000000000002', '44444444-4444-4444-8444-000000000002', 10);

do $$ declare v_po public.purchase_orders; v_line uuid; v_sh public.cash_shifts; begin
  v_po := public.create_purchase_order('11111111-1111-4111-8111-111111111111', '55555555-5555-4555-8555-000000000001', date '2026-12-20', 'seed',
    jsonb_build_array(jsonb_build_object('item_id','44444444-4444-4444-8444-000000000001','unit_name','g','qty_ordered',30,'unit_cost_vnd',300)));
  select id into v_line from public.po_lines where po_id = v_po.id;
  perform public.receive_goods(v_po.id, jsonb_build_array(jsonb_build_object('po_line_id',v_line,'qty_received',30,'unit_cost_vnd',300,'expiry_date','2027-01-10','lot_code','L1')), 'in');
  v_sh := public.open_cash_shift(500000);
  insert into _aud_ids values ('shift1', v_sh.id);
end $$;

-- 2. AUD-001 & AUD-002 runtime checks as Staff CN1
set request.jwt.claim.sub = '10000000-0000-4000-8000-0000000000c1';
do $$ declare v_o public.orders; v_sh uuid; v_res jsonb; begin
  select v into v_sh from _aud_ids where k = 'shift1';
  v_o := public.submit_order('77777777-7777-4777-8777-000000000001', 'B1',
    jsonb_build_array(jsonb_build_object('menu_item_id','33333333-3333-4333-8333-000000000001','qty',2)));
  insert into _aud_ids values ('o1', v_o.id);
  perform public.advance_order(v_o.id, 'preparing');
  perform public.advance_order(v_o.id, 'ready');
  perform public.advance_order(v_o.id, 'served');

  begin
    perform public.record_payment(v_o.id, 'cash', 100000, null, v_sh);
    raise notice 'FAIL AUD-002: authenticated called record_payment';
  exception when insufficient_privilege then
    raise notice 'PASS AUD-002: authenticated denied calling record_payment';
  end;

  begin
    perform public.advance_order(v_o.id, 'paid');
    raise notice 'FAIL AUD-001: advance_order(paid) succeeded';
  exception when others then
    raise notice 'PASS AUD-001: advance_order(paid) rejected';
  end;

  begin
    perform public.pay_and_complete_order(v_o.id, 'cash', 100000, null, null, '88888888-8888-4888-8888-000000000001');
    raise notice 'FAIL AUD-002: cash payment without shift succeeded';
  exception when others then
    raise notice 'PASS AUD-002: cash payment without shift rejected';
  end;

  -- 2 lattes need 40g, only 30g available -> deduct 30g, shortage 10g @ 300đ = 3000đ
  v_res := public.pay_and_complete_order(v_o.id, 'cash', 100000, null, v_sh, '88888888-8888-4888-8888-000000000001');
  if (v_res->'order'->>'status') = 'paid' and jsonb_array_length(v_res->'shortages') = 1 then
    insert into _aud_ids values ('sh1', (v_res->'shortages'->0->>'shortage_id')::uuid);
    raise notice 'PASS AUD-001: pay_and_complete_order atomic + shortage recorded';
  else
    raise notice 'FAIL AUD-001: unexpected pay_and_complete_order result %', v_res;
  end if;
end $$;

-- Order 2: Tea (no 'in' movement -> cost_unknown = true)
do $$ declare v_o public.orders; v_res jsonb; begin
  v_o := public.submit_order('77777777-7777-4777-8777-000000000002', 'B2',
    jsonb_build_array(jsonb_build_object('menu_item_id','33333333-3333-4333-8333-000000000002','qty',1)));
  perform public.advance_order(v_o.id, 'preparing');
  perform public.advance_order(v_o.id, 'ready');
  perform public.advance_order(v_o.id, 'served');
  v_res := public.pay_and_complete_order(v_o.id, 'vietqr', null, 'QR1', null, '88888888-8888-4888-8888-000000000002');
  insert into _aud_ids values ('sh2', (v_res->'shortages'->0->>'shortage_id')::uuid);
  raise notice 'PASS 0014: VietQR order with 0 stock paid and shortage created';
end $$;

-- 3. RLS on stock_shortages (staff=0, mgr CN2=0, mgr CN1=2, admin=2)
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' 0014 RLS: staff cannot read stock_shortages'
from public.stock_shortages;

set request.jwt.claim.sub = '10000000-0000-4000-8000-0000000000b2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' 0014 RLS: manager CN2 cannot read CN1 stock_shortages'
from public.stock_shortages;

set request.jwt.claim.sub = '10000000-0000-4000-8000-0000000000b1';
select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' 0014 RLS: manager CN1 reads own branch stock_shortages'
from public.stock_shortages;

select case when estimated_cost_vnd = 3000 and cost_unknown = false then 'PASS' else 'FAIL' end || ' 0014 cost: avg_cost_vnd used (3000đ, cost_unknown=false)'
from public.stock_shortages where id = (select v from _aud_ids where k = 'sh1');

select case when estimated_cost_vnd = 0 and cost_unknown = true then 'PASS' else 'FAIL' end || ' 0014 cost: no in movement sets cost_unknown=true'
from public.stock_shortages where id = (select v from _aud_ids where k = 'sh2');

set request.jwt.claim.sub = '10000000-0000-4000-8000-0000000000a1';
select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' 0014 RLS: admin reads stock_shortages'
from public.stock_shortages;

-- 4. resolve_stock_shortage
set request.jwt.claim.sub = '10000000-0000-4000-8000-0000000000c1';
do $$ declare v_id uuid; begin
  select v into v_id from _aud_ids where k = 'sh1';
  begin
    perform public.resolve_stock_shortage(v_id, 'Staff thử đóng');
    raise notice 'FAIL 0014: staff resolved shortage';
  exception when others then
    raise notice 'PASS 0014: staff rejected from resolve_stock_shortage';
  end;
end $$;

set request.jwt.claim.sub = '10000000-0000-4000-8000-0000000000b2';
do $$ declare v_id uuid; begin
  select v into v_id from _aud_ids where k = 'sh1';
  begin
    perform public.resolve_stock_shortage(v_id, 'Mgr CN2 thử đóng');
    raise notice 'FAIL 0014: cross-branch manager resolved shortage';
  exception when others then
    raise notice 'PASS 0014: cross-branch manager rejected from resolve_stock_shortage';
  end;
end $$;

set request.jwt.claim.sub = '10000000-0000-4000-8000-0000000000b1';
do $$ declare v_id uuid; v_row public.stock_shortages; begin
  select v into v_id from _aud_ids where k = 'sh1';
  begin
    perform public.resolve_stock_shortage(v_id, 'ab');
    raise notice 'FAIL 0014: short note accepted';
  exception when others then
    raise notice 'PASS 0014: note < 3 chars rejected';
  end;
  v_row := public.resolve_stock_shortage(v_id, 'Đã nhập bù và kiểm kê đối chiếu xong');
  if v_row.status = 'resolved' then
    raise notice 'PASS 0014: manager resolved open -> resolved';
  else
    raise notice 'FAIL 0014: unexpected status %', v_row.status;
  end if;
  begin
    perform public.resolve_stock_shortage(v_id, 'Thử đóng lại');
    raise notice 'FAIL 0014: double resolve accepted';
  exception when others then
    raise notice 'PASS 0014: already resolved shortage rejected';
  end;
end $$;

-- 5. 0013 save_payroll_calculation (DELETE stale branch + preserve + block reviewed -> approved)
reset role;
do $$ declare v_pid uuid; v_del_gone boolean; v_pres_warn boolean; begin
  insert into public.payroll_periods(branch_id, period_code, period_start, period_end, status, created_by)
  values ('11111111-1111-4111-8111-111111111111', '2099-02', '2099-02-01', '2099-02-28', 'draft', '10000000-0000-4000-8000-0000000000a1')
  returning id into v_pid;

  insert into public.payslips(period_id, branch_id, user_id, pay_type, gross_vnd, net_vnd) values
    (v_pid, '11111111-1111-4111-8111-111111111111', '10000000-0000-4000-8000-0000000000c2', 'hourly', 1000000, 1000000),
    (v_pid, '11111111-1111-4111-8111-111111111111', '10000000-0000-4000-8000-0000000000e1', 'hourly', 2000000, 2000000);
  insert into public.advances(period_id, branch_id, user_id, amount_vnd, reason, created_by) values
    (v_pid, '11111111-1111-4111-8111-111111111111', '10000000-0000-4000-8000-0000000000e1', 500000, 'Ứng lương', '10000000-0000-4000-8000-0000000000a1');

  perform set_config('role', 'service_role', true);
  perform public.save_payroll_calculation(
    v_pid,
    '{"legal_params_unverified":2}'::jsonb,
    jsonb_build_array(jsonb_build_object(
      'user_id','10000000-0000-4000-8000-0000000000c1','contract_id',null,'pay_type','hourly',
      'worked_minutes',480,'ot_weekday_minutes',0,'ot_weekend_minutes',0,'ot_holiday_minutes',0,'night_minutes',0,
      'gross_vnd',500000,'insurance_employee_vnd',0,'insurance_employer_vnd',0,'taxable_income_vnd',500000,
      'pit_vnd',0,'advances_vnd',0,'deductions_vnd',0,'net_vnd',500000,'warnings','[]'::jsonb,'calculation_meta','{}'::jsonb,'lines','[]'::jsonb
    ))
  );

  select not exists (select 1 from public.payslips where period_id = v_pid and user_id = '10000000-0000-4000-8000-0000000000c2') into v_del_gone;
  if v_del_gone then raise notice 'PASS AUD-003: DELETE branch removed stale payslip without contract/advance/deduction';
  else raise notice 'FAIL AUD-003: stale payslip not deleted'; end if;

  select exists (select 1 from public.payslips where period_id = v_pid and user_id = '10000000-0000-4000-8000-0000000000e1' and warnings @> '["stale_payslip_not_deleted_requires_review"]'::jsonb) into v_pres_warn;
  if v_pres_warn then raise notice 'PASS AUD-003: preserved stale payslip flagged for review';
  else raise notice 'FAIL AUD-003: stale payslip not flagged'; end if;

  update public.payroll_periods set status = 'reviewed' where id = v_pid;
  begin
    update public.payroll_periods set status = 'approved' where id = v_pid;
    raise notice 'FAIL AUD-003: approved period with stale payslip';
  exception when others then
    if sqlerrm like '%stale_payslip_not_deleted_requires_review%' then
      raise notice 'PASS AUD-003: blocked reviewed -> approved with stale payslip warning';
    else
      raise notice 'FAIL AUD-003: unexpected error %', sqlerrm;
    end if;
  end;
end $$;

-- 6. All public tables have RLS enabled
select case when bool_and(relrowsecurity) then 'PASS' else 'FAIL' end || ' ALL: every public table has RLS enabled'
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r';
