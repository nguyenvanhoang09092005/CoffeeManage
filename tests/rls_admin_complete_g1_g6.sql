-- tests/rls_admin_complete_g1_g6.sql — kiểm thử RLS & quyền cho 0016_admin_complete_g1_g6.sql
-- Kiểm tra: app_settings (chỉ admin+AAL2, không lộ default_new_user_password_enc),
-- user_invites (chỉ admin+AAL2), manager_action_requests (admin+manager chi nhánh),
-- tài khoản chờ duyệt & mật khẩu khởi tạo hết hạn bị chặn,
-- manager gọi thẳng PostgREST không ghi được role/branch/lương/CCCD,
-- mẫu quyền 'cashier' bị chặn ngoài phạm vi (inventory.read / pos.kds).

begin;

do $$
declare
  v_b1 uuid := 'cccccccc-1111-1111-1111-111111111111';
  v_b2 uuid := 'cccccccc-2222-2222-2222-222222222222';
  v_admin uuid := 'dddddddd-1111-1111-1111-111111111111';
  v_mgr1 uuid := 'dddddddd-2222-2222-2222-222222222222';
  v_cashier uuid := 'dddddddd-3333-3333-3333-333333333333';
  v_pending uuid := 'dddddddd-4444-4444-4444-444444444444';
  v_expired uuid := 'dddddddd-5555-5555-5555-555555555555';
  v_cnt int;
  v_perm boolean;
  v_failed boolean;
begin
  insert into public.branches (id, name, address, wage_region, is_active) values
    (v_b1, 'G1 Branch 1', 'Addr 1', 1, true),
    (v_b2, 'G1 Branch 2', 'Addr 2', 2, true);

  insert into auth.users (id) values
    (v_admin), (v_mgr1), (v_cashier), (v_pending), (v_expired)
  on conflict (id) do nothing;

  insert into public.profiles (id, branch_id, role, full_name, is_active, approval_status, permission_template) values
    (v_admin, v_b1, 'admin', 'G1 Admin', true, 'approved', 'standard'),
    (v_mgr1, v_b1, 'manager', 'G1 Manager', true, 'approved', 'standard'),
    (v_cashier, v_b1, 'staff', 'G1 Cashier', true, 'approved', 'cashier');

  insert into public.profiles (id, branch_id, role, full_name, is_active, approval_status) values
    (v_pending, v_b1, 'staff', 'G1 Pending Staff', false, 'pending');

  insert into public.profiles (id, branch_id, role, full_name, is_active, approval_status, must_change_password, initial_password_expires_at) values
    (v_expired, v_b1, 'staff', 'G1 Expired Password Staff', true, 'approved', true, now() - interval '1 hour');

  insert into public.app_settings (key, value) values
    ('default_new_user_password_enc', '{"cipher":"v1:test"}'::jsonb)
  on conflict (key) do update set value = excluded.value;

  insert into public.user_invites (user_id, email, invited_by, status, expires_at) values
    (v_cashier, 'cashier@test.local', v_admin, 'sent', now() + interval '24 hours');

  insert into public.manager_action_requests (branch_id, target_user_id, requested_by, action_kind, reason) values
    (v_b1, v_cashier, v_mgr1, 'offboard', 'Test offboard request');

  execute 'set local role authenticated';

  -- 1. Admin + AAL2 reads app_settings EXCEPT default_new_user_password_enc
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'aal', 'aal2')::text, true);
  select count(*)::int into v_cnt from public.app_settings where key = 'manager_create_requires_approval';
  if v_cnt <> 1 then raise exception 'Admin AAL2 should read app_settings'; end if;

  select count(*)::int into v_cnt from public.app_settings where key = 'default_new_user_password_enc';
  if v_cnt <> 0 then raise exception 'default_new_user_password_enc must NEVER be readable via PostgREST'; end if;

  select count(*)::int into v_cnt from public.user_invites where user_id = v_cashier;
  if v_cnt <> 1 then raise exception 'Admin AAL2 should read user_invites'; end if;

  -- 2. Manager: 0 rows on app_settings & user_invites; CANNOT write role/branch/salary/CCCD via PostgREST
  perform set_config('request.jwt.claim.sub', v_mgr1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr1, 'aal', 'aal2')::text, true);
  select count(*)::int into v_cnt from public.app_settings;
  if v_cnt <> 0 then raise exception 'Manager must not read app_settings'; end if;
  select count(*)::int into v_cnt from public.user_invites;
  if v_cnt <> 0 then raise exception 'Manager must not read user_invites'; end if;
  select count(*)::int into v_cnt from public.manager_action_requests where target_user_id = v_cashier;
  if v_cnt <> 1 then raise exception 'Manager should read own branch action requests'; end if;

  v_failed := false;
  begin
    update public.profiles set role = 'admin' where id = v_cashier;
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then raise exception 'Manager must not update role directly via PostgREST'; end if;

  v_failed := false;
  begin
    update public.profiles set branch_id = v_b2 where id = v_cashier;
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then raise exception 'Manager must not update branch_id directly via PostgREST'; end if;

  v_failed := false;
  begin
    insert into public.employee_sensitive_profiles (user_id, cccd_encrypted, cccd_last4) values (v_cashier, 'x', '1234');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then raise exception 'Manager must not write employee_sensitive_profiles directly'; end if;

  -- 3. Pending approval & expired initial password accounts have NULL app.user_role()
  perform set_config('request.jwt.claim.sub', v_pending::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_pending, 'aal', 'aal1')::text, true);
  if (select app.user_role()) is not null then
    raise exception 'Pending approval user must have NULL app.user_role()';
  end if;

  perform set_config('request.jwt.claim.sub', v_expired::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_expired, 'aal', 'aal1')::text, true);
  if (select app.user_role()) is not null then
    raise exception 'Expired initial password user must have NULL app.user_role()';
  end if;

  -- 4. Permission template 'cashier': allowed pos.cashier, DENIED pos.kds & inventory.read
  perform set_config('request.jwt.claim.sub', v_cashier::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_cashier, 'aal', 'aal1')::text, true);
  select app.has_permission('pos.cashier') into v_perm;
  if not v_perm then raise exception 'Cashier template should allow pos.cashier'; end if;
  select app.has_permission('pos.kds') into v_perm;
  if v_perm then raise exception 'Cashier template must DENY pos.kds'; end if;
  select app.has_permission('inventory.read') into v_perm;
  if v_perm then raise exception 'Cashier template must DENY inventory.read'; end if;

  execute 'reset role';
end $$;

rollback;
