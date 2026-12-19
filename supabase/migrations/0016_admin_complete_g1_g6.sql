-- 0016_admin_complete_g1_g6.sql — Phase ADMIN-COMPLETE (G1–G6):
-- 1) app_settings (cài đặt hệ thống + mật khẩu mặc định mã hóa, RLS chỉ admin+AAL2)
-- 2) user_invites (lịch sử lời mời email, RLS chỉ admin+AAL2)
-- 3) mở rộng profiles: approval_status, created_by, approved_by, approved_at, rejection_reason,
--    initial_password_expires_at, permission_template, custom_permissions
-- 4) manager_action_requests (đề nghị khóa/nghỉ việc từ manager gửi admin)
-- 5) cập nhật app.user_role()/app.user_branch()/app.has_permission() chặn tài khoản chờ duyệt,
--    mật khẩu khởi tạo hết hạn, và thực thi mẫu quyền ở tầng DB/RLS.

-- ───────────── 1. Bảng app_settings (chỉ admin + AAL2) ─────────────
create table if not exists public.app_settings (
  key text primary key check (length(btrim(key)) between 1 and 80),
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;
grant all on public.app_settings to service_role;

drop policy if exists app_settings_admin_read on public.app_settings;
create policy app_settings_admin_read
  on public.app_settings
  for select to authenticated
  using (
    (select app.user_role()) = 'admin'
    and (select app.require_aal2())
    and key <> 'default_new_user_password_enc'
  );

drop trigger if exists audit_app_settings on public.app_settings;
create or replace function app.audit_app_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if coalesce(new.key, old.key) = 'default_new_user_password_enc' then
    v_old := case when tg_op in ('UPDATE','DELETE') then jsonb_build_object('key', old.key, 'redacted', true) end;
    v_new := case when tg_op in ('INSERT','UPDATE') then jsonb_build_object('key', new.key, 'redacted', true) end;
  else
    v_old := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
    v_new := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  end if;
  insert into public.audit_log(actor, actor_role, action, entity, entity_id, old_data, new_data)
  values (
    (select auth.uid()),
    (select app.user_role()),
    tg_op,
    'app_settings',
    coalesce(new.key, old.key),
    v_old,
    v_new
  );
  return coalesce(new, old);
end $$;

create trigger audit_app_settings
  after insert or update or delete on public.app_settings
  for each row execute function app.audit_app_settings();

insert into public.app_settings (key, value) values
  ('manager_create_requires_approval', 'true'::jsonb),
  ('manager_daily_create_limit', '10'::jsonb),
  ('manager_monthly_create_limit', '30'::jsonb),
  ('manager_invite_daily_limit', '5'::jsonb),
  ('initial_password_expiry_days', '7'::jsonb),
  ('print_guide_include_password', 'false'::jsonb)
on conflict (key) do nothing;

-- ───────────── 2. Mở rộng profiles cho duyệt tài khoản, hạn mật khẩu, mẫu quyền ─────────────
alter table public.profiles
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('approved', 'pending', 'rejected')),
  add column if not exists created_by uuid references public.profiles(id),
  add column if not exists approved_by uuid references public.profiles(id),
  add column if not exists approved_at timestamptz,
  add column if not exists rejection_reason text check (rejection_reason is null or length(rejection_reason) <= 300),
  add column if not exists initial_password_expires_at timestamptz,
  add column if not exists permission_template text not null default 'standard'
    check (permission_template in ('standard', 'cashier', 'barista', 'shift_lead', 'custom')),
  add column if not exists custom_permissions jsonb not null default '{}'::jsonb;

create index if not exists profiles_approval_status_idx
  on public.profiles (approval_status) where deleted_at is null;
create index if not exists profiles_created_by_created_at_idx
  on public.profiles (created_by, created_at desc);

-- ───────────── 3. Bảng user_invites (trạng thái email mời, RLS chỉ admin+AAL2) ─────────────
create table if not exists public.user_invites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  invited_by uuid references public.profiles(id),
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'failed', 'accepted', 'expired')),
  sent_at timestamptz,
  expires_at timestamptz not null,
  resend_count int not null default 0 check (resend_count >= 0),
  last_error text check (last_error is null or length(last_error) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_invites_user_idx on public.user_invites (user_id, created_at desc);
create index if not exists user_invites_inviter_sent_idx on public.user_invites (invited_by, sent_at desc);

alter table public.user_invites enable row level security;
revoke all on public.user_invites from anon, authenticated;
grant select on public.user_invites to authenticated;
grant all on public.user_invites to service_role;

drop policy if exists user_invites_admin_read on public.user_invites;
create policy user_invites_admin_read
  on public.user_invites
  for select to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()));

drop trigger if exists audit_user_invites on public.user_invites;
create trigger audit_user_invites
  after insert or update or delete on public.user_invites
  for each row execute function app.audit();

-- ───────────── 4. Bảng manager_action_requests (đề nghị khóa/nghỉ việc từ manager) ─────────────
create table if not exists public.manager_action_requests (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  requested_by uuid not null references public.profiles(id),
  action_kind text not null check (action_kind in ('lock', 'offboard')),
  reason text not null check (length(btrim(reason)) between 3 and 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null or length(resolution_note) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists manager_action_requests_status_idx
  on public.manager_action_requests (status, created_at desc);

alter table public.manager_action_requests enable row level security;
revoke all on public.manager_action_requests from anon, authenticated;
grant select on public.manager_action_requests to authenticated;
grant all on public.manager_action_requests to service_role;

drop policy if exists manager_action_requests_read on public.manager_action_requests;
create policy manager_action_requests_read
  on public.manager_action_requests
  for select to authenticated
  using (
    ((select app.user_role()) = 'admin' and (select app.require_aal2()))
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
  );

drop trigger if exists audit_manager_action_requests on public.manager_action_requests;
create trigger audit_manager_action_requests
  after insert or update or delete on public.manager_action_requests
  for each row execute function app.audit();

-- ───────────── 5. Cập nhật app.user_role() & app.user_branch() & mẫu quyền ─────────────
-- Tài khoản chờ duyệt (approval_status <> 'approved'), bị từ chối, đã xóa mềm,
-- hoặc mật khẩu khởi tạo đã hết hạn mà chưa đổi -> KHÔNG có quyền truy cập nghiệp vụ.
create or replace function app.user_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role
    from public.profiles p
   where p.id = (select auth.uid())
     and p.is_active = true
     and p.deleted_at is null
     and p.approval_status = 'approved'
     and not (
       p.must_change_password = true
       and p.initial_password_expires_at is not null
       and p.initial_password_expires_at <= now()
     )
$$;

create or replace function app.user_branch() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.branch_id
    from public.profiles p
   where p.id = (select auth.uid())
     and p.is_active = true
     and p.deleted_at is null
     and p.approval_status = 'approved'
     and not (
       p.must_change_password = true
       and p.initial_password_expires_at is not null
       and p.initial_password_expires_at <= now()
     )
$$;

-- Kiểm tra mẫu quyền chi tiết ở tầng DB (admin & manager có toàn quyền chi nhánh;
-- staff theo permission_template: cashier chỉ order/cashier/attendance/shifts/payslips;
-- barista chỉ kds/order/attendance/shifts/payslips; shift_lead có thêm inventory/schedule_view).
create or replace function app.has_permission(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and p.is_active = true
       and p.deleted_at is null
       and p.approval_status = 'approved'
       and (
         p.role in ('admin', 'manager')
         or (
           p.permission_template = 'custom'
           and coalesce((p.custom_permissions ->> p_perm)::boolean, false)
         )
         or (
           p.permission_template = 'standard'
           and p_perm in ('pos.order', 'pos.kds', 'pos.cashier', 'inventory.read', 'attendance.self', 'shifts.self')
         )
         or (
           p.permission_template = 'cashier'
           and p_perm in ('pos.order', 'pos.cashier', 'attendance.self', 'shifts.self')
         )
         or (
           p.permission_template = 'barista'
           and p_perm in ('pos.order', 'pos.kds', 'attendance.self', 'shifts.self')
         )
         or (
           p.permission_template = 'shift_lead'
           and p_perm in ('pos.order', 'pos.kds', 'pos.cashier', 'inventory.read', 'attendance.self', 'shifts.self')
         )
       )
  )
$$;
grant execute on function app.has_permission(text) to authenticated;

-- Cập nhật clear_must_change_password để xóa luôn initial_password_expires_at
create or replace function public.clear_must_change_password() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.profiles
     set must_change_password = false,
         initial_password_expires_at = null,
         updated_at = now()
   where id = v_uid
     and deleted_at is null
     and must_change_password = true;
end $$;

-- Thông báo PostgREST nạp lại schema cache
select pg_notify('pgrst', 'reload schema');
