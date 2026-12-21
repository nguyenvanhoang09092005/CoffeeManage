import {expect,it} from 'vitest';
import { buildApp } from './app.js';
it('two verified users sharing an IP have independent rate limits',async()=>{
 const app=buildApp({appEnv:'development',host:'127.0.0.1',port:3001,allowedOrigins:[],trustProxy:false},{logger:false,authVerifier:{verifyBearerToken:async token=>({id:token,role:'staff',branchId:'b',isActive:true,aal:'aal1',passwordAuthAt:null})}});
 app.register(async scoped=>{scoped.get('/fixture-limit',{config:{roles:['staff'],rateLimit:{max:2,timeWindow:'1 minute'}}},async()=>({ok:true}));});
 const req=(token:string)=>app.inject({method:'GET',url:'/fixture-limit',remoteAddress:'10.0.0.1',headers:{authorization:'Bearer '+token}});
 expect((await req('u1')).statusCode).toBe(200);expect((await req('u1')).statusCode).toBe(200);expect((await req('u1')).statusCode).toBe(429);
 expect((await req('u2')).statusCode).toBe(200);await app.close();
});
