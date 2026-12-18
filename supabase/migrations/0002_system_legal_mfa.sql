-- 0002_system_legal_mfa.sql — Tham số pháp lý, bảo vệ dữ liệu cá nhân, idempotency và hàm MFA app.require_aal2().
-- Quy ước: chỉ thêm migration mới, không sửa file cũ; mọi bảng public PHẢI bật RLS.

-- ───────────── Hàm kiểm tra MFA AAL2 (cho bảng/thao tác nhạy cảm) ─────────────
create or replace function app.require_aal2() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()->>'aal') = 'aal2', false)
     and exists (
       select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.is_active
     )
$$;
revoke all on function app.require_aal2() from public, anon;
grant execute on function app.require_aal2() to authenticated;

-- Giới hạn timeout cho role authenticated (bỏ qua nếu chạy trên môi trường không đủ quyền alter role)
do $$ begin
  alter role authenticated set statement_timeout = '5s';
  alter role authenticated set idle_in_transaction_session_timeout = '10s';
exception when insufficient_privilege then null;
end $$;

-- ───────────── 1. legal_params: tham số luật theo ngày hiệu lực ─────────────
create table public.legal_params (
  id uuid primary key default gen_random_uuid(),
  key text not null check (length(key) between 1 and 100),
  value jsonb not null default '{}'::jsonb,
  effective_from date not null,
  source_url text check (source_url is null or length(source_url) <= 500),
  needs_verification boolean not null default true,
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (key, effective_from)
);
create index legal_params_key_effective_idx on public.legal_params (key, effective_from desc);

-- Seed lương tối thiểu 2026 (NĐ 293/2025/NĐ-CP), 2027 (NĐ 399/2026/NĐ-CP) và placeholder cần kế toán xác nhận
insert into public.legal_params (key, value, effective_from, source_url, needs_verification, note) values
  (
    'min_wage_monthly',
    '{"region_1": 5310000, "region_2": 4730000, "region_3": 4140000, "region_4": 3700000}'::jsonb,
    date '2026-01-01',
    'https://luatvietnam.vn',
    false,
    'NĐ 293/2025/NĐ-CP: Lương tối thiểu tháng theo vùng (VND), hiệu lực từ 01/01/2026'
  ),
  (
    'min_wage_hourly',
    '{"region_1": 25500, "region_2": 22700, "region_3": 19900, "region_4": 17800}'::jsonb,
    date '2026-01-01',
    'https://luatvietnam.vn',
    false,
    'NĐ 293/2025/NĐ-CP: Lương tối thiểu giờ theo vùng (VND), hiệu lực từ 01/01/2026'
  ),
  (
    'min_wage_monthly',
    '{"region_1": 5700000, "region_2": 5080000, "region_3": 4450000, "region_4": null}'::jsonb,
    date '2027-01-01',
    'https://vietnamplus.vn',
    true,
    'NĐ 399/2026/NĐ-CP: Lương tối thiểu tháng từ 01/01/2027; vùng IV để trống chờ xác minh'
  ),
  (
    'bhxh_rates',
    '{}'::jsonb,
    date '2026-01-01',
    null,
    true,
    'Tỷ lệ đóng BHXH/BHYT/BHTN và mức trần đóng — kế toán xác nhận trước khi chạy lương thật'
  ),
  (
    'pit_rules',
    '{}'::jsonb,
    date '2026-01-01',
    null,
    true,
    'Thuế TNCN (giảm trừ gia cảnh, biểu thuế lũy tiến) — kế toán xác nhận trước khi chạy lương thật'
  ),
  (
    'overtime_rules',
    '{}'::jsonb,
    date '2026-01-01',
    null,
    true,
    'Giới hạn và hệ số trả lương giờ làm thêm, ca đêm — kế toán xác nhận theo BLLĐ hiện hành'
  ),
  (
    'retention_policy',
    '{}'::jsonb,
    date '2026-01-01',
    null,
    true,
    'Thời hạn lưu trữ chứng từ lương/thuế và dữ liệu cá nhân — kế toán và luật sư xác nhận'
  );

-- ───────────── 2. consents: đồng ý xử lý dữ liệu cá nhân (bất biến, có phiên bản) ─────────────
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  version text not null check (length(version) between 1 and 50),
  purpose text not null default 'employment_and_operations' check (length(purpose) between 1 and 100),
  accepted_at timestamptz not null default now(),
  ip_address inet,
  user_agent text check (user_agent is null or length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  unique (user_id, version, purpose)
);
create index consents_user_accepted_idx on public.consents (user_id, accepted_at desc);

create trigger consents_immutable before update or delete on public.consents
  for each row execute function app.deny_mutation();

-- ───────────── 3. data_requests: yêu cầu truy cập/sửa/xóa dữ liệu cá nhân ─────────────
create type public.data_request_kind as enum ('access', 'rectify', 'delete', 'export');
create type public.data_request_status as enum ('pending', 'in_review', 'completed', 'rejected');

create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind public.data_request_kind not null,
  status public.data_request_status not null default 'pending',
  reason text check (reason is null or length(reason) <= 1000),
  resolution_note text check (resolution_note is null or length(resolution_note) <= 1000),
  handled_by uuid references public.profiles(id),
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index data_requests_user_created_idx on public.data_requests (user_id, created_at desc);
create index data_requests_status_created_idx on public.data_requests (status, created_at desc);

-- ───────────── 4. idempotency_keys: chống ghi trùng tác vụ nhạy cảm (chỉ service_role/RPC) ─────────────
create table public.idempotency_keys (
  key text primary key check (length(key) between 1 and 128),
  scope text not null check (length(scope) between 1 and 64),
  actor_id uuid references public.profiles(id) on delete set null,
  request_hash text not null check (length(request_hash) between 1 and 128),
  response_status int check (response_status is null or response_status between 100 and 599),
  response_body jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index idempotency_keys_expires_idx on public.idempotency_keys (expires_at);
create index idempotency_keys_actor_idx on public.idempotency_keys (actor_id, created_at desc);

-- ───────────── Audit triggers ─────────────
create trigger audit_legal_params  after insert or update or delete on public.legal_params  for each row execute function app.audit();
create trigger audit_consents      after insert                     on public.consents      for each row execute function app.audit();
create trigger audit_data_requests after insert or update or delete on public.data_requests for each row execute function app.audit();

-- ───────────── RLS & GRANT tối thiểu ─────────────
alter table public.legal_params     enable row level security;
alter table public.consents         enable row level security;
alter table public.data_requests    enable row level security;
alter table public.idempotency_keys enable row level security;

revoke all on public.legal_params, public.consents, public.data_requests, public.idempotency_keys from anon, authenticated;

-- legal_params: mọi tài khoản đang hoạt động được đọc; chỉ admin có MFA (aal2) được thêm/sửa (áp dụng mẫu app.require_aal2())
grant select, insert, update on public.legal_params to authenticated;
create policy legal_params_read on public.legal_params for select to authenticated
  using ((select app.user_role()) is not null);
create policy legal_params_admin_insert on public.legal_params for insert to authenticated
  with check ((select app.user_role()) = 'admin' and (select app.require_aal2()));
create policy legal_params_admin_update on public.legal_params for update to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()))
  with check ((select app.user_role()) = 'admin' and (select app.require_aal2()));

-- consents: nhân viên chỉ thêm & đọc của mình; admin đọc tất cả; bất biến (không update/delete)
grant select, insert on public.consents to authenticated;
create policy consents_read on public.consents for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or (select app.user_role()) = 'admin'
  );
create policy consents_insert_self on public.consents for insert to authenticated
  with check (user_id = (select auth.uid()) and (select app.user_role()) is not null);

-- data_requests: nhân viên tạo (pending) & xem yêu cầu của mình; chỉ admin có MFA (aal2) xem tất cả và xử lý
grant select, insert, update on public.data_requests to authenticated;
create policy data_requests_read on public.data_requests for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or (select app.user_role()) = 'admin'
  );
create policy data_requests_insert_self on public.data_requests for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select app.user_role()) is not null
    and status = 'pending'
    and handled_by is null
    and handled_at is null
  );
create policy data_requests_admin_update on public.data_requests for update to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()))
  with check ((select app.user_role()) = 'admin' and (select app.require_aal2()));

-- idempotency_keys: không cấp quyền trực tiếp cho anon/authenticated (chỉ service_role / RPC security definer)
