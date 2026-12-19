-- AUD-003 (P0): Atomic payroll period calculation persistence (payslips + payslip_lines + legal_snapshot)
-- Service-role only RPC (enforced by GRANT + strict current_setting('role', true) = 'service_role').
-- Rejects empty p_payslips array and finalized (approved/locked) periods.
-- Stale payslip safety:
--   - Only deletes stale payslips when period is 'draft', employee has NO overlapping active contract in the period,
--     AND has NO advances or manual deductions/bonuses/adjustments in the period.
--   - Any other stale payslip (e.g., period is 'reviewed', employee has advances/deductions, or still has an active contract)
--     is NEVER deleted; instead a warning is appended to payslips.warnings for manual review.

create or replace function public.save_payroll_calculation(
  p_period_id uuid,
  p_legal_snapshot jsonb,
  p_payslips jsonb
)
returns setof public.payslips
language plpgsql security definer set search_path = '' as $$
declare
  v_period public.payroll_periods;
  v_active_user_ids uuid[];
  v_item jsonb;
  v_line jsonb;
  v_payslip_id uuid;
  v_user_id uuid;
begin
  -- Strict service_role guard (in addition to REVOKE/GRANT)
  if coalesce(current_setting('role', true), '') <> 'service_role' then
    raise exception 'service role required';
  end if;

  if p_payslips is null
     or jsonb_typeof(p_payslips) <> 'array'
     or jsonb_array_length(p_payslips) = 0 then
    raise exception 'p_payslips must be a non-empty jsonb array';
  end if;

  select * into v_period
    from public.payroll_periods
   where id = p_period_id
     for update;

  if not found then
    raise exception 'payroll period not found';
  end if;

  if v_period.status in ('approved', 'locked') then
    raise exception 'payroll period finalized';
  end if;

  select coalesce(array_agg((elem->>'user_id')::uuid), '{}'::uuid[])
    into v_active_user_ids
    from jsonb_array_elements(p_payslips) as elem;

  -- Safely delete stale payslips ONLY when:
  -- 1) period is still 'draft'
  -- 2) employee has no active contract overlapping [period_start, period_end] in this branch
  -- 3) employee has no advances or manual deductions/bonuses/adjustments in this period
  -- payslip_lines cascade automatically via FK (payslip_lines_payslip_id_fkey ON DELETE CASCADE)
  if v_period.status = 'draft' then
    delete from public.payslips ps
     where ps.period_id = p_period_id
       and not (ps.user_id = any(v_active_user_ids))
       and not exists (
         select 1
           from public.employment_contracts ec
          where ec.user_id = ps.user_id
            and ec.branch_id = v_period.branch_id
            and ec.effective_from <= v_period.period_end
            and coalesce(ec.effective_to, date '9999-12-31') >= v_period.period_start
       )
       and not exists (
         select 1
           from public.advances a
          where a.period_id = p_period_id
            and a.user_id = ps.user_id
       )
       and not exists (
         select 1
           from public.deductions d
          where d.period_id = p_period_id
            and d.user_id = ps.user_id
       );
  end if;

  -- Any remaining stale payslip not in p_payslips is preserved and flagged with a warning for manual review
  update public.payslips ps
     set warnings = case
           when ps.warnings @> '["stale_payslip_not_deleted_requires_review"]'::jsonb then ps.warnings
           else coalesce(ps.warnings, '[]'::jsonb) || '["stale_payslip_not_deleted_requires_review"]'::jsonb
         end,
         updated_at = now()
   where ps.period_id = p_period_id
     and not (ps.user_id = any(v_active_user_ids));

  for v_item in select * from jsonb_array_elements(p_payslips)
  loop
    v_user_id := (v_item->>'user_id')::uuid;

    insert into public.payslips (
      period_id,
      branch_id,
      user_id,
      contract_id,
      pay_type,
      worked_minutes,
      ot_weekday_minutes,
      ot_weekend_minutes,
      ot_holiday_minutes,
      night_minutes,
      gross_vnd,
      insurance_employee_vnd,
      insurance_employer_vnd,
      taxable_income_vnd,
      pit_vnd,
      advances_vnd,
      deductions_vnd,
      net_vnd,
      warnings,
      calculation_meta
    )
    values (
      p_period_id,
      v_period.branch_id,
      v_user_id,
      nullif(v_item->>'contract_id', '')::uuid,
      (v_item->>'pay_type')::public.pay_type,
      (v_item->>'worked_minutes')::int,
      (v_item->>'ot_weekday_minutes')::int,
      (v_item->>'ot_weekend_minutes')::int,
      (v_item->>'ot_holiday_minutes')::int,
      (v_item->>'night_minutes')::int,
      (v_item->>'gross_vnd')::bigint,
      (v_item->>'insurance_employee_vnd')::bigint,
      (v_item->>'insurance_employer_vnd')::bigint,
      (v_item->>'taxable_income_vnd')::bigint,
      (v_item->>'pit_vnd')::bigint,
      (v_item->>'advances_vnd')::bigint,
      (v_item->>'deductions_vnd')::bigint,
      (v_item->>'net_vnd')::bigint,
      coalesce(v_item->'warnings', '[]'::jsonb),
      coalesce(v_item->'calculation_meta', '{}'::jsonb)
    )
    on conflict (period_id, user_id) do update set
      contract_id = excluded.contract_id,
      pay_type = excluded.pay_type,
      worked_minutes = excluded.worked_minutes,
      ot_weekday_minutes = excluded.ot_weekday_minutes,
      ot_weekend_minutes = excluded.ot_weekend_minutes,
      ot_holiday_minutes = excluded.ot_holiday_minutes,
      night_minutes = excluded.night_minutes,
      gross_vnd = excluded.gross_vnd,
      insurance_employee_vnd = excluded.insurance_employee_vnd,
      insurance_employer_vnd = excluded.insurance_employer_vnd,
      taxable_income_vnd = excluded.taxable_income_vnd,
      pit_vnd = excluded.pit_vnd,
      advances_vnd = excluded.advances_vnd,
      deductions_vnd = excluded.deductions_vnd,
      net_vnd = excluded.net_vnd,
      warnings = excluded.warnings,
      calculation_meta = excluded.calculation_meta,
      updated_at = now()
    returning id into v_payslip_id;

    delete from public.payslip_lines
     where payslip_id = v_payslip_id;

    for v_line in select * from jsonb_array_elements(coalesce(v_item->'lines', '[]'::jsonb))
    loop
      insert into public.payslip_lines (
        payslip_id,
        period_id,
        user_id,
        kind,
        code,
        label,
        amount_vnd,
        source,
        sort_order
      )
      values (
        v_payslip_id,
        p_period_id,
        v_user_id,
        (v_line->>'kind')::public.payslip_line_kind,
        v_line->>'code',
        v_line->>'label',
        (v_line->>'amount_vnd')::bigint,
        v_line->>'source',
        coalesce((v_line->>'sort_order')::int, 0)
      );
    end loop;
  end loop;

  update public.payroll_periods
     set legal_snapshot = coalesce(p_legal_snapshot, '{}'::jsonb),
         updated_at = now()
   where id = p_period_id;

  return query
    select *
      from public.payslips
     where period_id = p_period_id
     order by created_at asc, user_id asc;
end $$;

revoke all on function public.save_payroll_calculation(uuid, jsonb, jsonb) from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.save_payroll_calculation(uuid, jsonb, jsonb) to service_role;
  end if;
end $$;

-- Chặn duyệt kỳ lương (reviewed -> approved) nếu còn bất kỳ phiếu lương nào mang cảnh báo
-- 'stale_payslip_not_deleted_requires_review' chưa được xử lý.
create or replace function app.guard_payroll_period_mutation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_stale_count int;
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

    if old.status = 'reviewed' and new.status = 'approved' then
      select count(*)::int
        into v_stale_count
        from public.payslips ps
       where ps.period_id = new.id
         and ps.warnings @> '["stale_payslip_not_deleted_requires_review"]'::jsonb;

      if v_stale_count > 0 then
        raise exception 'Không thể duyệt kỳ lương: còn % phiếu lương cũ cần rà soát (stale_payslip_not_deleted_requires_review). Vui lòng xử lý các phiếu lương này trước khi duyệt.', v_stale_count;
      end if;
    end if;
  end if;

  return new;
end $$;
