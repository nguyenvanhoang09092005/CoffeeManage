-- @expect-pass: 3
\set ON_ERROR_STOP on
select case when relrowsecurity then 'PASS refresh gate RLS' else 'FAIL gate RLS' end from pg_class where oid='public.report_refresh_windows'::regclass;
set role authenticated;
do $$ begin
  begin perform 1 from public.report_refresh_windows; raise exception 'FAIL direct gate access';
  exception when insufficient_privilege then raise notice 'PASS direct gate access denied'; end;
  begin perform public.refresh_report_views_fast(); raise exception 'FAIL unauthenticated refresh';
  exception when raise_exception then if sqlerrm='not allowed' then raise notice 'PASS refresh role guard'; else raise; end if; end;
end $$;
