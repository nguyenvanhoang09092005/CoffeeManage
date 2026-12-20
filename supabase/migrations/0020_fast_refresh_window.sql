-- OPT-P3 step 1. Shared DB gate; no changes to payment/stock/RLS policies.
create table if not exists public.report_refresh_windows (
  scope text primary key,
  refreshed_at timestamptz not null,
  result jsonb not null
);
alter table public.report_refresh_windows enable row level security;
revoke all on public.report_refresh_windows from public, anon, authenticated;

create or replace function public.refresh_report_views_fast()
returns public.report_refresh_log
language plpgsql security definer set search_path='' as $$
declare
  v_role public.app_role := (select app.user_role());
  v_branch uuid;
  v_scope text;
  v_window public.report_refresh_windows;
  v_log public.report_refresh_log;
begin
  if v_role is null or v_role not in ('admin','manager') then raise exception 'not allowed'; end if;
  v_branch := case when v_role='admin' then null else (select app.user_branch()) end;
  if v_role='manager' and v_branch is null then raise exception 'not allowed'; end if;
  v_scope := coalesce(v_branch::text,'all');
  -- Fast MVs span branches: share the original global MV lock, not one lock per MV reader.
  perform pg_advisory_xact_lock(hashtext('coffeemanage_refresh_report_mvs_fast'));
  select * into v_window from public.report_refresh_windows where scope=v_scope;
  if found and v_window.refreshed_at > clock_timestamp()-interval '45 seconds' then
    select * into v_log from jsonb_populate_record(null::public.report_refresh_log,v_window.result);
    return v_log;
  end if;
  -- Existing dirty check and advisory lock remain inside the implementation.
  v_log := app.refresh_report_mvs_fast('scheduled',v_branch,true);
  insert into public.report_refresh_windows(scope,refreshed_at,result)
  values(v_scope,clock_timestamp(),to_jsonb(v_log))
  on conflict(scope) do update set refreshed_at=excluded.refreshed_at,result=excluded.result;
  return v_log;
end $$;
revoke all on function public.refresh_report_views_fast() from public,anon;
grant execute on function public.refresh_report_views_fast() to authenticated;
-- Rollback (no DROP): restore CREATE OR REPLACE public.refresh_report_views_fast from 0017.
-- Leave the empty/unused RLS-protected gate table; no retention/deletion policy is introduced.
