-- 0005_attendance.sql — Phase P4: Chấm công (giờ server, geofence, đăng ký thiết bị,
-- punch append-only, tổng hợp ngày công, đề xuất sửa công old/new, cảnh báo bất thường,
-- khóa kỳ lương và bucket private selfie mặc định TẮT).
-- Lưu ý đánh số: 0004_order_kds_payments.sql đã dùng ở P3 (do 0003_p1_fixes.sql ở P1).

-- ───────────── 1. Kiểu dữ liệu & cờ cấu hình chi nhánh ─────────────
create type public.punch_kind as enum ('in', 'out');
create type public.device_status as enum ('pending', 'active', 'revoked', 'rejected');
create type public.correction_status as enum ('pending', 'approved', 'rejected');
create type public.alert_kind as enum (
  'out_of_geofence',
  'shared_device',
  'off_shift',
  'rapid_punch',
  'unregistered_device'
);
create type public.alert_status as enum ('open', 'acknowledged', 'resolved');

-- Selfie MẶC ĐỊNH TẮT trên mọi chi nhánh (Luật BVDLCN 91/2025/QH15: dữ liệu sinh trắc nhạy cảm)
alter table public.branches
  add column if not exists selfie_required boolean not null default false;

-- ───────────── 2. Bảng chấm công, thiết bị, sửa công & cảnh báo ─────────────
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  device_id text not null check (length(trim(device_id)) between 4 and 128),
  device_label text check (device_label is null or length(device_label) <= 120),
  status public.device_status not null default 'pending',
  requested_at timestamptz not null default now(),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  revoked_at timestamptz,
  note text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now()
);
-- Mỗi nhân viên chỉ có tối đa 1 thiết bị active tại một thời điểm
create unique index devices_user_active_uidx on public.devices (user_id) where status = 'active';
create index devices_device_active_idx on public.devices (device_id) where status = 'active';
create index devices_branch_status_idx on public.devices (branch_id, status, requested_at desc);

create table public.attendance_punches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  branch_id uuid not null references public.branches(id),
  kind public.punch_kind not null,
  server_at timestamptz not null default now(),
  work_date date not null,
  lat double precision,
  lng double precision,
  distance_m int check (distance_m is null or distance_m >= 0),
  device_id text not null check (length(trim(device_id)) between 4 and 128),
  device_row_id uuid references public.devices(id),
  ip inet,
  method text not null default 'gps' check (method in ('gps', 'gps_selfie')),
  photo_path text check (photo_path is null or length(photo_path) <= 500),
  shift_id uuid,
  created_at timestamptz not null default now()
);
create index attendance_punches_user_server_idx on public.attendance_punches (user_id, server_at desc);
create index attendance_punches_branch_date_idx on public.attendance_punches (branch_id, work_date desc, server_at desc);
create index attendance_punches_user_date_idx on public.attendance_punches (user_id, work_date);

-- Bất biến tuyệt đối: chỉ thêm, chặn UPDATE/DELETE ở tầng trigger
create trigger attendance_punches_immutable before update or delete on public.attendance_punches
  for each row execute function app.deny_mutation();

create table public.attendance_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  branch_id uuid not null references public.branches(id),
  work_date date not null,
  shift_id uuid,
  scheduled_start_at timestamptz,
  scheduled_end_at timestamptz,
  first_in_at timestamptz,
  last_out_at timestamptz,
  late_minutes int not null default 0 check (late_minutes >= 0),
  early_leave_minutes int not null default 0 check (early_leave_minutes >= 0),
  worked_minutes int not null default 0 check (worked_minutes >= 0),
  ot_minutes int not null default 0 check (ot_minutes >= 0),
  night_minutes int not null default 0 check (night_minutes >= 0),
  missing_punch_out boolean not null default false,
  status text not null default 'open' check (status in ('open', 'complete', 'incomplete', 'adjusted')),
  is_locked boolean not null default false,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, work_date)
);
create index attendance_days_branch_date_idx on public.attendance_days (branch_id, work_date desc);

create or replace function app.guard_locked_attendance_day() returns trigger
language plpgsql as $$
begin
  if old.is_locked then
    raise exception 'payroll period locked';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger attendance_days_locked_guard before update or delete on public.attendance_days
  for each row execute function app.guard_locked_attendance_day();

create table public.attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  branch_id uuid not null references public.branches(id),
  work_date date not null,
  attendance_day_id uuid references public.attendance_days(id),
  punch_id uuid references public.attendance_punches(id),
  old_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null,
  reason text not null check (length(trim(reason)) between 3 and 500),
  status public.correction_status not null default 'pending',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index attendance_corrections_branch_status_idx on public.attendance_corrections (branch_id, status, created_at desc);
create index attendance_corrections_user_date_idx on public.attendance_corrections (user_id, work_date desc);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  user_id uuid references public.profiles(id),
  kind public.alert_kind not null,
  severity text not null default 'warning' check (severity in ('info', 'warning', 'critical')),
  message text not null check (length(trim(message)) between 1 and 500),
  metadata jsonb not null default '{}'::jsonb,
  status public.alert_status not null default 'open',
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null or length(resolution_note) <= 500),
  created_at timestamptz not null default now()
);
create index alerts_branch_status_idx on public.alerts (branch_id, status, created_at desc);
create index alerts_user_created_idx on public.alerts (user_id, created_at desc);

-- ───────────── 3. Audit triggers ─────────────
create trigger audit_devices
  after insert or update or delete on public.devices
  for each row execute function app.audit();

create trigger audit_attendance_punches
  after insert on public.attendance_punches
  for each row execute function app.audit();

create trigger audit_attendance_days
  after insert or update or delete on public.attendance_days
  for each row execute function app.audit();

create trigger audit_attendance_corrections
  after insert or update or delete on public.attendance_corrections
  for each row execute function app.audit();

create trigger audit_alerts
  after insert or update or delete on public.alerts
  for each row execute function app.audit();

-- ───────────── 4. Hàm nội bộ (geofence, đêm 22:00–06:00 VN, kiểm khóa kỳ lương, tổng hợp ngày) ─────────────
create or replace function app.haversine_meters(
  p_lat1 double precision,
  p_lng1 double precision,
  p_lat2 double precision,
  p_lng2 double precision
) returns int
language plpgsql immutable as $$
declare
  v_r constant double precision := 6371000.0;
  v_dlat double precision;
  v_dlng double precision;
  v_a double precision;
begin
  v_dlat := radians(p_lat2 - p_lat1);
  v_dlng := radians(p_lng2 - p_lng1);
  v_a := sin(v_dlat / 2.0) ^ 2
       + cos(radians(p_lat1)) * cos(radians(p_lat2)) * (sin(v_dlng / 2.0) ^ 2);
  v_a := least(1.0, greatest(0.0, v_a));
  return round(2.0 * v_r * asin(sqrt(v_a)))::int;
end $$;

create or replace function app.night_minutes_vn(
  p_start timestamptz,
  p_end timestamptz
) returns int
language plpgsql immutable as $$
declare
  v_s timestamp;
  v_e timestamp;
  v_day date;
  v_last_day date;
  v_win_s timestamp;
  v_win_e timestamp;
  v_ov_s timestamp;
  v_ov_e timestamp;
  v_total_sec double precision := 0;
begin
  if p_start is null or p_end is null or p_end <= p_start then
    return 0;
  end if;

  v_s := p_start at time zone 'Asia/Ho_Chi_Minh';
  v_e := p_end at time zone 'Asia/Ho_Chi_Minh';
  v_day := v_s::date;
  v_last_day := v_e::date;

  while v_day <= v_last_day loop
    -- Khung 00:00 -> 06:00 giờ VN
    v_win_s := v_day::timestamp;
    v_win_e := v_day::timestamp + interval '6 hours';
    v_ov_s := greatest(v_s, v_win_s);
    v_ov_e := least(v_e, v_win_e);
    if v_ov_e > v_ov_s then
      v_total_sec := v_total_sec + extract(epoch from (v_ov_e - v_ov_s));
    end if;

    -- Khung 22:00 -> 24:00 giờ VN
    v_win_s := v_day::timestamp + interval '22 hours';
    v_win_e := (v_day + 1)::timestamp;
    v_ov_s := greatest(v_s, v_win_s);
    v_ov_e := least(v_e, v_win_e);
    if v_ov_e > v_ov_s then
      v_total_sec := v_total_sec + extract(epoch from (v_ov_e - v_ov_s));
    end if;

    v_day := v_day + 1;
  end loop;

  return floor(v_total_sec / 60.0)::int;
end $$;

create or replace function app.is_attendance_locked(
  p_user_id uuid,
  p_branch_id uuid,
  p_work_date date
) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_locked boolean := false;
begin
  select exists (
    select 1 from public.attendance_days ad
     where ad.user_id = p_user_id
       and ad.work_date = p_work_date
       and ad.is_locked = true
  ) into v_locked;

  if v_locked then
    return true;
  end if;

  -- Tương thích sẵn P7: nếu bảng public.payroll_periods đã tồn tại và ở trạng thái locked
  if to_regclass('public.payroll_periods') is not null then
    execute $q$
      select exists (
        select 1 from public.payroll_periods pp
         where pp.status::text = 'locked'
           and (pp.branch_id is null or pp.branch_id = $1)
           and $2 between pp.period_start and pp.period_end
      )
    $q$ into v_locked using p_branch_id, p_work_date;
  end if;

  return coalesce(v_locked, false);
end $$;

create or replace function app.lookup_scheduled_shift(
  p_user_id uuid,
  p_branch_id uuid,
  p_work_date date,
  p_at timestamptz
) returns table(shift_id uuid, start_at timestamptz, end_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  -- Tương thích sẵn P5: ưu tiên bảng public.shifts (status = published) nếu đã triển khai
  if to_regclass('public.shifts') is not null then
    return query execute $q$
      select s.id, s.start_at, s.end_at
        from public.shifts s
       where s.user_id = $1
         and s.branch_id = $2
         and s.status::text = 'published'
         and s.start_at <= ($3 + interval '12 hours')
         and s.end_at >= ($3 - interval '12 hours')
       order by abs(extract(epoch from (s.start_at - $3))) asc
       limit 1
    $q$ using p_user_id, p_branch_id, p_at;
    if found then
      return;
    end if;
  end if;

  return query
    select ad.shift_id, ad.scheduled_start_at, ad.scheduled_end_at
      from public.attendance_days ad
     where ad.user_id = p_user_id
       and ad.work_date = p_work_date
       and ad.scheduled_start_at is not null
       and ad.scheduled_end_at is not null
     limit 1;
end $$;

create or replace function app.recompute_attendance_day(
  p_user_id uuid,
  p_branch_id uuid,
  p_work_date date
) returns public.attendance_days
language plpgsql security definer set search_path = '' as $$
declare
  v_day public.attendance_days;
  v_rec record;
  v_open_in timestamptz := null;
  v_first_in timestamptz := null;
  v_last_out timestamptz := null;
  v_worked_sec double precision := 0;
  v_worked_min int := 0;
  v_night_min int := 0;
  v_late_min int := 0;
  v_early_min int := 0;
  v_ot_min int := 0;
  v_std_min int := 480;
  v_sched_min int;
  v_ot_base int;
  v_missing_out boolean := false;
  v_unpaired_in int := 0;
  v_status text := 'open';
begin
  insert into public.attendance_days (user_id, branch_id, work_date)
  values (p_user_id, p_branch_id, p_work_date)
  on conflict (user_id, work_date) do nothing;

  select * into v_day
    from public.attendance_days
   where user_id = p_user_id and work_date = p_work_date
   for update;

  for v_rec in
    select kind, server_at
      from public.attendance_punches
     where user_id = p_user_id and work_date = p_work_date
     order by server_at asc, id asc
  loop
    if v_rec.kind = 'in' then
      if v_first_in is null then
        v_first_in := v_rec.server_at;
      end if;
      if v_open_in is not null then
        v_unpaired_in := v_unpaired_in + 1;
      end if;
      v_open_in := v_rec.server_at;
    elsif v_rec.kind = 'out' then
      if v_open_in is not null and v_rec.server_at >= v_open_in then
        v_worked_sec := v_worked_sec + extract(epoch from (v_rec.server_at - v_open_in));
        v_night_min := v_night_min + app.night_minutes_vn(v_open_in, v_rec.server_at);
        v_last_out := v_rec.server_at;
        v_open_in := null;
      end if;
    end if;
  end loop;

  if v_open_in is not null then
    v_missing_out := true;
    v_unpaired_in := v_unpaired_in + 1;
  end if;

  v_worked_min := floor(v_worked_sec / 60.0)::int;

  if v_day.scheduled_start_at is not null and v_first_in is not null and v_first_in > v_day.scheduled_start_at then
    v_late_min := floor(extract(epoch from (v_first_in - v_day.scheduled_start_at)) / 60.0)::int;
  end if;

  if v_day.scheduled_end_at is not null and v_last_out is not null and not v_missing_out and v_last_out < v_day.scheduled_end_at then
    v_early_min := floor(extract(epoch from (v_day.scheduled_end_at - v_last_out)) / 60.0)::int;
  end if;

  if v_day.scheduled_start_at is not null and v_day.scheduled_end_at is not null and v_day.scheduled_end_at > v_day.scheduled_start_at then
    v_sched_min := floor(extract(epoch from (v_day.scheduled_end_at - v_day.scheduled_start_at)) / 60.0)::int;
    v_ot_base := least(v_sched_min, v_std_min);
  else
    v_ot_base := v_std_min;
  end if;
  v_ot_min := greatest(0, v_worked_min - v_ot_base);

  if v_first_in is null then
    v_status := 'open';
  elsif v_missing_out or v_unpaired_in > 0 then
    v_status := 'incomplete';
  else
    v_status := 'complete';
  end if;

  update public.attendance_days
     set first_in_at = v_first_in,
         last_out_at = v_last_out,
         late_minutes = v_late_min,
         early_leave_minutes = v_early_min,
         worked_minutes = v_worked_min,
         ot_minutes = v_ot_min,
         night_minutes = v_night_min,
         missing_punch_out = v_missing_out,
         status = v_status,
         updated_at = now()
   where id = v_day.id
   returning * into v_day;

  return v_day;
end $$;

-- ───────────── 5. RPC công khai cho authenticated (security definer) ─────────────

-- 5.1 Đăng ký thiết bị / đề xuất đổi thiết bị (đổi thiết bị hoặc thiết bị trùng người khác -> pending chờ manager duyệt)
create or replace function public.register_device(
  p_device_id text,
  p_device_label text default null
) returns public.devices
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
  v_clean_id text := trim(coalesce(p_device_id, ''));
  v_existing public.devices;
  v_has_active boolean;
  v_other_owner uuid;
  v_row public.devices;
begin
  select * into v_profile from public.profiles where id = v_uid and is_active;
  if not found or v_profile.branch_id is null then
    raise exception 'not allowed';
  end if;

  if length(v_clean_id) < 4 or length(v_clean_id) > 128 then
    raise exception 'invalid device_id';
  end if;

  -- Khóa hồ sơ để tránh race condition khi đăng ký đồng thời
  perform 1 from public.profiles where id = v_uid for update;

  -- Nếu chính thiết bị này đã active cho user -> trả về luôn
  select * into v_existing
    from public.devices
   where user_id = v_uid and device_id = v_clean_id and status = 'active'
   limit 1;
  if found then
    return v_existing;
  end if;

  -- Kiểm tra có người khác đang active thiết bị này không (cùng thiết bị nhiều người)
  select user_id into v_other_owner
    from public.devices
   where device_id = v_clean_id and status = 'active' and user_id <> v_uid
   limit 1;

  if v_other_owner is not null then
    insert into public.alerts(branch_id, user_id, kind, severity, message, metadata)
    values (
      v_profile.branch_id,
      v_uid,
      'shared_device',
      'critical',
      'Phát hiện đăng ký thiết bị đang thuộc nhân viên khác',
      jsonb_build_object('device_id', v_clean_id, 'other_user_id', v_other_owner)
    );

    insert into public.devices(user_id, branch_id, device_id, device_label, status, note)
    values (v_uid, v_profile.branch_id, v_clean_id, nullif(trim(coalesce(p_device_label, '')), ''), 'pending', 'Trùng thiết bị đang gắn nhân viên khác')
    returning * into v_row;
    return v_row;
  end if;

  -- Nếu đã có 1 thiết bị active khác -> tạo yêu cầu đổi thiết bị (pending) chờ manager duyệt
  select exists (
    select 1 from public.devices where user_id = v_uid and status = 'active'
  ) into v_has_active;

  if v_has_active then
    select * into v_existing
      from public.devices
     where user_id = v_uid and device_id = v_clean_id and status = 'pending'
     limit 1;
    if found then
      return v_existing;
    end if;

    insert into public.devices(user_id, branch_id, device_id, device_label, status)
    values (v_uid, v_profile.branch_id, v_clean_id, nullif(trim(coalesce(p_device_label, '')), ''), 'pending')
    returning * into v_row;
    return v_row;
  end if;

  -- Thiết bị đầu tiên chưa thuộc ai -> kích hoạt active ngay
  insert into public.devices(user_id, branch_id, device_id, device_label, status, approved_at)
  values (v_uid, v_profile.branch_id, v_clean_id, nullif(trim(coalesce(p_device_label, '')), ''), 'active', now())
  returning * into v_row;
  return v_row;
end $$;

-- 5.2 Manager/Admin duyệt hoặc từ chối đổi thiết bị (chỉ chi nhánh mình với manager)
create or replace function public.review_device_change(
  p_device_row_id uuid,
  p_approve boolean,
  p_note text default null
) returns public.devices
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := (select app.user_role());
  v_branch uuid := (select app.user_branch());
  v_dev public.devices;
begin
  if v_role not in ('admin', 'manager') then
    raise exception 'manager required';
  end if;

  select * into v_dev from public.devices where id = p_device_row_id for update;
  if not found then
    raise exception 'device not found';
  end if;

  if v_role = 'manager' and v_dev.branch_id is distinct from v_branch then
    raise exception 'not allowed';
  end if;

  if v_dev.status <> 'pending' then
    raise exception 'device request is not pending';
  end if;

  if p_approve then
    if exists (
      select 1 from public.devices
       where device_id = v_dev.device_id
         and status = 'active'
         and user_id <> v_dev.user_id
    ) then
      raise exception 'device is currently active for another user';
    end if;

    update public.devices
       set status = 'revoked',
           revoked_at = now()
     where user_id = v_dev.user_id
       and status = 'active'
       and id <> v_dev.id;

    update public.devices
       set status = 'active',
           approved_by = v_uid,
           approved_at = now(),
           note = nullif(trim(coalesce(p_note, '')), '')
     where id = v_dev.id
     returning * into v_dev;
  else
    update public.devices
       set status = 'rejected',
           approved_by = v_uid,
           approved_at = now(),
           note = nullif(trim(coalesce(p_note, '')), '')
     where id = v_dev.id
     returning * into v_dev;
  end if;

  return v_dev;
end $$;

-- 5.3 RPC punch(kind, lat, lng, device_id [, photo_path]): giờ server now(), geofence, device, chống trùng, đối chiếu ca
create or replace function public.punch(
  p_kind public.punch_kind,
  p_lat double precision,
  p_lng double precision,
  p_device_id text,
  p_photo_path text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
  v_branch public.branches;
  v_now timestamptz := now();
  v_work_date date;
  v_clean_dev text := trim(coalesce(p_device_id, ''));
  v_dev public.devices;
  v_other_owner uuid;
  v_last_punch public.attendance_punches;
  v_distance int;
  v_alert_id uuid;
  v_alert_ids uuid[] := array[]::uuid[];
  v_sched_shift_id uuid;
  v_sched_start timestamptz;
  v_sched_end timestamptz;
  v_method text := 'gps';
  v_photo text := null;
  v_punch public.attendance_punches;
begin
  select * into v_profile from public.profiles where id = v_uid and is_active for update;
  if not found or v_profile.branch_id is null then
    raise exception 'not allowed';
  end if;

  if p_lat is null or p_lng is null or p_lat <> p_lat or p_lng <> p_lng
     or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'invalid coordinates';
  end if;

  if length(v_clean_dev) < 4 or length(v_clean_dev) > 128 then
    raise exception 'invalid device_id';
  end if;

  select * into v_branch from public.branches where id = v_profile.branch_id;
  if not found then
    raise exception 'branch not found';
  end if;

  -- Tìm punch gần nhất trong 16 giờ gần đây (hỗ trợ ca qua nửa đêm)
  select * into v_last_punch
    from public.attendance_punches
   where user_id = v_uid
     and server_at >= v_now - interval '16 hours'
   order by server_at desc, id desc
   limit 1;

  if p_kind = 'out' and v_last_punch.id is not null and v_last_punch.kind = 'in' then
    v_work_date := v_last_punch.work_date;
  else
    v_work_date := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;
  end if;

  -- Chặn khi kỳ lương / ngày công đã khóa
  if app.is_attendance_locked(v_uid, v_profile.branch_id, v_work_date) then
    raise exception 'payroll period locked';
  end if;

  -- 1) Kiểm chống chấm hộ: thiết bị đang active của người khác
  select user_id into v_other_owner
    from public.devices
   where device_id = v_clean_dev and status = 'active' and user_id <> v_uid
   limit 1;

  if v_other_owner is not null then
    insert into public.alerts(branch_id, user_id, kind, severity, message, metadata)
    values (
      v_profile.branch_id,
      v_uid,
      'shared_device',
      'critical',
      'Nghi vấn chấm hộ: thiết bị đang thuộc nhân viên khác',
      jsonb_build_object('device_id', v_clean_dev, 'other_user_id', v_other_owner, 'kind', p_kind)
    ) returning id into v_alert_id;

    return jsonb_build_object(
      'accepted', false,
      'reject_reason', 'shared_device',
      'punch_id', null,
      'server_at', v_now,
      'work_date', v_work_date,
      'distance_m', null,
      'alert_ids', jsonb_build_array(v_alert_id)
    );
  end if;

  -- 2) Kiểm thiết bị đã được đăng ký active cho chính nhân viên
  select * into v_dev
    from public.devices
   where user_id = v_uid and device_id = v_clean_dev and status = 'active'
   limit 1;

  if not found then
    insert into public.alerts(branch_id, user_id, kind, severity, message, metadata)
    values (
      v_profile.branch_id,
      v_uid,
      'unregistered_device',
      'warning',
      'Chấm công từ thiết bị chưa được kích hoạt hoặc đang chờ duyệt',
      jsonb_build_object('device_id', v_clean_dev, 'kind', p_kind)
    ) returning id into v_alert_id;

    return jsonb_build_object(
      'accepted', false,
      'reject_reason', 'device_not_registered',
      'punch_id', null,
      'server_at', v_now,
      'work_date', v_work_date,
      'distance_m', null,
      'alert_ids', jsonb_build_array(v_alert_id)
    );
  end if;

  -- 3) Kiểm geofence theo branches.lat/lng/geofence_m
  if v_branch.lat is null or v_branch.lng is null then
    raise exception 'branch geofence not configured';
  end if;

  v_distance := app.haversine_meters(p_lat, p_lng, v_branch.lat, v_branch.lng);
  if v_distance > v_branch.geofence_m then
    insert into public.alerts(branch_id, user_id, kind, severity, message, metadata)
    values (
      v_profile.branch_id,
      v_uid,
      'out_of_geofence',
      'warning',
      format('Vị trí chấm công cách quán %sm (vượt giới hạn %sm)', v_distance, v_branch.geofence_m),
      jsonb_build_object('distance_m', v_distance, 'geofence_m', v_branch.geofence_m, 'lat', p_lat, 'lng', p_lng, 'kind', p_kind)
    ) returning id into v_alert_id;

    return jsonb_build_object(
      'accepted', false,
      'reject_reason', 'out_of_geofence',
      'punch_id', null,
      'server_at', v_now,
      'work_date', v_work_date,
      'distance_m', v_distance,
      'alert_ids', jsonb_build_array(v_alert_id)
    );
  end if;

  -- 4) Chặn punch lặp liền kề & chặn ra ca khi chưa vào ca
  if p_kind = 'out' and (v_last_punch.id is null or v_last_punch.kind <> 'in') then
    raise exception 'cannot punch out without punch in';
  end if;

  if v_last_punch.id is not null and v_last_punch.kind = p_kind then
    raise exception 'duplicate consecutive punch';
  end if;

  -- 5) Kiểm selfie nếu chi nhánh bật selfie_required (mặc định TẮT)
  if v_branch.selfie_required then
    if not exists (
      select 1 from public.consents c
       where c.user_id = v_uid and c.purpose = 'attendance_selfie'
    ) then
      raise exception 'selfie consent required';
    end if;

    if p_photo_path is null
       or p_photo_path !~ ('^' || v_profile.branch_id::text || '/' || v_uid::text || '/[A-Za-z0-9._-]+$') then
      raise exception 'valid selfie photo_path required';
    end if;

    v_method := 'gps_selfie';
    v_photo := p_photo_path;
  end if;

  -- 6) Đối chiếu ca đã xếp (nếu có) -> cảnh báo off_shift nếu lệch quá ±30 phút ngoài khung ca
  select s.shift_id, s.start_at, s.end_at
    into v_sched_shift_id, v_sched_start, v_sched_end
    from app.lookup_scheduled_shift(v_uid, v_profile.branch_id, v_work_date, v_now) s;

  if v_sched_start is not null and v_sched_end is not null then
    if v_now < (v_sched_start - interval '30 minutes') or v_now > (v_sched_end + interval '30 minutes') then
      insert into public.alerts(branch_id, user_id, kind, severity, message, metadata)
      values (
        v_profile.branch_id,
        v_uid,
        'off_shift',
        'warning',
        'Chấm công ngoài khung giờ ca đã xếp',
        jsonb_build_object(
          'kind', p_kind,
          'server_at', v_now,
          'scheduled_start_at', v_sched_start,
          'scheduled_end_at', v_sched_end
        )
      ) returning id into v_alert_id;
      v_alert_ids := array_append(v_alert_ids, v_alert_id);
    end if;
  end if;

  -- 7) Ghi punch (server_at = now()) và cập nhật tổng hợp ngày công
  insert into public.attendance_punches(
    user_id, branch_id, kind, server_at, work_date,
    lat, lng, distance_m, device_id, device_row_id,
    method, photo_path, shift_id
  ) values (
    v_uid, v_profile.branch_id, p_kind, v_now, v_work_date,
    p_lat, p_lng, v_distance, v_clean_dev, v_dev.id,
    v_method, v_photo, v_sched_shift_id
  ) returning * into v_punch;

  perform app.recompute_attendance_day(v_uid, v_profile.branch_id, v_work_date);

  return jsonb_build_object(
    'accepted', true,
    'reject_reason', null,
    'punch_id', v_punch.id,
    'server_at', v_now,
    'work_date', v_work_date,
    'distance_m', v_distance,
    'alert_ids', to_jsonb(v_alert_ids)
  );
end $$;

-- 5.4 Manager/Admin gán khung ca dự kiến cho attendance_days (cầu nối trước khi P5 có bảng shifts)
create or replace function public.set_attendance_day_schedule(
  p_user_id uuid,
  p_work_date date,
  p_scheduled_start_at timestamptz,
  p_scheduled_end_at timestamptz,
  p_shift_id uuid default null
) returns public.attendance_days
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_branch uuid := (select app.user_branch());
  v_target public.profiles;
  v_day public.attendance_days;
begin
  if v_role not in ('admin', 'manager') then
    raise exception 'manager required';
  end if;

  if p_scheduled_start_at is null or p_scheduled_end_at is null or p_scheduled_end_at <= p_scheduled_start_at then
    raise exception 'invalid shift time range';
  end if;

  select * into v_target from public.profiles where id = p_user_id and is_active;
  if not found or v_target.branch_id is null then
    raise exception 'user not found';
  end if;

  if v_role = 'manager' and v_target.branch_id is distinct from v_branch then
    raise exception 'not allowed';
  end if;

  if app.is_attendance_locked(p_user_id, v_target.branch_id, p_work_date) then
    raise exception 'payroll period locked';
  end if;

  insert into public.attendance_days(
    user_id, branch_id, work_date, shift_id, scheduled_start_at, scheduled_end_at
  ) values (
    p_user_id, v_target.branch_id, p_work_date, p_shift_id, p_scheduled_start_at, p_scheduled_end_at
  )
  on conflict (user_id, work_date) do update
    set shift_id = excluded.shift_id,
        scheduled_start_at = excluded.scheduled_start_at,
        scheduled_end_at = excluded.scheduled_end_at,
        updated_at = now()
  returning * into v_day;

  return app.recompute_attendance_day(p_user_id, v_target.branch_id, p_work_date);
end $$;

-- 5.5 Nhân viên đề xuất sửa công (lưu snapshot old_values và new_values; chặn nếu kỳ lương đã locked)
create or replace function public.request_attendance_correction(
  p_work_date date,
  p_new_first_in_at timestamptz,
  p_new_last_out_at timestamptz,
  p_reason text,
  p_punch_id uuid default null
) returns public.attendance_corrections
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
  v_day public.attendance_days;
  v_old jsonb;
  v_new jsonb;
  v_corr public.attendance_corrections;
begin
  select * into v_profile from public.profiles where id = v_uid and is_active;
  if not found or v_profile.branch_id is null then
    raise exception 'not allowed';
  end if;

  if p_work_date is null or p_new_first_in_at is null or p_new_last_out_at is null
     or p_new_last_out_at <= p_new_first_in_at then
    raise exception 'invalid correction time range';
  end if;

  if length(trim(coalesce(p_reason, ''))) < 3 or length(trim(p_reason)) > 500 then
    raise exception 'reason required (3-500 chars)';
  end if;

  if app.is_attendance_locked(v_uid, v_profile.branch_id, p_work_date) then
    raise exception 'payroll period locked';
  end if;

  if p_punch_id is not null and not exists (
    select 1 from public.attendance_punches p
     where p.id = p_punch_id and p.user_id = v_uid
  ) then
    raise exception 'punch not found';
  end if;

  select * into v_day
    from public.attendance_days
   where user_id = v_uid and work_date = p_work_date;

  v_old := jsonb_build_object(
    'first_in_at', v_day.first_in_at,
    'last_out_at', v_day.last_out_at,
    'worked_minutes', coalesce(v_day.worked_minutes, 0),
    'late_minutes', coalesce(v_day.late_minutes, 0),
    'early_leave_minutes', coalesce(v_day.early_leave_minutes, 0),
    'ot_minutes', coalesce(v_day.ot_minutes, 0),
    'night_minutes', coalesce(v_day.night_minutes, 0),
    'status', coalesce(v_day.status, 'open')
  );

  v_new := jsonb_build_object(
    'first_in_at', p_new_first_in_at,
    'last_out_at', p_new_last_out_at
  );

  insert into public.attendance_corrections(
    user_id, branch_id, work_date, attendance_day_id, punch_id,
    old_values, new_values, reason, status
  ) values (
    v_uid, v_profile.branch_id, p_work_date, v_day.id, p_punch_id,
    v_old, v_new, trim(p_reason), 'pending'
  ) returning * into v_corr;

  return v_corr;
end $$;

-- 5.6 Manager/Admin duyệt đề xuất sửa công (chặn tự duyệt cho manager, chặn khác chi nhánh, chặn khi kỳ đã locked)
create or replace function public.review_attendance_correction(
  p_correction_id uuid,
  p_approve boolean,
  p_note text default null
) returns public.attendance_corrections
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := (select app.user_role());
  v_branch uuid := (select app.user_branch());
  v_corr public.attendance_corrections;
  v_day public.attendance_days;
  v_new_in timestamptz;
  v_new_out timestamptz;
  v_worked_min int;
  v_night_min int;
  v_late_min int := 0;
  v_early_min int := 0;
  v_ot_base int := 480;
  v_ot_min int := 0;
  v_sched_min int;
begin
  if v_role not in ('admin', 'manager') then
    raise exception 'manager required';
  end if;

  select * into v_corr from public.attendance_corrections where id = p_correction_id for update;
  if not found then
    raise exception 'correction not found';
  end if;

  if v_role = 'manager' and v_corr.branch_id is distinct from v_branch then
    raise exception 'not allowed';
  end if;

  if v_role = 'manager' and v_corr.user_id = v_uid then
    raise exception 'manager cannot self-approve correction';
  end if;

  if v_corr.status <> 'pending' then
    raise exception 'correction is not pending';
  end if;

  if app.is_attendance_locked(v_corr.user_id, v_corr.branch_id, v_corr.work_date) then
    raise exception 'payroll period locked';
  end if;

  if p_approve then
    v_new_in := (v_corr.new_values->>'first_in_at')::timestamptz;
    v_new_out := (v_corr.new_values->>'last_out_at')::timestamptz;
    if v_new_in is null or v_new_out is null or v_new_out <= v_new_in then
      raise exception 'invalid proposed values';
    end if;

    insert into public.attendance_days(user_id, branch_id, work_date)
    values (v_corr.user_id, v_corr.branch_id, v_corr.work_date)
    on conflict (user_id, work_date) do nothing;

    select * into v_day
      from public.attendance_days
     where user_id = v_corr.user_id and work_date = v_corr.work_date
     for update;

    v_worked_min := floor(extract(epoch from (v_new_out - v_new_in)) / 60.0)::int;
    v_night_min := app.night_minutes_vn(v_new_in, v_new_out);

    if v_day.scheduled_start_at is not null and v_new_in > v_day.scheduled_start_at then
      v_late_min := floor(extract(epoch from (v_new_in - v_day.scheduled_start_at)) / 60.0)::int;
    end if;
    if v_day.scheduled_end_at is not null and v_new_out < v_day.scheduled_end_at then
      v_early_min := floor(extract(epoch from (v_day.scheduled_end_at - v_new_out)) / 60.0)::int;
    end if;
    if v_day.scheduled_start_at is not null and v_day.scheduled_end_at is not null
       and v_day.scheduled_end_at > v_day.scheduled_start_at then
      v_sched_min := floor(extract(epoch from (v_day.scheduled_end_at - v_day.scheduled_start_at)) / 60.0)::int;
      v_ot_base := least(v_sched_min, 480);
    end if;
    v_ot_min := greatest(0, v_worked_min - v_ot_base);

    update public.attendance_days
       set first_in_at = v_new_in,
           last_out_at = v_new_out,
           late_minutes = v_late_min,
           early_leave_minutes = v_early_min,
           worked_minutes = v_worked_min,
           ot_minutes = v_ot_min,
           night_minutes = v_night_min,
           missing_punch_out = false,
           status = 'adjusted',
           updated_at = now()
     where id = v_day.id;

    update public.attendance_corrections
       set status = 'approved',
           attendance_day_id = v_day.id,
           reviewed_by = v_uid,
           reviewed_at = now(),
           review_note = nullif(trim(coalesce(p_note, '')), ''),
           updated_at = now()
     where id = v_corr.id
     returning * into v_corr;
  else
    update public.attendance_corrections
       set status = 'rejected',
           reviewed_by = v_uid,
           reviewed_at = now(),
           review_note = nullif(trim(coalesce(p_note, '')), ''),
           updated_at = now()
     where id = v_corr.id
     returning * into v_corr;
  end if;

  return v_corr;
end $$;

-- 5.7 Manager/Admin xử lý cảnh báo bất thường (alerts)
create or replace function public.resolve_alert(
  p_alert_id uuid,
  p_status public.alert_status,
  p_note text default null
) returns public.alerts
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := (select app.user_role());
  v_branch uuid := (select app.user_branch());
  v_alert public.alerts;
begin
  if v_role not in ('admin', 'manager') then
    raise exception 'manager required';
  end if;

  if p_status not in ('acknowledged', 'resolved') then
    raise exception 'invalid alert status';
  end if;

  select * into v_alert from public.alerts where id = p_alert_id for update;
  if not found then
    raise exception 'alert not found';
  end if;

  if v_role = 'manager' and v_alert.branch_id is distinct from v_branch then
    raise exception 'not allowed';
  end if;

  update public.alerts
     set status = p_status,
         resolved_by = v_uid,
         resolved_at = now(),
         resolution_note = nullif(trim(coalesce(p_note, '')), '')
   where id = v_alert.id
   returning * into v_alert;

  return v_alert;
end $$;

-- 5.8 Admin + MFA AAL2 khóa kỳ công theo khoảng ngày (chống sửa công sau chốt lương)
create or replace function public.lock_attendance_period(
  p_branch_id uuid,
  p_date_from date,
  p_date_to date
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_count int := 0;
begin
  if (select app.user_role()) <> 'admin' or not (select app.require_aal2()) then
    raise exception 'admin with MFA aal2 required';
  end if;

  if p_date_from is null or p_date_to is null or p_date_to < p_date_from then
    raise exception 'invalid date range';
  end if;

  update public.attendance_days
     set is_locked = true,
         locked_at = now(),
         updated_at = now()
   where (p_branch_id is null or branch_id = p_branch_id)
     and work_date between p_date_from and p_date_to
     and is_locked = false;

  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Cấp quyền execute tối thiểu cho RPC
revoke all on function public.register_device(text, text) from public, anon;
grant execute on function public.register_device(text, text) to authenticated;

revoke all on function public.review_device_change(uuid, boolean, text) from public, anon;
grant execute on function public.review_device_change(uuid, boolean, text) to authenticated;

revoke all on function public.punch(public.punch_kind, double precision, double precision, text, text) from public, anon;
grant execute on function public.punch(public.punch_kind, double precision, double precision, text, text) to authenticated;

revoke all on function public.set_attendance_day_schedule(uuid, date, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.set_attendance_day_schedule(uuid, date, timestamptz, timestamptz, uuid) to authenticated;

revoke all on function public.request_attendance_correction(date, timestamptz, timestamptz, text, uuid) from public, anon;
grant execute on function public.request_attendance_correction(date, timestamptz, timestamptz, text, uuid) to authenticated;

revoke all on function public.review_attendance_correction(uuid, boolean, text) from public, anon;
grant execute on function public.review_attendance_correction(uuid, boolean, text) to authenticated;

revoke all on function public.resolve_alert(uuid, public.alert_status, text) from public, anon;
grant execute on function public.resolve_alert(uuid, public.alert_status, text) to authenticated;

revoke all on function public.lock_attendance_period(uuid, date, date) from public, anon;
grant execute on function public.lock_attendance_period(uuid, date, date) to authenticated;

-- ───────────── 6. RLS & GRANT tối thiểu (ghi CHỈ qua RPC) ─────────────
alter table public.devices                enable row level security;
alter table public.attendance_punches     enable row level security;
alter table public.attendance_days        enable row level security;
alter table public.attendance_corrections enable row level security;
alter table public.alerts                 enable row level security;

revoke all on public.devices, public.attendance_punches, public.attendance_days,
              public.attendance_corrections, public.alerts from anon, authenticated;

grant select on public.devices, public.attendance_punches, public.attendance_days,
                public.attendance_corrections, public.alerts to authenticated;

-- devices: staff chỉ xem của mình; manager xem chi nhánh mình; admin xem tất cả
create policy devices_read on public.devices for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

-- attendance_punches: staff chỉ xem của mình; manager xem chi nhánh mình; admin xem tất cả
create policy attendance_punches_read on public.attendance_punches for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

-- attendance_days: staff chỉ xem của mình; manager xem chi nhánh mình; admin xem tất cả
create policy attendance_days_read on public.attendance_days for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

-- attendance_corrections: staff chỉ xem của mình; manager xem chi nhánh mình; admin xem tất cả
create policy attendance_corrections_read on public.attendance_corrections for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

-- alerts: chỉ manager chi nhánh mình và admin (staff thấy 0 dòng)
create policy alerts_read on public.alerts for select to authenticated
  using (
    ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

-- ───────────── 7. Supabase Storage bucket private cho selfie (chỉ chạy trên Supabase có schema storage) ─────────────
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'attendance-selfies',
      'attendance-selfies',
      false,
      2097152,
      array['image/jpeg', 'image/png', 'image/webp']
    )
    on conflict (id) do update
      set public = false,
          file_size_limit = 2097152,
          allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
  end if;

  if to_regclass('storage.objects') is not null then
    if not exists (
      select 1 from pg_policies
       where schemaname = 'storage' and tablename = 'objects' and policyname = 'attendance_selfies_upload_own'
    ) then
      create policy attendance_selfies_upload_own on storage.objects
        for insert to authenticated
        with check (
          bucket_id = 'attendance-selfies'
          and (select app.user_role()) is not null
          and name like ((select app.user_branch())::text || '/' || (select auth.uid())::text || '/%')
          and exists (
            select 1 from public.consents c
             where c.user_id = (select auth.uid()) and c.purpose = 'attendance_selfie'
          )
        );
    end if;

    if not exists (
      select 1 from pg_policies
       where schemaname = 'storage' and tablename = 'objects' and policyname = 'attendance_selfies_read'
    ) then
      create policy attendance_selfies_read on storage.objects
        for select to authenticated
        using (
          bucket_id = 'attendance-selfies'
          and (
            (name like ((select app.user_branch())::text || '/' || (select auth.uid())::text || '/%')
             and (select app.user_role()) is not null)
            or ((select app.user_role()) = 'manager' and name like ((select app.user_branch())::text || '/%'))
            or (select app.user_role()) = 'admin'
          )
        );
    end if;
  end if;
end $$;
