-- Intent idempotency using existing private/RLS idempotency_keys. No mutation arithmetic changed.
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
    'review_leave_request','request_shift_swap','cancel_shift_swap','review_shift_swap'
  ])) or jsonb_typeof(p_args) is distinct from 'object' then raise exception 'invalid action' using errcode='22023'; end if;
  select p.oid,p.proargnames,p.proargtypes,p.pronargs into strict v_proc from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=p_action;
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
  -- Distinct clients advancing the same row to the same already-reached state get current data.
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
-- Rollback: stop clients calling this additive wrapper; revoke execute from authenticated.
-- Do not DROP or alter existing RPCs, payment/FEFO/BQGQ calculations, policies, or audit retention.
