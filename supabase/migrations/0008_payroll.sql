-- 0008_payroll.sql — Phase P7: Hợp đồng lao động, tham số luật lương 2026–2027,
-- kỳ lương (draft -> reviewed -> approved -> locked), phiếu lương & chi tiết dòng,
-- ứng lương, khấu trừ/thưởng/điều chỉnh kỳ sau, trigger khóa bất biến, RLS & audit.
-- Lưu ý đánh số: 0007_inventory.sql đã dùng ở P6 nên P7 dùng 0008_payroll.sql.
-- Tiền luôn là số nguyên VND (bigint), KHÔNG dùng float.

create extension if not exists btree_gist;

-- ───────────── 1. Vùng lương tối thiểu theo chi nhánh ─────────────
alter table public.branches
  add column if not exists wage_region smallint not null default 1 check (wage_region between 1 and 4);

-- ───────────── 2. Cập nhật legal_params theo văn bản 2026–2027 (kèm source_url) ─────────────
insert into public.legal_params (key, value, effective_from, source_url, needs_verification, note) values
  (
    'min_wage_monthly',
    '{"region_1": 5700000, "region_2": 5080000, "region_3": 4450000, "region_4": 4040000}'::jsonb,
    date '2027-01-01',
    'https://chinhphu.vn',
    true,
    'NĐ 399/2026/NĐ-CP: Lương tối thiểu tháng theo vùng (VND) từ 01/01/2027 — kế toán xác nhận trước khi áp dụng'
  ),
  (
    'min_wage_hourly',
    '{"region_1": 27400, "region_2": 24400, "region_3": 21400, "region_4": 19400}'::jsonb,
    date '2027-01-01',
    'https://chinhphu.vn',
    true,
    'NĐ 399/2026/NĐ-CP: Lương tối thiểu giờ theo vùng (VND) từ 01/01/2027 — kế toán xác nhận trước khi áp dụng'
  ),
  (
    'bhxh_rates',
    '{
      "employee": {"bhxh": 0.08, "bhyt": 0.015, "bhtn": 0.01},
      "employer": {"bhxh": 0.175, "bhyt": 0.03, "bhtn": 0.01},
      "reference_level_vnd": 2340000,
      "bhxh_bhyt_cap_multiplier": 20,
      "bhxh_bhyt_cap_vnd": 46800000,
      "bhtn_cap_multiplier_min_wage": 20
    }'::jsonb,
    date '2026-01-01',
    'https://luatvietnam.vn',
    true,
    'Luật BHXH 2024 (41/2024/QH15) & NĐ 73/2024/NĐ-CP: Tỷ lệ đóng 10.5%/21.5%, mức tham chiếu 2.340.000đ, trần BHXH/BHYT 46.800.000đ (H1/2026) — kế toán xác nhận đối tượng part-time & kinh phí công đoàn'
  ),
  (
    'bhxh_rates',
    '{
      "employee": {"bhxh": 0.08, "bhyt": 0.015, "bhtn": 0.01},
      "employer": {"bhxh": 0.175, "bhyt": 0.03, "bhtn": 0.01},
      "reference_level_vnd": 2530000,
      "bhxh_bhyt_cap_multiplier": 20,
      "bhxh_bhyt_cap_vnd": 50600000,
      "bhtn_cap_multiplier_min_wage": 20
    }'::jsonb,
    date '2026-07-01',
    'https://thuvienphapluat.vn',
    true,
    'NĐ 161/2026/NĐ-CP: Mức tham chiếu/lương cơ sở 2.530.000đ từ 01/07/2026, trần BHXH/BHYT 50.600.000đ — kế toán xác nhận ngày hiệu lực & trần BHTN theo vùng'
  ),
  (
    'pit_rules',
    '{
      "personal_deduction_vnd": 15500000,
      "dependent_deduction_vnd": 6200000,
      "dependent_income_threshold_vnd": 3000000,
      "casual_withholding_rate": 0.10,
      "casual_withholding_threshold_vnd": 2000000,
      "brackets": [
        {"up_to_vnd": 10000000, "rate": 0.05},
        {"up_to_vnd": 30000000, "rate": 0.10},
        {"up_to_vnd": 60000000, "rate": 0.20},
        {"up_to_vnd": 100000000, "rate": 0.30},
        {"up_to_vnd": null, "rate": 0.35}
      ]
    }'::jsonb,
    date '2026-01-01',
    'https://chinhphu.vn',
    true,
    'NQ 110/2025/UBTVQH15 & Luật Thuế TNCN 109/2025/QH15: Giảm trừ bản thân 15,5tr, NPT 6,2tr, biểu thuế lũy tiến 5 bậc áp dụng kỳ tính thuế 2026 — kế toán xác nhận tạm khấu trừ hàng tháng'
  ),
  (
    'overtime_rules',
    '{
      "weekday_ot_multiplier": 1.5,
      "weekend_ot_multiplier": 2.0,
      "holiday_ot_multiplier": 3.0,
      "night_premium_rate": 0.3,
      "night_ot_extra_rate": 0.2,
      "night_window": {"start": "22:00", "end": "06:00"},
      "standard_hours_per_day": 8,
      "standard_days_per_month": 26,
      "max_ot_hours_month": 40,
      "max_ot_hours_year": 200
    }'::jsonb,
    date '2026-01-01',
    'https://thuvienphapluat.vn',
    true,
    'BLLĐ 2019 Điều 98, 105-107 & NĐ 145/2020/NĐ-CP: OT 150/200/300%, ca đêm +30% (22:00-06:00), OT ca đêm +20% — kế toán xác nhận ngày công chuẩn 26 ngày/tháng'
  )
on conflict (key, effective_from) do update
set value = excluded.value,
    source_url = excluded.source_url,
    needs_verification = excluded.needs_verification,
    note = excluded.note,
    updated_at = now();

-- ───────────── 3. Kiểu dữ liệu lương ─────────────
create type public.pay_type as enum ('hourly', 'monthly');
create type public.payroll_status as enum ('draft', 'reviewed', 'approved', 'locked');
create type public.payslip_line_kind as enum (
  'earning',
  'allowance',
  'bonus',
  'overtime',
  'night',
  'insurance',
  'tax',
  'advance',
  'deduction',
  'adjustment'
);
create type public.deduction_kind as enum ('deduction', 'bonus', 'prior_adjustment');

-- ───────────── 4. Hợp đồng lao động theo ngày hiệu lực ─────────────
create table public.employment_contracts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  pay_type public.pay_type not null,
  base_rate_vnd bigint not null check (base_rate_vnd > 0),
  standard_hours_per_month int not null default 208 check (standard_hours_per_month between 1 and 312),
  allowance_vnd bigint not null default 0 check (allowance_vnd >= 0),
  non_taxable_allowance_vnd bigint not null default 0 check (non_taxable_allowance_vnd >= 0),
  insurance_base_vnd bigint check (insurance_base_vnd is null or insurance_base_vnd >= 0),
  has_mandatory_insurance boolean not null default true,
  dependents_count smallint not null default 0 check (dependents_count between 0 and 20),
  effective_from date not null,
  effective_to date check (effective_to is null or effective_to >= effective_from),
  below_min_wage_warning boolean not null default false,
  note text check (note is null or length(note) <= 500),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employment_contracts_no_overlap
    exclude using gist (
      user_id with =,
      daterange(effective_from, coalesce(effective_to, date '9999-12-31'), '[]') with &&
    )
);
create index employment_contracts_user_eff_idx on public.employment_contracts (user_id, effective_from desc);
create index employment_contracts_branch_eff_idx on public.employment_contracts (branch_id, effective_from desc);

-- ───────────── 5. Kỳ lương (draft -> reviewed -> approved -> locked) ─────────────
create table public.payroll_periods (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete restrict,
  period_code text not null check (period_code ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  status public.payroll_status not null default 'draft',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 500),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  approval_note text check (approval_note is null or length(approval_note) <= 500),
  locked_by uuid references public.profiles(id),
  locked_at timestamptz,
  legal_snapshot jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, period_code)
);
create index payroll_periods_branch_status_idx on public.payroll_periods (branch_id, status, period_start desc);

-- ───────────── 6. Phiếu lương & từng dòng cấu thành ─────────────
create table public.payslips (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.payroll_periods(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  contract_id uuid references public.employment_contracts(id) on delete restrict,
  pay_type public.pay_type not null,
  worked_minutes int not null default 0 check (worked_minutes >= 0),
  ot_weekday_minutes int not null default 0 check (ot_weekday_minutes >= 0),
  ot_weekend_minutes int not null default 0 check (ot_weekend_minutes >= 0),
  ot_holiday_minutes int not null default 0 check (ot_holiday_minutes >= 0),
  night_minutes int not null default 0 check (night_minutes >= 0),
  gross_vnd bigint not null default 0 check (gross_vnd >= 0),
  insurance_employee_vnd bigint not null default 0 check (insurance_employee_vnd >= 0),
  insurance_employer_vnd bigint not null default 0 check (insurance_employer_vnd >= 0),
  taxable_income_vnd bigint not null default 0 check (taxable_income_vnd >= 0),
  pit_vnd bigint not null default 0 check (pit_vnd >= 0),
  advances_vnd bigint not null default 0 check (advances_vnd >= 0),
  deductions_vnd bigint not null default 0 check (deductions_vnd >= 0),
  net_vnd bigint not null default 0,
  warnings jsonb not null default '[]'::jsonb,
  calculation_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (period_id, user_id)
);
create index payslips_period_idx on public.payslips (period_id);
create index payslips_user_period_idx on public.payslips (user_id, created_at desc);

create table public.payslip_lines (
  id uuid primary key default gen_random_uuid(),
  payslip_id uuid not null references public.payslips(id) on delete cascade,
  period_id uuid not null references public.payroll_periods(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  kind public.payslip_line_kind not null,
  code text not null check (length(trim(code)) between 1 and 64),
  label text not null check (length(trim(label)) between 1 and 200),
  amount_vnd bigint not null,
  source text not null check (length(trim(source)) between 1 and 120),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index payslip_lines_payslip_idx on public.payslip_lines (payslip_id, sort_order);
create index payslip_lines_period_user_idx on public.payslip_lines (period_id, user_id);

-- ───────────── 7. Ứng lương & khấu trừ / thưởng / điều chỉnh kỳ sau ─────────────
create table public.advances (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.payroll_periods(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  amount_vnd bigint not null check (amount_vnd > 0),
  reason text not null check (length(trim(reason)) between 3 and 500),
  paid_at timestamptz not null default now(),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index advances_period_user_idx on public.advances (period_id, user_id);

create table public.deductions (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.payroll_periods(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  kind public.deduction_kind not null default 'deduction',
  amount_vnd bigint not null check (
    (kind in ('deduction', 'bonus') and amount_vnd > 0)
    or (kind = 'prior_adjustment' and amount_vnd <> 0)
  ),
  reason text not null check (length(trim(reason)) between 3 and 500),
  reference_period_id uuid references public.payroll_periods(id) on delete restrict,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index deductions_period_user_idx on public.deductions (period_id, user_id);

-- ───────────── 8. Trigger updated_at, chặn sửa kỳ locked & khóa chấm công ─────────────
create or replace function app.payroll_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger employment_contracts_touch_updated_at
  before update on public.employment_contracts
  for each row execute function app.payroll_touch_updated_at();

create trigger payroll_periods_touch_updated_at
  before update on public.payroll_periods
  for each row execute function app.payroll_touch_updated_at();

create trigger payslips_touch_updated_at
  before update on public.payslips
  for each row execute function app.payroll_touch_updated_at();

create or replace function app.guard_payroll_period_mutation() returns trigger
language plpgsql as $$
begin
  if old.status = 'locked' then
    raise exception 'payroll period locked';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  if new.status <> old.status then
    if not (
      (old.status = 'draft' and new.status = 'reviewed')
      or (old.status = 'reviewed' and new.status in ('draft', 'approved'))
      or (old.status = 'approved' and new.status in ('reviewed', 'locked'))
    ) then
      raise exception 'invalid payroll status transition: % -> %', old.status, new.status;
    end if;
  end if;

  return new;
end $$;

create trigger payroll_periods_locked_guard
  before update or delete on public.payroll_periods
  for each row execute function app.guard_payroll_period_mutation();

-- Khi kỳ lương chuyển sang locked -> tự khóa toàn bộ attendance_days trong kỳ & chi nhánh đó
create or replace function app.lock_attendance_on_payroll_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'locked' and old.status <> 'locked' then
    update public.attendance_days
       set is_locked = true,
           locked_at = coalesce(new.locked_at, now()),
           updated_at = now()
     where branch_id = new.branch_id
       and work_date between new.period_start and new.period_end
       and not is_locked;
  end if;
  return new;
end $$;

create trigger payroll_periods_lock_attendance
  after update of status on public.payroll_periods
  for each row execute function app.lock_attendance_on_payroll_lock();

create or replace function app.guard_locked_payroll_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_status public.payroll_status;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select status into v_status from public.payroll_periods where id = old.period_id;
    if v_status = 'locked' then
      raise exception 'payroll period locked';
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    select status into v_status from public.payroll_periods where id = new.period_id;
    if v_status = 'locked' then
      raise exception 'payroll period locked';
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger payslips_locked_guard
  before insert or update or delete on public.payslips
  for each row execute function app.guard_locked_payroll_child();

create trigger payslip_lines_locked_guard
  before insert or update or delete on public.payslip_lines
  for each row execute function app.guard_locked_payroll_child();

create trigger advances_locked_guard
  before insert or update or delete on public.advances
  for each row execute function app.guard_locked_payroll_child();

create trigger deductions_locked_guard
  before insert or update or delete on public.deductions
  for each row execute function app.guard_locked_payroll_child();

-- Không cho sửa/xóa hợp đồng đã gắn với kỳ lương locked (chỉ cho đặt effective_to >= cuối kỳ locked để tạo hợp đồng mới)
create or replace function app.guard_locked_employment_contract() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max_locked_end date;
begin
  select max(pp.period_end)
    into v_max_locked_end
    from public.payslips ps
    join public.payroll_periods pp on pp.id = ps.period_id
   where ps.contract_id = old.id
     and pp.status = 'locked';

  if v_max_locked_end is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'contract referenced by locked payroll period';
  end if;

  if new.user_id is not distinct from old.user_id
     and new.branch_id is not distinct from old.branch_id
     and new.pay_type is not distinct from old.pay_type
     and new.base_rate_vnd is not distinct from old.base_rate_vnd
     and new.standard_hours_per_month is not distinct from old.standard_hours_per_month
     and new.allowance_vnd is not distinct from old.allowance_vnd
     and new.non_taxable_allowance_vnd is not distinct from old.non_taxable_allowance_vnd
     and new.insurance_base_vnd is not distinct from old.insurance_base_vnd
     and new.has_mandatory_insurance is not distinct from old.has_mandatory_insurance
     and new.dependents_count is not distinct from old.dependents_count
     and new.effective_from is not distinct from old.effective_from
     and new.effective_to is not null
     and new.effective_to >= v_max_locked_end then
    return new;
  end if;

  raise exception 'contract referenced by locked payroll period';
end $$;

create trigger employment_contracts_locked_guard
  before update or delete on public.employment_contracts
  for each row execute function app.guard_locked_employment_contract();

-- ───────────── 9. Audit triggers ─────────────
create trigger audit_employment_contracts
  after insert or update or delete on public.employment_contracts
  for each row execute function app.audit();

create trigger audit_payroll_periods
  after insert or update or delete on public.payroll_periods
  for each row execute function app.audit();

create trigger audit_payslips
  after insert or update or delete on public.payslips
  for each row execute function app.audit();

create trigger audit_payslip_lines
  after insert or update or delete on public.payslip_lines
  for each row execute function app.audit();

create trigger audit_advances
  after insert or update or delete on public.advances
  for each row execute function app.audit();

create trigger audit_deductions
  after insert or update or delete on public.deductions
  for each row execute function app.audit();

-- ───────────── 10. RLS & GRANT tối thiểu (ghi CHỈ qua API / service_role) ─────────────
alter table public.employment_contracts enable row level security;
alter table public.payroll_periods      enable row level security;
alter table public.payslips             enable row level security;
alter table public.payslip_lines        enable row level security;
alter table public.advances             enable row level security;
alter table public.deductions           enable row level security;

revoke all on
  public.employment_contracts,
  public.payroll_periods,
  public.payslips,
  public.payslip_lines,
  public.advances,
  public.deductions
from anon, authenticated;

-- Chỉ cấp SELECT cho authenticated; mọi thao tác ghi (INSERT/UPDATE/DELETE) bắt buộc đi qua apps/api (service_role)
grant select on
  public.employment_contracts,
  public.payroll_periods,
  public.payslips,
  public.payslip_lines,
  public.advances,
  public.deductions
to authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on
      public.employment_contracts,
      public.payroll_periods,
      public.payslips,
      public.payslip_lines,
      public.advances,
      public.deductions
    to service_role;
  end if;
end $$;

-- employment_contracts: CHỈ admin có MFA (aal2). Manager KHÔNG đọc số tiền lương.
create policy employment_contracts_admin_read on public.employment_contracts
  for select to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()));

-- payroll_periods: không chứa số tiền.
-- Admin (aal2): tất cả; Manager: chi nhánh mình (để rà giờ công); Staff: chỉ kỳ đã locked chi nhánh mình.
create policy payroll_periods_read on public.payroll_periods
  for select to authenticated
  using (
    ((select app.user_role()) = 'admin' and (select app.require_aal2()))
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
    or ((select app.user_role()) = 'staff' and branch_id = (select app.user_branch()) and status = 'locked')
  );

-- payslips: Admin (aal2) xem tất cả; Staff CHỈ xem phiếu lương của chính mình ở kỳ đã locked; Manager = 0 dòng.
create policy payslips_read on public.payslips
  for select to authenticated
  using (
    ((select app.user_role()) = 'admin' and (select app.require_aal2()))
    or (
      (select app.user_role()) = 'staff'
      and user_id = (select auth.uid())
      and exists (
        select 1 from public.payroll_periods pp
         where pp.id = payslips.period_id
           and pp.status = 'locked'
      )
    )
  );

-- payslip_lines: Admin (aal2) xem tất cả; Staff CHỈ xem dòng phiếu lương của chính mình ở kỳ đã locked; Manager = 0 dòng.
create policy payslip_lines_read on public.payslip_lines
  for select to authenticated
  using (
    ((select app.user_role()) = 'admin' and (select app.require_aal2()))
    or (
      (select app.user_role()) = 'staff'
      and user_id = (select auth.uid())
      and exists (
        select 1 from public.payroll_periods pp
         where pp.id = payslip_lines.period_id
           and pp.status = 'locked'
      )
    )
  );

-- advances & deductions: CHỈ admin có MFA (aal2). Manager KHÔNG đọc số tiền lương.
create policy advances_admin_read on public.advances
  for select to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()));

create policy deductions_admin_read on public.deductions
  for select to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()));
