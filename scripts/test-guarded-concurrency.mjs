import { spawn } from 'node:child_process';
import { SEED_SQL } from './test-inventory-concurrency.mjs';

const branch='11111111-1111-1111-1111-111111111111';
const manager='00000000-0000-0000-0000-0000000000b1';
const staff='00000000-0000-0000-0000-0000000000c1';
const item='aaaaaaaa-1111-1111-1111-000000000001';
const menu='33333333-3333-3333-3333-333333333301';
const literal=v=>`'${JSON.stringify(v).replaceAll("'","''")}'::jsonb`;
export async function runGuardedConcurrencyTest(runner) {
  const seed=runner.runSql('test',SEED_SQL,['-v','ON_ERROR_STOP=1']);
  if(seed.status!==0)return{passed:false,message:seed.stderr};
  let sequence=10;
  const results=[];
  async function herd(action,args,uid=manager) {
    const key=`20000000-0000-0000-0000-${String(sequence++).padStart(12,'0')}`;
    const arg=typeof args==='string'?args:literal(args);
    const sql=`set role authenticated;set request.jwt.claim.sub='${uid}';select public.execute_guarded_action('${action}',${arg},'${key}');`;
    const workers=await Promise.all(Array.from({length:3},()=>new Promise(resolve=>{
      const spec=runner.getSpawnSpec('test',['-v','ON_ERROR_STOP=1','-t','-A']);const child=spawn(spec.cmd,spec.args,{stdio:['pipe','pipe','pipe']});let out='',err='';
      child.stdout.on('data',b=>{out+=b;});child.stderr.on('data',b=>{err+=b;});child.on('error',e=>resolve({code:1,err:e.message}));child.on('close',code=>resolve({code,out,err}));child.stdin.end(sql);
    })));
    const ok=workers.every(w=>w.code===0)&&new Set(workers.map(w=>w.out)).size===1;
    results.push({action,ok,error:workers.find(w=>w.code!==0)?.err});
  }
  await herd('submit_order',{p_client_key:'30000000-0000-0000-0000-000000000001',p_table_label:'Guarded',p_items:[{menu_item_id:menu,qty:1}]},staff);
  const order="(select id from public.orders where client_key='30000000-0000-0000-0000-000000000001')";
  for(const status of ['preparing','ready','served'])await herd('advance_order',`jsonb_build_object('p_order',${order},'p_to','${status}')`,staff);
  await herd('pay_and_complete_order',`jsonb_build_object('p_order_id',${order},'p_method','cash','p_cash_tendered_vnd',30000,'p_cash_shift_id',(select id from public.cash_shifts where status='open' limit 1),'p_idempotency_key','40000000-0000-0000-0000-000000000001')`,staff);
  await herd('create_purchase_order',{p_branch_id:branch,p_supplier_id:'cccccccc-1111-1111-1111-000000000001',p_note:'Guard PO',p_lines:[{item_id:item,unit_name:'g',qty_ordered:100,unit_cost_vnd:200}]});
  await herd('receive_goods',`jsonb_build_object('p_po_id',(select id from public.purchase_orders where note='Guard PO'),'p_lines',jsonb_build_array(jsonb_build_object('po_line_id',(select id from public.po_lines where po_id=(select id from public.purchase_orders where note='Guard PO')),'qty_received',100,'unit_cost_vnd',200)))`);
  await herd('record_waste',{p_item_id:item,p_qty_base:1,p_reason:'Guard waste'});
  await herd('create_stocktake',{p_branch_id:branch,p_note:'Guard stocktake',p_lines:[{item_id:item,counted_qty:139}]});
  await herd('approve_stocktake',`jsonb_build_object('p_stocktake_id',(select id from public.stocktakes where note='Guard stocktake'),'p_approve',true)`);
  await herd('register_device',{p_device_id:'guard-device',p_device_label:'Synthetic'},staff);
  await herd('punch',{p_kind:'in',p_lat:10.7769,p_lng:106.7009,p_device_id:'guard-device'},staff);
  await herd('request_leave',{p_kind:'annual',p_start_at:'2027-02-01T00:00:00Z',p_end_at:'2027-02-02T00:00:00Z',p_reason:'Synthetic leave'},staff);
  await herd('save_shift',{p_shift_id:null,p_branch_id:branch,p_user_id:staff,p_start_at:'2027-03-01T01:00:00Z',p_end_at:'2027-03-01T09:00:00Z',p_note:'Guard shift'});
  await herd('save_shift',{p_shift_id:null,p_branch_id:branch,p_user_id:manager,p_start_at:'2027-03-01T01:00:00Z',p_end_at:'2027-03-01T09:00:00Z',p_note:'Guard target'});
  await herd('publish_week_shifts',{p_branch_id:branch,p_week_start:'2027-03-01'});
  await herd('request_shift_swap',`jsonb_build_object('p_requester_shift_id',(select id from public.shifts where note='Guard shift'),'p_target_user_id','${manager}','p_target_shift_id',(select id from public.shifts where note='Guard target'),'p_reason','Synthetic swap')`,staff);
  await herd('copy_previous_week_shifts',{p_branch_id:branch,p_target_week_start:'2027-03-08'});
  await herd('close_cash_shift',`jsonb_build_object('p_shift_id',(select id from public.cash_shifts where opening_float_vnd=500000),'p_counted_cash_vnd',530000,'p_note','Close seeded shift')`);
  await herd('open_cash_shift',{p_opening_float_vnd:12345},manager);
  const shift="(select id from public.cash_shifts where opening_float_vnd=12345)";
  await herd('close_cash_shift',`jsonb_build_object('p_shift_id',${shift},'p_counted_cash_vnd',12340,'p_note','Synthetic close')`);
  await herd('approve_cash_shift',`jsonb_build_object('p_shift_id',${shift},'p_note','Synthetic approve')`);
  const check=runner.runSql('test',`select ((select count(*) from public.orders where table_label='Guarded')=1 and (select count(*) from public.payments)=1 and (select count(*) from public.leave_requests)=1 and (select count(*) from public.attendance_punches)=1 and (select count(*) from public.shift_swaps)=1 and (select bool_and(qty_base>=0) from public.stock_levels))::text;`,['-t','-A']);
  return{passed:results.every(r=>r.ok)&&check.stdout.trim()==='true',message:JSON.stringify({cases:results.length,results,invariants:check.stdout.trim()})};
}
