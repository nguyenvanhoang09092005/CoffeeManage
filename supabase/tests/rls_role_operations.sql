-- @expect-pass: 18
\set ON_ERROR_STOP on
insert into auth.users(id) values('00000000-0000-0000-0000-0000000026a1'),('00000000-0000-0000-0000-0000000026b1'),('00000000-0000-0000-0000-0000000026c1');
insert into public.branches(id,name) values('11111111-1111-1111-1111-111111112601','Operations A'),('22222222-2222-2222-2222-222222222602','Operations B');
insert into public.profiles(id,branch_id,role,full_name,permission_template) values
('00000000-0000-0000-0000-0000000026a1','11111111-1111-1111-1111-111111112601','admin','Synthetic Admin','standard'),
('00000000-0000-0000-0000-0000000026b1','11111111-1111-1111-1111-111111112601','manager','Synthetic Manager','standard'),
('00000000-0000-0000-0000-0000000026c1','11111111-1111-1111-1111-111111112601','staff','Synthetic Cashier','cashier');
insert into public.menu_items(id,branch_id,name,price_vnd) values('33333333-3333-3333-3333-333333332601','11111111-1111-1111-1111-111111112601','Synthetic Coffee',30000),('33333333-3333-3333-3333-333333332602','22222222-2222-2222-2222-222222222602','Other Branch',25000);
insert into public.inventory_items(id,branch_id,name,base_unit) values('44444444-4444-4444-4444-444444442601','11111111-1111-1111-1111-111111112601','Synthetic Ingredient','g');
insert into public.orders(id,branch_id,created_by,status) values('55555555-5555-5555-5555-555555552601','11111111-1111-1111-1111-111111112601','00000000-0000-0000-0000-0000000026c1','sent'),('55555555-5555-5555-5555-555555552602','22222222-2222-2222-2222-222222222602','00000000-0000-0000-0000-0000000026c1','sent');
insert into public.order_items(order_id,menu_item_id,qty) values('55555555-5555-5555-5555-555555552601','33333333-3333-3333-3333-333333332601',2);
insert into public.cash_shifts(id,branch_id,opened_by,status,closed_by,closed_at,expected_cash_vnd,counted_cash_vnd,variance_vnd) values('66666666-6666-6666-6666-666666662601','11111111-1111-1111-1111-111111112601','00000000-0000-0000-0000-0000000026c1','closed','00000000-0000-0000-0000-0000000026c1',now(),100000,100000,0);
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000026c1';
do $$begin begin perform public.clone_branch_menu('11111111-1111-1111-1111-111111112601','22222222-2222-2222-2222-222222222602');raise exception 'clone role bypass';exception when insufficient_privilege then raise notice 'PASS staff cannot clone menus';end;end$$;
do $$begin begin perform public.apply_order_discount('55555555-5555-5555-5555-555555552601',1,1000,'invalid staff');raise exception 'discount role bypass';exception when insufficient_privilege then raise notice 'PASS staff cannot discount';end;end$$;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000026a1';
set request.jwt.claim.aal='aal1';
do $$begin begin perform public.reopen_cash_shift('66666666-6666-6666-6666-666666662601','Reconcile');raise exception 'MFA bypass';exception when insufficient_privilege then raise notice 'PASS money operation requires MFA';end;end$$;
set request.jwt.claim.aal='aal2';
select case when (public.clone_branch_menu('11111111-1111-1111-1111-111111112601','22222222-2222-2222-2222-222222222602')->>'created')::int=1 then 'PASS clone inserts source-priced items' else 'FAIL clone' end;
select case when (public.clone_branch_menu('11111111-1111-1111-1111-111111112601','22222222-2222-2222-2222-222222222602')->>'created')::int=0 then 'PASS clone replay skips duplicate names' else 'FAIL clone replay' end;
select public.set_branch_discount_limit('11111111-1111-1111-1111-111111112601',5000);
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000026b1';
do $$begin begin perform public.set_branch_discount_limit('11111111-1111-1111-1111-111111112601',999999);raise exception 'manager limit bypass';exception when insufficient_privilege then raise notice 'PASS manager cannot raise own discount limit';end;end$$;
do $$begin begin perform public.apply_order_discount('55555555-5555-5555-5555-555555552601',1,6000,'Over limit');raise exception 'discount limit bypass';exception when insufficient_privilege then raise notice 'PASS manager discount limit enforced';end;end$$;
select public.apply_order_discount('55555555-5555-5555-5555-555555552601',1,5000,'Approved discount');
select case when total_vnd=55000 and discount_vnd=5000 and version=2 then 'PASS discount uses server subtotal and VND integer' else 'FAIL discount total' end from public.orders where id='55555555-5555-5555-5555-555555552601';
do $$begin begin perform public.apply_order_discount('55555555-5555-5555-5555-555555552601',1,1000,'Stale version');raise exception 'version bypass';exception when serialization_failure then raise notice 'PASS stale discount version rejected';end;end$$;
do $$begin begin perform public.apply_order_discount('55555555-5555-5555-5555-555555552602',1,1000,'Foreign branch');raise exception 'branch bypass';exception when insufficient_privilege then raise notice 'PASS manager cannot discount another branch';end;end$$;
set request.jwt.claim.sub='00000000-0000-0000-0000-0000000026a1';
select public.admin_transition_order('55555555-5555-5555-5555-555555552602','preparing','System intervention',1);
select case when status='preparing' then 'PASS admin audited intervention works cross branch' else 'FAIL intervention' end from public.orders where id='55555555-5555-5555-5555-555555552602';
select public.reopen_cash_shift('66666666-6666-6666-6666-666666662601','Reconcile closed till');
select public.reopen_cash_shift('66666666-6666-6666-6666-666666662601','Retry same operation');
select case when count(*)=1 and min(opening_float_vnd)=100000 then 'PASS reopened shift is idempotent with server opening balance' else 'FAIL reopen' end from public.cash_shifts where reopened_from_id='66666666-6666-6666-6666-666666662601';
select case when status='closed' and counted_cash_vnd=100000 then 'PASS original closed shift remains immutable' else 'FAIL original shift changed' end from public.cash_shifts where id='66666666-6666-6666-6666-666666662601';
select public.save_inventory_supplier(null,'11111111-1111-1111-1111-111111112601','Synthetic Supplier','','');
select case when count(*)=1 then 'PASS supplier admin operation' else 'FAIL supplier' end from public.suppliers;
select public.save_inventory_recipe('33333333-3333-3333-3333-333333332601','[{"item_id":"44444444-4444-4444-4444-444444442601","qty_base":20}]');
select case when count(*)=1 and min(qty_base)=20 then 'PASS recipe has validated branch ingredient' else 'FAIL recipe' end from public.recipe_lines;
do $$begin begin perform public.save_inventory_recipe('33333333-3333-3333-3333-333333332602','[{"item_id":"44444444-4444-4444-4444-444444442601","qty_base":20}]');raise exception 'recipe branch bypass';exception when raise_exception then if sqlerrm='recipe branch bypass' then raise;end if;raise notice 'PASS recipe cross-branch ingredient rejected atomically';end;end$$;
select case when (select count(*) from public.audit_log where action in ('ORDER_DISCOUNT','ADMIN_ORDER_ACTION','REOPEN_CASH_SHIFT'))=3 then 'PASS sensitive operations audit' else 'FAIL operation audit' end;
reset role;
select case when not exists(select 1 from pg_tables where schemaname='public' and not rowsecurity) then 'PASS all public tables retain RLS' else 'FAIL RLS' end;
