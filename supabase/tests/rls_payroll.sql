-- @expect-pass: 38
-- Kiểm thử RLS, trigger khóa kỳ và phân quyền cho migration 0008_payroll.sql.
\set ON_ERROR_STOP off
set client_min_messages = notice;

-- Dữ liệu mẫu: 2 chi nhánh, 5 tài khoản (admin, manager CN1, manager CN2, staff A CN1, staff B CN1, staff C CN2)
insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000a2'),
 ('00000000-0000-0000-0000-0000000000b1'),
 ('00000000-0000-0000-0000-0000000000b2'),
 ('00000000-0000-0000-0000-0000000000c1'),
 ('00000000-0000-0000-0000-0000000000c2'),
 ('00000000-0000-0000-0000-0000000000d1')
on conflict (id) do nothing;

insert into public.branches(id, name, wage_region) values
 ('11111111-1111-1111-1111-111111111111', 'CN1', 1),
 ('22222222-2222-2222-2222-222222222222', 'CN2', 2)
on conflict (id) do update set wage_region = excluded.wage_region;

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'admin',   'Admin', true),
 ('00000000-0000-0000-0000-0000000000a2', '22222222-2222-2222-2222-222222222222', 'admin',   'Backup Admin', true),
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1', true),
 ('00000000-0000-0000-0000-0000000000b2', '22222222-2222-2222-2222-222222222222', 'manager', 'Manager CN2', true),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff A CN1', true),
 ('00000000-0000-0000-0000-0000000000c2', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff B CN1', true),
 ('00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'staff',   'Staff C CN2', true)
on conflict (id) do update set is_active = excluded.is_active, role = excluded.role, branch_id = excluded.branch_id;

-- ===== 1. Kiểm tra legal_params 2026–2027 đã điền kèm source_url =====
select case when count(*) = 2 and bool_and(
  source_url is not null and needs_verification = true
  and (value->'employee'->>'bhxh')::numeric = 0.08
) then 'PASS' else 'FAIL' end || ' legal_params bhxh_rates H1 & H2 2026 đã điền kèm source_url'
from public.legal_params where key = 'bhxh_rates' and effective_from in (date '2026-01-01', date '2026-07-01');

select case when count(*) = 1 and bool_and(
  source_url is not null and needs_verification = true
  and (value->>'personal_deduction_vnd')::int = 15500000
  and (value->>'dependent_deduction_vnd')::int = 6200000
  and jsonb_array_length(value->'brackets') = 5
) then 'PASS' else 'FAIL' end || ' legal_params pit_rules 2026 (15.5tr/6.2tr, 5 bậc) đã điền'
from public.legal_params where key = 'pit_rules' and effective_from = date '2026-01-01';

select case when count(*) = 1 and bool_and(
  source_url is not null and needs_verification = true
  and (value->>'weekday_ot_multiplier')::numeric = 1.5
  and (value->>'weekend_ot_multiplier')::numeric = 2.0
  and (value->>'holiday_ot_multiplier')::numeric = 3.0
  and (value->>'night_premium_rate')::numeric = 0.3
) then 'PASS' else 'FAIL' end || ' legal_params overtime_rules 2026 (150/200/300%, +30% đêm) đã điền'
from public.legal_params where key = 'overtime_rules' and effective_from = date '2026-01-01';

-- Tạo 1 ngày chấm công trong kỳ 2026-10 để kiểm tra tự khóa attendance_days khi lock kỳ lương
insert into public.attendance_days(id, user_id, branch_id, work_date, worked_minutes, status)
values ('72000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', date '2026-10-15', 480, 'complete');

-- Seed dữ liệu lương qua service_role (mô phỏng apps/api)
set role service_role;

insert into public.employment_contracts(
  id, user_id, branch_id, pay_type, base_rate_vnd, effective_from, created_by
) values
 ('70000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'hourly', 30000, date '2026-01-01', '00000000-0000-0000-0000-0000000000a1'),
 ('70000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c2', '11111111-1111-1111-1111-111111111111', 'monthly', 10000000, date '2026-01-01', '00000000-0000-0000-0000-0000000000a1'),
 ('70000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'hourly', 26000, date '2026-01-01', '00000000-0000-0000-0000-0000000000a1');

-- Chặn hợp đồng chồng ngày hiệu lực cho cùng 1 nhân viên
do $$ begin
  begin
    insert into public.employment_contracts(user_id, branch_id, pay_type, base_rate_vnd, effective_from)
    values ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'hourly', 32000, date '2026-06-01');
    raise notice 'FAIL cho phép hợp đồng chồng ngày hiệu lực';
  exception when exclusion_violation then
    raise notice 'PASS chặn hợp đồng chồng ngày hiệu lực bằng exclusion constraint';
  end;
end $$;

-- Kỳ 2026-10 (CN1): sẽ đi draft -> reviewed -> approved -> locked
-- Kỳ 2026-11 (CN1): đang draft
-- Kỳ 2026-10 (CN2): locked
insert into public.payroll_periods(id, branch_id, period_code, period_start, period_end, status, created_by) values
 ('71000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '2026-10', date '2026-10-01', date '2026-10-31', 'draft', '00000000-0000-0000-0000-0000000000a1'),
 ('71000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', '2026-11', date '2026-11-01', date '2026-11-30', 'draft', '00000000-0000-0000-0000-0000000000a1'),
 ('71000000-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', '2026-10', date '2026-10-01', date '2026-10-31', 'draft', '00000000-0000-0000-0000-0000000000a1');

insert into public.advances(id, period_id, branch_id, user_id, amount_vnd, reason, created_by) values
 ('73000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 500000, 'Ứng lương giữa tháng', '00000000-0000-0000-0000-0000000000a1');

insert into public.deductions(id, period_id, branch_id, user_id, kind, amount_vnd, reason, created_by) values
 ('74000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 'deduction', 100000, 'Khấu trừ đồng phục', '00000000-0000-0000-0000-0000000000a1');

insert into public.payslips(
  id, period_id, branch_id, user_id, contract_id, pay_type,
  worked_minutes, gross_vnd, advances_vnd, deductions_vnd, net_vnd
) values
 ('75000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', '70000000-0000-0000-0000-000000000001', 'hourly', 6000, 3000000, 500000, 100000, 2400000),
 ('75000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c2', '70000000-0000-0000-0000-000000000002', 'monthly', 12480, 10000000, 0, 0, 8950000),
 ('75000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', '70000000-0000-0000-0000-000000000001', 'hourly', 3000, 1500000, 0, 0, 1500000),
 ('75000000-0000-0000-0000-000000000004', '71000000-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-0000000000d1', '70000000-0000-0000-0000-000000000003', 'hourly', 4800, 2080000, 0, 0, 2080000);

insert into public.payslip_lines(id, payslip_id, period_id, user_id, kind, code, label, amount_vnd, source, sort_order) values
 ('76000000-0000-0000-0000-000000000001', '75000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'earning', 'BASE_PAY', 'Lương cơ bản', 3000000, 'contract', 1),
 ('76000000-0000-0000-0000-000000000002', '75000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c2', 'earning', 'BASE_PAY', 'Lương cơ bản', 10000000, 'contract', 1),
 ('76000000-0000-0000-0000-000000000003', '75000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', 'earning', 'BASE_PAY', 'Lương cơ bản nháp', 1500000, 'contract', 1),
 ('76000000-0000-0000-0000-000000000004', '75000000-0000-0000-0000-000000000004', '71000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000d1', 'earning', 'BASE_PAY', 'Lương cơ bản CN2', 2080000, 'contract', 1);

-- Chặn nhảy cóc trạng thái draft -> locked
do $$ begin
  begin
    update public.payroll_periods set status = 'locked' where id = '71000000-0000-0000-0000-000000000001';
    raise notice 'FAIL cho phép nhảy cóc draft -> locked';
  exception when raise_exception then
    raise notice 'PASS chặn nhảy cóc trạng thái draft -> locked';
  end;
end $$;

-- Chuyển đúng quy trình: draft -> reviewed -> approved -> locked cho 2026-10 (CN1 & CN2)
update public.payroll_periods set status = 'reviewed', reviewed_by = '00000000-0000-0000-0000-0000000000b1', reviewed_at = now() where id in ('71000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000003');
update public.payroll_periods set status = 'approved', approved_by = '00000000-0000-0000-0000-0000000000a1', approved_at = now() where id in ('71000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000003');
update public.payroll_periods set status = 'locked', locked_by = '00000000-0000-0000-0000-0000000000a1', locked_at = now() where id in ('71000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000003');

-- ===== 2. Kiểm tra trigger chặn sửa kỳ đã locked & tự khóa attendance_days =====
reset role;
select case when count(*) = 1 and bool_and(is_locked = true and locked_at is not null)
  then 'PASS' else 'FAIL' end || ' khóa kỳ lương tự khóa attendance_days cùng chi nhánh & khoảng ngày'
from public.attendance_days where id = '72000000-0000-0000-0000-000000000001';

set role service_role;

do $$ begin
  begin
    update public.payroll_periods set status = 'draft' where id = '71000000-0000-0000-0000-000000000001';
    raise notice 'FAIL mở khóa được payroll_periods đã locked';
  exception when raise_exception then raise notice 'PASS chặn sửa payroll_periods đã locked'; end;

  begin
    delete from public.payroll_periods where id = '71000000-0000-0000-0000-000000000001';
    raise notice 'FAIL xóa được payroll_periods đã locked';
  exception when raise_exception then raise notice 'PASS chặn xóa payroll_periods đã locked'; end;

  begin
    update public.payslips set net_vnd = 9999999 where id = '75000000-0000-0000-0000-000000000001';
    raise notice 'FAIL sửa được payslips kỳ đã locked';
  exception when raise_exception then raise notice 'PASS chặn sửa payslips kỳ đã locked'; end;

  begin
    update public.payslip_lines set amount_vnd = 9999999 where id = '76000000-0000-0000-0000-000000000001';
    raise notice 'FAIL sửa được payslip_lines kỳ đã locked';
  exception when raise_exception then raise notice 'PASS chặn sửa payslip_lines kỳ đã locked'; end;

  begin
    insert into public.advances(period_id, branch_id, user_id, amount_vnd, reason)
    values ('71000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 100000, 'thêm ứng vào kỳ locked');
    raise notice 'FAIL thêm được advances vào kỳ đã locked';
  exception when raise_exception then raise notice 'PASS chặn thêm advances vào kỳ đã locked'; end;

  begin
    update public.deductions set amount_vnd = 50000 where id = '74000000-0000-0000-0000-000000000001';
    raise notice 'FAIL sửa được deductions kỳ đã locked';
  exception when raise_exception then raise notice 'PASS chặn sửa deductions kỳ đã locked'; end;

  begin
    update public.employment_contracts set base_rate_vnd = 50000 where id = '70000000-0000-0000-0000-000000000001';
    raise notice 'FAIL sửa mức lương hợp đồng đã gắn với kỳ locked';
  exception when raise_exception then raise notice 'PASS chặn sửa mức lương hợp đồng đã gắn với kỳ locked'; end;
end $$;

-- Được phép đóng ngày kết thúc (effective_to >= kỳ locked) để ký hợp đồng mới kỳ sau
update public.employment_contracts
   set effective_to = date '2026-10-31'
 where id = '70000000-0000-0000-0000-000000000001';
insert into public.employment_contracts(
  id, user_id, branch_id, pay_type, base_rate_vnd, effective_from, created_by
) values (
  '70000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'hourly', 33000, date '2026-11-01', '00000000-0000-0000-0000-0000000000a1'
);
select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' đổi lương bằng hợp đồng mới theo ngày hiệu lực không ảnh hưởng kỳ cũ'
from public.employment_contracts where user_id = '00000000-0000-0000-0000-0000000000c1';

-- Audit log ghi nhận các thay đổi bảng lương
reset role;
select case when count(*) >= 6 then 'PASS' else 'FAIL' end || ' audit_log ghi nhận chuyển trạng thái và bảng lương'
from public.audit_log where entity in ('payroll_periods', 'employment_contracts', 'payslips', 'advances', 'deductions');

-- ===== 3. Anon bị chặn toàn bộ 6 bảng lương =====
set role anon;
do $$ begin
  begin perform 1 from public.employment_contracts; raise notice 'FAIL anon đọc employment_contracts';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc employment_contracts'; end;
  begin perform 1 from public.payroll_periods; raise notice 'FAIL anon đọc payroll_periods';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc payroll_periods'; end;
  begin perform 1 from public.payslips; raise notice 'FAIL anon đọc payslips';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc payslips'; end;
  begin perform 1 from public.payslip_lines; raise notice 'FAIL anon đọc payslip_lines';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc payslip_lines'; end;
  begin perform 1 from public.advances; raise notice 'FAIL anon đọc advances';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc advances'; end;
  begin perform 1 from public.deductions; raise notice 'FAIL anon đọc deductions';
  exception when insufficient_privilege then raise notice 'PASS anon bị chặn đọc deductions'; end;
end $$;
reset role;

-- ===== 4. Staff A (CN1): chỉ thấy phiếu lương LOCKED của mình, không thấy Staff B / CN2 / nháp, không ghi trực tiếp =====
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
set request.jwt.claim.aal = 'aal1';

select case when count(*) = 1 and bool_and(id = '75000000-0000-0000-0000-000000000001')
  then 'PASS' else 'FAIL' end || ' staff A chỉ thấy đúng 1 phiếu lương locked của mình (không thấy staff B hay kỳ draft)'
from public.payslips;

select case when count(*) = 1 and bool_and(payslip_id = '75000000-0000-0000-0000-000000000001')
  then 'PASS' else 'FAIL' end || ' staff A chỉ thấy payslip_lines phiếu locked của mình'
from public.payslip_lines;

select case when count(*) = 1 and bool_and(status = 'locked' and branch_id = '11111111-1111-1111-1111-111111111111')
  then 'PASS' else 'FAIL' end || ' staff A chỉ thấy kỳ lương locked chi nhánh mình'
from public.payroll_periods;

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' staff A không đọc trực tiếp employment_contracts/advances/deductions'
from (
  select id from public.employment_contracts
  union all select id from public.advances
  union all select id from public.deductions
) t;

do $$ begin
  begin
    insert into public.payslips(period_id, branch_id, user_id, pay_type)
    values ('71000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 'hourly');
    raise notice 'FAIL staff ghi trực tiếp payslips';
  exception when insufficient_privilege then raise notice 'PASS chặn staff ghi trực tiếp payslips (ghi qua API)'; end;
end $$;

-- ===== 5. Manager CN1: thấy kỳ lương chi nhánh mình (không có tiền), KHÔNG thấy bất kỳ số tiền lương nào =====
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
set request.jwt.claim.aal = 'aal2';

select case when count(*) = 2 and bool_and(branch_id = '11111111-1111-1111-1111-111111111111')
  then 'PASS' else 'FAIL' end || ' manager CN1 thấy 2 kỳ lương CN1 (không thấy CN2)'
from public.payroll_periods;

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' manager CN1 đọc 0 dòng payslips (không thấy số tiền lương)'
from public.payslips;

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' manager CN1 đọc 0 dòng payslip_lines'
from public.payslip_lines;

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' manager CN1 đọc 0 dòng employment_contracts, advances, deductions'
from (
  select id from public.employment_contracts
  union all select id from public.advances
  union all select id from public.deductions
) t;

-- Manager CN2 không thấy kỳ lương CN1
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
set request.jwt.claim.aal = 'aal2';

select case when count(*) = 1 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' manager CN2 chỉ thấy kỳ lương CN2'
from public.payroll_periods;

-- ===== 6. Admin: thiếu aal2 thấy 0 dòng; đủ aal2 thấy toàn bộ chi nhánh nhưng vẫn bị chặn ghi trực tiếp (ghi qua API) =====
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal1';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' admin thiếu aal2 không đọc được payslips'
from public.payslips;

set request.jwt.claim.aal = 'aal2';
select case when count(*) = 4 then 'PASS' else 'FAIL' end || ' admin có aal2 đọc được toàn bộ payslips mọi chi nhánh'
from public.payslips;

select case when count(*) = 4 then 'PASS' else 'FAIL' end || ' admin có aal2 đọc được toàn bộ employment_contracts'
from public.employment_contracts;

do $$ begin
  begin
    update public.payroll_periods set review_note = 'direct write' where id = '71000000-0000-0000-0000-000000000002';
    raise notice 'FAIL admin sửa trực tiếp payroll_periods qua SQL client';
  exception when insufficient_privilege then raise notice 'PASS chặn admin ghi trực tiếp payroll_periods (bắt buộc qua API)'; end;
end $$;

-- ===== 7. Tài khoản bị khóa (is_active = false) mất quyền đọc lương ngay lập tức =====
reset role;
update public.profiles set is_active = false where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' admin bị khóa (kể cả aal2) đọc 0 dòng payslips'
from public.payslips;

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' staff bị khóa đọc 0 dòng payslips của chính mình'
from public.payslips;

reset role;

-- ===== 8. Mọi bảng public đều bật RLS =====
select case when count(*) = 0 then 'PASS' else 'FAIL: ' || string_agg(relname, ',') end || ' mọi bảng public bật RLS (sau migration 0008)'
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
