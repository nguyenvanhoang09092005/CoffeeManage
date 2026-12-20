-- @expect-pass: 2
\set ON_ERROR_STOP on
insert into auth.users(id) values('00000000-0000-0000-0000-0000000000b1');
insert into public.branches(id,name) values('11111111-1111-1111-1111-111111111111','loadtest_retention_guard');
insert into public.profiles(id,branch_id,role,full_name,is_active) values('00000000-0000-0000-0000-0000000000b1','11111111-1111-1111-1111-111111111111','admin','Synthetic admin',true);
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000000b1';
set request.jwt.claim.aal='aal2';
select public.execute_guarded_action('run_data_retention_job','{"p_dry_run":true,"p_note":"guard test"}','10000000-0000-0000-0000-000000000011');
select public.execute_guarded_action('run_data_retention_job','{"p_dry_run":true,"p_note":"guard test"}','10000000-0000-0000-0000-000000000011');
select case when count(*)=1 then 'PASS same retention intent makes one run' else 'FAIL duplicate retention run' end from public.data_retention_runs;
do $$ begin
  begin perform public.execute_guarded_action('run_data_retention_job','{"p_dry_run":false,"p_note":"changed"}','10000000-0000-0000-0000-000000000011'); raise exception 'FAIL changed retention payload accepted';
  exception when invalid_parameter_value then raise notice 'PASS retention payload mismatch rejected'; end;
end $$;
