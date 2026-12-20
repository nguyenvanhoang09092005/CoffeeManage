-- @expect-pass: 3
\set ON_ERROR_STOP on
-- The test auth stub creates the publication before 0001; migrations 0001/0006/0017
-- add the 21 original members, and 0019 must prune them to this exact allowlist.
select case when array_agg(tablename::text order by tablename) = array['alerts','cash_shifts','orders','report_refresh_log','stock_shortages']::text[]
then 'PASS exact retained publication membership' else 'FAIL publication membership mismatch' end
from pg_publication_tables where pubname='supabase_realtime';
select case when not has_function_privilege('authenticated','public.record_payment(uuid,public.payment_method,integer,text,uuid)','EXECUTE')
then 'PASS record_payment stays revoked' else 'FAIL legacy payment was regranted' end;
select case when bool_and(relrowsecurity) then 'PASS pruning keeps RLS enabled' else 'FAIL RLS disabled' end
from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r';
