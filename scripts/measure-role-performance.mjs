/* global window */
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { existsSync } from 'node:fs';
import { mkdir,writeFile } from 'node:fs/promises';
import path from 'node:path';
const server=await preview({root:path.resolve('apps/web'),configFile:path.resolve('apps/web/vite.config.ts'),preview:{host:'127.0.0.1',port:4199,strictPort:true}});
const executablePath=['/usr/bin/google-chrome','/usr/bin/chromium','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const browser=await chromium.launch({executablePath,headless:true});
try{const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:3});const page=await context.newPage();await page.addInitScript(()=>{window.__qaLcp=0;new PerformanceObserver(list=>{for(const e of list.getEntries())window.__qaLcp=e.startTime;}).observe({type:'largest-contentful-paint',buffered:true});});
 const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:1600000/8,uploadThroughput:750000/8});await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});await page.goto('http://127.0.0.1:4199/login',{waitUntil:'networkidle'});await page.getByRole('heading',{name:/Đăng nhập/i}).waitFor();await page.waitForTimeout(1000);const lcp=await page.evaluate(()=>window.__qaLcp);const report={route:'/login',viewport:390,latencyMs:150,downloadMbps:1.6,cpuSlowdown:4,lcpMs:lcp,targetMs:2500,targetMet:lcp<2500,note:'Cold production public login, Chrome emulation on this workstation. Authenticated Staff live-route LCP is not measured.'};await mkdir('tmp/role-ui',{recursive:true});await writeFile('tmp/role-ui/performance.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}finally{await browser.close();await new Promise(resolve=>server.httpServer.close(resolve));}
