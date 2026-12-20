import { spawn } from 'node:child_process';

export async function runRefreshConcurrencyTest(runner) {
  const branch='11111111-1111-1111-1111-111111111111';
  const uid='00000000-0000-0000-0000-0000000000b1';
  const seed=runner.runSql('test', `insert into auth.users(id) values('${uid}'); insert into public.branches(id,name) values('${branch}','loadtest_refresh'); insert into public.profiles(id,branch_id,role,full_name,is_active) values('${uid}','${branch}','manager','Synthetic manager',true);`, ['-v','ON_ERROR_STOP=1']);
  if(seed.status!==0) return {passed:false,message:seed.stderr};
  const sql=`set role authenticated; set request.jwt.claim.sub='${uid}'; select (public.refresh_report_views_fast()).id;`;
  const workers=await Promise.all(Array.from({length:5},()=>new Promise(resolve=>{
    const spec=runner.getSpawnSpec('test',['-v','ON_ERROR_STOP=1','-t','-A']);
    const child=spawn(spec.cmd,spec.args,{stdio:['pipe','pipe','pipe']});let output='';
    child.stdout.on('data',b=>{output+=b;});child.stderr.on('data',b=>{output+=b;});
    child.on('error',e=>resolve({code:1,output:e.message}));child.on('close',code=>resolve({code,output}));child.stdin.end(sql);
  })));
  const observed=runner.runSql('test',`select count(*) from public.report_refresh_log;`,['-t','-A']);
  const count=Number(observed.stdout.trim());
  return {passed:workers.every(w=>w.code===0)&&count===1,message:`5 concurrent fast refresh clients -> ${count} refresh log (expected 1); errors=${workers.filter(w=>w.code!==0).length}`};
}
