-- @expect-pass: 35
-- Kiểm thử RLS, phân quyền 3 vai trò, chi nhánh khác, tài khoản khóa,
-- làm mới báo cáo khi đóng ca và đối chiếu tổng báo cáo = tổng payments = tổng hóa đơn cho 0009_reports.sql.
\set ON_ERROR_STOP off
set client_min_messages = notice;

-- Dữ liệu mẫu: 2 chi nhánh, 5 tài khoản (admin, manager CN1, manager CN2, staff CN1, manager CN1 bị khóa)
insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000b1'),
 ('00000000-0000-0000-0000-0000000000b2'),
 ('00000000-0000-0000-0000-0000000000c1'),
 ('00000000-0000-0000-0000-0000000000e1')
on conflict (id) do nothing;

insert into public.branches(id, name, wage_region) values
 ('11111111-1111-1111-1111-111111111111', 'CN1', 1),
 ('22222222-2222-2222-2222-222222222222', 'CN2', 2)
on conflict (id) do update set wage_region = excluded.wage_region;

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'admin',   'Admin', true),
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1', true),
 ('00000000-0000-0000-0000-0000000000b2', '22222222-2222-2222-2222-222222222222', 'manager', 'Manager CN2', true),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff CN1', true),
 ('00000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 'manager', 'Locked Manager', false)
on conflict (id) do update set is_active = excluded.is_active, role = excluded.role, branch_id = excluded.branch_id;

-- ===== 1. Kiểm tra mọi bảng mới trong public đều bật RLS =====
select case when count(*) = 1 and bool_and(c.relrowsecurity) then 'PASS' else 'FAIL' end
  || ' report_refresh_log bật RLS'
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'report_refresh_log';

-- ===== 2. Seed dữ liệu nghiệp vụ cho 2 chi nhánh =====
set role service_role;

-- Danh mục & món cho CN1 và CN2
insert into public.menu_categories(id, branch_id, name, sort_order) values
 ('81000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Cà phê', 1),
 ('81000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Trà', 2),
 ('81000000-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'Cà phê', 1);

insert into public.menu_items(id, branch_id, name, category_id, price_vnd, is_active) values
 ('82000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Bạc xỉu', '81000000-0000-0000-0000-000000000001', 35000, true),
 ('82000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Trà đào', '81000000-0000-0000-0000-000000000002', 45000, true),
 ('82000000-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'Americano', '81000000-0000-0000-0000-000000000003', 40000, true);

-- Nguyên liệu & bút toán giá vốn / hao hụt / kiểm kê cho CN1
insert into public.inventory_items(id, branch_id, name, base_unit, min_qty) values
 ('83000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Hạt cà phê', 'g', 1000);

insert into public.stock_movements(branch_id, item_id, movement_type, qty_delta, unit_cost_vnd, total_cost_vnd, created_by, created_at) values
 ('11111111-1111-1111-1111-111111111111', '83000000-0000-0000-0000-000000000001', 'out_sale', -100, 300, 30000, '00000000-0000-0000-0000-0000000000b1', timestamptz '2026-11-10 03:00:00+00'),
 ('11111111-1111-1111-1111-111111111111', '83000000-0000-0000-0000-000000000001', 'waste', -20, 300, 6000, '00000000-0000-0000-0000-0000000000b1', timestamptz '2026-11-10 04:00:00+00');

insert into public.stocktakes(id, branch_id, status, variance_value_vnd, created_by, approved_by, approved_at) values
 ('84000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'approved', 15000, '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1', timestamptz '2026-11-10 10:00:00+00');

insert into public.stocktake_lines(stocktake_id, item_id, expected_qty, counted_qty, variance_qty, unit_cost_vnd, variance_value_vnd) values
 ('84000000-0000-0000-0000-000000000001', '83000000-0000-0000-0000-000000000001', 500, 450, -50, 300, -15000);

-- Chấm công CN1 và CN2
insert into public.attendance_days(user_id, branch_id, work_date, worked_minutes, late_minutes, early_leave_minutes, ot_minutes, night_minutes, missing_punch_out, status) values
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', date '2026-11-10', 480, 10, 0, 60, 0, false, 'complete'),
 ('00000000-0000-0000-0000-0000000000b2', '22222222-2222-2222-2222-222222222222', date '2026-11-10', 480, 0, 5, 0, 30, true, 'incomplete');

-- Kỳ lương approved cho CN1
insert into public.payroll_periods(id, branch_id, period_code, period_start, period_end, status, created_by) values
 ('85000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '2026-11', date '2026-11-01', date '2026-11-30', 'approved', '00000000-0000-0000-0000-0000000000a1');

insert into public.payslips(period_id, branch_id, user_id, pay_type, worked_minutes, gross_vnd, insurance_employer_vnd, net_vnd) values
 ('85000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 'hourly', 480, 30000, 5000, 26850);

-- Đơn hàng, thanh toán & hóa đơn cho CN1 (2 đơn paid: 70.000đ cash + 45.000đ vietqr = 115.000đ; 1 đơn void/refunded không tính)
-- và CN2 (1 đơn paid: 80.000đ cash)
insert into public.orders(id, branch_id, status, created_by, created_at) values
 ('86000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'paid', '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 02:30:00+00'),
 ('86000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'paid', '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 03:15:00+00'),
 ('86000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'void', '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 04:00:00+00'),
 ('86000000-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'paid', '00000000-0000-0000-0000-0000000000b2', timestamptz '2026-11-10 05:00:00+00');

insert into public.order_items(order_id, menu_item_id, qty) values
 ('86000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', 2), -- 70.000
 ('86000000-0000-0000-0000-000000000002', '82000000-0000-0000-0000-000000000002', 1), -- 45.000
 ('86000000-0000-0000-0000-000000000003', '82000000-0000-0000-0000-000000000001', 1), -- 35.000 (void)
 ('86000000-0000-0000-0000-000000000004', '82000000-0000-0000-0000-000000000003', 2); -- 80.000

insert into public.payments(order_id, branch_id, method, amount_vnd, cash_tendered_vnd, change_vnd, status, paid_by, paid_at) values
 ('86000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'cash',   70000, 100000, 30000, 'completed', '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 02:35:00+00'),
 ('86000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'vietqr', 45000, null,   0,     'completed', '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 03:20:00+00'),
 ('86000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'cash',   35000, 50000,  15000, 'refunded',  '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 04:05:00+00'),
 ('86000000-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'cash',   80000, 100000, 20000, 'completed', '00000000-0000-0000-0000-0000000000b2', timestamptz '2026-11-10 05:05:00+00');

insert into public.invoices(order_id, branch_id, provider, invoice_number, lookup_code, status, total_vnd, issued_by, issued_at) values
 ('86000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'mock', 'MOCK-1', 'TC-1', 'issued',    70000, '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 02:35:05+00'),
 ('86000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'mock', 'MOCK-2', 'TC-2', 'issued',    45000, '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 03:20:05+00'),
 ('86000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'mock', 'MOCK-3', 'TC-3', 'cancelled', 35000, '00000000-0000-0000-0000-0000000000c1', timestamptz '2026-11-10 04:05:05+00'),
 ('86000000-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'mock', 'MOCK-4', 'TC-4', 'issued',    80000, '00000000-0000-0000-0000-0000000000b2', timestamptz '2026-11-10 05:05:05+00');

-- Mở 1 ca két CN1 để test đóng ca tự động refresh materialized views
insert into public.cash_shifts(id, branch_id, opened_by, opening_float_vnd, status) values
 ('87000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', 500000, 'open');

reset role;

-- ===== 2b. Anon bị chặn đọc report_refresh_log và gọi RPC báo cáo =====
set role anon;
do $$ begin
  begin
    perform 1 from public.report_refresh_log;
    raise notice 'FAIL anon đọc được report_refresh_log';
  exception when insufficient_privilege then
    raise notice 'PASS anon bị chặn đọc report_refresh_log';
  end;
  begin
    perform * from public.report_revenue_daily(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL anon gọi được report_revenue_daily';
  exception when insufficient_privilege then
    raise notice 'PASS anon bị chặn gọi report_revenue_daily';
  end;
end $$;
reset role;

-- ===== 3. Đóng ca két CN1 tự động refresh báo cáo và ghi report_refresh_log =====
update public.profiles set permission_template='custom',custom_permissions='{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb where role='staff';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

select case when status = 'closed' then 'PASS' else 'FAIL' end || ' staff đóng ca két thành công'
from public.close_cash_shift('87000000-0000-0000-0000-000000000001', 500000, 'Đóng ca');

-- ===== 4. Staff KHÔNG được truy cập bất kỳ báo cáo hay report_refresh_log nào =====
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' staff không đọc được report_refresh_log'
from public.report_refresh_log;

do $$ begin
  begin
    perform * from reporting.mv_revenue_daily;
    raise notice 'FAIL staff đọc thẳng được reporting.mv_revenue_daily';
  exception when insufficient_privilege then
    raise notice 'PASS staff bị chặn đọc thẳng reporting.mv_revenue_daily';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_revenue_daily(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL staff gọi được report_revenue_daily';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_revenue_daily';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_revenue_hourly(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL staff gọi được report_revenue_hourly';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_revenue_hourly';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_revenue_by_category(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL staff gọi được report_revenue_by_category';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_revenue_by_category';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_top_items(date '2026-11-01', date '2026-11-30', null, 10);
    raise notice 'FAIL staff gọi được report_top_items';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_top_items';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_cogs_margin(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL staff gọi được report_cogs_margin';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_cogs_margin';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_labor_cost(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL staff gọi được report_labor_cost';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_labor_cost';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_inventory_variance(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL staff gọi được report_inventory_variance';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_inventory_variance';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_attendance_summary(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL staff gọi được report_attendance_summary';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_attendance_summary';
  end;
end $$;

do $$ begin
  begin
    perform * from public.report_reconciliation(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL staff gọi được report_reconciliation';
  exception when others then
    raise notice 'PASS staff bị chặn gọi report_reconciliation';
  end;
end $$;

do $$ begin
  begin
    perform public.refresh_report_views();
    raise notice 'FAIL staff gọi được refresh_report_views';
  exception when others then
    raise notice 'PASS staff bị chặn gọi refresh_report_views';
  end;
end $$;

-- ===== 5. Tài khoản bị khóa (is_active = false) bị chặn hoàn toàn =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' tài khoản khóa không đọc được report_refresh_log'
from public.report_refresh_log;

do $$ begin
  begin
    perform * from public.report_revenue_daily(date '2026-11-01', date '2026-11-30', null);
    raise notice 'FAIL tài khoản khóa gọi được report_revenue_daily';
  exception when others then
    raise notice 'PASS tài khoản khóa bị chặn gọi report_revenue_daily';
  end;
end $$;

-- ===== 6. Manager CN1 chỉ xem được CN1, bị chặn khi truyền branch_id CN2 =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

select case when count(*) >= 1 and bool_and(trigger_source = 'cash_shift_close' and branch_id = '11111111-1111-1111-1111-111111111111')
  then 'PASS' else 'FAIL' end || ' manager CN1 thấy log tự refresh khi đóng ca CN1'
from public.report_refresh_log;

select case when count(*) = 2 and sum(revenue_vnd) = 115000 and bool_and(branch_id = '11111111-1111-1111-1111-111111111111')
  then 'PASS' else 'FAIL' end || ' manager CN1 thấy đúng doanh thu CN1 (115.000đ, không thấy CN2)'
from public.report_revenue_daily(date '2026-11-01', date '2026-11-30', null);

do $$ begin
  begin
    perform * from public.report_revenue_daily(date '2026-11-01', date '2026-11-30', '22222222-2222-2222-2222-222222222222');
    raise notice 'FAIL manager CN1 đọc được báo cáo CN2';
  exception when others then
    raise notice 'PASS manager CN1 bị chặn đọc báo cáo CN2';
  end;
end $$;

select case when count(*) = 2 and sum(revenue_vnd) = 115000 then 'PASS' else 'FAIL' end
  || ' manager CN1 thấy đúng doanh thu theo giờ (09h & 10h VN)'
from public.report_revenue_hourly(date '2026-11-01', date '2026-11-30', null);

select case when count(*) = 2 and sum(revenue_vnd) = 115000 then 'PASS' else 'FAIL' end
  || ' manager CN1 thấy đúng doanh thu theo nhóm món'
from public.report_revenue_by_category(date '2026-11-01', date '2026-11-30', null);

select case when count(*) = 2 and (array_agg(menu_item_name order by revenue_vnd desc))[1] = 'Bạc xỉu'
  then 'PASS' else 'FAIL' end || ' manager CN1 thấy đúng top món bán chạy (Bạc xỉu đứng đầu)'
from public.report_top_items(date '2026-11-01', date '2026-11-30', null, 5);

select case when count(*) = 1 and bool_and(revenue_vnd = 115000 and cogs_vnd = 30000 and gross_profit_vnd = 85000)
  then 'PASS' else 'FAIL' end || ' manager CN1 thấy đúng giá vốn 30.000đ và lợi nhuận gộp 85.000đ'
from public.report_cogs_margin(date '2026-11-01', date '2026-11-30', null);

select case when count(*) = 1 and bool_and(labor_cost_vnd is null and labor_cost_bps = 3043)
  then 'PASS' else 'FAIL' end || ' manager CN1 chỉ thấy % chi phí nhân công (30.43%), ẩn số tiền lương'
from public.report_labor_cost(date '2026-11-01', date '2026-11-30', null);

select case when count(*) = 1 and bool_and(abs_variance_vnd = 15000 and waste_cost_vnd = 6000)
  then 'PASS' else 'FAIL' end || ' manager CN1 thấy đúng chênh lệch kiểm kê 15.000đ & hao hụt 6.000đ'
from public.report_inventory_variance(date '2026-11-01', date '2026-11-30', null);

select case when count(*) = 1 and bool_and(staff_count = 1 and total_worked_minutes = 480 and late_count = 1 and total_ot_minutes = 60)
  then 'PASS' else 'FAIL' end || ' manager CN1 thấy đúng tổng hợp chuyên cần CN1'
from public.report_attendance_summary(date '2026-11-01', date '2026-11-30', null);

-- ===== 7. Manager CN2 chỉ thấy CN2, không thấy log đóng ca CN1 =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' manager CN2 không thấy report_refresh_log của CN1'
from public.report_refresh_log;

select case when count(*) = 1 and sum(revenue_vnd) = 80000 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' manager CN2 chỉ thấy doanh thu CN2 (80.000đ)'
from public.report_revenue_daily(date '2026-11-01', date '2026-11-30', null);

-- ===== 8. Admin xem toàn hệ thống, thấy số tiền lương tổng hợp & đối chiếu khớp 100% =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

select case when trigger_source = 'manual' then 'PASS' else 'FAIL' end || ' admin làm mới báo cáo thủ công thành công'
from public.refresh_report_views();

select case when count(*) = 3 and sum(revenue_vnd) = 195000 then 'PASS' else 'FAIL' end
  || ' admin xem tổng doanh thu cả 2 chi nhánh = 195.000đ'
from public.report_revenue_daily(date '2026-11-01', date '2026-11-30', null);

select case when count(*) = 1 and bool_and(labor_cost_vnd = 35000 and labor_cost_bps = 3043)
  then 'PASS' else 'FAIL' end || ' admin thấy cả số tiền chi phí nhân công 35.000đ và % (30.43%)'
from public.report_labor_cost(date '2026-11-01', date '2026-11-30', '11111111-1111-1111-1111-111111111111');

-- Đối chiếu nghiêm ngặt: tổng báo cáo = tổng payments (completed) = tổng hóa đơn (issued) trong kỳ
with
  rep as (select coalesce(sum(revenue_vnd), 0)::bigint as v from public.report_revenue_daily(date '2026-11-01', date '2026-11-30', null)),
  rec as (select coalesce(sum(report_revenue_vnd), 0)::bigint as rv,
                 coalesce(sum(payment_total_vnd), 0)::bigint as pv,
                 coalesce(sum(invoice_total_vnd), 0)::bigint as iv,
                 bool_and(payment_diff_vnd = 0 and invoice_diff_vnd = 0) as exact_match
            from public.report_reconciliation(date '2026-11-01', date '2026-11-30', null))
select case when rep.v = 195000 and rec.rv = 195000 and rec.pv = 195000 and rec.iv = 195000 and rec.exact_match
  then 'PASS' else 'FAIL' end
  || ' đối chiếu toàn hệ thống: báo cáo (195k) = payments (195k) = invoices (195k)'
from rep, rec;

-- Chặn xóa/sửa report_refresh_log
do $$ begin
  begin
    delete from public.report_refresh_log;
    raise notice 'FAIL cho phép xóa report_refresh_log';
  exception when others then
    raise notice 'PASS chặn xóa report_refresh_log';
  end;
end $$;
