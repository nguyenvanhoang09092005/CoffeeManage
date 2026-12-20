-- @expect-pass: 4
\set ON_ERROR_STOP on
insert into auth.users(id) values('00000000-0000-0000-0000-0000000000b1');
insert into public.branches(id,name) values('11111111-1111-1111-1111-111111111111','loadtest_guard');
insert into public.profiles(id,branch_id,role,full_name,is_active) values('00000000-0000-0000-0000-0000000000b1','11111111-1111-1111-1111-111111111111','manager','Synthetic',true);
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000000b1';
select public.execute_guarded_action('open_cash_shift','{"p_opening_float_vnd":0}','10000000-0000-0000-0000-000000000001');
select public.execute_guarded_action('open_cash_shift','{"p_opening_float_vnd":0}','10000000-0000-0000-0000-000000000001');
select case when count(*)=1 then 'PASS same intent makes one cash shift' else 'FAIL duplicate shift' end from public.cash_shifts;
do $$ begin
  begin perform public.execute_guarded_action('open_cash_shift','{"p_opening_float_vnd":1}','10000000-0000-0000-0000-000000000001');raise exception 'FAIL changed payload accepted';exception when invalid_parameter_value then raise notice 'PASS payload mismatch rejected';end;
  begin perform public.execute_guarded_action('admin_reset_user_mfa','{}','10000000-0000-0000-0000-000000000002');raise exception 'FAIL arbitrary RPC allowed';exception when invalid_parameter_value then raise notice 'PASS action whitelist';end;
  begin perform 1 from public.idempotency_keys;raise exception 'FAIL private intent store read';exception when insufficient_privilege then raise notice 'PASS intent store private';end;
end $$;
