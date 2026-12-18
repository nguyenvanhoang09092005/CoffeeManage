-- 0010_p9_hardening_legal.sql — P9 Hardening & Pháp lý dữ liệu (NĐ 356/2025/NĐ-CP, lưu trữ/ẩn danh, thu hồi quyền nghỉ việc, rate-limit chấm công)
-- Quy ước: chỉ thêm migration mới; mọi bảng public PHẢI bật RLS.

-- ───────────── 1. Mở rộng profiles để theo dõi nghỉ việc & ẩn danh dữ liệu ─────────────
alter table public.profiles
  add column if not exists offboarded_at timestamptz,
  add column if not exists anonymized_at timestamptz;

-- ───────────── 2. Seed tham số lưu trữ legal_params.retention_* (needs_verification = true) ─────────────
insert into public.legal_params (key, value, effective_from, source_url, needs_verification, note) values
  (
    'retention_payroll_accounting_years',
    '{"years": 10}'::jsonb,
    date '2026-01-01',
    'https://thuvienphapluat.vn',
    true,
    'Luật Kế toán: lưu chứng từ lương, sổ sách, thuế 10 năm (không xóa khi nhân viên nghỉ việc) — kế toán xác nhận'
  ),
  (
    'retention_attendance_selfie_days',
    '{"days": 30}'::jsonb,
    date '2026-01-01',
    'https://chinhphu.vn',
    true,
    'Luật BVDLCN 91/2025/QH15 & NĐ 356/2025/NĐ-CP: thời hạn xóa ngắn hạn ảnh chấm công nhạy cảm (nếu bật) — luật sư xác nhận'
  ),
  (
    'retention_personal_profile_days_after_offboard',
    '{"days": 90}'::jsonb,
    date '2026-01-01',
    'https://chinhphu.vn',
    true,
    'Luật BVDLCN 91/2025/QH15 & NĐ 356/2025/NĐ-CP: thời hạn ẩn danh thông tin liên hệ hồ sơ sau khi nghỉ việc — luật sư xác nhận'
  ),
  (
    'retention_audit_log_days',
    '{"days": 365}'::jsonb,
    date '2026-01-01',
    'https://thuvienphapluat.vn',
    true,
    'Luật An ninh mạng: lưu nhật ký hệ thống tối thiểu 12 tháng — xác nhận trước khi vận hành'
  )
on conflict (key, effective_from) do nothing;

-- ───────────── 3. Bảng data_retention_runs (nhật ký chạy job lưu trữ/ẩn danh — bất biến, bật RLS) ─────────────
create table public.data_retention_runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  ran_by uuid references public.profiles(id),
  dry_run boolean not null default false,
  anonymized_profiles int not null default 0 check (anonymized_profiles >= 0),
  pruned_idempotency_keys int not null default 0 check (pruned_idempotency_keys >= 0),
  policy_snapshot jsonb not null default '{}'::jsonb,
  note text check (note is null or length(note) <= 500)
);

create index data_retention_runs_ran_at_idx on public.data_retention_runs (ran_at desc);

create trigger data_retention_runs_immutable
  before update or delete on public.data_retention_runs
  for each row execute function app.deny_mutation();

create trigger audit_data_retention_runs
  after insert on public.data_retention_runs
  for each row execute function app.audit();

alter table public.data_retention_runs enable row level security;
revoke all on public.data_retention_runs from anon, authenticated;
grant select on public.data_retention_runs to authenticated;

create policy data_retention_runs_admin_read on public.data_retention_runs
  for select to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()));

-- ───────────── 4. RPC chạy job lưu trữ/ẩn danh theo legal_params.retention_* ─────────────
create or replace function public.run_data_retention_job(
  p_dry_run boolean default false,
  p_note text default null
) returns public.data_retention_runs
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := (select app.user_role());
  v_caller_role text := coalesce(nullif(current_setting('role', true), ''), 'none');
  v_is_service boolean := (v_caller_role in ('service_role', 'none', 'postgres') and v_uid is null);
  v_profile_days int := 90;
  v_selfie_days int := 30;
  v_payroll_years int := 10;
  v_audit_days int := 365;
  v_anon_count int := 0;
  v_pruned_idem int := 0;
  v_snapshot jsonb;
  v_run public.data_retention_runs;
begin
  if not v_is_service then
    if v_role is distinct from 'admin' or not (select app.require_aal2()) then
      raise exception 'Admin AAL2 privileges required to run data retention job';
    end if;
  end if;

  select coalesce((value->>'days')::int, 90)
    into v_profile_days
    from public.legal_params
   where key = 'retention_personal_profile_days_after_offboard'
     and effective_from <= current_date
   order by effective_from desc
   limit 1;

  select coalesce((value->>'days')::int, 30)
    into v_selfie_days
    from public.legal_params
   where key = 'retention_attendance_selfie_days'
     and effective_from <= current_date
   order by effective_from desc
   limit 1;

  select coalesce((value->>'years')::int, 10)
    into v_payroll_years
    from public.legal_params
   where key = 'retention_payroll_accounting_years'
     and effective_from <= current_date
   order by effective_from desc
   limit 1;

  select coalesce((value->>'days')::int, 365)
    into v_audit_days
    from public.legal_params
   where key = 'retention_audit_log_days'
     and effective_from <= current_date
   order by effective_from desc
   limit 1;

  v_profile_days := greatest(1, coalesce(v_profile_days, 90));
  v_selfie_days := greatest(1, coalesce(v_selfie_days, 30));
  v_payroll_years := greatest(1, coalesce(v_payroll_years, 10));
  v_audit_days := greatest(30, coalesce(v_audit_days, 365));

  if p_dry_run then
    select count(*)::int into v_anon_count
      from public.profiles
     where is_active = false
       and offboarded_at is not null
       and anonymized_at is null
       and offboarded_at <= now() - make_interval(days => v_profile_days);

    select count(*)::int into v_pruned_idem
      from public.idempotency_keys
     where expires_at < now();
  else
    with updated as (
      update public.profiles
         set full_name = 'Nhân viên đã ẩn danh #' || left(id::text, 8),
             phone = null,
             anonymized_at = now()
       where is_active = false
         and offboarded_at is not null
         and anonymized_at is null
         and offboarded_at <= now() - make_interval(days => v_profile_days)
      returning id
    )
    select count(*)::int into v_anon_count from updated;

    with deleted_keys as (
      delete from public.idempotency_keys
       where expires_at < now()
      returning key
    )
    select count(*)::int into v_pruned_idem from deleted_keys;
  end if;

  v_snapshot := jsonb_build_object(
    'retention_personal_profile_days_after_offboard', v_profile_days,
    'retention_attendance_selfie_days', v_selfie_days,
    'retention_payroll_accounting_years', v_payroll_years,
    'retention_audit_log_days', v_audit_days
  );

  insert into public.data_retention_runs (
    ran_by,
    dry_run,
    anonymized_profiles,
    pruned_idempotency_keys,
    policy_snapshot,
    note
  ) values (
    v_uid,
    p_dry_run,
    v_anon_count,
    v_pruned_idem,
    v_snapshot,
    left(nullif(btrim(coalesce(p_note, '')), ''), 500)
  )
  returning * into v_run;

  return v_run;
end $$;

revoke all on function public.run_data_retention_job(boolean, text) from public, anon;
grant execute on function public.run_data_retention_job(boolean, text) to authenticated, service_role;

-- ───────────── 5. RPC thu hồi quyền khi nhân viên nghỉ việc (is_active=false + thu thiết bị + hết phiên) ─────────────
create or replace function public.offboard_employee(
  p_user_id uuid,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.app_role := (select app.user_role());
  v_caller_role text := coalesce(nullif(current_setting('role', true), ''), 'none');
  v_is_service boolean := (v_caller_role in ('service_role', 'none', 'postgres') and v_actor is null);
  v_target public.profiles;
  v_offboarded_at timestamptz := now();
  v_revoked_devices int := 0;
  v_clean_reason text := left(nullif(btrim(coalesce(p_reason, '')), ''), 300);
begin
  if not v_is_service then
    if v_role is distinct from 'admin' or not (select app.require_aal2()) then
      raise exception 'Admin AAL2 privileges required to offboard employee';
    end if;
    if p_user_id = v_actor then
      raise exception 'Admin cannot offboard their own account';
    end if;
  end if;

  select * into v_target
    from public.profiles
   where id = p_user_id
   for update;

  if not found then
    raise exception 'Target employee not found';
  end if;

  update public.profiles
     set is_active = false,
         offboarded_at = coalesce(offboarded_at, v_offboarded_at)
   where id = p_user_id
  returning offboarded_at into v_offboarded_at;

  with revoked as (
    update public.devices
       set status = 'revoked',
           revoked_at = now(),
           note = coalesce(v_clean_reason, 'Thu hồi tự động khi nhân viên nghỉ việc')
     where user_id = p_user_id
       and status in ('active', 'pending')
    returning id
  )
  select count(*)::int into v_revoked_devices from revoked;

  -- Hủy toàn bộ phiên & refresh token đang hoạt động trong schema auth (nếu tồn tại)
  perform public.admin_revoke_user_sessions(p_user_id);

  insert into public.audit_log (
    actor,
    actor_role,
    source,
    action,
    entity,
    entity_id,
    old_data,
    new_data
  ) values (
    v_actor,
    coalesce(v_role, 'admin'),
    case when v_is_service then 'service' else 'user' end,
    'OFFBOARD_EMPLOYEE',
    'profiles',
    p_user_id,
    jsonb_build_object('is_active', v_target.is_active, 'offboarded_at', v_target.offboarded_at),
    jsonb_build_object(
      'is_active', false,
      'offboarded_at', v_offboarded_at,
      'revoked_devices_count', v_revoked_devices,
      'sessions_revoked', true,
      'reason', v_clean_reason
    )
  );

  return jsonb_build_object(
    'user_id', p_user_id,
    'is_active', false,
    'offboarded_at', v_offboarded_at,
    'revoked_devices_count', v_revoked_devices,
    'sessions_revoked', true
  );
end $$;

revoke all on function public.offboard_employee(uuid, text) from public, anon;
grant execute on function public.offboard_employee(uuid, text) to authenticated, service_role;

-- ───────────── 6. Rate-limit tầng DB cho chấm công (chống spam punch >10 lần/phút/người) ─────────────
create or replace function app.enforce_punch_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_recent_count int;
begin
  select count(*)::int into v_recent_count
    from public.attendance_punches
   where user_id = new.user_id
     and server_at >= now() - interval '1 minute';

  if v_recent_count >= 10 then
    raise exception 'Rate limit exceeded for attendance punches (max 10 per minute)';
  end if;

  return new;
end $$;

create trigger attendance_punches_rate_limit
  before insert on public.attendance_punches
  for each row execute function app.enforce_punch_rate_limit();
