import { createHash } from 'node:crypto';
import type {AuthActor,AuthVerifier} from './admin-users.js';

export function cacheAuthVerifier(source:AuthVerifier, ttlMs=5000) {
  const cache=new Map<string,{actor:AuthActor;expires:number}>();
  const pending=new Map<string,Promise<AuthActor|null>>();
  let generation=0;
  const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
  const clear=()=>{generation++;cache.clear();pending.clear();};
  const invalidateToken=(token:string)=>{generation++;cache.delete(hash(token));pending.delete(hash(token));};
  return {
    ...source,clear,invalidateToken,
    invalidateUser(id:string){generation++;for(const[k,v]of cache)if(v.actor.id===id)cache.delete(k);pending.clear();},
    async verifyBearerToken(token:string):Promise<AuthActor|null>{
      const key=hash(token),now=Date.now(),old=cache.get(key);if(old&&old.expires>now)return old.actor;
      const flight=pending.get(key);if(flight)return flight;
      const epoch=generation;
      const work=source.verifyBearerToken(token).then(actor=>{
        if(actor?.isActive&&epoch===generation){
          let expiry=now+ttlMs;
          try{const claims=JSON.parse(Buffer.from(token.split('.')[1]??'','base64url').toString());if(typeof claims.exp==='number')expiry=Math.min(expiry,claims.exp*1000);}catch{/* opaque test tokens */}
          if(cache.size>=1000)cache.delete(cache.keys().next().value!);
          cache.set(key,{actor,expires:expiry});
        }return actor;
      }).finally(()=>{if(pending.get(key)===work)pending.delete(key);});pending.set(key,work);return work;
    },
  };
}
