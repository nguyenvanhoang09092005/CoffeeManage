-- 0017_realtime_sync.sql — Additive Realtime publication, REPLICA IDENTITY FULL,
-- và nâng cấp refresh Materialized Views (CONCURRENTLY + phân tầng Fast/Slow + dirty-check).
-- Bảo mật: KHÔNG thêm các bảng nhạy cảm (employee_sensitive_profiles, payslips, payslip_lines,
-- employment_contracts, advances, deductions, app_settings, user_invites) hay bảng log khối lượng lớn
-- (audit_log, stock_movements) vào publication supabase_realtime.
-- Mọi bảng public vẫn giữ nguyên ENABLE ROW LEVEL SECURITY (49/49).

-- ───────────── 1. Thêm 17 bảng vận hành được duyệt vào publication supabase_realtime (idempotent) ─────────────
do $$
declare
  v_table text;
  v_tables text[] := array[
    -- Phase 1: POS, Thanh toán & Thực đơn
    'payments',
    'cash_shifts',
    'invoices',
    'menu_items',
    'menu_categories',
    -- Phase 2: Kho, Chấm công & Thiết bị
    'stock_levels',
    'stock_shortages',
    'purchase_orders',
    'stocktakes',
    'attendance_punches',
    'attendance_corrections',
    'devices',
    'alerts',
    -- Phase 3: Quản trị, Báo cáo & Trạng thái kỳ lương (chỉ metadata, không có tiền lương cá nhân)
    'profiles',
    'manager_action_requests',
    'report_refresh_log',
    'payroll_periods'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array v_tables loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end $$;

-- ───────────── 2. REPLICA IDENTITY FULL cho các bảng có thao tác DELETE + filter branch_id ─────────────
alter table public.orders replica identity full;
alter table public.shifts replica identity full;
alter table public.menu_items replica identity full;
alter table public.menu_categories replica identity full;

-- ───────────── 3. Nâng cấp refresh Materialized Views: CONCURRENTLY + phân tầng Fast/Slow ─────────────
-- Toàn bộ 9 MV trong 0009_reports.sql đã có UNIQUE INDEX (*_uidx) và được tạo WITH DATA,
-- nên hỗ trợ REFRESH MATERIALIZED VIEW CONCURRENTLY (không giữ ACCESS EXCLUSIVE lock khi đọc báo cáo).

create or replace function app.refresh_report_mvs_fast(
  p_trigger_source text,
  p_branch_id uuid default null,
  p_skip_if_clean boolean default true
)
returns public.report_refresh_log
language plpgsql security definer set search_path = '' as $$
declare
  v_started timestamptz := clock_timestamp();
  v_duration_ms int;
  v_last_refresh timestamptz;
  v_has_changes boolean := true;
  v_log public.report_refresh_log;
begin
  if p_trigger_source not in ('cash_shift_close', 'manual', 'scheduled') then
    raise exception 'invalid refresh trigger_source';
  end if;

  -- Chống chồng chéo (anti-stampede): chỉ 1 job refresh fast chạy tại một thời điểm
  if not pg_try_advisory_xact_lock(hashtext('coffeemanage_refresh_report_mvs_fast')) then
    select * into v_log
    from public.report_refresh_log
    order by refreshed_at desc
    limit 1;
    return v_log;
  end if;

  if p_skip_if_clean and p_trigger_source = 'scheduled' then
    select max(refreshed_at) into v_last_refresh
    from public.report_refresh_log;

    if v_last_refresh is not null then
      select (
        exists (select 1 from public.payments where paid_at > v_last_refresh or created_at > v_last_refresh)
        or exists (select 1 from public.orders where updated_at > v_last_refresh)
        or exists (select 1 from public.invoices where issued_at > v_last_refresh or created_at > v_last_refresh)
        or exists (select 1 from public.stock_movements where created_at > v_last_refresh)
      ) into v_has_changes;

      if not v_has_changes then
        select * into v_log
        from public.report_refresh_log
        order by refreshed_at desc
        limit 1;
        return v_log;
      end if;
    end if;
  end if;

  refresh materialized view concurrently reporting.mv_revenue_daily;
  refresh materialized view concurrently reporting.mv_revenue_hourly;
  refresh materialized view concurrently reporting.mv_revenue_by_category;
  refresh materialized view concurrently reporting.mv_top_items;
  refresh materialized view concurrently reporting.mv_cogs_margin_daily;
  refresh materialized view concurrently reporting.mv_invoice_reconciliation_daily;

  v_duration_ms := greatest(0, floor(extract(epoch from (clock_timestamp() - v_started)) * 1000)::int);

  insert into public.report_refresh_log (branch_id, trigger_source, triggered_by, duration_ms)
  values (p_branch_id, p_trigger_source, (select auth.uid()), v_duration_ms)
  returning * into v_log;

  return v_log;
end $$;

revoke all on function app.refresh_report_mvs_fast(text, uuid, boolean) from public, anon, authenticated;

create or replace function app.refresh_report_mvs_slow(
  p_trigger_source text,
  p_branch_id uuid default null
)
returns public.report_refresh_log
language plpgsql security definer set search_path = '' as $$
declare
  v_started timestamptz := clock_timestamp();
  v_duration_ms int;
  v_log public.report_refresh_log;
begin
  if p_trigger_source not in ('cash_shift_close', 'manual', 'scheduled') then
    raise exception 'invalid refresh trigger_source';
  end if;

  if not pg_try_advisory_xact_lock(hashtext('coffeemanage_refresh_report_mvs_slow')) then
    select * into v_log
    from public.report_refresh_log
    order by refreshed_at desc
    limit 1;
    return v_log;
  end if;

  refresh materialized view concurrently reporting.mv_labor_cost_monthly;
  refresh materialized view concurrently reporting.mv_inventory_variance_daily;
  refresh materialized view concurrently reporting.mv_attendance_summary_daily;

  v_duration_ms := greatest(0, floor(extract(epoch from (clock_timestamp() - v_started)) * 1000)::int);

  insert into public.report_refresh_log (branch_id, trigger_source, triggered_by, duration_ms)
  values (p_branch_id, p_trigger_source, (select auth.uid()), v_duration_ms)
  returning * into v_log;

  return v_log;
end $$;

revoke all on function app.refresh_report_mvs_slow(text, uuid) from public, anon, authenticated;

-- Cập nhật app.refresh_all_report_mvs dùng CONCURRENTLY + advisory lock (giữ nguyên signature cũ)
create or replace function app.refresh_all_report_mvs(
  p_trigger_source text,
  p_branch_id uuid default null
)
returns public.report_refresh_log
language plpgsql security definer set search_path = '' as $$
declare
  v_started timestamptz := clock_timestamp();
  v_duration_ms int;
  v_log public.report_refresh_log;
begin
  if p_trigger_source not in ('cash_shift_close', 'manual', 'scheduled') then
    raise exception 'invalid refresh trigger_source';
  end if;

  perform pg_advisory_xact_lock(hashtext('coffeemanage_refresh_report_mvs_all'));

  refresh materialized view concurrently reporting.mv_revenue_daily;
  refresh materialized view concurrently reporting.mv_revenue_hourly;
  refresh materialized view concurrently reporting.mv_revenue_by_category;
  refresh materialized view concurrently reporting.mv_top_items;
  refresh materialized view concurrently reporting.mv_cogs_margin_daily;
  refresh materialized view concurrently reporting.mv_labor_cost_monthly;
  refresh materialized view concurrently reporting.mv_inventory_variance_daily;
  refresh materialized view concurrently reporting.mv_attendance_summary_daily;
  refresh materialized view concurrently reporting.mv_invoice_reconciliation_daily;

  v_duration_ms := greatest(0, floor(extract(epoch from (clock_timestamp() - v_started)) * 1000)::int);

  insert into public.report_refresh_log (branch_id, trigger_source, triggered_by, duration_ms)
  values (p_branch_id, p_trigger_source, (select auth.uid()), v_duration_ms)
  returning * into v_log;

  return v_log;
end $$;

revoke all on function app.refresh_all_report_mvs(text, uuid) from public, anon, authenticated;

-- RPC công khai chỉ làm mới Fast MVs (doanh thu/COGS/HĐ) cho manager/admin
create or replace function public.refresh_report_views_fast()
returns public.report_refresh_log
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role;
  v_branch uuid;
begin
  v_role := (select app.user_role());
  if v_role is null or v_role not in ('admin', 'manager') then
    raise exception 'not allowed';
  end if;

  v_branch := case when v_role = 'admin' then null else (select app.user_branch()) end;
  return app.refresh_report_mvs_fast('manual', v_branch, false);
end $$;

revoke all on function public.refresh_report_views_fast() from public, anon;
grant execute on function public.refresh_report_views_fast() to authenticated;
