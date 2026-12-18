-- @expect-pass: 72
-- Kiểm thử RLS, audit & chống gian lận chấm công cho P4 (0005_attendance.sql):
-- devices, attendance_punches (append-only), attendance_days, attendance_corrections, alerts,
-- punch(kind, lat, lng, device_id), đổi thiết bị cần manager duyệt, cảnh báo bất thường,
-- sửa công (old/new) + chặn khi kỳ lương đã locked, selfie consent (mặc định tắt).
-- Bao phủ: 3 vai trò (admin/manager/staff) + chi nhánh khác (CN2) + tài khoản bị khóa + anon.
\set ON_ERROR_STOP off
set client_min_messages = notice;

-- Seed dữ liệu mẫu (superuser)
insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000b1'),
 ('00000000-0000-0000-0000-0000000000b2'),
 ('00000000-0000-0000-0000-0000000000c1'),
 ('00000000-0000-0000-0000-0000000000c2'),
 ('00000000-0000-0000-0000-0000000000d1'),
 ('00000000-0000-0000-0000-0000000000e1');

-- CN1 tại Quận 1 TP.HCM (10.7769, 106.7009), geofence 100m; CN2 cách xa (~5km)
insert into public.branches(id, name, lat, lng, geofence_m) values
 ('11111111-1111-1111-1111-111111111111', 'CN1', 10.7769, 106.7009, 100),
 ('22222222-2222-2222-2222-222222222222', 'CN2', 10.8231, 106.6297, 100);

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'admin',   'Admin CN1',   true),
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1', true),
 ('00000000-0000-0000-0000-0000000000b2', '22222222-2222-2222-2222-222222222222', 'manager', 'Manager CN2', true),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff 1 CN1', true),
 ('00000000-0000-0000-0000-0000000000c2', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff 2 CN1', true),
 ('00000000-0000-0000-0000-0000000000d1', '22222222-2222-2222-2222-222222222222', 'staff',   'Staff CN2',   true),
 ('00000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 'staff',   'Locked User', false);

-- Kiểm tra mặc định selfie_required = false trên branches
select case when count(*) = 2 and bool_and(selfie_required = false) then 'PASS' else 'FAIL' end
  || ' P4-0: branches.selfie_required mặc định TẮT (false)'
from public.branches;

-- ===== 1. Đăng ký thiết bị & đổi thiết bị cần manager duyệt =====
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

-- Chặn INSERT trực tiếp vào devices
do $$ begin
  begin
    insert into public.devices(user_id, branch_id, device_id, status)
    values ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'fake-dev-01', 'active');
    raise notice 'FAIL P4-1: staff chèn trực tiếp được vào devices';
  exception when insufficient_privilege then
    raise notice 'PASS P4-1: chặn staff INSERT trực tiếp vào devices';
  end;
end $$;

-- Staff 1 CN1 đăng ký thiết bị đầu tiên -> active ngay
select case when d.status = 'active' and d.device_id = 'dev-c1-primary'
  then 'PASS' else 'FAIL' end || ' P4-1: thiết bị đầu tiên của staff được kích hoạt active'
from public.register_device('dev-c1-primary', 'iPhone Staff 1') d;

-- Staff 1 CN1 yêu cầu đổi sang thiết bị mới -> phải là pending, chờ manager duyệt
select case when d.status = 'pending' and d.device_id = 'dev-c1-new'
  then 'PASS' else 'FAIL' end || ' P4-1: đổi thiết bị tạo yêu cầu pending chờ manager duyệt'
from public.register_device('dev-c1-new', 'Android mới Staff 1') d;

-- Staff 1 CN1 không thể chấm công bằng thiết bị pending chưa duyệt
select case when (r->>'accepted')::boolean = false and r->>'reject_reason' = 'device_not_registered'
  then 'PASS' else 'FAIL' end || ' P4-1: chặn punch bằng thiết bị pending chưa duyệt'
from (select public.punch('in', 10.7769, 106.7009, 'dev-c1-new') as r) t;

-- Staff 1 CN1 không thể tự duyệt thiết bị của mình
do $$ declare v_dev uuid;
begin
  select id into v_dev from public.devices where device_id = 'dev-c1-new';
  begin
    perform public.review_device_change(v_dev, true, 'tự duyệt');
    raise notice 'FAIL P4-1: staff tự duyệt đổi thiết bị được';
  exception when raise_exception then
    raise notice 'PASS P4-1: chặn staff tự duyệt đổi thiết bị';
  end;
end $$;

-- Manager CN2 không được duyệt đổi thiết bị của nhân viên CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ declare v_dev uuid;
begin
  -- Manager CN2 cũng phải thấy 0 thiết bị của CN1
  if exists (select 1 from public.devices where branch_id = '11111111-1111-1111-1111-111111111111') then
    raise notice 'FAIL P4-1: manager CN2 đọc được devices CN1';
  else
    raise notice 'PASS P4-1: manager CN2 không thấy devices CN1';
  end if;
end $$;

-- Thử gọi review_device_change trực tiếp bằng ID của CN1 khi là Manager CN2
reset role;
create temp table _p4_ids (k text primary key, v uuid);
grant select on _p4_ids to authenticated;
insert into _p4_ids select 'dev_c1_new', id from public.devices where device_id = 'dev-c1-new';

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ declare v_dev uuid;
begin
  select v into v_dev from _p4_ids where k = 'dev_c1_new';
  begin
    perform public.review_device_change(v_dev, true, 'duyệt chéo chi nhánh');
    raise notice 'FAIL P4-1: manager CN2 duyệt được đổi thiết bị CN1';
  exception when raise_exception then
    raise notice 'PASS P4-1: chặn manager CN2 duyệt đổi thiết bị CN1';
  end;
end $$;

-- Manager CN1 duyệt đổi thiết bị -> dev-c1-new thành active, dev-c1-primary thành revoked
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_dev uuid; v_res public.devices;
begin
  select v into v_dev from _p4_ids where k = 'dev_c1_new';
  v_res := public.review_device_change(v_dev, true, 'Xác nhận đổi máy mới');
  if v_res.status = 'active' and v_res.approved_by = '00000000-0000-0000-0000-0000000000b1' then
    raise notice 'PASS P4-1: manager CN1 duyệt đổi thiết bị thành công';
  else
    raise notice 'FAIL P4-1: trạng thái sau duyệt thiết bị sai: %', v_res.status;
  end if;
end $$;

select case when count(*) = 1 and bool_and(status = 'revoked') then 'PASS' else 'FAIL' end
  || ' P4-1: thiết bị cũ tự động chuyển revoked sau khi duyệt thiết bị mới'
from public.devices where device_id = 'dev-c1-primary';

-- ===== 2. Chống chấm hộ (cùng thiết bị nhiều người) & geofence =====
-- Staff 2 CN1 cố đăng ký trùng thiết bị đang active của Staff 1 CN1 -> phải pending + sinh alert shared_device
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select case when d.status = 'pending' then 'PASS' else 'FAIL' end
  || ' P4-2: dùng thiết bị của người khác không được tự kích hoạt (pending)'
from public.register_device('dev-c1-new', 'Máy dùng chung') d;

-- Staff 2 CN1 cố punch bằng thiết bị của Staff 1 CN1 -> bị từ chối (shared_device) + không tạo punch
select case when (r->>'accepted')::boolean = false and r->>'reject_reason' = 'shared_device' and (r->>'punch_id') is null
  then 'PASS' else 'FAIL' end || ' P4-2: chặn chấm hộ khi dùng thiết bị đang gắn người khác'
from (select public.punch('in', 10.7769, 106.7009, 'dev-c1-new') as r) t;

-- Staff 2 CN1 đăng ký thiết bị riêng hợp lệ
select case when d.status = 'active' then 'PASS' else 'FAIL' end
  || ' P4-2: staff 2 đăng ký thiết bị riêng hợp lệ'
from public.register_device('dev-c2-own', 'Máy Staff 2') d;

-- Staff 2 CN1 punch từ vị trí XA QUÁN (~2km) -> bị từ chối out_of_geofence + không ghi punch + sinh alert
select case when (r->>'accepted')::boolean = false and r->>'reject_reason' = 'out_of_geofence'
  and ((r->>'distance_m')::int > 100) and (r->>'punch_id') is null
  then 'PASS' else 'FAIL' end || ' P4-2: chặn punch ngoài geofence và trả distance_m > geofence_m'
from (select public.punch('in', 10.7950, 106.7009, 'dev-c2-own') as r) t;

select case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' P4-2: punch bị từ chối không tạo bản ghi trong attendance_punches'
from public.attendance_punches where user_id = '00000000-0000-0000-0000-0000000000c2';

-- ===== 3. Punch hợp lệ, server_at, chặn punch lặp liền kề, bất biến append-only, chống giả giờ/giả INSERT =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

-- Chặn INSERT trực tiếp vào attendance_punches (chống giả giờ / giả vị trí / chấm hộ)
do $$ begin
  begin
    insert into public.attendance_punches(user_id, branch_id, kind, server_at, work_date, device_id)
    values ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'in',
            '2026-01-01T01:00:00Z', date '2026-01-01', 'dev-c1-new');
    raise notice 'FAIL P4-3: staff chèn trực tiếp được vào attendance_punches';
  exception when insufficient_privilege then
    raise notice 'PASS P4-3: chặn INSERT trực tiếp vào attendance_punches (không giả giờ/vị trí)';
  end;
end $$;

-- Chặn punch 'out' khi chưa punch 'in'
do $$ begin
  begin
    perform public.punch('out', 10.7769, 106.7009, 'dev-c1-new');
    raise notice 'FAIL P4-3: cho phép punch out khi chưa có punch in';
  exception when raise_exception then
    raise notice 'PASS P4-3: chặn punch out khi chưa punch in';
  end;
end $$;

-- Manager CN1 gán ca làm việc cho Staff 1 CN1 lệch hoàn toàn giờ hiện tại (từ 10 tiếng trước đến 6 tiếng trước) để test cảnh báo off_shift
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select case when ad.scheduled_start_at is not null then 'PASS' else 'FAIL' end
  || ' P4-3: manager CN1 gán lịch ca ngày hôm nay cho Staff 1 CN1'
from public.set_attendance_day_schedule(
  '00000000-0000-0000-0000-0000000000c1',
  (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  now() - interval '10 hours',
  now() - interval '6 hours',
  null
) ad;

-- Staff 1 CN1 punch 'in' trong geofence bằng thiết bị active -> accepted, server_at ~ now(), đồng thời sinh alert off_shift
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when (r->>'accepted')::boolean = true
  and (r->>'punch_id') is not null
  and abs(extract(epoch from ((r->>'server_at')::timestamptz - now()))) < 10
  and jsonb_array_length(r->'alert_ids') >= 1
  then 'PASS' else 'FAIL' end || ' P4-3: punch in hợp lệ dùng giờ server now() và sinh cảnh báo off_shift'
from (select public.punch('in', 10.7770, 106.7009, 'dev-c1-new') as r) t;

-- Chặn punch lặp liền kề ('in' -> 'in')
do $$ begin
  begin
    perform public.punch('in', 10.7770, 106.7009, 'dev-c1-new');
    raise notice 'FAIL P4-3: cho phép punch in lặp liền kề';
  exception when raise_exception then
    raise notice 'PASS P4-3: chặn punch lặp liền kề (in -> in)';
  end;
end $$;

-- Chặn UPDATE/DELETE trên attendance_punches (kể cả superuser -> trigger append-only)
reset role;
do $$ begin
  begin
    update public.attendance_punches set kind = 'out';
    raise notice 'FAIL P4-3: sửa được attendance_punches';
  exception when raise_exception then
    raise notice 'PASS P4-3: trigger chặn UPDATE trên attendance_punches (append-only)';
  end;
end $$;

do $$ begin
  begin
    delete from public.attendance_punches;
    raise notice 'FAIL P4-3: xóa được attendance_punches';
  exception when raise_exception then
    raise notice 'PASS P4-3: trigger chặn DELETE trên attendance_punches (append-only)';
  end;
end $$;

-- Staff CN2 đăng ký thiết bị và punch 'in' ở CN2 để kiểm tra cô lập chi nhánh
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select case when d.status = 'active' then 'PASS' else 'FAIL' end
  || ' P4-3: staff CN2 đăng ký thiết bị tại CN2'
from public.register_device('dev-d1-cn2', 'Máy CN2') d;

select case when (r->>'accepted')::boolean = true then 'PASS' else 'FAIL' end
  || ' P4-3: staff CN2 punch in hợp lệ trong geofence CN2'
from (select public.punch('in', 10.8231, 106.6297, 'dev-d1-cn2') as r) t;

-- ===== 4. RLS đọc dữ liệu: 3 vai trò + chi nhánh khác + tài khoản bị khóa + anon =====
-- Staff 1 CN1 chỉ thấy punch, day, device của CHÍNH MÌNH (không thấy Staff 2 CN1 hay Staff CN2)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when count(*) = 1 and bool_and(user_id = '00000000-0000-0000-0000-0000000000c1')
  then 'PASS' else 'FAIL' end || ' P4-4: staff CN1 chỉ thấy attendance_punches của mình'
from public.attendance_punches;

select case when count(*) = 1 and bool_and(user_id = '00000000-0000-0000-0000-0000000000c1')
  then 'PASS' else 'FAIL' end || ' P4-4: staff CN1 chỉ thấy attendance_days của mình'
from public.attendance_days;

select case when count(*) = 2 and bool_and(user_id = '00000000-0000-0000-0000-0000000000c1')
  then 'PASS' else 'FAIL' end || ' P4-4: staff CN1 chỉ thấy devices của mình'
from public.devices;

select case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' P4-4: staff không đọc được bảng alerts (chỉ manager/admin)'
from public.alerts;

-- Staff 2 CN1 không thấy punch của Staff 1 CN1 (cùng chi nhánh!)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' P4-4: staff 2 CN1 không thấy attendance_punches của staff 1 cùng chi nhánh'
from public.attendance_punches;

-- Manager CN1 thấy đúng dữ liệu CN1 (1 punch của c1, alerts CN1 có đủ 3 loại: shared_device, out_of_geofence, off_shift), KHÔNG thấy CN2
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select case when count(*) = 1 and bool_and(branch_id = '11111111-1111-1111-1111-111111111111')
  then 'PASS' else 'FAIL' end || ' P4-4: manager CN1 chỉ thấy attendance_punches CN1'
from public.attendance_punches;

select case when count(*) >= 3
  and bool_and(branch_id = '11111111-1111-1111-1111-111111111111')
  and count(*) filter (where kind = 'shared_device') >= 1
  and count(*) filter (where kind = 'out_of_geofence') >= 1
  and count(*) filter (where kind = 'off_shift') >= 1
  then 'PASS' else 'FAIL' end || ' P4-4: manager CN1 thấy đủ 3 loại alerts (shared_device, out_of_geofence, off_shift) của CN1'
from public.alerts;

-- Manager CN1 xử lý (resolve) 1 alert của CN1
do $$ declare v_alert uuid; v_res public.alerts;
begin
  select id into v_alert from public.alerts where kind = 'out_of_geofence' limit 1;
  v_res := public.resolve_alert(v_alert, 'resolved', 'Đã xác nhận GPS lệch');
  if v_res.status = 'resolved' and v_res.resolved_by = '00000000-0000-0000-0000-0000000000b1' then
    raise notice 'PASS P4-4: manager CN1 xử lý được alert CN1';
  else
    raise notice 'FAIL P4-4: manager CN1 xử lý alert thất bại';
  end if;
end $$;

-- Manager CN2 chỉ thấy punch CN2, thấy 0 alerts của CN1 và không resolve được alert CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select case when count(*) = 1 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' P4-4: manager CN2 chỉ thấy attendance_punches CN2'
from public.attendance_punches;

select case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' P4-4: manager CN2 thấy 0 alerts của CN1'
from public.alerts;

reset role;
insert into _p4_ids select 'alert_cn1', id from public.alerts where branch_id = '11111111-1111-1111-1111-111111111111' limit 1;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ declare v_alert uuid;
begin
  select v into v_alert from _p4_ids where k = 'alert_cn1';
  begin
    perform public.resolve_alert(v_alert, 'resolved', 'chéo chi nhánh');
    raise notice 'FAIL P4-4: manager CN2 xử lý được alert CN1';
  exception when raise_exception then
    raise notice 'PASS P4-4: chặn manager CN2 xử lý alert CN1';
  end;
end $$;

-- Admin thấy toàn bộ các chi nhánh
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select case when count(*) = 2 then 'PASS' else 'FAIL' end
  || ' P4-4: admin thấy attendance_punches tất cả chi nhánh'
from public.attendance_punches;

select case when count(*) >= 3 then 'PASS' else 'FAIL' end
  || ' P4-4: admin thấy alerts tất cả chi nhánh'
from public.alerts;

-- ===== 5. Sửa công (attendance_corrections): nhân viên đề xuất -> manager duyệt, lưu old/new, chặn khi locked =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

-- Chặn INSERT trực tiếp vào attendance_corrections
do $$ begin
  begin
    insert into public.attendance_corrections(user_id, branch_id, work_date, old_values, new_values, reason, status)
    values ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', current_date,
            '{}'::jsonb, '{}'::jsonb, 'Tự duyệt', 'approved');
    raise notice 'FAIL P4-5: staff chèn trực tiếp được vào attendance_corrections';
  exception when insufficient_privilege then
    raise notice 'PASS P4-5: chặn staff INSERT trực tiếp vào attendance_corrections';
  end;
end $$;

-- Staff 1 CN1 đề xuất sửa công ngày hôm nay (quên bấm ra ca)
select case when c.status = 'pending'
  and c.old_values ? 'first_in_at'
  and c.new_values ? 'last_out_at'
  and c.reason = 'Quên bấm ra ca khi đóng quán'
  then 'PASS' else 'FAIL' end || ' P4-5: staff đề xuất sửa công lưu đủ old_values và new_values'
from public.request_attendance_correction(
  (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  now() - interval '8 hours',
  now() - interval '1 hour',
  'Quên bấm ra ca khi đóng quán',
  null
) c;

-- Staff 1 CN1 không thể tự duyệt đề xuất sửa công của mình
reset role;
insert into _p4_ids select 'corr_c1', id from public.attendance_corrections where user_id = '00000000-0000-0000-0000-0000000000c1' limit 1;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ declare v_corr uuid;
begin
  select v into v_corr from _p4_ids where k = 'corr_c1';
  begin
    perform public.review_attendance_correction(v_corr, true, 'tự duyệt');
    raise notice 'FAIL P4-5: staff tự duyệt được sửa công';
  exception when raise_exception then
    raise notice 'PASS P4-5: chặn staff tự duyệt sửa công';
  end;
end $$;

-- Staff 2 CN1 không thấy đề xuất sửa công của Staff 1 CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' P4-5: staff 2 CN1 không thấy attendance_corrections của staff 1'
from public.attendance_corrections;

-- Manager CN2 không thấy và không duyệt được sửa công của CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' P4-5: manager CN2 thấy 0 attendance_corrections CN1'
from public.attendance_corrections;

do $$ declare v_corr uuid;
begin
  select v into v_corr from _p4_ids where k = 'corr_c1';
  begin
    perform public.review_attendance_correction(v_corr, true, 'duyệt chéo');
    raise notice 'FAIL P4-5: manager CN2 duyệt được sửa công CN1';
  exception when raise_exception then
    raise notice 'PASS P4-5: chặn manager CN2 duyệt sửa công CN1';
  end;
end $$;

-- Manager CN1 duyệt sửa công -> status = approved, attendance_days cập nhật thành adjusted & worked_minutes = 420
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_corr uuid; v_res public.attendance_corrections;
begin
  select v into v_corr from _p4_ids where k = 'corr_c1';
  v_res := public.review_attendance_correction(v_corr, true, 'Đã kiểm tra camera quầy');
  if v_res.status = 'approved' and v_res.reviewed_by = '00000000-0000-0000-0000-0000000000b1' then
    raise notice 'PASS P4-5: manager CN1 duyệt sửa công thành công';
  else
    raise notice 'FAIL P4-5: manager CN1 duyệt sửa công sai trạng thái';
  end if;
end $$;

select case when count(*) = 1 and bool_and(status = 'adjusted' and worked_minutes = 420 and missing_punch_out = false)
  then 'PASS' else 'FAIL' end || ' P4-5: duyệt sửa công cập nhật attendance_days đúng worked_minutes và status=adjusted'
from public.attendance_days
where user_id = '00000000-0000-0000-0000-0000000000c1'
  and work_date = (now() at time zone 'Asia/Ho_Chi_Minh')::date;

-- ===== 6. Khóa kỳ lương (locked) chặn mọi sửa công & cập nhật attendance_days =====
-- Tạo 1 đề xuất pending cho ngày hôm nay trước khi khóa để test chặn duyệt sau khi khóa
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when c.status = 'pending' then 'PASS' else 'FAIL' end
  || ' P4-6: tạo đề xuất sửa công thứ 2 trước khi khóa kỳ'
from public.request_attendance_correction(
  (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  now() - interval '8 hours',
  now() - interval '30 minutes',
  'Đề xuất trước khi khóa kỳ',
  null
) c;

reset role;
insert into _p4_ids
select 'corr_c1_pending', id from public.attendance_corrections
where user_id = '00000000-0000-0000-0000-0000000000c1' and status = 'pending' limit 1;

-- Non-AAL2 admin không khóa được kỳ công
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","aal":"aal1"}';
do $$ begin
  begin
    perform public.lock_attendance_period(
      '11111111-1111-1111-1111-111111111111',
      (now() at time zone 'Asia/Ho_Chi_Minh')::date,
      (now() at time zone 'Asia/Ho_Chi_Minh')::date
    );
    raise notice 'FAIL P4-6: admin không có aal2 khóa được kỳ công';
  exception when raise_exception then
    raise notice 'PASS P4-6: yêu cầu admin + aal2 để khóa kỳ công';
  end;
end $$;

-- Admin có AAL2 khóa kỳ công CN1 ngày hôm nay
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","aal":"aal2"}';
select case when cnt >= 1 then 'PASS' else 'FAIL' end
  || ' P4-6: admin + aal2 khóa kỳ công thành công'
from public.lock_attendance_period(
  '11111111-1111-1111-1111-111111111111',
  (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  (now() at time zone 'Asia/Ho_Chi_Minh')::date
) cnt;

-- Khi kỳ lương đã locked: Staff không đề xuất sửa công mới được
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000c1","aal":"aal1"}';
do $$ begin
  begin
    perform public.request_attendance_correction(
      (now() at time zone 'Asia/Ho_Chi_Minh')::date,
      now() - interval '7 hours',
      now() - interval '1 hour',
      'Thử sửa sau khi khóa kỳ',
      null
    );
    raise notice 'FAIL P4-6: staff vẫn đề xuất sửa công được khi kỳ đã locked';
  exception when raise_exception then
    raise notice 'PASS P4-6: chặn đề xuất sửa công khi kỳ đã locked';
  end;
end $$;

-- Khi kỳ lương đã locked: Manager không duyệt được đề xuất pending cũ
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_corr uuid;
begin
  select v into v_corr from _p4_ids where k = 'corr_c1_pending';
  begin
    perform public.review_attendance_correction(v_corr, true, 'thử duyệt sau khóa');
    raise notice 'FAIL P4-6: manager vẫn duyệt được sửa công khi kỳ đã locked';
  exception when raise_exception then
    raise notice 'PASS P4-6: chặn manager duyệt sửa công khi kỳ đã locked';
  end;
end $$;

-- Khi kỳ lương đã locked: Staff không punch thêm vào ngày đã khóa được
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin
    perform public.punch('out', 10.7770, 106.7009, 'dev-c1-new');
    raise notice 'FAIL P4-6: vẫn punch được vào ngày công đã locked';
  exception when raise_exception then
    raise notice 'PASS P4-6: chặn punch vào ngày công đã locked';
  end;
end $$;

-- Trigger chặn sửa trực tiếp attendance_days đã locked (ngay cả superuser)
reset role;
do $$ begin
  begin
    update public.attendance_days set worked_minutes = 999
    where user_id = '00000000-0000-0000-0000-0000000000c1'
      and work_date = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
    raise notice 'FAIL P4-6: sửa trực tiếp được attendance_days đã locked';
  exception when raise_exception then
    raise notice 'PASS P4-6: trigger chặn UPDATE attendance_days đã locked';
  end;
end $$;

-- ===== 7. Selfie bật trên chi nhánh -> bắt buộc consent attendance_selfie + photo_path hợp lệ =====
update public.branches set selfie_required = true where id = '22222222-2222-2222-2222-222222222222';

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';

-- Chưa có consent & chưa có photo_path -> chặn
do $$ begin
  begin
    perform public.punch('out', 10.8231, 106.6297, 'dev-d1-cn2', null);
    raise notice 'FAIL P4-7: cho phép punch khi selfie_required=true mà không có ảnh/consent';
  exception when raise_exception then
    raise notice 'PASS P4-7: chặn punch khi selfie_required=true mà chưa đồng ý hoặc thiếu ảnh';
  end;
end $$;

-- Có photo_path nhưng chưa có consent attendance_selfie -> vẫn chặn
do $$ begin
  begin
    perform public.punch('out', 10.8231, 106.6297, 'dev-d1-cn2',
      '22222222-2222-2222-2222-222222222222/00000000-0000-0000-0000-0000000000d1/selfie1.jpg');
    raise notice 'FAIL P4-7: cho phép punch selfie khi chưa có bản ghi consents';
  exception when raise_exception then
    raise notice 'PASS P4-7: chặn punch selfie khi chưa có bản ghi consents(attendance_selfie)';
  end;
end $$;

-- Ghi consent attendance_selfie (chỉ truyền version, purpose theo GRANT thu hẹp từ 0003_p1_fixes) -> path sai prefix user khác vẫn bị chặn
insert into public.consents(version, purpose)
values ('v1', 'attendance_selfie');

do $$ begin
  begin
    perform public.punch('out', 10.8231, 106.6297, 'dev-d1-cn2',
      '22222222-2222-2222-2222-222222222222/00000000-0000-0000-0000-0000000000c1/other.jpg');
    raise notice 'FAIL P4-7: cho phép dùng photo_path của người khác';
  exception when raise_exception then
    raise notice 'PASS P4-7: chặn photo_path ngoài thư mục <branch_id>/<user_id>/ của chính mình';
  end;
end $$;

-- Đủ consent + photo_path hợp lệ -> punch out thành công với method = 'gps_selfie'
select case when (r->>'accepted')::boolean = true and (r->>'punch_id') is not null
  then 'PASS' else 'FAIL' end || ' P4-7: đủ consent và photo_path hợp lệ thì punch selfie thành công'
from (
  select public.punch(
    'out', 10.8231, 106.6297, 'dev-d1-cn2',
    '22222222-2222-2222-2222-222222222222/00000000-0000-0000-0000-0000000000d1/selfie1.jpg'
  ) as r
) t;

select case when count(*) = 1 and bool_and(method = 'gps_selfie' and photo_path is not null)
  then 'PASS' else 'FAIL' end || ' P4-7: attendance_punches lưu đúng method=gps_selfie và photo_path'
from public.attendance_punches
where user_id = '00000000-0000-0000-0000-0000000000d1' and kind = 'out';

-- ===== 8. Tài khoản bị khóa (is_active=false) & anon =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P4-8: tài khoản khóa đọc 0 devices' from public.devices;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P4-8: tài khoản khóa đọc 0 attendance_punches' from public.attendance_punches;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P4-8: tài khoản khóa đọc 0 attendance_days' from public.attendance_days;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P4-8: tài khoản khóa đọc 0 attendance_corrections' from public.attendance_corrections;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P4-8: tài khoản khóa đọc 0 alerts' from public.alerts;

do $$ begin
  begin
    perform public.register_device('dev-locked', 'Máy bị khóa');
    raise notice 'FAIL P4-8: tài khoản khóa vẫn đăng ký thiết bị được';
  exception when raise_exception then
    raise notice 'PASS P4-8: chặn tài khoản khóa gọi register_device';
  end;
end $$;

do $$ begin
  begin
    perform public.punch('in', 10.7769, 106.7009, 'dev-locked');
    raise notice 'FAIL P4-8: tài khoản khóa vẫn punch được';
  exception when raise_exception then
    raise notice 'PASS P4-8: chặn tài khoản khóa gọi punch';
  end;
end $$;

-- Anon không có quyền đọc hoặc gọi RPC
reset role; set role anon;
do $$ declare v_tbl text; v_cnt int;
begin
  foreach v_tbl in array array['devices','attendance_punches','attendance_days','attendance_corrections','alerts'] loop
    begin
      execute format('select count(*) from public.%I', v_tbl) into v_cnt;
      if v_cnt = 0 then
        raise notice 'PASS P4-8: anon đọc 0 dòng từ %', v_tbl;
      else
        raise notice 'FAIL P4-8: anon đọc được % dòng từ %', v_cnt, v_tbl;
      end if;
    exception when insufficient_privilege then
      raise notice 'PASS P4-8: anon bị chặn truy vấn %', v_tbl;
    end;
  end loop;
end $$;

do $$ begin
  begin
    perform public.punch('in', 10.7769, 106.7009, 'dev-anon');
    raise notice 'FAIL P4-8: anon gọi được punch()';
  exception when insufficient_privilege then
    raise notice 'PASS P4-8: anon bị chặn gọi punch()';
  end;
end $$;

-- ===== 9. Audit log ghi nhận các bảng mới & 100% bảng public bật RLS =====
reset role;
select case when count(distinct entity) = 5 then 'PASS' else 'FAIL' end
  || ' P4-9: audit_log ghi nhận đủ 5 bảng chấm công mới (devices, attendance_punches, attendance_days, attendance_corrections, alerts)'
from public.audit_log
where entity in ('devices','attendance_punches','attendance_days','attendance_corrections','alerts');

select case when count(*) = 0 then 'PASS' else 'FAIL' end
  || ' P4-9: mọi bảng trong schema public đều bật RLS'
from pg_tables where schemaname = 'public' and not rowsecurity;
