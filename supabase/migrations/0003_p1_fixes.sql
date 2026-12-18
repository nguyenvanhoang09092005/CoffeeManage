-- 0003_p1_fixes.sql — Khắc phục các lỗi bảo mật & RLS từ rà soát độc lập P1 (mục 1–9).
-- Quy ước: chỉ thêm migration mới, không sửa 0001/0002; mọi hàm security definer phải set search_path = ''.

-- ───────────── 1. audit_read, consents_read, data_requests_read: nhánh admin yêu cầu AAL2 ─────────────
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()));

drop policy if exists consents_read on public.consents;
create policy consents_read on public.consents for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'admin' and (select app.require_aal2()))
  );

drop policy if exists data_requests_read on public.data_requests;
create policy data_requests_read on public.data_requests for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select app.user_role()) is not null)
    or ((select app.user_role()) = 'admin' and (select app.require_aal2()))
  );

-- ───────────── 2. profiles_read & profiles_update_self: chặn tài khoản bị khóa (is_active = false) ─────────────
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (
    (id = (select auth.uid()) and is_active)
    or (select app.user_role()) = 'admin'
    or ((select app.user_role()) = 'manager' and branch_id = (select app.user_branch()))
  );

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid()) and is_active)
  with check (id = (select auth.uid()) and is_active);

-- ───────────── 3. orders: thu hẹp GRANT INSERT, ràng buộc total_vnd >= 0, trigger ép defaults ─────────────
revoke insert on public.orders from authenticated;
grant insert (client_key, branch_id, table_label) on public.orders to authenticated;

alter table public.orders
  add constraint orders_total_vnd_nonneg check (total_vnd >= 0);

create or replace function app.orders_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.total_vnd := 0;
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;

create trigger orders_before_insert_defaults
  before insert on public.orders
  for each row execute function app.orders_before_insert();

-- ───────────── 4. advance_order: giữ quyền staff thu ngân ('paid'), cập nhật ghi chú chuẩn ─────────────
comment on function public.advance_order(uuid, public.order_status) is
  'Chuyển trạng thái hợp lệ; hủy cần manager+; paid sẽ bị ràng buộc bởi bảng payments ở P3.';

-- ───────────── 5. consents: thu hẹp GRANT INSERT (version, purpose) + trigger ép thời gian server ─────────────
revoke insert on public.consents from authenticated;
grant insert (version, purpose) on public.consents to authenticated;

create or replace function app.consents_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.accepted_at := now();
  new.created_at := now();
  return new;
end $$;

create trigger consents_before_insert_defaults
  before insert on public.consents
  for each row execute function app.consents_before_insert();

-- ───────────── 6. data_requests: chặn resolution_note khi insert, thu hẹp GRANT UPDATE & handled_by = auth.uid() ─────────────
drop policy if exists data_requests_insert_self on public.data_requests;
create policy data_requests_insert_self on public.data_requests for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select app.user_role()) is not null
    and status = 'pending'
    and resolution_note is null
    and handled_by is null
    and handled_at is null
  );

revoke update on public.data_requests from authenticated;
grant update (status, resolution_note, handled_by, handled_at, updated_at)
  on public.data_requests to authenticated;

drop policy if exists data_requests_admin_update on public.data_requests;
create policy data_requests_admin_update on public.data_requests for update to authenticated
  using ((select app.user_role()) = 'admin' and (select app.require_aal2()))
  with check (
    (select app.user_role()) = 'admin'
    and (select app.require_aal2())
    and handled_by = (select auth.uid())
  );

-- ───────────── 7. Revoke EXECUTE các hàm RLS nền khỏi public & anon, giữ cho authenticated ─────────────
revoke all on function app.user_role(), app.user_branch(), app.is_manager_up() from public, anon;
grant execute on function app.user_role(), app.user_branch(), app.is_manager_up() to authenticated;

-- ───────────── 8. Trigger BEFORE UPDATE cập nhật updated_at cho legal_params & data_requests ─────────────
create or replace function app.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger legal_params_set_updated_at
  before update on public.legal_params
  for each row execute function app.set_updated_at();

create trigger data_requests_set_updated_at
  before update on public.data_requests
  for each row execute function app.set_updated_at();

-- ───────────── 9. app.audit(): ẩn PII (phone, full_name) trên profiles & ghi nguồn source ─────────────
alter table public.audit_log
  add column source text not null default 'user'
  check (source in ('user', 'service', 'system'));

create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_actor uuid;
  v_actor_role public.app_role;
  v_source text;
begin
  v_old := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;

  if tg_table_name = 'profiles' then
    if v_old is not null then
      v_old := v_old || jsonb_build_object('phone', '[redacted]', 'full_name', '[redacted]');
    end if;
    if v_new is not null then
      v_new := v_new || jsonb_build_object('phone', '[redacted]', 'full_name', '[redacted]');
    end if;
  end if;

  v_actor := (select auth.uid());
  v_actor_role := (select app.user_role());

  if coalesce(current_setting('role', true), '') = 'service_role'
     or coalesce((select auth.jwt()->>'role'), '') = 'service_role' then
    v_source := 'service';
  elsif v_actor is not null then
    v_source := 'user';
  else
    v_source := 'system';
  end if;

  insert into public.audit_log(actor, actor_role, source, action, entity, entity_id, old_data, new_data)
  values (
    v_actor,
    v_actor_role,
    v_source,
    tg_op,
    tg_table_name,
    coalesce(v_new->>'id', v_old->>'id'),
    v_old,
    v_new
  );
  return coalesce(new, old);
end $$;

-- ───────────── 10. RPC thu hồi toàn bộ phiên của user (chỉ service_role gọi khi khóa tài khoản) ─────────────
create or replace function public.admin_revoke_user_sessions(p_user_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if to_regclass('auth.refresh_tokens') is not null then
    execute 'delete from auth.refresh_tokens where user_id = $1::text' using p_user_id;
  end if;
  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = $1' using p_user_id;
  end if;
end $$;

revoke all on function public.admin_revoke_user_sessions(uuid) from public, anon, authenticated;

-- Đảm bảo service_role (khi chạy trên Postgres test hoặc self-host) có quyền ghi bảng public và gọi RPC admin
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema app to service_role;
    grant all on all tables in schema public to service_role;
    grant all on all sequences in schema public to service_role;
    grant execute on function public.admin_revoke_user_sessions(uuid) to service_role;
  end if;
end $$;
