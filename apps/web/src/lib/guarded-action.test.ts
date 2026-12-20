import { describe,expect,it,vi } from 'vitest';
import { GuardedActions } from './guarded-action';
describe('guarded write intents',()=>{
  it('five rapid clicks share one request and one UUID',async()=>{
    const actions=new GuardedActions();let done!:(v:string)=>void;
    const fn=vi.fn((key:string)=>new Promise<string>(r=>{done=()=>r(key);}));
    const calls=Array.from({length:5},()=>actions.run('receive:po1',fn,true));
    await Promise.resolve();expect(fn).toHaveBeenCalledTimes(1);done('ok');
    const results=await Promise.all(calls);expect(new Set(results).size).toBe(1);
  });
  it('caps concurrent writes at two and never retries unsafe writes or validation errors',async()=>{
    const actions=new GuardedActions();let active=0,max=0;
    const work=async()=>{active++;max=Math.max(max,active);await Promise.resolve();active--;};
    await Promise.all(Array.from({length:10},(_,i)=>actions.run(String(i),work,false)));
    expect(max).toBeLessThanOrEqual(2);
    const fail=vi.fn(async()=>{throw Object.assign(new Error('invalid'),{status:400});});
    await expect(actions.run('bad',fail,true)).rejects.toThrow('invalid');expect(fail).toHaveBeenCalledTimes(1);
  });
});
