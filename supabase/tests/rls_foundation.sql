-- Kiểm thử RLS nền tảng. Chạy trên DB test (có stub auth) — mọi \echo PASS/FAIL phải là PASS.
-- Stub (CHỈ cho DB test, Supabase đã có sẵn):
--   create schema auth; create table auth.users(id uuid primary key);
--   create function auth.uid() returns uuid language sql stable as
--     $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
--   create role anon nologin; create role authenticated nologin;

\set ON_ERROR_STOP off
set client_min_messages = notice;

-- dữ liệu mẫu (chạy bằng superuser, bỏ qua RLS)
insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b1'),
 ('00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000d1');
insert into public.branches(id, name) values
 ('11111111-1111-1111-1111-111111111111','CN1'), ('22222222-2222-2222-2222-222222222222','CN2');
insert into public.profiles(id, branch_id, role, full_name) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'admin',   'Admin'),
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1'),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff CN1'),
 ('00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'staff',   'Staff CN2');
insert into public.menu_items(id, branch_id, name, price_vnd) values
 ('33333333-3333-3333-3333-333333333333','11111111-1111-1111-1111-111111111111','Cà phê sữa', 29000);

-- ===== Staff CN1 =====
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' staff chỉ thấy hồ sơ của mình' from public.profiles;

do $$ begin
  begin update public.profiles set role = 'admin' where id = auth.uid();
        raise notice 'FAIL staff tự nâng quyền';
  exception when insufficient_privilege then raise notice 'PASS staff không tự nâng quyền'; end;
end $$;

insert into public.orders(id, branch_id, status) values
 ('44444444-4444-4444-4444-444444444444','11111111-1111-1111-1111-111111111111','open');
insert into public.order_items(order_id, menu_item_id, qty, unit_price_vnd) values
 ('44444444-4444-4444-4444-444444444444','33333333-3333-3333-3333-333333333333', 2, 1);   -- cố gửi giá 1đ

select case when unit_price_vnd = 29000 then 'PASS' else 'FAIL' end || ' giá do server gán, không tin client'
  from public.order_items;
select case when total_vnd = 58000 then 'PASS' else 'FAIL' end || ' tổng tiền tính lại đúng' from public.orders;

do $$ begin
  begin insert into public.orders(branch_id) values ('22222222-2222-2222-2222-222222222222');
        raise notice 'FAIL tạo đơn chéo chi nhánh';
  exception when others then raise notice 'PASS chặn tạo đơn chéo chi nhánh'; end;
  begin perform public.advance_order('44444444-4444-4444-4444-444444444444', 'void');
        raise notice 'FAIL staff hủy đơn';
  exception when others then raise notice 'PASS staff không được hủy đơn'; end;
  begin delete from public.orders; raise notice 'FAIL xóa đơn';
  exception when insufficient_privilege then raise notice 'PASS staff không xóa được đơn'; end;
  begin perform 1 from public.audit_log;
        raise notice 'PASS (đọc audit trả 0 dòng nếu không phải admin)';
  exception when others then raise notice 'PASS audit bị chặn'; end;
end $$;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' staff không đọc được audit_log' from public.audit_log;

-- ===== Staff CN2 không thấy dữ liệu CN1 =====
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' CN2 không thấy đơn CN1' from public.orders;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' CN2 không thấy order_items CN1' from public.order_items;

-- ===== Manager CN1: hủy được đơn (đi đúng luồng) =====
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select case when (public.advance_order('44444444-4444-4444-4444-444444444444','sent')).status = 'sent'
            then 'PASS' else 'FAIL' end || ' manager chuyển trạng thái hợp lệ';
select case when (public.advance_order('44444444-4444-4444-4444-444444444444','void')).status = 'void'
            then 'PASS' else 'FAIL' end || ' manager hủy đơn';

-- ===== Admin đọc audit; audit bất biến =====
reset role; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select case when count(*) > 0 then 'PASS' else 'FAIL' end || ' admin đọc được audit_log' from public.audit_log;
reset role;
do $$ begin
  begin update public.audit_log set action = 'x'; raise notice 'FAIL audit sửa được';
  exception when others then raise notice 'PASS audit_log bất biến'; end;
end $$;

-- ===== Vô hiệu hóa tài khoản = mất quyền ngay =====
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-0000000000c1';
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' tài khoản bị khóa không đọc được gì' from public.orders;
reset role;

-- ===== Mọi bảng public đều bật RLS =====
select case when count(*) = 0 then 'PASS' else 'FAIL: ' || string_agg(relname, ',') end || ' mọi bảng public bật RLS'
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
