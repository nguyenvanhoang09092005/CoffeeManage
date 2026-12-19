-- tests/rls_admin_users_branches.sql — kiểm thử RLS & trigger cho 0015_admin_users_and_branches.sql
-- Kiểm tra 3 vai trò (admin/manager/staff), chi nhánh khác, tài khoản bị khóa/xóa mềm,
-- bảo vệ admin hoạt động cuối cùng, bảng CCCD nhạy cảm, và chặn xóa chi nhánh còn dữ liệu.

begin;

do $$
declare
  v_b1 uuid := 'aaaaaaaa-1111-1111-1111-111111111111';
  v_b2 uuid := 'aaaaaaaa-2222-2222-2222-222222222222';
  v_b_empty uuid := 'aaaaaaaa-3333-3333-3333-333333333333';
  v_admin uuid := 'bbbbbbbb-1111-1111-1111-111111111111';
  v_mgr1 uuid := 'bbbbbbbb-2222-2222-2222-222222222222';
  v_staff1 uuid := 'bbbbbbbb-3333-3333-3333-333333333333';
  v_staff2 uuid := 'bbbbbbbb-4444-4444-4444-444444444444';
  v_locked uuid := 'bbbbbbbb-5555-5555-5555-555555555555';
  v_deleted uuid := 'bbbbbbbb-6666-6666-6666-666666666666';
  v_suspended uuid := 'bbbbbbbb-7777-7777-7777-777777777777';
  v_cnt int;
  v_reactivated boolean;
  v_failed boolean;
begin
  -- Seed branches
  insert into public.branches (id, name, address, wage_region, opening_hours, is_active) values
    (v_b1, 'Test Branch 1', 'Addr 1', 1, '07:00 - 22:00', true),
    (v_b2, 'Test Branch 2', 'Addr 2', 2, '08:00 - 21:00', true),
    (v_b_empty, 'Empty Branch', 'Addr 3', 1, '07:00 - 22:00', true);

  -- Seed auth.users
  insert into auth.users (id) values
    (v_admin), (v_mgr1), (v_staff1), (v_staff2), (v_locked), (v_deleted), (v_suspended)
  on conflict (id) do nothing;

  -- Seed profiles
  insert into public.profiles (id, branch_id, role, full_name, is_active, must_change_password) values
    (v_admin, v_b1, 'admin', 'Sole Admin', true, false),
    (v_mgr1, v_b1, 'manager', 'Manager B1', true, false),
    (v_staff1, v_b1, 'staff', 'Staff B1', true, true),
    (v_staff2, v_b2, 'staff', 'Staff B2', true, false),
    (v_locked, v_b1, 'staff', 'Locked Staff', false, false);

  insert into public.profiles (id, branch_id, role, full_name, is_active, deleted_at) values
    (v_deleted, v_b1, 'staff', 'Deleted Staff', false, now());

  insert into public.profiles (id, branch_id, role, full_name, is_active, suspended_until, suspend_reason) values
    (v_suspended, v_b1, 'staff', 'Suspended Staff', false, now() - interval '5 minutes', 'Temp test');

  insert into public.employee_sensitive_profiles (user_id, cccd_encrypted, cccd_last4) values
    (v_staff1, 'enc:test-cipher', '1234');

  -- 1. Trigger: cannot demote or deactivate or soft-delete the last active admin
  -- (Only if there are no other active admins in the test DB)
  select count(*)::int into v_cnt
    from public.profiles
   where role = 'admin' and is_active = true and deleted_at is null;

  if v_cnt = 1 then
    v_failed := false;
    begin
      update public.profiles set role = 'manager' where id = v_admin;
    exception when raise_exception then
      v_failed := true;
    end;
    if not v_failed then
      raise exception 'Expected last active admin demotion to fail';
    end if;

    v_failed := false;
    begin
      update public.profiles set is_active = false where id = v_admin;
    exception when raise_exception then
      v_failed := true;
    end;
    if not v_failed then
      raise exception 'Expected last active admin deactivation to fail';
    end if;

    v_failed := false;
    begin
      update public.profiles set deleted_at = now() where id = v_admin;
    exception when raise_exception then
      v_failed := true;
    end;
    if not v_failed then
      raise exception 'Expected last active admin soft-delete to fail';
    end if;
  end if;

  -- 2. Trigger: cannot delete branch with employees, CAN delete empty branch
  v_failed := false;
  begin
    delete from public.branches where id = v_b1;
  exception when raise_exception then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected deleting branch with employees to fail';
  end if;

  delete from public.branches where id = v_b_empty;

  -- 3. RLS on employee_sensitive_profiles: admin+aal2 CAN read, admin+aal1/manager/staff CANNOT
  execute 'set local role authenticated';

  -- Admin + AAL1: 0 rows
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'aal', 'aal1')::text, true);
  select count(*)::int into v_cnt from public.employee_sensitive_profiles where user_id = v_staff1;
  if v_cnt <> 0 then
    raise exception 'Admin AAL1 should not read employee_sensitive_profiles (got %)', v_cnt;
  end if;

  -- Admin + AAL2: 1 row
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'aal', 'aal2')::text, true);
  select count(*)::int into v_cnt from public.employee_sensitive_profiles where user_id = v_staff1;
  if v_cnt <> 1 then
    raise exception 'Admin AAL2 should read employee_sensitive_profiles (got %)', v_cnt;
  end if;

  -- Manager + AAL2: 0 rows on sensitive, sees own branch non-deleted profiles only
  perform set_config('request.jwt.claim.sub', v_mgr1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr1, 'aal', 'aal2')::text, true);
  select count(*)::int into v_cnt from public.employee_sensitive_profiles;
  if v_cnt <> 0 then
    raise exception 'Manager must not read employee_sensitive_profiles (got %)', v_cnt;
  end if;

  select count(*)::int into v_cnt from public.profiles where id = v_staff2;
  if v_cnt <> 0 then
    raise exception 'Manager must not read other branch profile (got %)', v_cnt;
  end if;

  select count(*)::int into v_cnt from public.profiles where id = v_deleted;
  if v_cnt <> 0 then
    raise exception 'Manager must not read soft-deleted profile (got %)', v_cnt;
  end if;

  -- Staff: only sees self, cannot read sensitive
  perform set_config('request.jwt.claim.sub', v_staff1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff1, 'aal', 'aal1')::text, true);
  select count(*)::int into v_cnt from public.employee_sensitive_profiles;
  if v_cnt <> 0 then
    raise exception 'Staff must not read employee_sensitive_profiles';
  end if;

  -- Staff clears own must_change_password
  perform public.clear_must_change_password();
  select count(*)::int into v_cnt from public.profiles where id = v_staff1 and must_change_password = false;
  if v_cnt <> 1 then
    raise exception 'Expected clear_must_change_password to clear flag';
  end if;

  -- Locked user: app.user_role() is null, cannot see other profiles
  perform set_config('request.jwt.claim.sub', v_locked::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_locked, 'aal', 'aal1')::text, true);
  select count(*)::int into v_cnt from public.profiles where id = v_staff1;
  if v_cnt <> 0 then
    raise exception 'Locked user must not read other profiles';
  end if;

  -- Suspended user with expired suspended_until: auto-reactivates via sync_my_suspension_status
  perform set_config('request.jwt.claim.sub', v_suspended::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_suspended, 'aal', 'aal1')::text, true);
  select public.sync_my_suspension_status() into v_reactivated;
  if not v_reactivated then
    raise exception 'Expected expired suspension to auto-reactivate';
  end if;

  execute 'reset role';
end $$;

rollback;
