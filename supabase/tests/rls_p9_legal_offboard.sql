-- @expect-pass: 25
-- P9 Legal data retention, employee offboarding revocation & punch rate-limit tests

\set ON_ERROR_STOP off
set client_min_messages = notice;

-- Seed auth.sessions stub to verify session revocation during offboarding
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null
);
create table if not exists auth.refresh_tokens (
  id bigserial primary key,
  user_id text not null
);

insert into auth.users(id) values
  ('90000000-0000-0000-0000-0000000000a1'),
  ('90000000-0000-0000-0000-0000000000b1'),
  ('90000000-0000-0000-0000-0000000000c1'),
  ('90000000-0000-0000-0000-0000000000c2'),
  ('90000000-0000-0000-0000-0000000000d1');

insert into public.branches(id, name, lat, lng, geofence_m) values
  ('91111111-0000-0000-0000-000000000001', 'CN1', 10.7769, 106.7009, 100),
  ('92222222-0000-0000-0000-000000000002', 'CN2', 10.7740, 106.7030, 100);

insert into public.profiles(id, branch_id, role, full_name, phone, is_active, offboarded_at) values
  ('90000000-0000-0000-0000-0000000000a1', '91111111-0000-0000-0000-000000000001', 'admin', 'Admin P9', '0900000001', true, null),
  ('90000000-0000-0000-0000-0000000000b1', '91111111-0000-0000-0000-000000000001', 'manager', 'Manager CN1', '0900000002', true, null),
  ('90000000-0000-0000-0000-0000000000c1', '91111111-0000-0000-0000-000000000001', 'staff', 'Staff Active', '0900000003', true, null),
  ('90000000-0000-0000-0000-0000000000c2', '92222222-0000-0000-0000-000000000002', 'staff', 'Staff Old Offboard', '0900000004', false, now() - interval '120 days'),
  ('90000000-0000-0000-0000-0000000000d1', '91111111-0000-0000-0000-000000000001', 'staff', 'Staff Locked', '0900000005', false, now() - interval '10 days');

insert into public.devices(user_id, branch_id, device_id, device_label, status) values
  ('90000000-0000-0000-0000-0000000000c1', '91111111-0000-0000-0000-000000000001', 'dev-staff-active-01', 'iPhone Staff', 'active');

insert into auth.sessions(user_id) values ('90000000-0000-0000-0000-0000000000c1');
insert into auth.refresh_tokens(user_id) values ('90000000-0000-0000-0000-0000000000c1');

insert into public.idempotency_keys(key, scope, request_hash, expires_at) values
  ('expired-key-1', 'test', 'hash1', now() - interval '2 days'),
  ('fresh-key-1', 'test', 'hash2', now() + interval '1 day');

-- 1. Verify retention_* params seeded with needs_verification = true
select case when count(*) = 4 and bool_and(needs_verification) then 'PASS' else 'FAIL' end || ' P9-1: seed 4 legal_params retention_* (needs_verification=true)'
  from public.legal_params
 where key like 'retention_%' and key <> 'retention_policy';

-- 2. Verify anon blocked on data_retention_runs and RPCs
set role anon;
do $$ begin
  begin
    perform count(*) from public.data_retention_runs;
    raise notice 'FAIL P9-2: anon read data_retention_runs';
  exception when insufficient_privilege then raise notice 'PASS P9-2: anon blocked from data_retention_runs'; end;

  begin
    perform public.run_data_retention_job(true, 'anon');
    raise notice 'FAIL P9-2: anon called run_data_retention_job';
  exception when insufficient_privilege then raise notice 'PASS P9-2: anon blocked from run_data_retention_job'; end;

  begin
    perform public.offboard_employee('90000000-0000-0000-0000-0000000000c1', 'anon');
    raise notice 'FAIL P9-2: anon called offboard_employee';
  exception when insufficient_privilege then raise notice 'PASS P9-2: anon blocked from offboard_employee'; end;
end $$;
reset role;

-- 3. Staff, Manager, Locked user, and Admin AAL1 cannot run retention or offboard
set role authenticated;
set request.jwt.claim.sub = '90000000-0000-0000-0000-0000000000c1';
set request.jwt.claim.aal = 'aal1';
do $$ begin
  begin
    perform public.run_data_retention_job(true, 'staff');
    raise notice 'FAIL P9-3: staff called run_data_retention_job';
  exception when raise_exception then raise notice 'PASS P9-3: staff blocked from run_data_retention_job'; end;

  begin
    perform public.offboard_employee('90000000-0000-0000-0000-0000000000b1', 'staff');
    raise notice 'FAIL P9-3: staff called offboard_employee';
  exception when raise_exception then raise notice 'PASS P9-3: staff blocked from offboard_employee'; end;
end $$;

set request.jwt.claim.sub = '90000000-0000-0000-0000-0000000000b1';
set request.jwt.claim.aal = 'aal2';
do $$ begin
  begin
    perform public.run_data_retention_job(true, 'manager');
    raise notice 'FAIL P9-3: manager called run_data_retention_job';
  exception when raise_exception then raise notice 'PASS P9-3: manager blocked from run_data_retention_job'; end;

  begin
    perform public.offboard_employee('90000000-0000-0000-0000-0000000000c1', 'manager');
    raise notice 'FAIL P9-3: manager called offboard_employee';
  exception when raise_exception then raise notice 'PASS P9-3: manager blocked from offboard_employee'; end;
end $$;

set request.jwt.claim.sub = '90000000-0000-0000-0000-0000000000d1';
set request.jwt.claim.aal = 'aal2';
do $$ begin
  begin
    perform public.run_data_retention_job(true, 'locked');
    raise notice 'FAIL P9-3: locked user called run_data_retention_job';
  exception when raise_exception then raise notice 'PASS P9-3: locked user blocked from run_data_retention_job'; end;
end $$;

set request.jwt.claim.sub = '90000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal1';
do $$ begin
  begin
    perform public.run_data_retention_job(true, 'admin aal1');
    raise notice 'FAIL P9-3: admin aal1 called run_data_retention_job';
  exception when raise_exception then raise notice 'PASS P9-3: admin aal1 blocked from run_data_retention_job'; end;

  begin
    perform public.offboard_employee('90000000-0000-0000-0000-0000000000c1', 'admin aal1');
    raise notice 'FAIL P9-3: admin aal1 called offboard_employee';
  exception when raise_exception then raise notice 'PASS P9-3: admin aal1 blocked from offboard_employee'; end;
end $$;

-- 4. Admin AAL2 runs retention job (dry-run then real)
set request.jwt.claim.aal = 'aal2';

select case when (r.dry_run = true and r.anonymized_profiles = 1 and r.pruned_idempotency_keys = 1) then 'PASS' else 'FAIL' end || ' P9-4: admin aal2 retention dry_run counts 1 profile + 1 expired key'
  from public.run_data_retention_job(true, 'Dry run check') as r;

select case when (r.dry_run = false and r.anonymized_profiles = 1 and r.pruned_idempotency_keys = 1) then 'PASS' else 'FAIL' end || ' P9-4: admin aal2 retention real run anonymizes 1 old offboarded profile'
  from public.run_data_retention_job(false, 'Scheduled run') as r;

select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' P9-4: admin aal2 reads 2 data_retention_runs records'
  from public.data_retention_runs;

-- Verify non-admin roles see 0 rows in data_retention_runs
set request.jwt.claim.sub = '90000000-0000-0000-0000-0000000000b1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P9-4: manager sees 0 rows in data_retention_runs'
  from public.data_retention_runs;

set request.jwt.claim.sub = '90000000-0000-0000-0000-0000000000c1';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P9-4: staff sees 0 rows in data_retention_runs'
  from public.data_retention_runs;

-- 5. Admin AAL2 cannot self-offboard, CAN offboard Staff Active (is_active=false + revoke devices + clear sessions + audit)
set request.jwt.claim.sub = '90000000-0000-0000-0000-0000000000a1';
set request.jwt.claim.aal = 'aal2';

do $$ begin
  begin
    perform public.offboard_employee('90000000-0000-0000-0000-0000000000a1', 'self');
    raise notice 'FAIL P9-5: admin self-offboard allowed';
  exception when raise_exception then raise notice 'PASS P9-5: admin self-offboard blocked'; end;
end $$;

select case
         when (res->>'is_active')::boolean = false
          and (res->>'revoked_devices_count')::int = 1
          and (res->>'sessions_revoked')::boolean = true
         then 'PASS' else 'FAIL'
       end || ' P9-5: offboard_employee deactivates profile, revokes 1 device, revokes sessions'
  from (select public.offboard_employee('90000000-0000-0000-0000-0000000000c1', 'Nghỉ việc cuối tháng') as res) t;

reset role;

-- Verify anonymized profile vs non-expired profile & sessions cleared & audit logged
select case when phone is null and anonymized_at is not null and full_name like 'Nhân viên đã ẩn danh #%' then 'PASS' else 'FAIL' end || ' P9-4: old offboarded profile phone/name anonymized'
  from public.profiles where id = '90000000-0000-0000-0000-0000000000c2';

select case when phone = '0900000005' and anonymized_at is null then 'PASS' else 'FAIL' end || ' P9-4: recent offboarded profile (<90d) preserved'
  from public.profiles where id = '90000000-0000-0000-0000-0000000000d1';

select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' P9-5: auth.sessions cleared for offboarded employee'
  from auth.sessions where user_id = '90000000-0000-0000-0000-0000000000c1';

select case when count(*) = 1 and bool_and(status = 'revoked' and revoked_at is not null) then 'PASS' else 'FAIL' end || ' P9-5: all devices revoked for offboarded employee'
  from public.devices where user_id = '90000000-0000-0000-0000-0000000000c1';

select case when count(*) >= 1 then 'PASS' else 'FAIL' end || ' P9-5: OFFBOARD_EMPLOYEE logged in audit_log'
  from public.audit_log where action = 'OFFBOARD_EMPLOYEE' and entity_id = '90000000-0000-0000-0000-0000000000c1';

-- Verify data_retention_runs is immutable
do $$ begin
  begin
    delete from public.data_retention_runs;
    raise notice 'FAIL P9-6: data_retention_runs deleted';
  exception when raise_exception then raise notice 'PASS P9-6: data_retention_runs immutable (delete blocked)'; end;
end $$;

-- 6. Verify attendance_punches DB rate-limit trigger blocks 11th punch within 1 minute
do $$
declare
  i int;
begin
  for i in 1..10 loop
    insert into public.attendance_punches(user_id, branch_id, kind, work_date, device_id)
    values ('90000000-0000-0000-0000-0000000000b1', '91111111-0000-0000-0000-000000000001', 'in', current_date, 'dev-rate-test');
  end loop;
  begin
    insert into public.attendance_punches(user_id, branch_id, kind, work_date, device_id)
    values ('90000000-0000-0000-0000-0000000000b1', '91111111-0000-0000-0000-000000000001', 'in', current_date, 'dev-rate-test');
    raise notice 'FAIL P9-7: 11th punch in 1 minute was allowed';
  exception when raise_exception then raise notice 'PASS P9-7: 11th punch in 1 minute blocked by DB rate-limit'; end;
end $$;
