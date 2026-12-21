import { chromium, devices } from 'playwright-core';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
/* global document, innerWidth */
import { existsSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();const output=path.join(root,'tmp/role-ui');await mkdir(output,{recursive:true});
const server=await createServer({root:path.join(root,'apps/web'),configFile:path.join(root,'apps/web/vite.config.ts'),server:{host:'127.0.0.1',port:5189,strictPort:true}});await server.listen();
const executablePath=['/usr/bin/google-chrome','/usr/bin/chromium','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const browser=await chromium.launch({executablePath,headless:true});
const sessions=new Map();const denials=[];const results=[];let revision=1;
async function context(options={}){const ctx=await browser.newContext(options);await ctx.route('**/__qa-api/**',async route=>{const req=route.request();const sid=req.headers()['x-qa-session'];const endpoint=new URL(req.url()).pathname.replace('/__qa-api/','');const body=req.postDataJSON()??{};let payload={};
 if(endpoint==='register'){sessions.set(sid,{id:sid,user_id:body.role,device_name:'Thiết bị thử nghiệm',device_kind:'personal',last_seen_at:new Date().toISOString(),revoked_at:null});}
 else if(endpoint==='active')payload={active:!sessions.get(sid)?.revoked_at};
 else if(endpoint==='sessions')payload=[...sessions.values()].filter(s=>s.user_id===sessions.get(sid)?.user_id);
 else if(endpoint==='denied'){denials.push(body);}
 else if(endpoint==='action'&&body.name==='revoke_login_session'){const s=sessions.get(body.args.p_session_id);if(s)s.revoked_at=new Date().toISOString();}
 else if(endpoint.startsWith('workspace/')){const mod=endpoint.split('/')[1];payload={orders:3,pending_orders:revision,rows:mod==='overview'?[]:mod==='branches'?[{id:'11111111-1111-1111-1111-111111111111',name:'Chi nhánh thử nghiệm',address:'Địa chỉ giả',kds_enabled:true}]:mod==='order'?[{id:'order-test',table_label:'Bàn kiểm thử',status:'sent',total_vnd:45000,version:revision,created_at:new Date().toISOString()}]:[]};}
 await route.fulfill({json:payload});});return ctx;}
async function open(ctx,role,routePath='/login'){const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:5189/e2e/role-harness.html?role=${role}&path=${encodeURIComponent(routePath)}`);await page.locator('#login-email').fill(`${role}@synthetic.invalid`);await page.locator('#login-password').fill('SyntheticOnly!123');await page.locator('button[type="submit"]').click();await page.getByRole('heading',{name:/Tổng quan/}).first().waitFor();return {page,errors};}
async function navigate(page,href){const direct=page.locator(`a[href="${href}"]:visible`).first();if(await direct.count()){await direct.click();}else{await page.getByRole('button',{name:'Mở menu điều hướng',exact:true}).click();await page.locator(`[role="dialog"] a[href="${href}"]`).click();}await page.waitForTimeout(250);await page.locator('main h1').first().waitFor();}
try{
 const profiles=[['iPhone',devices['iPhone 13']],['Pixel',devices['Pixel 7']],['iPad',devices['iPad (gen 7)']],['desktop',{viewport:{width:1366,height:900}}]];
 for(const role of ['staff','manager','admin'])for(const [name,opts]of profiles){const ctx=await context(opts);const {page,errors}=await open(ctx,role);const hrefs=await page.locator(`aside a[href^="/${role}/"]`).evaluateAll(links=>[...new Set(links.map(a=>a.getAttribute('href')))]);
  for(const href of hrefs){await navigate(page,href);const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);assert.equal(overflow,false,`${role} ${name} ${href} horizontal overflow`);if(/\/(overview|order|reports|users|attendance|inventory)$/.test(href))await page.screenshot({path:path.join(output,`${role}-${name}-${href.split('/').at(-1)}.png`),fullPage:true});}
  await navigate(page,`/${role}/overview`);await page.screenshot({path:path.join(output,`${role}-${name}.png`),fullPage:true});assert.deepEqual(errors,[]);results.push({role,device:name,routes:hrefs.length,errors:0});await ctx.close();
 }
 for(const width of [390,768,1366,1920])for(const role of ['staff','manager','admin']){const ctx=await context({viewport:{width,height:900}});const {page}=await open(ctx,role);await page.screenshot({path:path.join(output,`${role}-${width}.png`),fullPage:true});await ctx.close();}
 for (const [position,screen] of [['barista','kds'],['cashier','cashier']]) {
  const ctx=await context(devices['iPhone 13']);const page=await ctx.newPage();await page.goto(`http://127.0.0.1:5189/e2e/role-harness.html?role=staff&position=${position}`);await page.locator('#login-email').fill('staff@synthetic.invalid');await page.locator('#login-password').fill('SyntheticOnly!123');await page.locator('button[type=submit]').click();await page.getByRole('heading',{name:/Tổng quan/}).first().waitFor();await navigate(page,`/staff/${screen}`);assert.equal(await page.getByText('403 · Vị trí hiện tại',{exact:false}).count(),0);await page.screenshot({path:path.join(output,`staff-iPhone-${screen}.png`),fullPage:true});results.push({position,screen:'PASS'});await ctx.close();
 }
 // Two independent browser contexts simulate two devices for one account.
 const c1=await context({viewport:{width:390,height:844}}),c2=await context({viewport:{width:768,height:1024}});
 const {page:p1}=await open(c1,'manager');const {page:p2}=await open(c2,'manager');await navigate(p1,'/manager/devices');await navigate(p2,'/manager/devices');
 const target=[...sessions.values()].filter(s=>s.user_id==='manager'&&!s.revoked_at).at(-1);assert(target);p1.on('dialog',d=>d.accept());
 // Select the second device by the order returned by the deterministic fixture service.
 const rows=p1.locator('article');const idx=[...sessions.values()].filter(s=>s.user_id==='manager').findIndex(s=>s.id===target.id);await rows.nth(idx).getByRole('button',{name:'Đăng xuất từ xa'}).click();await p2.locator('#login-email').waitFor({timeout:10000});results.push({twoDeviceRemoteLogout:'PASS (synthetic service)'});await c1.close();await c2.close();
 await writeFile(path.join(output,'report.json'),JSON.stringify({mode:'synthetic UI integration; SQL/RLS verified separately, no live Supabase websocket or mobile 4G measurement',results},null,2));console.log(JSON.stringify(results));
}finally{await browser.close();await server.close();}
