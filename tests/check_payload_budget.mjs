// One payload check for offline preflight and both browser engines.
// Sizes only warn (user decision 2026-12-28): growth stays visible but never blocks a merge, a refresh or a publish.
// Broken structure (missing, empty or duplicate files) still fails.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const OVERVIEW_FILES=['model-releases-30d.json','model-monitor-status.json','aihot-items.json','aihot-daily.json','juya-daily.json'];
export const HTML_LIMIT=320*1024;
export const OVERVIEW_LIMIT=512*1024;
export const CREATOR_LIMIT=260*1024;
export const OPPORTUNITY_PAGE_LIMIT=120*1024;
export function checkPayloadBudget(directory=root){
 // "::warning::" shows up on the run page in GitHub Actions.
 const warn=(bytes,limit,what)=>{if(bytes>limit)console.log('::warning::'+what+' is '+Math.ceil(bytes/1024)+' KiB, over the '+limit/1024+' KiB guide; check whether the page still opens fast')};
 const htmlBytes=fs.statSync(path.join(directory,'site/index.html')).size;
 const cssBytes=fs.statSync(path.join(directory,'site/radar.css')).size;
 const html=fs.readFileSync(path.join(directory,'site/index.html'),'utf8');
 assert.ok(html.includes('<link rel="stylesheet" href="./radar.css">'),'workbench stylesheet link missing');
 assert.ok(html.includes('<script src="radar-core.js"></script>'),'workbench core script missing');
 const scripts=Array.from(html.matchAll(/<script src="(radar-[a-z0-9-]+\.js)"><\/script>/g),m=>m[1]);
 assert.ok(scripts.includes('radar-core.js')&&scripts.includes('radar-ui.js'),'workbench shared scripts missing');
 assert.equal(new Set(scripts).size,scripts.length,'duplicate workbench script');
 const jsBytes=scripts.reduce((n,name)=>{const size=fs.statSync(path.join(directory,'site',name)).size;assert.ok(size>0,'workbench script empty: '+name);return n+size},0);
 assert.ok(cssBytes>0,'workbench stylesheet empty');
 const creatorScripts=Array.from(html.matchAll(/<script src="((?:creator-[a-z0-9-]+|reviewed-product-summaries)\.js)"><\/script>/g),m=>m[1]);
 assert.equal(new Set(creatorScripts).size,creatorScripts.length,'duplicate creator script');
 // Only hand-written creator code counts: reviewed-product-summaries.js is generated data that grows with each refresh,
 // so counting it would let a routine data update set off the warning.
 const creatorBytes=creatorScripts.reduce((n,name)=>{const size=fs.statSync(path.join(directory,'site',name)).size;assert.ok(size>0,'creator script empty: '+name);return name==='reviewed-product-summaries.js'?n:n+size},0);
 warn(creatorBytes,CREATOR_LIMIT,'creator scripts');
 const overviewBytes=OVERVIEW_FILES.reduce((n,f)=>n+fs.statSync(path.join(directory,'site/data',f)).size,0);
 const canonical=path.join(directory,'site/data/canonical-events.json');
 const canonicalBytes=fs.existsSync(canonical)?fs.statSync(canonical).size:0;
 console.log('BUDGET HTML '+htmlBytes+' + CSS '+cssBytes+' + JS '+jsBytes+' / '+HTML_LIMIT+' bytes; overview JSON '+(overviewBytes+canonicalBytes)+' / '+OVERVIEW_LIMIT+' bytes');
 warn(htmlBytes+cssBytes+jsBytes,HTML_LIMIT,'HTML + CSS + JS');
 warn(overviewBytes+canonicalBytes,OVERVIEW_LIMIT,'overview data');
 const oppPath=path.join(directory,'site/opportunities.html');
 const oppBytes=fs.existsSync(oppPath)?fs.statSync(oppPath).size:0;
 if(oppBytes){const opp=fs.readFileSync(oppPath,'utf8');assert.ok(!/<script src=|<link rel="stylesheet"/.test(opp),'opportunities page must stay self-contained');warn(oppBytes,OPPORTUNITY_PAGE_LIMIT,'opportunities page')}
 console.log('BUDGET opportunities page '+oppBytes+' / '+OPPORTUNITY_PAGE_LIMIT+' bytes');
 return {htmlBytes,cssBytes,jsBytes,creatorBytes,overviewBytes,oppBytes};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))checkPayloadBudget();
