-- Additional management operations. Existing money/stock ledgers remain authoritative.
alter table public.branches add column if not exists manager_discount_limit_vnd int not null default 0 check(manager_discount_limit_vnd>=0);
alter table public.orders add column discount_vnd int not null default 0 check(discount_vnd>=0);
alter table public.cash_shifts add column reopened_from_id uuid references public.cash_shifts(id);
create unique index cash_shift_one_reopening on public.cash_shifts(reopened_from_id) where reopened_from_id is not null;

create function public.clone_branch_menu(p_source uuid,p_target uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.menu_categories; v_cat uuid; v_items int:=0;
begin
 if app.user_role() is distinct from 'admin' or not app.require_aal2() then raise exception 'admin required' using errcode='42501'; end if;
 if p_source is null or p_target is null or p_source=p_target or not exists(select 1 from public.branches where id=p_target) then raise exception 'invalid branches' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('clone-menu:'||p_target::text,0));
 for c in select * from public.menu_categories where branch_id=p_source loop
  if not exists(select 1 from public.menu_categories where branch_id=p_target and lower(name)=lower(c.name)) then
   insert into public.menu_categories(branch_id,name,sort_order,is_active) values(p_target,c.name,c.sort_order,c.is_active);
  end if;
 end loop;
 insert into public.menu_items(branch_id,category_id,category,name,price_vnd,image_url,is_active)
 select p_target,(select t.id from public.menu_categories t join public.menu_categories src on src.id=m.category_id where t.branch_id=p_target and lower(t.name)=lower(src.name) limit 1),m.category,m.name,m.price_vnd,m.image_url,m.is_active
 from public.menu_items m where m.branch_id=p_source and not exists(select 1 from public.menu_items t where t.branch_id=p_target and lower(t.name)=lower(m.name));
 get diagnostics v_items=row_count;
 insert into public.audit_log(actor,actor_role,action,entity,entity_id,new_data) values(auth.uid(),'admin','CLONE_MENU','branches',p_target::text,jsonb_build_object('branch_id',p_target,'source',p_source,'items',v_items));
 return jsonb_build_object('created',v_items);
end $$;

create function public.reopen_cash_shift(p_shift uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.cash_shifts; n public.cash_shifts;
begin
 if app.user_role() is distinct from 'admin' or not app.require_aal2() then raise exception 'admin required' using errcode='42501'; end if;
 if p_reason is null or length(btrim(p_reason)) not between 3 and 300 then raise exception 'reason required' using errcode='22023'; end if;
 select * into v from public.cash_shifts where id=p_shift for update;
 if not found or v.status='open' then raise exception 'closed shift required'; end if;
 perform pg_advisory_xact_lock(hashtextextended('reopen-shift:'||v.branch_id::text,0));
 select * into n from public.cash_shifts where reopened_from_id=v.id;
 if found then return to_jsonb(n); end if;
 if exists(select 1 from public.cash_shifts where branch_id=v.branch_id and status='open') then raise exception 'branch already has open shift'; end if;
 insert into public.cash_shifts(branch_id,opened_by,opening_float_vnd,reopened_from_id) values(v.branch_id,v.opened_by,coalesce(v.counted_cash_vnd,0),v.id) returning * into n;
 insert into public.audit_log(actor,actor_role,action,entity,entity_id,new_data) values(auth.uid(),'admin','REOPEN_CASH_SHIFT','cash_shifts',n.id::text,jsonb_build_object('branch_id',n.branch_id,'original_shift',v.id,'reason',btrim(p_reason)));
 return to_jsonb(n);
end $$;

create function public.set_branch_discount_limit(p_branch uuid,p_limit int) returns void
language plpgsql security definer set search_path='' as $$
begin
 if app.user_role() is distinct from 'admin' or not app.require_aal2() then raise exception 'admin required' using errcode='42501'; end if;
 if p_limit is null or p_limit<0 then raise exception 'invalid limit' using errcode='22023'; end if;
 update public.branches set manager_discount_limit_vnd=p_limit where id=p_branch;
 if not found then raise exception 'branch missing'; end if;
end $$;

create function public.apply_order_discount(p_order uuid,p_version int,p_discount int,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare v public.orders; subtotal bigint; lim int;
begin
 if not app.is_manager_up() or not app.require_aal2() then raise exception 'manager required' using errcode='42501'; end if;
 if p_reason is null or length(btrim(p_reason)) not between 3 and 300 or p_discount is null or p_discount<0 then raise exception 'invalid discount' using errcode='22023'; end if;
 select * into v from public.orders where id=p_order for update;
 if not found or (app.user_role()<>'admin' and v.branch_id is distinct from app.user_branch()) then raise exception 'scope denied' using errcode='42501'; end if;
 if v.version is distinct from p_version then raise exception 'VERSION_CONFLICT' using errcode='40001'; end if;
 if v.status in ('paid','void') then raise exception 'unpaid order required'; end if;
 select coalesce(sum(qty*unit_price_vnd),0) into subtotal from public.order_items where order_id=v.id and status<>'cancelled';
 select manager_discount_limit_vnd into lim from public.branches where id=v.branch_id;
 if p_discount>=subtotal or (app.user_role()='manager' and p_discount>lim) then raise exception 'discount exceeds authorized limit' using errcode='42501'; end if;
 update public.orders set discount_vnd=p_discount,total_vnd=subtotal-p_discount,version=version+1,updated_at=now() where id=v.id;
 insert into public.audit_log(actor,actor_role,action,entity,entity_id,new_data) values(auth.uid(),app.user_role(),'ORDER_DISCOUNT','orders',v.id::text,jsonb_build_object('branch_id',v.branch_id,'discount_vnd',p_discount,'reason',btrim(p_reason)));
end $$;

create or replace function app.order_total() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_order uuid:=coalesce(new.order_id,old.order_id);
begin
 update public.orders o set total_vnd=greatest(0,coalesce((select sum(qty*unit_price_vnd) from public.order_items where order_id=v_order and status<>'cancelled'),0)-o.discount_vnd),updated_at=now() where o.id=v_order;
 return null;
end $$;

create function public.record_workspace_export(p_module text,p_count int) returns void
language plpgsql security definer set search_path='' as $$
begin
 if app.user_role() is distinct from 'admin' or not app.require_aal2() then raise exception 'admin required' using errcode='42501'; end if;
 if p_module<>'order' or p_count not between 0 and 10000 then raise exception 'invalid export'; end if;
 insert into public.audit_log(actor,actor_role,action,entity,new_data) values(auth.uid(),'admin','EXPORT_ORDERS','orders',jsonb_build_object('row_count',p_count));
end $$;

create function public.save_inventory_supplier(p_id uuid,p_branch uuid,p_name text,p_contact text,p_phone text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if app.user_role() is distinct from 'admin' or not app.require_aal2() then raise exception 'admin required' using errcode='42501'; end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 120 then raise exception 'name required'; end if;
 if p_id is null then insert into public.suppliers(branch_id,name,contact_name,phone) values(p_branch,btrim(p_name),nullif(btrim(p_contact),''),nullif(btrim(p_phone),''));
 else update public.suppliers set name=btrim(p_name),contact_name=nullif(btrim(p_contact),''),phone=nullif(btrim(p_phone),'') where id=p_id and branch_id=p_branch; if not found then raise exception 'supplier missing'; end if; end if;
end $$;

create function public.save_inventory_recipe(p_menu uuid,p_lines jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare b uuid; rid uuid; line jsonb;
begin
 if app.user_role() is distinct from 'admin' or not app.require_aal2() then raise exception 'admin required' using errcode='42501'; end if;
 select branch_id into b from public.menu_items where id=p_menu for update;
 if b is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'invalid recipe'; end if;
 select id into rid from public.recipes where menu_item_id=p_menu and branch_id=b for update;
 if rid is null then insert into public.recipes(branch_id,menu_item_id) values(b,p_menu) returning id into rid; end if;
 delete from public.recipe_lines where recipe_id=rid;
 for line in select value from jsonb_array_elements(p_lines) loop
  if (line->>'qty_base')::numeric<=0 or not exists(select 1 from public.inventory_items where id=(line->>'item_id')::uuid and branch_id=b) then raise exception 'invalid ingredient'; end if;
  insert into public.recipe_lines(recipe_id,item_id,qty_base) values(rid,(line->>'item_id')::uuid,(line->>'qty_base')::numeric);
 end loop;
end $$;

-- All new callable operations explicitly revoke PostgreSQL's PUBLIC default grant.
do $$declare r record;begin
 for r in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['clone_branch_menu','reopen_cash_shift','set_branch_discount_limit','apply_order_discount','record_workspace_export','save_inventory_supplier','save_inventory_recipe']) loop
 execute format('revoke all on function %s from public,anon',r.signature);execute format('grant execute on function %s to authenticated',r.signature);
 end loop;
end$$;
create or replace function public.admin_transition_order(
  p_order uuid,
  p_to public.order_status,
  p_reason text,
  p_expected_version int
)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_reason text;
  v_actor uuid := (select auth.uid());
  v_mv record;
  v_level public.stock_levels;
  v_restore numeric(14,3);
  v_new_qty numeric(14,3);
  v_new_avg int;
begin
  if app.user_role() is distinct from 'admin' or not app.require_aal2() then
    raise exception 'not allowed';
  end if;

  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'not allowed';
  end if;

  if o.version is distinct from p_expected_version then raise exception 'VERSION_CONFLICT' using errcode='40001'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 300 then raise exception 'reason required'; end if;
  insert into public.audit_log(actor,actor_role,action,entity,entity_id,new_data) values(auth.uid(),'admin','ADMIN_ORDER_ACTION','orders',o.id::text,jsonb_build_object('branch_id',o.branch_id,'from',o.status,'to',p_to,'reason',btrim(p_reason)));
  if o.status=p_to then return o; end if;
  if p_to = 'paid' then
    raise exception 'use pay_and_complete_order to mark an order as paid';
  end if;

  if p_to = 'void' then
    if not (select app.is_manager_up()) then
      raise exception 'manager required';
    end if;
    v_reason := btrim(coalesce(p_reason, ''));
    if length(v_reason) < 3 or length(v_reason) > 300 then
      raise exception 'void reason required';
    end if;
  end if;

  if not (
       (o.status = 'open'      and p_to in ('sent','void'))
    or (o.status = 'sent'      and p_to in ('preparing','void'))
    or (o.status = 'preparing' and p_to in ('ready','void'))
    or (o.status = 'ready'     and p_to in ('served','void'))
    or (o.status = 'served'    and p_to = 'void')
    or (o.status = 'paid'      and p_to = 'void')
  ) then
    raise exception 'invalid transition % -> %', o.status, p_to;
  end if;

  if p_to = 'void' then
    if o.status in ('served', 'paid') then
      update public.payments
         set status = 'refunded',
             refunded_by = v_actor,
             refunded_at = now(),
             refund_reason = v_reason
       where order_id = o.id and status = 'completed';

      update public.invoices
         set status = 'cancelled',
             updated_at = now()
       where order_id = o.id and status = 'issued';

      if not exists (
        select 1 from public.stock_movements
         where ref_type = 'order_void' and ref_id = o.id
      ) then
        perform 1
          from public.stock_levels sl
         where sl.branch_id = o.branch_id
           and sl.item_id in (
             select distinct m.item_id
               from public.stock_movements m
              where m.branch_id = o.branch_id
                and m.ref_type = 'order'
                and m.ref_id = o.id
                and m.movement_type = 'out_sale'
           )
         order by sl.item_id asc
         for update;

        for v_mv in
          select *
            from public.stock_movements m
           where m.branch_id = o.branch_id
             and m.ref_type = 'order'
             and m.ref_id = o.id
             and m.movement_type = 'out_sale'
           order by m.item_id asc, m.created_at asc, m.id asc
        loop
          v_restore := -v_mv.qty_delta;
          v_level := app.ensure_and_lock_stock_level(o.branch_id, v_mv.item_id);

          if v_mv.batch_id is not null then
            update public.batches
               set qty_remaining = qty_remaining + v_restore
             where id = v_mv.batch_id;
          end if;

          insert into public.stock_movements (
            branch_id, item_id, batch_id, movement_type, qty_delta,
            unit_cost_vnd, total_cost_vnd, ref_type, ref_id, reason, created_by
          )
          values (
            o.branch_id, v_mv.item_id, v_mv.batch_id, 'in_void', v_restore,
            v_mv.unit_cost_vnd, v_mv.total_cost_vnd, 'order_void', o.id, v_reason, v_actor
          );

          v_new_qty := v_level.qty_base + v_restore;
          v_new_avg := case
            when v_new_qty > 0 then round((v_level.qty_base * v_level.avg_cost_vnd + v_mv.total_cost_vnd) / v_new_qty)::int
            else v_level.avg_cost_vnd
          end;

          update public.stock_levels
             set qty_base = v_new_qty,
                 avg_cost_vnd = v_new_avg,
                 updated_at = now()
           where id = v_level.id;
        end loop;
      end if;
    end if;

    update public.order_items
       set status = 'cancelled',
           cancel_reason = left(v_reason, 200),
           cancelled_by = v_actor,
           cancelled_at = now(),
           updated_at = now()
     where order_id = o.id
       and status <> 'cancelled';

    update public.orders
       set status = 'void',
           void_reason = v_reason,
           voided_by = v_actor,
           voided_at = now(),
           version = version + 1,
           updated_at = now()
     where id = o.id
     returning * into o;
    return o;
  end if;

  if p_to = 'preparing' then
    update public.order_items
       set status = 'preparing', updated_at = now()
     where order_id = o.id and status = 'new';
  elsif p_to = 'ready' then
    update public.order_items
       set status = 'ready', updated_at = now()
     where order_id = o.id and status in ('new', 'preparing');
  elsif p_to = 'served' then
    update public.order_items
       set status = 'served', updated_at = now()
     where order_id = o.id and status in ('new', 'preparing', 'ready');
  end if;

  update public.orders
     set status = p_to,
         version = version + 1,
         updated_at = now()
   where id = o.id
   returning * into o;

  return o;
end $$;


revoke all on function public.admin_transition_order(uuid,public.order_status,text,int) from public,anon;
grant execute on function public.admin_transition_order(uuid,public.order_status,text,int) to authenticated;
select pg_notify('pgrst','reload schema');

create function app.preserve_order_discount() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.discount_vnd>0 then
  new.total_vnd:=greatest(0,coalesce((select sum(qty*unit_price_vnd) from public.order_items where order_id=new.id and status<>'cancelled'),0)-new.discount_vnd);
 end if;
 return new;
end$$;
create trigger preserve_order_discount before update on public.orders for each row execute function app.preserve_order_discount();
revoke all on function app.preserve_order_discount() from public,anon,authenticated;

-- 0024 introduced a 4-argument submit_order alongside the legacy 3-argument RPC.
-- Select only signatures matching provided and required arguments before the guarded call.
create or replace function public.execute_guarded_action(p_action text,p_args jsonb,p_client_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid := auth.uid();
  v_key text;
  v_hash text;
  v_old public.idempotency_keys;
  v_proc record;
  v_call text := '';
  v_arg text;
  v_type text;
  v_n int;
  v_result jsonb;
begin
  if v_actor is null or app.user_role() is null or p_client_key is null then raise exception 'not allowed' using errcode='42501'; end if;
  if p_action is null or not(p_action=any(array[
    'submit_order','advance_order','pay_and_complete_order','open_cash_shift','close_cash_shift','approve_cash_shift','save_invoice_result',
    'create_purchase_order','receive_goods','record_waste','transfer','create_stocktake','approve_stocktake','resolve_stock_shortage',
    'punch','register_device','review_device_change','request_attendance_correction','review_attendance_correction','resolve_alert',
    'save_shift','cancel_shift','delete_draft_shift','publish_week_shifts','copy_previous_week_shifts','request_leave','cancel_leave_request',
    'review_leave_request','request_shift_swap','cancel_shift_swap','review_shift_swap','run_data_retention_job'
  ])) or jsonb_typeof(p_args) is distinct from 'object' then raise exception 'invalid action' using errcode='22023'; end if;
  select p.oid,p.proargnames,p.proargtypes,p.pronargs into v_proc from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=p_action
    and not exists(select 1 from jsonb_object_keys(p_args) k where not(k=any(p.proargnames)))
    and not exists(select 1 from generate_series(1,p.pronargs-p.pronargdefaults) i where not(p_args ? p.proargnames[i]))
    order by p.pronargs desc limit 1;
  if not found then raise exception 'invalid action arguments' using errcode='22023'; end if;
  if not has_function_privilege('authenticated',v_proc.oid,'EXECUTE') then raise exception 'not allowed' using errcode='42501'; end if;
  if exists(select 1 from jsonb_object_keys(p_args) a where not(a=any(v_proc.proargnames))) then raise exception 'unknown argument' using errcode='22023'; end if;
  v_key := v_actor::text||':'||p_action||':'||p_client_key::text;
  v_hash := md5(coalesce(app.user_branch()::text,'')||':'||app.user_role()::text||':'||p_args::text);
  perform pg_advisory_xact_lock(hashtextextended(v_key,0));
  select * into v_old from public.idempotency_keys where key=v_key;
  if found then
    if v_old.request_hash<>v_hash then raise exception 'idempotency key payload mismatch' using errcode='22023'; end if;
    return v_old.response_body;
  end if;
  for v_n in 1..v_proc.pronargs loop
    v_arg := v_proc.proargnames[v_n];
    if p_args ? v_arg then
      v_type := pg_catalog.format_type(v_proc.proargtypes[v_n-1],null);
      v_call := v_call || case when v_call='' then '' else ',' end ||
        format('%I => ($1%s%L)::%s',v_arg,case when v_type in ('json','jsonb') then '->' else '->>' end,v_arg,v_type);
    end if;
  end loop;
  if p_action='advance_order' then
    perform pg_advisory_xact_lock(hashtextextended('guard-order:'||(p_args->>'p_order'),0));
    select to_jsonb(o) into v_result from public.orders o where o.id=(p_args->>'p_order')::uuid and o.branch_id=app.user_branch()
      and o.status::text=p_args->>'p_to';
  end if;
  if v_result is null then execute format('select to_jsonb(public.%I(%s))',p_action,v_call) into v_result using p_args; end if;
  insert into public.idempotency_keys(key,scope,actor_id,request_hash,response_status,response_body)
  values(v_key,'guard:'||p_action,v_actor,v_hash,200,coalesce(v_result,'null'::jsonb))
  on conflict(key) do nothing;
  return v_result;
end $$;
revoke all on function public.execute_guarded_action(text,jsonb,uuid) from public,anon;
grant execute on function public.execute_guarded_action(text,jsonb,uuid) to authenticated;
