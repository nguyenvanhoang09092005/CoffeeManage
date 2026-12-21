-- @expect-pass: 28
\set ON_ERROR_STOP on
insert into auth.users(id) values
('00000000-0000-0000-0000-0000000025a1'),('00000000-0000-0000-0000-0000000025b1'),('00000000-0000-0000-0000-0000000025c1'),('00000000-0000-0000-0000-0000000025d1');
insert into public.branches(id,name) values('11111111-1111-1111-1111-111111112501','Role A'),('22222222-2222-2222-2222-222222222502','Role B');
insert into public.profiles(id,branch_id,role,full_name) values
('00000000-0000-0000-0000-0000000025a1','11111111-1111-1111-1111-111111112501','admin','Synthetic Admin'),
('00000000-0000-0000-0000-0000000025b1','11111111-1111-1111-1111-111111112501','manager','Synthetic Manager'),
('00000000-0000-0000-0000-0000000025c1','11111111-1111-1111-1111-111111112501','staff','Synthetic Staff'),
('00000000-0000-0000-0000-0000000025d1','22222222-2222-2222-2222-222222222502','staff','Other Branch');
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000025c1';
do $$begin begin perform public.open_cash_shift(0);raise exception 'cashier position bypass';exception when insufficient_privilege then raise notice 'PASS standard staff cannot open cash shift';end;end$$;
select case when not app.has_permission('pos.kds') and not app.has_permission('pos.cashier') then 'PASS standard position cannot use KDS or cashier' else 'FAIL workstation default' end;
do $$begin begin perform public.get_role_workspace('reports');raise exception 'staff reports bypass';exception when insufficient_privilege then raise notice 'PASS staff denied reports';end;end$$;
do $$begin begin perform public.get_role_workspace('audit');raise exception 'staff audit bypass';exception when insufficient_privilege then raise notice 'PASS staff denied audit';end;end$$;
select case when jsonb_array_length(public.get_role_workspace('users')->'rows')=1 then 'PASS staff sees only own profile' else 'FAIL own profile scope' end;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000025b1';
set request.jwt.claim.aal='aal2';
do $$begin begin perform public.get_role_workspace('users','22222222-2222-2222-2222-222222222502');raise exception 'branch bypass';exception when insufficient_privilege then raise notice 'PASS manager cross branch denied';end;end$$;
select case when jsonb_array_length(public.get_role_workspace('users')->'rows')=3 then 'PASS manager own branch users only' else 'FAIL manager users' end;
select case when not(public.get_role_workspace('payroll')::text ~ '(salary|net_vnd|base_rate)') then 'PASS manager hours excludes salary' else 'FAIL salary projection' end;
select case when jsonb_array_length(public.get_branch_audit())=0 then 'PASS manager audit projection scoped' else 'FAIL audit projection' end;
set request.jwt.claim.aal='aal1';
do $$begin begin perform public.get_role_workspace('users');raise exception 'MFA bypass';exception when insufficient_privilege then raise notice 'PASS management workspace requires MFA';end;end$$;
set request.jwt.claim.aal='aal2';
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000025a1';
select case when jsonb_array_length(public.get_role_workspace('branches')->'rows')=2 then 'PASS admin all branches' else 'FAIL admin branch projection' end;
select public.set_login_device_limit(1);
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000025c1';
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-0000000025c1","session_id":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa25c1","aal":"aal1"}';
select case when app.user_role() is null then 'PASS unregistered session denied business' else 'FAIL unregistered session' end;
do $$begin begin insert into public.login_sessions(id,user_id,device_id,device_name) values('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa25ff',auth.uid(),'forged-device','Forged');raise exception 'direct session insert';exception when insufficient_privilege then raise notice 'PASS session registration cannot be forged by direct insert';end;end$$;
select public.touch_login_session('test-phone-a','Synthetic Phone');
select case when app.user_role()='staff' then 'PASS registered session admitted' else 'FAIL register' end;
select public.touch_login_session('test-phone-a','Synthetic Phone');
select case when (select count(*) from public.login_sessions)=1 then 'PASS heartbeat idempotent' else 'FAIL duplicate session' end;
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-0000000025c1","session_id":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa25c2","aal":"aal1"}';
do $$begin begin perform public.touch_login_session('test-phone-a','Spoofed Same Device');raise exception 'device label spoof bypass';exception when insufficient_privilege then raise notice 'PASS reusing client device id cannot bypass concurrent session limit';end;end$$;
do $$begin begin perform public.touch_login_session('test-phone-b','Synthetic Second');raise exception 'limit bypass';exception when insufficient_privilege then raise notice 'PASS device limit enforced server side';end;end$$;
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-0000000025c1","session_id":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa25c1","aal":"aal1"}';
do $$begin begin perform public.set_login_device_limit(100);raise exception 'limit privilege bypass';exception when insufficient_privilege then raise notice 'PASS staff cannot change session limit';end;end$$;
do $$begin begin perform public.configure_login_device('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa25c1','cashier','/staff/cashier');raise exception 'kiosk bypass';exception when insufficient_privilege then raise notice 'PASS staff cannot configure kiosks';end;end$$;
select public.record_role_denial('/admin/users');select public.record_role_denial('/admin/users');
reset role;
select case when (select count(*) from public.audit_log where action='ROLE_ACCESS_DENIED')=1 then 'PASS denied route audit rate limited and server actor' else 'FAIL denial audit' end;
set role authenticated;
set request.jwt.claims='';
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000025d1';
select case when (select count(*) from public.login_sessions)=0 then 'PASS another user cannot read sessions' else 'FAIL session IDOR' end;
do $$begin begin perform public.revoke_login_session('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa25c1');raise exception 'revoke IDOR';exception when insufficient_privilege then raise notice 'PASS another user cannot revoke session';end;end$$;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000025c1';
set request.jwt.claims='{"sub":"00000000-0000-0000-0000-0000000025c1","session_id":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa25c1","aal":"aal1"}';
select public.revoke_login_session('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa25c1');
select case when app.user_role() is null then 'PASS revoked session immediately loses RLS role' else 'FAIL revoke' end;
do $$begin begin perform public.touch_login_session('test-phone-a','Synthetic Phone');raise exception 'revoked heartbeat bypass';exception when insufficient_privilege then raise notice 'PASS heartbeat cannot restore revoked session';end;end$$;
set request.jwt.claims='';
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000025d1';
set realtime.topic='pos-broadcast:11111111-1111-1111-1111-111111112501';
do $$begin begin insert into realtime.messages(topic) values('inaccessible');raise exception 'topic bypass';exception when insufficient_privilege then raise notice 'PASS foreign private broadcast topic denied';end;end$$;
set realtime.topic='pos-broadcast:22222222-2222-2222-2222-222222222502';
insert into realtime.messages(topic) values('accessible');
select case when (select count(*) from realtime.messages)=1 then 'PASS own private broadcast topic admitted' else 'FAIL own topic' end;
reset role;
set role anon;
do $$begin begin perform public.get_role_workspace('users');raise exception 'anonymous RPC bypass';exception when insufficient_privilege then raise notice 'PASS anon cannot call workspace RPC';end;end$$;
reset role;
select case when not exists(select 1 from pg_tables where schemaname='public' and not rowsecurity) then 'PASS every public table has RLS' else 'FAIL missing RLS' end;
