import fs from 'node:fs';
import process from 'node:process';
export const DEFAULT_STAGES=[5,10,20];
export function loadStages(env=process.env){
 const stages=env.LOAD_STAGES?env.LOAD_STAGES.split(',').map(Number):DEFAULT_STAGES;
 if(stages.some(v=>!Number.isInteger(v)||v<1||v>100))throw Error('Invalid LOAD_STAGES');
 if(stages.some(v=>v>20)&&env.LOAD_ALLOW_HIGH_VUS!=='1')throw Error('LOAD_ALLOW_HIGH_VUS=1 is required above 20 VUs');
 return stages;
}
export function claimLoadWindow(file,now=Date.now()){
 if(fs.existsSync(file)){const prev=JSON.parse(fs.readFileSync(file,'utf8'));if(now-prev.startedAt<30*60*1000)throw Error('Load cooldown: wait at least 30 minutes before another run');}
 fs.writeFileSync(file,JSON.stringify({startedAt:now,pid:process.pid}));
}
