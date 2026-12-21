-- @expect-pass: 24
-- P9 IDOR hardening tests: verify swapping target IDs to another user or another branch returns 0 rows or raises access error.

\set ON_ERROR_STOP off
set client_min_messages = notice;

-- Seed 2 branches + 5 actors (Admin, Manager CN1, Staff CN1, Manager CN2, Staff CN2)
insert into auth.users(id) values
  ('10000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-0000000000b1'),
  ('10000000-0000-0000-0000-0000000000c1'),
  ('10000000-0000-0000-0000-0000000000b2'),
  ('10000000-0000-0000-0000-0000000000c2');

insert into public.branches(id, name, address, lat, lng, geofence_m) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'CN1', '1 Le Loi', 10.7769, 106.7009, 100),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'CN2', '2 Nguyen Hue', 10.7740, 106.7030, 100);

insert into public.profiles(id, branch_id, role, full_name, is_active) values
  ('10000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'admin', 'Admin', true),
  ('10000000-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-000000000001', 'manager', 'Manager CN1', true),
  ('10000000-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'staff', 'Staff CN1', true),
  ('10000000-0000-0000-0000-0000000000b2', 'aaaaaaaa-0000-0000-0000-000000000002', 'manager', 'Manager CN2', true),
  ('10000000-0000-0000-0000-0000000000c2', 'aaaaaaaa-0000-0000-0000-000000000002', 'staff', 'Staff CN2', true);

-- Seed CN2 domain records that CN1 actors must NOT access or mutate via IDOR
insert into public.menu_items(id, branch_id, name, price_vnd) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'Tra dao CN2', 35000);

insert into public.orders(id, client_key, branch_id, created_by, table_label, status, total_vnd) values
  ('cccccccc-0000-0000-0000-000000000002', 'cccccccc-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', 'B2', 'sent', 35000);

insert into public.cash_shifts(id, branch_id, opened_by, opening_float_vnd, status) values
  ('dddddddd-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', 500000, 'open');

insert into public.devices(id, user_id, branch_id, device_id, device_label, status) values
  ('eeeeeeee-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', 'aaaaaaaa-0000-0000-0000-000000000002', 'dev-cn2-01', 'Phone CN2', 'pending');

insert into public.attendance_days(id, branch_id, user_id, work_date) values
  ('eeeeeeee-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', date '2026-12-18');

insert into public.attendance_corrections(id, branch_id, user_id, work_date, new_values, reason, status) values
  ('eeeeeeee-2222-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', date '2026-12-18', '{"first_in_at":"2026-12-18T01:00:00Z"}'::jsonb, 'Quen cham', 'pending');

insert into public.alerts(id, branch_id, user_id, kind, message, status) values
  ('eeeeeeee-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', 'off_shift', 'Tre 15p', 'open');

insert into public.shifts(id, branch_id, user_id, start_at, end_at, status, created_by) values
  ('ffffffff-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', timestamptz '2026-12-20 01:00:00+00', timestamptz '2026-12-20 05:00:00+00', 'draft', '10000000-0000-0000-0000-0000000000b2');

insert into public.leave_requests(id, branch_id, user_id, kind, start_at, end_at, reason, status) values
  ('ffffffff-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', 'annual', timestamptz '2026-12-22 00:00:00+00', timestamptz '2026-12-22 23:59:00+00', 'Nghi phep', 'pending');

insert into public.inventory_items(id, branch_id, sku, name, base_unit, min_qty) values
  ('11111111-2222-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'CF-CN2', 'Ca phe hat CN2', 'g', 100);

insert into public.suppliers(id, branch_id, name) values
  ('11111111-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'NCC Test');

insert into public.purchase_orders(id, branch_id, supplier_id, status, created_by) values
  ('11111111-4444-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '11111111-3333-0000-0000-000000000002', 'ordered', '10000000-0000-0000-0000-0000000000b2');

insert into public.stocktakes(id, branch_id, status, created_by) values
  ('11111111-5555-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'pending_approval', '10000000-0000-0000-0000-0000000000b2');

insert into public.consents(id, user_id, version, purpose) values
  ('22222222-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', 'v1.0', 'employment_and_operations');

insert into public.data_requests(id, user_id, kind, reason, status) values
  ('22222222-1111-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', 'access', 'Xem ho so', 'pending');

insert into public.employment_contracts(id, user_id, branch_id, pay_type, base_rate_vnd, effective_from, created_by) values
  ('22222222-2222-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000c2', 'aaaaaaaa-0000-0000-0000-000000000002', 'monthly', 6000000, date '2026-01-01', '10000000-0000-0000-0000-0000000000a1');

-- ===== 1. Manager CN1 attempting cross-branch IDOR on CN2 RPCs =====
-- Transaction fixture uses an explicitly authorized workstation test account.
update public.profiles set permission_template='custom',custom_permissions='{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb where role='staff';
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-0000-0000-0000000000b1';
set request.jwt.claim.aal = 'aal2';

do $$ begin
  begin
    perform public.advance_order('cccccccc-0000-0000-0000-000000000002', 'void', 'IDOR');
    raise notice 'FAIL IDOR advance_order cross-branch';
  exception when others then raise notice 'PASS IDOR advance_order cross-branch blocked'; end;

  begin
    perform public.record_payment('cccccccc-0000-0000-0000-000000000002', 'cash', 35000, null, null);
    raise notice 'FAIL IDOR record_payment cross-branch';
  exception when others then raise notice 'PASS IDOR record_payment cross-branch blocked'; end;

  begin
    perform public.save_invoice_result('cccccccc-0000-0000-0000-000000000002', 'mock', 'INV-IDOR', 'LC-1', 'issued');
    raise notice 'FAIL IDOR save_invoice_result cross-branch';
  exception when others then raise notice 'PASS IDOR save_invoice_result cross-branch blocked'; end;

  begin
    perform public.close_cash_shift('dddddddd-0000-0000-0000-000000000002', 500000, 'IDOR');
    raise notice 'FAIL IDOR close_cash_shift cross-branch';
  exception when others then raise notice 'PASS IDOR close_cash_shift cross-branch blocked'; end;

  begin
    perform public.approve_cash_shift('dddddddd-0000-0000-0000-000000000002', 'IDOR');
    raise notice 'FAIL IDOR approve_cash_shift cross-branch';
  exception when others then raise notice 'PASS IDOR approve_cash_shift cross-branch blocked'; end;

  begin
    perform public.review_device_change('eeeeeeee-0000-0000-0000-000000000002', true, 'IDOR');
    raise notice 'FAIL IDOR review_device_change cross-branch';
  exception when others then raise notice 'PASS IDOR review_device_change cross-branch blocked'; end;

  begin
    perform public.review_attendance_correction('eeeeeeee-2222-0000-0000-000000000002', true, 'IDOR');
    raise notice 'FAIL IDOR review_attendance_correction cross-branch';
  exception when others then raise notice 'PASS IDOR review_attendance_correction cross-branch blocked'; end;

  begin
    perform public.resolve_alert('eeeeeeee-3333-0000-0000-000000000002', 'IDOR');
    raise notice 'FAIL IDOR resolve_alert cross-branch';
  exception when others then raise notice 'PASS IDOR resolve_alert cross-branch blocked'; end;

  begin
    perform public.set_attendance_day_schedule('10000000-0000-0000-0000-0000000000c2', date '2026-12-18', timestamptz '2026-12-18 01:00:00+00', timestamptz '2026-12-18 05:00:00+00');
    raise notice 'FAIL IDOR set_attendance_day_schedule cross-branch';
  exception when others then raise notice 'PASS IDOR set_attendance_day_schedule cross-branch blocked'; end;

  begin
    perform public.cancel_shift('ffffffff-0000-0000-0000-000000000002');
    raise notice 'FAIL IDOR cancel_shift cross-branch';
  exception when others then raise notice 'PASS IDOR cancel_shift cross-branch blocked'; end;

  begin
    perform public.delete_draft_shift('ffffffff-0000-0000-0000-000000000002');
    raise notice 'FAIL IDOR delete_draft_shift cross-branch';
  exception when others then raise notice 'PASS IDOR delete_draft_shift cross-branch blocked'; end;

  begin
    perform public.review_leave_request('ffffffff-1111-0000-0000-000000000002', true, 'IDOR');
    raise notice 'FAIL IDOR review_leave_request cross-branch';
  exception when others then raise notice 'PASS IDOR review_leave_request cross-branch blocked'; end;

  begin
    perform public.receive_goods('11111111-4444-0000-0000-000000000002', '[]'::jsonb, 'IDOR');
    raise notice 'FAIL IDOR receive_goods cross-branch';
  exception when others then raise notice 'PASS IDOR receive_goods cross-branch blocked'; end;

  begin
    perform public.approve_stocktake('11111111-5555-0000-0000-000000000002', true, 'IDOR');
    raise notice 'FAIL IDOR approve_stocktake cross-branch';
  exception when others then raise notice 'PASS IDOR approve_stocktake cross-branch blocked'; end;

  begin
    perform public.record_waste('11111111-2222-0000-0000-000000000002', 10, 'IDOR', 'aaaaaaaa-0000-0000-0000-000000000002');
    raise notice 'FAIL IDOR record_waste cross-branch';
  exception when others then raise notice 'PASS IDOR record_waste cross-branch blocked'; end;

  begin
    perform public.transfer('aaaaaaaa-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-2222-0000-0000-000000000002', 10, 'IDOR');
    raise notice 'FAIL IDOR transfer cross-branch';
  exception when others then raise notice 'PASS IDOR transfer cross-branch blocked'; end;

  begin
    perform public.admin_revoke_user_sessions('10000000-0000-0000-0000-0000000000c2');
    raise notice 'FAIL IDOR manager called admin_revoke_user_sessions';
  exception when insufficient_privilege then raise notice 'PASS IDOR admin_revoke_user_sessions denied to authenticated'; end;
  begin
    perform * from public.report_revenue_daily(date '2026-01-01', date '2026-12-31', 'aaaaaaaa-0000-0000-0000-000000000002');
    raise notice 'FAIL IDOR manager CN1 report_revenue_daily allowed CN2';
  exception when others then raise notice 'PASS IDOR manager CN1 report_revenue_daily blocked for CN2'; end;
end $$;

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' IDOR manager CN1 cannot read CN2 employment_contracts'
  from public.employment_contracts
 where id = '22222222-2222-0000-0000-000000000002';

-- ===== 2. Staff CN1 attempting cross-user IDOR on Staff CN2 records =====
reset role;
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-0000-0000-0000000000c1';
set request.jwt.claim.aal = 'aal1';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' IDOR staff CN1 cannot read Staff CN2 consent by id'
  from public.consents
 where id = '22222222-0000-0000-0000-000000000002';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' IDOR staff CN1 cannot read Staff CN2 data_request by id'
  from public.data_requests
 where id = '22222222-1111-0000-0000-000000000002';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' IDOR staff CN1 cannot read Staff CN2 employment_contract by id'
  from public.employment_contracts
 where id = '22222222-2222-0000-0000-000000000002';

do $$ begin
  begin
    insert into public.data_requests(user_id, kind, reason)
    values ('10000000-0000-0000-0000-0000000000c2', 'delete', 'IDOR impersonation');
    raise notice 'FAIL IDOR staff inserted data_request for another user';
  exception when insufficient_privilege then raise notice 'PASS IDOR staff cannot insert data_request for another user'; end;

  begin
    perform public.cancel_leave_request('ffffffff-1111-0000-0000-000000000002');
    raise notice 'FAIL IDOR staff cancelled another user leave_request';
  exception when others then raise notice 'PASS IDOR staff cannot cancel another user leave_request'; end;
end $$;

reset role;
