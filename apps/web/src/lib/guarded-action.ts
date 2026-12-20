import { useSyncExternalStore } from 'react';

export class GuardedActions {
  private readonly pending = new Map<string, Promise<unknown>>();
  private readonly failedKeys = new Map<string, string>();
  private readonly queue: Array<() => Promise<void>> = [];
  private readonly listeners = new Set<() => void>();
  private active = 0;
  readonly subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  readonly snapshot = () => this.pending.size;
  private notify() { for (const fn of this.listeners) fn(); }
  private pump() { while (this.active < 2 && this.queue.length) { this.active++; void this.queue.shift()!(); } }
  track<T>(key:string,work:()=>Promise<T>):Promise<T> {
    const promise=Promise.resolve().then(work);
    this.pending.set('client:'+key,promise);this.notify();
    void promise.finally(()=>{this.pending.delete('client:'+key);this.notify();}).catch(()=>undefined);
    return promise;
  }
  run<T>(key: string, operation: (intentKey: string) => Promise<T>, retrySafe = false): Promise<T> {
    const existing = this.pending.get(key); if (existing) return existing as Promise<T>;
    const intent = this.failedKeys.get(key) ?? crypto.randomUUID();
    let resolve!: (v: T) => void; let reject!: (e: unknown) => void;
    const promise = new Promise<T>((r,j) => { resolve=r; reject=j; });
    this.pending.set(key,promise); this.notify();
    this.queue.push(async () => {
      try {
        for (let attempt=0;;attempt++) {
          try { const value=await operation(intent); this.failedKeys.delete(key); resolve(value); break; }
          catch (error) {
            const status=Number((error as {status?:number})?.status);
            const retryable = status===429 || status>=500 || error instanceof TypeError;
            if (retrySafe && retryable && attempt<3) { await new Promise(r=>setTimeout(r,250*2**attempt+Math.random()*150)); continue; }
            if (retrySafe && retryable) this.failedKeys.set(key,intent); else this.failedKeys.delete(key);
            reject(error); break;
          }
        }
      } finally { this.pending.delete(key); this.active--; this.notify(); this.pump(); }
    });
    this.pump(); return promise;
  }
}
export const guardedActions = new GuardedActions();
let writeScope = 'anonymous';
export const setWriteScope = (scope:string) => { writeScope=scope; };
export const getWriteScope = () => writeScope;
export const useGuardedAction = () => ({ run: guardedActions.run.bind(guardedActions), pending: useSyncExternalStore(guardedActions.subscribe,guardedActions.snapshot) });

const coalesced = new Map<string,Promise<unknown>>();
const rpcMethods = new Set(['submitOrder','advanceOrder','payAndCompleteOrder','openCashShift','closeCashShift','approveCashShift','saveInvoiceResult','createPurchaseOrder','receiveGoods','recordWaste','transferStock','createStocktake','approveStocktake','resolveStockShortage','registerDevice','reviewDeviceChange','punch','requestCorrection','reviewCorrection','resolveAlert','saveShift','cancelShift','deleteDraftShift','publishWeek','copyPreviousWeek','requestLeave','cancelLeaveRequest','reviewLeaveRequest','requestShiftSwap','cancelShiftSwap','reviewShiftSwap','runRetentionJob']);
export function guardWriteClient<T extends object>(client:T,namespace:string):T {
  return new Proxy(client,{get(target,property){
    const method=Reflect.get(target,property); if(typeof method!=='function'||/^(get|list|subscribe|download)/.test(String(property)))return method;
    return (...args:unknown[])=>{
      const key=writeScope+':'+namespace+':'+String(property)+':'+JSON.stringify(args, (name,value)=>/^(clientKey|idempotencyKey)$/.test(name)?undefined:value);
      const old=coalesced.get(key); if(old)return old;
      const work=()=>Promise.resolve(Reflect.apply(method,target,args));
      const promise=rpcMethods.has(String(property))?guardedActions.track(key,work):guardedActions.run(key,work,false);
      coalesced.set(key,promise); void promise.finally(()=>coalesced.delete(key)).catch(()=>undefined);return promise;
    };
  }});
}
