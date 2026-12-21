-- @expect-pass: 42
-- Kiểm thử RLS & bảo mật cho migration 0003_p1_fixes.sql (mục 1–9).
-- Bao phủ 3 vai trò (admin/manager/staff) + chi nhánh khác (CN2) + tài khoản bị khóa + anon + service_role.
\set ON_ERROR_STOP off
set client_min_messages = notice;

-- Seed dữ liệu mẫu (superuser)
insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000b1'),
 ('00000000-0000-0000-0000-0000000000c1'),
 ('00000000-0000-0000-0000-0000000000d1'),
 ('00000000-0000-0000-0000-0000000000e1');

insert into public.branches(id, name) values
 ('11111111-1111-1111-1111-111111111111','CN1'),
 ('22222222-2222-2222-2222-222222222222','CN2');

insert into public.profiles(id, branch_id, role, full_name, phone, is_active, permission_template, custom_permissions) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'admin',   'Admin CN1',   '0900000001', true, 'custom', '{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb),
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1', '0900000002', true, 'custom', '{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff CN1',   '0900000003', true, 'custom', '{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb),
 ('00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'staff',   'Staff CN2',   '0900000004', true, 'custom', '{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb),
 ('00000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 'staff',   'Locked User', '0900000005', false, 'custom', '{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb);

insert into public.menu_items(id, branch_id, name, price_vnd) values
 ('33333333-3333-3333-3333-333333333333','11111111-1111-1111-1111-111111111111','Cà phê đen', 25000);

insert into public.consents(user_id, version, purpose, ip_address, user_agent) values
 ('00000000-0000-0000-0000-0000000000c1', 'v1.0', 'employment_and_operations', '203.0.113.10'::inet, 'api-server');

insert into public.data_requests(id, user_id, kind, reason) values
 ('55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-0000000000c1', 'access', 'Yêu cầu bản sao dữ liệu');

-- ===== Mục 1: audit_read, consents_read, data_requests_read yêu cầu admin + aal2 =====
-- This suite never operates a workstation; keep its historical profile audit fixtures unchanged.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' M1: admin aal1 đọc 0 dòng audit_log' from public.audit_log;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' M1: admin aal1 đọc 0 dòng consents người khác' from public.consents;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' M1: admin aal1 đọc 0 dòng data_requests người khác' from public.data_requests;

set request.jwt.claim.aal = 'aal2';
select case when count(*) > 0 then 'PASS' else 'FAIL' end || ' M1: admin aal2 đọc được audit_log' from public.audit_log;
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' M1: admin aal2 đọc được consents' from public.consents;
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' M1: admin aal2 đọc được data_requests' from public.data_requests;

-- Manager & Staff CN2 cũng không đọc được audit/consents/data_requests người khác
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
set request.jwt.claim.aal = 'aal2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' M1: manager aal2 không đọc được audit_log' from public.audit_log;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' M1: manager aal2 không đọc được consents staff' from public.consents;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' M1: manager aal2 không đọc được data_requests staff' from public.data_requests;

-- ===== Mục 2: profiles_read & profiles_update_self chặn tài khoản bị khóa =====
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
set request.jwt.claim.aal = 'aal2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' M2: tài khoản khóa đọc 0 dòng profiles' from public.profiles;
update public.profiles set full_name = 'Hacked Name', phone = '0999999999' where id = auth.uid();
reset role;
select case when count(*) = 1 and bool_and(full_name = 'Locked User' and phone = '0900000005')
  then 'PASS' else 'FAIL' end || ' M2: tài khoản khóa không sửa được hồ sơ của mình'
from public.profiles where id = '00000000-0000-0000-0000-0000000000e1';

-- Staff active vẫn sửa được tên/SĐT của mình
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set phone = '0911111111' where id = auth.uid();
select case when count(*) = 1 and bool_and(phone = '0911111111')
  then 'PASS' else 'FAIL' end || ' M2: staff active vẫn đọc và sửa được SĐT của mình'
from public.profiles where id = auth.uid();

-- ===== Mục 3: orders thu hẹp GRANT INSERT + check total_vnd >= 0 + trigger ép defaults =====
do $$ begin
  begin
    insert into public.orders(branch_id, total_vnd)
    values ('11111111-1111-1111-1111-111111111111', 999999);
    raise notice 'FAIL M3: client truyền được total_vnd khi insert orders';
  exception when insufficient_privilege then
    raise notice 'PASS M3: chặn client truyền total_vnd khi insert orders';
  end;
  begin
    insert into public.orders(branch_id, created_at)
    values ('11111111-1111-1111-1111-111111111111', timestamptz '2020-01-01T00:00:00Z');
    raise notice 'FAIL M3: client truyền được created_at khi insert orders';
  exception when insufficient_privilege then
    raise notice 'PASS M3: chặn client truyền created_at khi insert orders';
  end;
  begin
    insert into public.orders(branch_id, status)
    values ('11111111-1111-1111-1111-111111111111', 'paid');
    raise notice 'FAIL M3: client truyền được status khi insert orders';
  exception when insufficient_privilege then
    raise notice 'PASS M3: chặn client truyền status khi insert orders';
  end;
end $$;

-- Staff CN1 tạo đơn hợp lệ chỉ với (client_key, branch_id, table_label)
insert into public.orders(client_key, branch_id, table_label)
values ('44444444-4444-4444-4444-444444444441', '11111111-1111-1111-1111-111111111111', 'Bàn 1');
select case when count(*) = 1 and bool_and(total_vnd = 0 and status = 'open')
  then 'PASS' else 'FAIL' end || ' M3: staff tạo đơn hợp lệ với total_vnd=0 và status=open'
from public.orders where client_key = '44444444-4444-4444-4444-444444444441';

-- Superuser thử ghi total_vnd < 0 bị chặn bởi CHECK constraint; trigger ép total_vnd=0 & created_at=now()
reset role;
do $$ begin
  begin
    update public.orders set total_vnd = -100 where client_key = '44444444-4444-4444-4444-444444444441';
    raise notice 'FAIL M3: cho phép total_vnd âm';
  exception when check_violation then
    raise notice 'PASS M3: CHECK constraint chặn total_vnd âm';
  end;
end $$;

insert into public.orders(client_key, branch_id, created_by, total_vnd, created_at)
values ('44444444-4444-4444-4444-444444444442', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 50000, timestamptz '2020-01-01T00:00:00Z');
select case when count(*) = 1 and bool_and(total_vnd = 0 and created_at > now() - interval '1 minute')
  then 'PASS' else 'FAIL' end || ' M3: trigger BEFORE INSERT ép total_vnd=0 và created_at=now()'
from public.orders where client_key = '44444444-4444-4444-4444-444444444442';

-- ===== Mục 4: advance_order giữ quyền staff thu ngân ('paid' kèm payment hợp lệ), vẫn chặn 'void', chặn chi nhánh khác & khóa =====
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.open_cash_shift(500000);
insert into public.order_items(order_id, menu_item_id, qty)
values ((select id from public.orders where client_key = '44444444-4444-4444-4444-444444444441'), '33333333-3333-3333-3333-333333333333', 1);
reset role;
update public.orders set total_vnd = 25000
where client_key = '44444444-4444-4444-4444-444444444441';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.advance_order((select id from public.orders where client_key = '44444444-4444-4444-4444-444444444441'), 'sent');
select public.advance_order((select id from public.orders where client_key = '44444444-4444-4444-4444-444444444441'), 'preparing');
select public.advance_order((select id from public.orders where client_key = '44444444-4444-4444-4444-444444444441'), 'ready');
select public.advance_order((select id from public.orders where client_key = '44444444-4444-4444-4444-444444444441'), 'served');
select public.pay_and_complete_order(
  (select id from public.orders where client_key = '44444444-4444-4444-4444-444444444441'),
  'cash',
  25000,
  null,
  (select id from public.cash_shifts where branch_id = '11111111-1111-1111-1111-111111111111' and status = 'open')
);
select case when o.status = 'paid' and p.status = 'completed' and p.amount_vnd = 25000
  then 'PASS' else 'FAIL' end || ' M4: staff thu ngân chuyển được đơn từ open tới paid'
from public.orders o
join public.payments p on p.order_id = o.id
where o.client_key = '44444444-4444-4444-4444-444444444441';

-- Staff CN2 không advance được đơn CN1
reset role;
insert into public.orders(id, client_key, branch_id, created_by)
values ('44444444-4444-4444-4444-444444444449', '44444444-4444-4444-4444-444444444449', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin
  begin
    perform public.advance_order('44444444-4444-4444-4444-444444444449', 'sent');
    raise notice 'FAIL M4: staff CN2 chuyển được đơn CN1';
  exception when raise_exception then
    raise notice 'PASS M4: chặn staff CN2 chuyển đơn CN1';
  end;
end $$;

-- Tài khoản bị khóa không gọi được advance_order
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  begin
    perform public.advance_order('44444444-4444-4444-4444-444444444449', 'sent');
    raise notice 'FAIL M4: tài khoản khóa chuyển được đơn';
  exception when raise_exception then
    raise notice 'PASS M4: chặn tài khoản khóa gọi advance_order';
  end;
end $$;

-- Ghi chú hàm advance_order phản ánh đúng quyết định P1/P3
reset role;
select case when count(*) = 1 and bool_and(obj_description(p.oid, 'pg_proc') ilike '%payments%')
  then 'PASS' else 'FAIL' end || ' M4: comment hàm advance_order ghi rõ ràng buộc payments ở P3'
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'advance_order';

-- ===== Mục 5: consents thu hẹp GRANT INSERT (version, purpose) + trigger ép thời gian =====
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin
    insert into public.consents(version, purpose, accepted_at)
    values ('v2.0', 'employment_and_operations', timestamptz '2020-01-01T00:00:00Z');
    raise notice 'FAIL M5: client truyền được accepted_at khi insert consents';
  exception when insufficient_privilege then
    raise notice 'PASS M5: chặn client truyền accepted_at khi insert consents';
  end;
  begin
    insert into public.consents(version, purpose, ip_address, user_agent)
    values ('v2.0', 'employment_and_operations', '1.2.3.4'::inet, 'spoof');
    raise notice 'FAIL M5: client truyền được ip_address/user_agent khi insert consents';
  exception when insufficient_privilege then
    raise notice 'PASS M5: chặn client truyền ip_address/user_agent khi insert consents';
  end;
end $$;

insert into public.consents(version, purpose) values ('v2.0', 'employment_and_operations');
select case when count(*) = 1 and bool_and(accepted_at > now() - interval '1 minute' and ip_address is null)
  then 'PASS' else 'FAIL' end || ' M5: staff tạo consents hợp lệ chỉ với (version, purpose)'
from public.consents where version = 'v2.0';

-- Trigger ép accepted_at=now() kể cả khi ghi qua service_role (giữ ip_address/user_agent từ API)
reset role; set role service_role;
insert into public.consents(user_id, version, purpose, accepted_at, ip_address, user_agent)
values ('00000000-0000-0000-0000-0000000000d1', 'v2.1', 'employment_and_operations', timestamptz '2019-01-01T00:00:00Z', '198.51.100.7'::inet, 'api-proxy');
select case when count(*) = 1 and bool_and(accepted_at > now() - interval '1 minute' and ip_address = '198.51.100.7'::inet)
  then 'PASS' else 'FAIL' end || ' M5: service_role ghi ip_address/user_agent và trigger ép accepted_at=now()'
from public.consents where version = 'v2.1';

-- ===== Mục 6: data_requests chặn resolution_note khi insert + thu hẹp GRANT UPDATE + handled_by=auth.uid() =====
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin
    insert into public.data_requests(kind, reason, resolution_note)
    values ('export', 'Xin dữ liệu', 'tự ghi kết quả');
    raise notice 'FAIL M6: staff tự chèn resolution_note khi tạo data_request';
  exception when insufficient_privilege then
    raise notice 'PASS M6: chặn staff chèn resolution_note khi tạo data_request';
  end;
end $$;

-- Tài khoản khóa không tạo được data_request
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  begin
    insert into public.data_requests(kind, reason) values ('access', 'locked user');
    raise notice 'FAIL M6: tài khoản khóa tạo được data_request';
  exception when insufficient_privilege then
    raise notice 'PASS M6: chặn tài khoản khóa tạo data_request';
  end;
end $$;

-- Admin aal2 không được sửa reason/kind/user_id và không được đặt handled_by là người khác
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal2';
do $$ begin
  begin
    update public.data_requests set reason = 'bị sửa lén' where id = '55555555-5555-5555-5555-555555555555';
    raise notice 'FAIL M6: admin sửa được cột reason gốc của data_request';
  exception when insufficient_privilege then
    raise notice 'PASS M6: chặn admin sửa cột reason gốc của data_request';
  end;
  begin
    update public.data_requests
       set status = 'in_review', handled_by = '00000000-0000-0000-0000-0000000000b1'
     where id = '55555555-5555-5555-5555-555555555555';
    raise notice 'FAIL M6: admin gán handled_by cho người khác';
  exception when insufficient_privilege then
    raise notice 'PASS M6: chặn admin gán handled_by khác auth.uid()';
  end;
end $$;

-- Manager aal2 không cập nhật được data_request
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
set request.jwt.claim.aal = 'aal2';
update public.data_requests
   set status = 'completed', handled_by = auth.uid(), handled_at = now()
 where id = '55555555-5555-5555-5555-555555555555';
reset role;
select case when count(*) = 1 and bool_and(status = 'pending')
  then 'PASS' else 'FAIL' end || ' M6: manager aal2 không cập nhật được data_request'
from public.data_requests where id = '55555555-5555-5555-5555-555555555555';

-- ===== Mục 7: revoke execute trên app.user_role/user_branch/is_manager_up khỏi public & anon =====
select case when
  not has_function_privilege('anon', 'app.user_role()', 'EXECUTE') and
  not has_function_privilege('anon', 'app.user_branch()', 'EXECUTE') and
  not has_function_privilege('anon', 'app.is_manager_up()', 'EXECUTE') and
  has_function_privilege('authenticated', 'app.user_role()', 'EXECUTE') and
  has_function_privilege('authenticated', 'app.user_branch()', 'EXECUTE') and
  has_function_privilege('authenticated', 'app.is_manager_up()', 'EXECUTE')
then 'PASS' else 'FAIL' end || ' M7: revoke execute khỏi public/anon, giữ execute cho authenticated';

-- ===== Mục 8: trigger BEFORE UPDATE tự cập nhật updated_at cho legal_params & data_requests =====
update public.legal_params set updated_at = timestamptz '2020-01-01T00:00:00Z'
where key = 'bhxh_rates' and effective_from = date '2026-01-01';
-- lưu ý: dòng trên chính nó bị trigger đặt now() nếu trigger đã có! Test đúng bằng so sánh trực tiếp:
select case when count(*) = 1 and bool_and(updated_at > now() - interval '1 minute')
  then 'PASS' else 'FAIL' end || ' M8: trigger tự cập nhật updated_at cho legal_params'
from public.legal_params where key = 'bhxh_rates' and effective_from = date '2026-01-01';

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal2';
update public.data_requests
   set status = 'in_review', handled_by = auth.uid(), handled_at = now(), updated_at = timestamptz '2020-01-01T00:00:00Z'
 where id = '55555555-5555-5555-5555-555555555555';
select case when count(*) = 1 and bool_and(updated_at > now() - interval '1 minute')
  then 'PASS' else 'FAIL' end || ' M8: trigger tự cập nhật updated_at cho data_requests'
from public.data_requests where id = '55555555-5555-5555-5555-555555555555';

-- ===== Mục 9: app.audit() ẩn PII (phone, full_name) trên profiles và ghi source='service' cho service_role =====
reset role;
select case when count(*) > 0 and bool_and(
  coalesce(new_data->>'phone', '[redacted]') = '[redacted]' and
  coalesce(new_data->>'full_name', '[redacted]') = '[redacted]' and
  coalesce(old_data->>'phone', '[redacted]') = '[redacted]' and
  coalesce(old_data->>'full_name', '[redacted]') = '[redacted]'
) then 'PASS' else 'FAIL' end || ' M9: audit_log ẩn phone và full_name thành [redacted] cho bảng profiles'
from public.audit_log where entity = 'profiles';

set role service_role;
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000000d1';
reset role;
select case when count(*) >= 1 and bool_and(
  source = 'service' and
  new_data->>'phone' = '[redacted]' and
  new_data->>'full_name' = '[redacted]' and
  new_data->>'role' = 'manager'
) then 'PASS' else 'FAIL' end || ' M9: thao tác qua service_role ghi source=service và ẩn PII'
from public.audit_log
where entity = 'profiles' and entity_id = '00000000-0000-0000-0000-0000000000d1' and action = 'UPDATE';

-- Kiểm tra user update ghi source='user'
select case when count(*) >= 1 and bool_and(source = 'user' and actor = '00000000-0000-0000-0000-0000000000c1')
  then 'PASS' else 'FAIL' end || ' M9: thao tác từ authenticated ghi source=user và đúng actor'
from public.audit_log
where entity = 'profiles' and entity_id = '00000000-0000-0000-0000-0000000000c1' and action = 'UPDATE';

-- Kiểm tra anon bị chặn trên bảng 0001
set role anon;
do $$ begin
  begin perform 1 from public.profiles; raise notice 'FAIL anon đọc profiles';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc profiles'; end;
  begin perform 1 from public.orders; raise notice 'FAIL anon đọc orders';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc orders'; end;
  begin perform 1 from public.audit_log; raise notice 'FAIL anon đọc audit_log';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc audit_log'; end;
end $$;
reset role;

-- Kiểm tra admin_revoke_user_sessions chỉ cấp cho service_role
select case when
  not has_function_privilege('anon', 'public.admin_revoke_user_sessions(uuid)', 'EXECUTE') and
  not has_function_privilege('authenticated', 'public.admin_revoke_user_sessions(uuid)', 'EXECUTE') and
  has_function_privilege('service_role', 'public.admin_revoke_user_sessions(uuid)', 'EXECUTE')
then 'PASS' else 'FAIL' end || ' M10: admin_revoke_user_sessions chỉ cho service_role thực thi';

-- Mọi bảng public vẫn bật RLS
select case when count(*) = 0 then 'PASS' else 'FAIL: ' || string_agg(relname, ',') end || ' mọi bảng public bật RLS (sau 0003)'
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
