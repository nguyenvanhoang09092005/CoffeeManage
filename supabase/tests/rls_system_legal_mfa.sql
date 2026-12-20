-- @expect-pass: 34
-- Kiểm thử RLS cho migration 0002: legal_params, consents, data_requests, idempotency_keys và app.require_aal2().
\set ON_ERROR_STOP off
set client_min_messages = notice;

-- Dữ liệu mẫu
insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000a2'),
 ('00000000-0000-0000-0000-0000000000b1'),
 ('00000000-0000-0000-0000-0000000000c1'),
 ('00000000-0000-0000-0000-0000000000d1')
on conflict (id) do nothing;

insert into public.branches(id, name) values
 ('11111111-1111-1111-1111-111111111111','CN1'),
 ('22222222-2222-2222-2222-222222222222','CN2')
on conflict (id) do nothing;

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'admin',   'Admin', true),
 ('00000000-0000-0000-0000-0000000000a2', '22222222-2222-2222-2222-222222222222', 'admin',   'Backup Admin', true),
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1', true),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff CN1', true),
 ('00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'staff',   'Staff CN2', true)
on conflict (id) do update set is_active = excluded.is_active, role = excluded.role, branch_id = excluded.branch_id;

-- ===== 1. Kiểm tra dữ liệu seed legal_params (NĐ 293/2025, NĐ 399/2026 & placeholders) =====
select case when count(*) = 1 and bool_and(
  (value->>'region_1')::int = 5310000 and
  (value->>'region_2')::int = 4730000 and
  (value->>'region_3')::int = 4140000 and
  (value->>'region_4')::int = 3700000 and
  needs_verification = false
) then 'PASS' else 'FAIL' end || ' seed lương tối thiểu tháng 2026 đúng NĐ 293/2025/NĐ-CP'
from public.legal_params
where key = 'min_wage_monthly' and effective_from = date '2026-01-01';

select case when count(*) = 1 and bool_and(
  (value->>'region_1')::int = 25500 and
  (value->>'region_2')::int = 22700 and
  (value->>'region_3')::int = 19900 and
  (value->>'region_4')::int = 17800 and
  needs_verification = false
) then 'PASS' else 'FAIL' end || ' seed lương tối thiểu giờ 2026 đúng NĐ 293/2025/NĐ-CP'
from public.legal_params
where key = 'min_wage_hourly' and effective_from = date '2026-01-01';

select case when count(*) = 1 and bool_and(
  (value->>'region_1')::int = 5700000 and
  (value->>'region_2')::int = 5080000 and
  (value->>'region_3')::int = 4450000 and
  (value->>'region_4')::int = 4040000 and
  needs_verification = true
) then 'PASS' else 'FAIL' end || ' seed lương tối thiểu tháng 2027 đúng NĐ 399/2026 (needs_verification=true chờ kế toán xác nhận)'
from public.legal_params
where key = 'min_wage_monthly' and effective_from = date '2027-01-01';

select case when count(*) = 5 and bool_and(needs_verification = true) then 'PASS' else 'FAIL' end || ' tham số luật khác (BHXH H1/H2, thuế TNCN, OT, retention) đều đánh dấu needs_verification=true'
from public.legal_params
where key in ('bhxh_rates', 'pit_rules', 'overtime_rules', 'retention_policy');

-- ===== 2. Kiểm tra anon bị chặn toàn bộ 4 bảng mới =====
set role anon;
do $$ begin
  begin perform 1 from public.legal_params; raise notice 'FAIL anon đọc legal_params';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc legal_params'; end;
  begin perform 1 from public.consents; raise notice 'FAIL anon đọc consents';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc consents'; end;
  begin perform 1 from public.data_requests; raise notice 'FAIL anon đọc data_requests';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc data_requests'; end;
  begin perform 1 from public.idempotency_keys; raise notice 'FAIL anon đọc idempotency_keys';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc idempotency_keys'; end;
end $$;
reset role;

-- ===== 3. Kiểm tra app.require_aal2() =====
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal1';
select case when app.require_aal2() = false then 'PASS' else 'FAIL' end || ' app.require_aal2() trả false khi aal1';

set request.jwt.claim.aal = 'aal2';
select case when app.require_aal2() = true then 'PASS' else 'FAIL' end || ' app.require_aal2() trả true khi admin active có aal2';

-- ===== 4. Kiểm tra policy mẫu legal_params với aal2 =====
-- Admin thiếu aal2 không được ghi legal_params
set request.jwt.claim.aal = 'aal1';
do $$ begin
  begin
    insert into public.legal_params(key, value, effective_from, needs_verification)
    values ('test_param_aal1', '{}'::jsonb, date '2026-06-01', true);
    raise notice 'FAIL admin aal1 ghi được legal_params';
  exception when insufficient_privilege then raise notice 'PASS chặn admin thiếu aal2 ghi legal_params'; end;
end $$;

-- Admin có aal2 ghi & cập nhật được legal_params, có audit, không xóa được
set request.jwt.claim.aal = 'aal2';
insert into public.legal_params(key, value, effective_from, source_url, needs_verification)
values ('test_param_aal2', '{"ok": true}'::jsonb, date '2026-06-01', 'https://example.com', true);
update public.legal_params set needs_verification = false where key = 'test_param_aal2';

select case when count(*) = 1 and bool_and(needs_verification = false) then 'PASS' else 'FAIL' end || ' admin aal2 ghi và sửa được legal_params'
from public.legal_params where key = 'test_param_aal2';

select case when count(*) >= 2 then 'PASS' else 'FAIL' end || ' legal_params ghi audit_log khi thêm/sửa'
from public.audit_log where entity = 'legal_params';

do $$ begin
  begin delete from public.legal_params where key = 'test_param_aal2';
    raise notice 'FAIL admin xóa được legal_params';
  exception when insufficient_privilege then raise notice 'PASS chặn xóa legal_params'; end;
end $$;

-- ===== 5. Staff & Manager đối với legal_params, consents, data_requests, idempotency_keys =====
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
set request.jwt.claim.aal = 'aal2';

select case when count(*) > 0 then 'PASS' else 'FAIL' end || ' staff đọc được legal_params' from public.legal_params;

do $$ begin
  begin
    insert into public.legal_params(key, value, effective_from, needs_verification)
    values ('staff_hack', '{}'::jsonb, date '2026-06-01', true);
    raise notice 'FAIL staff ghi được legal_params';
  exception when insufficient_privilege then raise notice 'PASS chặn staff ghi legal_params'; end;
end $$;

-- Staff tạo consent của mình được, không tạo hộ người khác được, không sửa/xóa được
insert into public.consents(version, purpose) values ('v1.0', 'employment_and_operations');
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' staff tạo và thấy consent của mình' from public.consents;

do $$ begin
  begin
    insert into public.consents(user_id, version, purpose)
    values ('00000000-0000-0000-0000-0000000000d1', 'v1.0', 'employment_and_operations');
    raise notice 'FAIL staff tạo consent hộ người khác';
  exception when insufficient_privilege then raise notice 'PASS chặn staff tạo consent hộ người khác'; end;
  begin
    update public.consents set version = 'v9.9';
    raise notice 'FAIL staff sửa được consent';
  exception when insufficient_privilege then raise notice 'PASS consents bất biến với staff'; end;
end $$;

-- Staff tạo data_request của mình, không tự duyệt completed
insert into public.data_requests(id, kind, reason)
values ('55555555-5555-5555-5555-555555555555', 'access', 'Xem hồ sơ cá nhân');
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' staff tạo và đọc data_request của mình' from public.data_requests;

do $$ begin
  begin
    insert into public.data_requests(kind, status, reason)
    values ('delete', 'completed', 'tự duyệt');
    raise notice 'FAIL staff tạo data_request trạng thái completed';
  exception when insufficient_privilege then raise notice 'PASS chặn staff tự đặt trạng thái data_request'; end;
  begin
    update public.data_requests set status = 'completed' where id = '55555555-5555-5555-5555-555555555555';
    -- RLS UPDATE policy returns 0 updated rows for staff without raising; verify below
  end;
  begin
    perform 1 from public.idempotency_keys;
    raise notice 'FAIL staff truy cập được idempotency_keys';
  exception when insufficient_privilege then raise notice 'PASS chặn staff truy cập idempotency_keys'; end;
end $$;
select case when count(*) = 1 and bool_and(status = 'pending') then 'PASS' else 'FAIL' end || ' chặn staff tự duyệt data_request'
from public.data_requests where id = '55555555-5555-5555-5555-555555555555';

-- Staff CN2 và Manager CN1 không thấy consent & data_request của Staff CN1
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
set request.jwt.claim.aal = 'aal2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' staff CN2 không thấy consent của staff CN1' from public.consents;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' staff CN2 không thấy data_request của staff CN1' from public.data_requests;

reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
set request.jwt.claim.aal = 'aal2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' manager không thấy consent của staff khác' from public.consents;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' manager không thấy data_request của staff khác' from public.data_requests;

-- Admin với aal1 không xử lý được data_request; Admin với aal2 xử lý được
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal1';
update public.data_requests set status = 'completed', resolution_note = 'aal1 hack'
where id = '55555555-5555-5555-5555-555555555555';
set request.jwt.claim.aal = 'aal2';
select case when count(*) = 1 and bool_and(status = 'pending') then 'PASS' else 'FAIL' end || ' chặn admin aal1 cập nhật data_requests'
from public.data_requests where id = '55555555-5555-5555-5555-555555555555';

update public.data_requests
   set status = 'completed',
       resolution_note = 'Đã cung cấp bản sao dữ liệu',
       handled_by = auth.uid(),
       handled_at = now()
 where id = '55555555-5555-5555-5555-555555555555';
select case when count(*) = 1 and bool_and(status = 'completed') then 'PASS' else 'FAIL' end || ' admin aal2 xử lý được data_requests'
from public.data_requests where id = '55555555-5555-5555-5555-555555555555';
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' admin đọc được consents nhân viên' from public.consents;

-- Superuser không sửa được consents (append-only trigger)
reset role;
do $$ begin
  begin update public.consents set version = 'tampered'; raise notice 'FAIL consents sửa được bởi superuser';
  exception when raise_exception then raise notice 'PASS consents bất biến (append-only trigger)'; end;
end $$;

-- ===== 6. Tài khoản bị khóa (is_active = false) mất quyền ngay kể cả khi có aal2 =====
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal2';
select case when app.require_aal2() = false then 'PASS' else 'FAIL' end || ' tài khoản bị khóa có app.require_aal2() = false';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' tài khoản bị khóa đọc 0 dòng legal_params' from public.legal_params;
reset role;

-- ===== 7. Mọi bảng public đều bật RLS =====
select case when count(*) = 0 then 'PASS' else 'FAIL: ' || string_agg(relname, ',') end || ' mọi bảng public bật RLS (sau migration 0002)'
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
