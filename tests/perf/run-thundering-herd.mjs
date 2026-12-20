/* global fetch, AbortSignal */
import{randomUUID}from'node:crypto';
import{performance}from'node:perf_hooks';
export async function runThunderingHerd({supabaseUrl,anonKey,fixtures,admin,count=20}){
 const checks=[];
 const call=async(action,args,key,role='staff')=>{
   const start=performance.now();const r=await fetch(`${supabaseUrl}/rest/v1/rpc/execute_guarded_action`,{signal:AbortSignal.timeout(15000),method:'POST',headers:{apikey:anonKey,Authorization:`Bearer ${fixtures.users[role].token}`,'Content-Type':'application/json'},body:JSON.stringify({p_action:action,p_args:args,p_client_key:key})});const data=await r.json();return{status:r.status,data,ms:performance.now()-start};
 };
 const herd=async(action,args,role='staff',shared=true)=>{
   const key=randomUUID();const result=await Promise.all(Array.from({length:count},()=>call(action,args,shared?key:randomUUID(),role).catch(()=>({status:0,data:{error:'network failure'},ms:15000}))));
   const ok=result.every(r=>r.status>0&&r.status<400);checks.push({action,clients:count,ok,statuses:result.map(r=>r.status),p95Ms:result.map(r=>r.ms).sort((a,b)=>a-b)[Math.ceil(count*.95)-1]});
   if(!ok)throw Error(`Herd ${action} failed: ${result.filter(r=>r.status>=400).map(r=>JSON.stringify(r.data)).join(';').slice(0,600)}`);return result[0].data;
 };
 const orderKey=randomUUID();
 const order=await herd('submit_order',{p_client_key:orderKey,p_table_label:'loadtest_herd',p_items:[{menu_item_id:fixtures.menuItemIds[0],qty:1}]});
 await herd('advance_order',{p_order:order.id,p_to:'preparing'},'staff',false);
 await call('advance_order',{p_order:order.id,p_to:'ready'},randomUUID());
 await call('advance_order',{p_order:order.id,p_to:'served'},randomUUID());
 await herd('pay_and_complete_order',{p_order_id:order.id,p_method:'cash',p_cash_tendered_vnd:100000,p_cash_shift_id:fixtures.cashShiftId,p_idempotency_key:randomUUID()});
 const supplier=await admin.from('suppliers').insert({branch_id:fixtures.branchId,name:'loadtest_herd_supplier'}).select('id').single();if(supplier.error)throw supplier.error;
 const po=await call('create_purchase_order',{p_branch_id:fixtures.branchId,p_supplier_id:supplier.data.id,p_lines:[{item_id:fixtures.inventoryItemId,unit_name:'g',qty_ordered:100,unit_cost_vnd:450}]},randomUUID(),'manager');if(po.status>=400)throw Error('Herd PO fixture failed');
 const lines=await admin.from('po_lines').select('id').eq('po_id',po.data.id);if(lines.error)throw lines.error;
 await herd('receive_goods',{p_po_id:po.data.id,p_lines:[{po_line_id:lines.data[0].id,qty_received:100,unit_cost_vnd:450}]},'manager');
 const device=`loadtest_device_${randomUUID()}`;
 const registered=await call('register_device',{p_device_id:device,p_device_label:'Synthetic herd device'},randomUUID());if(registered.status>=400)throw Error('Device fixture failed');
 const punch=await herd('punch',{p_kind:'in',p_lat:10.7769,p_lng:106.7009,p_device_id:device});
 const [orders,payments,punches,level,poLine]=await Promise.all([
   admin.from('orders').select('id,status').eq('client_key',orderKey),admin.from('payments').select('id').eq('order_id',order.id),
   admin.from('attendance_punches').select('id').eq('user_id',fixtures.users.staff.id),admin.from('stock_levels').select('qty_base').eq('branch_id',fixtures.branchId),
   admin.from('po_lines').select('qty_received').eq('po_id',po.data.id),
 ]);
 const invariant={oneOrder:orders.data?.length===1&&orders.data[0].status==='paid',onePayment:payments.data?.length===1,onePunch:punch.accepted===true&&punches.data?.length===1,stockNonnegative:level.data?.every(r=>Number(r.qty_base)>=0)??false,receiveOnce:Number(poLine.data?.[0]?.qty_received)===100};
 return{checks,invariant,passed:Object.values(invariant).every(Boolean),error5xx:checks.reduce((n,c)=>n+c.statuses.filter(s=>s>=500).length,0)};
}
