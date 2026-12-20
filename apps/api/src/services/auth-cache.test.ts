import { afterEach,expect,it,vi } from 'vitest';
import { cacheAuthVerifier } from './auth-cache.js';
afterEach(()=>vi.useRealTimers());
it('coalesces verified tokens for five seconds and evicts token/user/all after revocation',async()=>{
  vi.useFakeTimers();
  const actor={id:'u',role:'staff' as const,branchId:'b',isActive:true,aal:'aal1',passwordAuthAt:null};
  const verify=vi.fn(async()=>actor);
  const cache=cacheAuthVerifier({verifyBearerToken:verify});
  await Promise.all(Array.from({length:5},()=>cache.verifyBearerToken('secret-token')));
  expect(verify).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5001);await cache.verifyBearerToken('secret-token');expect(verify).toHaveBeenCalledTimes(2);
  cache.invalidateUser('u');await cache.verifyBearerToken('secret-token');expect(verify).toHaveBeenCalledTimes(3);
  cache.invalidateToken('secret-token');await cache.verifyBearerToken('secret-token');expect(verify).toHaveBeenCalledTimes(4);
  cache.clear();await cache.verifyBearerToken('secret-token');expect(verify).toHaveBeenCalledTimes(5);
});
