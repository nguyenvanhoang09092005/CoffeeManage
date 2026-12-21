import {readFileSync} from 'node:fs';
const manifest=JSON.parse(readFileSync('apps/web/dist/.vite/manifest.json','utf8'));
const forbidden=/^(feature-(admin|reports|menu|inventory|scheduling|attendance)|admin-|manager-)/;
let checked=0;
for(const [key,entry]of Object.entries(manifest)){
 if(!key.startsWith('src/pages/staff/')&&!entry.file.startsWith('assets/staff-'))continue;
 const seen=new Set();const pending=[key];
 while(pending.length){const k=pending.pop();if(seen.has(k))continue;seen.add(k);const item=manifest[k];if(!item)continue;const name=item.file.replace('assets/','');if(forbidden.test(name))throw new Error(`Staff route ${key} statically imports management screen chunk ${name}`);pending.push(...(item.imports??[]));}
 checked++;
}
if(checked<16)throw new Error(`Missing staff routes in build graph: ${checked}`);
console.log(`[check:role-chunks] PASS: ${checked} Staff chunks have no static dependency on management screens.`);
