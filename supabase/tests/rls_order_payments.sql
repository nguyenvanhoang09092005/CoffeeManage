-- @expect-pass: 56
-- Kiểm thử RLS, audit & quy tắc nghiệp vụ cho P3 (0004_order_kds_payments.sql):
-- menu_categories, cash_shifts, payments, invoices, advance_order (payment + void/refund reason), submit_order.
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

insert into public.branches(id, name) values
 ('11111111-1111-1111-1111-111111111111','CN1'),
 ('22222222-2222-2222-2222-222222222222','CN2');

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'admin',   'Admin CN1',   true),
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1', true),
 ('00000000-0000-0000-0000-0000000000b2', '22222222-2222-2222-2222-222222222222', 'manager', 'Manager CN2', true),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff CN1',   true),
 ('00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'staff',   'Staff CN2',   true),
 ('00000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 'staff',   'Locked User', false);

-- ===== 1. menu_categories RLS & category_id cùng chi nhánh =====
-- Manager CN1 tạo nhóm món CN1, không tạo được cho CN2
-- Transaction fixture uses an explicitly authorized workstation test account.
update public.profiles set permission_template='custom',custom_permissions='{"pos.order":true,"pos.kds":true,"pos.cashier":true,"inventory.read":true}'::jsonb where role='staff';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

insert into public.menu_categories(id, branch_id, name, sort_order)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', '11111111-1111-1111-1111-111111111111', 'Cà phê', 1);

select case when count(*) = 1 and bool_and(name = 'Cà phê') then 'PASS' else 'FAIL' end || ' P3-1: manager CN1 tạo và đọc được menu_categories CN1'
from public.menu_categories where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';

do $$ begin
  begin
    insert into public.menu_categories(branch_id, name) values ('22222222-2222-2222-2222-222222222222', 'Chéo CN');
    raise notice 'FAIL P3-1: manager CN1 tạo được menu_categories CN2';
  exception when insufficient_privilege then
    raise notice 'PASS P3-1: chặn manager CN1 tạo menu_categories CN2';
  end;
end $$;

-- Manager CN1 thêm menu_item gắn category CN1
insert into public.menu_items(id, branch_id, category_id, name, category, price_vnd)
values ('33333333-3333-3333-3333-333333333331', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Cà phê sữa', 'Cà phê', 29000);

-- Manager CN2 tạo nhóm món CN2
reset role; set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
insert into public.menu_categories(id, branch_id, name, sort_order)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', '22222222-2222-2222-2222-222222222222', 'Trà', 1);

-- Không cho gắn category CN1 vào menu_item CN2
do $$ begin
  begin
    insert into public.menu_items(branch_id, category_id, name, price_vnd)
    values ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Món chéo nhóm', 30000);
    raise notice 'FAIL P3-1: gắn được category CN1 vào menu_item CN2';
  exception when raise_exception then
    raise notice 'PASS P3-1: chặn gắn category chi nhánh khác vào menu_item';
  end;
end $$;

-- Staff CN1 chỉ đọc menu_categories CN1, không thêm/sửa/xóa được
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when count(*) = 1 and bool_and(branch_id = '11111111-1111-1111-1111-111111111111')
  then 'PASS' else 'FAIL' end || ' P3-1: staff CN1 chỉ thấy menu_categories CN1'
from public.menu_categories;

do $$ begin
  begin
    insert into public.menu_categories(branch_id, name) values ('11111111-1111-1111-1111-111111111111', 'Staff tạo');
    raise notice 'FAIL P3-1: staff tạo được menu_categories';
  exception when insufficient_privilege then
    raise notice 'PASS P3-1: chặn staff tạo menu_categories';
  end;
end $$;

-- Admin đọc được menu_categories cả 2 chi nhánh
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' P3-1: admin thấy menu_categories tất cả chi nhánh'
from public.menu_categories;

-- Tài khoản bị khóa đọc 0 dòng menu_categories
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P3-1: tài khoản khóa đọc 0 dòng menu_categories'
from public.menu_categories;

-- ===== 2. submit_order: atomic + idempotency client_key + bỏ qua giá từ client =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

-- Gửi đơn kèm unit_price_vnd giả mạo = 1đ; server phải tính đúng 2 * 29000 = 58000 và status = 'sent'
select case when o.status = 'sent' and o.total_vnd = 58000 and o.table_label = 'Bàn 3'
  then 'PASS' else 'FAIL' end || ' P3-2: submit_order bỏ qua giá client và đặt status=sent'
from public.submit_order(
  '77777777-7777-7777-7777-777777777701',
  'Bàn 3',
  '[{"menu_item_id":"33333333-3333-3333-3333-333333333331","qty":2,"unit_price_vnd":1,"note":"Ít đá"}]'::jsonb
) o;

-- Gửi trùng client_key không tạo đơn thứ 2, trả về cùng ID
select case when
  (public.submit_order(
    '77777777-7777-7777-7777-777777777701',
    'Bàn 3',
    '[{"menu_item_id":"33333333-3333-3333-3333-333333333331","qty":2}]'::jsonb
  )).id = (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701')
  and (select count(*) from public.orders where client_key = '77777777-7777-7777-7777-777777777701') = 1
then 'PASS' else 'FAIL' end || ' P3-2: gửi trùng client_key không tạo trùng đơn';

-- Kiểm tra order_items đúng giá server 29000đ và có đúng 1 dòng
select case when count(*) = 1 and bool_and(unit_price_vnd = 29000 and qty = 2)
  then 'PASS' else 'FAIL' end || ' P3-2: order_items từ submit_order giữ giá server và không nhân đôi'
from public.order_items oi
join public.orders o on o.id = oi.order_id
where o.client_key = '77777777-7777-7777-7777-777777777701';

-- Staff CN2 không dùng lại client_key của CN1 hoặc gọi submit_order với món CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin
  begin
    perform public.submit_order(
      '77777777-7777-7777-7777-777777777701',
      'Bàn 9',
      '[{"menu_item_id":"33333333-3333-3333-3333-333333333331","qty":1}]'::jsonb
    );
    raise notice 'FAIL P3-2: staff CN2 đọc/chiếm được đơn trùng client_key của CN1';
  exception when raise_exception then
    raise notice 'PASS P3-2: chặn staff CN2 gửi trùng client_key của CN1';
  end;
  begin
    perform public.submit_order(
      '77777777-7777-7777-7777-777777777799',
      'Bàn 9',
      '[{"menu_item_id":"33333333-3333-3333-3333-333333333331","qty":1}]'::jsonb
    );
    raise notice 'FAIL P3-2: staff CN2 đặt được món thuộc CN1';
  exception when raise_exception then
    raise notice 'PASS P3-2: chặn staff CN2 đặt món của CN1';
  end;
end $$;

-- Tài khoản bị khóa không gọi được submit_order
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  begin
    perform public.submit_order(
      '77777777-7777-7777-7777-777777777798',
      'Mang đi',
      '[{"menu_item_id":"33333333-3333-3333-3333-333333333331","qty":1}]'::jsonb
    );
    raise notice 'FAIL P3-2: tài khoản khóa gọi được submit_order';
  exception when raise_exception then
    raise notice 'PASS P3-2: chặn tài khoản khóa gọi submit_order';
  end;
end $$;

-- ===== 3. cash_shifts: mở/đóng ca két, chênh lệch cần manager duyệt, bất biến khi đã chốt =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

-- Chặn INSERT trực tiếp vào cash_shifts
do $$ begin
  begin
    insert into public.cash_shifts(branch_id, opening_float_vnd)
    values ('11111111-1111-1111-1111-111111111111', 500000);
    raise notice 'FAIL P3-3: client INSERT trực tiếp được vào cash_shifts';
  exception when insufficient_privilege then
    raise notice 'PASS P3-3: chặn client INSERT trực tiếp vào cash_shifts';
  end;
end $$;

-- Staff CN1 mở ca két với tiền đầu ca 500,000đ
select case when s.status = 'open' and s.opening_float_vnd = 500000 and s.branch_id = '11111111-1111-1111-1111-111111111111'
  then 'PASS' else 'FAIL' end || ' P3-3: staff CN1 mở ca két hợp lệ qua open_cash_shift'
from public.open_cash_shift(500000) s;

-- Không cho mở ca thứ 2 cùng chi nhánh khi ca hiện tại đang open
do $$ begin
  begin
    perform public.open_cash_shift(100000);
    raise notice 'FAIL P3-3: mở được 2 ca két song song cùng chi nhánh';
  exception when unique_violation or raise_exception then
    raise notice 'PASS P3-3: chặn mở 2 ca két cùng lúc trong 1 chi nhánh';
  end;
end $$;

-- ===== 4. payments & advance_order: thanh toán cần payment hợp lệ =====
-- Đưa đơn 7777...01 từ sent -> preparing -> ready -> served
select case when
  (public.advance_order((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'), 'preparing')).status = 'preparing'
  and (public.advance_order((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'), 'ready')).status = 'ready'
  and (public.advance_order((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'), 'served')).status = 'served'
then 'PASS' else 'FAIL' end || ' P3-4: staff CN1 đẩy đơn qua KDS tới served';

-- Chặn chuyển sang paid khi chưa có payment hợp lệ
do $$ begin
  begin
    perform public.advance_order((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'), 'paid');
    raise notice 'FAIL P3-4: chuyển paid được khi chưa có payment';
  exception when raise_exception then
    raise notice 'PASS P3-4: chặn advance_order(paid) khi chưa có payment hợp lệ';
  end;
  begin
    insert into public.payments(order_id, branch_id, method, amount_vnd, cash_tendered_vnd, change_vnd)
    values ((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'), '11111111-1111-1111-1111-111111111111', 'cash', 1, 1, 0);
    raise notice 'FAIL P3-4: client INSERT trực tiếp được vào payments';
  exception when insufficient_privilege then
    raise notice 'PASS P3-4: chặn client INSERT trực tiếp vào payments';
  end;
  begin
    perform public.pay_and_complete_order(
      (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'),
      'cash',
      50000,
      null,
      (select id from public.cash_shifts where branch_id = '11111111-1111-1111-1111-111111111111' and status = 'open')
    );
    raise notice 'FAIL P3-4: chấp nhận tiền khách đưa nhỏ hơn tổng đơn';
  exception when raise_exception then
    raise notice 'PASS P3-4: chặn tiền khách đưa < tổng đơn';
  end;
end $$;

-- Ghi nhận thanh toán nguyên tử tiền mặt 100,000đ cho đơn 58,000đ -> tiền thừa 42,000đ, tự gắn ca két đang mở
select case when p.amount_vnd = 58000 and p.cash_tendered_vnd = 100000 and p.change_vnd = 42000 and p.cash_shift_id is not null
  then 'PASS' else 'FAIL' end || ' P3-4: thanh toán nguyên tử tiền mặt tính đúng tiền thừa và gắn cash_shift'
from (
  select
    (r->'payment'->>'amount_vnd')::int as amount_vnd,
    (r->'payment'->>'cash_tendered_vnd')::int as cash_tendered_vnd,
    (r->'payment'->>'change_vnd')::int as change_vnd,
    (r->'payment'->>'cash_shift_id')::uuid as cash_shift_id
  from public.pay_and_complete_order(
    (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'),
    'cash',
    100000,
    null,
    (select id from public.cash_shifts where branch_id = '11111111-1111-1111-1111-111111111111' and status = 'open')
  ) r
) p;

-- Chặn ghi trùng payment lần 2 cho cùng đơn
do $$ begin
  begin
    perform public.pay_and_complete_order(
      (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'),
      'vietqr',
      null,
      'DUP-REF'
    );
    raise notice 'FAIL P3-4: cho phép ghi trùng payment cho đơn đã đủ tiền';
  exception when raise_exception then
    raise notice 'PASS P3-4: chặn ghi trùng payment cho cùng 1 đơn';
  end;
end $$;

-- Sau thanh toán nguyên tử, đơn đã chuyển sang paid
select case when status = 'paid' then 'PASS' else 'FAIL' end || ' P3-4: thanh toán nguyên tử chuyển đơn sang paid'
from public.orders where client_key = '77777777-7777-7777-7777-777777777701';

-- ===== 5. invoices: chỉ phát hành sau khi paid, bất biến số HĐ/mã tra cứu =====
do $$ begin
  begin
    insert into public.invoices(order_id, branch_id, provider, total_vnd)
    values ((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'), '11111111-1111-1111-1111-111111111111', 'mock', 1);
    raise notice 'FAIL P3-5: client INSERT trực tiếp được vào invoices';
  exception when insufficient_privilege then
    raise notice 'PASS P3-5: chặn client INSERT trực tiếp vào invoices';
  end;
end $$;

select case when i.status = 'issued' and i.invoice_number = 'MOCK-20261218-0001' and i.lookup_code = 'TC-ABCD1234' and i.total_vnd = 58000
  then 'PASS' else 'FAIL' end || ' P3-5: save_invoice_result lưu số HĐ/mã tra cứu đúng tổng tiền server'
from public.save_invoice_result(
  (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'),
  'mock',
  'MOCK-20261218-0001',
  'TC-ABCD1234',
  'issued',
  '{"mock":true}'::jsonb
) i;

-- Chặn ghi đè invoice đã issued
do $$ begin
  begin
    perform public.save_invoice_result(
      (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777701'),
      'mock',
      'MOCK-HACK-9999',
      'TC-HACK',
      'issued'
    );
    raise notice 'FAIL P3-5: ghi đè được hóa đơn đã phát hành';
  exception when raise_exception then
    raise notice 'PASS P3-5: chặn ghi đè hóa đơn đã phát hành';
  end;
end $$;

-- ===== 6. Đóng ca két có chênh lệch -> pending_approval -> chỉ manager+ duyệt được =====
-- Dự kiến = 500,000 + 58,000 = 558,000đ. Staff đếm thiếu còn 550,000đ -> variance = -8,000 -> pending_approval
select case when s.expected_cash_vnd = 558000 and s.counted_cash_vnd = 550000 and s.variance_vnd = -8000 and s.status = 'pending_approval'
  then 'PASS' else 'FAIL' end || ' P3-6: đóng ca két có chênh lệch chuyển sang pending_approval'
from public.close_cash_shift(
  (select id from public.cash_shifts where branch_id = '11111111-1111-1111-1111-111111111111' and status = 'open'),
  550000,
  'Thiếu 8k tiền lẻ'
) s;

-- Staff không tự duyệt chênh lệch được
do $$ begin
  begin
    perform public.approve_cash_shift(
      (select id from public.cash_shifts where branch_id = '11111111-1111-1111-1111-111111111111' and status = 'pending_approval'),
      'Tự duyệt'
    );
    raise notice 'FAIL P3-6: staff tự duyệt được chênh lệch ca két';
  exception when raise_exception then
    raise notice 'PASS P3-6: chặn staff tự duyệt chênh lệch ca két';
  end;
end $$;

-- Manager CN2 không duyệt được ca két CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin
  begin
    perform public.approve_cash_shift(
      (select id from public.cash_shifts where branch_id = '11111111-1111-1111-1111-111111111111' and status = 'pending_approval'),
      'Duyệt chéo CN'
    );
    raise notice 'FAIL P3-6: manager CN2 duyệt được ca két CN1';
  exception when raise_exception then
    raise notice 'PASS P3-6: chặn manager CN2 duyệt ca két CN1';
  end;
end $$;

-- Manager CN1 duyệt ca két CN1 -> approved
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select case when s.status = 'approved' and s.approved_by = '00000000-0000-0000-0000-0000000000b1'
  then 'PASS' else 'FAIL' end || ' P3-6: manager CN1 duyệt chênh lệch ca két thành công'
from public.approve_cash_shift(
  (select id from public.cash_shifts where branch_id = '11111111-1111-1111-1111-111111111111' and status = 'pending_approval'),
  'Đã kiểm tra két và chấp nhận lệch 8k'
) s;

-- Ca két đã duyệt bị trigger chặn sửa (kể cả superuser)
reset role;
do $$ begin
  begin
    update public.cash_shifts set variance_vnd = 0 where status = 'approved';
    raise notice 'FAIL P3-6: sửa được ca két đã approved';
  exception when raise_exception then
    raise notice 'PASS P3-6: trigger chặn sửa ca két đã chốt/duyệt';
  end;
end $$;

-- Ca két đóng khớp tiền -> closed ngay (không cần duyệt)
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when (
  public.close_cash_shift((public.open_cash_shift(200000)).id, 200000, 'Khớp két')
).status = 'closed' then 'PASS' else 'FAIL' end || ' P3-6: đóng ca két khớp tiền chuyển thẳng sang closed';

-- ===== 7. Hủy/hoàn tiền cần manager+ và lý do bắt buộc =====
-- Tạo đơn thứ 2 + VietQR thanh toán
select case when (
  public.submit_order(
    '77777777-7777-7777-7777-777777777702',
    'Mang đi',
    '[{"menu_item_id":"33333333-3333-3333-3333-333333333331","qty":1}]'::jsonb
  )
).status = 'sent' then 'PASS' else 'FAIL' end || ' P3-7: tạo đơn thứ 2 để kiểm thử hủy & hoàn tiền';

-- Staff không hủy được đơn dù có lý do
do $$ begin
  begin
    perform public.advance_order(
      (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702'),
      'void',
      'Staff muốn hủy'
    );
    raise notice 'FAIL P3-7: staff hủy được đơn';
  exception when raise_exception then
    raise notice 'PASS P3-7: chặn staff hủy đơn kể cả khi có lý do';
  end;
end $$;

-- Manager không hủy được nếu thiếu lý do hoặc lý do rỗng
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ begin
  begin
    perform public.advance_order(
      (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702'),
      'void'
    );
    raise notice 'FAIL P3-7: manager hủy được đơn không có lý do';
  exception when raise_exception then
    raise notice 'PASS P3-7: chặn manager hủy đơn khi thiếu lý do';
  end;
  begin
    perform public.advance_order(
      (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702'),
      'void',
      '   '
    );
    raise notice 'FAIL P3-7: manager hủy được đơn với lý do trắng';
  exception when raise_exception then
    raise notice 'PASS P3-7: chặn manager hủy đơn với lý do trắng';
  end;
end $$;

-- Thanh toán đơn 2 bằng VietQR -> paid -> manager hoàn tiền (paid -> void + lý do)
select public.advance_order((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702'), 'preparing');
select public.advance_order((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702'), 'ready');
select public.advance_order((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702'), 'served');
select public.pay_and_complete_order((select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702'), 'vietqr', null, 'FT2612180001');
select case when o.status = 'paid' and p.method = 'vietqr'
  then 'PASS' else 'FAIL' end || ' P3-7: thanh toán VietQR nguyên tử chuyển đơn sang paid'
from public.orders o
join public.payments p on p.order_id = o.id
where o.client_key = '77777777-7777-7777-7777-777777777702';

select case when o.status = 'void' and o.void_reason = 'Khách phản hồi sai món' and o.voided_by = '00000000-0000-0000-0000-0000000000b1'
  then 'PASS' else 'FAIL' end || ' P3-7: manager hoàn tiền (paid -> void) có lý do thành công'
from public.advance_order(
  (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702'),
  'void',
  'Khách phản hồi sai món'
) o;

select case when count(*) = 1 and bool_and(status = 'refunded' and refund_reason = 'Khách phản hồi sai món')
  then 'PASS' else 'FAIL' end || ' P3-7: payment tương ứng tự chuyển sang refunded khi hoàn tiền'
from public.payments
where order_id = (select id from public.orders where client_key = '77777777-7777-7777-7777-777777777702');

-- ===== 8. Cô lập chi nhánh, tài khoản khóa, admin, anon, audit =====
-- Staff CN2 đọc 0 dòng payments, cash_shifts, invoices của CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P3-8: staff CN2 đọc 0 dòng payments CN1' from public.payments;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P3-8: staff CN2 đọc 0 dòng cash_shifts CN1' from public.cash_shifts;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P3-8: staff CN2 đọc 0 dòng invoices CN1' from public.invoices;

-- Tài khoản bị khóa đọc 0 dòng payments, cash_shifts, invoices và bị chặn mở ca két
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P3-8: tài khoản khóa đọc 0 dòng payments' from public.payments;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P3-8: tài khoản khóa đọc 0 dòng cash_shifts' from public.cash_shifts;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P3-8: tài khoản khóa đọc 0 dòng invoices' from public.invoices;
do $$ begin
  begin
    perform public.open_cash_shift(100000);
    raise notice 'FAIL P3-8: tài khoản khóa mở được ca két';
  exception when raise_exception then
    raise notice 'PASS P3-8: chặn tài khoản khóa mở ca két';
  end;
end $$;

-- Admin đọc được payments, cash_shifts, invoices và audit_log ghi đủ 4 bảng mới (cần AAL2 cho audit_log)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal2';
select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' P3-8: admin đọc được payments' from public.payments;
select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' P3-8: admin đọc được cash_shifts' from public.cash_shifts;
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' P3-8: admin đọc được invoices' from public.invoices;
select case when count(distinct entity) = 4 then 'PASS' else 'FAIL' end || ' P3-8: audit_log ghi nhận cả 4 bảng mới (menu_categories, cash_shifts, payments, invoices)'
from public.audit_log
where entity in ('menu_categories', 'cash_shifts', 'payments', 'invoices');

-- Anon bị chặn toàn bộ 4 bảng mới & các RPC mới
reset role; set role anon;
do $$ begin
  begin perform 1 from public.menu_categories; raise notice 'FAIL P3-8: anon đọc menu_categories';
  exception when insufficient_privilege then raise notice 'PASS P3-8: chặn anon đọc menu_categories'; end;
  begin perform 1 from public.payments; raise notice 'FAIL P3-8: anon đọc payments';
  exception when insufficient_privilege then raise notice 'PASS P3-8: chặn anon đọc payments'; end;
  begin perform 1 from public.cash_shifts; raise notice 'FAIL P3-8: anon đọc cash_shifts';
  exception when insufficient_privilege then raise notice 'PASS P3-8: chặn anon đọc cash_shifts'; end;
  begin perform 1 from public.invoices; raise notice 'FAIL P3-8: anon đọc invoices';
  exception when insufficient_privilege then raise notice 'PASS P3-8: chặn anon đọc invoices'; end;
end $$;
reset role;

select case when
  not has_function_privilege('anon', 'public.submit_order(uuid, text, jsonb)', 'EXECUTE') and
  not has_function_privilege('anon', 'public.record_payment(uuid, public.payment_method, int, text, uuid)', 'EXECUTE') and
  not has_function_privilege('anon', 'public.open_cash_shift(int)', 'EXECUTE') and
  not has_function_privilege('anon', 'public.close_cash_shift(uuid, int, text)', 'EXECUTE') and
  not has_function_privilege('anon', 'public.approve_cash_shift(uuid, text)', 'EXECUTE') and
  not has_function_privilege('anon', 'public.save_invoice_result(uuid, text, text, text, public.invoice_status, jsonb, text)', 'EXECUTE')
then 'PASS' else 'FAIL' end || ' P3-8: chặn anon gọi toàn bộ RPC mới P3';

-- Mọi bảng public đều bật RLS
select case when count(*) = 0 then 'PASS' else 'FAIL: ' || string_agg(relname, ',') end || ' mọi bảng public bật RLS (sau 0004)'
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
