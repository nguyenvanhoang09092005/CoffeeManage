-- @expect-pass: 80
-- Kiểm thử RLS, audit, chống trùng ca (btree_gist EXCLUDE), đổi ca 2 chiều,
-- nghỉ phép và sửa ca sau publish cho P5 (0006_scheduling.sql):
-- shift_templates, shifts, availability, leave_requests, shift_swaps.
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

create temp table _p5_ids (k text primary key, v uuid);
grant select, insert, update on _p5_ids to authenticated;

-- ===== 0. Kiểm tra cấu trúc bắt buộc: btree_gist, RLS bật trên 5 bảng mới, legal_params =====
select case when exists (select 1 from pg_extension where extname = 'btree_gist')
  then 'PASS' else 'FAIL' end || ' P5-0: extension btree_gist đã được bật';

select case when count(*) = 5 and bool_and(relrowsecurity)
  then 'PASS' else 'FAIL' end || ' P5-0: cả 5 bảng lịch đều bật RLS'
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('shift_templates', 'shifts', 'availability', 'leave_requests', 'shift_swaps');

select case when count(*) = 1 and bool_and(needs_verification = true)
  then 'PASS' else 'FAIL' end || ' P5-0: legal_params có working_time_rules (needs_verification=true)'
from public.legal_params
where key = 'working_time_rules';

-- ===== 1. shift_templates: manager tạo/sửa CN mình, chặn CN khác & staff =====
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

insert into public.shift_templates(id, branch_id, name, start_time, end_time, role_label) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', '11111111-1111-1111-1111-111111111111', 'Ca sáng',  time '07:00', time '15:00', 'Pha chế'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', '11111111-1111-1111-1111-111111111111', 'Ca chiều', time '15:00', time '23:00', 'Phục vụ');

select case when count(*) = 2
  then 'PASS' else 'FAIL' end || ' P5-1: manager CN1 tạo và đọc được shift_templates CN1'
from public.shift_templates;

-- Manager CN1 không tạo được template cho CN2
do $$ begin
  begin
    insert into public.shift_templates(branch_id, name, start_time, end_time)
    values ('22222222-2222-2222-2222-222222222222', 'Ca lậu CN2', time '08:00', time '16:00');
    raise notice 'FAIL P5-1: manager CN1 chèn được template CN2';
  exception when insufficient_privilege then
    raise notice 'PASS P5-1: chặn manager CN1 chèn template cho CN2';
  end;
end $$;

-- Manager CN2 tạo template CN2 và không thấy template CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
insert into public.shift_templates(id, branch_id, name, start_time, end_time, role_label) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', '22222222-2222-2222-2222-222222222222', 'Ca CN2', time '07:00', time '15:00', 'Pha chế');

select case when count(*) = 1 and bool_and(branch_id = '22222222-2222-2222-2222-222222222222')
  then 'PASS' else 'FAIL' end || ' P5-1: manager CN2 chỉ thấy shift_templates CN2'
from public.shift_templates;

-- Staff CN1 đọc được template CN1 nhưng không được thêm/sửa/xóa
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when count(*) = 2 and bool_and(branch_id = '11111111-1111-1111-1111-111111111111')
  then 'PASS' else 'FAIL' end || ' P5-1: staff CN1 đọc được template CN1, không thấy CN2'
from public.shift_templates;

do $$ begin
  begin
    insert into public.shift_templates(branch_id, name, start_time, end_time)
    values ('11111111-1111-1111-1111-111111111111', 'Ca tự tạo', time '08:00', time '12:00');
    raise notice 'FAIL P5-1: staff thêm được shift_templates';
  exception when insufficient_privilege then
    raise notice 'PASS P5-1: chặn staff thêm shift_templates';
  end;
end $$;

-- ===== 2. shifts: chỉ ghi qua RPC, EXCLUDE constraint chống trùng ca, draft/publish =====
-- Staff không được INSERT trực tiếp vào shifts
do $$ begin
  begin
    insert into public.shifts(branch_id, user_id, start_at, end_at)
    values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1',
            timestamptz '2026-12-21 07:00+07', timestamptz '2026-12-21 15:00+07');
    raise notice 'FAIL P5-2: staff chèn trực tiếp được vào shifts';
  exception when insufficient_privilege then
    raise notice 'PASS P5-2: chặn staff INSERT trực tiếp vào shifts';
  end;
end $$;

-- Staff không được gọi save_shift
do $$ begin
  begin
    perform public.save_shift(
      null,
      '11111111-1111-1111-1111-111111111111',
      '00000000-0000-0000-0000-0000000000c1',
      timestamptz '2026-12-21 07:00+07',
      timestamptz '2026-12-21 15:00+07',
      null, 'Pha chế', null, null
    );
    raise notice 'FAIL P5-2: staff gọi save_shift thành công';
  exception when raise_exception then
    raise notice 'PASS P5-2: chặn staff gọi save_shift';
  end;
end $$;

-- Manager CN1 xếp ca draft cho Staff 1 và Staff 2 CN1 (tuần 2026-12-21..2026-12-27)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

do $$ declare v_s1 public.shifts; v_s2 public.shifts; v_s3 public.shifts;
begin
  v_s1 := public.save_shift(
    null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1',
    timestamptz '2026-12-21 07:00+07', timestamptz '2026-12-21 15:00+07',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Pha chế', 'Ca sáng T2', null
  );
  insert into _p5_ids values ('s_c1_mon', v_s1.id);

  v_s2 := public.save_shift(
    null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c2',
    timestamptz '2026-12-21 15:00+07', timestamptz '2026-12-21 23:00+07',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'Phục vụ', 'Ca chiều T2', null
  );
  insert into _p5_ids values ('s_c2_mon', v_s2.id);

  -- Ca liền kề [15:00, 23:00) sau [07:00, 15:00) cho cùng user phải được phép ở tầng range [)
  v_s3 := public.save_shift(
    null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1',
    timestamptz '2026-12-22 07:00+07', timestamptz '2026-12-22 15:00+07',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Pha chế', 'Ca sáng T3', null
  );
  insert into _p5_ids values ('s_c1_tue', v_s3.id);

  if v_s1.status = 'draft' and v_s2.status = 'draft' and v_s3.status = 'draft' then
    raise notice 'PASS P5-2: manager CN1 xếp 3 ca draft thành công';
  else
    raise notice 'FAIL P5-2: trạng thái ca mới không phải draft';
  end if;
end $$;

-- Trùng ca theo user BỊ DB CHẶN bởi EXCLUDE USING gist (exclusion_violation / 23P01)
do $$ begin
  begin
    perform public.save_shift(
      null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1',
      timestamptz '2026-12-21 13:00+07', timestamptz '2026-12-21 19:00+07',
      null, 'Pha chế', 'Ca trùng giờ', null
    );
    raise notice 'FAIL P5-2: DB cho phép xếp trùng ca cùng nhân viên';
  exception when exclusion_violation then
    raise notice 'PASS P5-2: DB chặn trùng ca cùng nhân viên (exclusion_violation)';
  end;
end $$;

-- Manager CN1 không được xếp ca cho nhân viên CN2 hoặc tài khoản bị khóa
do $$ begin
  begin
    perform public.save_shift(
      null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000d1',
      timestamptz '2026-12-23 07:00+07', timestamptz '2026-12-23 15:00+07',
      null, 'Pha chế', null, null
    );
    raise notice 'FAIL P5-2: manager CN1 xếp ca được cho staff CN2';
  exception when raise_exception then
    raise notice 'PASS P5-2: chặn manager CN1 xếp ca cho staff CN2';
  end;
end $$;

do $$ begin
  begin
    perform public.save_shift(
      null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000e1',
      timestamptz '2026-12-23 07:00+07', timestamptz '2026-12-23 15:00+07',
      null, 'Pha chế', null, null
    );
    raise notice 'FAIL P5-2: manager CN1 xếp ca được cho tài khoản bị khóa';
  exception when raise_exception then
    raise notice 'PASS P5-2: chặn xếp ca cho tài khoản bị khóa';
  end;
end $$;

-- Trước khi publish: staff CN1 KHÔNG thấy ca draft
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P5-2: staff không thấy ca ở trạng thái draft'
from public.shifts;

-- Manager CN2 cũng không thấy ca CN1 và không publish được CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P5-2: manager CN2 không thấy shifts CN1'
from public.shifts;

do $$ begin
  begin
    perform public.publish_week_shifts('11111111-1111-1111-1111-111111111111', date '2026-12-21');
    raise notice 'FAIL P5-2: manager CN2 publish được lịch CN1';
  exception when raise_exception then
    raise notice 'PASS P5-2: chặn manager CN2 publish lịch CN1';
  end;
end $$;

-- Manager CN1 publish tuần 2026-12-21
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select case when public.publish_week_shifts('11111111-1111-1111-1111-111111111111', date '2026-12-21') = 3
  then 'PASS' else 'FAIL' end || ' P5-2: manager CN1 publish 3 ca tuần 2026-12-21';

-- Sau publish: staff CN1 thấy lịch của mình + đồng nghiệp CN1 (3 ca) và đọc tên đồng nghiệp CN1 (không lộ phone)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select case when count(*) = 3 and bool_and(branch_id = '11111111-1111-1111-1111-111111111111' and status = 'published')
  then 'PASS' else 'FAIL' end || ' P5-2: staff CN1 xem được lịch đã publish của chi nhánh CN1'
from public.shifts;

select case when count(*) >= 3 and bool_and(id <> '00000000-0000-0000-0000-0000000000d1' and id <> '00000000-0000-0000-0000-0000000000e1')
  then 'PASS' else 'FAIL' end || ' P5-2: list_branch_coworkers chỉ trả nhân viên active cùng chi nhánh'
from public.list_branch_coworkers(null);

-- Staff CN2 không thấy shifts của CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P5-2: staff CN2 không thấy shifts CN1'
from public.shifts;

-- ===== 3. Sửa ca sau publish: bắt buộc lý do + không cho delete ca published =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

-- Sửa ca published KHÔNG có lý do -> bị chặn
do $$ declare v_id uuid;
begin
  select v into v_id from _p5_ids where k = 's_c1_tue';
  begin
    perform public.save_shift(
      v_id, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1',
      timestamptz '2026-12-22 08:00+07', timestamptz '2026-12-22 16:00+07',
      null, 'Pha chế', null, null
    );
    raise notice 'FAIL P5-3: sửa ca published không có lý do vẫn thành công';
  exception when raise_exception then
    raise notice 'PASS P5-3: chặn sửa ca published khi thiếu lý do';
  end;
end $$;

-- Xóa cứng ca published -> bị chặn
do $$ declare v_id uuid;
begin
  select v into v_id from _p5_ids where k = 's_c1_tue';
  begin
    perform public.delete_draft_shift(v_id);
    raise notice 'FAIL P5-3: xóa cứng được ca đã publish';
  exception when raise_exception then
    raise notice 'PASS P5-3: chặn xóa cứng ca đã publish';
  end;
end $$;

-- Sửa ca published CÓ lý do -> thành công và lưu last_change_reason
do $$ declare v_id uuid; v_res public.shifts;
begin
  select v into v_id from _p5_ids where k = 's_c1_tue';
  v_res := public.save_shift(
    v_id, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1',
    timestamptz '2026-12-22 08:00+07', timestamptz '2026-12-22 16:00+07',
    null, 'Pha chế', 'Đổi giờ theo lượng khách', 'Điều chỉnh giờ mở cửa sự kiện'
  );
  if v_res.last_change_reason = 'Điều chỉnh giờ mở cửa sự kiện' and v_res.start_at = timestamptz '2026-12-22 08:00+07' then
    raise notice 'PASS P5-3: sửa ca published có lý do thành công và lưu lý do';
  else
    raise notice 'FAIL P5-3: sửa ca published không lưu đúng lý do';
  end if;
end $$;

-- Sao chép tuần trước (2026-12-21 -> 2026-12-28) tạo 3 ca draft
select case when public.copy_previous_week_shifts('11111111-1111-1111-1111-111111111111', date '2026-12-28') = 3
  then 'PASS' else 'FAIL' end || ' P5-3: copy_previous_week_shifts tạo 3 ca draft cho tuần kế tiếp';

select case when count(*) = 3 and bool_and(status = 'draft')
  then 'PASS' else 'FAIL' end || ' P5-3: các ca sao chép ở trạng thái draft'
from public.shifts
where start_at >= timestamptz '2026-12-28 00:00+07' and start_at < timestamptz '2027-01-04 00:00+07';

-- Xóa 1 ca draft thành công
do $$ declare v_draft uuid;
begin
  select id into v_draft from public.shifts
   where status = 'draft' and start_at >= timestamptz '2026-12-28 00:00+07'
   limit 1;
  perform public.delete_draft_shift(v_draft);
  if not exists (select 1 from public.shifts where id = v_draft) then
    raise notice 'PASS P5-3: delete_draft_shift xóa được ca draft';
  else
    raise notice 'FAIL P5-3: delete_draft_shift không xóa ca draft';
  end if;
end $$;

-- Hủy ca đã publish thiếu lý do -> bị chặn; có lý do -> thành công
do $$ declare v_pub public.shifts; v_cancelled public.shifts;
begin
  v_pub := public.save_shift(
    null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c2',
    timestamptz '2026-12-26 07:00+07', timestamptz '2026-12-26 11:00+07',
    null, 'Phục vụ', 'Ca test hủy sau publish', null
  );
  perform public.publish_week_shifts('11111111-1111-1111-1111-111111111111', date '2026-12-21');
  begin
    perform public.cancel_shift(v_pub.id, '');
    raise notice 'FAIL P5-3: hủy ca published không lý do vẫn thành công';
  exception when raise_exception then
    raise notice 'PASS P5-3: chặn hủy ca published khi thiếu lý do';
  end;
  v_cancelled := public.cancel_shift(v_pub.id, 'Quán đóng cửa bảo trì điện');
  if v_cancelled.status = 'cancelled' and v_cancelled.last_change_reason = 'Quán đóng cửa bảo trì điện' then
    raise notice 'PASS P5-3: hủy ca published có lý do thành công và lưu vết';
  else
    raise notice 'FAIL P5-3: hủy ca published không lưu đúng lý do';
  end if;
end $$;

-- ===== 4. availability: staff đăng ký giờ rảnh của mình, không sửa của người khác =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
insert into public.availability(id, user_id, branch_id, weekday, start_time, end_time, is_available, note)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', '00000000-0000-0000-0000-0000000000c1',
        '11111111-1111-1111-1111-111111111111', 1, time '07:00', time '17:00', true, 'Rảnh ca sáng/chiều');

select case when count(*) = 1
  then 'PASS' else 'FAIL' end || ' P5-4: staff CN1 thêm và đọc availability của mình'
from public.availability;

-- Staff 1 không chèn được availability cho Staff 2
do $$ begin
  begin
    insert into public.availability(user_id, branch_id, weekday, start_time, end_time)
    values ('00000000-0000-0000-0000-0000000000c2', '11111111-1111-1111-1111-111111111111', 2, time '07:00', time '15:00');
    raise notice 'FAIL P5-4: staff 1 chèn availability hộ staff 2';
  exception when insufficient_privilege then
    raise notice 'PASS P5-4: chặn staff 1 chèn availability hộ staff 2';
  end;
end $$;

-- Staff 2 không thấy và không sửa được availability của Staff 1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P5-4: staff 2 không thấy availability của staff 1'
from public.availability;

update public.availability set note = 'hack' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1';
-- Manager CN1 thấy availability của nhân viên CN1, không bị staff 2 sửa
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select case when count(*) = 1 and bool_and(note = 'Rảnh ca sáng/chiều')
  then 'PASS' else 'FAIL' end || ' P5-4: manager CN1 thấy availability CN1 và staff 2 không sửa được'
from public.availability;

-- Manager CN2 không thấy availability CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P5-4: manager CN2 không thấy availability CN1'
from public.availability;

-- ===== 5. leave_requests: staff xin nghỉ -> manager duyệt -> tự hủy ca trùng trong khoảng nghỉ =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

-- Chặn INSERT trực tiếp vào leave_requests
do $$ begin
  begin
    insert into public.leave_requests(user_id, branch_id, kind, start_at, end_at, reason, status)
    values ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111',
            'annual', timestamptz '2026-12-22 00:00+07', timestamptz '2026-12-22 23:59+07', 'Tự duyệt', 'approved');
    raise notice 'FAIL P5-5: staff chèn trực tiếp được vào leave_requests';
  exception when insufficient_privilege then
    raise notice 'PASS P5-5: chặn staff INSERT trực tiếp vào leave_requests';
  end;
end $$;

-- Staff 1 gửi đơn xin nghỉ ngày 2026-12-22 qua RPC
do $$ declare v_lr public.leave_requests;
begin
  v_lr := public.request_leave(
    'annual',
    timestamptz '2026-12-22 00:00+07',
    timestamptz '2026-12-22 23:59+07',
    'Nghỉ việc gia đình'
  );
  insert into _p5_ids values ('leave_c1', v_lr.id);
  if v_lr.status = 'pending' and v_lr.user_id = '00000000-0000-0000-0000-0000000000c1' then
    raise notice 'PASS P5-5: staff 1 tạo đơn xin nghỉ pending qua RPC';
  else
    raise notice 'FAIL P5-5: đơn xin nghỉ không đúng trạng thái pending';
  end if;
end $$;

-- Staff 1 không tự duyệt đơn nghỉ của mình
do $$ declare v_id uuid;
begin
  select v into v_id from _p5_ids where k = 'leave_c1';
  begin
    perform public.review_leave_request(v_id, true, 'tự duyệt');
    raise notice 'FAIL P5-5: staff tự duyệt được đơn nghỉ';
  exception when raise_exception then
    raise notice 'PASS P5-5: chặn staff tự duyệt đơn nghỉ';
  end;
end $$;

-- Staff 2 không thấy đơn nghỉ của Staff 1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P5-5: staff 2 không thấy đơn nghỉ của staff 1'
from public.leave_requests;

-- Manager CN2 không thấy và không duyệt được đơn nghỉ CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P5-5: manager CN2 không thấy đơn nghỉ CN1'
from public.leave_requests;

do $$ declare v_id uuid;
begin
  select v into v_id from _p5_ids where k = 'leave_c1';
  begin
    perform public.review_leave_request(v_id, true, 'CN2 duyệt lậu');
    raise notice 'FAIL P5-5: manager CN2 duyệt được đơn nghỉ CN1';
  exception when raise_exception then
    raise notice 'PASS P5-5: chặn manager CN2 duyệt đơn nghỉ CN1';
  end;
end $$;

-- Manager CN1 duyệt đơn nghỉ -> cập nhật trạng thái approved và hủy ca s_c1_tue trùng ngày nghỉ
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_id uuid; v_s_tue uuid; v_lr public.leave_requests; v_status public.shift_status;
begin
  select v into v_id from _p5_ids where k = 'leave_c1';
  select v into v_s_tue from _p5_ids where k = 's_c1_tue';
  v_lr := public.review_leave_request(v_id, true, 'Đã duyệt, bố trí người thay');
  select status into v_status from public.shifts where id = v_s_tue;
  if v_lr.status = 'approved' and v_status = 'cancelled' then
    raise notice 'PASS P5-5: manager CN1 duyệt nghỉ phép và tự hủy ca trùng ngày nghỉ';
  else
    raise notice 'FAIL P5-5: duyệt nghỉ phép không cập nhật đúng lịch (lr=%, shift=%)', v_lr.status, v_status;
  end if;
end $$;

-- ===== 6. shift_swaps: đổi ca hai chiều đúng (kể cả khi giờ 2 ca giao nhau!) =====
-- Tạo thêm 2 ca giao giờ nhau (08:00-16:00 cho c1 và 10:00-18:00 cho c2 ngày 2026-12-24) rồi publish để test đổi ca 2 chiều có defer EXCLUDE
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_a public.shifts; v_b public.shifts;
begin
  v_a := public.save_shift(
    null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1',
    timestamptz '2026-12-24 08:00+07', timestamptz '2026-12-24 16:00+07',
    null, 'Pha chế', 'Ca giao nhau A', null
  );
  v_b := public.save_shift(
    null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c2',
    timestamptz '2026-12-24 10:00+07', timestamptz '2026-12-24 18:00+07',
    null, 'Phục vụ', 'Ca giao nhau B', null
  );
  insert into _p5_ids values ('s_swap_a', v_a.id), ('s_swap_b', v_b.id);
  perform public.publish_week_shifts('11111111-1111-1111-1111-111111111111', date '2026-12-21');
  raise notice 'PASS P5-6: chuẩn bị 2 ca giao giờ đã publish để test đổi ca 2 chiều';
end $$;

-- Staff 1 xin đổi ca 2 chiều với Staff 2 (nhưng không thể xin đổi hộ ca của Staff 2)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';

-- Chặn INSERT trực tiếp vào shift_swaps
do $$ declare v_a uuid; v_b uuid;
begin
  select v into v_a from _p5_ids where k = 's_swap_a';
  select v into v_b from _p5_ids where k = 's_swap_b';
  begin
    insert into public.shift_swaps(branch_id, requester_id, requester_shift_id, target_user_id, target_shift_id, reason, status)
    values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c1', v_a,
            '00000000-0000-0000-0000-0000000000c2', v_b, 'Tự duyệt', 'approved');
    raise notice 'FAIL P5-6: staff chèn trực tiếp được vào shift_swaps';
  exception when insufficient_privilege then
    raise notice 'PASS P5-6: chặn staff INSERT trực tiếp vào shift_swaps';
  end;
end $$;

-- Chặn Staff 1 xin đổi ca KHÔNG phải của mình
do $$ declare v_a uuid; v_b uuid;
begin
  select v into v_a from _p5_ids where k = 's_swap_a';
  select v into v_b from _p5_ids where k = 's_swap_b';
  begin
    perform public.request_shift_swap(v_b, '00000000-0000-0000-0000-0000000000c2', v_a, 'Đổi hộ người khác');
    raise notice 'FAIL P5-6: staff 1 xin đổi ca của staff 2 được';
  exception when raise_exception then
    raise notice 'PASS P5-6: chặn staff xin đổi ca không phải của mình';
  end;
end $$;

-- Chặn đổi ca xuyên chi nhánh (target là staff CN2)
do $$ declare v_a uuid;
begin
  select v into v_a from _p5_ids where k = 's_swap_a';
  begin
    perform public.request_shift_swap(v_a, '00000000-0000-0000-0000-0000000000d1', null, 'Đổi sang CN2');
    raise notice 'FAIL P5-6: staff CN1 xin đổi ca với staff CN2 được';
  exception when raise_exception then
    raise notice 'PASS P5-6: chặn xin đổi ca xuyên chi nhánh';
  end;
end $$;

-- Staff 1 gửi yêu cầu đổi ca 2 chiều hợp lệ (s_swap_a <-> s_swap_b)
do $$ declare v_a uuid; v_b uuid; v_sw public.shift_swaps;
begin
  select v into v_a from _p5_ids where k = 's_swap_a';
  select v into v_b from _p5_ids where k = 's_swap_b';
  v_sw := public.request_shift_swap(v_a, '00000000-0000-0000-0000-0000000000c2', v_b, 'Có lịch học buổi sáng');
  insert into _p5_ids values ('swap_2way', v_sw.id);
  if v_sw.status = 'pending' and v_sw.target_shift_id = v_b then
    raise notice 'PASS P5-6: staff 1 tạo yêu cầu đổi ca 2 chiều pending';
  else
    raise notice 'FAIL P5-6: yêu cầu đổi ca 2 chiều sai trạng thái';
  end if;
end $$;

-- Staff 2 (target_user_id) thấy được yêu cầu đổi ca liên quan tới mình, nhưng không tự duyệt
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select case when count(*) = 1
  then 'PASS' else 'FAIL' end || ' P5-6: staff 2 (người được đề nghị đổi) thấy yêu cầu đổi ca'
from public.shift_swaps;

do $$ declare v_sw uuid;
begin
  select v into v_sw from _p5_ids where k = 'swap_2way';
  begin
    perform public.review_shift_swap(v_sw, true, 'staff 2 tự duyệt');
    raise notice 'FAIL P5-6: staff 2 tự duyệt đổi ca được';
  exception when raise_exception then
    raise notice 'PASS P5-6: chặn staff 2 duyệt đổi ca';
  end;
end $$;

-- Manager CN2 không thấy và không duyệt được shift_swaps CN1
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
select case when count(*) = 0
  then 'PASS' else 'FAIL' end || ' P5-6: manager CN2 không thấy shift_swaps CN1'
from public.shift_swaps;

do $$ declare v_sw uuid;
begin
  select v into v_sw from _p5_ids where k = 'swap_2way';
  begin
    perform public.review_shift_swap(v_sw, true, 'CN2 duyệt lậu');
    raise notice 'FAIL P5-6: manager CN2 duyệt được shift_swap CN1';
  exception when raise_exception then
    raise notice 'PASS P5-6: chặn manager CN2 duyệt shift_swap CN1';
  end;
end $$;

-- Manager CN1 duyệt đổi ca 2 chiều -> cả 2 ca hoán đổi user_id chính xác, lưu lý do
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_sw uuid; v_a uuid; v_b uuid; v_res public.shift_swaps; v_ua uuid; v_ub uuid; v_ra text; v_rb text;
begin
  select v into v_sw from _p5_ids where k = 'swap_2way';
  select v into v_a from _p5_ids where k = 's_swap_a';
  select v into v_b from _p5_ids where k = 's_swap_b';
  v_res := public.review_shift_swap(v_sw, true, 'Đồng ý đổi ca 2 chiều');
  select user_id, last_change_reason into v_ua, v_ra from public.shifts where id = v_a;
  select user_id, last_change_reason into v_ub, v_rb from public.shifts where id = v_b;
  if v_res.status = 'approved'
     and v_ua = '00000000-0000-0000-0000-0000000000c2'
     and v_ub = '00000000-0000-0000-0000-0000000000c1'
     and length(trim(coalesce(v_ra, ''))) >= 3
     and length(trim(coalesce(v_rb, ''))) >= 3 then
    raise notice 'PASS P5-6: duyệt đổi ca 2 chiều hoán đổi đúng user_id hai ca (kể cả ca giao giờ) và lưu lý do';
  else
    raise notice 'FAIL P5-6: đổi ca 2 chiều sai (status=%, ua=%, ub=%)', v_res.status, v_ua, v_ub;
  end if;
end $$;

-- Nếu đổi ca gây trùng với một ca THỨ 3 của đối phương -> DB vẫn phải CHẶN (exclusion_violation)
-- s_c1_mon (07:00-15:00 T2) của c1; s_c2_mon (15:00-23:00 T2) của c2.
-- Thêm ca thứ 3 cho c2 ngày 2026-12-21 08:00-12:00 (không trùng s_c2_mon), publish, rồi c1 xin nhường s_c1_mon cho c2 -> duyệt phải bị chặn!
do $$ declare v_c2_extra public.shifts;
begin
  v_c2_extra := public.save_shift(
    null, '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c2',
    timestamptz '2026-12-21 08:00+07', timestamptz '2026-12-21 12:00+07',
    null, 'Phục vụ', 'Ca phụ sáng T2', null
  );
  perform public.publish_week_shifts('11111111-1111-1111-1111-111111111111', date '2026-12-21');
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ declare v_mon uuid; v_sw public.shift_swaps;
begin
  select v into v_mon from _p5_ids where k = 's_c1_mon';
  v_sw := public.request_shift_swap(v_mon, '00000000-0000-0000-0000-0000000000c2', null, 'Nhường ca sáng T2');
  insert into _p5_ids values ('swap_conflict', v_sw.id);
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare v_sw uuid;
begin
  select v into v_sw from _p5_ids where k = 'swap_conflict';
  begin
    perform public.review_shift_swap(v_sw, true, 'Thử duyệt ca bị trùng');
    raise notice 'FAIL P5-6: duyệt đổi ca trùng với ca thứ 3 vẫn thành công';
  exception when exclusion_violation then
    raise notice 'PASS P5-6: DB chặn duyệt đổi ca khi đối phương có ca thứ 3 trùng giờ';
  end;
end $$;

-- ===== 7. Tài khoản bị khóa (is_active = false) bị chặn toàn bộ 5 bảng & RPC =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P5-7: locked user đọc 0 shift_templates' from public.shift_templates;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P5-7: locked user đọc 0 shifts' from public.shifts;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P5-7: locked user đọc 0 availability' from public.availability;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P5-7: locked user đọc 0 leave_requests' from public.leave_requests;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P5-7: locked user đọc 0 shift_swaps' from public.shift_swaps;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P5-7: locked user gọi list_branch_coworkers trả 0 dòng' from public.list_branch_coworkers(null);

do $$ begin
  begin
    perform public.request_leave('annual', timestamptz '2026-12-25 00:00+07', timestamptz '2026-12-25 23:59+07', 'Khóa rồi vẫn xin');
    raise notice 'FAIL P5-7: locked user gửi được đơn xin nghỉ';
  exception when raise_exception then
    raise notice 'PASS P5-7: chặn locked user gọi request_leave';
  end;
end $$;

do $$ declare v_a uuid;
begin
  select v into v_a from _p5_ids where k = 's_swap_a';
  begin
    perform public.request_shift_swap(v_a, '00000000-0000-0000-0000-0000000000c1', null, 'Khóa rồi vẫn đổi');
    raise notice 'FAIL P5-7: locked user gọi được request_shift_swap';
  exception when raise_exception then
    raise notice 'PASS P5-7: chặn locked user gọi request_shift_swap';
  end;
end $$;

do $$ begin
  begin
    insert into public.availability(user_id, branch_id, weekday, start_time, end_time)
    values ('00000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 3, time '07:00', time '12:00');
    raise notice 'FAIL P5-7: locked user chèn được availability';
  exception when insufficient_privilege then
    raise notice 'PASS P5-7: chặn locked user chèn availability';
  end;
end $$;

-- ===== 8. Admin đọc toàn hệ thống + audit_log đủ 5 bảng mới (với AAL2) =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal2';

select case when count(*) = 3 then 'PASS' else 'FAIL' end || ' P5-8: admin đọc shift_templates mọi chi nhánh (CN1+CN2)' from public.shift_templates;
select case when count(*) >= 5 then 'PASS' else 'FAIL' end || ' P5-8: admin đọc toàn bộ shifts' from public.shifts;
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' P5-8: admin đọc toàn bộ availability' from public.availability;
select case when count(*) = 1 then 'PASS' else 'FAIL' end || ' P5-8: admin đọc toàn bộ leave_requests' from public.leave_requests;
select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' P5-8: admin đọc toàn bộ shift_swaps' from public.shift_swaps;

-- Admin xếp ca được cho CN2
do $$ declare v_cn2 public.shifts;
begin
  v_cn2 := public.save_shift(
    null, '22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-0000000000d1',
    timestamptz '2026-12-21 07:00+07', timestamptz '2026-12-21 15:00+07',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'Pha chế', 'Admin xếp CN2', null
  );
  if v_cn2.branch_id = '22222222-2222-2222-2222-222222222222' then
    raise notice 'PASS P5-8: admin xếp ca được cho chi nhánh CN2';
  else
    raise notice 'FAIL P5-8: admin không xếp ca được cho CN2';
  end if;
end $$;

-- Audit log ghi đầy đủ cả 5 bảng mới
select case when count(*) >= 3 then 'PASS' else 'FAIL' end || ' P5-8: audit_log ghi nhận shift_templates'
from public.audit_log where entity = 'shift_templates';

select case when count(*) >= 6 then 'PASS' else 'FAIL' end || ' P5-8: audit_log ghi nhận shifts (gồm sửa sau publish & đổi ca)'
from public.audit_log where entity = 'shifts';

select case when count(*) >= 1 then 'PASS' else 'FAIL' end || ' P5-8: audit_log ghi nhận availability'
from public.audit_log where entity = 'availability';

select case when count(*) >= 2 then 'PASS' else 'FAIL' end || ' P5-8: audit_log ghi nhận leave_requests'
from public.audit_log where entity = 'leave_requests';

select case when count(*) >= 2 then 'PASS' else 'FAIL' end || ' P5-8: audit_log ghi nhận shift_swaps'
from public.audit_log where entity = 'shift_swaps';

-- Kiểm tra sự tích hợp P4 lookup_scheduled_shift tìm thấy ca đã publish từ public.shifts
reset role;
select case when count(*) = 1
  then 'PASS' else 'FAIL' end || ' P5-8: app.lookup_scheduled_shift (P4) tự đối chiếu được ca published ở P5'
from app.lookup_scheduled_shift(
  '00000000-0000-0000-0000-0000000000c1',
  '11111111-1111-1111-1111-111111111111',
  date '2026-12-21',
  timestamptz '2026-12-21 07:05+07'
);

-- ===== 9. Anon bị chặn toàn bộ 5 bảng & RPC =====
set role anon;
do $$ begin
  begin
    perform * from public.shift_templates;
    raise notice 'FAIL P5-9: anon đọc được shift_templates';
  exception when insufficient_privilege then
    raise notice 'PASS P5-9: chặn anon đọc shift_templates';
  end;
  begin
    perform * from public.shifts;
    raise notice 'FAIL P5-9: anon đọc được shifts';
  exception when insufficient_privilege then
    raise notice 'PASS P5-9: chặn anon đọc shifts';
  end;
  begin
    perform * from public.availability;
    raise notice 'FAIL P5-9: anon đọc được availability';
  exception when insufficient_privilege then
    raise notice 'PASS P5-9: chặn anon đọc availability';
  end;
  begin
    perform * from public.leave_requests;
    raise notice 'FAIL P5-9: anon đọc được leave_requests';
  exception when insufficient_privilege then
    raise notice 'PASS P5-9: chặn anon đọc leave_requests';
  end;
  begin
    perform * from public.shift_swaps;
    raise notice 'FAIL P5-9: anon đọc được shift_swaps';
  exception when insufficient_privilege then
    raise notice 'PASS P5-9: chặn anon đọc shift_swaps';
  end;
  begin
    perform * from public.list_branch_coworkers(null);
    raise notice 'FAIL P5-9: anon gọi được list_branch_coworkers';
  exception when insufficient_privilege then
    raise notice 'PASS P5-9: chặn anon gọi list_branch_coworkers';
  end;
  begin
    perform public.request_leave('annual', timestamptz '2026-12-26 00:00+07', timestamptz '2026-12-26 23:59+07', 'anon');
    raise notice 'FAIL P5-9: anon gọi được request_leave';
  exception when insufficient_privilege then
    raise notice 'PASS P5-9: chặn anon gọi request_leave';
  end;
end $$;

reset role;
