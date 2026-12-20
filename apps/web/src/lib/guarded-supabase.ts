import type { SupabaseClient } from '@supabase/supabase-js';
import { guardedActions, getWriteScope } from './guarded-action';
const writes = new Set(['submit_order','advance_order','pay_and_complete_order','open_cash_shift','close_cash_shift','approve_cash_shift','save_invoice_result','create_purchase_order','receive_goods','record_waste','transfer','create_stocktake','approve_stocktake','resolve_stock_shortage','punch','register_device','review_device_change','request_attendance_correction','review_attendance_correction','resolve_alert','save_shift','cancel_shift','delete_draft_shift','publish_week_shifts','copy_previous_week_shifts','request_leave','cancel_leave_request','review_leave_request','request_shift_swap','cancel_shift_swap','review_shift_swap','run_data_retention_job']);
export function guardSupabase(client:SupabaseClient):SupabaseClient {
  return new Proxy(client,{get(target,property){
    if(property==='rpc') return (action:string,args:Record<string,unknown>={})=>{
      if(!writes.has(action))return target.rpc(action,args);
      const fingerprint=getWriteScope()+':'+action+':'+JSON.stringify(args);
      return guardedActions.run(fingerprint,async intent=>{
        const result=await target.rpc('execute_guarded_action',{p_action:action,p_args:args,p_client_key:intent});
        if(result.error && (result.status===0||result.status===429||result.status>=500))throw Object.assign(result.status===0?new TypeError(result.error.message):new Error(result.error.message),{status:result.status});
        return result;
      },true);
    };
    const value=Reflect.get(target,property,target);return typeof value==='function'?value.bind(target):value;
  }});
}
