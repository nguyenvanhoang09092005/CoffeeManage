-- 0009_reports.sql — Phase P8: Materialized views báo cáo (schema nội bộ reporting),
-- index cột lọc, log làm mới (RLS), tự làm mới khi đóng ca két (close_cash_shift),
-- và các hàm RPC báo cáo + đối chiếu (chặn staff, ép chi nhánh cho manager, ẩn số tiền lương với manager).
-- Quy ước: tiền là int/bigint VND; mọi ngày/giờ báo cáo quy đổi về Asia/Ho_Chi_Minh; mọi bảng public bật RLS.

-- ───────────── 1. Schema nội bộ reporting (KHÔNG expose trực tiếp qua PostgREST) ─────────────
create schema if not exists reporting;
revoke all on schema reporting from public, anon, authenticated;

-- ───────────── 2. Index bổ sung cho các cột lọc báo cáo trên bảng gốc ─────────────
create index if not exists payments_branch_status_paid_idx
  on public.payments (branch_id, status, paid_at desc);

create index if not exists invoices_branch_status_issued_idx
  on public.invoices (branch_id, status, issued_at desc);

create index if not exists orders_branch_status_created_idx
  on public.orders (branch_id, status, created_at desc);

create index if not exists stock_movements_branch_type_created_idx
  on public.stock_movements (branch_id, movement_type, created_at desc);

create index if not exists stocktakes_branch_approved_idx
  on public.stocktakes (branch_id, approved_at desc)
  where status = 'approved';

-- ───────────── 3. Materialized views báo cáo trong schema reporting ─────────────

-- 3.1 Doanh thu theo ngày & phương thức thanh toán
create materialized view reporting.mv_revenue_daily as
select
  p.branch_id,
  (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date as report_date,
  p.method,
  count(distinct p.order_id)::int as order_count,
  count(*)::int as payment_count,
  coalesce(sum(p.amount_vnd), 0)::bigint as revenue_vnd
from public.payments p
join public.orders o on o.id = p.order_id and o.status = 'paid'
where p.status = 'completed'
group by p.branch_id, (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date, p.method;

create unique index mv_revenue_daily_uidx
  on reporting.mv_revenue_daily (branch_id, report_date, method);
create index mv_revenue_daily_date_branch_idx
  on reporting.mv_revenue_daily (report_date, branch_id);

-- 3.2 Doanh thu theo giờ trong ngày (Asia/Ho_Chi_Minh)
create materialized view reporting.mv_revenue_hourly as
select
  p.branch_id,
  (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date as report_date,
  extract(hour from (p.paid_at at time zone 'Asia/Ho_Chi_Minh'))::smallint as report_hour,
  count(distinct p.order_id)::int as order_count,
  coalesce(sum(p.amount_vnd), 0)::bigint as revenue_vnd
from public.payments p
join public.orders o on o.id = p.order_id and o.status = 'paid'
where p.status = 'completed'
group by
  p.branch_id,
  (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date,
  extract(hour from (p.paid_at at time zone 'Asia/Ho_Chi_Minh'))::smallint;

create unique index mv_revenue_hourly_uidx
  on reporting.mv_revenue_hourly (branch_id, report_date, report_hour);
create index mv_revenue_hourly_date_branch_idx
  on reporting.mv_revenue_hourly (report_date, branch_id);

-- 3.3 Doanh thu theo nhóm món (căn theo ngày thanh toán completed của đơn paid)
create materialized view reporting.mv_revenue_by_category as
with paid_orders as (
  select
    p.order_id,
    p.branch_id,
    (min(p.paid_at) at time zone 'Asia/Ho_Chi_Minh')::date as report_date
  from public.payments p
  join public.orders o on o.id = p.order_id and o.status = 'paid'
  where p.status = 'completed'
  group by p.order_id, p.branch_id
)
select
  po.branch_id,
  po.report_date,
  coalesce(mc.name, nullif(btrim(mi.category), ''), 'Chưa phân loại') as category_name,
  coalesce(sum(oi.qty), 0)::int as items_sold,
  coalesce(sum(oi.qty::bigint * oi.unit_price_vnd::bigint), 0)::bigint as revenue_vnd
from paid_orders po
join public.order_items oi on oi.order_id = po.order_id
join public.menu_items mi on mi.id = oi.menu_item_id
left join public.menu_categories mc on mc.id = mi.category_id
group by
  po.branch_id,
  po.report_date,
  coalesce(mc.name, nullif(btrim(mi.category), ''), 'Chưa phân loại');

create unique index mv_revenue_by_category_uidx
  on reporting.mv_revenue_by_category (branch_id, report_date, category_name);
create index mv_revenue_by_category_date_branch_idx
  on reporting.mv_revenue_by_category (report_date, branch_id);

-- 3.4 Top món bán chạy theo ngày
create materialized view reporting.mv_top_items as
with paid_orders as (
  select
    p.order_id,
    p.branch_id,
    (min(p.paid_at) at time zone 'Asia/Ho_Chi_Minh')::date as report_date
  from public.payments p
  join public.orders o on o.id = p.order_id and o.status = 'paid'
  where p.status = 'completed'
  group by p.order_id, p.branch_id
)
select
  po.branch_id,
  po.report_date,
  mi.id as menu_item_id,
  mi.name as menu_item_name,
  coalesce(mc.name, nullif(btrim(mi.category), ''), 'Chưa phân loại') as category_name,
  coalesce(sum(oi.qty), 0)::int as qty_sold,
  coalesce(sum(oi.qty::bigint * oi.unit_price_vnd::bigint), 0)::bigint as revenue_vnd
from paid_orders po
join public.order_items oi on oi.order_id = po.order_id
join public.menu_items mi on mi.id = oi.menu_item_id
left join public.menu_categories mc on mc.id = mi.category_id
group by
  po.branch_id,
  po.report_date,
  mi.id,
  mi.name,
  coalesce(mc.name, nullif(btrim(mi.category), ''), 'Chưa phân loại');

create unique index mv_top_items_uidx
  on reporting.mv_top_items (branch_id, report_date, menu_item_id);
create index mv_top_items_date_branch_rev_idx
  on reporting.mv_top_items (report_date, branch_id, revenue_vnd desc);

-- 3.5 Giá vốn (COGS) & biên lợi nhuận gộp theo ngày
create materialized view reporting.mv_cogs_margin_daily as
with rev as (
  select
    p.branch_id,
    (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date as report_date,
    coalesce(sum(p.amount_vnd), 0)::bigint as revenue_vnd
  from public.payments p
  join public.orders o on o.id = p.order_id and o.status = 'paid'
  where p.status = 'completed'
  group by p.branch_id, (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date
),
cogs as (
  select
    sm.branch_id,
    (sm.created_at at time zone 'Asia/Ho_Chi_Minh')::date as report_date,
    greatest(
      0::bigint,
      coalesce(sum(case when sm.movement_type = 'out_sale' then sm.total_cost_vnd::bigint
                        when sm.movement_type = 'in_void'  then -sm.total_cost_vnd::bigint
                        else 0::bigint end), 0::bigint)::bigint
    )::bigint as cogs_vnd
  from public.stock_movements sm
  where sm.movement_type in ('out_sale', 'in_void')
  group by sm.branch_id, (sm.created_at at time zone 'Asia/Ho_Chi_Minh')::date
),
combined as (
  select
    coalesce(rev.branch_id, cogs.branch_id) as branch_id,
    coalesce(rev.report_date, cogs.report_date) as report_date,
    coalesce(rev.revenue_vnd, 0::bigint) as revenue_vnd,
    coalesce(cogs.cogs_vnd, 0::bigint) as cogs_vnd
  from rev
  full outer join cogs
    on rev.branch_id = cogs.branch_id and rev.report_date = cogs.report_date
)
select
  branch_id,
  report_date,
  revenue_vnd,
  cogs_vnd,
  (revenue_vnd - cogs_vnd)::bigint as gross_profit_vnd,
  case
    when revenue_vnd > 0 then round(((revenue_vnd - cogs_vnd)::numeric * 10000) / revenue_vnd)::int
    else 0
  end as gross_margin_bps
from combined;

create unique index mv_cogs_margin_daily_uidx
  on reporting.mv_cogs_margin_daily (branch_id, report_date);
create index mv_cogs_margin_daily_date_branch_idx
  on reporting.mv_cogs_margin_daily (report_date, branch_id);

-- 3.6 % chi phí nhân công theo kỳ lương (approved / locked)
create materialized view reporting.mv_labor_cost_monthly as
with labor as (
  select
    pp.id as period_id,
    pp.branch_id,
    pp.period_code,
    pp.period_start,
    pp.period_end,
    pp.status as period_status,
    count(ps.id)::int as employee_count,
    coalesce(sum(ps.gross_vnd + ps.insurance_employer_vnd), 0)::bigint as labor_cost_vnd
  from public.payroll_periods pp
  left join public.payslips ps on ps.period_id = pp.id
  where pp.status in ('approved', 'locked')
  group by pp.id, pp.branch_id, pp.period_code, pp.period_start, pp.period_end, pp.status
),
period_rev as (
  select
    l.period_id,
    coalesce(sum(p.amount_vnd), 0)::bigint as revenue_vnd
  from labor l
  left join public.payments p
    on p.branch_id = l.branch_id
   and p.status = 'completed'
   and (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date between l.period_start and l.period_end
  left join public.orders o
    on o.id = p.order_id and o.status = 'paid'
  where p.id is null or o.id is not null
  group by l.period_id
)
select
  l.period_id,
  l.branch_id,
  l.period_code,
  l.period_start,
  l.period_end,
  l.period_status,
  l.employee_count,
  l.labor_cost_vnd,
  coalesce(pr.revenue_vnd, 0::bigint) as revenue_vnd,
  case
    when coalesce(pr.revenue_vnd, 0) > 0
      then round((l.labor_cost_vnd::numeric * 10000) / pr.revenue_vnd)::int
    else 0
  end as labor_cost_bps
from labor l
left join period_rev pr on pr.period_id = l.period_id;

create unique index mv_labor_cost_monthly_uidx
  on reporting.mv_labor_cost_monthly (branch_id, period_id);
create index mv_labor_cost_monthly_code_branch_idx
  on reporting.mv_labor_cost_monthly (period_code, branch_id);

-- 3.7 Chênh lệch kiểm kê & hao hụt kho theo ngày
create materialized view reporting.mv_inventory_variance_daily as
with st as (
  select
    s.branch_id,
    (coalesce(s.approved_at, s.created_at) at time zone 'Asia/Ho_Chi_Minh')::date as report_date,
    count(distinct s.id)::int as stocktake_count,
    coalesce(sum(sl.variance_value_vnd), 0)::bigint as net_variance_vnd,
    coalesce(sum(abs(sl.variance_value_vnd)), 0)::bigint as abs_variance_vnd
  from public.stocktakes s
  join public.stocktake_lines sl on sl.stocktake_id = s.id
  where s.status = 'approved'
  group by s.branch_id, (coalesce(s.approved_at, s.created_at) at time zone 'Asia/Ho_Chi_Minh')::date
),
wst as (
  select
    sm.branch_id,
    (sm.created_at at time zone 'Asia/Ho_Chi_Minh')::date as report_date,
    coalesce(sum(sm.total_cost_vnd), 0)::bigint as waste_cost_vnd
  from public.stock_movements sm
  where sm.movement_type = 'waste'
  group by sm.branch_id, (sm.created_at at time zone 'Asia/Ho_Chi_Minh')::date
)
select
  coalesce(st.branch_id, wst.branch_id) as branch_id,
  coalesce(st.report_date, wst.report_date) as report_date,
  coalesce(st.stocktake_count, 0)::int as stocktake_count,
  coalesce(st.net_variance_vnd, 0::bigint) as net_variance_vnd,
  coalesce(st.abs_variance_vnd, 0::bigint) as abs_variance_vnd,
  coalesce(wst.waste_cost_vnd, 0::bigint) as waste_cost_vnd
from st
full outer join wst
  on st.branch_id = wst.branch_id and st.report_date = wst.report_date;

create unique index mv_inventory_variance_daily_uidx
  on reporting.mv_inventory_variance_daily (branch_id, report_date);
create index mv_inventory_variance_daily_date_branch_idx
  on reporting.mv_inventory_variance_daily (report_date, branch_id);

-- 3.8 Tổng hợp chuyên cần theo ngày
create materialized view reporting.mv_attendance_summary_daily as
select
  ad.branch_id,
  ad.work_date,
  count(distinct ad.user_id)::int as staff_count,
  coalesce(sum(ad.worked_minutes), 0)::int as total_worked_minutes,
  coalesce(sum(ad.ot_minutes), 0)::int as total_ot_minutes,
  coalesce(sum(ad.night_minutes), 0)::int as total_night_minutes,
  count(*) filter (where ad.late_minutes > 0)::int as late_count,
  coalesce(sum(ad.late_minutes), 0)::int as total_late_minutes,
  count(*) filter (where ad.early_leave_minutes > 0)::int as early_leave_count,
  count(*) filter (where ad.missing_punch_out)::int as missing_punch_out_count
from public.attendance_days ad
group by ad.branch_id, ad.work_date;

create unique index mv_attendance_summary_daily_uidx
  on reporting.mv_attendance_summary_daily (branch_id, work_date);
create index mv_attendance_summary_daily_date_branch_idx
  on reporting.mv_attendance_summary_daily (work_date, branch_id);

-- 3.9 Đối chiếu thanh toán & hóa đơn điện tử theo ngày
create materialized view reporting.mv_invoice_reconciliation_daily as
with pay as (
  select
    p.branch_id,
    (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date as report_date,
    count(*)::int as payment_count,
    coalesce(sum(p.amount_vnd), 0)::bigint as payment_total_vnd
  from public.payments p
  where p.status = 'completed'
  group by p.branch_id, (p.paid_at at time zone 'Asia/Ho_Chi_Minh')::date
),
inv as (
  select
    i.branch_id,
    (coalesce(i.issued_at, i.created_at) at time zone 'Asia/Ho_Chi_Minh')::date as report_date,
    count(*)::int as invoice_count,
    coalesce(sum(i.total_vnd), 0)::bigint as invoice_total_vnd
  from public.invoices i
  where i.status = 'issued'
  group by i.branch_id, (coalesce(i.issued_at, i.created_at) at time zone 'Asia/Ho_Chi_Minh')::date
)
select
  coalesce(pay.branch_id, inv.branch_id) as branch_id,
  coalesce(pay.report_date, inv.report_date) as report_date,
  coalesce(pay.payment_count, 0)::int as payment_count,
  coalesce(pay.payment_total_vnd, 0::bigint) as payment_total_vnd,
  coalesce(inv.invoice_count, 0)::int as invoice_count,
  coalesce(inv.invoice_total_vnd, 0::bigint) as invoice_total_vnd,
  (coalesce(pay.payment_total_vnd, 0::bigint) - coalesce(inv.invoice_total_vnd, 0::bigint))::bigint as diff_vnd
from pay
full outer join inv
  on pay.branch_id = inv.branch_id and pay.report_date = inv.report_date;

create unique index mv_invoice_reconciliation_daily_uidx
  on reporting.mv_invoice_reconciliation_daily (branch_id, report_date);
create index mv_invoice_reconciliation_daily_date_branch_idx
  on reporting.mv_invoice_reconciliation_daily (report_date, branch_id);

-- Thu hồi quyền đọc trực tiếp mọi materialized view đối với public/anon/authenticated
revoke all on all tables in schema reporting from public, anon, authenticated;

-- ───────────── 4. Bảng nhật ký làm mới báo cáo (public, bật RLS, append-only) ─────────────
create table public.report_refresh_log (
  id bigint generated always as identity primary key,
  branch_id uuid references public.branches(id),
  trigger_source text not null check (trigger_source in ('cash_shift_close', 'manual', 'scheduled')),
  triggered_by uuid references public.profiles(id),
  refreshed_at timestamptz not null default now(),
  duration_ms int not null default 0 check (duration_ms >= 0)
);

create index report_refresh_log_branch_refreshed_idx
  on public.report_refresh_log (branch_id, refreshed_at desc);

create trigger report_refresh_log_immutable
  before update or delete on public.report_refresh_log
  for each row execute function app.deny_mutation();

alter table public.report_refresh_log enable row level security;

revoke all on public.report_refresh_log from public, anon, authenticated;
grant select on public.report_refresh_log to authenticated;

create policy report_refresh_log_admin_read on public.report_refresh_log
  for select to authenticated
  using ((select app.user_role()) = 'admin');

create policy report_refresh_log_manager_read on public.report_refresh_log
  for select to authenticated
  using (
    (select app.user_role()) = 'manager'
    and (branch_id is null or branch_id = (select app.user_branch()))
  );

-- ───────────── 5. Hàm nội bộ làm mới materialized views & tích hợp vào close_cash_shift ─────────────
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

  refresh materialized view reporting.mv_revenue_daily;
  refresh materialized view reporting.mv_revenue_hourly;
  refresh materialized view reporting.mv_revenue_by_category;
  refresh materialized view reporting.mv_top_items;
  refresh materialized view reporting.mv_cogs_margin_daily;
  refresh materialized view reporting.mv_labor_cost_monthly;
  refresh materialized view reporting.mv_inventory_variance_daily;
  refresh materialized view reporting.mv_attendance_summary_daily;
  refresh materialized view reporting.mv_invoice_reconciliation_daily;

  v_duration_ms := greatest(0, floor(extract(epoch from (clock_timestamp() - v_started)) * 1000)::int);

  insert into public.report_refresh_log (branch_id, trigger_source, triggered_by, duration_ms)
  values (p_branch_id, p_trigger_source, (select auth.uid()), v_duration_ms)
  returning * into v_log;

  return v_log;
end $$;

revoke all on function app.refresh_all_report_mvs(text, uuid) from public, anon, authenticated;

-- RPC công khai để manager/admin hoặc cron gọi làm mới báo cáo
create or replace function public.refresh_report_views()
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
  return app.refresh_all_report_mvs('manual', v_branch);
end $$;

revoke all on function public.refresh_report_views() from public, anon;
grant execute on function public.refresh_report_views() to authenticated;

-- Cập nhật close_cash_shift để tự làm mới materialized views khi đóng ca két
create or replace function public.close_cash_shift(
  p_shift_id uuid,
  p_counted_cash_vnd int,
  p_note text default null
)
returns public.cash_shifts
language plpgsql security definer set search_path = '' as $$
declare
  v_shift public.cash_shifts;
  v_cash_sales bigint;
  v_expected int;
  v_variance int;
  v_next_status public.cash_shift_status;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;
  if p_counted_cash_vnd is null or p_counted_cash_vnd < 0 then
    raise exception 'invalid counted cash';
  end if;

  select * into v_shift from public.cash_shifts where id = p_shift_id for update;
  if not found or v_shift.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;
  if v_shift.status <> 'open' then
    raise exception 'cash shift is not open';
  end if;

  select coalesce(sum(p.amount_vnd), 0) into v_cash_sales
    from public.payments p
   where p.cash_shift_id = v_shift.id
     and p.method = 'cash'
     and p.status = 'completed';

  v_expected := v_shift.opening_float_vnd + v_cash_sales::int;
  v_variance := p_counted_cash_vnd - v_expected;
  v_next_status := case when v_variance = 0 then 'closed'::public.cash_shift_status
                        else 'pending_approval'::public.cash_shift_status end;

  update public.cash_shifts
     set closed_by = (select auth.uid()),
         closed_at = now(),
         expected_cash_vnd = v_expected,
         counted_cash_vnd = p_counted_cash_vnd,
         variance_vnd = v_variance,
         close_note = nullif(btrim(coalesce(p_note, '')), ''),
         status = v_next_status,
         updated_at = now()
   where id = v_shift.id
   returning * into v_shift;

  perform app.refresh_all_report_mvs('cash_shift_close', v_shift.branch_id);

  return v_shift;
end $$;

revoke all on function public.close_cash_shift(uuid, int, text) from public, anon;
grant execute on function public.close_cash_shift(uuid, int, text) to authenticated;

-- ───────────── 6. Hàm kiểm quyền & giải quyết phạm vi chi nhánh cho báo cáo ─────────────
create or replace function app.resolve_report_branch(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role;
  v_user_branch uuid;
begin
  v_role := (select app.user_role());
  if v_role is null or v_role not in ('admin', 'manager') then
    raise exception 'not allowed';
  end if;

  if p_from is null or p_to is null or p_to < p_from or (p_to - p_from) > 366 then
    raise exception 'invalid date range';
  end if;

  if v_role = 'manager' then
    v_user_branch := (select app.user_branch());
    if v_user_branch is null then
      raise exception 'not allowed';
    end if;
    if p_branch_id is not null and p_branch_id is distinct from v_user_branch then
      raise exception 'not allowed';
    end if;
    return v_user_branch;
  end if;

  return p_branch_id;
end $$;

revoke all on function app.resolve_report_branch(date, date, uuid) from public, anon, authenticated;

-- ───────────── 7. Các RPC truy vấn báo cáo (security definer, ép RLS/vai trò/chi nhánh) ─────────────

-- 7.1 Doanh thu theo ngày & phương thức
create or replace function public.report_revenue_daily(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns table (
  branch_id uuid,
  report_date date,
  method public.payment_method,
  order_count int,
  payment_count int,
  revenue_vnd bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  return query
    select m.branch_id, m.report_date, m.method, m.order_count, m.payment_count, m.revenue_vnd
      from reporting.mv_revenue_daily m
     where m.report_date between p_from and p_to
       and (v_branch is null or m.branch_id = v_branch)
     order by m.report_date asc, m.branch_id asc, m.method asc;
end $$;

-- 7.2 Doanh thu theo giờ
create or replace function public.report_revenue_hourly(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns table (
  report_hour smallint,
  order_count int,
  revenue_vnd bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  return query
    select
      m.report_hour,
      coalesce(sum(m.order_count), 0)::int as order_count,
      coalesce(sum(m.revenue_vnd), 0)::bigint as revenue_vnd
      from reporting.mv_revenue_hourly m
     where m.report_date between p_from and p_to
       and (v_branch is null or m.branch_id = v_branch)
     group by m.report_hour
     order by m.report_hour asc;
end $$;

-- 7.3 Doanh thu theo nhóm món
create or replace function public.report_revenue_by_category(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns table (
  category_name text,
  items_sold int,
  revenue_vnd bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  return query
    select
      m.category_name,
      coalesce(sum(m.items_sold), 0)::int as items_sold,
      coalesce(sum(m.revenue_vnd), 0)::bigint as revenue_vnd
      from reporting.mv_revenue_by_category m
     where m.report_date between p_from and p_to
       and (v_branch is null or m.branch_id = v_branch)
     group by m.category_name
     order by revenue_vnd desc, m.category_name asc;
end $$;

-- 7.4 Top món bán chạy
create or replace function public.report_top_items(
  p_from date,
  p_to date,
  p_branch_id uuid default null,
  p_limit int default 10
)
returns table (
  menu_item_id uuid,
  menu_item_name text,
  category_name text,
  qty_sold int,
  revenue_vnd bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
  v_limit int;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  v_limit := greatest(1, least(coalesce(p_limit, 10), 100));
  return query
    select
      m.menu_item_id,
      m.menu_item_name,
      m.category_name,
      coalesce(sum(m.qty_sold), 0)::int as qty_sold,
      coalesce(sum(m.revenue_vnd), 0)::bigint as revenue_vnd
      from reporting.mv_top_items m
     where m.report_date between p_from and p_to
       and (v_branch is null or m.branch_id = v_branch)
     group by m.menu_item_id, m.menu_item_name, m.category_name
     order by revenue_vnd desc, qty_sold desc, m.menu_item_name asc
     limit v_limit;
end $$;

-- 7.5 Giá vốn & biên lợi nhuận gộp
create or replace function public.report_cogs_margin(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns table (
  branch_id uuid,
  report_date date,
  revenue_vnd bigint,
  cogs_vnd bigint,
  gross_profit_vnd bigint,
  gross_margin_bps int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  return query
    select m.branch_id, m.report_date, m.revenue_vnd, m.cogs_vnd, m.gross_profit_vnd, m.gross_margin_bps
      from reporting.mv_cogs_margin_daily m
     where m.report_date between p_from and p_to
       and (v_branch is null or m.branch_id = v_branch)
     order by m.report_date asc, m.branch_id asc;
end $$;

-- 7.6 % chi phí nhân công (ẩn số tiền lương labor_cost_vnd với manager, chỉ hiện cho admin)
create or replace function public.report_labor_cost(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns table (
  branch_id uuid,
  period_code text,
  period_start date,
  period_end date,
  period_status public.payroll_status,
  employee_count int,
  labor_cost_vnd bigint,
  revenue_vnd bigint,
  labor_cost_bps int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
  v_is_admin boolean;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  v_is_admin := ((select app.user_role()) = 'admin');
  return query
    select
      m.branch_id,
      m.period_code,
      m.period_start,
      m.period_end,
      m.period_status,
      m.employee_count,
      case when v_is_admin then m.labor_cost_vnd else null::bigint end as labor_cost_vnd,
      m.revenue_vnd,
      m.labor_cost_bps
      from reporting.mv_labor_cost_monthly m
     where m.period_end >= p_from
       and m.period_start <= p_to
       and (v_branch is null or m.branch_id = v_branch)
     order by m.period_code asc, m.branch_id asc;
end $$;

-- 7.7 Chênh lệch kiểm kê & hao hụt kho
create or replace function public.report_inventory_variance(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns table (
  branch_id uuid,
  report_date date,
  stocktake_count int,
  net_variance_vnd bigint,
  abs_variance_vnd bigint,
  waste_cost_vnd bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  return query
    select m.branch_id, m.report_date, m.stocktake_count, m.net_variance_vnd, m.abs_variance_vnd, m.waste_cost_vnd
      from reporting.mv_inventory_variance_daily m
     where m.report_date between p_from and p_to
       and (v_branch is null or m.branch_id = v_branch)
     order by m.report_date asc, m.branch_id asc;
end $$;

-- 7.8 Tổng hợp chuyên cần
create or replace function public.report_attendance_summary(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns table (
  branch_id uuid,
  work_date date,
  staff_count int,
  total_worked_minutes int,
  total_ot_minutes int,
  total_night_minutes int,
  late_count int,
  total_late_minutes int,
  early_leave_count int,
  missing_punch_out_count int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  return query
    select
      m.branch_id,
      m.work_date,
      m.staff_count,
      m.total_worked_minutes,
      m.total_ot_minutes,
      m.total_night_minutes,
      m.late_count,
      m.total_late_minutes,
      m.early_leave_count,
      m.missing_punch_out_count
      from reporting.mv_attendance_summary_daily m
     where m.work_date between p_from and p_to
       and (v_branch is null or m.branch_id = v_branch)
     order by m.work_date asc, m.branch_id asc;
end $$;

-- 7.9 Đối chiếu doanh thu báo cáo = payments (completed) = invoices (issued)
create or replace function public.report_reconciliation(
  p_from date,
  p_to date,
  p_branch_id uuid default null
)
returns table (
  branch_id uuid,
  report_date date,
  report_revenue_vnd bigint,
  payment_count int,
  payment_total_vnd bigint,
  invoice_count int,
  invoice_total_vnd bigint,
  payment_diff_vnd bigint,
  invoice_diff_vnd bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  v_branch := app.resolve_report_branch(p_from, p_to, p_branch_id);
  return query
    with rep as (
      select
        r.branch_id,
        r.report_date,
        coalesce(sum(r.revenue_vnd), 0)::bigint as report_revenue_vnd
      from reporting.mv_revenue_daily r
      where r.report_date between p_from and p_to
        and (v_branch is null or r.branch_id = v_branch)
      group by r.branch_id, r.report_date
    ),
    rec as (
      select
        m.branch_id,
        m.report_date,
        m.payment_count,
        m.payment_total_vnd,
        m.invoice_count,
        m.invoice_total_vnd
      from reporting.mv_invoice_reconciliation_daily m
      where m.report_date between p_from and p_to
        and (v_branch is null or m.branch_id = v_branch)
    )
    select
      coalesce(rep.branch_id, rec.branch_id) as branch_id,
      coalesce(rep.report_date, rec.report_date) as report_date,
      coalesce(rep.report_revenue_vnd, 0::bigint) as report_revenue_vnd,
      coalesce(rec.payment_count, 0)::int as payment_count,
      coalesce(rec.payment_total_vnd, 0::bigint) as payment_total_vnd,
      coalesce(rec.invoice_count, 0)::int as invoice_count,
      coalesce(rec.invoice_total_vnd, 0::bigint) as invoice_total_vnd,
      (coalesce(rep.report_revenue_vnd, 0::bigint) - coalesce(rec.payment_total_vnd, 0::bigint))::bigint as payment_diff_vnd,
      (coalesce(rep.report_revenue_vnd, 0::bigint) - coalesce(rec.invoice_total_vnd, 0::bigint))::bigint as invoice_diff_vnd
    from rep
    full outer join rec
      on rep.branch_id = rec.branch_id and rep.report_date = rec.report_date
    order by report_date asc, branch_id asc;
end $$;

-- Thu hồi quyền public/anon và cấp quyền execute cho authenticated trên tất cả RPC báo cáo
revoke all on function
  public.report_revenue_daily(date, date, uuid),
  public.report_revenue_hourly(date, date, uuid),
  public.report_revenue_by_category(date, date, uuid),
  public.report_top_items(date, date, uuid, int),
  public.report_cogs_margin(date, date, uuid),
  public.report_labor_cost(date, date, uuid),
  public.report_inventory_variance(date, date, uuid),
  public.report_attendance_summary(date, date, uuid),
  public.report_reconciliation(date, date, uuid)
from public, anon;

grant execute on function
  public.report_revenue_daily(date, date, uuid),
  public.report_revenue_hourly(date, date, uuid),
  public.report_revenue_by_category(date, date, uuid),
  public.report_top_items(date, date, uuid, int),
  public.report_cogs_margin(date, date, uuid),
  public.report_labor_cost(date, date, uuid),
  public.report_inventory_variance(date, date, uuid),
  public.report_attendance_summary(date, date, uuid),
  public.report_reconciliation(date, date, uuid)
to authenticated;
