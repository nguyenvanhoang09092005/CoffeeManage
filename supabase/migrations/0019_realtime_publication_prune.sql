-- OPT-P2: publication membership only. No DROP of tables, views, functions or indexes.
-- Deploy the client fallbacks before applying this migration on a running application.
do $$
declare
  v_table record;
  v_keep text[] := array['orders','cash_shifts','stock_shortages','alerts','report_refresh_log'];
begin
  if not exists(select 1 from pg_publication where pubname='supabase_realtime') then
    return;
  end if;
  for v_table in
    select schemaname, tablename from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and not (tablename=any(v_keep))
  loop
    -- The catalog row above proves current membership; reapplication skips removed members.
    execute format('alter publication supabase_realtime drop table %I.%I', v_table.schemaname,v_table.tablename);
  end loop;
end $$;

-- Rollback: restore only these former members (idempotently), without touching data/RLS:
-- do $rollback$
-- declare t text;
-- begin
--   if exists(select 1 from pg_publication where pubname='supabase_realtime') then
--     foreach t in array array['payments','invoices','stock_levels','menu_items','menu_categories',
--       'attendance_punches','attendance_corrections','devices','profiles','manager_action_requests',
--       'purchase_orders','stocktakes','payroll_periods','shifts','leave_requests','shift_swaps'] loop
--       if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
--         execute format('alter publication supabase_realtime add table public.%I',t);
--       end if;
--     end loop;
--   end if;
-- end $rollback$;
