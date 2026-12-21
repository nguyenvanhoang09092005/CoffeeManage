import {expect,it,vi} from 'vitest';
import type {SupabaseClient} from '@supabase/supabase-js';
import {createSupabaseOperationsClient} from './supabase-operations-client';
it('shares a private branch channel and sending never removes another screen subscriber',async()=>{
 const channel={on:vi.fn(),subscribe:vi.fn(),send:vi.fn(async()=>{})};channel.on.mockReturnValue(channel);channel.subscribe.mockReturnValue(channel);
 const db={channel:vi.fn(()=>channel),removeChannel:vi.fn(async()=>{} )};const client=createSupabaseOperationsClient(db as unknown as SupabaseClient,'');
 const a=client.subscribeBranchBroadcast!('branch',()=>{}),b=client.subscribeBranchBroadcast!('branch',()=>{});
 expect(channel.subscribe).toHaveBeenCalledTimes(1);expect(db.channel).toHaveBeenCalledWith('pos-broadcast:branch',{config:{private:true,broadcast:{self:false}}});
 await client.broadcastBranchEvent!('branch',{type:'editing_order',branchId:'branch',orderId:'o',deviceId:'d'});expect(db.removeChannel).not.toHaveBeenCalled();a();expect(db.removeChannel).not.toHaveBeenCalled();b();expect(db.removeChannel).toHaveBeenCalledTimes(1);
});
