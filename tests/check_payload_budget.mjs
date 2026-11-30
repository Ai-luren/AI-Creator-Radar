// One payload contract for offline preflight and both browser engines.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const OVERVIEW_FILES=['model-releases-30d.json','model-monitor-status.json','aihot-items.json','aihot-daily.json','juya-daily.json'];
export const HTML_LIMIT=320*1024;
export const OVERVIEW_LIMIT=256*1024;
export function checkPayloadBudget(directory=root){
 const htmlBytes=fs.statSync(path.join(directory,'site/index.html')).size;
 const cssBytes=fs.statSync(path.join(directory,'site/radar.css')).size;
 const coreBytes=fs.statSync(path.join(directory,'site/radar-core.js')).size;
 const html=fs.readFileSync(path.join(directory,'site/index.html'),'utf8');
 assert.ok(html.includes('<link rel="stylesheet" href="./radar.css">'),'workbench stylesheet link missing');
 assert.ok(html.includes('<script src="radar-core.js"></script>'),'workbench core script missing');
 assert.ok(cssBytes>0&&coreBytes>0,'workbench static asset empty');
 const overviewBytes=OVERVIEW_FILES.reduce((n,f)=>n+fs.statSync(path.join(directory,'site/data',f)).size,0);
 console.log('BUDGET HTML '+htmlBytes+' + CSS '+cssBytes+' + core '+coreBytes+' / '+HTML_LIMIT+' bytes; overview JSON '+overviewBytes+' / '+OVERVIEW_LIMIT+' bytes');
 assert.ok(htmlBytes+cssBytes+coreBytes<=HTML_LIMIT,'HTML + CSS + core exceeds 320 KiB; review initial payload growth');
 assert.ok(overviewBytes<=OVERVIEW_LIMIT,'overview snapshots exceed 256 KiB; review data growth');
 return {htmlBytes,cssBytes,coreBytes,overviewBytes};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))checkPayloadBudget();
