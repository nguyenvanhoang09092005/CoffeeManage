-- 0015_admin_users_and_branches.sql — Phase ADMIN-COMPLETE:
-- Mở rộng hồ sơ nhân sự (vòng đời tài khoản, xóa mềm, tạm dừng, buộc đổi mật khẩu),
-- tách dữ liệu nhạy cảm CCCD (employee_sensitive_profiles — chỉ admin+aal2),
-- bảo vệ admin hoạt động cuối cùng, mở rộng & bảo vệ xóa chi nhánh, RLS & audit.

-- ───────────── 1. Mở rộng bảng profiles ─────────────
alter table public.profiles
  add column if not exists date_of_birth date,
  add column if not exists gender text check (gender is null or gender in ('male', 'female', 'other')),
  add column if not exists address text check (address is null or length(address) <= 300),
  add column if not exists emergency_contact text check (emergency_contact is null or length(emergency_contact) <= 200),
  add column if not exists job_title text check (job_title is null or length(job_title) <= 100),
  add column if not exists hired_at date,
  add column if not exists notes text check (notes is null or length(notes) <= 1000),
  add column if not exists must_change_password boolean not null default false,
  add column if not exists suspended_until timestamptz,
  add column if not exists suspend_reason text check (suspend_reason is null or length(suspend_reason) <= 300),
  add column if not exists locked_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists profiles_deleted_at_idx on public.profiles (deleted_at) where deleted_at is null;
create index if not exists profiles_branch_role_active_idx on public.profiles (branch_id, role, is_active) where deleted_at is null;

-- ───────────── 2. Bảng dữ liệu nhạy cảm CCCD (tách riêng, chỉ admin + AAL2) ─────────────
create table if not exists public.employee_sensitive_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  cccd_encrypted text,
  cccd_last4 text check (cccd_last4 is null or cccd_last4 ~ '^[0-9]{4}$'),
  updated_at timestamptz not null default now()
);

alter table public.employee_sensitive_profiles enable row level security;
revoke all on public.employee_sensitive_profiles from anon, authenticated;
grant select on public.employee_sensitive_profiles to authenticated;
grant all on public.employee_sensitive_profiles to service_role;

drop policy if exists employee_sensitive_profiles_admin_read on public.employee_sensitive_profiles;
create policy employee_sensitive_profiles_admin_read
  on public.employee_sensitive_profiles
  for select to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()));

-- ───────────── 3. Loại hợp đồng trên employment_contracts ─────────────
alter table public.employment_contracts
  add column if not exists contract_type text not null default 'full_time'
    check (contract_type in ('full_time', 'part_time', 'probation', 'seasonal'));

-- ───────────── 4. Cập nhật hàm hỗ trợ RLS & chính sách profiles (chặn user đã xóa mềm) ─────────────
create or replace function app.user_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role
    from public.profiles p
   where p.id = (select auth.uid())
     and p.is_active
     and p.deleted_at is null
$$;

create or replace function app.user_branch() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.branch_id
    from public.profiles p
   where p.id = (select auth.uid())
     and p.is_active
     and p.deleted_at is null
$$;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (
    (id = (select auth.uid()) and is_active = true and deleted_at is null)
    or (select app.user_role()) = 'admin'
    or (
      (select app.user_role()) = 'manager'
      and branch_id = (select app.user_branch())
      and deleted_at is null
    )
  );

-- ───────────── 5. Trigger bảo vệ admin hoạt động cuối cùng ─────────────
create or replace function app.prevent_last_active_admin_loss() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_remaining int;
begin
  if old.role = 'admin' and old.is_active = true and old.deleted_at is null then
    if tg_op = 'DELETE'
       or new.role is distinct from 'admin'
       or new.is_active is distinct from true
       or new.deleted_at is not null
    then
      select count(*)::int into v_remaining
        from public.profiles
       where role = 'admin'
         and is_active = true
         and deleted_at is null
         and id <> old.id;

      if v_remaining = 0 then
        raise exception 'Cannot demote, deactivate, or delete the last active admin'
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_protect_last_admin on public.profiles;
create trigger profiles_protect_last_admin
  before update or delete on public.profiles
  for each row execute function app.prevent_last_active_admin_loss();

-- ───────────── 6. RPC hỗ trợ vòng đời tài khoản ─────────────
-- 6a. Tự động kích hoạt lại tài khoản tạm dừng đã hết hạn khi user đăng nhập
create or replace function public.sync_my_suspension_status() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_reactivated boolean := false;
begin
  if v_uid is null then
    return false;
  end if;

  update public.profiles
     set is_active = true,
         suspended_until = null,
         suspend_reason = null,
         updated_at = now()
   where id = v_uid
     and is_active = false
     and deleted_at is null
     and locked_at is null
     and offboarded_at is null
     and suspended_until is not null
     and suspended_until <= now();

  if found then
    v_reactivated := true;
    insert into public.audit_log (
      actor,
      actor_role,
      source,
      action,
      entity,
      entity_id,
      old_data,
      new_data
    ) values (
      v_uid,
      (select role from public.profiles where id = v_uid),
      'system',
      'AUTO_REACTIVATE_SUSPENSION',
      'profiles',
      v_uid::text,
      jsonb_build_object('is_active', false),
      jsonb_build_object('is_active', true, 'suspended_until', null)
    );
  end if;

  return v_reactivated;
end $$;

revoke all on function public.sync_my_suspension_status() from public, anon;
grant execute on function public.sync_my_suspension_status() to authenticated;

-- 6b. Xóa cờ must_change_password sau khi user đổi mật khẩu thành công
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
         updated_at = now()
   where id = v_uid
     and deleted_at is null
     and must_change_password = true;
end $$;

revoke all on function public.clear_must_change_password() from public, anon;
grant execute on function public.clear_must_change_password() to authenticated;

-- 6c. Reset MFA factors cho nhân sự (chỉ service_role hoặc admin+AAL2)
create or replace function public.admin_reset_user_mfa(p_user_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.app_role := (select app.user_role());
  v_caller_role text := coalesce(nullif(current_setting('role', true), ''), 'none');
  v_is_service boolean := (v_caller_role in ('service_role', 'none', 'postgres') and v_actor is null);
  v_deleted int := 0;
begin
  if not v_is_service then
    if v_role is distinct from 'admin' or not (select app.require_aal2()) then
      raise exception 'Admin AAL2 privileges required to reset MFA';
    end if;
    if p_user_id = v_actor then
      raise exception 'Admin cannot reset own MFA via admin endpoint';
    end if;
  end if;

  if to_regclass('auth.mfa_factors') is not null then
    execute 'delete from auth.mfa_factors where user_id = $1' using p_user_id;
    get diagnostics v_deleted = row_count;
  end if;

  perform public.admin_revoke_user_sessions(p_user_id);

  return v_deleted;
end $$;

revoke all on function public.admin_reset_user_mfa(uuid) from public, anon;
grant execute on function public.admin_reset_user_mfa(uuid) to authenticated, service_role;

-- ───────────── 7. Mở rộng bảng branches & bảo vệ xóa chi nhánh ─────────────
alter table public.branches
  add column if not exists opening_hours text check (opening_hours is null or length(opening_hours) <= 120),
  add column if not exists is_active boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

create or replace function app.prevent_branch_delete_with_data() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where branch_id = old.id)
     or exists (select 1 from public.orders where branch_id = old.id)
     or exists (select 1 from public.employment_contracts where branch_id = old.id)
     or exists (select 1 from public.shifts where branch_id = old.id)
     or exists (select 1 from public.inventory_items where branch_id = old.id)
     or exists (select 1 from public.payroll_periods where branch_id = old.id)
  then
    raise exception 'Cannot delete branch with existing employees or operational records; deactivate instead'
      using errcode = 'P0001';
  end if;
  return old;
end $$;

drop trigger if exists branches_prevent_delete_with_data on public.branches;
create trigger branches_prevent_delete_with_data
  before delete on public.branches
  for each row execute function app.prevent_branch_delete_with_data();

drop trigger if exists audit_branches on public.branches;
create trigger audit_branches
  after insert or update or delete on public.branches
  for each row execute function app.audit();

-- Thông báo PostgREST nạp lại schema cache (bỏ qua nếu không có listener)
select pg_notify('pgrst', 'reload schema');
