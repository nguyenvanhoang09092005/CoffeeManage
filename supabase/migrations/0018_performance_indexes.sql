-- 0018_performance_indexes.sql
-- Evidence-based index optimizations from Master Prompt 05 load test & DB audit:
-- 1. audit_log (largest table) previously had only audit_log_pkey (id); add (at DESC) and (entity, at DESC)
--    for /admin/audit pagination and filtering without full sequential scans.
-- 2. report_refresh_log previously lacked a refreshed_at DESC index for the hot ORDER BY refreshed_at DESC LIMIT 1 query.
-- 3. Drop exact duplicate index stock_levels_branch_item_idx (already covered by UNIQUE stock_levels_branch_id_item_id_key)
--    to reduce write amplification on inventory updates without changing any constraint or semantics.
-- No RLS policies, payment semantics, or inventory semantics are modified.

create index if not exists audit_log_at_idx
  on public.audit_log (at desc);

create index if not exists audit_log_entity_at_idx
  on public.audit_log (entity, at desc);

create index if not exists report_refresh_log_refreshed_at_idx
  on public.report_refresh_log (refreshed_at desc);

drop index if exists public.stock_levels_branch_item_idx;
