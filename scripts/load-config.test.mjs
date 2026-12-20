import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import{expect,it}from'vitest';import{loadStages,claimLoadWindow}from'../tests/perf/load-config.mjs';
it('defaults to safe stages and requires an explicit high-VU flag',()=>{expect(loadStages({})).toEqual([5,10,20]);expect(()=>loadStages({LOAD_STAGES:'5,100'})).toThrow('LOAD_ALLOW_HIGH_VUS');expect(loadStages({LOAD_STAGES:'50,100',LOAD_ALLOW_HIGH_VUS:'1'})).toEqual([50,100]);});
it('refuses a second run within thirty minutes',()=>{const f=path.join(os.tmpdir(),`coffee-load-window-${Date.now()}.json`);try{claimLoadWindow(f,100000);expect(()=>claimLoadWindow(f,110000)).toThrow('30 minutes');claimLoadWindow(f,1900000);}finally{fs.unlinkSync(f);}});
