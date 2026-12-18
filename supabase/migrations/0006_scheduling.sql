-- 0006_scheduling.sql — Phase P5: Xếp lịch tuần, mẫu ca, giờ rảnh, nghỉ phép, đổi ca.
-- Lưu ý đánh số: P4 đã dùng 0005_attendance.sql (do 0003_p1_fixes.sql ở P1).
-- Quy ước: bật btree_gist + EXCLUDE constraint chống trùng ca theo user, mọi bảng bật RLS + audit.

create extension if not exists btree_gist;

-- ───────────── 1. Kiểu dữ liệu & tham số luật làm việc (legal_params) ─────────────
create type public.shift_status as enum ('draft', 'published', 'cancelled');
create type public.leave_kind as enum ('annual', 'sick', 'unpaid', 'other');
create type public.leave_status as enum ('pending', 'approved', 'rejected', 'cancelled');
create type public.swap_status as enum ('pending', 'approved', 'rejected', 'cancelled');

-- Ngưỡng thời giờ làm việc & OT theo BLLĐ 2019 (needs_verification = true chờ kế toán xác nhận)
insert into public.legal_params (key, value, effective_from, source_url, needs_verification, note)
values (
  'working_time_rules',
  '{
    "min_rest_between_shifts_hours": 12,
    "max_hours_per_day": 8,
    "max_total_hours_per_day": 12,
    "max_hours_per_week": 48,
    "max_ot_hours_per_day_ratio": 0.5,
    "max_ot_hours_per_month": 40,
    "max_ot_hours_per_year": 200,
    "min_weekly_rest_hours": 24
  }'::jsonb,
  date '2026-01-01',
  'https://thuvienphapluat.vn',
  true,
  'BLLĐ 2019 (cần kế toán xác nhận): chuẩn ≤8h/ngày, ≤48h/tuần; OT ≤50%/ngày, ≤40h/tháng, ≤200h/năm; nghỉ giữa ca ≥12h; nghỉ tuần ≥24h liên tục'
)
on conflict (key, effective_from) do nothing;

-- ───────────── 2. Năm bảng chính ─────────────
create table public.shift_templates (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  name text not null check (length(trim(name)) between 1 and 100),
  start_time time not null,
  end_time time not null,
  role_label text check (role_label is null or length(role_label) <= 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time <> start_time)
);
create index shift_templates_branch_active_idx on public.shift_templates (branch_id, is_active, start_time);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  user_id uuid not null references public.profiles(id),
  template_id uuid references public.shift_templates(id) on delete set null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status public.shift_status not null default 'draft',
  role_label text check (role_label is null or length(role_label) <= 60),
  note text check (note is null or length(note) <= 500),
  published_at timestamptz,
  published_by uuid references public.profiles(id),
  last_change_reason text check (last_change_reason is null or length(last_change_reason) <= 500),
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  check (end_at - start_at <= interval '24 hours'),
  -- Chống trùng ca theo nhân viên bằng exclusion constraint (deferrable để hỗ trợ đổi ca 2 chiều nguyên tử)
  constraint shifts_no_overlap_per_user
    exclude using gist (
      user_id with =,
      tstzrange(start_at, end_at, '[)') with &&
    )
    where (status <> 'cancelled')
    deferrable initially immediate
);
create index shifts_branch_start_idx on public.shifts (branch_id, start_at);
create index shifts_user_start_idx on public.shifts (user_id, start_at);
create index shifts_branch_status_start_idx on public.shifts (branch_id, status, start_at);

create table public.availability (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  weekday smallint not null check (weekday between 1 and 7), -- 1 = Thứ 2 .. 7 = Chủ nhật
  start_time time not null,
  end_time time not null,
  is_available boolean not null default true,
  note text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index availability_branch_weekday_idx on public.availability (branch_id, weekday, user_id);
create index availability_user_weekday_idx on public.availability (user_id, weekday);

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  kind public.leave_kind not null default 'annual',
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text not null check (length(trim(reason)) between 3 and 500),
  status public.leave_status not null default 'pending',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);
create index leave_requests_branch_status_idx on public.leave_requests (branch_id, status, start_at desc);
create index leave_requests_user_start_idx on public.leave_requests (user_id, start_at desc);

create table public.shift_swaps (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  requester_id uuid not null references public.profiles(id),
  requester_shift_id uuid not null references public.shifts(id),
  target_user_id uuid not null references public.profiles(id),
  target_shift_id uuid references public.shifts(id),
  reason text not null check (length(trim(reason)) between 3 and 500),
  status public.swap_status not null default 'pending',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> target_user_id),
  check (target_shift_id is null or target_shift_id <> requester_shift_id)
);
create index shift_swaps_branch_status_idx on public.shift_swaps (branch_id, status, created_at desc);
create index shift_swaps_requester_idx on public.shift_swaps (requester_id, created_at desc);
create index shift_swaps_target_idx on public.shift_swaps (target_user_id, created_at desc);

-- ───────────── 3. Triggers updated_at, bảo vệ sửa ca sau publish & audit ─────────────
create trigger shift_templates_set_updated_at
  before update on public.shift_templates
  for each row execute function app.set_updated_at();

create trigger shifts_set_updated_at
  before update on public.shifts
  for each row execute function app.set_updated_at();

create trigger availability_set_updated_at
  before update on public.availability
  for each row execute function app.set_updated_at();

create trigger leave_requests_set_updated_at
  before update on public.leave_requests
  for each row execute function app.set_updated_at();

create trigger shift_swaps_set_updated_at
  before update on public.shift_swaps
  for each row execute function app.set_updated_at();

create or replace function app.guard_published_shift_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'published' then
      raise exception 'cannot delete published shift; cancel with reason instead';
    end if;
    return old;
  end if;

  if old.status = 'published' and (
    new.user_id is distinct from old.user_id
    or new.start_at is distinct from old.start_at
    or new.end_at is distinct from old.end_at
    or new.status is distinct from old.status
  ) then
    if new.last_change_reason is null or length(trim(new.last_change_reason)) < 3 then
      raise exception 'reason required to modify published shift';
    end if;
  end if;

  return new;
end $$;

create trigger shifts_published_mutation_guard
  before update or delete on public.shifts
  for each row execute function app.guard_published_shift_mutation();

create trigger audit_shift_templates
  after insert or update or delete on public.shift_templates
  for each row execute function app.audit();

create trigger audit_shifts
  after insert or update or delete on public.shifts
  for each row execute function app.audit();

create trigger audit_availability
  after insert or update or delete on public.availability
  for each row execute function app.audit();

create trigger audit_leave_requests
  after insert or update or delete on public.leave_requests
  for each row execute function app.audit();

create trigger audit_shift_swaps
  after insert or update or delete on public.shift_swaps
  for each row execute function app.audit();

-- ───────────── 4. RLS & GRANT tối thiểu ─────────────
alter table public.shift_templates enable row level security;
alter table public.shifts          enable row level security;
alter table public.availability    enable row level security;
alter table public.leave_requests  enable row level security;
alter table public.shift_swaps     enable row level security;

revoke all on public.shift_templates, public.shifts, public.availability,
              public.leave_requests, public.shift_swaps from anon, authenticated;

-- shift_templates: mọi nhân viên active đọc chi nhánh mình; manager+ quản lý chi nhánh mình
grant select, insert, update, delete on public.shift_templates to authenticated;

create policy shift_templates_read on public.shift_templates for select to authenticated
  using (
    ((select app.user_role()) is not null and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

create policy shift_templates_write on public.shift_templates for all to authenticated
  using (
    (select app.user_role()) = 'admin'
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
  )
  with check (
    (select app.user_role()) = 'admin'
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
  );

-- shifts: chỉ SELECT trực tiếp; mọi ghi/sửa/xóa/publish/copy qua RPC security definer
grant select on public.shifts to authenticated;

create policy shifts_read on public.shifts for select to authenticated
  using (
    (select app.user_role()) = 'admin'
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (
      (select app.user_role()) = 'staff'
      and branch_id = (select app.user_branch())
      and status = 'published'
    )
  );

-- availability: nhân viên quản lý giờ rảnh của mình; manager quản lý chi nhánh; admin toàn hệ thống
grant select, insert, update, delete on public.availability to authenticated;

create policy availability_read on public.availability for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

create policy availability_write on public.availability for all to authenticated
  using (
    (user_id = (select auth.uid()) and branch_id = (select app.user_branch()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  )
  with check (
    (user_id = (select auth.uid()) and branch_id = (select app.user_branch()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

-- leave_requests: chỉ SELECT trực tiếp; tạo/hủy/duyệt qua RPC
grant select on public.leave_requests to authenticated;

create policy leave_requests_read on public.leave_requests for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

-- shift_swaps: chỉ SELECT trực tiếp; tạo/hủy/duyệt qua RPC
grant select on public.shift_swaps to authenticated;

create policy shift_swaps_read on public.shift_swaps for select to authenticated
  using (
    ((requester_id = (select auth.uid()) or target_user_id = (select auth.uid())) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or (select app.user_role()) = 'admin'
  );

-- ───────────── 5. RPCs nghiệp vụ (security definer, không tin quyền/chi nhánh từ client) ─────────────

-- Danh sách đồng nghiệp tối thiểu (chỉ id, full_name, role — KHÔNG lộ số điện thoại) cùng chi nhánh
create or replace function public.list_branch_coworkers(
  p_branch_id uuid default null
) returns table (
  id uuid,
  full_name text,
  role public.app_role
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.user_role();
  v_branch uuid := app.user_branch();
  v_target_branch uuid;
begin
  if v_role is null then
    return;
  end if;

  if v_role = 'admin' and p_branch_id is not null then
    v_target_branch := p_branch_id;
  else
    v_target_branch := v_branch;
  end if;

  if v_target_branch is null then
    return;
  end if;

  return query
    select p.id, p.full_name, p.role
      from public.profiles p
     where p.branch_id = v_target_branch
       and p.is_active = true
     order by p.full_name asc;
end $$;

-- Tạo hoặc sửa ca (chỉ manager cùng chi nhánh hoặc admin; sửa ca published bắt buộc lý do)
create or replace function public.save_shift(
  p_shift_id uuid,
  p_branch_id uuid,
  p_user_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_template_id uuid default null,
  p_role_label text default null,
  p_note text default null,
  p_change_reason text default null
) returns public.shifts
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_actor_branch uuid := app.user_branch();
  v_branch_id uuid;
  v_existing public.shifts;
  v_row public.shifts;
  v_reason text := nullif(trim(coalesce(p_change_reason, '')), '');
begin
  if v_actor is null or v_role is null or v_role not in ('manager', 'admin') then
    raise exception 'forbidden: manager or admin required';
  end if;

  v_branch_id := case when v_role = 'admin' then coalesce(p_branch_id, v_actor_branch) else v_actor_branch end;
  if v_branch_id is null then
    raise exception 'branch is required';
  end if;
  if v_role = 'manager' and p_branch_id is not null and p_branch_id <> v_actor_branch then
    raise exception 'forbidden: cross-branch schedule write';
  end if;

  if p_start_at is null or p_end_at is null or p_end_at <= p_start_at then
    raise exception 'invalid shift time window';
  end if;
  if p_end_at - p_start_at > interval '24 hours' then
    raise exception 'shift cannot exceed 24 hours';
  end if;

  if not exists (
    select 1 from public.profiles p
     where p.id = p_user_id
       and p.branch_id = v_branch_id
       and p.is_active = true
  ) then
    raise exception 'target staff is inactive or not in branch';
  end if;

  if p_template_id is not null and not exists (
    select 1 from public.shift_templates t
     where t.id = p_template_id and t.branch_id = v_branch_id
  ) then
    raise exception 'shift template not found in branch';
  end if;

  if p_shift_id is null then
    insert into public.shifts (
      branch_id, user_id, template_id, start_at, end_at,
      status, role_label, note, created_by
    ) values (
      v_branch_id, p_user_id, p_template_id, p_start_at, p_end_at,
      'draft', nullif(trim(coalesce(p_role_label, '')), ''), nullif(trim(coalesce(p_note, '')), ''), v_actor
    )
    returning * into v_row;
    return v_row;
  end if;

  select * into v_existing from public.shifts where id = p_shift_id for update;
  if not found then
    raise exception 'shift not found';
  end if;
  if v_role = 'manager' and v_existing.branch_id <> v_actor_branch then
    raise exception 'forbidden: cross-branch shift update';
  end if;
  if v_existing.status = 'cancelled' then
    raise exception 'cannot modify cancelled shift';
  end if;

  if v_existing.status = 'published' then
    if v_reason is null or length(v_reason) < 3 then
      raise exception 'reason required to modify published shift';
    end if;
  end if;

  update public.shifts
     set user_id = p_user_id,
         template_id = p_template_id,
         start_at = p_start_at,
         end_at = p_end_at,
         role_label = nullif(trim(coalesce(p_role_label, '')), ''),
         note = nullif(trim(coalesce(p_note, '')), ''),
         last_change_reason = coalesce(v_reason, last_change_reason)
   where id = p_shift_id
   returning * into v_row;

  return v_row;
end $$;

-- Hủy ca (sau publish bắt buộc lý do; lưu vết audit)
create or replace function public.cancel_shift(
  p_shift_id uuid,
  p_reason text default null
) returns public.shifts
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.user_role();
  v_actor_branch uuid := app.user_branch();
  v_existing public.shifts;
  v_row public.shifts;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if v_role is null or v_role not in ('manager', 'admin') then
    raise exception 'forbidden: manager or admin required';
  end if;

  select * into v_existing from public.shifts where id = p_shift_id for update;
  if not found then
    raise exception 'shift not found';
  end if;
  if v_role = 'manager' and v_existing.branch_id <> v_actor_branch then
    raise exception 'forbidden: cross-branch shift cancel';
  end if;
  if v_existing.status = 'published' and (v_reason is null or length(v_reason) < 3) then
    raise exception 'reason required to cancel published shift';
  end if;

  update public.shifts
     set status = 'cancelled',
         last_change_reason = coalesce(v_reason, 'Hủy ca nháp')
   where id = p_shift_id
   returning * into v_row;

  return v_row;
end $$;

-- Xóa cứng ca nháp (chặn xóa ca đã publish)
create or replace function public.delete_draft_shift(
  p_shift_id uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.user_role();
  v_actor_branch uuid := app.user_branch();
  v_existing public.shifts;
begin
  if v_role is null or v_role not in ('manager', 'admin') then
    raise exception 'forbidden: manager or admin required';
  end if;

  select * into v_existing from public.shifts where id = p_shift_id for update;
  if not found then
    raise exception 'shift not found';
  end if;
  if v_role = 'manager' and v_existing.branch_id <> v_actor_branch then
    raise exception 'forbidden: cross-branch shift delete';
  end if;
  if v_existing.status <> 'draft' then
    raise exception 'cannot delete published or cancelled shift; cancel with reason instead';
  end if;

  delete from public.shifts where id = p_shift_id;
end $$;

-- Công bố lịch tuần (theo múi giờ Asia/Ho_Chi_Minh)
create or replace function public.publish_week_shifts(
  p_branch_id uuid,
  p_week_start date
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_actor_branch uuid := app.user_branch();
  v_branch_id uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_count int;
begin
  if v_actor is null or v_role is null or v_role not in ('manager', 'admin') then
    raise exception 'forbidden: manager or admin required';
  end if;

  v_branch_id := case when v_role = 'admin' then coalesce(p_branch_id, v_actor_branch) else v_actor_branch end;
  if v_role = 'manager' and p_branch_id is not null and p_branch_id <> v_actor_branch then
    raise exception 'forbidden: cross-branch publish';
  end if;
  if v_branch_id is null or p_week_start is null then
    raise exception 'branch_id and week_start are required';
  end if;

  v_start := (p_week_start::timestamp at time zone 'Asia/Ho_Chi_Minh');
  v_end := ((p_week_start + 7)::timestamp at time zone 'Asia/Ho_Chi_Minh');

  update public.shifts
     set status = 'published',
         published_at = now(),
         published_by = v_actor
   where branch_id = v_branch_id
     and status = 'draft'
     and start_at >= v_start
     and start_at < v_end;

  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Sao chép tuần trước sang tuần đích dưới dạng draft (bỏ qua ca trùng giờ hoặc nhân viên đã khóa)
create or replace function public.copy_previous_week_shifts(
  p_branch_id uuid,
  p_target_week_start date
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_actor_branch uuid := app.user_branch();
  v_branch_id uuid;
  v_prev_start timestamptz;
  v_prev_end timestamptz;
  v_rec record;
  v_new_start timestamptz;
  v_new_end timestamptz;
  v_inserted int := 0;
begin
  if v_actor is null or v_role is null or v_role not in ('manager', 'admin') then
    raise exception 'forbidden: manager or admin required';
  end if;

  v_branch_id := case when v_role = 'admin' then coalesce(p_branch_id, v_actor_branch) else v_actor_branch end;
  if v_role = 'manager' and p_branch_id is not null and p_branch_id <> v_actor_branch then
    raise exception 'forbidden: cross-branch copy';
  end if;
  if v_branch_id is null or p_target_week_start is null then
    raise exception 'branch_id and target_week_start are required';
  end if;

  v_prev_start := ((p_target_week_start - 7)::timestamp at time zone 'Asia/Ho_Chi_Minh');
  v_prev_end := (p_target_week_start::timestamp at time zone 'Asia/Ho_Chi_Minh');

  for v_rec in
    select s.user_id, s.template_id, s.start_at, s.end_at, s.role_label, s.note
      from public.shifts s
      join public.profiles p on p.id = s.user_id and p.is_active = true and p.branch_id = v_branch_id
     where s.branch_id = v_branch_id
       and s.status <> 'cancelled'
       and s.start_at >= v_prev_start
       and s.start_at < v_prev_end
     order by s.start_at asc
  loop
    v_new_start := v_rec.start_at + interval '7 days';
    v_new_end := v_rec.end_at + interval '7 days';

    if not exists (
      select 1 from public.shifts ex
       where ex.user_id = v_rec.user_id
         and ex.status <> 'cancelled'
         and tstzrange(ex.start_at, ex.end_at, '[)') && tstzrange(v_new_start, v_new_end, '[)')
    ) then
      insert into public.shifts (
        branch_id, user_id, template_id, start_at, end_at,
        status, role_label, note, created_by
      ) values (
        v_branch_id, v_rec.user_id, v_rec.template_id, v_new_start, v_new_end,
        'draft', v_rec.role_label, v_rec.note, v_actor
      );
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  return v_inserted;
end $$;

-- Nhân viên gửi đơn xin nghỉ
create or replace function public.request_leave(
  p_kind public.leave_kind,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_reason text
) returns public.leave_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_branch uuid := app.user_branch();
  v_row public.leave_requests;
begin
  if v_actor is null or v_role is null or v_branch is null then
    raise exception 'forbidden: active user required';
  end if;
  if p_start_at is null or p_end_at is null or p_end_at <= p_start_at then
    raise exception 'invalid leave period';
  end if;
  if p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'leave reason must be at least 3 characters';
  end if;

  insert into public.leave_requests (user_id, branch_id, kind, start_at, end_at, reason, status)
  values (v_actor, v_branch, coalesce(p_kind, 'annual'), p_start_at, p_end_at, trim(p_reason), 'pending')
  returning * into v_row;

  return v_row;
end $$;

-- Nhân viên tự hủy đơn nghỉ đang pending
create or replace function public.cancel_leave_request(
  p_leave_id uuid
) returns public.leave_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_row public.leave_requests;
begin
  if v_actor is null or v_role is null then
    raise exception 'forbidden: active user required';
  end if;

  update public.leave_requests
     set status = 'cancelled'
   where id = p_leave_id
     and user_id = v_actor
     and status = 'pending'
   returning * into v_row;

  if not found then
    raise exception 'pending leave request not found';
  end if;

  return v_row;
end $$;

-- Manager/Admin duyệt hoặc từ chối đơn xin nghỉ; nếu duyệt -> tự hủy ca trùng khoảng nghỉ
create or replace function public.review_leave_request(
  p_leave_id uuid,
  p_approved boolean,
  p_review_note text default null
) returns public.leave_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_actor_branch uuid := app.user_branch();
  v_req public.leave_requests;
  v_row public.leave_requests;
  v_note text := nullif(trim(coalesce(p_review_note, '')), '');
begin
  if v_actor is null or v_role is null or v_role not in ('manager', 'admin') then
    raise exception 'forbidden: manager or admin required';
  end if;

  select * into v_req from public.leave_requests where id = p_leave_id for update;
  if not found then
    raise exception 'leave request not found';
  end if;
  if v_role = 'manager' and v_req.branch_id <> v_actor_branch then
    raise exception 'forbidden: cross-branch leave review';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'leave request is not pending';
  end if;

  update public.leave_requests
     set status = case when p_approved then 'approved'::public.leave_status else 'rejected'::public.leave_status end,
         reviewed_by = v_actor,
         reviewed_at = now(),
         review_note = v_note
   where id = p_leave_id
   returning * into v_row;

  if p_approved then
    update public.shifts
       set status = 'cancelled',
           last_change_reason = 'Nghỉ phép đã duyệt: ' || left(v_req.reason, 200)
     where user_id = v_req.user_id
       and branch_id = v_req.branch_id
       and status <> 'cancelled'
       and tstzrange(start_at, end_at, '[)') && tstzrange(v_req.start_at, v_req.end_at, '[)');
  end if;

  return v_row;
end $$;

-- Nhân viên gửi yêu cầu đổi ca (1 chiều nhường ca nếu p_target_shift_id null, hoặc 2 chiều nếu có p_target_shift_id)
create or replace function public.request_shift_swap(
  p_requester_shift_id uuid,
  p_target_user_id uuid,
  p_target_shift_id uuid default null,
  p_reason text default ''
) returns public.shift_swaps
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_branch uuid := app.user_branch();
  v_req_shift public.shifts;
  v_tgt_shift public.shifts;
  v_row public.shift_swaps;
begin
  if v_actor is null or v_role is null or v_branch is null then
    raise exception 'forbidden: active user required';
  end if;
  if p_target_user_id is null or p_target_user_id = v_actor then
    raise exception 'invalid target user for swap';
  end if;
  if p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'swap reason must be at least 3 characters';
  end if;

  select * into v_req_shift from public.shifts where id = p_requester_shift_id;
  if not found or v_req_shift.user_id <> v_actor or v_req_shift.branch_id <> v_branch then
    raise exception 'requester shift not found or not owned by caller';
  end if;
  if v_req_shift.status <> 'published' then
    raise exception 'only published shifts can be swapped';
  end if;

  if not exists (
    select 1 from public.profiles p
     where p.id = p_target_user_id
       and p.branch_id = v_branch
       and p.is_active = true
  ) then
    raise exception 'target coworker is inactive or in another branch';
  end if;

  if p_target_shift_id is not null then
    if p_target_shift_id = p_requester_shift_id then
      raise exception 'cannot swap shift with itself';
    end if;
    select * into v_tgt_shift from public.shifts where id = p_target_shift_id;
    if not found or v_tgt_shift.user_id <> p_target_user_id or v_tgt_shift.branch_id <> v_branch then
      raise exception 'target shift not found or not owned by target coworker';
    end if;
    if v_tgt_shift.status <> 'published' then
      raise exception 'target shift must be published';
    end if;
  end if;

  insert into public.shift_swaps (
    branch_id, requester_id, requester_shift_id,
    target_user_id, target_shift_id, reason, status
  ) values (
    v_branch, v_actor, p_requester_shift_id,
    p_target_user_id, p_target_shift_id, trim(p_reason), 'pending'
  )
  returning * into v_row;

  return v_row;
end $$;

-- Nhân viên tự hủy yêu cầu đổi ca đang pending
create or replace function public.cancel_shift_swap(
  p_swap_id uuid
) returns public.shift_swaps
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_row public.shift_swaps;
begin
  if v_actor is null or v_role is null then
    raise exception 'forbidden: active user required';
  end if;

  update public.shift_swaps
     set status = 'cancelled'
   where id = p_swap_id
     and requester_id = v_actor
     and status = 'pending'
   returning * into v_row;

  if not found then
    raise exception 'pending shift swap not found';
  end if;

  return v_row;
end $$;

-- Manager/Admin duyệt đổi ca (hoán đổi nguyên tử 1 chiều hoặc 2 chiều, vẫn thực thi EXCLUDE constraint chống trùng ca thứ 3)
create or replace function public.review_shift_swap(
  p_swap_id uuid,
  p_approved boolean,
  p_review_note text default null
) returns public.shift_swaps
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role public.app_role := app.user_role();
  v_actor_branch uuid := app.user_branch();
  v_swap public.shift_swaps;
  v_req_shift public.shifts;
  v_tgt_shift public.shifts;
  v_row public.shift_swaps;
  v_note text := nullif(trim(coalesce(p_review_note, '')), '');
  v_change_reason text;
begin
  if v_actor is null or v_role is null or v_role not in ('manager', 'admin') then
    raise exception 'forbidden: manager or admin required';
  end if;

  select * into v_swap from public.shift_swaps where id = p_swap_id for update;
  if not found then
    raise exception 'shift swap not found';
  end if;
  if v_role = 'manager' and v_swap.branch_id <> v_actor_branch then
    raise exception 'forbidden: cross-branch swap review';
  end if;
  if v_swap.status <> 'pending' then
    raise exception 'shift swap is not pending';
  end if;

  if not p_approved then
    update public.shift_swaps
       set status = 'rejected',
           reviewed_by = v_actor,
           reviewed_at = now(),
           review_note = v_note
     where id = p_swap_id
     returning * into v_row;
    return v_row;
  end if;

  -- Kiểm tra cả 2 nhân sự vẫn đang hoạt động trong chi nhánh
  if not exists (
    select 1 from public.profiles
     where id = v_swap.requester_id and branch_id = v_swap.branch_id and is_active = true
  ) or not exists (
    select 1 from public.profiles
     where id = v_swap.target_user_id and branch_id = v_swap.branch_id and is_active = true
  ) then
    raise exception 'one of swap participants is inactive or moved branch';
  end if;

  -- Khóa các ca theo thứ tự id cố định để chống deadlock
  perform 1
    from public.shifts
   where id in (v_swap.requester_shift_id, coalesce(v_swap.target_shift_id, v_swap.requester_shift_id))
   order by id
   for update;

  select * into v_req_shift from public.shifts where id = v_swap.requester_shift_id;
  if not found or v_req_shift.user_id <> v_swap.requester_id or v_req_shift.status = 'cancelled' then
    raise exception 'requester shift is no longer eligible for swap';
  end if;

  if v_swap.target_shift_id is not null then
    select * into v_tgt_shift from public.shifts where id = v_swap.target_shift_id;
    if not found or v_tgt_shift.user_id <> v_swap.target_user_id or v_tgt_shift.status = 'cancelled' then
      raise exception 'target shift is no longer eligible for swap';
    end if;
  end if;

  v_change_reason := 'Đổi ca đã duyệt: ' || left(coalesce(v_note, v_swap.reason), 200);

  -- Hoãn kiểm tra EXCLUDE trong bước hoán đổi 2 ca giao giờ, rồi kiểm tra ngay lập tức sau khi đổi xong
  set constraints all deferred;

  update public.shifts
     set user_id = v_swap.target_user_id,
         last_change_reason = v_change_reason
   where id = v_swap.requester_shift_id;

  if v_swap.target_shift_id is not null then
    update public.shifts
       set user_id = v_swap.requester_id,
           last_change_reason = v_change_reason
     where id = v_swap.target_shift_id;
  end if;

  -- Nếu đổi ca gây trùng với ca thứ 3 của bất kỳ nhân viên nào -> ném exclusion_violation và rollback toàn bộ
  set constraints all immediate;

  update public.shift_swaps
     set status = 'approved',
         reviewed_by = v_actor,
         reviewed_at = now(),
         review_note = v_note
   where id = p_swap_id
   returning * into v_row;

  return v_row;
end $$;

-- ───────────── 6. Quyền thực thi RPC & Realtime publication ─────────────
revoke all on function
  public.list_branch_coworkers(uuid),
  public.save_shift(uuid, uuid, uuid, timestamptz, timestamptz, uuid, text, text, text),
  public.cancel_shift(uuid, text),
  public.delete_draft_shift(uuid),
  public.publish_week_shifts(uuid, date),
  public.copy_previous_week_shifts(uuid, date),
  public.request_leave(public.leave_kind, timestamptz, timestamptz, text),
  public.cancel_leave_request(uuid),
  public.review_leave_request(uuid, boolean, text),
  public.request_shift_swap(uuid, uuid, uuid, text),
  public.cancel_shift_swap(uuid),
  public.review_shift_swap(uuid, boolean, text)
from public, anon;

grant execute on function
  public.list_branch_coworkers(uuid),
  public.save_shift(uuid, uuid, uuid, timestamptz, timestamptz, uuid, text, text, text),
  public.cancel_shift(uuid, text),
  public.delete_draft_shift(uuid),
  public.publish_week_shifts(uuid, date),
  public.copy_previous_week_shifts(uuid, date),
  public.request_leave(public.leave_kind, timestamptz, timestamptz, text),
  public.cancel_leave_request(uuid),
  public.review_leave_request(uuid, boolean, text),
  public.request_shift_swap(uuid, uuid, uuid, text),
  public.cancel_shift_swap(uuid),
  public.review_shift_swap(uuid, boolean, text)
to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.shifts;
    alter publication supabase_realtime add table public.leave_requests;
    alter publication supabase_realtime add table public.shift_swaps;
  end if;
end $$;
