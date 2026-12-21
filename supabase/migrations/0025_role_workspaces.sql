alter table public.branches add column if not exists manager_discount_limit_vnd int not null default 0 check(manager_discount_limit_vnd>=0);
alter table public.orders add column priority int not null default 0 check(priority between 0 and 10);
-- Role workspaces, private Realtime topics, registered sessions and scoped audit.
-- Session identifiers come from the signed JWT; device_id is a label, never authority.
create table public.login_sessions (
 id uuid primary key,
 user_id uuid not null references public.profiles(id),
 device_id text not null check(length(device_id) between 4 and 128),
 device_name text not null check(length(device_name) between 1 and 120),
 last_seen_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 revoked_at timestamptz,
 device_kind text not null default 'personal' check(device_kind in ('personal','cashier','kds','service')),
 kiosk_path text check(kiosk_path is null or kiosk_path in ('/staff/cashier','/staff/kds','/staff/order'))
);
create index login_sessions_user_active on public.login_sessions(user_id,last_seen_at) where revoked_at is null;
alter table public.login_sessions enable row level security;
revoke all on public.login_sessions from public, anon, authenticated;
grant select on public.login_sessions to authenticated;
grant all on public.login_sessions to service_role;

create function app.session_allowed() returns boolean
language sql stable security definer set search_path='' as $$
 select (auth.jwt()->>'session_id' is null or exists(select 1 from public.login_sessions s where s.id::text=auth.jwt()->>'session_id' and s.user_id=auth.uid() and s.revoked_at is null))
 and (auth.jwt()->>'exp' is null or (auth.jwt()->>'exp')::numeric > extract(epoch from now()))
$$;
revoke all on function app.session_allowed() from public,anon;
grant execute on function app.session_allowed() to authenticated;
create or replace function app.user_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role
    from public.profiles p
   where p.id = (select auth.uid())
     and p.is_active = true
     and p.deleted_at is null
     and (select app.session_allowed())
     and p.approval_status = 'approved'
     and not (
       p.must_change_password = true
       and p.initial_password_expires_at is not null
       and p.initial_password_expires_at <= now()
     )
$$;

create or replace function app.user_branch() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.branch_id
    from public.profiles p
   where p.id = (select auth.uid())
     and p.is_active = true
     and p.deleted_at is null
     and (select app.session_allowed())
     and p.approval_status = 'approved'
     and not (
       p.must_change_password = true
       and p.initial_password_expires_at is not null
       and p.initial_password_expires_at <= now()
     )
$$;

create or replace function app.has_permission(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and p.is_active = true
       and (select app.user_role()) is not null
       and p.deleted_at is null
       and p.approval_status = 'approved'
       and (
         p.role in ('admin', 'manager')
         or (
           p.permission_template = 'custom'
           and coalesce((p.custom_permissions ->> p_perm)::boolean, false)
         )
         or (
           p.permission_template = 'standard'
           and p_perm in ('pos.order', 'attendance.self', 'shifts.self')
         )
         or (
           p.permission_template = 'cashier'
           and p_perm in ('pos.order', 'pos.cashier', 'attendance.self', 'shifts.self')
         )
         or (
           p.permission_template = 'barista'
           and p_perm in ('pos.order', 'pos.kds', 'attendance.self', 'shifts.self')
         )
         or (
           p.permission_template = 'shift_lead'
           and p_perm in ('pos.order', 'inventory.read', 'attendance.self', 'shifts.self')
         )
       )
  )
$$;

create policy login_sessions_read on public.login_sessions for select to authenticated using (
 (select app.user_role()) is not null and (user_id=auth.uid() or ((select app.user_role())='admin' and (select app.require_aal2())))
);
insert into public.app_settings(key,value) values ('max_login_devices','10'::jsonb) on conflict do nothing;

create function public.touch_login_session(p_device_id text,p_device_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_sid uuid := nullif(auth.jwt()->>'session_id','')::uuid; v_uid uuid:=auth.uid(); v_limit int; v_row public.login_sessions;
begin
 if v_uid is null or v_sid is null or not exists(select 1 from public.profiles p where p.id=v_uid and p.is_active and p.deleted_at is null and p.approval_status='approved' and not(p.must_change_password and p.initial_password_expires_at is not null and p.initial_password_expires_at<=now())) then raise exception 'session invalid' using errcode='42501'; end if;
 if p_device_id is null or length(p_device_id) not between 4 and 128 or p_device_name is null or length(btrim(p_device_name)) not between 1 and 120 then raise exception 'invalid device' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('login-session:'||v_uid::text,0));
 select * into v_row from public.login_sessions where id=v_sid for update;
 if found then
   if v_row.user_id<>v_uid or v_row.revoked_at is not null then raise exception 'session revoked' using errcode='42501'; end if;
   update public.login_sessions set last_seen_at=now() where id=v_sid returning * into v_row;
 else
   select least(100,greatest(1,(value #>> '{}')::int)) into v_limit from public.app_settings where key='max_login_devices';
   if (select count(*) from public.login_sessions where user_id=v_uid and revoked_at is null and last_seen_at>now()-interval '30 days')>=coalesce(v_limit,10) then
     raise exception 'device limit reached' using errcode='42501';
   end if;
   insert into public.login_sessions(id,user_id,device_id,device_name) values(v_sid,v_uid,p_device_id,btrim(p_device_name)) returning * into v_row;
 end if;
 return jsonb_build_object('session_id',v_row.id,'kiosk_path',v_row.kiosk_path);
end $$;

create function public.revoke_login_session(p_session_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_role public.app_role:=app.user_role(); v_row public.login_sessions;
begin
 if v_role is null then raise exception 'not allowed' using errcode='42501'; end if;
 select * into v_row from public.login_sessions where id=p_session_id for update;
 if not found or (v_row.user_id<>auth.uid() and not(v_role='admin' and app.require_aal2())) then raise exception 'not allowed' using errcode='42501'; end if;
 update public.login_sessions set revoked_at=coalesce(revoked_at,now()) where id=p_session_id;
 insert into public.audit_log(actor,actor_role,action,entity,entity_id) values(auth.uid(),v_role,'REVOKE_SESSION','login_sessions',p_session_id::text);
end $$;

create function public.configure_login_device(p_session_id uuid,p_kind text,p_kiosk text default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 if app.user_role() is distinct from 'admin' or not app.require_aal2() then raise exception 'not allowed' using errcode='42501'; end if;
 if p_kiosk is not null and not exists(select 1 from public.login_sessions s join public.profiles p on p.id=s.user_id where s.id=p_session_id and p.role='staff' and ((p_kiosk='/staff/kds' and p.permission_template='barista') or (p_kiosk='/staff/cashier' and p.permission_template='cashier') or p_kiosk='/staff/order')) then raise exception 'invalid kiosk position' using errcode='22023'; end if;
 update public.login_sessions set device_kind=p_kind,kiosk_path=p_kiosk where id=p_session_id;
 if not found then raise exception 'device not found'; end if;
 insert into public.audit_log(actor,actor_role,action,entity,entity_id,new_data) values(auth.uid(),'admin','CONFIGURE_DEVICE','login_sessions',p_session_id::text,jsonb_build_object('kind',p_kind,'kiosk',p_kiosk));
end $$;

create function public.set_login_device_limit(p_limit int) returns void
language plpgsql security definer set search_path='' as $$
begin
 if app.user_role() is distinct from 'admin' or not app.require_aal2() then raise exception 'not allowed' using errcode='42501'; end if;
 if p_limit is null or p_limit not between 1 and 100 then raise exception 'invalid limit' using errcode='22023'; end if;
 insert into public.app_settings(key,value,updated_by) values('max_login_devices',to_jsonb(p_limit),auth.uid()) on conflict(key) do update set value=excluded.value,updated_by=excluded.updated_by,updated_at=now();
end $$;

create function public.record_role_denial(p_path text) returns void
language plpgsql security definer set search_path='' as $$
declare v_role public.app_role:=app.user_role();
begin
 if v_role is null then raise exception 'not allowed' using errcode='42501'; end if;
 if p_path is null or p_path !~ '^/(staff|manager|admin)/[a-z-]{1,40}$' then return;
 end if;
 if split_part(p_path,'/',2)=v_role::text and not(v_role='staff' and ((p_path='/staff/kds' and not app.has_permission('pos.kds')) or (p_path='/staff/cashier' and not app.has_permission('pos.cashier')))) then return; end if;
 if exists(select 1 from public.audit_log where actor=auth.uid() and action='ROLE_ACCESS_DENIED' and entity_id=p_path and at>now()-interval '1 minute') then return; end if;
 insert into public.audit_log(actor,actor_role,action,entity,entity_id) values(auth.uid(),v_role,'ROLE_ACCESS_DENIED','route',p_path);
end $$;

create function public.get_my_role_context() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('role',p.role,'branch_id',p.branch_id,'permission_template',p.permission_template,'custom_permissions',p.custom_permissions,'kiosk_path',s.kiosk_path)
 from public.profiles p left join public.login_sessions s on s.id::text=auth.jwt()->>'session_id'
 where p.id=auth.uid() and app.user_role() is not null
$$;

-- Minimized branch audit; never expose old_data/new_data or salary/PII to managers.
create function public.get_branch_audit(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if app.user_role() is distinct from 'manager' or not app.require_aal2() then raise exception 'not allowed' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(t) from (select a.id,a.at,a.action,a.entity from public.audit_log a
   where coalesce(a.new_data->>'branch_id',a.old_data->>'branch_id')=app.user_branch()::text
   and a.entity in ('orders','cash_shifts','menu_items','floor_zones','cafe_tables','shifts','stocktakes')
   order by a.id desc limit least(200,greatest(1,p_limit))) t),'[]'::jsonb);
end $$;

-- Invoker workspace reads retain all underlying RLS. Sensitive fields are explicitly projected.
create function public.get_role_workspace(p_module text,p_branch_id uuid default null,p_offset int default 0) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare v_role public.app_role:=app.user_role(); v_branch uuid:=coalesce(p_branch_id,app.user_branch()); v_rows jsonb;
begin
 if v_role is null or (v_role<>'staff' and not app.require_aal2()) then raise exception 'not allowed' using errcode='42501'; end if;
 if v_role<>'admin' and (v_branch is null or v_branch is distinct from app.user_branch()) then raise exception 'cross branch denied' using errcode='42501'; end if;
 if p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'invalid offset' using errcode='22023'; end if;
 if v_role='staff' and ((p_module='kds' and not app.has_permission('pos.kds')) or (p_module='cashier' and not app.has_permission('pos.cashier'))) then raise exception 'position denied' using errcode='42501'; end if;
 if v_role='staff' and p_module=any(array['reports','branches','audit']) then raise exception 'module denied' using errcode='42501'; end if;
 case p_module
 when 'overview' then
  return jsonb_build_object('orders',(select count(*) from public.orders where (v_role='admin' or branch_id=v_branch) and (v_role<>'staff' or created_by=auth.uid()) and created_at>=(now() at time zone 'Asia/Ho_Chi_Minh')::date::timestamp at time zone 'Asia/Ho_Chi_Minh'),
   'pending_orders',(select count(*) from public.orders where (v_role='admin' or branch_id=v_branch) and (v_role<>'staff' or created_by=auth.uid()) and status not in ('paid','void')),
   'rows',coalesce((select jsonb_agg(t) from (select id,branch_id,start_at,end_at,status from public.shifts where (v_role='admin' or branch_id=v_branch) and (v_role<>'staff' or user_id=auth.uid()) and end_at>now() order by start_at limit 10)t),'[]'::jsonb));
 when 'users' then select jsonb_agg(t) into v_rows from (select id,full_name,role,branch_id,job_title,permission_template,is_active from public.profiles where (v_role='admin' or branch_id=v_branch) and (v_role<>'staff' or id=auth.uid()) order by id limit 50 offset p_offset)t;
 when 'branches' then select jsonb_agg(t) into v_rows from (select id,name,address,geofence_m,kds_enabled,manager_discount_limit_vnd from public.branches where v_role='admin' or id=v_branch order by id limit 50 offset p_offset)t;
 when 'notifications' then select jsonb_agg(t) into v_rows from (select id,kind,severity,message,status,created_at from public.alerts where (v_role='admin' or branch_id=v_branch) and (v_role<>'staff' or user_id=auth.uid()) order by created_at desc,id limit 50 offset p_offset)t;
 when 'payroll' then
  if v_role<>'manager' then raise exception 'use payslip endpoint' using errcode='42501'; end if;
  select jsonb_agg(t) into v_rows from (select user_id,work_date,worked_minutes,ot_minutes,status from public.attendance_days where branch_id=v_branch order by work_date desc,id limit 50 offset p_offset)t;
 when 'attendance' then select jsonb_agg(t) into v_rows from (select id,user_id,branch_id,work_date,worked_minutes,ot_minutes,status from public.attendance_days where (v_role='admin' or branch_id=v_branch) and (v_role<>'staff' or user_id=auth.uid()) order by work_date desc,id limit 50 offset p_offset)t;
 when 'schedule' then select jsonb_agg(t) into v_rows from (select id,user_id,branch_id,start_at,end_at,status from public.shifts where (v_role='admin' or branch_id=v_branch) and (v_role<>'staff' or user_id=auth.uid()) order by start_at desc,id limit 50 offset p_offset)t;
 when 'order','kds' then select jsonb_agg(t) into v_rows from (select id,branch_id,table_label,status,total_vnd,version,priority,created_at from public.orders where (v_role='admin' or branch_id=v_branch) and (p_module<>'kds' or status in ('sent','preparing','ready')) order by created_at desc,id limit 50 offset p_offset)t;
 when 'privacy' then return public.get_branch_privacy(p_offset);
 when 'cashier' then select jsonb_agg(t) into v_rows from (select id,branch_id,opened_by,opened_at,status,expected_cash_vnd,counted_cash_vnd,variance_vnd from public.cash_shifts where (v_role='admin' or branch_id=v_branch) and (v_role<>'staff' or opened_by=auth.uid()) order by opened_at desc,id limit 50 offset p_offset)t;
 when 'suppliers' then if v_role<>'admin' then raise exception 'admin required' using errcode='42501'; end if;select jsonb_agg(t) into v_rows from (select id,branch_id,name,contact_name,phone from public.suppliers order by name,id limit 50 offset p_offset)t;
 when 'inventory' then select jsonb_agg(t) into v_rows from (select id,name,base_unit from public.inventory_items where branch_id=v_branch and is_active order by name,id limit 50 offset p_offset)t;
 when 'menu' then select jsonb_agg(t) into v_rows from (select id,branch_id,name,category,price_vnd,is_active,image_url from public.menu_items where v_role='admin' or branch_id=v_branch order by name,id limit 50 offset p_offset)t;
 when 'floorplan' then select jsonb_agg(t) into v_rows from (select id,branch_id,name,seats,is_locked from public.cafe_tables where (v_role='admin' or branch_id=v_branch) and archived_at is null order by name,id limit 50 offset p_offset)t;
 else raise exception 'unknown workspace module' using errcode='22023';
 end case;
 return jsonb_build_object('rows',coalesce(v_rows,'[]'::jsonb),'offset',p_offset,'page_size',50);
end $$;

-- No public broadcast: Supabase evaluates RLS before joining each private topic.
-- Production owns realtime.messages; vanilla SQL tests create a minimal stub.
do $$ begin
 if to_regclass('realtime.messages') is not null then
  execute 'create policy cafe_private_branch_read on realtime.messages for select to authenticated using (app.user_role() is not null and (app.user_role()= ''admin'' or realtime.topic() = ''pos-broadcast:'' || app.user_branch()::text) and realtime.topic() like ''pos-broadcast:%'')';
  execute 'create policy cafe_private_branch_write on realtime.messages for insert to authenticated with check (app.user_role() is not null and (app.user_role()= ''admin'' or realtime.topic() = ''pos-broadcast:'' || app.user_branch()::text) and realtime.topic() like ''pos-broadcast:%'')';
 end if;
end $$;

-- Additional position checks apply to direct RPC calls and to guarded dispatcher calls.
create function app.enforce_workstation_position() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if current_setting('role',true)='authenticated' and app.user_role()='staff' then
  if tg_table_name in ('payments','cash_shifts') and not app.has_permission('pos.cashier') then raise exception 'cashier position required' using errcode='42501'; end if;
  if tg_table_name='orders' and tg_op='UPDATE' and new.status is distinct from old.status and new.status::text in ('preparing','ready') and not app.has_permission('pos.kds') then raise exception 'barista position required' using errcode='42501'; end if;
 end if;
 return new;
end $$;
create trigger enforce_payment_position before insert or update on public.payments for each row execute function app.enforce_workstation_position();
create trigger enforce_cash_position before insert or update on public.cash_shifts for each row execute function app.enforce_workstation_position();
create trigger enforce_kds_position before update on public.orders for each row execute function app.enforce_workstation_position();

-- Every new RPC explicitly revokes the PostgreSQL default PUBLIC execution grant.
do $$ declare r record; begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['touch_login_session','revoke_login_session','configure_login_device','set_login_device_limit','record_role_denial','get_my_role_context','get_branch_audit','get_role_workspace']) loop
 execute format('revoke all on function %s from public,anon',r.signature);
 execute format('grant execute on function %s to authenticated',r.signature);
 end loop;
end $$;
select pg_notify('pgrst','reload schema');

create function public.prioritize_order(p_order uuid,p_version int) returns void
language plpgsql security definer set search_path='' as $$
declare v public.orders;
begin
 if app.user_role() not in ('manager','admin') or app.user_role() is null or not app.require_aal2() then raise exception 'not allowed' using errcode='42501'; end if;
 select * into v from public.orders where id=p_order for update;
 if not found or (app.user_role()<>'admin' and v.branch_id is distinct from app.user_branch()) then raise exception 'not allowed' using errcode='42501'; end if;
 if v.version is distinct from p_version then raise exception 'version conflict' using errcode='40001'; end if;
 if v.status not in ('sent','preparing') then raise exception 'invalid state'; end if;
 update public.orders set priority=least(10,priority+1),version=version+1,updated_at=now() where id=p_order;
 insert into public.audit_log(actor,actor_role,action,entity,entity_id) values(auth.uid(),app.user_role(),'PRIORITIZE','orders',p_order::text);
end $$;
revoke all on function public.prioritize_order(uuid,int) from public,anon;
grant execute on function public.prioritize_order(uuid,int) to authenticated;

create function public.get_branch_privacy(p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if app.user_role() is distinct from 'manager' or not app.require_aal2() then raise exception 'not allowed' using errcode='42501'; end if;
 return jsonb_build_object('rows',coalesce((select jsonb_agg(t) from (select d.id,d.kind,d.status,d.created_at from public.data_requests d join public.profiles p on p.id=d.user_id where p.branch_id=app.user_branch() order by d.created_at desc,d.id limit 50 offset greatest(0,p_offset))t),'[]'::jsonb));
end $$;
create function public.resolve_branch_privacy(p_id uuid,p_status text,p_note text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if app.user_role() is distinct from 'manager' or not app.require_aal2() then raise exception 'not allowed' using errcode='42501'; end if;
 if p_status not in ('in_review','completed','rejected') or p_status is null or p_note is null or length(btrim(p_note)) not between 3 and 1000 then raise exception 'invalid request'; end if;
 update public.data_requests d set status=p_status::public.data_request_status,resolution_note=btrim(p_note),handled_by=auth.uid(),handled_at=now(),updated_at=now()
 from public.profiles p where d.id=p_id and p.id=d.user_id and p.branch_id=app.user_branch() and d.status in ('pending','in_review');
 if not found then raise exception 'not allowed' using errcode='42501'; end if;
end $$;
revoke all on function public.get_branch_privacy(int),public.resolve_branch_privacy(uuid,text,text) from public,anon;
grant execute on function public.get_branch_privacy(int),public.resolve_branch_privacy(uuid,text,text) to authenticated;

create policy cash_shift_position_restriction on public.cash_shifts as restrictive for select to authenticated
 using (app.user_role() in ('manager','admin') or (app.has_permission('pos.cashier') and opened_by=auth.uid()));
create policy payment_position_restriction on public.payments as restrictive for select to authenticated
 using (app.user_role() in ('manager','admin') or (app.has_permission('pos.cashier') and paid_by=auth.uid()));
create policy invoice_position_restriction on public.invoices as restrictive for select to authenticated
 using (app.user_role() in ('manager','admin') or app.has_permission('pos.cashier'));

-- Restore the shortage summary used by the cashier after 0023 renamed the return lookup accidentally.
create or replace function public.pay_and_complete_order(
  p_order_id uuid,
  p_method public.payment_method,
  p_cash_tendered_vnd int default null,
  p_transfer_ref text default null,
  p_cash_shift_id uuid default null,
  p_idempotency_key uuid default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_shift public.cash_shifts;
  v_change int := 0;
  v_paid_existing bigint;
  v_payment public.payments;
  v_actor uuid := (select auth.uid());
  v_ing record;
  v_consume jsonb;
  v_shortages jsonb := '[]'::jsonb;
begin
  if (select app.user_role()) is null then
    raise exception 'not allowed';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.branch_id is distinct from (select app.user_branch()) then
    raise exception 'not allowed';
  end if;

  if p_idempotency_key is not null then
    select * into v_payment
      from public.payments p
     where p.branch_id = v_order.branch_id
       and p.idempotency_key = p_idempotency_key
     limit 1;

    if found then
      if v_payment.order_id <> v_order.id then
        raise exception 'idempotency key already used for another order';
      end if;
      if v_order.status = 'paid' then
        select coalesce(
          jsonb_agg(jsonb_build_object(
            'shortage_id', ss.id,
            'item_id', ss.item_id,
            'qty_shortage', ss.qty_shortage
          ) order by ss.item_id asc),
          '[]'::jsonb
        )
          into v_shortages
          from public.stock_shortages ss
         where ss.ref_type = 'order' and ss.ref_id = v_order.id;

        return jsonb_build_object(
          'order', to_jsonb(v_order),
          'payment', to_jsonb(v_payment),
          'shortages', v_shortages
        );
      end if;
    end if;
  end if;

  if v_order.status <> 'served' then
    raise exception 'order must be served before payment';
  end if;
  if v_order.total_vnd <= 0 then
    raise exception 'order has no payable total';
  end if;

  select coalesce(sum(p.amount_vnd), 0) into v_paid_existing
    from public.payments p
   where p.order_id = v_order.id and p.status = 'completed';

  if v_paid_existing >= v_order.total_vnd then
    raise exception 'order already paid';
  end if;

  if p_method = 'cash' then
    if p_cash_tendered_vnd is null or p_cash_tendered_vnd < v_order.total_vnd then
      raise exception 'insufficient cash tendered';
    end if;
    v_change := p_cash_tendered_vnd - v_order.total_vnd;

    if p_cash_shift_id is null then
      raise exception 'cash shift required for cash payment';
    end if;

    select * into v_shift
      from public.cash_shifts s
     where s.id = p_cash_shift_id
       and s.branch_id = v_order.branch_id
       for share;

    if not found or v_shift.status <> 'open' then
      raise exception 'cash shift required for cash payment';
    end if;

    insert into public.payments (
      order_id, branch_id, cash_shift_id, method, amount_vnd,
      cash_tendered_vnd, change_vnd, paid_by, paid_at, idempotency_key
    )
    values (
      v_order.id, v_order.branch_id, v_shift.id, 'cash', v_order.total_vnd,
      p_cash_tendered_vnd, v_change, v_actor, now(), p_idempotency_key
    )
    returning * into v_payment;
  else
    insert into public.payments (
      order_id, branch_id, method, amount_vnd,
      cash_tendered_vnd, change_vnd, transfer_ref, paid_by, paid_at, idempotency_key
    )
    values (
      v_order.id, v_order.branch_id, 'vietqr', v_order.total_vnd,
      null, 0, nullif(btrim(coalesce(p_transfer_ref, '')), ''), v_actor, now(), p_idempotency_key
    )
    returning * into v_payment;
  end if;

  for v_ing in
    select rl.item_id, round(sum(oi.qty * rl.qty_base), 3) as req_qty
      from public.order_items oi
      join public.recipes r
        on r.menu_item_id = oi.menu_item_id
       and r.branch_id = v_order.branch_id
       and r.is_active
      join public.recipe_lines rl on rl.recipe_id = r.id
     where oi.order_id = v_order.id
       and oi.status <> 'cancelled'
     group by rl.item_id
     order by rl.item_id asc
  loop
    v_consume := app.consume_stock_fefo(
      v_order.branch_id,
      v_ing.item_id,
      v_ing.req_qty,
      'out_sale',
      'order',
      v_order.id,
      'Xuất bán tự động theo đơn',
      v_actor,
      true
    );

    if coalesce((v_consume->>'shortage_qty')::numeric, 0) > 0 then
      v_shortages := v_shortages || jsonb_build_object(
        'shortage_id', v_consume->>'shortage_id',
        'item_id', v_ing.item_id,
        'qty_shortage', (v_consume->>'shortage_qty')::numeric
      );
    end if;
  end loop;

  update public.orders
     set status = 'paid',
         version = version + 1,
         updated_at = now()
   where id = v_order.id
   returning * into v_order;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'payment', to_jsonb(v_payment),
    'shortages', v_shortages
  );
end $$;

revoke all on function public.pay_and_complete_order(uuid, public.payment_method, int, text, uuid, uuid) from public, anon;
grant execute on function public.pay_and_complete_order(uuid, public.payment_method, int, text, uuid, uuid) to authenticated;


-- Staff may report waste without downloading supplier details, prices or stock ledgers.
do $$ declare t text; begin
 foreach t in array array['suppliers','recipes','recipe_lines','purchase_orders','po_lines','batches','stock_levels','stock_movements','stocktakes','stocktake_lines'] loop
 execute format('create policy workspace_inventory_read on public.%I as restrictive for select to authenticated using (app.is_manager_up() or app.has_permission(''inventory.read''))',t);
 end loop;
end $$;
