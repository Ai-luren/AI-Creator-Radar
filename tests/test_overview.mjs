
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// TEST_PART=2/3 runs every third test, starting with the second; validate_snapshot.py runs the parts side by side.
const [part,parts]=(process.env.TEST_PART||'1/1').split('/').map(Number);
assert.ok(Number.isInteger(parts)&&Number.isInteger(part)&&part>=1&&part<=parts,'TEST_PART must look like 2/3');
let seen=0;
function test(...args){if(seen++%parts===part-1)nodeTest(...args)}

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const html=fs.readFileSync(path.join(root,'site/index.html'),'utf8');
const scriptFiles=Array.from(html.matchAll(/<script src="([a-z0-9-]+\.js)"><\/script>/g),m=>m[1]);
const activeScripts=scriptFiles.map(name=>fs.readFileSync(path.join(root,'site',name),'utf8'));
const canonicalFixture=JSON.parse(execFileSync(process.execPath,[path.join(root,'site/radar-canonical-events.js')],{encoding:'utf8'}));
const runtimeSource=html+'\n'+activeScripts.join('\n');
// Render historical snapshots deterministically, not against the runner's wall clock.
const releaseSnapshot=JSON.parse(fs.readFileSync(path.join(root,'site/data/model-releases-30d.json'),'utf8'));
const snapshotTime=Date.parse(releaseSnapshot.windowEnd+'T23:59:59+08:00');
assert.ok(Number.isFinite(snapshotTime),'release snapshot requires a valid windowEnd');
function setup({query='?view=overview',fail=[],defer,override,now=snapshotTime}={}){
 let fixedTime=typeof now==='number'?now:Date.parse(now);assert.ok(Number.isFinite(fixedTime));
 class SnapshotDate extends Date{constructor(...args){super(...(args.length?args:[fixedTime]))}static now(){return fixedTime}}
 const requested=[];
 const nodes=new Map();
 function node(id){
  if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',textContent:'',value:'',classList:{toggle(){},remove(){}},addEventListener(){},insertAdjacentHTML(where,value){this.innerHTML=where==='afterbegin'?value+this.innerHTML:this.innerHTML+value},querySelectorAll(){return []},querySelector(){return null}});
  return nodes.get(id);
 }
 const location={search:query,protocol:'https:'};const entries=[];let cursor=-1;const history={state:null,replaceState(s,_,url){this.state=s;location.search=url.split('#')[0];if(cursor<0){entries.push({state:s,url});cursor=0}else entries[cursor]={state:s,url}},pushState(s,_,url){entries.splice(cursor+1);entries.push({state:s,url});cursor++;this.state=s;location.search=url},back(){if(cursor>0){cursor--;this.state=entries[cursor].state;location.search=entries[cursor].url;vm.runInContext('restoreNavigation(window.history.state)',ctx)}}};
 const ctx=vm.createContext({URL,URLSearchParams,Intl,Date:SnapshotDate,console,location,window:{location,history,scrollY:0,scrollTo(x,y){this.scrollY=y}},document:{querySelectorAll(){return []},getElementById:node,addEventListener(){},createElement(){return {}},head:{appendChild(script){vm.runInContext(fs.readFileSync(path.join(root,'site',script.src),'utf8'),ctx,{filename:script.src});script.onload()}}},localStorage:{getItem(){return null}},fetch:async url=>{
  const name=url.split('/').pop().split('?')[0];requested.push(name);
  if(defer)await defer(name);
  if(override){const result=override(name);if(result)return result}
  if(fail.includes(name))return {ok:false,status:503};
  if(name==='canonical-events.json')return {ok:true,json:async()=>canonicalFixture};
  return {ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(root,'site/data',name),'utf8'))};
 }});
 for(const [index,name] of scriptFiles.entries()){
  if(name==='radar-start.js')continue; // Tests explicitly control when data loading begins.
  vm.runInContext(activeScripts[index],ctx,{filename:name});
 }
 return {ctx,node,requested,advance:ms=>{fixedTime+=ms},run:s=>vm.runInContext(s==='loadAllForTests()'?'(async()=>{await loadData();await Promise.all(Object.keys(dataFiles).map(requestData));await ensureSearchData();render()})()':s,ctx)};
}
test('3D has its own release route and is not classified as video',async()=>{
 const {run,node}=setup({query:'?view=today&category=3d',now:'2026-12-16T05:00:00Z'});await run('loadAllForTests()');
 const row={id:'published-3d-fixture',modelFamilyId:'seed3d',modelVersionId:'seed3d-3-0',modelName:'Seed3D 3.0',category:'3d',vendor:'字节跳动 Seed',publishedAt:'2026-12-14',url:'https://seed.bytedance.com/zh/blog/introducing-seed3d-3-0-finer-detail-more-control',evidenceType:'official-release',verifiedAt:'2026-12-16'};
 run('state.modelReleases=['+JSON.stringify(row)+'];render()');
 assert.equal(run('state.releaseCategory'),'3d');
 assert.match(node('content').innerHTML,/data-release-cat="3d"/);
 assert.match(node('content').innerHTML,/Seed3D 3.0/);
 assert.equal(run("categoryFilter(state.modelReleases[0],'video')"),false);
 run("setView('today',{releaseCategory:'video'});render()");
 assert.doesNotMatch(node('content').innerHTML,/Seed3D 3.0/);
 run("setView('models',{modelCategory:'3d'});render()");
 assert.match(node('content').innerHTML,/data-model-cat="3d"/);
 assert.match(node('content').innerHTML,/Seed3D/);
});

test('default overview and original ranking entry are preserved',()=>{
 assert.equal(setup({query:''}).run('state.view'),'brief');
 assert.equal(setup().run('state.view'),'overview');
 assert.equal(setup({query:'?view=rankings'}).run('state.view'),'rankings');
 assert.equal(setup({query:'?view=unknown'}).run('state.view'),'brief');
 assert.equal(setup({query:'?view=evaluations'}).run('state.view'),'today');
 assert.equal((html.match(/<button[^>]*data-view="[^"]+"/g)||[]).filter(x=>!x.includes("'+")).length>=8,true);
});
test('calendar windows, issue dates, and undated discoveries are distinct',()=>{
 const {run}=setup();
 assert.equal(run("withinDays('2026-11-20',7,new Date('2026-11-26T06:00:00Z'))"),true);
 assert.equal(run("withinDays('2026-11-19',7,new Date('2026-11-26T06:00:00Z'))"),false);
 assert.equal(run("withinDays('2026-11-27',7,new Date('2026-11-26T06:00:00Z'))"),false);
 assert.equal(run("chinaDay('2026-11-25T17:00:00Z')"),'2026-11-26');
 assert.equal(run("briefIssueDay({title:'AI 日报（2026 年 11 月 25 日）',fetchedAt:'2026-11-26'})"),'2026-11-25');
 run("state.modelReleases=[{publishedAt:'2026-11-24'}];state.modelReleaseData={pending:[{publishedAt:null,discoveredAt:'2026-11-25'},{publishedAt:'2026-10-01',discoveredAt:'2026-11-26'}]};");
 assert.equal(run("overviewSummary(new Date('2026-11-26T06:00:00Z')).confirmed.length"),0);
 assert.equal(run("state.modelReleaseData.pending.filter(x=>!x.publishedAt&&withinDays(x.discoveredAt,7,new Date('2026-11-26T06:00:00Z'))).length"),1);
 assert.equal(run("Object.prototype.hasOwnProperty.call(overviewSummary(new Date('2026-11-26T06:00:00Z')),'pending')"),false);
});
test('briefing source links are explicit; adjacent headlines do not become originals',()=>{
 const {run}=setup();
 const out=run("JSON.stringify(briefArticleLinks({title:'A',links:[{label:'B',url:'https://example.com/b'},{label:'原文',url:'https://example.com/a'},{label:'A',url:'https://example.com/item'}]}))");
 assert.deepEqual(JSON.parse(out),[{url:'https://example.com/a',label:'原文'},{url:'https://example.com/item',label:'资讯条目'}]);
});
test('overview loads only six verified snapshots; other routes load on demand and reuse requests',async()=>{
 let release;const blocker=new Promise(r=>release=r);
 const {run,node,requested}=setup({defer:name=>name==='models.json'?blocker:Promise.resolve()});
 await run('loadData()');
 assert.equal(run('state.overviewReady'),true);assert.equal(run('state.dataReady'),true);
 assert.equal(requested.length,6);assert.ok(!requested.includes('models.json'));assert.ok(!requested.includes('unified-rankings.json'));
 assert.match(node('content').innerHTML,/今日概览/);
 run("setView('models')");assert.match(node('content').innerHTML,/正在加载模型库/);
 const done=run('ensureViewData()');release();await done;
 assert.equal(run('state.dataReady'),true);assert.equal(requested.filter(x=>x==='models.json').length,1);
 for(const view of ['overview','today','feeds','social','models','rankings','topics','practice','platforms','opportunities']){
  run("setView("+JSON.stringify(view)+")");await run('ensureViewData()');
  assert.ok(node('content').innerHTML.includes('<h1'),view);
 }
 assert.equal(requested.filter(x=>x==='models.json').length,1);
 run("state.briefingTab='selected';setView('feeds')");assert.match(node('content').innerHTML,/AIHOT 精选/);
});
test('failed source does not block other modules and missing data is explicit',async()=>{
 const {run,node}=setup({fail:['model-releases-30d.json','models.json']});await run('loadAllForTests()');
 assert.equal(run('state.dataReady'),true);assert.match(node('content').innerHTML,/部分概览数据未加载/);
 assert.match(node('content').innerHTML,/发布数据暂不可用/);
 run("setView('models')");assert.match(node('content').innerHTML,/部分数据未加载/);
 run("setView('feeds')");assert.match(node('content').innerHTML,/行业简报/);
});

test('overview and old pending routes stay on verified release projection',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');
 assert.doesNotMatch(node('content').innerHTML,/data-release-mode-target="pending"/);
 run("state.modelReleaseData.pending.push({title:'Unverified injected model',id:'candidate',category:'video',publishedAt:new Date().toISOString()});state.releaseMode='pending';setView('today')");
 assert.match(node('content').innerHTML,/aria-pressed="true" data-release-mode="confirmed"/);
 assert.doesNotMatch(node('content').innerHTML,/Unverified injected model|data-release-mode="pending"/);
 run('buildGlobalIndex()');assert.equal(run("globalIndex.some(x=>x.type==='release'&&x.title==='Unverified injected model')"),false);
 assert.ok(run("state.modelReleaseData.pending.some(x=>x.id==='candidate')"));
 const old=setup({query:'?view=today&status=pending'});await old.run('loadData()');assert.equal(old.run('state.releaseMode'),'confirmed');
});

test('global index finds exact versions and cross-module records',async()=>{
 const {run}=setup();await run('loadAllForTests()');
 const result=JSON.parse(run("JSON.stringify(searchGlobal('Seedance 2.0','model').slice(0,1))"));
 assert.equal(result[0].action.family,'seedance');assert.equal(result[0].action.version,'seedance-2-0');
 assert.ok(run("searchGlobal('CPP','program').length")>0);
 assert.ok(run("searchGlobal('Seedance','resource').length")>0);
 assert.ok(run("searchGlobal('Veo','topic').length")>0);
 assert.ok(run("searchGlobal('视频','ranking').length")>0);
 assert.equal(run("searchGlobal('not-a-real-model-00000000','all').length"),0);
});
test('version deep link and browser back restore originating filters',async()=>{
 const {run,node}=setup({query:'?view=models&category=image&region=%E6%B5%B7%E5%A4%96&q=Nano'});
 await run('loadAllForTests()');assert.equal(run('state.modelCategory'),'image');assert.equal(run('state.regionFilter'),'海外');assert.equal(run('state.query'),'Nano');
 run("window.scrollY=250;openModelDetails('seedance','seedance-2-0')");
 assert.match(run('window.location.search'),/model=seedance&version=seedance-2-0/);
 assert.match(node('content').innerHTML,/model-detail-version-selected" data-version-id="seedance-2-0"/);
 run('closeModelDetails()');assert.equal(run('state.selectedModelId'),null);assert.equal(run('state.modelCategory'),'image');assert.equal(run('state.query'),'Nano');assert.equal(run('window.scrollY'),250);
});
test('direct version links survive reload, unknown version degrades to family',async()=>{
 const a=setup({query:'?view=models&model=seedance&version=seedance-2-0'});await a.run('loadAllForTests()');assert.equal(a.run('state.selectedVersionId'),'seedance-2-0');
 const b=setup({query:'?view=models&model=seedance&version=unknown'});await b.run('loadAllForTests()');assert.equal(b.run('state.selectedVersionId'),null);assert.match(b.node('content').innerHTML,/具体型号不存在/);b.run('render()');assert.match(b.node('content').innerHTML,/具体型号不存在/);b.run("setView('overview')");assert.doesNotMatch(b.node('content').innerHTML,/具体型号不存在/);
});
test('page filters and deep links survive browser back',async()=>{
 const {run}=setup();await run('loadAllForTests()');run("setView('today',{releaseMode:'confirmed'});state.releaseCategory='video';state.query='Seed';render();window.scrollY=380;setView('feeds',{briefingTab:'selected'});window.history.back()");
 assert.equal(run('state.view'),'today');assert.equal(run('state.releaseMode'),'confirmed');assert.equal(run('state.releaseCategory'),'video');assert.equal(run('state.query'),'Seed');assert.equal(run('window.scrollY'),380);
});

test('rankings search indexes visible source rows and keeps task identity',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');
 const candidate=JSON.parse(run("JSON.stringify(globalIndex.find(function(x){return x.type==='ranking'&&x.action.options&&x.action.options.rankVideoTask}))"));
 assert.ok(candidate);assert.match(candidate.meta,/原榜 #/);
 run("setView('rankings',"+JSON.stringify(candidate.action.options)+")");
 run("state.rankSource='main';render()");
 assert.equal(run('state.rankVideoTask'),candidate.action.options.rankVideoTask);
 assert.equal(run('state.query'),candidate.title);
 assert.match(node('content').innerHTML,/原榜 #/);
});

test('grouped release list, recent known date and readable briefing preserve source links',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');run("setView('today',{releaseWindow:'30'})");
 const hasReleases=run("(state.modelReleases||[]).some(x=>releaseCategoryOrder(x.category)<99&&withinDays(x.publishedAt,30,new Date()))");
 if(hasReleases){assert.match(node('content').innerHTML,/class="release-main"/);assert.match(node('content').innerHTML,/class="release-actions"/);assert.match(node('content').innerHTML,/data-model-version=/)}
 else{assert.doesNotMatch(node('content').innerHTML,/class="release-main"/);assert.match(node('content').innerHTML,/最近 30 天没有符合当前筛选的已核实模型动态/)}
 run("setView('models')");assert.match(node('content').innerHTML,/最近发布日期/);assert.match(node('content').innerHTML,/table-scroll-hint/);
 run("setView('feeds')");assert.doesNotMatch(node('content').innerHTML,/class="briefing-intro"/);assert.match(node('content').innerHTML,/briefing-original-links/);
});

test('creator opportunities distinguish date precision and program registration',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');run("setView('opportunities')");
 assert.match(node('content').innerHTML,/AI 创作比赛/);assert.match(node('content').innerHTML,/Runway AI Festival 2027/);assert.doesNotMatch(node('content').innerHTML,/Higgsfield Talent Contest/);
 assert.equal(run("contestStatus({deadlineDate:'2026-11-26',deadlineAt:'2026-11-26T19:00:00Z'},new Date('2026-11-26T18:59:00Z')).key"),'window');
 assert.equal(run("contestStatus({deadlineDate:'2026-11-26',deadlineAt:'2026-11-26T19:00:00Z'},new Date('2026-11-26T19:00:00Z')).key"),'closed');
 assert.equal(run("contestStatus({deadlineDate:'2026-11-26'},new Date('2026-11-26T10:00:00Z')).key"),'unknown');
 run("state.opportunityTab='programs';render()");assert.match(node('content').innerHTML,/开放状态待确认/);assert.ok(run('creatorPrograms().length')>20);assert.equal(run("searchGlobal('Higgsfield Talent Contest','contest').length"),0);assert.ok(run("searchGlobal('Runway AI Festival','contest').length")>0);
});
test('practice page no longer offers prompt and model selection views',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');run("setView('practice',{practiceCategory:'视频',modelPracticeType:'prompt'})");
 const out=node('content').innerHTML;assert.doesNotMatch(out,/data-practice-type="(prompt|select)"|对照能力原榜|data-copy-template/);
});

test('existing community repositories stay reachable in global search',async()=>{
 const {run,node}=setup();await run('loadAllForTests()'); assert.ok(run("searchGlobal('Awesome Seedance','resource').length")>0);
 assert.equal(run("stableCreatorKey('https://example.com/apply')===stableCreatorKey('https://example.com/apply')"),true);
 run("setView('opportunities',{opportunityTab:'programs'})");assert.match(node('content').innerHTML,/creator-link-health/);
});

test('direct ranking route does not fetch model registry or legacy data; global search loads only active search sources',async()=>{
 const {run,requested}=setup({query:'?view=rankings'});await run('loadData()');
 assert.deepEqual(requested,['unified-rankings.json','arena-boards.json']);
 await run('ensureSearchData()');assert.equal(run('state.indexReady'),true);
 assert.ok(requested.includes('models.json'));assert.ok(!requested.includes('maomu-rankings.json'));assert.ok(!requested.includes('reference-rankings.json'));
 assert.ok(!requested.includes('model-evaluations.json'));assert.ok(!requested.includes('model-updates.json'));
 assert.equal(requested.filter(x=>x==='unified-rankings.json').length,1);
});
test('model details from recent releases lazily load board evidence',async()=>{
 const {run,node,requested}=setup({query:'?view=today'});await run('loadData()');assert.ok(!requested.includes('models.json'));
 run("openModelDetails('seedance','seedance-2-0')");await run('ensureViewData()');
 assert.match(node('content').innerHTML,/model-detail-version-selected" data-version-id="seedance-2-0"/);
 assert.ok(requested.includes('reference-rankings.json'));assert.ok(requested.includes('maomu-rankings.json'));
});

test('canonical history preserves audited combined events and audio subclasses',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=google'});await run('loadData()');
 assert.equal(run('isLocalAihot()'),false);
 assert.equal(run("topicEventCategoryMatches({modelCategory:'music'},'audio',{})"),true);
 assert.equal(run("topicEventCategoryMatches({modelCategory:['tts']},'audio',{})"),true);
 run("state.topics=[{id:'google',group:'公司与模型',name:'Google',milestones:[{auditId:'joint',date:'2026-01-01',title:'Veo 3 and Imagen 4 combined',url:'https://example.com/verified',kind:'模型',verificationStatus:'已确认：型号、日期与事件性质',modelCategory:['image','video']},{date:'2026-01-02',title:'Candidate',kind:'模型发布',autoCollected:true}]}];render()");
 assert.match(node('content').innerHTML,/Veo 3 and Imagen 4 combined/);
 assert.doesNotMatch(node('content').innerHTML,/Candidate|来源日期非首发确认/);
 run("state.topicCategory='image';state.query='combined';render()");
 assert.match(node('content').innerHTML,/Veo 3 and Imagen 4 combined/);
 assert.doesNotMatch(node('content').innerHTML,/<h3[^>]*>.*Candidate/);
});
test('active frontend no longer ships unreachable ranking or evaluation renderers',()=>{
 for(const name of ['legacyRankingsPage','aihotLeaderboardPage','evaluationTargets','modelCard','expandTopicMilestones'])assert.ok(!runtimeSource.includes('function '+name+'('),name);
});


test('creator program evidence ages independently of links and scan candidates stay separate',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');
 assert.equal(run("programReview({applicationReview:{status:'open',checkedAt:'2026-11-26'}},new Date('2026-11-27T00:00:00Z')).label"),'官方说明开放');
 assert.equal(run("programReview({applicationReview:{status:'open',checkedAt:'2026-11-26'}},new Date('2026-12-12T00:00:00Z')).key"),'unknown');
 assert.equal(run("programReview({applicationReview:{status:'application-listed',checkedAt:'2026-11-26'}},new Date('2026-11-27T00:00:00Z')).key"),'unknown');
 run("state.opportunityDiscovery={checkedAt:'2026-11-26T00:00:00Z',sources:[],programSignals:[{platformId:'demo',scope:'global',sourceUrl:'https://example.com',status:'reachable',signal:'closure-signal'}],candidates:[{title:'Pending Example Festival',url:'https://example.com/contest',sourceName:'Demo',provenance:'directory'}]};setView('opportunities')");
 assert.equal(run("programReview({platformId:'demo',scope:'global',applicationReview:{status:'open',checkedAt:'2026-11-26',sourceUrl:'https://example.com'}},new Date('2026-11-27T00:00:00Z')).key"),'unknown');
 assert.doesNotMatch(node('content').innerHTML,/Pending Example Festival/);assert.ok(run("state.opportunityDiscovery.candidates.some(x=>x.title==='Pending Example Festival')"));
 assert.equal(run("state.opportunityData.items.some(x=>x.title==='Pending Example Festival')"),false);
});


test('board row indexing preserves first-match rank semantics and snapshot isolation',()=>{
 const {run}=setup();
 assert.equal(run("(()=>{const rows=[{name:'A',rank:7},{name:'A',rank:2}];return firstBoardRow(rows,'A').rank})()"),7);
 assert.equal(run("(()=>{const rows=[{name:'A',rank:7}];firstBoardRow(rows,'A');return firstBoardRow([{name:'A',rank:2}],'A').rank})()"),2);
 assert.equal(run("firstBoardRow([], 'missing')"),undefined);
});

 test('rank evidence resolves current snapshot rather than stale aliases',()=>{
 const {run}=setup();
 const result=run("JSON.stringify(modelRanksFor({leaderboardAliases:[{source:'reference',boardId:'demo',name:'A',rank:99},{source:'reference',boardId:'demo',name:'B',rank:1}]},[{source:'reference',boardId:'demo',rows:[{name:'A',rank:7},{name:'A',rank:2},{name:'B',rank:0}]}]).map(x=>x.alias.rank))");
 assert.deepEqual(JSON.parse(result),[7]);
});

 test('release event grouping preserves versions, dates and exact evidence',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');
 const fixtures=[{id:'a',modelFamilyId:'tencent-hy-mt',modelName:'Hy-MT3-1.8B',publishedAt:'2026-11-24',category:'llm',vendor:'腾讯混元',url:'https://huggingface.co/tencent/Hy-MT3-1.8B'},{id:'b',modelFamilyId:'tencent-hy-mt',modelName:'Hy-MT3-7B',publishedAt:'2026-11-24',category:'llm',vendor:'腾讯混元',url:'https://huggingface.co/tencent/Hy-MT3-7B'},{id:'c',modelFamilyId:'tencent-hy-mt',modelName:'Hy-MT3-30B-A3B',publishedAt:'2026-11-24',category:'llm',vendor:'腾讯混元',url:'https://huggingface.co/tencent/Hy-MT3-30B-A3B'},{id:'d',modelFamilyId:'gpt',modelName:'GPT-6.2 Astra',publishedAt:'2026-11-17',category:'llm',vendor:'OpenAI'},{id:'e',modelFamilyId:'gpt',modelName:'GPT-6.2 (November 23)',publishedAt:'2026-11-23',category:'llm',vendor:'OpenAI'},{id:'f',modelFamilyId:'ovhcloud-olala',modelName:'Other',publishedAt:'2026-11-25',category:'llm',vendor:'OVHcloud'}];
 const events=JSON.parse(run("JSON.stringify(releaseEvents("+JSON.stringify(fixtures)+",'priority'))"));
 assert.equal(events.length,4);assert.equal(events.reduce((n,e)=>n+e.versions.length,0),fixtures.length);
 const mt=events.find(e=>e.modelName==='Hy-MT3 系列');assert.equal(mt.versions.length,3);assert.equal(new Set(mt.versions.map(v=>v.url)).size,3);
 assert.ok(events.filter(e=>e.category==='llm').findIndex(e=>e.vendor==='OpenAI')<events.filter(e=>e.category==='llm').findIndex(e=>e.vendor==='OVHcloud'));
 assert.equal(events.filter(e=>e.modelFamilyId==='gpt').length,2);
 run("setView('today',{releaseCategory:'llm'})");assert.match(node('content').innerHTML,/创作优先/);
 assert.equal(run("releaseEvents([{id:'a',modelFamilyId:'gpt',modelName:'A',publishedAt:'2026-11-25',evidenceType:'official-model-card',url:'https://example.com/card'},{id:'b',modelFamilyId:'gpt',modelName:'B',publishedAt:'2026-11-25',evidenceType:'official-model-card',url:'https://example.com/card'}]).length"),2);
 const chronological=JSON.parse(run("JSON.stringify(releaseEvents(state.modelReleases,'date').map(e=>e.publishedAt))"));assert.deepEqual(chronological,[...chronological].sort().reverse());
});

test('combined news merges only primary identities and preserves every report',()=>{
 const {run}=setup();
 run("state.aihotDaily={title:'AI 日报（2026 年 11 月 25 日）',items:[{title:'Claude Install as app 桌面应用',category:'头条',links:[{label:'原文',url:'https://claude.com/blog/install-as-app'},{label:'邻近新闻',url:'https://example.com/other'}]}]};state.juyaDaily={title:'AI 早报 2026-11-25',items:[{title:'Anthropic artifacts 桌面应用',category:'要闻',url:'https://claude.com/resources/articles/install-as-app'},{title:'一条完全独立的邻近新闻',url:'https://example.com/other'}]};state.aihot={items:[{title:'Claude 安装桌面应用',selected:true,category:'ai-products',publishedAt:'2026-11-24T00:00:00Z',links:{original:'https://claude.com/blog/install-as-app?utm_source=test'}}]};");
 const events=JSON.parse(run('JSON.stringify(combinedNews())'));assert.equal(events.length,2);assert.equal(events.reduce((n,e)=>n+e.rows.length,0),4);
 const merged=events.find(e=>e.rows.length===3);assert.equal(merged.sources.length,3);assert.equal(merged.rows.find(r=>r.source==='AIHOT 精选').day,'2026-11-24');
 assert.notEqual(run("newsUrlKey('https://example.com/notes#v1')"),run("newsUrlKey('https://example.com/notes#v2')"));
});
test('overview exposes all modules without duplicating raw daily feeds',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');const markup=node('content').innerHTML;
 assert.match(markup,/今日行业简报/);assert.doesNotMatch(markup,/快捷入口|overview-module-grid|overview-stage-count/);assert.doesNotMatch(markup,/完整日报与精选/);assert.doesNotMatch(markup,/<h2>官方发现 · 待复核<\/h2>/);
 assert.match(markup,/data-briefing-target="combined"/);assert.doesNotMatch(markup,/data-briefing-target="(?:aihot|juya|selected)"/);for(const view of ['today','feeds'])assert.ok(markup.includes('data-view="'+view+'"'),view);
 run("setView('feeds',{briefingTab:'combined'})");assert.match(node('content').innerHTML,/行业资讯/);assert.match(node('content').innerHTML,/合并自 /);
});

test('release range and order persist in route',async()=>{
 const {run,node}=setup({query:'?view=today&days=14&sort=date'});await run('loadAllForTests()');assert.equal(run('state.releaseWindow'),'14');assert.equal(run('state.releaseSort'),'date');assert.match(node('content').innerHTML,/data-release-window/);
});

test('briefing category and practice links keep full resources accessible',async()=>{
 const {run,node}=setup({now:'2026-11-27T02:00:00Z'});await run('loadAllForTests()');
 // New day with only a non-model selected article must show a legitimate empty filter.
 run("state.aihotDaily={title:'AI 日报 2026-11-26',items:[]};state.juyaDaily={title:'AI 早报 2026-11-26',items:[]};state.aihot={items:[{title:'观点示例',selected:true,category:'opinion',publishedAt:'2026-11-27T00:00:00Z'}]};setView('feeds',{briefingTab:'combined',briefingCategory:'模型'})");
 assert.match(node('content').innerHTML,/aria-pressed="true" data-briefing-category="模型"/);
 assert.match(node('content').innerHTML,/当前筛选下暂无综合资讯/);
 // Explicit same-day model fixture verifies the expandable summary and source link.
 run("state.aihot.items.push({title:'模型发布示例',summary:'确定的摘要',selected:true,category:'ai-models',publishedAt:'2026-11-27T01:00:00Z',links:{original:'https://example.com/model'}});render()");
 assert.match(node('content').innerHTML,/完整摘要与来源/);assert.match(node('content').innerHTML,/https:\/\/example\.com\/model/);
 run("setView('practice',{modelPracticeType:'model'})");assert.doesNotMatch(node('content').innerHTML,/模型库详情 ↗/);assert.match(node('content').innerHTML,/模型库详情 →/);
});

test('social views separate actual verified homepages, search entries and posts',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');run("setView('social')");assert.match(node('content').innerHTML,/social-matrix/);assert.match(node('content').innerHTML,/social-brand-record/);assert.match(node('content').innerHTML,/粉丝合计/);assert.match(node('content').innerHTML,/已核验主页/);assert.equal(run("socialAccountState({status:'verified-search'})"),'暂无已核实主页');assert.doesNotMatch(node('content').innerHTML,/候选主页|待核验/);
 run("setView('social',{socialView:'platforms',socialRegion:'platform:X'})");assert.match(node('content').innerHTML,/social-brand-record/);assert.doesNotMatch(node('content').innerHTML,/social-platform-record/);
 run("setView('social',{socialView:'posts',socialRegion:'all'})");assert.equal(run('state.socialView'),'brands');assert.match(node('content').innerHTML,/social-brand-record/);assert.doesNotMatch(node('content').innerHTML,/data-social-view="posts"|未去重/);assert.match(node('content').innerHTML,/不同平台可能有重复用户/);assert.equal(setup({query:'?view=social&tab=posts'}).run('state.socialView'),'brands');
});

test('reported internal-model concern is industry news, not a release',()=>{
 const {run}=setup();assert.equal(run("newsCategory({category:'要闻',title:'报道称 OpenAI 和 Anthropic 员工忧内部模型难以安全发布'})"),'行业');
});

test('library prioritization, history year and review filters retain records',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');assert.equal(run('state.modelSort'),'recent');assert.equal(run("latestDatedVersion({versions:[{name:'unknown'},{name:'old',releaseDate:'2025-01-01'},{name:'new',releaseDate:'2026-01-01'}]}).name"),'new');
 run("state.topics=[{id:'google',group:'公司与模型',name:'Google',milestones:[{date:'2025-01-01',title:'Old checked',url:'https://example.com/old',verificationStatus:'已确认'},{date:'2026-01-01',title:'New checked',url:'https://example.com/new',verificationStatus:'已确认'},{date:'2026-01-02',title:'Pending discovery',autoCollected:true}]}];setView('topics',{activeTopic:'google',topicYear:'2026',topicReview:'verified'})");assert.match(node('content').innerHTML,/New checked/);assert.doesNotMatch(node('content').innerHTML,/Old checked|Pending discovery/);
 run("state.topicReview='all';render()");assert.doesNotMatch(node('content').innerHTML,/Pending discovery/);
 run("state.topicYear='all';render()");assert.match(node('content').innerHTML,/Old checked/);assert.match(node('content').innerHTML,/New checked/);assert.doesNotMatch(node('content').innerHTML,/Pending discovery/);
});

test('resource summaries and favorites do not change source data',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');run("setView('platforms')");assert.match(node('content').innerHTML,/data-platform-favorite/);assert.deepEqual(JSON.parse(run('JSON.stringify(platformFavorites())')),[]);
 run("setView('opportunities')");assert.match(node('content').innerHTML,/近7天按公告截止/);assert.match(node('content').innerHTML,/已核验开放计划/);
});

test('verified service stages remain outside release event counts',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');assert.ok(run('Array.isArray(state.modelReleaseData.verifiedStages)'));assert.ok(run("state.modelReleaseData.verifiedStages.every(x=>!state.modelReleases.some(y=>y.id===x.id))"));
 run("setView('today',{releaseCategory:'music'})");assert.match(node('content').innerHTML,/已核实服务阶段|没有符合当前筛选的已核实模型动态/);
});

test('HappyWan and Prime share a confirmed release card without losing their individual model IDs',()=>{
 const {run}=setup();const rows=releaseSnapshot.items.filter(r=>['happywan','happywan-prime'].includes(r.modelVersionId));
 // Historical snapshots outside the reading period need not publish these releases.
 if(rows.length<2)return;
 const merged=JSON.parse(run('JSON.stringify(releaseEvents('+JSON.stringify(rows)+'))'));
 assert.equal(merged.length,1);
 assert.match(merged[0].modelName,/HappyWan/);
 assert.deepEqual(merged[0].versions.map(r=>r.modelVersionId).sort(),['happywan','happywan-prime']);
 const different=JSON.parse(run('JSON.stringify(releaseEvents('+JSON.stringify([rows[0],{...rows[1],publishedAt:'2026-12-08'}])+'))'));
 assert.equal(different.length,2);
});

test('Scribe variants form one reviewed batch with two preserved versions',()=>{
 const {run}=setup();const fixtures=['Scribe v3','Scribe v3 Live'].map((modelName,i)=>({id:'asr-'+i,modelFamilyId:'eleven-scribe',modelVersionId:'asr-'+i,modelName,category:'audio',vendor:'ElevenLabs',publishedAt:'2026-11-09'}));const events=JSON.parse(run('JSON.stringify(releaseEvents('+JSON.stringify(fixtures)+'))'));assert.equal(events.length,1);assert.equal(events[0].versions.length,2);assert.equal(events[0].modelName,'Scribe v3 系列');
});

test('verified related X pages count as official while key people stay non-official leads',async()=>{
 const {run}=setup({now:'2026-12-21T12:00:00+08:00'});await run('loadAllForTests()');
 const social={brands:[{id:'higgsfield',name:'Higgsfield',category:'模型聚合平台',accounts:[{platform:'X',status:'verified',url:'https://x.com/higgsfield_ai',relatedPages:[{handle:'@higgsfield',url:'https://x.com/higgsfield',status:'verified'},{handle:'@hf_fan',url:'https://x.com/hf_fan',status:'review'}]}],keyPeople:[{name:'Axultan',role:'Higgsfield 产品负责人',platform:'X',url:'https://x.com/axultan',status:'verified'},{name:'Pending',role:'成员',platform:'X',url:'https://x.com/pending_person',status:'review'}]}],posts:[]};
 const base={selected:true,publishedAt:'2026-12-20T14:03:00Z'};
 const launch={...base,title:'Higgsfield 发布 Anime Studio 新工具',links:{original:'https://x.com/higgsfield/status/111'}};
 const fan={...launch,links:{original:'https://x.com/hf_fan/status/112'}};
 const person={...base,title:'Kling 4.5 vs Higgsfield Anime Studio',links:{original:'https://x.com/axultan/status/113'}};
 const pending={...person,links:{original:'https://x.com/pending_person/status/114'}};
 const lead=v=>JSON.parse(run('JSON.stringify(competitorOfficialXLead('+JSON.stringify(v)+','+JSON.stringify(social)+'))'));
 const keyLead=v=>JSON.parse(run('JSON.stringify(competitorOfficialXLead('+JSON.stringify(v)+','+JSON.stringify(social)+',1))'));
 assert.equal(lead(launch).brand,'Higgsfield');assert.equal(lead(fan),null);assert.equal(lead(person),null);
 assert.equal(keyLead(person).person.role,'Higgsfield 产品负责人');assert.equal(lead(launch).person,undefined);assert.equal(keyLead(pending),null);assert.equal(keyLead(launch),null);
 assert.equal(keyLead({...person,title:'Higgsfield 50% off discount'}),null);
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows({},'+JSON.stringify([{item:launch,story:false,providers:['AIHOT']},{item:person,story:false,providers:['AIHOT']}])+','+JSON.stringify(social)+',Date.now()))'));
 const p=rows.find(r=>r.url==='https://x.com/axultan/status/113');assert.ok(p);assert.match(p.proof,/非官方确认/);assert.doesNotMatch(p.proof,/官方账号/);
 assert.match(rows.find(r=>r.url==='https://x.com/higgsfield/status/111').proof,/官方账号/);
});

test('official social content uses exact recent permalinks and distinguishes aggregate leads',async()=>{
 const {run,node}=setup({now:'2026-11-30T20:45:00+08:00'});await run('loadAllForTests()');
 const social={brands:[{id:'libtv',name:'LibTV',category:'模型聚合平台',accounts:[{platform:'X',status:'verified',url:'https://x.com/LibTV_ai'}]}],posts:[{brandId:'libtv',title:'LibTV 官方功能演示',publishedLabel:'2026-11-29',url:'https://www.bilibili.com/video/BV123abc4567',sourceUrl:'https://www.bilibili.com/video/BV123abc4567',verificationStatus:'verified-direct-link'},{brandId:'libtv',title:'不能视为原帖的搜索入口',publishedLabel:'2026-11-29',url:'https://search.bilibili.com/all?keyword=LibTV',verificationStatus:'needs-original-post-link'}]};
 const item={title:'LibTV 发布新功能：节点式工作流',summary:'新增节点式工作流编辑。',selected:true,publishedAt:'2026-11-30T03:00:00Z',links:{original:'https://x.com/LibTV_ai/status/123'}};
 const other={...item,links:{original:'https://x.com/reporter/status/456'}};
 const rows=JSON.parse(run('JSON.stringify(socialContentRows('+JSON.stringify(social)+','+JSON.stringify([{provider:'AIHOT',items:[item,other]},{provider:'AIPick',items:[item]}])+',Date.now()))'));
 assert.equal(rows.length,3);assert.deepEqual(rows.map(r=>r.rank).sort(),[0,1,2]);assert.ok(rows.every(r=>r.title!=='不能视为原帖的搜索入口'));
 assert.equal(run("socialContentPlatform('https://x.com/LibTV_ai')"),'');assert.equal(run("socialContentPlatform('https://search.bilibili.com/all?keyword=LibTV')"),'');
 run('state.social='+JSON.stringify(social)+';state.aihot.items='+JSON.stringify([item,other])+';state.aipick.items=[];setView("social");render()');
 assert.match(node('content').innerHTML,/近期官方内容与产品动态/);assert.doesNotMatch(node('content').innerHTML,/官方账号链接匹配|非官方确认|节点式工作流/);assert.match(node('content').innerHTML,/social-matrix/);
 run('state.socialRegion="platform:X";render()');assert.doesNotMatch(node('content').innerHTML,/LibTV 官方功能演示/);
});

test('single platform filter and sorting remain in brand matrix',async()=>{const {run,node}=setup();await run('loadAllForTests()');run("setView('social',{socialRegion:'platform:X'})");assert.match(node('content').innerHTML,/social-matrix/);assert.doesNotMatch(node('content').innerHTML,/data-social-view="platforms"|social-platform-record/);assert.match(node('content').innerHTML,/data-platform="X"/);assert.doesNotMatch(node('content').innerHTML,/data-platform="抖音"/);run("state.socialSort='X';render()");assert.match(node('content').innerHTML,/X 粉丝/);run("setView('opportunities')");assert.match(node('content').innerHTML,/opportunity-summary summary-grid/);});

 test('follower sums exclude unknown and unverified counts, deduplicate identical accounts and preserve zero',async()=>{const {run}=setup();assert.equal(run("socialFollowerTotal([{status:'verified',platform:'X',url:'https://x.com/a',followers:100},{status:'verified',platform:'X',url:'https://x.com/a',followers:100},{status:'review',platform:'X',url:'https://x.com/b',followers:500},{status:'verified',platform:'YouTube',url:'https://youtube.com/@a',followers:0},{status:'verified',platform:'Instagram',followers:null}]).total"),100);assert.equal(run("socialFollowerTotal([{status:'verified',platform:'X',url:'https://x.com/a',followers:0}]).count"),1);assert.equal(run("socialFollowerFormat(236000)"),'23.6万');});

test('overview explicitly identifies delayed snapshots without treating them as current',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');
 run("state.modelMonitorStatus={checkedAt:'2000-01-01T00:00:00Z'};state.aihot.updatedAt='2000-01-01T00:00:00Z';state.aihot.checkedAt='';state.aihotDaily.fetchedAt='2000-01-01T00:00:00Z';state.juyaDaily.fetchedAt='2000-01-01T00:00:00Z';state.aihotDaily.title='2000-01-01';state.juyaDaily.title='2000-01-01';setView('overview');render()");
 assert.match(node('content').innerHTML,/同步延迟 · [^<]*模型信源[^<]*AIHOT 精选[^<]*AIHOT 日报[^<]*橘鸦早报/);
 run("var freshStamp=new Date().toISOString();state.modelMonitorStatus.checkedAt=freshStamp;state.modelReleaseData.updatedAt=freshStamp;state.aihot.updatedAt=freshStamp;state.aihotDaily.fetchedAt=freshStamp;state.juyaDaily.fetchedAt=freshStamp;state.aihotDaily.title=chinaDay(new Date());state.juyaDaily.title=chinaDay(new Date());render()");
 assert.doesNotMatch(node('content').innerHTML,/同步延迟 · /);
});

test('creator link reachability is independent of live snapshot state',()=>{
 const {run}=setup();
 const url='https://example.com/apply';
 run("state.creatorLinkStatus={results:[]}");
 assert.match(run("creatorReachability('"+url+"')"),/未检测/);
 for(const [status,label] of [['available','链接能打开'],['restricted','访问受限'],['missing','链接可能失效'],['server-error','服务器异常'],['unknown','无法确认'],['unexpected','未确认']]){
   run("state.creatorLinkStatus="+JSON.stringify({checkedAt:'2026-11-26T12:00:00Z',results:[{url,status}]}));
   const markup=run("creatorReachability('"+url+"#form')");
   assert.ok(markup.includes(label),status+' => '+markup);
   assert.ok(markup.includes('2026-11-26'));
 }
});
test('program page renders both pre-collection and post-collection link snapshots',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');
 run("setView('opportunities',{opportunityTab:'programs'});state.creatorLinkStatus={results:[]};render()");
 assert.match(node('content').innerHTML,/未检测/);
 run("state.creatorLinkStatus={checkedAt:'2026-11-26T12:00:00Z',results:creatorPrograms().map(p=>({url:p.url.split('#')[0],status:'available'}))};render()");
 assert.match(node('content').innerHTML,/链接能打开/);
 assert.doesNotMatch(node('content').innerHTML,/class="creator-link-health">未检测/);
});

test('official announcement route renders verified stages without raw discovery',async()=>{
 const {run,node,requested}=setup({query:'?view=today&status=announcements'});await run('loadData()');
 assert.ok(!requested.includes('model-updates.json'));assert.match(node('content').innerHTML,/模型动态/);assert.equal(run('state.releaseMode'),'confirmed');
 run("state.modelReleaseData.pending.push({official:true,title:'Raw official candidate',vendor:'Example',category:'video',url:'https://example.com/news',publishedAt:new Date().toISOString().slice(0,10)});state.modelReleaseData.verifiedStages.push({id:'test-stage',stage:'api-availability',stageDate:new Date().toISOString().slice(0,10),modelName:'Verified service stage',vendor:'Example',category:'video',url:'https://example.com/stage',verifiedAt:new Date().toISOString().slice(0,10)});render()");
 assert.match(node('content').innerHTML,/Verified service stage/);assert.doesNotMatch(node('content').innerHTML,/Raw official candidate/);
});

test('ranked MAGI-2 has the same model family and version IDs as its release',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');run("setView('rankings',{rankTab:'video'});state.rankSource='main';render()");
 const exists=run("(state.unifiedRankings.categories.find(c=>c.id==='video').primaryLeaderboards['image-to-video-audio'].rows||[]).some(r=>r.name==='MAGI-2')");
 if(exists)assert.match(node('content').innerHTML,/data-model-open="magi-2" data-model-version="magi-2"/);
 assert.equal(run("state.models.find(m=>m.id==='magi-2').versions.find(v=>v.id==='magi-2').releaseEvidence.chronicleTopicId"),'sandai');
});

test('daily edition freshness is based on Beijing publication window, not four-hour age',()=>{const {run}=setup();assert.equal(run("briefIssueStale({title:'2026-11-26',fetchedAt:'2026-11-26T00:10:00Z'},8,new Date('2026-11-26T12:00:00Z'))"),false);assert.equal(run("briefIssueStale({title:'2026-11-26',fetchedAt:'2026-11-27T00:04:00Z'},8,new Date('2026-11-27T00:06:00Z'))"),true);assert.equal(run("briefIssueStale({title:'2026-11-26',fetchedAt:'2026-11-26T02:10:00Z'},10,new Date('2026-11-27T01:00:00Z'))"),false);});

test('V3.4 grouped model library preserves flat view and family links',async()=>{
 const {run,node}=setup({query:'?view=models&category=video'});await run('loadAllForTests()');run("setView('models',{modelCategory:'video',modelGrouping:'vendor'})");
 assert.match(node('content').innerHTML,/model-table-grouped/);assert.match(node('content').innerHTML,/data-model-group=/);assert.match(node('content').innerHTML,/data-model-open="magi-2"/);
 run("state.modelGrouping='flat';render()");assert.doesNotMatch(node('content').innerHTML,/model-table-grouped|data-model-group=/);assert.match(node('content').innerHTML,/data-model-open="magi-2"/);
});
test('V3.4 chronology keeps evidence in default collapsed disclosure',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=openai'});await run('loadAllForTests()');run("setView('topics',{activeTopic:'openai'})");
 assert.match(node('content').innerHTML,/<details class="topic-event-disclosure"><summary/);assert.doesNotMatch(node('content').innerHTML,/<details class="topic-event-disclosure" open/);assert.match(node('content').innerHTML,/官方原文/);assert.match(node('content').innerHTML,/data-topic-events="expand"/);
});
test('history publication gate retains audited and proof-backed nodes, rejects unverified stages',()=>{
 const {run}=setup();const base={date:'2026-11-17',title:'Model A 发布',kind:'模型',url:'https://example.com/a'};
 const rows=[{...base,verificationStatus:'已确认'},{...base,title:'Introducing Model A',autoCollected:true},{...base,title:'Model A Preview',externalUnreviewed:true,verificationStatus:'已确认'},{...base,title:'Machine verified',autoCollected:true,verificationMethod:'automatic-dual-official',automaticReleaseEventId:'r1',corroboratingSources:[{url:'https://a.example/a'},{url:'https://b.example/a'}]},{...base,title:'Incomplete proof',autoCollected:true,verificationMethod:'automatic-dual-official',automaticReleaseEventId:'r2',corroboratingSources:[]}];
 const result=JSON.parse(run('JSON.stringify('+JSON.stringify(rows)+'.filter(publishedChronicleNode))'));assert.deepEqual(result.map(x=>x.title),['Model A 发布','Machine verified']);
 assert.equal(run('topicMilestoneCounts({milestones:'+JSON.stringify(rows)+'}).verified'),2);
});

test('V3.4 shared semantic icons and readable provider labels',()=>{
 const {run}=setup();assert.equal(run("rankProviderLabel('openai')"),'OpenAI');assert.equal(run("rankProviderLabel('unknown-provider')"),'unknown-provider');assert.match(run("icon('panel')"),/M9 3v18/);assert.match(run("icon('external')"),/stroke-width="1.75"/);
});
test('V3.4 each vendor has its own semantic table row group',async()=>{
 const {run,node}=setup({query:'?view=models&category=video'});await run('loadAllForTests()');run("setView('models',{modelCategory:'video',modelGrouping:'vendor'})");const markup=node('content').innerHTML;assert.ok((markup.match(/<tbody class="model-vendor-group">/g)||[]).length>1);assert.equal((markup.match(/<tbody class="model-vendor-group">/g)||[]).length,(markup.match(/scope="rowgroup"/g)||[]).length);
});

test('latest briefing date is shared across sources and fixed before search or categories',()=>{
 const {run}=setup({now:'2026-11-26T14:00:00+08:00'});run("state.aihotDaily={title:'AI 日报 2026-11-25',items:[{title:'昨日旧报道',category:'行业',url:'https://example.com/old'}]};state.juyaDaily={title:'AI 早报 2026-11-26',items:[{title:'今日新报道',category:'行业',url:'https://example.com/new'}]};state.aihot={items:[{selected:true,title:'旧精选',publishedAt:'2026-11-25T00:00:00Z'},{selected:true,title:'新精选',publishedAt:'2026-11-26T00:00:00Z'},{selected:true,title:'未注明日期精选'},{selected:false,title:'未选资讯',publishedAt:'2026-11-26T00:00:00Z'}]};");
 assert.equal(run('latestBriefingDay()'),'2026-11-26');const events=JSON.parse(run('JSON.stringify(combinedNews(latestBriefingDay()))'));assert.equal(events.length,2);assert.ok(events.every(e=>e.day==='2026-11-26'&&e.rows.every(r=>r.day==='2026-11-26')));assert.equal(run('latestDigest(state.aihotDaily,latestBriefingDay()).items.length'),0);assert.equal(run('latestSelectedNews(latestBriefingDay()).length'),1);run("state.query='昨日旧报道'");assert.equal(run('latestBriefingDay()'),'2026-11-26');assert.equal(run('combinedNews(latestBriefingDay()).filter(newsMatches).length'),0);
});

test('daily headline-only follow-ups render and link-only cards do not coalesce by placeholder',async()=>{
 const {run,node}=setup({query:'?view=feeds',now:'2026-12-13T18:00:00+08:00'});
 await run('loadAllForTests()');
 const title='来源平台展示链接但没有上游标题';const rows=[
  {title,contentStatus:'link-only',links:[{label:'资讯条目',url:'https://aihot.news/items/one'}]},
  {title,contentStatus:'link-only',links:[{label:'资讯条目',url:'https://aihot.news/items/two'}]},
  {title:'具有明确标题的快讯',contentStatus:'headline-only',category:'快讯',links:[{label:'资讯条目',url:'https://aihot.news/items/flash'}]}
 ];
 run("state.aihotDaily="+JSON.stringify({title:'AI 日报 2026-12-13',fetchedAt:'2026-12-13T00:17:00Z',items:rows})+";state.aihot.items=[];state.juyaDaily={items:[]};setView('feeds',{briefingTab:'aihot'});render()");
 assert.equal(run("combinedNews('2026-12-13').length"),3);
 assert.match(node('content').innerHTML,/具有明确标题的快讯/);
 assert.match(node('content').innerHTML,/href="https:\/\/aihot\.news\/items\/flash"/);
});

test('model dynamics merges reading while keeping service stages out of formal counts',async()=>{const {run,node}=setup();await run('loadAllForTests()');assert.doesNotMatch(node('content').innerHTML,/overview-stage-count|overview-count-track/);run("setView('today',{releaseMode:'confirmed',releaseCategory:'all',releaseWindow:'30'})");assert.match(node('content').innerHTML,/模型动态/);assert.doesNotMatch(node('content').innerHTML,/data-release-mode="announcements"/);if(run("(state.modelReleaseData.verifiedStages||[]).some(x=>withinDays(x.stageDate,30,new Date()))"))assert.match(node('content').innerHTML,/已上线|公开预览/);});

test('reviewed announcements do not masquerade as availability in either release sort', async()=>{
 const {run,node}=setup({query:'?view=today&category=llm',now:'2026-12-16T04:00:00Z'});
 await run('loadAllForTests()');
 run("state.modelReleaseData.verifiedStages.push({modelName:'Example Announced Model', vendor:'Example', stage:'announcement', stageDate:'2026-12-16',category:'llm',url:'https://example.org/official', sourceName:'官方公告'});render()");
 for(const sort of ['date','priority']){
  run("state.releaseSort="+JSON.stringify(sort)+";render()");
  const card=node('content').innerHTML.split('<article class="release-card">').find(s=>s.includes('Example Announced Model')).split('</article>')[0];
  assert.match(card,/已官宣/);
  assert.match(card,/开放范围未确认/);
  assert.doesNotMatch(card,/服务上线|正式发布/);
 }
 assert.equal(run("state.modelReleases.some(r=>r.modelName==='Example Announced Model')"),false);
});

test('V3.5 model library defaults to strict latest dated family order and unknowns last',async()=>{
 const {run,node}=setup({query:'?view=models&category=video'});await run('loadAllForTests()');
 assert.equal(run('state.modelSort'),'recent');assert.equal(run('state.modelGrouping'),'flat');
 const ids=Array.from(node('content').innerHTML.matchAll(/class="model-row-open" data-model-open="([^"]+)"/g),m=>m[1]);
 const dates=JSON.parse(run('JSON.stringify('+JSON.stringify(ids)+'.map(id=>{const v=latestDatedVersion(libraryModels().find(m=>m.id===id));return v?v.releaseDate:""}))'));
 assert.ok(dates.length>1);assert.deepEqual(dates,dates.slice().sort().reverse());
});
test('V3.5 identical news summaries are displayed only once while distinct text remains',()=>{
 const {run}=setup();assert.deepEqual(JSON.parse(run('JSON.stringify((()=>{const seen=new Set();return [uniqueNewsSummary("A  summary",seen),uniqueNewsSummary("A summary",seen),uniqueNewsSummary("Another summary",seen)]})())')),['<p class="briefing-quote">A  summary</p>','','<p class="briefing-quote">Another summary</p>']);
});

test('V3.6 audio leaves are mutually exclusive and overview only counts formal releases',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');
 assert.deepEqual(JSON.parse(run('JSON.stringify(MODEL_TABS.map(x=>x[0]))')),['video','image','llm','audio']);
 for(const src of ['libraryModels()','state.modelReleases','(state.modelReleaseData||{}).verifiedStages||[]']){
  const p=JSON.parse(run('JSON.stringify((()=>{const a='+src+';return {total:a.filter(x=>categoryFilter(x,"audio")).length,parts:["music","speech","audio-other"].map(c=>a.filter(x=>categoryFilter(x,c)).length)}})())'));
  assert.equal(p.total,p.parts.reduce((a,b)=>a+b,0));
 }
 assert.equal(run('audioLeaf({category:"audio",audioSubtype:"语音识别 ASR"})'),'speech');assert.equal(run('audioLeaf({category:"audio",audioSubtype:"实时语音交互"})'),'audio-other');
 run("setView('overview')");assert.equal((node('content').innerHTML.match(/class="overview-category(?: zero)?"/g)||[]).length,4);
 for(const mode of ['confirmed','pending','announcements'])for(const c of ['all','video','image','llm','audio','music','speech','audio-other']){
  run("setView('today',{releaseMode:"+JSON.stringify(mode)+",releaseCategory:"+JSON.stringify(c)+"})");assert.doesNotMatch(node('content').innerHTML,/\+\s*\d+\s*上线/);
  assert.doesNotMatch(node('content').innerHTML,/data-release-mode="announcements"/);
 }
});

test('expired snapshot is a legitimate empty release window, not a broken page',async()=>{
 const {run,node}=setup({now:snapshotTime+60*86400000});await run('loadAllForTests()');
 run("setView('today',{releaseMode:'confirmed',releaseWindow:'30',releaseCategory:'all'})");
 assert.doesNotMatch(node('content').innerHTML,/class="release-main"/);
 assert.match(node('content').innerHTML,/最近 30 天没有符合当前筛选的已核实模型动态/);
 run("setView('overview')");
 assert.equal(run('overviewSummary(new Date()).confirmed.length'),0);
 assert.match(node('content').innerHTML,/同步延迟/);
});

test('a failed model source attempt does not make an old successful read current',async()=>{
 const {run,node}=setup();await run('loadAllForTests()');
 run("state.modelMonitorStatus={checkedAt:new Date().toISOString(),lastSuccessfulCheckAt:'2000-01-01T00:00:00Z',successSources:0,failedSources:38,totalSources:38,sources:[]};setView('overview');render()");
 assert.equal(run('modelSuccessStamp(state.modelMonitorStatus)'),'2000-01-01T00:00:00Z');
 assert.match(node('content').innerHTML,/同步延迟 · [^<]*模型信源/);
 assert.match(node('content').innerHTML,/38 个采集异常/);
});


test('AIHOT unchanged content keeps download date but uses successful validation for freshness',()=>{
 const {run}=setup();
 run("state.aihot.updatedAt='2026-11-27T00:00:00Z';state.aihot.checkedAt='2026-11-27T02:00:00Z'");
 assert.equal(run('selectedValidationStamp()'),'2026-11-27T02:00:00Z');
 assert.equal(run('state.aihot.updatedAt'),'2026-11-27T00:00:00Z');
 run("state.aihot.checkedAt='2026-11-26T00:00:00Z'");
 assert.equal(run('selectedValidationStamp()'),'2026-11-27T00:00:00Z');
 run("state.aihot.checkedAt='invalid'");
 assert.equal(run('selectedValidationStamp()'),'2026-11-27T00:00:00Z');
});

// The retired broad-news snapshot must not affect current briefing availability.
test('briefings load only the three current snapshots and never request retired news',async()=>{
 const {run,node,requested}=setup({query:'?view=feeds&briefing=combined',fail:['news-today.json']});
 await run('loadData()');
 assert.deepEqual([...requested].sort(),['aihot-daily.json','aihot-items.json','juya-daily.json']);
 assert.doesNotMatch(node('content').innerHTML,/部分数据未加载/);
 assert.equal(run("Object.prototype.hasOwnProperty.call(dataFiles,'news')"),false);
 run("state.briefingTab='selected';render()");
 assert.match(node('content').innerHTML,/AIHOT 精选/);
 await run('ensureSearchData()');
 assert.ok(!requested.includes('news-today.json'));
});

test('overview release links use exact IDs, preserve grouped family and lazy loading',async()=>{
 const {run,node,requested}=setup();await run('loadData()');
 assert.equal(requested.length,6);
 assert.ok(!requested.includes('models.json'));
 run("state.modelReleaseData={items:[],pending:[],windowEnd:chinaDay(new Date())};state.modelReleases=[{id:'one',modelFamilyId:'seedance',modelVersionId:'seedance-2-0',modelName:'Seedance 2.0',category:'video',vendor:'ByteDance',publishedAt:chinaDay(new Date()),url:'https://example.com/release'}];render()");
 assert.match(node('content').innerHTML,/data-model-open="seedance" data-model-version="seedance-2-0"/);
 assert.match(node('content').innerHTML,/href="https:\/\/example.com\/release"/);
 run("openModelDetails('seedance','seedance-2-0')");await run('ensureViewData()');
 assert.match(node('content').innerHTML,/model-detail-version-selected" data-version-id="seedance-2-0"/);
 run('closeModelDetails()');assert.equal(run('state.view'),'overview');
 run("state.modelReleases=[{id:'a',modelFamilyId:'seedance',modelVersionId:'v1',modelName:'A',category:'video',vendor:'ByteDance',publishedAt:chinaDay(new Date()),evidenceType:'official-release',url:'https://example.com/blog/group'},{id:'b',modelFamilyId:'seedance',modelVersionId:'v2',modelName:'B',category:'video',vendor:'ByteDance',publishedAt:chinaDay(new Date()),evidenceType:'official-release',url:'https://example.com/blog/group'}];render()");
 assert.match(node('content').innerHTML,/data-model-open="seedance" aria-label="查看 A \/ B 家族详情"/);
 assert.doesNotMatch(node('content').innerHTML,/data-model-version="v[12]"/);
 run("state.modelReleases=[{id:'unknown',modelFamilyId:'bad id',modelVersionId:'v1',modelName:'Unknown',category:'video',vendor:'Unknown',publishedAt:chinaDay(new Date()),url:'https://example.com/unknown'}];render()");
 assert.doesNotMatch(node('content').innerHTML,/data-model-open="bad id"|aria-label="查看 Unknown/);
 assert.match(node('content').innerHTML,/href="https:\/\/example.com\/unknown"/);
});

test('release detail target is shared and never chooses a grouped first version',async()=>{
 const {run,node}=setup({query:'?view=today&status=confirmed'});await run('loadData()');
 const rows=[{id:'a',modelFamilyId:'seedance',modelVersionId:'v1',modelName:'A',category:'video',vendor:'ByteDance',evidenceType:'official-release',url:'https://example.com/blog/group'},{id:'b',modelFamilyId:'seedance',modelVersionId:'v2',modelName:'B',category:'video',vendor:'ByteDance',evidenceType:'official-release',url:'https://example.com/blog/group'}];
 run("state.modelReleases="+JSON.stringify(rows)+".map(x=>({...x,publishedAt:chinaDay(new Date())}));render()");
 assert.match(node('content').innerHTML,/class="text-link release-model-link" data-model-open="seedance">查看模型家族/);
 assert.match(node('content').innerHTML,/data-model-open="seedance" data-model-version="v1">型号详情/);
 assert.match(node('content').innerHTML,/data-model-open="seedance" data-model-version="v2">型号详情/);
 assert.match(node('content').innerHTML,/href="https:\/\/example.com\/blog\/group"/);
 run("state.modelReleases=state.modelReleases.slice(0,1);render()");
 assert.match(node('content').innerHTML,/class="text-link release-model-link" data-model-open="seedance" data-model-version="v1">查看模型版本/);
 assert.equal(run("releaseDetailTarget({modelFamilyId:'seedance',modelVersionId:'bad id'})"),null);
 assert.equal(run("releaseDetailTarget({modelFamilyId:'seedance',versions:[{modelFamilyId:'other',modelVersionId:'v1'}]})"),null);
 assert.equal(run("releaseDetailTarget({modelFamilyId:'seedance',versions:[]})"),null);
});

test('competitor and model intelligence separates publisher from platform integration and deduplicates exact originals',async()=>{
 const {run,node,requested}=setup({query:'?view=feeds&briefing=competitors',now:'2026-11-28T00:00:00+08:00'});await run('loadData()');
 assert.ok(requested.includes('aipick-data.json'));
 run("state.aihot.items=[{title:'LibTV 上架 MAGI-2',publishedAt:'2026-11-27T05:00:00Z',category:'ai-products',links:{original:'https://x.com/libtv/status/123'}}];state.aipick={items:[{title:'LibTV 上架 MAGI-2',publishedAt:'2026-11-27T05:00:00Z',category:'ai-products',links:{original:'https://twitter.com/libtv/status/123?utm_source=foo'}},{title:'Sand.ai发布MAGI-2',publishedAt:'2026-11-27T05:00:00Z',category:'ai-models',links:{original:'https://sand.ai/blog/magi-2'}}]};render()");
 assert.doesNotMatch(node('content').innerHTML,/LibTV 上架 MAGI-2/);assert.doesNotMatch(node('content').innerHTML,/Sand.ai发布MAGI-2/);
 assert.match(node('content').innerHTML,/条已核实原文/);assert.doesNotMatch(node('content').innerHTML,/libtv\/status\/123/i);
 run("state.briefingTab='vendors';render()");assert.match(node('content').innerHTML,/Sand.ai发布MAGI-2/);assert.doesNotMatch(node('content').innerHTML,/LibTV 上架 MAGI-2/);
});
test('hot view preserves original source rank and excludes stale observations',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=hot',now:'2026-11-28T00:00:00+08:00'});await run('loadData()');
 run("state.aipick={fetchedAt:'2026-11-27T12:00:00Z',hotTopics:[{rank:3,title:'Higgsfield 接入模型',latestAt:'2026-11-27T10:00:00Z',participantCount:6,sourceCount:5,sourceNames:['X · official','抖音'],links:{story:'https://aipick.news/story/demo'}},{rank:1,title:'旧热点',latestAt:'2026-11-20T00:00:00Z'}]};render()");
 assert.match(node('content').innerHTML,/原榜 3 · 6 位参与者 · 5 个来源/);assert.match(node('content').innerHTML,/报道合集/);assert.doesNotMatch(node('content').innerHTML,/旧热点/);assert.match(node('content').innerHTML,/AIHOT 原榜/);
});

test('official competitor changelog is distinct from model release and ignores other brand filter',async()=>{
 const {run,node,requested}=setup({query:'?view=feeds&briefing=competitors',now:'2026-11-28T00:00:00+08:00'});await run('loadData()');assert.ok(requested.includes('app-updates.json'));
 run("state.appUpdates={sources:[{id:'higgsfield-changelog',lastSuccessAt:'2026-11-27T12:00:00Z'}],events:[{sourceId:'higgsfield-changelog',claimType:'first-party-product-changelog',featureName:'Higgsfield Mangaka',publisherCalendarDay:'2026-11-26',updateType:'product-release',productArea:'Image Tools',sourceUrl:'https://higgsfield.ai/creator-hub/changelog'}]};render()");
 assert.match(node('content').innerHTML,/Higgsfield Mangaka/);assert.match(node('content').innerHTML,/2026-11-26 · 产品发布/);
 run("creatorBrand='LibTV';render()");assert.doesNotMatch(node('content').innerHTML,/Higgsfield Mangaka/);
});

test('competitor first-party views separate dated providers and expose stale source dates',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=competitors',now:'2026-11-28T00:00:00+08:00'});await run('loadData()');
 run("state.appUpdates={sources:[{id:'flova-changelog',vendor:'Flova',role:'competitor',url:'https://www.flova.ai/en/docs/changelog/',lastSuccessAt:'2026-11-27T12:00:00Z'},{id:'tapnow-changelog',vendor:'TapNow',role:'competitor',url:'https://docs.tapnow.ai/en/docs/changelog',lastSuccessAt:'2026-11-27T12:00:00Z'},{id:'libtv-entry',vendor:'LibTV',role:'competitor',status:'navigation-only',url:'https://www.liblib.tv/show'}],events:[{sourceId:'flova-changelog',claimType:'first-party-product-changelog',featureName:'Audio separation',publisherCalendarDay:'2026-11-24',sourceUrl:'https://www.flova.ai/en/docs/changelog/'},{sourceId:'tapnow-changelog',claimType:'first-party-product-changelog',featureName:'Old relight',publisherCalendarDay:'2026-10-13',sourceUrl:'https://docs.tapnow.ai/en/docs/changelog'}]};render()");
 assert.match(node('content').innerHTML,/Audio separation/);assert.match(node('content').innerHTML,/超过30天/);assert.match(node('content').innerHTML,/正文未读/);assert.doesNotMatch(node('content').innerHTML,/Old relight/);
 run("creatorBrand='Flova';render()");assert.match(node('content').innerHTML,/Audio separation/);assert.doesNotMatch(node('content').innerHTML,/TapNow · 官方功能与模型接入/);
});

test('personal reader uses targeted all-mode direct requests and independent cooldown without local server',async()=>{
 const {run,node,ctx}=setup({query:'?view=feeds&briefing=competitors',now:'2026-11-28T00:00:00+08:00'});await run('loadData()');
 assert.match(node('content').innerHTML,/个人阅读 · 双源最新精选/);
 const calls=[];ctx.mockRequest=async(url,options)=>{
  calls.push({url,options});
  if(url.startsWith('https://aipick.news'))return {ok:false,status:429,headers:{get:()=> '3600'}};
  return {ok:true,status:200,headers:{get:()=> 'etag'},text:async()=>JSON.stringify({items:[{title:'Higgsfield 新功能',links:{original:'https://higgsfield.ai/blog/demo'},publishedAt:'2026-11-27T08:00:00Z'}]})};
 };
 const result=JSON.parse(await run("readCreatorSources('competitors','Higgsfield',mockRequest).then(JSON.stringify)"));
 assert.equal(calls.length,2);assert.ok(calls.every(x=>x.url.includes('mode=all')&&x.url.includes('q=Higgsfield')&&x.options.credentials==='omit'));
 assert.equal(result.sources.AIHOT.data.items.length,1);assert.match(result.sources.AIPick.error,/429/);
 await run("readCreatorSources('competitors','Higgsfield',mockRequest)");assert.equal(calls.length,2);
});

test('platform adoption phrased model-first is recognized without confusing the publisher',()=>{
 const {run}=setup();
 assert.equal(run("creatorIntegrationTarget('MAGI-2 视频模型上线 LibTV','LibTV')"),true);
 assert.equal(run("creatorIntegrationTarget('MAGI-2 视频模型上线 LibTVextra','LibTV')"),false);
 assert.equal(run("creatorIntegrationTarget('Sand.ai 发布 MAGI-2，LibTV 用户讨论','LibTV')"),false);
});

test('creator rows retain WeChat originals and distinguish story from representative original',()=>{
 const {run}=setup({now:'2026-11-28T00:00:00+08:00'});
 const rows=JSON.parse(run("JSON.stringify(creatorRows([{name:'AIPick',items:[{title:'Higgsfield 新功能',publishedAt:null,discoveredAt:'2026-11-27T06:00:00Z',links:{original:'http://mp.weixin.qq.com/s?mid=123&idx=1'}},{title:'Higgsfield 新功能',publishedAt:'2026-11-27T06:00:00Z',links:{original:'https://mp.weixin.qq.com/s?idx=1&mid=123'}},{title:'Higgsfield 热点合集',latestAt:'2026-11-27T07:00:00Z',links:{original:'https://mp.weixin.qq.com/s?mid=123&idx=1',story:'https://aipick.news/story/demo'}},{title:'不安全原文',publishedAt:'2026-11-27T07:00:00Z',links:{original:'http://example.org/article'}}]}],Date.now()))"));
 assert.equal(rows.length,2);
 assert.equal(rows.filter(x=>x.story).length,1);
 assert.equal(rows.filter(x=>!x.story).length,1);
 assert.equal(run("creatorOriginalUrl('http://mp.weixin.qq.com/s?mid=123')"),'https://mp.weixin.qq.com/s?mid=123');
 assert.equal(run("creatorOriginalUrl('http://mp.weixin.qq.com.evil.org/s?mid=123')"),'');
 assert.equal(run("creatorOriginalUrl('https://user:pass@mp.weixin.qq.com/s')"),'');
});

test('platform coverage displays measured originals, hot mentions and unexecuted queries separately',async()=>{
 const {run,node,requested}=setup({query:'?view=feeds&briefing=vendors',now:'2026-11-28T00:00:00+08:00'});await run('loadData()');
 assert.ok(requested.includes('app-updates.json'));
 run("state.appUpdates={platformCoverage:{platforms:[{id:'x',label:'X',role:'social',originalCount:3,providers:['AIHOT'],status:'original-observed'},{id:'instagram',label:'Instagram',role:'social',originalCount:0,hotSourceMentionCount:1,status:'hot-mention-only'},{id:'reddit',label:'Reddit',role:'social',originalCount:0,status:'not-observed'}]},targetedDiscovery:{queries:[{label:'MiniMax',provider:'AIPick'},{label:'MiniMax',provider:'AIHOT',lastAttemptAt:'2026-11-27T12:00:00Z',counts:{items:0}}]}};render()");
 assert.match(node('content').innerHTML,/社媒 1\/3/);
 assert.match(node('content').innerHTML,/仅热点来源提及/);
 assert.match(node('content').innerHTML,/样本未覆盖/);
 assert.match(node('content').innerHTML,/尚未执行/);
 assert.match(node('content').innerHTML,/0 条检索结果/);
 assert.equal(run("creatorBrandMatch('Seedance 2.5 上线 LibTV','vendors','Seedance')"),false);
 assert.equal(run("creatorBrandMatch('Creatify Aurora 2.0 上线 ElevenCreative','vendors','ElevenCreative')"),true);
 assert.equal(run("creatorBrandMatch('MAGI-2 视频模型上线 LibTV','competitors','LibTV')"),true);
});


test('recent release view defaults to seven days in reverse publication order',async()=>{
 const {run}=setup({query:'?view=today'});await run('loadAllForTests()');assert.equal(run('state.releaseWindow'),'14');assert.equal(run('state.releaseSort'),'date');
});

 test('product updates use publisher dates instead of fresh observation clocks and preserve provider links',async()=>{const {run,node}=setup({query:'?view=today&status=apps&days=7',now:'2026-11-28T12:00:00+08:00'});await run('loadAllForTests()');run(`state.appUpdates={events:[{featureName:'Old imported feature',publisherCalendarDay:'2026-11-01',claimType:'first-party-product-changelog',observedAt:'2026-11-28T00:00:00Z',sourceUrl:'https://example.com/old'},{featureName:'Newer publisher feature',publisherCalendarDay:'2026-11-27',claimType:'first-party-product-changelog',observedAt:'2026-11-27T00:00:00Z',sourceUrl:'https://example.com/new'},{featureName:'Earlier publisher feature',publisherCalendarDay:'2026-11-24',claimType:'first-party-product-changelog',observedAt:'2026-11-28T01:00:00Z',sourceUrl:'https://example.com/earlier'},{modelName:'Undated visible model',observedAt:'2026-11-28T00:00:00Z',sourceUrl:'https://example.com/model'}],targetedDiscovery:{queries:[{label:'Higgsfield',term:'Higgsfield',provider:'AIHOT'},{label:'Higgsfield',term:'Higgsfield',provider:'AIPick'}]}};render()`);let out=node('content').innerHTML;assert.doesNotMatch(out,/Old imported feature/);assert.ok(out.indexOf('Newer publisher feature')<out.indexOf('Earlier publisher feature'));assert.match(out,/日期待确认的近期自动观察/);assert.match(out,/观察时间 · 非发布日期/);assert.match(out,/https:\/\/aihot\.news\/api\/v1\/items[^"]*q=Higgsfield[^"]*"[^>]*>Higgsfield · AIHOT/);assert.match(out,/https:\/\/aipick\.news\/api\/v1\/items[^"]*q=Higgsfield[^"]*"[^>]*>Higgsfield · AIPick/);run("state.releaseWindow='30';render()");assert.match(node('content').innerHTML,/Old imported feature/);});

test('creation tools page no longer offers the open source radar tab',async()=>{
 const {run,node}=setup({query:'?view=platforms&category=opensource'});await run('loadData()');run('render()');
 const out=node('content').innerHTML;assert.doesNotMatch(out,/开源创新雷达|data-platform-cat="opensource"/);assert.equal(run('state.platformCategory'),'video');
});

test('innovation page reads existing snapshots lazily and separates facts, themes and proposals',async()=>{
 const {run,node,requested}=setup({query:'?view=feeds&briefing=innovation',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 assert.equal(run('state.briefingTab'),'innovation');
 for(const file of ['model-releases-30d.json','app-updates.json','aipick-data.json','awesome-repos.json'])assert.ok(requested.includes(file),file);
 run("state.modelReleases=[{modelName:'Test AV',summary:'原生音视频生成',category:'video',modelFamilyId:'av',modelVersionId:'v1',verifiedAt:'2026-11-27',evidenceType:'official',publishedAt:'2026-11-27',url:'https://example.org/model'},{modelName:'Pending camera',summary:'镜头预演',category:'video',publishedAt:'2026-11-27',url:'https://example.org/pending'}];state.appUpdates={sources:[{id:'flova',role:'competitor',vendor:'Flova'}],events:[{sourceId:'flova',claimType:'first-party-product-changelog',featureName:'Audio processing and track separation',publisherCalendarDay:'2026-11-24',sourceUrl:'https://example.org/log'},{sourceId:'flova',claimType:'first-party-product-changelog',featureName:'Old storyboard',publisherCalendarDay:'2026-11-01',observedAt:'2026-11-28',sourceUrl:'https://example.org/old'}]};state.aihot.items=[];state.aipick={items:[{title:'音轨分离案例',selected:true,category:'tip',publishedAt:'2026-11-27T02:00:00Z',links:{original:'https://example.org/case'}},{title:'未选中的漫画',selected:false,category:'tip',publishedAt:'2026-11-27',links:{original:'https://example.org/unselected'}}]};state.repoRadar={items:[{repo:'maker/audio',name:'Audio separation',url:'https://github.com/maker/audio',research:{review:'readme-reviewed',idea:'音轨分离',caution:'许可待查'}},{repo:'maker/unsafe',name:'Audio separation unsafe',url:'https://github.com.evil.org/maker/unsafe',research:{review:'readme-reviewed'}},{repo:'maker/old-previs',name:'白模预演',url:'https://github.com/maker/old-previs',research:{review:'readme-reviewed'}}]};render()");
 const out=node('content').innerHTML;
 assert.match(out,/影视声音工作台/);assert.match(out,/产品机会假设/);assert.match(out,/已核实模型发布/);assert.match(out,/官方产品日志/);assert.match(out,/创作者精选线索/);assert.match(out,/README 已阅读/);
 assert.match(out,/https:\/\/example.org\/model/);assert.match(out,/https:\/\/example.org\/log/);
 assert.doesNotMatch(out,/Pending camera|Old storyboard|未选中的漫画|unsafe|白模导演与镜头预演/);
 run("state.query='does-not-exist';render()");assert.match(node('content').innerHTML,/暂无符合规则/);
});
test('innovation opportunities do not alter overview loading or promote missing dates and repository-only context',async()=>{
 const {run,requested}=setup();await run('loadData()');assert.equal(requested.length,6);
 const rows=run("innovationOpportunityRows({releases:[],app:{events:[]},batches:[{name:'AIHOT',items:[{title:'角色一致性',selected:true,category:'tip',discoveredAt:'2026-11-28',links:{original:'https://example.org/undated'}}]}],repos:{items:[{repo:'maker/whitebox',name:'白模预演',url:'https://github.com/maker/whitebox',research:{review:'readme-reviewed'}}]}},Date.now()).length");
 assert.equal(rows,0);
});

test('innovation exploration preserves new product shapes outside fixed themes and exact model adoption candidates',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const result=JSON.parse(run("JSON.stringify(innovationExplorationRows({releases:[{modelName:'MAGI-2',summary:'原生音视频生成',category:'video',modelFamilyId:'magi',modelVersionId:'magi-2',verifiedAt:'2026-11-24',evidenceType:'official',publishedAt:'2026-11-24',url:'https://example.org/magi'},{modelName:'MAGI-20',category:'video',modelFamilyId:'magi',modelVersionId:'magi-20',verifiedAt:'2026-11-24',evidenceType:'official',publishedAt:'2026-11-24',url:'https://example.org/magi20'}],app:{sources:[{id:'hf',role:'competitor',vendor:'Higgsfield'}],events:[{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'Property Studio',updateType:'product-release',publisherCalendarDay:'2026-11-27',sourceUrl:'https://example.org/property'},{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'MAGI-2',updateType:'model-integration',publisherCalendarDay:'2026-11-24',sourceUrl:'https://example.org/integration'},{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'MAGI-20 Lite',updateType:'model-integration',publisherCalendarDay:'2026-11-27',sourceUrl:'https://example.org/lite'}]}},Date.now()))"));
 assert.ok(result.some(r=>r.signal.title==='Property Studio'));
 assert.equal(result.find(r=>r.signal.url.endsWith('/integration')).related.modelVersionId,'magi-2');
 assert.equal(result.find(r=>r.signal.url.endsWith('/lite')).related,null);
});

test('competitor feature matrix keeps official observations separate from dated logs and never infers missing support',async()=>{
 const {run,node,requested}=setup({query:'?view=feeds&briefing=matrix',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 assert.ok(requested.includes('app-updates.json'));assert.ok(!requested.includes('models.json'));
 run("state.appUpdates={sources:[{id:'hf',vendor:'Higgsfield',role:'competitor'}],events:[{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'MAGI-2',updateType:'model-integration',publisherCalendarDay:'2026-11-24',sourceUrl:'https://example.org/model'},{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'Editing Room',updateType:'product-release',publisherCalendarDay:'2026-11-20',sourceUrl:'https://example.org/edit'},{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'Black Friday credits',publisherCalendarDay:'2026-11-25',sourceUrl:'https://example.org/promo'},{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'Old storyboard',publisherCalendarDay:'2026-10-01',sourceUrl:'https://example.org/old'}]};render()");
 const out=node('content').innerHTML;assert.match(out,/Mangaka/);assert.match(out,/LibTV 3D-BOX/);assert.match(out,/官网观察/);assert.match(out,/官方日志/);assert.match(out,/当前未观察/);assert.match(out,/MAGI-2/);assert.doesNotMatch(out,/Black Friday credits|Old storyboard/);
 const matrix=JSON.parse(run("JSON.stringify(competitorMatrixRows(state.appUpdates,Date.now(),competitorMatrixReviewed))"));
 assert.deepEqual(matrix.find(x=>x.name==='MAGI-2').dimensions,['integration']);assert.equal(matrix.find(x=>x.name==='LibTV 3D-BOX').day,null);
});
test('overview prioritizes core product reporting without promoting promotions or dropping other news',()=>{
 const {run}=setup();
 const result=JSON.parse(run("JSON.stringify(prioritizeProductNews([{title:'普通行业新闻',category:'行业'},{title:'Higgsfield Black Friday discount',category:'产品'},{title:'LibTV 新画布节点',category:'产品'},{title:'其他工具更新',category:'产品'}]).map(x=>x.title))"));
 assert.deepEqual(result,['LibTV 新画布节点','普通行业新闻','Higgsfield Black Friday discount','其他工具更新']);
});

test('model capability research uses official evidence, preserves unknowns and retains creative LLMs',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const model=(name,category,summary)=>({modelName:name,modelFamilyId:name,modelVersionId:name+'-v1',vendor:'test',category,summary,publishedAt:'2026-11-24',verifiedAt:'2026-11-26',evidenceType:'official-release',url:'https://example.org/model'});
 const magi=model('MAGI-2','video','支持原生音视频生成，最高 1080p、30 秒。官方称权重后续开源。');
 const ling=model('Ling-3.2-air','llm','原生多模态语言模型，支持图片和视频理解。');
 const control=model('Test Camera','video','官方提及 4K、白模参考、3D 运镜与低成本模式。');
 const profile=m=>JSON.parse(run('JSON.stringify(modelCapabilityReview('+JSON.stringify(m)+'))'));
 assert.deepEqual(profile(magi).axes.map(a=>a.id),['resolution','duration','audio']);
 assert.deepEqual(profile(control).axes.map(a=>a.id),['resolution','control','economy']);
 assert.deepEqual(profile(ling).axes.map(a=>a.id),['agent']);
 assert.equal(profile({...magi,evidenceType:'external-report'}),null);
 assert.match(run('modelCapabilityReviewMarkup('+JSON.stringify(magi)+')'),/未取得实际数据前不判断便宜程度/);
 assert.match(run('modelCapabilityReviewMarkup('+JSON.stringify(ling)+')'),/不把视频理解等同于剪辑能力/);
 const rows=JSON.parse(run('JSON.stringify(innovationExplorationRows('+JSON.stringify({releases:[ling,model('General code','llm','面向软件工程任务的编码语言模型。')],app:{},batches:[]})+',Date.now()))'));
 assert.deepEqual(rows.map(r=>r.signal.title).sort(),['General code','Ling-3.2-air']);
});

test('public feature baseline is matrix context and only later deltas enter innovation observations',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=innovation',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 run("state.appUpdates={sources:[{id:'libtv-home',vendor:'LibTV',role:'competitor',type:'product-surface',entries:{a:{featureName:'新画布节点',claimType:'first-party-product-surface',visibleInLatestRead:true,lastObservedAt:'2026-11-28T02:00:00Z',featureUrl:'https://www.liblib.tv/'}}}],events:[{sourceId:'libtv-home',kind:'baseline-product-surface',claimType:'first-party-product-surface',featureName:'初始基线功能',observedAt:'2026-11-28T02:00:00Z',sourceUrl:'https://www.liblib.tv/'},{sourceId:'libtv-home',kind:'new-product-surface',claimType:'first-party-product-surface',featureName:'新发现入口',observedAt:'2026-11-28T02:00:00Z',sourceUrl:'https://www.liblib.tv/'}]};render()");
 assert.match(node('content').innerHTML,/新发现入口/);assert.doesNotMatch(node('content').innerHTML,/初始基线功能/);
 const rows=JSON.parse(run("JSON.stringify(competitorMatrixRows(state.appUpdates,Date.now(),[]))"));
 assert.equal(rows[0].day,null);assert.equal(rows[0].kind,'官网自动观察');
 const plan=JSON.parse(run("JSON.stringify(innovationModelTestPlan({type:'model',category:'video'}))"));assert.equal(plan.status,'待实测');assert.equal(plan.steps.length,3);
 const impl=JSON.parse(run("JSON.stringify(innovationImplementationPlan({id:'sound',references:[]}))"));assert.equal(impl.steps.length,3);assert.match(impl.status,/未运行/);
});

test('competitor matrix covers whole product, including unfamiliar feature shapes',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const rows=JSON.parse(run("JSON.stringify(competitorMatrixRows({sources:[{id:'lib',vendor:'LibTV',role:'competitor',type:'product-surface',entries:{a:{featureName:'新增资产共享功能',claimType:'first-party-product-surface',visibleInLatestRead:true,lastObservedAt:'2026-11-28T02:00:00Z',featureUrl:'https://www.liblib.tv/'},b:{featureName:'插件系统升级',claimType:'first-party-product-surface',visibleInLatestRead:true,lastObservedAt:'2026-11-28T02:00:00Z',featureUrl:'https://www.liblib.tv/'},c:{featureName:'MAGI-2独家首发',claimType:'first-party-product-surface',visibleInLatestRead:true,lastObservedAt:'2026-11-28T02:00:00Z',featureUrl:'https://www.liblib.tv/'},d:{featureName:'全新光谱实验室',claimType:'first-party-product-surface',visibleInLatestRead:true,lastObservedAt:'2026-11-28T02:00:00Z',featureUrl:'https://www.liblib.tv/'}}}]},Date.now(),[]))"));
 assert.ok(rows.find(x=>x.name==='新增资产共享功能').dimensions.includes('asset'));
 assert.ok(rows.find(x=>x.name==='插件系统升级').dimensions.includes('plugin'));
 assert.deepEqual(rows.find(x=>x.name==='MAGI-2独家首发').dimensions,['integration']);
 assert.deepEqual(rows.find(x=>x.name==='全新光谱实验室').dimensions,['other']);
});

test('matrix groups duplicate surface observations while retaining distinct evidence and dated history',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const rows=JSON.parse(run("JSON.stringify(competitorMatrixRows({sources:[{id:'hf',vendor:'Higgsfield',role:'competitor',type:'product-surface',entries:{a:{featureName:'Canvas',claimType:'first-party-product-surface',visibleInLatestRead:true,lastObservedAt:'2026-11-28T02:00:00Z',featureUrl:'https://higgsfield.ai/canvas'}}}],events:[{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'Canvas',publisherCalendarDay:'2026-11-24',sourceUrl:'https://higgsfield.ai/changelog'}]},Date.now(),[{brand:'Higgsfield',name:'Canvas',dimensions:['canvas','project'],url:'https://higgsfield.ai/blog/canvas',reviewedOn:'2026-11-28'}]))"));
 assert.equal(rows.length,2);
 const surface=rows.find(x=>x.day===null);assert.deepEqual(surface.dimensions,['canvas','project']);assert.equal(surface.alternates[0].url,'https://higgsfield.ai/blog/canvas');assert.equal(surface.kind,'官网自动观察');
});
test('homepage excludes explicit promotional headlines without deleting briefing records',()=>{
 const {run}=setup();
 const rows=JSON.parse(run("JSON.stringify(overviewProductNews([{title:'阶跃星辰：免费赠送 3 个月 Step Plan Pro',category:'其他'},{title:'硅基流动限免上线模型',category:'其他'},{title:'LibTV 新画布节点',category:'产品'},{title:'其他开源工具更新',category:'产品'}]).map(x=>x.title))"));
 assert.deepEqual(rows,['LibTV 新画布节点','其他开源工具更新']);
});

test('innovation relevance audit retains actual creative demos regardless of editorial category',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const examples=[
  ['数学家沈钰谈AI证明黎曼猜想：从崩溃到重新看待数学','opinion'],
  ['博主用 Codex 搭建纽约追阳光跑步路线规划器','tip'],
  ['Antigravity 实用技巧：在 GEMINI.md 加一句话让模型边干活边汇报','tip'],
  ['谷歌砍掉Gemini 3.5 Pro四个月后，Gemini 4家族连发四款登顶榜单','opinion'],
  ['同素材实测MAGI-2与sd2.0视频生成效果对比','tip'],
  ['用 MAGI-2 实操拆解多场景 AI 短片：23 个分镜怎么接','tip'],
  ['实测 MAGI-2 把 Midjourney 图片做成《八仙》动画','ai-products'],
  ['即梦短剧工作室上线，实测剧本模型dream script与分镜模型dream shot','ai-products'],
  ['RGB Mocap 开源工具可将单段视频转为 3D 动画，支持 Blender 与 Unreal Engine','ai-products'],
  ['创作者用即梦AI制作小妹妹与大怪兽打斗AI漫剧',null],
  ['视频生成工具限时优惠','tip'],
  ['LibTV 视频生成工具上线','ai-products']
 ];
 const classified=JSON.parse(run('JSON.stringify('+JSON.stringify(examples.map(([title,category])=>({title,category})))+'.map(innovationCreativeCase))'));
 assert.deepEqual(classified,[false,false,false,false,true,true,true,true,true,true,false,false]);
 const items=examples.map(([title,category],i)=>({title,category,selected:true,publishedAt:'2026-11-27T02:00:00Z',links:{original:'https://example.org/case/'+i}}));
 const rows=JSON.parse(run('JSON.stringify(innovationSignals({batches:[{name:"AIPick",items:'+JSON.stringify(items)+'}]},Date.now()))'));
 assert.equal(rows.length,6);assert.ok(rows.every(row=>row.type==='case'));
});

test('creative case relevance retains model comparison and verb-first generation descriptions',()=>{
 const {run}=setup();
 const items=[
 {title:'即梦 Dreamina 用 Seedance 2.5 生成 4K 甜品质感视频',category:'ai-products'},
 {title:'LibTV 上架 MAGI-2 视频模型，创作者用四模型盲评对比',category:'ai-products'},
 {title:'ChatGPT 推出会计产品，会计硕士拍视频吐槽自己失业',category:null},
 {title:'某平台推出视频模型，限时优惠',category:'ai-products'},
 {title:'某平台视频模型正式上线',category:'ai-products'}
 ];
 assert.deepEqual(JSON.parse(run('JSON.stringify('+JSON.stringify(items)+'.map(innovationCreativeCase))')),[true,true,false,false,false]);
});

test('vendor-first briefing groups actual product updates and cross-platform model adoption without inventing launch dates',async()=>{
 const {run,node,requested}=setup({query:'?view=feeds&briefing=competitors',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 assert.ok(requested.includes('model-releases-30d.json'));assert.ok(requested.includes('social-accounts.json'));
 run("state.appUpdates={sources:[{id:'hf',vendor:'Higgsfield',role:'competitor'},{id:'lib',vendor:'LibTV',role:'competitor'},{id:'flova',vendor:'Flova',role:'competitor'}],events:[{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'MAGI-2',updateType:'model-integration',publisherCalendarDay:'2026-11-24',sourceUrl:'https://higgsfield.ai/creator-hub/changelog'},{sourceId:'flova',claimType:'first-party-product-changelog',featureName:'Audio track separation',publisherCalendarDay:'2026-11-24',sourceUrl:'https://www.flova.ai/en/docs/changelog/'}],reviewedObservations:[{sourceId:'lib',brand:'LibTV',title:'MAGI-2 官网宣传',modelName:'MAGI-2',kind:'模型接入 / 宣发',observedOn:'2026-11-28',releaseDate:null,sourceUrl:'https://www.liblib.tv/'}]};state.modelReleases=[{modelName:'MAGI-2',vendor:'Sand.ai',publishedAt:'2026-11-24',modelFamilyId:'magi',modelVersionId:'v2',verifiedAt:'2026-11-26',evidenceType:'official-release',url:'https://sand.ai/blog/magi-2/'}];state.aihot.items=[];state.aipick={items:[]};state.social={posts:[],brands:[]};render()");
 const out=node('content').innerHTML;
 assert.match(out,/重点模型 · 各平台接入与宣发/);assert.match(out,/2 家有相关证据/);assert.match(out,/Audio track separation/);assert.match(out,/官网人工观察 · 非发布日期/);assert.match(out,/TapNow/);assert.doesNotMatch(out,/Updream|ShotLab/);assert.doesNotMatch(out,/data-creator-brand="Lovart"/);
 assert.ok(out.indexOf('近7天厂商动态')<out.indexOf('数据与信源诊断'));
 const rows=JSON.parse(run("JSON.stringify(competitorBriefRows(state.appUpdates,[],state.social,Date.now()))"));
 assert.equal(rows.find(x=>x.brand==='LibTV').proof,'官网人工观察 · 非发布日期');
});

test('model trace matches exact version references in reports without regex corruption or near-version collisions',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const result=JSON.parse(run("JSON.stringify(competitorModelTrace([{brand:'LibTV',title:'LibTV 上架 MAGI-2 视频模型',day:'2026-11-27',kind:'模型接入'},{brand:'TapNow',title:'TapNow MAGI-20 上线',day:'2026-11-27',kind:'模型接入'},{brand:'Flova',title:'Flova Seedream 5x5 更新',day:'2026-11-27',kind:'产品 / 功能'}],[{modelName:'MAGI-2',vendor:'Sand.ai',modelFamilyId:'magi',modelVersionId:'v2',publishedAt:'2026-11-24',verifiedAt:'2026-11-26',evidenceType:'official-release',url:'https://sand.ai/blog/magi-2/'},{modelName:'Seedream 5.5',modelFamilyId:'seedream',modelVersionId:'55',publishedAt:'2026-11-24',verifiedAt:'2026-11-26',evidenceType:'official-release',url:'https://example.org/model'}],Date.now()))"));
 assert.equal(result.length,1);assert.deepEqual(result[0].brands,['LibTV']);
 assert.equal(run("productReadingTitle('Seedream 5.5 now supports 4K')"),'Seedream 5.5 支持 4K 输出');
});

test('vendor response status preserves evidence class and deduplicates exact original claims',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const out=JSON.parse(run("JSON.stringify([competitorResponseStatus([{kind:'模型接入',proof:'官方日志',day:'2026-11-24'}]),competitorResponseStatus([{kind:'模型接入 / 宣发',proof:'官网人工观察 · 非发布日期',day:'2026-11-28'}]),competitorResponseStatus([{kind:'模型接入',proof:'相关报道 · 非官方确认',day:'2026-11-27'}])])"));
 assert.deepEqual(out.map(x=>x.label),['官方接入','官方宣发记录','相关报道']);
 const rows=JSON.parse(run("JSON.stringify(competitorBriefRows({sources:[{id:'hf',vendor:'Higgsfield'}],events:[{sourceId:'hf',claimType:'first-party-product-changelog',featureName:'Higgsfield MAGI-2',updateType:'model-integration',publisherCalendarDay:'2026-11-24',sourceUrl:'https://higgsfield.ai/update'}]},[{item:{title:'Higgsfield MAGI-2',publishedAt:'2026-11-24T03:00:00Z',links:{original:'https://higgsfield.ai/update'}}}],{posts:[]},Date.now()))"));
 assert.equal(rows.length,1);assert.equal(rows[0].proof,'官方日志');assert.equal(rows[0].alternates.length,1);
});
test('matrix dimension filter reduces rows without changing the full competitor set',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=matrix',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 run("competitorMatrixFocus='canvas';render()");
 const out=node('content').innerHTML;assert.match(out,/Agentic Creative Canvas/);assert.match(out,/Renoise/);
 assert.match(out,/value="canvas" selected/);assert.equal((out.match(/scope="row"/g)||[]).length,1);
});

test('private or saved aggregate reports cannot substitute for verified competitor facts',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=competitors',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 run("state.aihot.items=[{title:'TapNow 画布更新',publishedAt:'2026-11-27T01:00:00Z',links:{original:'https://example.org/saved'}}];state.aipick={items:[]};creatorBrand='TapNow';creatorPrivate['competitors|TapNow']={sources:{AIHOT:{data:{items:[]}},AIPick:{data:{items:[{title:'TapNow 官方演示',publishedAt:'2026-11-28T01:00:00Z',links:{original:'https://example.org/new'}}]}}}};render()");
 const out=node('content').innerHTML;
 assert.doesNotMatch(out,/TapNow 画布更新|TapNow 官方演示/);assert.match(out,/补充读取 TapNow 近7天全部动态/);
});
test('dated official comparison article is evidence of promotion, not first model adoption',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const rows=JSON.parse(run("JSON.stringify(competitorBriefRows({sources:[{id:'rn',vendor:'Renoise'}],reviewedObservations:[{sourceId:'rn',title:'MAGI-2 官方实测',modelName:'MAGI-2',kind:'宣发 / 演示',releaseDate:'2026-11-26',observedOn:'2026-11-28',observationMethod:'官方文章发布日期',sourceUrl:'https://renoise.ai/blog/magi-2-vs-seedance-2-5'}]},[],{},Date.now()))"));
 assert.equal(rows[0].day,'2026-11-26');assert.equal(rows[0].proof,'官方文章');
 assert.equal(run("competitorResponseStatus([{kind:'宣发 / 演示',proof:'官方文章',day:'2026-11-26'}]).label"),'官方宣发记录');
});

test('priority platform tracking includes official product responses without treating them as competitors',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=competitors',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 run("state.appUpdates={sources:[{id:'jimeng-ios-cn',vendor:'即梦',role:'first-party'}],events:[{sourceId:'jimeng-ios-cn',claimType:'first-party-product-changelog',featureName:'MAGI-2',updateType:'model-integration',publisherCalendarDay:'2026-11-25',sourceUrl:'https://jimeng.jianying.com/updates'}]};state.modelReleases=[{modelName:'MAGI-2',vendor:'Sand.ai',publishedAt:'2026-11-24',modelFamilyId:'magi',modelVersionId:'v2',verifiedAt:'2026-11-26',evidenceType:'official-release',url:'https://sand.ai/blog/magi-2/'}];state.aihot.items=[];state.aipick={items:[]};render()");
 const out=node('content').innerHTML;assert.match(out,/一手产品动态/);assert.match(out,/即梦/);assert.doesNotMatch(out,/Dreamina/);assert.doesNotMatch(out,/<h2>(?:Pippit|小云雀)<\/h2>/);assert.match(out,/Gemini/);
 assert.equal((out.match(/class="competitor-brand-section overview-panel"/g)||[]).length,6);
 assert.ok(out.indexOf('<h2>LibTV</h2>')<out.indexOf('<h2>Flova</h2>'));
 assert.match(out,/1 家有相关证据/);assert.match(out,/重点平台尚无相关证据/);
});

test('model watch recognizes current public recommendations without inventing launch dates',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const app={sources:[{id:'libtv-home',vendor:'LibTV',url:'https://www.liblib.tv/',entries:{
 a:{claimType:'first-party-product-surface',featureName:'MAGI-2独家首发',visibleInLatestRead:true,firstObservedAt:'2026-11-28T02:00:00Z',lastObservedAt:'2026-11-28T03:00:00Z'},
 b:{claimType:'first-party-product-surface',featureName:'MAGI-20模型上新',visibleInLatestRead:true,lastObservedAt:'2026-11-28T03:00:00Z'},
 c:{claimType:'first-party-product-surface',featureName:'MAGI-2模型上新',visibleInLatestRead:true,lastObservedAt:'2026-11-28T03:00:00Z',surfaceStage:'coming-soon'}}}],
 targetedDiscovery:{queries:[{modelWatch:true,term:'MAGI-2',publisherCalendarDay:'2026-11-24'}]}};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(app)+',[],{},Date.now()))'));
 assert.equal(rows.length,1);assert.equal(rows[0].modelName,'MAGI-2');assert.equal(rows[0].proof,'官网可见 · 非发布日期');
});

test('model-response exact matching accepts typography but not a different variant',()=>{
 const {run}=setup();
 assert.equal(run("competitorModelPattern('MAGI-2').test('MAGI 2 模型上新')"),true);
 assert.equal(run("competitorModelPattern('MAGI-2').test('MAGI-20')"),false);
 assert.equal(run("competitorModelPattern('Seedance 3.5').test('Seedance 3.5 Pro')"),false);
 assert.equal(run("competitorModelPattern('Seedance 3.5 Pro').test('Seedance 3.5 Pro 上线')"),true);
});

test('official model directory listings feed matching watches but not invented product launches',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const entry={claimType:'first-party-product-surface',featureName:'MAGI-2',productArea:'官方模型目录',surfaceStage:'catalog-listed',visibleInLatestRead:true,firstObservedAt:'2026-11-28T02:00:00Z',lastObservedAt:'2026-11-28T02:00:00Z',featureUrl:'https://www.oiioii.ai/zh/magi-2'};
 const app={sources:[{id:'oiioii-model-directory',vendor:'OiiOii',role:'competitor',type:'product-surface',url:'https://www.oiioii.ai/zh/explore/models',entries:{a:entry}}],events:[{...entry,sourceId:'oiioii-model-directory',kind:'new-product-surface',observedAt:'2026-11-28T02:00:00Z'}],targetedDiscovery:{queries:[{modelWatch:true,term:'MAGI-2',publisherCalendarDay:'2026-11-24'}]}};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(app)+',[],{},Date.now()))'));
 assert.equal(rows.length,1);assert.equal(rows[0].kind,'模型目录展示');assert.equal(rows[0].proof,'官网可见 · 非发布日期');
 const matrix=JSON.parse(run('JSON.stringify(competitorMatrixRows('+JSON.stringify(app)+',Date.now(),[]))'));
 assert.deepEqual(matrix[0].dimensions,['integration']);assert.equal(matrix[0].day,null);
 // A platform-specific suffix is not an exact base model listing.
 const variant={...entry,featureName:'Kling 4.0 Audio',platformSpecs:{resolutions:['720p','1080p'],durationSeconds:'3-30',nativeAudio:true}};
 const flova={sources:[{id:'flova-model-directory',vendor:'Flova',role:'competitor',type:'product-surface',url:'https://www.flova.ai/en/docs/features/generation/models/',entries:{a:variant}}],targetedDiscovery:{queries:[{modelWatch:true,term:'Kling 4.0',publisherCalendarDay:'2026-11-24'},{modelWatch:true,term:'Kling 4.0 Audio',publisherCalendarDay:'2026-11-24'}]}};
 const match=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(flova)+',[],{},Date.now()))'));
 assert.equal(match.length,1);assert.equal(match[0].modelName,'Kling 4.0 Audio');
 const specs=JSON.parse(run('JSON.stringify(competitorMatrixRows('+JSON.stringify(flova)+',Date.now(),[]))'));
 assert.match(specs[0].platformSpec,/720p\/1080p.*3–30 秒.*原生音频/);
});

test('canonical releases and all history consumers share one projection; Niji 8 is visible and MAGI-2 is not doubled',async()=>{
 const {run,node,requested}=setup({query:'?view=topics&topic=midjourney'});await run('loadData()');
 assert.ok(requested.includes('models.json'));assert.ok(requested.includes('app-updates.json'));
 assert.match(node('content').innerHTML,/Niji 8/);
 const result=JSON.parse(run("JSON.stringify(currentChronicleTopics().find(t=>t.id==='midjourney').milestones.filter(publishedChronicleNode).filter(x=>(x.modelMentions||[]).some(r=>r.modelVersionId==='niji-8')))"));
 assert.ok(result.some(x=>x.date==='2026-11-24'));
 assert.equal(run("currentChronicleTopics().find(t=>t.id==='sandai').milestones.filter(publishedChronicleNode).filter(x=>x.date==='2026-11-24'&&(x.modelMentions||[]).some(r=>r.modelVersionId==='magi-2')).length"),1);
 await run('ensureSearchData()');assert.ok(run("globalIndex.some(x=>x.type==='topic'&&/Niji 8/.test(x.title))"));
 run("setView('topics',{activeTopic:'product-higgsfield',topicCategory:'all'})");assert.match(node('content').innerHTML,/MAGI-2/);
});
test('product chronology uses only official dated substantive events, not catalogue, promo, aggregate or unknown dates',()=>{
 const {run}=setup({now:'2026-11-28T23:59:59+08:00'});
 const source={id:'hf',vendor:'Higgsfield',role:'competitor',url:'https://higgsfield.ai/changelog'};
 const base={sourceId:'hf',sourceUrl:source.url,claimType:'first-party-product-changelog',publisherCalendarDay:'2026-11-24',updateType:'model-integration',featureName:'MAGI-2'};
 const app={sources:[source],events:[base,{...base},{...base,featureName:'Editing Room',updateType:'product-release'},{...base,featureName:'Promo trailer'},{...base,featureName:'Credits discount'},{...base,featureName:'Unknown day',publisherCalendarDay:null},{...base,featureName:'Fake official',sourceUrl:'https://example.org/x'},{...base,featureName:'Catalog',claimType:'first-party-product-surface'}],reviewedObservations:[{title:'Promo',releaseDate:'2026-11-24'}]};
 const rows=JSON.parse(run("JSON.stringify(productChronicleTopics("+JSON.stringify(app)+",[]).find(t=>t.id==='product-higgsfield').milestones)"));
 assert.equal(rows.length,2);assert.equal(rows[0].title,'MAGI-2');assert.equal(rows[1].kind,'产品发布');
 assert.equal(rows[0].productCategory,'integration');
 assert.equal(run("priorityCompetitors.join(',')"),'Higgsfield,LibTV,TapNow,OiiOii,Flova');
});
test('history projection retains old canonical records without 30-day dependency and rejects incomplete or near-stage evidence',()=>{
 const {run}=setup({now:'2026-11-28T23:59:59+08:00'});
 const t={id:'midjourney',name:'Midjourney',group:'公司与模型',milestones:[{date:'2025-01-01',title:'V1 预览',url:'https://midjourney.com/v1',verificationStatus:'已确认',modelMentions:[{modelFamilyId:'mj',modelVersionId:'v1'}]}]};
 const e={eventId:'release-1',publishedAt:'2025-01-01',verifiedAt:'2025-01-02',sourceUrl:'https://midjourney.com/v1'};
 const f={id:'mj',vendor:'Midjourney',category:'image',versions:[{id:'v1',name:'V1',releaseDate:'2025-01-01',releaseEvidence:e},{id:'v2',name:'V2',releaseEvidence:{...e,eventId:'bad',verifiedAt:''}}]};
 const rows=JSON.parse(run("JSON.stringify(chronicleTopics("+JSON.stringify([t])+","+JSON.stringify([f])+",{}).find(x=>x.id==='midjourney').milestones)"));
 assert.equal(rows.length,2);assert.equal(rows[1].title,'V1 发布');assert.equal(rows[1].verificationDate,'2025-01-02');
});
test('canonical vendor mapping preserves all configured exact aliases',()=>{
 const {run}=setup();
 const mapping=JSON.parse(fs.readFileSync(path.join(root,'config/chronicle-release-links.json'),'utf8')).vendorTopics;
 for(const [id,names] of Object.entries(mapping))for(const vendor of names)assert.equal(run("chronicleModelTopic("+JSON.stringify({vendor})+")"),id);
});

test('monthly official history is shared but never treated as recent day-precision update',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=product-oiioii',now:'2026-11-28T23:59:59+08:00'});await run('loadData()');
 const url='https://www.oiioii.ai/zh/changelog',source={id:'oiioii-changelog-entry',vendor:'OiiOii',role:'competitor',url};
 const event={id:'month',sourceId:source.id,sourceUrl:url,claimType:'first-party-product-milestone',publisherCalendarMonth:'2026-06',datePrecision:'month',featureName:'多 Agent 流水线正式版',updateType:'product-release',productVersion:'v5.0',observedAt:'2026-11-28T10:00:00Z'};
 run('state.appUpdates='+JSON.stringify({sources:[source],events:[event,{...event,id:'bad',publisherCalendarMonth:'2026-13'},{...event,id:'future',publisherCalendarMonth:'2027-01'}]})+';render()');
 assert.match(node('content').innerHTML,/datetime="2026-06"/);
 assert.equal(run("topicMilestoneCounts(currentChronicleTopics().find(t=>t.id==='product-oiioii')).verified"),1);
 run("setView('today',{releaseMode:'apps'})");await run('ensureViewData()');
 assert.doesNotMatch(node('content').innerHTML,/多 Agent 流水线正式版/);
});
test('shared history counts, search and timeline de-duplicate the same event without losing batch model identities',()=>{
 const {run}=setup({now:'2026-11-28T23:59:59+08:00'});
 const e={eventId:'shared-event',publishedAt:'2025-01-01',verifiedAt:'2025-01-02',sourceUrl:'https://midjourney.com/v1'};
 const f={id:'mj',vendor:'Midjourney',category:'image',versions:[{id:'v1',name:'V1',releaseEvidence:e},{id:'v2',name:'V2',releaseEvidence:e}]};
 const t={id:'midjourney',group:'公司与模型',milestones:[]};
 const rows=JSON.parse(run("JSON.stringify(publishedChronicleRows(chronicleTopics("+JSON.stringify([t])+","+JSON.stringify([f])+",{})[0]))"));
 assert.equal(rows.length,1);assert.deepEqual(rows[0].modelMentions.map(r=>r.modelVersionId),['v1','v2']);
});

test('older official product history is retained beyond the recent-news window',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=product-tapnow',now:'2026-11-28T23:59:59+08:00'});await run('loadData()');
 const url='https://docs.tapnow.ai/en/docs/changelog',source={id:'tapnow-changelog',vendor:'TapNow',role:'competitor',url};
 const event={id:'old',sourceId:source.id,sourceUrl:url,claimType:'first-party-product-changelog',publisherCalendarDay:'2026-07-29',featureName:'Reusable Elements',updateType:'product-update',kind:'historical-changelog-backfill',observedAt:'2026-11-28T10:00:00Z'};
 run('state.appUpdates='+JSON.stringify({sources:[source],events:[event]})+';render()');
 assert.match(node('content').innerHTML,/Reusable Elements/);
 run("setView('today',{releaseMode:'apps'})");await run('ensureViewData()');assert.doesNotMatch(node('content').innerHTML,/Reusable Elements/);
});

test('reviewed LibTV product milestones are explicit media evidence, not official or recent launch observations',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=product-libtv',now:'2026-11-28T23:59:59+08:00'});await run('loadData()');
 const config=JSON.parse(fs.readFileSync(path.join(root,'config/app-update-sources.json'),'utf8'));
 const items=config.reviewedObservations.filter(e=>e.claimType==='corroborated-product-milestone'&&e.brand==='LibTV');
 assert.equal(items.length,4);
 const source=config.sources.find(s=>s.id==='libtv-entry');
 run('state.appUpdates='+JSON.stringify({sources:[source],events:[],reviewedObservations:items.concat([{...items[0],id:'bad',title:'Unproven launch',verificationUrl:items[0].sourceUrl},{...items[0],id:'promo',title:'Promo trailer',featureName:'Promo trailer'}])})+';render()');
 const markup=node('content').innerHTML;
 assert.match(markup,/datetime="2026-03-18"/);assert.match(markup,/datetime="2026-07-14"/);
 assert.match(markup,/>媒体报道</);assert.match(markup,/原始报道/);assert.doesNotMatch(markup,/Unproven launch|Promo trailer/);
 assert.equal(run("topicMilestoneCounts(currentChronicleTopics().find(t=>t.id==='product-libtv')).verified"),4);
 assert.equal(run("competitorBriefRows(state.appUpdates,[],{},Date.now()).length"),0);
 run("setView('today',{releaseMode:'apps'})");await run('ensureViewData()');
 assert.doesNotMatch(node('content').innerHTML,/无限画布与节点式视频工作流|LibTV Agent 与 Skill Hub 上线/);
});

test('official GitHub plugin releases are one shared dated product event, never model adoption',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=product-libtv',now:'2026-11-28T23:59:59+08:00'});await run('loadData()');
 const url='https://github.com/liblib-ai/marketplace',source={id:'libtv-codex-plugin',vendor:'LibTV',role:'competitor',type:'github-plugin-release',url};
 const event={id:'plugin',sourceId:source.id,sourceUrl:url+'/commit/'+'a'.repeat(40),claimType:'first-party-plugin-release',publisherCalendarDay:'2026-11-27',featureName:'LibTV Codex 插件 1.1.0 · 新增 libtv-use',productVersion:'1.1.0',productArea:'Codex / MCP / Skills',updateType:'product-release',observedAt:'2026-11-28T10:00:00Z'};
 const app={sources:[source],events:[event]};
 run('state.appUpdates='+JSON.stringify(app)+';render()');
 assert.match(node('content').innerHTML,/1 项小更新[\s\S]*Codex 插件 1\.1\.0/);
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows(state.appUpdates,[],{},Date.now()))'));
 assert.equal(rows[0].proof,'官方插件发布提交');assert.equal(rows[0].kind,'插件更新');
 const matrix=JSON.parse(run('JSON.stringify(competitorMatrixRows(state.appUpdates,Date.now(),[]))'));
 assert.ok(matrix[0].dimensions.includes('plugin'));assert.equal(matrix[0].kind,'官方插件发布提交');
 run("setView('today',{releaseMode:'apps'})");await run('ensureViewData()');assert.match(node('content').innerHTML,/LibTV Codex 插件 1\.1\.0/);
 assert.equal(run("productChronicleTopics({sources:state.appUpdates.sources,events:[{...state.appUpdates.events[0],sourceUrl:'https://github.com/other/repo/commit/'+'a'.repeat(40)}]},[]).find(t=>t.id==='product-libtv').milestones.length"),0);
});

test('historical observed product capabilities do not claim release dates or enter recent feeds',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=product-libtv',now:'2026-11-28T23:59:59+08:00'});await run('loadData()');
 const config=JSON.parse(fs.readFileSync(path.join(root,'config/app-update-sources.json'),'utf8'));
 const items=config.reviewedObservations.filter(e=>e.brand==='LibTV'&&e.claimType==='corroborated-product-observation');
 assert.equal(items.length,2);assert.ok(items.every(e=>e.releaseDate===null));
 const source=config.sources.find(s=>s.id==='libtv-entry');
 run('state.appUpdates='+JSON.stringify({sources:[source],events:[],reviewedObservations:items.concat([{...items[0],id:'bad-date',title:'False launch',releaseDate:'2026-08-11'},{...items[0],id:'bad-method',title:'Unknown evidence',observationMethod:'unreviewed'},{...items[0],id:'bad-launch',title:'False release',updateType:'product-release'}])})+';render()');
 const markup=node('content').innerHTML;
 assert.match(markup,/datetime="2026-08-11"/);assert.match(markup,/datetime="2026-11-01"/);assert.match(markup,/>媒体实测</);
 assert.doesNotMatch(markup,/False launch|Unknown evidence|False release/);
 assert.equal(run("topicMilestoneCounts(currentChronicleTopics().find(t=>t.id==='product-libtv')).verified"),2);
 assert.equal(run("competitorBriefRows(state.appUpdates,[],{},Date.now()).length"),0);
 run("setView('today',{releaseMode:'apps'})");await run('ensureViewData()');assert.doesNotMatch(node('content').innerHTML,/Seedance 2.5 创作工具套件|WorkBuddy 连接器：外部 Agent/);
});


test('core competitor coverage separates verified accounts, original posts and official reads',()=>{
 const {run}=setup();
 const social={brands:[{id:'flova',name:'Flova AI',accounts:[{status:'verified',platform:'X',url:'https://x.com/Flovaai'},{status:'pending',platform:'WeChat',url:'https://example.com'}]}],posts:[{brandId:'flova',verificationStatus:'verified-direct-link',url:'https://x.com/Flovaai/status/123',sourceUrl:'https://x.com/Flovaai/status/123',publishedLabel:'2026-11-28'},{brandId:'flova',verificationStatus:'pending',url:'https://x.com/Flovaai/status/456'}]};
 const app={sources:[{vendor:'Flova',role:'competitor',id:'log',type:'dated-changelog',lastSuccessAt:'2026-11-28T01:00:00Z'},{vendor:'Flova',role:'competitor',id:'nav',type:'navigation-only',lastSuccessAt:'2026-11-28T01:00:00Z'}]};
 const rows=JSON.parse(run('JSON.stringify(coreCompetitorChannelCoverage('+JSON.stringify(app)+','+JSON.stringify(social)+'))'));
 assert.equal(rows.length,5);
 const f=rows.find(r=>r.brand==='Flova');assert.equal(f.accounts.length,1);assert.equal(f.postCount,1);assert.equal(f.officialReads,1);
 assert.equal(rows.find(r=>r.brand==='LibTV').postCount,0);
});
test('official developer feature merge shares history and product views without claiming model adoption',()=>{
 const {run}=setup({now:'2026-11-28T23:59:59+08:00'});
 const source={id:'higgsfield-skills-features',vendor:'Higgsfield',role:'competitor',type:'github-feature-merge',url:'https://github.com/higgsfield-ai/skills'};
 const event={id:'skill-17',sourceId:source.id,sourceUrl:source.url+'/pull/17',claimType:'first-party-developer-change',publisherCalendarDay:'2026-11-05',featureName:'Higgsfield Skills · default to GPT Image 2.6 with native GIF and SVG',productArea:'Agent / Skills',updateType:'product-feature'};
 const app={sources:[source],events:[event,{...event,id:'invalid',sourceUrl:'https://github.com/other/repo/pull/17'}]};
 const rows=JSON.parse(run('JSON.stringify(productChronicleTopics('+JSON.stringify(app)+',[]).find(t=>t.id==="product-higgsfield").milestones)'));
 assert.equal(rows.length,1);assert.equal(rows[0].kind,'新功能');assert.equal(rows[0].verificationStatus,'已核实：官方开发生态合并');
 assert.equal(rows[0].productCategory,'workflow');assert.deepEqual(rows[0].modelMentions,[]);
 const brief=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify({sources:[source],events:[event]})+',[],{},Date.now()))'));
 assert.equal(brief[0].proof,'官方开发生态合并');assert.equal(brief[0].kind,'新功能');
});

test('month-precision platform backend history is not a daily model launch',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=product-oiioii',now:'2026-11-28T23:59:59+08:00'});await run('loadData()');
 const url='https://www.oiioii.ai/zh/changelog',source={id:'oiioii-changelog-entry',vendor:'OiiOii',role:'competitor',url};
 const event={id:'backend',sourceId:source.id,sourceUrl:url,claimType:'first-party-product-milestone',publisherCalendarMonth:'2026-06',datePrecision:'month',featureName:'Veo 3.1',productArea:'新增渲染后端',updateType:'model-integration',productVersion:'v5.0',observedAt:'2026-11-28T10:00:00Z'};
 run('state.appUpdates='+JSON.stringify({sources:[source],events:[event]})+';render()');
 assert.match(node('content').innerHTML,/datetime="2026-06"/);assert.match(node('content').innerHTML,/Veo 3\.1/);assert.match(node('content').innerHTML,/模型接入/);
 assert.equal(run("competitorBriefRows(state.appUpdates,[],{},Date.now()).length"),0);
 run("setView('today',{releaseMode:'apps'})");await run('ensureViewData()');assert.doesNotMatch(node('content').innerHTML,/新增渲染后端/);
});

test('three-day primary and seven-day follow-up use China calendar and exclude old/future records',()=>{
 const {run}=setup({now:'2026-11-28T23:59:59+08:00'});
 const rows=['2026-11-29','2026-11-28','2026-11-26','2026-11-25','2026-11-22','2026-11-21','2026-10-30','2026-10-29'].map(day=>({day}));
 const b=JSON.parse(run('JSON.stringify(competitorRecentBuckets('+JSON.stringify(rows)+',Date.now()))'));
 assert.deepEqual(b.primary.map(r=>r.day),['2026-11-28','2026-11-26']);
 assert.deepEqual(b.followup.map(r=>r.day),['2026-11-25','2026-11-22']);
 assert.deepEqual(b.review.map(r=>r.day),['2026-11-21','2026-10-30']);
});

test('alternative feed reports supplement competitor discovery without becoming releases',()=>{
 const {run}=setup({now:'2026-11-28T23:59:59+08:00'});
 const app={sources:[{id:'aiguanchao-featured',role:'discovery'}],events:[{sourceId:'aiguanchao-featured',claimType:'external-product-report',reportedBrand:'Higgsfield',reportPublishedAt:'2026-11-27T10:00:00Z',featureName:'Higgsfield launches workflow',sourceUrl:'https://example.org/report'}]};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(app)+',[],{},Date.now()))'));
 assert.equal(rows.length,1);assert.equal(rows[0].proof,'第三方报道日期 · 非上线日期');
 assert.equal(run('productChronicleTopics('+JSON.stringify(app)+',[]).find(t=>t.id==="product-higgsfield").milestones.length'),0);
});

test('hot grouping preserves upstream ranks and never adds source or participant counts',()=>{
 const {run}=setup({now:'2026-11-28T23:59:59+08:00'});
 const release={modelFamilyId:'magi',modelVersionId:'2',modelName:'MAGI-2',vendor:'Sand.ai',publishedAt:'2026-11-24',verifiedAt:'2026-11-25',evidenceType:'official-release'};
 function item(title,rank,url,sourceNames,latestAt='2026-11-27T09:00:00Z'){return {title,rank,links:{story:url},sourceNames,latestAt,sourceCount:3,participantCount:4}}
 const batches=[{name:'AIHOT',items:[item('Higgsfield 上线 MAGI-2',2,'https://aihot.news/story/a',['X · Higgsfield']),item('Sand.ai 发布 MAGI-2',1,'https://aihot.news/story/b',['Sand.ai'])]},{name:'AIPick',items:[item('Higgsfield 接入 MAGI-2',4,'https://aipick.news/story/a',['X · Higgsfield','抖音']),item('LibTV 接入 MAGI-2',5,'https://aipick.news/story/b',['LibTV']),item('Higgsfield 黑五套餐',1,'https://aipick.news/story/p',[]),item('旧事件',1,'https://aipick.news/story/o',[],'2026-11-20T10:00:00Z')]}];
 const rows=JSON.parse(run('JSON.stringify(creatorHotGroups('+JSON.stringify(batches)+',Date.now(),'+JSON.stringify([release])+'))'));
 assert.equal(rows.length,3);assert.equal(rows[0].records.length,2);assert.deepEqual(rows[0].sourceLabels,['X · Higgsfield','抖音']);assert.deepEqual(rows[0].records.map(r=>r.rank),[2,4]);assert.ok(rows[0].records.every(r=>r.sourceCount===3&&r.participantCount===4));assert.equal(rows[0].sourceCount,undefined);
 assert.notEqual(rows[1].key,rows[0].key);
});

test('model dossier refreshes on recent progress, preserves release date and does not duplicate shared original',()=>{
 const {run}=setup({now:'2026-11-28T23:59:59+08:00'});
 const m={modelName:'MAGI-2',vendor:'Sand.ai',modelFamilyId:'magi',modelVersionId:'2',publishedAt:'2026-11-15',verifiedAt:'2026-11-16',evidenceType:'official-release',url:'https://sand.ai/blog/magi-2/'};
 const item={title:'Higgsfield 接入 MAGI-2',publishedAt:'2026-11-27T10:00:00Z',links:{original:'https://example.org/article'}};
 const wrong={title:'Higgsfield 接入 MAGI-20',publishedAt:'2026-11-28T10:00:00Z',links:{original:'https://example.org/wrong'}};
 const feedback={title:'实测 MAGI-2 视频',publishedAt:'2026-11-28T10:00:00Z',links:{original:'https://example.org/review'}};
 const args=[[m,{...m,modelName:'Veo 4',modelFamilyId:'veo',modelVersionId:'4'}],[{name:'AIHOT',items:[item,wrong]},{name:'AIPick',items:[item,feedback]}],{}, {}, [],];
 const rows=JSON.parse(run('JSON.stringify(creatorDossiers('+args.map(x=>JSON.stringify(x)).join(',')+',Date.now()))'));
 assert.equal(rows.length,1);assert.equal(rows[0].model.publishedAt,'2026-11-15');assert.equal(rows[0].latestDay,'2026-11-28');assert.equal(rows[0].updates.length,2);assert.equal(rows[0].brands.find(x=>x.brand==='Higgsfield').status.level,'unknown');assert.ok(rows[0].updates.every(x=>!x.title.includes('MAGI-20')));
});

test('on-demand story reader accepts only returned story pointers, deduplicates original reports and caches',async()=>{
 const {run,ctx}=setup({now:'2026-11-28T23:59:59+08:00'});
 const link='https://aipick.news/story/demo';
 run('state.aipick={hotTopics:[{links:{story:'+JSON.stringify(link)+'}}]}');
 const calls=[];
 ctx.mockRequest=async(url,opts)=>{calls.push({url,opts});return {ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify({schemaVersion:1,story:{publicId:'demo',title:'MAGI-2',reportCount:75,sourceCount:7,latest:'新进展',digest:'上游综述',storyline:[{publicId:'followup',title:'关联进展',relation:'followup',links:{aihot:'https://aipick.news/story/followup'}},{publicId:'wrong',title:'错误地址',links:{aihot:'https://example.org/story/wrong'}}],related:[{publicId:'followup',title:'重复专题',links:{aihot:'https://aipick.news/story/followup'}}],reports:[{title:'MAGI-2 报道',publishedAt:'2026-11-27T09:00:00Z',links:{original:'https://example.org/a'}},{title:'重复',publishedAt:'2026-11-27T10:00:00Z',links:{original:'https://example.org/a?utm_source=x'}},{title:'旧闻',publishedAt:'2026-11-01T00:00:00Z',links:{original:'https://example.org/old'}}]}})}};
 const first=JSON.parse(await run('readCreatorStory('+JSON.stringify(link)+',mockRequest).then(JSON.stringify)'));
 assert.equal(first.story.reportCount,75);assert.equal(first.story.rows.length,1);assert.equal(first.story.neighbors.length,1);assert.equal(first.story.digest,'上游综述');assert.equal(first.story.latest,'新进展');assert.equal(first.story.neighbors[0].url,'https://aipick.news/story/followup');assert.equal(calls[0].url,'https://aipick.news/api/v1/stories/demo');assert.equal(calls[0].opts.credentials,'omit');
 await run('readCreatorStory('+JSON.stringify(link)+',mockRequest)');assert.equal(calls.length,1);
 await assert.rejects(run("readCreatorStory('https://aipick.news/story/guessed',mockRequest)"));assert.equal(calls.length,1);
});

test('recent curated creative reports fill reading gaps without inventing release dates',()=>{
 const {run}=setup({now:'2026-11-28T08:30:00Z'});
 const rows=[{title:'腾讯混元发布 3D 大模型 Hy3D 3.6',url:'https://example.com/hy3d'},{title:'豆包工作独家接入剪映官方插件',url:'https://example.com/capcut'},{title:'LibTV 上新视频剪辑功能',url:'https://example.com/libtv'},{title:'Higgsfield 黑五折扣上线',url:'https://example.com/sale'},{title:'腾讯混元发布翻译模型',url:'https://example.com/mt'},{title:'TapNow 发布功能',url:'https://daily.juya.uk/issues/2026-11-28/#overview-item-1'}];
 const digests=[{name:'橘鸦',data:{title:'AI 早报 2026-11-28',items:rows}},{name:'AIHOT',data:{title:'AI 日报 2026-11-27',items:[rows[0]]}},{name:'旧日报',data:{title:'AI 日报 2026-11-25',items:[{title:'LibTV 发布功能',url:'https://example.com/old'}]}},{name:'未来日报',data:{title:'AI 日报 2026-11-29',items:[{title:'LibTV 发布功能',url:'https://example.com/future'}]}}];
 const leads=JSON.parse(run('JSON.stringify(curatedCreativeLeads('+JSON.stringify(digests)+',Date.now(),\'\',[]))'));
 assert.equal(leads.length,3);
 assert.ok(leads.every(r=>r.proof==='日报刊期 · 非发布日期'&&!('releaseDate' in r)));
 assert.equal(leads.find(r=>r.url==='https://example.com/hy3d').providers.length,2);
 const filtered=JSON.parse(run('JSON.stringify(curatedCreativeLeads('+JSON.stringify(digests)+',Date.now(),\'LibTV\',[]))'));
 assert.equal(filtered.length,1);
 assert.equal(JSON.parse(run('JSON.stringify(curatedCreativeLeads('+JSON.stringify(digests)+',Date.now(),\'\',[\'https://example.com/libtv\']))')).length,2);
 run('state.juyaDaily='+JSON.stringify(digests[0].data)+';state.aihotDaily='+JSON.stringify(digests[1].data));
 const markup=run("curatedCreativeMarkup(Date.now(),'',[])");
 assert.match(markup,/Hy3D 3.6/);assert.match(markup,/豆包工作独家接入剪映官方插件/);assert.match(markup,/非发布日期/);
});

test('vendor personal reading retains persisted evidence after an empty refresh',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=vendors',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 run("state.aihot.items=[{title:'Gemini 视频功能更新',publishedAt:'2026-11-27T01:00:00Z',links:{original:'https://example.org/saved'}}];state.aipick={items:[]};creatorBrand='Gemini';creatorPrivate['vendors|Gemini']={sources:{AIHOT:{data:{items:[]}},AIPick:{data:{items:[{title:'Gemini 新增创作功能',publishedAt:'2026-11-28T01:00:00Z',links:{original:'https://example.org/new'}}]}}}};render()");
 const out=node('content').innerHTML;
 assert.match(out,/Gemini 视频功能更新/);assert.match(out,/Gemini 新增创作功能/);
});
test('competitor overview exposes the existing seven-day private read without selecting a vendor',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=competitors',now:'2026-11-28T12:00:00+08:00'});await run('loadData()');
 assert.match(node('content').innerHTML,/个人阅读 · 近7天双源精选/);
 const url=new URL(run("creatorApiUrl('AIHOT','competitors','')"));
 assert.equal(url.searchParams.get('window'),'7d');assert.equal(url.searchParams.get('mode'),'selected');assert.equal(url.searchParams.get('limit'),'20');
});

test('first-party hands-on reports are not new product or model launch records',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const reports=[{item:{title:'即梦短剧工作室上线，实测剧本模型 DreamScript 与分镜模型 DreamShot',publishedAt:'2026-11-27T10:59:59Z',links:{original:'https://example.org/review'}}}];
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows({},'+JSON.stringify(reports)+',{},Date.now()))'));
 assert.equal(rows.length,1);assert.equal(rows[0].kind,'实测 / 创作案例');assert.equal(rows[0].proof,'相关报道 · 非官方确认');
 assert.equal(run("competitorEventType('Higgsfield 接入 MAGI-2')"),'模型接入');
 assert.equal(run("competitorEventType('TapNow launches a workflow')"),'产品 / 功能');
});
test('recent App Store versions use the store date rather than observation time',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const source={id:'jimeng-ios-cn',vendor:'字节跳动'};
 const event={sourceId:source.id,claimType:'first-party-store-version',kind:'baseline-store-version',storeVersion:'2.4.3',storeVersionReleasedAt:'2026-11-23T03:04:45Z',observedAt:'2026-11-27T04:20:20Z',sourceUrl:'https://apps.apple.com/cn/app/id6503676563'};
 const app={sources:[source],events:[event,{...event,storeVersion:'2.4.2',storeVersionReleasedAt:'2026-11-10T00:00:00Z'},{...event,storeVersion:'2.4.4',storeVersionReleasedAt:null}]};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(app)+',[],{},Date.now()))'));
 assert.equal(rows.length,1);assert.equal(rows[0].brand,'即梦');assert.equal(rows[0].day,'2026-11-23');assert.equal(rows[0].kind,'客户端版本');assert.match(rows[0].proof,/非模型发布日期/);
});

test('nonleading creator feature reviews enter competitor discovery as reports only',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const reports=[{item:{title:'实测 LibTV 新功能 Magic',publishedAt:'2026-11-27T10:59:59Z',links:{original:'https://example.org/review'}}},{item:{title:'实测 FakeLibTV 新功能 Magic',publishedAt:'2026-11-27T10:59:59Z',links:{original:'https://example.org/fake'}}}];
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows({},'+JSON.stringify(reports)+',{},Date.now()))'));
 assert.equal(rows.length,1);assert.equal(rows[0].brand,'LibTV');assert.equal(rows[0].kind,'创作者发现线索');assert.equal(rows[0].proof,'相关报道 · 非官方确认');assert.equal(run("creatorLaunchSignal('实测 LibTV 折扣新功能','LibTV')"),false);
});

test('propagation groups reuse real story and distinct same-feature originals without inventing launches',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const release={modelName:'MAGI-2',modelFamilyId:'magi',modelVersionId:'2',verifiedAt:'2026-11-24',evidenceType:'official-release'};
 const story={story:true,providers:['AIPick'],item:{title:'Higgsfield 上线 MAGI-2 视频模型，创作者实测褒贬不一',latestAt:'2026-11-27T04:02:25Z',sourceNames:['抖音 · 热点搜','X · AIWarper','X · Higgsfield'],links:{story:'https://aipick.news/story/114bed16-4e0e-49ea-b6ca-f5eeb9e58ad3'}}};
 const post=(title,url)=>({item:{title,publishedAt:'2026-11-27T10:42:36Z',links:{original:url},source:{name:'抖音 · 话题 #即梦AI'}}});
 const posts=[post('即梦短剧工作室用 DreamScript 与 DreamShot 制作仙侠 AI 短片','https://www.douyin.com/video/7712766640047361299'),post('即梦短剧工作室上线，实测剧本模型dream script与分镜模型dream shot','https://www.douyin.com/video/7712730490340817081')];
 const event={brand:'Higgsfield',kind:'模型接入',proof:'官方日志',title:'MAGI-2',day:'2026-11-24',url:'https://higgsfield.ai/creator-hub/changelog'};
 const args=[[story,...posts,posts[0],post('即梦短剧工作室折扣体验','https://example.org/discount')],[release],[event]];
 const groups=JSON.parse(run('JSON.stringify(creatorPropagationGroups('+args.map(x=>JSON.stringify(x)).join(',')+',Date.now(),""))'));
 assert.equal(groups.length,2);
 const jim=groups.find(x=>x.brand==='即梦');assert.equal(jim.name,'短剧工作室');assert.equal(jim.originals.length,2);assert.equal(jim.official.length,0);
 const hf=groups.find(x=>x.brand==='Higgsfield');assert.equal(hf.stories.length,1);assert.equal(hf.stories[0].labels.length,3);assert.equal(hf.originals.length,0);assert.equal(hf.official.length,1);
 const markup=run('creatorPropagationMarkup('+args.map(x=>JSON.stringify(x)).join(',')+',Date.now(),"")');assert.match(markup,/近期新品传播信号/);assert.match(markup,/待官方核验/);assert.match(markup,/有官方相关记录/);
});

test('model vendor propagation uses canonical publisher evidence and does not assert platform adoption',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const release={modelName:'MAGI-2',modelFamilyId:'magi',modelVersionId:'2',vendor:'Sand.ai',publishedAt:'2026-11-24',verifiedAt:'2026-11-26',evidenceType:'official-release',url:'https://sand.ai/blog/magi-2/'};
 const story={story:true,providers:['AIPick'],item:{title:'Sand.ai发布MAGI-2视频模型：登顶I2V榜、0.5元/秒并计划开源',latestAt:'2026-11-28T00:52:12Z',sourceNames:['抖音 · 热点搜','X · AIWarper'],links:{story:'https://aipick.news/story/80ed6cb2-a810-4d6b-bbfe-96feebbb9820'}}};
 const args=[[story],[release],[]].map(x=>JSON.stringify(x)).join(',');
 const groups=JSON.parse(run('JSON.stringify(creatorPropagationGroups('+args+',Date.now(),"","vendors"))'));
 assert.equal(groups.length,1);assert.equal(groups[0].brand,'Sand.ai');assert.equal(groups[0].official[0].kind,'模型发布记录');assert.equal(groups[0].official[0].day,'2026-11-24');
 assert.equal(JSON.parse(run('JSON.stringify(creatorPropagationGroups('+args+',Date.now(),""))')).length,0);
});

test('source learning displays repeated event coverage as candidates, not verified partnerships',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const app={propagationSources:{candidates:[{label:'@artist',platform:'x',identity:'account-in-post-url',distinctEvents:2,brands:['LibTV'],lastPublishedDay:'2026-11-27',profileUrl:'https://x.com/artist'},{label:'Creator A',platform:'youtube',identity:'upstream-attributed-label',distinctEvents:1,brands:['LibTV'],lastPublishedDay:'2026-11-27'}]}};
 const out=run('creatorSourceLearningMarkup('+JSON.stringify(app)+',"competitors","LibTV")');
 assert.match(out,/高价值传播信源候选/);assert.match(out,/2 个不同事件/);assert.match(out,/上游归属名称 · 未核实/);assert.match(out,/不自动订阅/);assert.equal(run('creatorSourceLearningMarkup('+JSON.stringify(app)+',"competitors","Higgsfield")'),'');
});

test('model adoption opportunities keep verified integrations, own evidence and organic reports separate',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const m={modelName:'MAGI-2',modelFamilyId:'magi',modelVersionId:'2',vendor:'Sand.ai',category:'video',publishedAt:'2026-11-24',verifiedAt:'2026-11-26',evidenceType:'official-release',url:'https://sand.ai/blog/magi-2/'};
 const app={sources:[{id:'hf',vendor:'Higgsfield'},{id:'lib',vendor:'LibTV'},{id:'renoise',vendor:'Renoise'}],events:[{sourceId:'hf',claimType:'first-party-product-changelog',updateType:'model-integration',featureName:'MAGI-2',publisherCalendarDay:'2026-11-24',sourceUrl:'https://higgsfield.ai/creator-hub/changelog'}],reviewedObservations:[{sourceId:'lib',brand:'LibTV',title:'MAGI-2 官网首发宣传',kind:'模型接入 / 宣发',modelName:'MAGI-2',observedOn:'2026-11-28',sourceUrl:'https://www.liblib.tv/'},{sourceId:'renoise',brand:'Renoise',title:'MAGI-2 国际站介绍',kind:'模型接入 / 产品介绍',modelName:'MAGI-2',observedOn:'2026-11-28',sourceUrl:'https://renoise.ai/models/magi-2',note:'国内站日期未核实'}],targetedDiscovery:{queries:[{modelWatch:true,modelFamilyId:'magi',modelVersionId:'2',provider:'AIHOT',lastSuccessAt:'2026-11-28T01:00:00Z',counts:{exactTitleMatches:21}},{modelWatch:true,modelFamilyId:'magi',modelVersionId:'2',provider:'AIPick',lastSuccessAt:'2026-11-28T01:00:00Z',counts:{exactTitleMatches:28,hasNextCursor:true}}]}};
 const item=(title,url)=>({item:{title,selected:true,publishedAt:'2026-11-27T10:42:36Z',links:{original:url}}});
 const x=item('实测 MAGI-2 视频模型','https://x.com/a/status/123'),y=item('MAGI-2 创作案例','https://www.douyin.com/video/456');
 const args=[[m],[x,y,x,item('MAGI-2 黑五优惠','https://example.org/promo')],app,{}].map(z=>JSON.stringify(z)).join(',');
 const result=JSON.parse(run('JSON.stringify(modelAdoptionOpportunities('+args+',Date.now()))'));
 assert.equal(result.length,1);assert.equal(result[0].priority,'优先评估');assert.deepEqual(result[0].confirmed,['Higgsfield']);assert.deepEqual(result[0].observed,['LibTV']);assert.equal(result[0].own.length,1);assert.equal(result[0].originals.length,2);assert.deepEqual(result[0].queryCounts.map(q=>q.count),[21,28]);
 const html=run('modelAdoptionOpportunityMarkup('+args+',Date.now())');assert.match(html,/国内站日期未核实/);assert.match(html,/暂无证据不等于未接入/);
});

test('agent research charter keeps evaluation targets separate from tested product facts',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const html=run('agentResearchCharterMarkup()');
 assert.match(html,/Renoise Agent/);assert.match(html,/人物三视图/);assert.match(html,/模型路由/);assert.match(html,/局部修改/);assert.match(html,/同素材、同约束/);assert.match(html,/无实测不宣称改进/);assert.match(html,/不是现有能力或已测效果/);
});

test('Agent task research turns recent creative evidence into test hypotheses without fabricated metrics',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const snapshot={releases:[],app:{sources:[{id:'lib',role:'competitor',vendor:'LibTV'}],events:[{sourceId:'lib',claimType:'first-party-plugin-release',featureName:'LibTV Codex 插件 1.1.0 · 新增 libtv-use 顶层通用创作与模型路由技能',publisherCalendarDay:'2026-11-27',sourceUrl:'https://github.com/liblib-ai/marketplace/commit/742d09d219629b74322226145d957734df9dd8a9'}]},batches:[{name:'AIPick',items:[{title:'用 MAGI-2 实操拆解多场景 AI 短片：23 个分镜怎么接',selected:true,publishedAt:'2026-11-27T12:09:33Z',links:{original:'https://www.douyin.com/video/7712779201556357745'}},{title:'用新模型制作产品广告视频',selected:true,publishedAt:'2026-11-27T12:09:33Z',links:{original:'https://example.org/ad'}},{title:'ChatGPT 会计产品 Agent',selected:true,publishedAt:'2026-11-27T12:09:33Z',links:{original:'https://example.org/accounting'}},{title:'产品广告优惠促销',selected:true,publishedAt:'2026-11-27T12:09:33Z',links:{original:'https://example.org/promo'}}]}]};
 const arg=JSON.stringify(snapshot);
 const rows=JSON.parse(run('JSON.stringify(agentTaskResearchRows('+arg+',Date.now()))'));
 assert.deepEqual(rows.map(r=>r.id).sort(),['agent-workflow','product-ad','story']);assert.equal(rows.find(r=>r.id==='story').signalCount,1);
 const out=run('agentTaskResearchMarkup('+arg+',Date.now())');assert.match(out,/待实测/);assert.match(out,/首次可用作品所需时间/);assert.match(out,/不填造指标值/);assert.doesNotMatch(out,/accounting|promo/);
 assert.equal(run('agentTaskResearchMarkup({releases:[],app:{},batches:[]},Date.now())'),'');
});

test('Agent task research covers visual and reusable character quality with distinct changelog entries',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const m=(name,summary,id)=>({modelName:name,summary,modelFamilyId:id,modelVersionId:id+'-v1',verifiedAt:'2026-11-25',evidenceType:'official-release',category:'image',publishedAt:'2026-11-24',url:'https://example.org/'+id});
 const event=(featureName)=>({sourceId:'flova',claimType:'first-party-product-changelog',featureName,publisherCalendarDay:'2026-11-24',sourceUrl:'https://example.org/changelog'});
 const snap={releases:[m('Niji 8','新版动画风格图像模型，支持高清生成和保持角色一致性的编辑。','niji'),m('SenseNova U1.6','支持图像生成与编辑，8B 开放权重版本可检查初稿并自我修正画面文字。','sense')],app:{sources:[{id:'flova',vendor:'Flova',role:'competitor'}],events:[event('Video and timeline audio translation'),event('Audio processing and track separation'),event('Audio processing and track separation')]},batches:[]};
 const rows=JSON.parse(run('JSON.stringify(agentTaskResearchRows('+JSON.stringify(snap)+',Date.now()))'));
 assert.equal(rows.find(x=>x.id==='character-assets').signals[0].title,'Niji 8');
 assert.equal(rows.find(x=>x.id==='visual-qa').signals[0].title,'SenseNova U1.6');
 assert.equal(rows.find(x=>x.id==='sound').signalCount,2);
 assert.equal(rows.find(x=>x.id==='sound').signals.length,2);
});

test('research handoff is actionable, escaped and never presents hypotheses as measured results',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const m={modelName:'MAGI-2',category:'video',summary:'支持原生音视频生成，最高 1080p、30 秒。',evidenceType:'official-release',url:'https://example.org/model'};
 const out=run('modelCapabilityReviewMarkup('+JSON.stringify(m)+')');
 assert.match(out,/研发任务单 · 可复制/);assert.match(out,/data-copy-research-brief/);assert.match(out,/最小可复现工作流/);assert.match(out,/失败样本/);assert.match(out,/非已立项或已接入/);
 const r={title:'人物三视图',brief:'固定参考',plan:'生成与复用',checks:'角色一致性',signals:[{day:'2026-11-28',origin:'Test',title:'<script>bad</script>',url:'https://example.org/source'}]};
 const handoff=run('researchHandoffMarkup(agentResearchHandoff('+JSON.stringify(r)+'))');
 assert.match(handoff,/https:\/\/example.org\/source/);assert.match(handoff,/工具契约/);assert.match(handoff,/&lt;script&gt;/);assert.doesNotMatch(handoff,/<script>/);
 const coding={modelName:'Test LLM',category:'llm',summary:'提升编码与软件工程任务',evidenceType:'official-release',url:'https://example.org/llm'};
 const review=JSON.parse(run('JSON.stringify(modelCapabilityReview('+JSON.stringify(coding)+'))'));
 assert.deepEqual(review.axes.map(a=>a.id),['creative-code']);
 assert.match(review.axes[0].check,/不把编码能力等同于原生渲染/);
});

test('shared clipboard handler copies the correct research or template text',async()=>{
 const {run}=setup();
 const copied=run("(function(){var b={textContent:'复制',parentElement:{querySelector:function(){return {textContent:'固定输入与验收'}}},hasAttribute:function(){return false}};var saved='';globalThis.navigator={clipboard:{writeText:function(v){saved=v;return Promise.resolve()}}};var handled=copyResearchOrTemplate({closest:function(){return b}});return [handled,saved]})()");
 assert.deepEqual(Array.from(copied),[true,'固定输入与验收']);
 assert.equal(run("copyResearchOrTemplate({closest:function(){return null}})"),false);
});

test('creative demand separates original posts, reported virality and ordinary references; no fabricated views',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const item=(title,url,extra={})=>({title,selected:true,publishedAt:'2026-11-27T10:00:00Z',links:{original:url},...extra});
 const rows=[item('AI 蜘蛛侠风格短片爆火，报道声称百万播放','https://www.instagram.com/reel/Abcd123/'),item('AI 蜘蛛侠风格短片爆火，报道声称百万播放','https://www.instagram.com/reel/Abcd123/'),item('布布讲AI分享把实拍照片转成GTA风格的通用提示词','https://www.douyin.com/video/7712808775036206947',{category:'tip'}),item('普通模型发布','https://x.com/a/status/123'),item('AI 爆款动画复刻','https://www.instagram.com/explore/'),item('AI 爆款动画复刻','https://x.com/a/status/124',{publishedAt:'2026-11-01'}),item('AI 爆款动画复刻','https://x.com/a/status/125',{selected:false})];
 const batches=[{name:'AIPick',items:rows}];
 const data=JSON.parse(run('JSON.stringify(creativeDemandRows('+JSON.stringify(batches)+',Date.now()))'));
 assert.equal(data.length,2);assert.equal(data[0].platform,'Instagram');assert.equal(data[0].reportedTrend,true);assert.equal(data[1].reportedTrend,false);assert.equal(data[0].views,undefined);
 const html=run('creativeDemandMarkup('+JSON.stringify(batches)+',Date.now())');assert.match(html,/播放量待核实/);assert.match(html,/非爆款认证/);assert.doesNotMatch(html,/普通模型发布/);
});
test('seasonal creative examples survive date-name filtering without admitting discount offers or claiming viral reach',()=>{
 const {run}=setup({now:'2026-11-29T12:00:00+08:00'});
 const titles=['AI 黑五品牌短片制作案例','Black Friday creative ad workflow','Higgsfield Black Friday 75% OFF','Black Friday creative ad subscription discount','圣诞节套餐优惠'];
 const rows=titles.map((title,i)=>({title,selected:true,category:'tip',publishedAt:'2026-11-28T10:00:00Z',links:{original:'https://x.com/creator/status/'+(100+i)}}));
 const result=JSON.parse(run('JSON.stringify(creativeDemandRows('+JSON.stringify([{name:'AIPick',items:rows}])+',Date.now()))'));
 assert.deepEqual(result.map(r=>r.title),titles.slice(0,2));assert.ok(result.every(r=>r.seasonal&&!r.reportedTrend&&r.views===undefined));
 assert.deepEqual(JSON.parse(run('JSON.stringify('+JSON.stringify(rows)+'.map(innovationCreativeCase))')),[true,true,false,false,false]);
});
test('campaign planning is forward-looking, cross-year and region-aware',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const rows=JSON.parse(run('JSON.stringify(creativeCampaignCalendar(Date.now()))'));
 assert.equal(rows[0].title,'Cyber Monday 营销节点');assert.equal(rows[0].days,2);
 assert.equal(rows.find(r=>r.title==='Christmas').days,27);
 assert.equal(rows.find(r=>r.title==='春节 / Lunar New Year').day,'2027-02-06');
 assert.ok(rows.every(r=>r.days>=-7&&r.days<=90));const black=rows.find(r=>r.title==='Black Friday 营销节点');assert.equal(black.days,-1);assert.equal(black.stage,'D+1 · 复盘与沉淀');
 assert.ok(rows.findIndex(r=>r.title==='Cyber Monday 营销节点')<rows.findIndex(r=>r.title==='Black Friday 营销节点'));
 assert.equal(black.milestones.find(m=>m.offset===7).day,'2026-12-04');
 const later=JSON.parse(run("JSON.stringify(creativeCampaignCalendar(Date.parse('2026-12-05T12:00:00+08:00')))"));assert.ok(!later.some(r=>r.title==='Black Friday 营销节点'));
 const crossYear=JSON.parse(run("JSON.stringify(creativeCampaignCalendar(Date.parse('2027-01-01T12:00:00+08:00')))"));assert.equal(crossYear.find(r=>r.title==='Christmas').days,-7);
 const html=run('creativeCampaignMarkup(Date.now())');assert.match(html,/不是已立项活动/);assert.match(html,/已核对日期依据/);assert.match(html,/最近7天 · 复盘候选/);assert.match(html,/节点已过 1 天/);assert.match(html,/不虚构业绩/);
});

test('overseas and cross-market campaigns precede domestic-only events; estimated dates stay labeled',()=>{
 const {run}=setup({now:'2026-09-15T12:00:00+08:00'});
 const rows=JSON.parse(run('JSON.stringify(creativeCampaignCalendar(Date.now()))'));
 assert.ok(rows.some(r=>r.title==='Black Friday 营销节点'));
 assert.ok(rows.some(r=>r.title==='双11营销节点'&&r.priority==='domestic'));
 assert.ok(rows.findIndex(r=>r.title==='Black Friday 营销节点')<rows.findIndex(r=>r.title==='双11营销节点'));
 const future=JSON.parse(run("JSON.stringify(creativeCampaignCalendar(Date.parse('2026-12-01T12:00:00+08:00')))"));
 assert.ok(future.some(r=>r.title==='Ramadan 预计开始'&&r.approx===true));
});

test('campaign milestones convert planning dates into research handoffs without claiming completion',()=>{
 const {run}=setup({now:'2026-11-28T12:00:00+08:00'});
 const rows=JSON.parse(run('JSON.stringify(creativeCampaignCalendar(Date.now()))'));
 const christmas=rows.find(r=>r.title==='Christmas'),cyber=rows.find(r=>r.title==='Cyber Monday 营销节点');
 assert.equal(christmas.stage,'D-30 · 机会与能力研究');
 assert.equal(christmas.milestones.length,6);
 assert.equal(christmas.milestones.find(m=>m.offset===-30).day,'2026-11-25');
 assert.equal(christmas.milestones.find(m=>m.offset===-14).day,'2026-12-11');
 assert.equal(christmas.milestones.find(m=>m.offset===-7).day,'2026-12-18');
 assert.equal(christmas.milestones.find(m=>m.offset===-3).day,'2026-12-22');
 assert.equal(christmas.milestones.find(m=>m.offset===7).day,'2027-01-01');
 assert.match(christmas.milestones[0].status,/完成未知/);
 assert.match(cyber.stage,/D-3/);
 const html=run('creativeCampaignMarkup(Date.now())');
 assert.match(html,/复制研发任务单/);assert.match(html,/不强行上线/);assert.match(html,/非已立项或发布/);
 assert.equal(run('campaignPreparationStage(7)'),'D-7 · 成片与功能验收');
 assert.equal(run('campaignPreparationStage(0)'),'D-Day · 发布与观察');
});


test('Revid remains a direct external search link in hot and cases without importing private data',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=cases',now:'2026-11-28T12:00:00Z'});
 await run('loadAllForTests()');
 for(const mode of ['cases','hot']){
  run('state.briefingTab='+JSON.stringify(mode)+';render()');
  const html=node('content').innerHTML;
  assert.ok(html.includes('https://www.revid.ai/search'));
  assert.match(html,/Revid · 海外爆款搜索/);
  assert.doesNotMatch(html,/revidPersonalInput|data-revid-personal|导入个人 Revid|海外爆款 · 个人研究/);
 }
});

test('competitor card freshness is source coverage, not event or availability confirmation',()=>{
 const {run}=setup({now:'2026-11-29T12:00:00+08:00'});
 const app={sources:[{vendor:'Higgsfield',type:'dated-changelog',status:'observed',lastSuccessAt:'2026-11-29T01:00:00Z'},{vendor:'Higgsfield',type:'product-surface',status:'observed',lastSuccessAt:'2026-11-28T08:00:00Z'},{vendor:'Higgsfield',type:'product-surface',status:'probe-unavailable',lastSuccessAt:'2026-11-29T02:00:00Z'},{vendor:'Higgsfield',type:'navigation-only',status:'navigation-only'},{vendor:'Renoise',type:'navigation-only',status:'navigation-only'}]};
 const data=JSON.parse(run('JSON.stringify(competitorSourceReadStatus('+JSON.stringify(app)+',"Higgsfield",Date.now()))'));
 assert.equal(data.automatic,3);assert.equal(data.fresh,1);assert.equal(data.failed,1);assert.equal(data.navigation,1);assert.equal(data.last,'2026-11-29T02:00:00.000Z');
 const html=run('competitorSourceReadMarkup('+JSON.stringify(app)+',"Higgsfield",Date.now())');assert.match(html,/近12小时有效读源 1\/3/);assert.match(html,/1 个最近读取失败/);assert.match(html,/不代表完整更新覆盖/);
 assert.match(run('competitorSourceReadMarkup('+JSON.stringify(app)+',"Renoise",Date.now())'),/仅有导航入口/);
 assert.match(run('competitorSourceReadMarkup('+JSON.stringify(app)+',"ShotLab",Date.now())'),/尚无官方自动读源/);
});

test('legacy 3-day announcement URLs converge on seven-day model dynamics',async()=>{
 const {run,node}=setup({query:'?view=today&days=3&status=announcements',now:'2026-11-29T12:00:00+08:00'});await run('loadAllForTests()');
 assert.equal(run('state.releaseWindow'),'14');assert.equal(run('state.releaseMode'),'confirmed');assert.match(node('content').innerHTML,/模型动态/);
 assert.doesNotMatch(node('content').innerHTML,/data-release-mode="announcements"|<option value="3"/);
 assert.equal(run("currentChronicleTopics().some(t=>t.id==='product-gemini')"),false);assert.equal(run("currentChronicleTopics().some(t=>t.id==='google')"),true);
 run("setView('overview')");assert.match(node('content').innerHTML,/今日研究入口|竞品功能与工作流/);
});

test('overseas creative reading is visible from overview and competitor tabs, with seven-day original-post evidence',async()=>{
 const {run,node}=setup({now:'2026-11-29T12:00:00+08:00'});await run('loadAllForTests()');assert.match(node('content').innerHTML,/data-briefing-target="cases"/);
 run("setView('feeds',{briefingTab:'competitors'})");await run('ensureViewData()');assert.match(node('content').innerHTML,/data-briefing="cases">海外爆款/);
 run("setView('feeds',{briefingTab:'cases'})");await run('ensureViewData()');assert.match(node('content').innerHTML,/海外爆款与复刻线索/);assert.ok(node('content').innerHTML.includes('https://www.revid.ai/search'));
 const make=(title,url,day)=>({title,selected:true,publishedAt:day+'T08:00:00Z',links:{original:url}});const items=[make('AI 爆款动画复刻','https://x.com/a/status/123','2026-11-24'),make('AI 爆款动画复刻','https://x.com/a/status/124','2026-11-20'),make('AI 爆款动画复刻','https://www.douyin.com/video/123','2026-11-28')];const rows=JSON.parse(run('JSON.stringify(creativeDemandRows('+JSON.stringify([{name:'AIPick',items}])+',Date.now()))'));assert.equal(rows.length,2);assert.equal(rows[0].platform,'X');assert.ok(rows.every(r=>r.views===undefined));
});

 test('retired products cannot enter independent tracking cards or history',()=>{
 const {run}=setup();
 const config=JSON.parse(fs.readFileSync(path.join(root,'config/app-update-sources.json'),'utf8'));
 assert.ok(!config.sources.some(s=>['小云雀','Pippit'].includes(s.vendor)));
 assert.ok(!config.targetedDiscovery.queries.some(q=>['小云雀','Pippit'].includes(q.term)));
 assert.equal(run("trackingBrands.includes('小云雀')||trackingBrands.includes('Pippit')"),false);
 assert.equal(run("productChronicleTopics({},[]).some(t=>['product-xiaoyunque','product-pippit'].includes(t.id))"),false);
 });

 test('reviewed Jimeng launch accepts the specific legacy source alias without broadening other brands',()=>{
 const {run}=setup({now:'2026-11-29T15:00:00+08:00'});
 const config=JSON.parse(fs.readFileSync(path.join(root,'config/app-update-sources.json'),'utf8'));
 const item=config.reviewedObservations.find(e=>e.id==='jimeng-short-drama-studio-20261026-reviewed');
 const source=config.sources.find(s=>s.id==='jimeng');
 assert.equal(item.releaseDate,'2026-10-26');
 assert.equal(source.type,'visible-model-labels');
 const app={sources:[source],events:[],reviewedObservations:[item,{...item,id:'invalid',title:'Invalid duplicate evidence',verificationUrl:item.sourceUrl},{...item,id:'wrong-brand',brand:'Dreamina'}]};
 const rows=JSON.parse(run("JSON.stringify(productChronicleTopics("+JSON.stringify(app)+",[]).find(t=>t.id==='product-jimeng').milestones)"));
 assert.equal(rows.length,1);assert.equal(rows[0].date,'2026-10-26');assert.match(rows[0].verificationStatus,/媒体交叉报道/);
 assert.equal(run('competitorBriefRows('+JSON.stringify(app)+',[],{},Date.now()).length'),0);
 assert.equal(run("productChronicleTopics("+JSON.stringify(app)+",[]).some(t=>t.id==='product-dreamina')"),false);
 });

 test('official X account links recover unbranded product leads without confirming availability',()=>{
 const {run}=setup({now:'2026-11-29T15:00:00+08:00'});
 const social={brands:[{name:'LibTV',accounts:[{status:'verified',platform:'X',url:'https://x.com/LibTV_ai'}]},{name:'OiiOii',accounts:[{status:'review',platform:'X',url:'https://x.com/fake'}]},{name:'即梦 AI',accounts:[{status:'verified',platform:'X',url:'https://x.com/dreamina_ai'}]}]};
 const post=(title,url,publishedAt='2026-11-28T08:00:00Z')=>({providers:['AIPick'],item:{title,links:{original:url},publishedAt}});
 const reports=[post('Introducing our new canvas','https://twitter.com/LIBTV_AI/status/123?s=20'),post('New model beta preview','https://x.com/LibTV_ai/status/124'),post('New model coupon','https://x.com/LibTV_ai/status/125'),post('Introducing our new canvas','https://x.com/LibTV_ai_fake/status/126'),post('Introducing our new canvas','https://x.com/fake/status/127'),post('Introducing our new canvas','https://x.com/dreamina_ai/status/128'),post('Introducing our new canvas','https://x.com/LibTV_ai'),post('Introducing our new canvas','https://x.com.evil.example/LibTV_ai/status/129'),post('Introducing our new canvas','https://x.com/LibTV_ai/status/130',null),post('A cute cat made with our model','https://x.com/LibTV_ai/status/131')];
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows({},'+JSON.stringify(reports)+','+JSON.stringify(social)+',Date.now()))'));
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.brand==='LibTV'&&r.proof==='官方账号原帖线索 · 聚合摘要'));assert.ok(rows.some(r=>r.url==='https://x.com/libtv_ai/status/123'));assert.ok(rows.some(r=>r.kind==='预告 / 内测'));
 assert.equal(run('competitorResponseStatus('+JSON.stringify(rows)+').level'),'reported');
 });

 test('existing daily snapshots join competitor discovery with issue dates and original URLs only',()=>{
 const {run}=setup({now:'2026-11-29T15:00:00+08:00'});
 const digest={title:'AI 早报 2026-11-29',source:'橘鸦',fetchedAt:'2026-11-29T02:00:00Z',items:[{title:'TapNow 发布新功能',url:'https://example.org/tapnow'},{title:'LibTV 新功能',links:[{label:'原文',url:'https://example.org/libtv'}]},{title:'OiiOii 新功能',url:'https://daily.juya.uk/issues/2026-11-29/#1'}]};
 const items=JSON.parse(run('JSON.stringify(competitorDigestItems('+JSON.stringify(digest)+',Date.now()))'));
 assert.equal(items.length,2);assert.ok(items.every(x=>x.digestReportedOn==='2026-11-29'&&!x.publishedAt));
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows({},creatorRows([{name:"橘鸦早报",items:'+JSON.stringify(items)+'}],Date.now()),{},Date.now()))'));
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.proof==='日报刊期 · 非原帖发布日期'));
 assert.equal(run('competitorDigestItems('+JSON.stringify({...digest,title:'AI 早报 2026-11-01'})+',Date.now()).length'),0);
 });

 test('P0 targeted all-mode recalls substantive non-selected product updates only',()=>{
 const {run}=setup({now:'2026-11-29T16:30:00+08:00'});
 const make=(title,id,day='2026-11-28T06:00:00Z')=>({item:{title,publishedAt:day,selected:false,links:{original:'https://example.org/'+id}},providers:['AIPick']});
 const reports=[make('TapNow 新功能：表演迁移',1),make('OiiOii 接入 MAGI-2 模型',2),make('TapNow 模型优惠活动',3),make('TapNow 创作案例：视频制作',4),make('TapNow 新功能教程',5),make('TapNower 新功能上线',6),make('Renoise 发布新功能',7,null)];
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows({},'+JSON.stringify(reports)+',{},Date.now()))'));
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.proof==='相关报道 · 非官方确认'));
 assert.equal(new URL(run("creatorApiUrl('AIPick','competitors','TapNow')")).searchParams.get('mode'),'all');
 assert.equal(new URL(run("creatorApiUrl('AIPick','competitors','')")).searchParams.get('mode'),'selected');
 assert.equal(new URL(run("creatorApiUrl('AIPick','vendors','')")).searchParams.get('mode'),'selected');
 });

 test('P0 known story expansion returns non-selected child reports to competitor reading once',async()=>{
 const {run,ctx}=setup({now:'2026-11-29T16:30:00+08:00'});
 const link='https://aihot.news/story/magi-sample',other='https://aihot.news/story/other-sample';
 const result={sources:{AIHOT:{data:{items:[{title:'Higgsfield 接入 MAGI-2 模型',publishedAt:'2026-11-28T06:00:00Z',links:{story:link}},{title:'Higgsfield 发布新功能',publishedAt:'2026-11-27T06:00:00Z',links:{story:other}}]}}}};
 run('creatorPrivate["competitors|Higgsfield"]='+JSON.stringify(result));
 assert.equal(run('creatorStoryCandidate('+JSON.stringify(result)+',"Higgsfield",Date.now())'),link);
 let calls=[];ctx.mockRequest=async(url)=>{calls.push(url);return {ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify({story:{publicId:'magi-sample',title:'MAGI-2',reports:[{title:'Higgsfield 接入 MAGI-2 模型',selected:false,publishedAt:'2026-11-28T06:00:00Z',links:{original:'https://example.org/integration'}},{title:'LibTV 发布新功能',selected:false,publishedAt:'2026-11-27T06:00:00Z',links:{original:'https://example.org/canvas'}},{title:'LibTV 模型优惠活动',selected:false,publishedAt:'2026-11-27T06:00:00Z',links:{original:'https://example.org/promo'}},{title:'LibTV 发布未来功能',publishedAt:'2026-11-30T06:00:00Z',links:{original:'https://example.org/future'}},{title:'LibTV 发布新功能',publishedAt:'2026-11-27T06:00:00Z',links:{original:'https://example.org/canvas?utm_source=dup'}}]}})}};
 await run('creatorExpandOneStory('+JSON.stringify(result)+',"Higgsfield",Date.now(),mockRequest)');assert.equal(calls.length,1);assert.equal(calls[0],'https://aihot.news/api/v1/stories/magi-sample');
 const batches=JSON.parse(run('JSON.stringify(creatorStoryBatches(Date.now()))'));assert.equal(batches[0].items.length,3);
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows({},creatorRows(creatorStoryBatches(Date.now()),Date.now()),{},Date.now()))'));assert.equal(rows.length,2);assert.ok(rows.every(r=>r.proof==='合集子报道 · 非官方确认'));
 assert.equal(run('competitorResponseStatus('+JSON.stringify(rows)+').level'),'reported');
 assert.equal(run('creatorStoryCandidate('+JSON.stringify(result)+',"Higgsfield",Date.now())'),other);
 assert.equal(run('creatorStoryCandidate('+JSON.stringify(result)+',"Updream",Date.now())'),null);
 });

 test('explicit lifecycle notice never becomes confirmed model integration',()=>{
 const {run}=setup({now:'2026-11-29T17:00:00+08:00'});
 assert.equal(run("competitorEventType('LibTV Seedance 2.0 模型即将下架')"),'下架 / 停服通知');
 assert.equal(run("competitorEventType('LibTV 模型下架风险实测')"),'实测 / 创作案例');
 assert.equal(run("competitorEventType('LibTV 接入 MAGI-2')"),'模型接入');
 const app={sources:[{id:'libtv-home',vendor:'LibTV',entries:{a:{featureName:'MAGI-2 模型即将下架',surfaceStage:'lifecycle-notice',claimType:'first-party-product-surface',lastObservedAt:'2026-11-29T08:00:00Z',visibleInLatestRead:true}}}],targetedDiscovery:{queries:[{modelWatch:true,term:'MAGI-2',publisherCalendarDay:'2026-11-24'}]},events:[{sourceId:'libtv-home',claimType:'first-party-product-surface',kind:'new-product-surface',surfaceStage:'lifecycle-notice',featureName:'MAGI-2 模型即将下架',observedAt:'2026-11-29T08:00:00Z',sourceUrl:'https://www.liblib.tv/'}]};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(app)+',[],{},Date.now()))'));
 assert.equal(rows.length,1);assert.equal(rows[0].kind,'下架 / 停服通知');assert.notEqual(run('competitorResponseStatus('+JSON.stringify(rows)+').level'),'confirmed');
 });


test('creative signals prioritize overseas, 72-hour freshness, then reported virality',()=>{
 const {run}=setup({now:'2026-11-29T12:00:00+08:00'});
 const item=(title,id,day,domestic=false)=>({title,selected:true,category:'tip',publishedAt:day,links:{original:domestic?'https://www.douyin.com/video/'+id:'https://x.com/creator/status/'+id}});
 const rows=[item('AI 爆款动画复刻',101,'2026-11-24T12:00:00Z'),item('AI 黑五品牌短片制作案例',102,'2026-11-28T12:00:00Z'),item('AI 爆款动画复刻',103,'2026-11-27T12:00:00Z'),item('AI 爆款动画复刻',104,'2026-11-29T01:00:00Z',true)];
 const batches=[{name:'AIPick',items:rows}];
 const data=JSON.parse(run('JSON.stringify(creativeDemandRows('+JSON.stringify(batches)+',Date.now()))'));
 assert.deepEqual(data.map(r=>r.url.split('/').pop()),['103','102','101','104']);
 const html=run('creativeDemandMarkup('+JSON.stringify(batches)+',Date.now())');
 assert.match(html,/72小时内/);assert.match(html,/7天补充/);
});

test('current product capability evidence stays separate from dates and recent news',async()=>{
 const {run,node}=setup({query:'?view=topics&topic=product-renoise',now:'2026-11-29T12:00:00+08:00'});await run('loadAllForTests()');
 const config=JSON.parse(fs.readFileSync(path.join(root,'config/app-update-sources.json'),'utf8'));
 const good=config.reviewedObservations.find(e=>e.id==='rn-current-agent');
 const bad=[{...good,id:'bad-index',title:'Unverified index',observationMethod:'官方页面搜索索引'},{...good,id:'bad-domain',title:'Bad domain',sourceUrl:'https://example.com/agent'}];
 run('state.appUpdates='+JSON.stringify({sources:config.sources,events:[],reviewedObservations:config.reviewedObservations.concat(bad)})+';render()');
 assert.doesNotMatch(node('content').innerHTML,/Unverified index|Bad domain/);
 assert.equal(run("productChronicleTopics(state.appUpdates,[]).find(t=>t.id==='product-renoise').milestones.length"),0);
 assert.ok(run("productChronicleTopics(state.appUpdates,[]).find(t=>t.id==='product-oiioii').milestones.some(r=>r.date==='2026-06-16'&&r.historicalObservation)"));
 assert.ok(!run("competitorBriefRows(state.appUpdates,[],{},Date.now()).some(r=>r.title.includes('Renoise 插件 1.0.0'))"));
 assert.ok(config.sources.every(s=>!['Pippit','小云雀'].includes(s.vendor)));
});

test('video capability comparison resolves exact canonical IDs and retains mode-specific evidence',async()=>{
 const {run,node,requested}=setup({query:'?view=models&category=video'});await run('loadAllForTests()');
 assert.ok(requested.includes('model-capabilities.json'));assert.match(node('content').innerHTML,/视频模型能力对比/);
 const rows=JSON.parse(run('JSON.stringify(capabilityRows(libraryModels()).map(r=>({id:r.version.id,record:r.record})))'));assert.equal(rows.length,10);assert.equal(rows.find(r=>r.id==='grok-imagine-video-1-5-lite').record.specs.images,'不支持多参考；支持图生视频');
 assert.equal(rows.find(r=>r.id==='seedance-2-5').record.specs.resolution,'4K · 10bit');assert.equal(rows.find(r=>r.id==='seedance-2-5').record.specs.images,30);assert.match(rows.find(r=>r.id==='grok-imagine-video-1-5').record.limits,/720p/);
 run("openModelDetails('seedance','seedance-2-5')");await run('ensureViewData()');assert.match(node('content').innerHTML,/官方接口能力/);assert.match(node('content').innerHTML,/doubao-seedance-2-5-260628/);
 assert.equal(run("capabilityValue({specs:{}},'fps')"),'暂无数据');assert.equal(run("capabilityValue({specs:{},officialNotStated:['images']},'images')"),'官方未注明');assert.equal(run("capabilityValue({specs:{images:0}},'images')"),'不支持');
});
test('missing capability snapshot is not reported as unsupported; overview stays lightweight',async()=>{
 const {run,requested,node}=setup();await run('loadData()');assert.ok(!requested.includes('model-capabilities.json'));
 run("state.modelCategory='video';state.dataErrors['model-capabilities.json']='HTTP 503'");
 assert.match(run('videoCapabilityComparison([])'),/暂未读取成功/);
 assert.match(run("versionCapabilityMarkup({category:'video',id:'seedance'},{id:'seedance-2-5'})"),/暂未读取成功/);
});

test('a model maker posting about itself is not counted as adopting its own model',()=>{
 const {run}=setup({query:'',now:'2026-12-22T05:00:00Z'});
 const rows=[['Runway','PixVerse V7'],['Flova','PixVerse V7'],['LibTV','PixVerse V7'],['PixVerse','Seedance 2.6 Has Arrived on PixVerse!'],['Pika','Seedance 2.6 on Pika'],['Runway','Seedance 2.6']]
  .map(([brand,name])=>({brand,name,day:'2026-12-20',t:'',area:'',note:'',url:'https://example.com/'+brand}));
 const html=run('briefTogether('+JSON.stringify(rows)+',Date.now()).join("")');
 assert.match(html,/都上了 PixVerse 7：Runway、Flova、LibTV</);assert.match(html,/都上了 Seedance 2\.6：[^<]*PixVerse/);
});

test('a release bundling several things is listed under a model by that model, and clip length is not a version',()=>{
 const {run}=setup({query:'',now:'2026-12-22T05:00:00Z'});
 const row=(brand,name,note='')=>({brand,name,day:'2026-12-20',t:'',area:'',note,url:'https://example.com/'+brand});
 const html=run('briefTogether('+JSON.stringify([row('Runway','PixVerse V7'),row('LibTV','PixVerse V7'),row('ChatCut','Moving masks, PixVerse V7','新增会跟随的蒙版；接入 PixVerse V7。'),
  row('Runway','HappyWan'),row('LibTV','HappyWan'),row('ChatCut','HappyWan 45s video generation')])+',Date.now()).join("")');
 assert.match(html,/ChatCut 12-20 · 接入 PixVerse 7/);assert.doesNotMatch(html,/蒙版/);
 assert.match(html,/3 家[\s\S]*都上了 HappyWan：/);assert.doesNotMatch(html,/HappyWan 45：/);
});

test('shared moves keep real dates, name model variants, and leave out look-alikes',()=>{
 const {run}=setup({query:'',now:'2026-12-22T05:00:00Z'});
 const row=(brand,name,day='2026-12-18')=>({brand,name,day,t:'',area:'',note:'',url:'https://example.com/'+brand});
 const html=run('briefTogether('+JSON.stringify([row('Runway','Muse Image 2','2026-12-16'),row('Pika','Muse 2'),row('Higgsfield','Muse Video 2'),row('Higgsfield','Isekai：把照片变成动漫礼物'),row('TapNow','Animation Studio'),row('即梦','漫画工作室')])+',Date.now()).join("")');
 assert.match(html,/都上了 Muse 2 系列（含 Image、Video）：[^<]*<\/span><small>3 天内/);assert.doesNotMatch(html,/动漫 \/ 漫画工作室/);
 const old=run("followEvents({reviewedObservations:[{brand:'LibTV',title:'LibTV 正式推出',releaseDate:'2026-03-18',observedOn:'2026-12-18',sourceUrl:'https://example.com/a'}]},{},30,Date.now())");
 assert.equal(old[0].day,'2026-03-18');assert.equal(old[0].recent,false);assert.equal(old[0].observed,false);
});

test('desktop apps read as one shared move, and brands that had one earlier are named',()=>{
 const {run}=setup({query:'',now:'2026-12-22T05:00:00Z'});
 const row=(brand,name,day='2026-12-18')=>({brand,name,day,t:'',area:'',note:'',url:'https://example.com/'+brand});
 const now=[row('LibTV','LibTV 桌面端上线'),row('即梦','即梦推出 PC 客户端'),row('Flova','Koda for Desktop is here!'),row('Pika','桌面壁纸模板')];
 const past=[row('TapNow','Download TapNow Desktop for Windows','2026-08-25'),row('LibTV','LibTV 桌面端内测','2026-07-01'),row('Runway','Desktop','2026-06-01')];
 const html=run('briefTogether('+JSON.stringify(now)+',Date.now(),'+JSON.stringify(past)+').join("")');
 assert.match(html,/3 家<\/b><span>都在做桌面端：[^<]*<\/span>/);assert.doesNotMatch(html,/Pika/);
 const earlier=html.slice(html.indexOf('更早就有'));
 assert.match(earlier,/TapNow 2026-08-25/);assert.match(earlier,/Runway 2026-06-01/);assert.doesNotMatch(earlier,/LibTV/);
});

test('a product launch video stands alone; model demos stay folded; a reviewed record replaces its own video',()=>{
 const {run}=setup({query:'',now:'2026-12-22T05:00:00Z'});
 const video=(id,name,zh)=>({sourceId:'s',featureName:name,semanticTitleZh:zh,claimType:'first-party-product-video',updateType:'product-demo',videoPublishedAt:'2026-12-21T03:00:00Z',sourceUrl:'https://www.youtube.com/watch?v='+id});
 const app={sources:[{id:'s',vendor:'Flova'}],events:[video('a','Day 1 🚀 Nova for Desktop is here!','第1天 🚀 桌面版 Nova 来了！'),video('b','Kling 4.5 is here on Flova','Kling 4.5 来了'),video('c','How to cut a trailer','预告片怎么剪')]};
 const list=doc=>run('briefItems(followEvents('+JSON.stringify(doc)+',{},30,Date.now())).map(function(y){return y.v?y.v.length+" 条视频":y.title})');
 assert.deepEqual([...list(app)].sort(),['2 条视频','桌面版 Nova 来了'].sort());
 const reviewed={...app,reviewedObservations:[{brand:'Flova',title:'桌面版 Nova 上线',releaseDate:'2026-12-21',observedOn:'2026-12-22',sourceUrl:'https://nova.example/',announcementUrl:'https://www.youtube.com/watch?v=a'}]};
 assert.deepEqual([...list(reviewed)].sort(),['2 条视频','桌面版 Nova 上线'].sort());
});

test('Renoise gap block lists only what competitors have and we do not, and escapes data',()=>{
 const {run}=setup({query:'',now:'2026-12-22T05:00:00Z'});
 const c=[{brand:'Runway',title:'<img src=x>',url:'https://r.example/x',day:'2026-12-16',observed:false}];
 run('state.gap='+JSON.stringify({schema:'renoise-gap/v1',models:[
  {name:'Muse Image 2',renoise:{level:'none'},competitors:c},{name:'Midjourney V9',renoise:{level:'family',title:'Midjourney',url:'https://renoise.ai/models/midjourney'},competitors:c},
  {name:'Seedance 2.6',renoise:{level:'version'},competitors:c},{name:'Hy Image3.5',renoise:{level:'none'},competitors:[]}],
  features:[{name:'模型竞技场',renoise:{level:'none'},competitors:c},{name:'短剧',renoise:{level:'page'},competitors:c}]}));
 const out=run('briefGapBlock()');
 assert.match(out,/Muse Image 2/);assert.match(out,/有同系列，没看到这一版/);assert.match(out,/模型竞技场/);
 assert.doesNotMatch(out,/Seedance 2\.6|Hy Image3\.5|短剧|<img/);
 run('state.chances='+JSON.stringify({schema:'opportunities/v2',picks:['m'],cards:[{id:'m',title:'Muse Image 2',fact:'Runway 已上线',ours:{text:'没看到',url:''},suggestion:'可考虑：接入'},{id:'n',title:'没选上',fact:'',ours:{text:''},suggestion:''}]}));
 assert.match(run('briefChanceBlock()'),/今日机会[\s\S]*Muse Image 2[\s\S]*可考虑：接入/);assert.doesNotMatch(run('briefChanceBlock()'),/没选上/);
 assert.doesNotMatch(run('briefGapBlock()'),/Muse Image 2/,'a card on top is not listed again below');
 run('state.chances=null');assert.equal(run('briefChanceBlock()'),'');
 run('state.gap=null');assert.equal(run('briefGapBlock()'),'');
});

test('cloud-read YouTube counts replace older snapshots and the page dates each group',async()=>{
 const {run}=setup({query:'?view=social'});
 run(`state.social={brands:[{id:'k',accounts:[{platform:'YouTube',status:'verified',url:'https://y/@k',followers:1,snapshotLabel:'2026-12-20 · x'},{platform:'X',status:'verified',url:'https://x/k',followers:2,snapshotLabel:'2026-12-20 · x'}]}]};state.youtube={'https://y/@k':{followers:776000,followersDisplay:'77.6万',day:'2026-12-22'}};youtubeFollowers()`);
 assert.equal(run('state.social.brands[0].accounts[0].followersDisplay'),'77.6万');assert.equal(run('state.social.brands[0].accounts[1].followers'),2);
 assert.equal(run('socialSnapshotDates(state.social.brands[0].accounts)'),'粉丝数更新于 YouTube 2026-12-22 · 其他平台 2026-12-20');
 run("state.youtube['https://y/@k']={followers:3,followersDisplay:'3',day:'2026-12-19'};youtubeFollowers()");
 assert.equal(run('state.social.brands[0].accounts[0].followers'),776000,'an older cloud count never wins');
});

test('removed minor platforms stay out of history while reviewed evidence guards still hold',async()=>{
 const {run,node}=setup({query:'?view=topics',now:'2026-11-29T20:00:00+08:00'});await run('loadAllForTests()');
 const cfg=JSON.parse(fs.readFileSync(path.join(root,'config/app-update-sources.json'),'utf8'));
 const app={sources:cfg.sources,events:[],reviewedObservations:cfg.reviewedObservations};
 run('state.appUpdates='+JSON.stringify(app)+';render()');
 assert.doesNotMatch(JSON.stringify(cfg),/shotlab|updream|dreamina/i);
 for(const id of ['product-shotlab','product-updream','product-dreamina','cursor','zhipu','tencent'])assert.equal(run('currentChronicleTopics().some(t=>t.id==='+JSON.stringify(id)+')'),false);
 const good=cfg.reviewedObservations.find(x=>x.id==='oiioii-2-0-20260616-reviewed');
 const bad={...app,reviewedObservations:[{...good,verificationUrl:good.sourceUrl},{...good,releaseDate:'2026-06-16'}]};
 assert.equal(run('productChronicleTopics('+JSON.stringify(bad)+',[]).find(t=>t.id==="product-oiioii").milestones.length'),0);
 assert.ok(run('competitorBriefRows(state.appUpdates,[],{},Date.now()).every(r=>r.title!=="MiniMax H3 接入公告")'));
 // The reviewed configuration is persisted on main only after collection;
 // exercise it before deployment, not only with the old committed snapshot.
 run('buildGlobalIndex()');
 assert.equal(run("globalIndex.some(x=>['release','topic','social'].includes(x.type)&&/待复核|待核验/.test(x.meta))"),false);
 assert.equal(run("globalIndex.some(x=>x.type==='topic'&&x.title==='MiniMax H3 接入公告')"),false);
 assert.ok(run("globalIndex.some(x=>x.type==='topic'&&x.title==='Renoise')"));assert.equal(run("globalIndex.some(x=>x.type==='topic'&&/^(ShotLab|Updream|Dreamina)$/.test(x.title))"),false);
 assert.ok(run("globalIndex.some(x=>x.type==='topic'&&x.title==='OiiOii 2.0：智能画布、拉片复刻与 Skill 库')"));
 run("setView('topics',{activeTopic:'product-renoise'});render()");assert.doesNotMatch(node('content').innerHTML,/原页待复核|MiniMax H3 接入公告/);
 assert.equal(run("publishedChronicleNode({title:'Mixed status',date:'2026-11-28',url:'https://example.com/a',verificationStatus:'已核实 · 原页待复核'})"),false);
});

test('product and model summaries show meaningful Chinese text before expanding without promoting evidence',async()=>{
 const {run}=setup({query:'?view=topics&topic=product-higgsfield',now:'2026-11-29T20:00:00+08:00'});await run('loadAllForTests()');
 const event={sourceId:'higgsfield-changelog',sourceUrl:'https://higgsfield.ai/creator-hub/changelog',publisherCalendarDay:'2026-11-20',claimType:'first-party-product-changelog',featureName:'Editing Room',updateType:'product-release'};
 assert.match(run('productReadingSummary('+JSON.stringify(event)+',[])'),/指定片段|选定片段/);
 assert.match(run('productReadingSummary('+JSON.stringify({...event,sourceUrl:'https://example.org/other'})+',[])'),/暂无可靠/);
 assert.match(run('productReadingSummary('+JSON.stringify({...event,featureName:'Mystery Studio'})+',[])'),/暂无可靠/);
 assert.match(run("modelReadingSummary({summary:'支持原生音视频生成。'},[])"),/原生音视频/);
 assert.match(run("modelReadingSummary({summary:'Official update'},[])"),/暂无可靠/);
 const app={sources:[{id:event.sourceId,url:event.sourceUrl,vendor:'Higgsfield',role:'competitor'}],events:[event]};
 run('state.appUpdates='+JSON.stringify(app));
 assert.match(run("topicMilestoneMarkup(currentChronicleTopics().find(t=>t.id==='product-higgsfield'))"),/reading-summary[^>]*>在原视频选定片段/);
 assert.match(run("competitorBriefRows(state.appUpdates,[],{},Date.now()).find(r=>r.title==='Editing Room').note"),/局部编辑/);
});

test('reviewed plugin updates and MAGI integration preserve exact source and date, with honest missing-model fallback',()=>{
 const {run}=setup();
 const recent=[["renoise-plugin-releases","2026-11-24","Renoise Agent 插件 1.33.1 · Midjourney defaults to 2K and returns four images per task","Midjourney 路由默认采用 2K 输出，每次生成任务返回四张图供选择。","https://github.com/renoise-ai/renoise-plugins-official/releases/tag/renoise--v1.33.1"],["renoise-plugin-releases","2026-11-24","Renoise Agent 插件 1.33.0 · route exact style matching to MJ style reference","精准风格匹配改用 Midjourney 风格参考参数，系列作品可复用同一参考图，而不是仅用文字描述风格。","https://github.com/renoise-ai/renoise-plugins-official/releases/tag/renoise--v1.33.0"],["renoise-plugin-releases","2026-11-25","Renoise Agent 插件 1.33.2 · check a user's image before using it as a reference","使用参考图前检查画质；保留人物、产品等身份信息并先修正瑕疵，纯风格参考可改用文字描述。","https://github.com/renoise-ai/renoise-plugins-official/releases/tag/renoise--v1.33.2"],["renoise-plugin-releases","2026-11-23","Renoise Agent 插件 1.32.0 · route Suno V6 Replace Section","支持通过 Suno V6 重写歌曲指定时间段；返回重新生成的片段而非完整歌曲，提交前需明确这一点。","https://github.com/renoise-ai/renoise-plugins-official/releases/tag/renoise--v1.32.0"],["renoise-plugin-releases","2026-11-25","Renoise Agent 插件 1.33.3 · route MAGI-2 and check a named model before calling it unavailable","新增 MAGI-2 的视频任务路由与提示词指引；用户指定未列在指南中的模型时，Agent 先查询模型或估算接口，再判断是否可用。","https://github.com/renoise-ai/renoise-plugins-official/releases/tag/renoise--v1.33.3"],["libtv-codex-plugin","2026-11-27","LibTV Codex 插件 1.1.0 · 新增 libtv-use 顶层通用创作与模型路由技能","新增 libtv-use 通用创作入口，统一生图、生视频、音频、多模型评测、画布及资产管理，并按意图分流到导演提案、白模运镜和配乐广告 Skill。","https://github.com/liblib-ai/marketplace/commit/742d09d219629b74322226145d957734df9dd8a9"],["higgsfield-changelog","2026-11-24","MAGI-2","Higgsfield 日志宣布接入 MAGI-2，支持音视频联合生成及局部编辑；公告列出 1080p、25 fps、4–30 秒，单次最多参考 10 图、5 视频、5 音频，并支持首尾帧。","https://higgsfield.ai/creator-hub/changelog"]];
 for(const [sourceId,publisherCalendarDay,featureName,expected,sourceUrl] of recent){
  const e={sourceId,publisherCalendarDay,featureName,sourceUrl,claimType:sourceId==='higgsfield-changelog'?'first-party-product-changelog':'first-party-plugin-release',updateType:sourceId==='higgsfield-changelog'?'model-integration':'product-release'};
  assert.equal(run('productReadingSummary('+JSON.stringify(e)+',[])'),expected);
  assert.notEqual(run('productReadingSummary('+JSON.stringify({...e,sourceUrl:'https://example.org/unrelated'})+',[])'),expected);
 }
 assert.match(run("modelReadingSummary({modelFamilyId:'x',modelVersionId:'v'},[{id:'x',versions:[{id:'v',note:'English only'}]}])"),/暂无可靠中文能力概述/);
});

test('recent refined product summaries retain exact evidence identity and operational qualifications',()=>{
 const {run}=setup();
 const rows=[["flova-changelog","2026-11-24","Audio processing and track separation","支持整段媒体或时间线片段的人声、背景音乐移除及人声、音乐、音效分轨；片段处理后可替换原片段并对齐独立音轨。","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-24","Video and timeline audio translation","可将视频中中文或英文对白翻译为选定语言，保留原画；整段剪辑翻译会另生成视频及可编辑副本，原剪辑不变。","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-23","Submit generation and upscale tasks in parallel","排队或运行中的生成、超分任务可按相同参数再次提交；原任务继续，新任务独立执行。","https://www.flova.ai/en/docs/changelog/"],["higgsfield-changelog","2026-11-24","MAGI-2","Higgsfield 日志宣布接入 MAGI-2，支持音视频联合生成及局部编辑；公告列出 1080p、25 fps、4–30 秒，单次最多参考 10 图、5 视频、5 音频，并支持首尾帧。","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-26","Seedream 5.5 now supports 4K","Seedream 5.5 图像输出新增 4K 选项，与原 1K、1.5K、2K 并列；公告注明当时美国地区不可用。","https://higgsfield.ai/creator-hub/changelog"]];
 for(const [sourceId,publisherCalendarDay,featureName,expected,sourceUrl] of rows){
  const e={sourceId,publisherCalendarDay,featureName,sourceUrl,claimType:'first-party-product-changelog',updateType:featureName==='MAGI-2'?'model-integration':'product-update'};
  const read=v=>run('productReadingSummary('+JSON.stringify(v)+',[])');
  assert.equal(read(e),expected,featureName);
  assert.notEqual(read({...e,sourceUrl:'https://example.org/unrelated'}),expected,featureName);
  assert.notEqual(read({...e,publisherCalendarDay:'2026-11-01'}),expected,featureName);
 }
});

test('November reviewed feature descriptions are bound to the exact original event',()=>{
 const {run}=setup();
 const rows=[["higgsfield-changelog","2026-11-18","Gemini 4 Neon","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-17","Kling Image 4.0","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-09","Fable 5.2","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-09","Seedream 5.5","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-09","Ads Studio now creates video ads","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-06","Inkling 2 Small","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-05","Gemini Omni Flash 1.2","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-05","GPT Image 2.6","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-12","Seedance 2.5 Flash","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-11","Seedance 2.5 now supports 4K","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-10","Gemini 4 Carbon","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-13","Higgsfield GPU Harness","https://higgsfield.ai/creator-hub/changelog"],["higgsfield-changelog","2026-11-02","Higgsfield Mangaka","https://higgsfield.ai/creator-hub/changelog"],["flova-changelog","2026-11-19","Expert mode for music generation","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-20","Standalone video upscaler","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-20","Upload spreadsheet documents","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-20","Start a project with a Skill","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-20","Remember project grid layout","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-20","Creative recommendations on the home page","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-18","Team collaboration in projects and the asset library","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-18","Enable up to 40 Skills per project","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-18","Use Flova in Qoder","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-18","See who generated media and last edited a draft","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-17","Skill marketplace upgrade","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-14","Seedance 2.5 Flash is here","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-13","Document reading and editing improvements","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-13","GPT Image 2.6 is here","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-13","Next-message suggestions for free users","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-13","Jump to unread conversations","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-09","Flova for Agents is here","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-09","Paste screenshots in Quick Chat","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-09","Add an Agent reply to the conversation","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-06","Seedance 2.5 sample mode","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-06","Set a project cover from a video frame","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-05","OmniHuman 2.0 lip-sync video","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-04","Select groups and sequences with a selection box","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-04","Jump between turns in long conversations","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-03","Predict your next message","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-03","More aspect ratios for GPT images","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-02","Folder uploads","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-02","Generation settings history comparison","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-02","Kling 4.0 series support","https://www.flova.ai/en/docs/changelog/"],["flova-changelog","2026-11-16","Profile management","https://www.flova.ai/en/docs/changelog/"],["higgsfield-skills-features","2026-11-05","Higgsfield Skills · default to GPT Image 2.6 with native GIF and SVG","https://github.com/higgsfield-ai/skills/pull/17"],["flova-changelog","2026-11-04","Choose whether to continue after the conversation allowance is used","https://www.flova.ai/en/docs/changelog/"],["higgsfield-changelog","2026-11-26","Seedream 5.5 now supports 4K","https://higgsfield.ai/creator-hub/changelog"]];
 for(const [sourceId,publisherCalendarDay,featureName,sourceUrl] of rows){
  const e={sourceId,publisherCalendarDay,featureName,sourceUrl,claimType:'first-party-product-changelog',updateType:'product-update'};
  const actual=run('productReadingSummary('+JSON.stringify(e)+',[])');
  assert.ok(/[\u3400-\u9fff]/.test(actual)&&!actual.startsWith('暂无可靠'),featureName);
  assert.notEqual(run('productReadingSummary('+JSON.stringify({...e,sourceUrl:'https://example.org/wrong'})+',[])'),actual,featureName);
 }
});

test('literal capability facts and historical Chinese search terms preserve original evidence',async()=>{
 const {run}=setup();
 const base={sourceId:'higgsfield-changelog',sourceUrl:'https://higgsfield.ai/creator-hub/changelog',publisherCalendarDay:'2026-08-06',claimType:'first-party-product-changelog',updateType:'product-improvement'};
 const read=e=>run('productReadingSummary('+JSON.stringify(e)+',[])');
 assert.match(read({...base,featureName:'Example Model 3.1 now supports 4K'}),/4K 分辨率/);
 assert.match(read({...base,featureName:'Spanish language support'}),/西班牙语/);
 assert.match(read({...base,featureName:'TXT upload limit increased to 50MB'}),/50 MB/);
 assert.match(read({...base,featureName:'Mystery Studio'}),/暂无可靠/);
 assert.match(read({...base,featureName:'Example Model 3.1 now supports 4K',claimType:'external-product-report'}),/暂无可靠/);
 await run('loadAllForTests()');
 run('buildGlobalIndex()');
 assert.ok(run("globalIndex.some(x=>x.type==='topic'&&x.title==='Adobe After Effects plugin in Supercomputer and Higgsfield MCP'&&x.plain.includes('关键帧'))"));
});

test('earliest adoption evidence excludes pre-launch claims, promotion, own product and preserves same-day ties',()=>{
 const {run}=setup({now:'2026-11-29T13:00:00Z'});
 const rows=[
 {brand:'Higgsfield',day:'2026-11-23',kind:'模型接入',proof:'官方日志',url:'https://example.org/pre'},
 {brand:'TapNow',day:'2026-11-24',kind:'模型接入 / 宣发',proof:'官方社媒原帖',url:'https://example.org/promo'},
 {brand:'Renoise',day:'2026-11-24',kind:'模型接入',proof:'官方日志',url:'https://example.org/own'},
 {brand:'LibTV',day:'2026-11-25',kind:'模型接入',proof:'官方日志',url:'https://example.org/lib'},
 {brand:'Flova',day:'2026-11-25',kind:'模型接入',proof:'官方日志',url:'https://example.org/flova'},
 {brand:'OiiOii',day:'2026-11-26',kind:'模型接入',proof:'官方日志',url:'https://example.org/later'}];
 const expr='earliestIntegrationEvidence('+JSON.stringify(rows)+',"2026-11-24",Date.now())';
 const result=JSON.parse(run('JSON.stringify('+expr+')'));
 assert.equal(result.day,'2026-11-25');assert.deepEqual(result.brands,['Flova','LibTV']);
 assert.match(run('integrationEvidenceMarkup('+expr+')'),/同日，不排序/);
 assert.match(run('integrationEvidenceMarkup('+expr+')'),/不代表行业实际首发/);
 assert.equal(run('earliestIntegrationEvidence('+JSON.stringify(rows.slice(0,3))+',"2026-11-24",Date.now())'),null);
});


test('daily research focus displays bounded dated official summaries without new requests',async()=>{
 const {run,node,requested}=setup({now:'2026-11-29T12:00:00+08:00'});
 await run('loadData()');
 run('state.modelReleaseData.researchFocus='+JSON.stringify({asOf:'2026-11-29',competitorUpdates:[{brand:'LibTV',title:'Reference Layout',day:'2026-11-28',sourceUrl:'https://example.org/official',basis:'在创作画布中保存和复用相机布局。'}]})+';render()');
 assert.match(node('content').innerHTML,/在创作画布中保存和复用相机布局/);
 assert.match(node('content').innerHTML,/https:\/\/example.org\/official/);
 assert.equal(requested.length,6);
 run("state.modelReleaseData.researchFocus.asOf='2026-11-01';render()");
 assert.doesNotMatch(node('content').innerHTML,/在创作画布中保存和复用相机布局/);
});


test('compact daily research prioritizes one experiment, folds other evidence and retains all routes',async()=>{
 const {run,node,requested}=setup({now:'2026-11-29T12:00:00+08:00'});
 await run('loadData()');
 const focus={asOf:'2026-11-29',competitorUpdates:[
  {brand:'LibTV',title:'Agent routing',day:'2026-11-27',sourceUrl:'https://example.org/routing',basis:'统一生图、生视频及音频，支持按意图分流和模型路由。'},
  {brand:'Higgsfield',title:'Image output',day:'2026-11-26',sourceUrl:'https://example.org/image',basis:'图像新增4K分辨率选项。'},
  {brand:'Flova',title:'Dialogue translation',day:'2026-11-25',sourceUrl:'https://example.org/audio',basis:'对白翻译并生成可编辑副本。'}
 ]};
 run('state.modelReleaseData.researchFocus='+JSON.stringify(focus)+';render()');
 const content=node('content').innerHTML, section=content.slice(content.indexOf('今日研究入口'),content.indexOf('近 7 天 · 新模型发布'));
 assert.ok(section.indexOf('验证多模态 Agent 意图路由')<section.indexOf('Agent routing'));
 assert.match(section,/<details class="source-health"><summary>其余近期官方记录 · 2 条<\/summary>/);
 assert.match(section,/图像新增4K分辨率选项/);assert.match(section,/对白翻译并生成可编辑副本/);
 for(const view of ['competitors','innovation','cases'])assert.ok(section.includes('data-briefing-target="'+view+'"'));
 assert.match(section,/data-release-window-target="7"/);assert.match(section,/规则匹配 · 待验证/);
 assert.equal(requested.length,6);
});

test('daily research experiment is anchored to a recent explicit capability and adds no fetch',async()=>{
 const {run,node,requested}=setup({now:'2026-11-29T12:00:00+08:00'});
 await run('loadData()');
 const focus={asOf:'2026-11-29',competitorUpdates:[{brand:'LibTV',title:'Agent routing',day:'2026-11-27',sourceUrl:'https://example.org/official',basis:'统一生图、生视频及音频，支持按意图分流和模型路由。'}]};
 run('state.modelReleaseData.researchFocus='+JSON.stringify(focus)+';render()');
 assert.match(node('content').innerHTML,/验证多模态 Agent 意图路由/);
 assert.match(node('content').innerHTML,/待验证的统一意图路由原型/);
 assert.match(node('content').innerHTML,/记录任务路由正确性/);
 assert.match(node('content').innerHTML,/展开并复制今日实验任务单/);
 assert.match(node('content').innerHTML,/data-copy-research-brief/);
 assert.match(node('content').innerHTML,/原文：https:\/\/example.org\/official/);
 assert.match(node('content').innerHTML,/未实测不填写提升数值/);
 assert.equal(requested.length,6);
 run("state.modelReleaseData.researchFocus.asOf='2026-11-01';render()");
 assert.doesNotMatch(node('content').innerHTML,/验证多模态 Agent 意图路由/);
 assert.doesNotMatch(node('content').innerHTML,/展开并复制今日实验任务单/);
 assert.equal(run("dailyResearchExperiment([{basis:'新的产品版本已发行',sourceUrl:'https://example.org/official'}])"),null);
 assert.equal(run("dailyResearchExperiment([{basis:'统一生图与模型路由',sourceUrl:'https://example.org/official'}]).title"),'验证多模态 Agent 意图路由');
});


test('real production capability descriptions all yield bounded copyable experiments without extra fetches',async()=>{
 const {run,node,requested}=setup({now:'2026-11-30T16:00:00+08:00'});
 await run('loadData()');
 const focus={"asOf":"2026-11-30","competitorUpdates":[{"id":"d7ea6ca3c0008bda60de8b7300b2a9d7dcbafa7b00bf33e1999fb4fb44866ba0","day":"2026-11-27","brand":"LibTV","title":"LibTV Codex 插件 1.1.0 · 新增 libtv-use 顶层通用创作与模型路由技能","sourceUrl":"https://github.com/liblib-ai/marketplace/commit/742d09d219629b74322226145d957734df9dd8a9","basis":"新增 libtv-use 通用创作入口，统一生图、生视频、音频、多模型评测、画布及资产管理，并按意图分流到导演提案、白模运镜和配乐广告 Skill。"},{"id":"6a3ce4e2c4373a964c5e75a3b4b2db721d30be5c9ca86ab6ff8c74d1eacdb2b2","day":"2026-11-26","brand":"Higgsfield","title":"Seedream 5.5 now supports 4K","sourceUrl":"https://higgsfield.ai/creator-hub/changelog","basis":"Seedream 5.5 图像输出新增 4K 选项，与原 1K、1.5K、2K 并列；公告注明当时美国地区不可用。"},{"id":"4a733ce2a6f2978e8155bc292ca5c97ca3336702e6c9bdae686d499fffb4b00b","day":"2026-11-24","brand":"Flova","title":"Video and timeline audio translation","sourceUrl":"https://www.flova.ai/en/docs/changelog/","basis":"可将视频中中文或英文对白翻译为选定语言，保留原画；整段剪辑翻译会另生成视频及可编辑副本，原剪辑不变。"},{"id":"6af23412ecd2299e1db911daff9f073e1f58a43b4e21dbec0abe4218235735a5","day":"2026-11-24","brand":"Higgsfield","title":"MAGI-2","sourceUrl":"https://higgsfield.ai/creator-hub/changelog","basis":"Higgsfield 日志宣布接入 MAGI-2，支持音视频联合生成及局部编辑；公告列出 1080p、25 fps、4–30 秒，单次最多参考 10 图、5 视频、5 音频，并支持首尾帧。"}]};
 const titles=focus.competitorUpdates.map(r=>run('dailyResearchExperiment(['+JSON.stringify(r)+']).title'));
 assert.deepEqual(titles,['验证多模态 Agent 意图路由','验证高分辨率图像交付价值','验证多语言视频交付工作流','验证音视频联合生成与局部编辑']);
 run('state.modelReleaseData.researchFocus='+JSON.stringify(focus)+';render()');
 const content=node('content').innerHTML,section=content.slice(content.indexOf('今日研究入口'),content.indexOf('近 7 天 · 新模型发布'));
 for(const title of titles)assert.ok(section.includes(title),title);
 assert.match(section,/其余近期官方记录 · 3 条/);
 assert.match(section,/非编辑区域保留/);
 assert.equal(requested.length,6);
 assert.equal(run("dailyResearchExperiment([{basis:'仅支持超分，将图片输出放大到4K选项',sourceUrl:'https://example.org/official'}])"),null);
 assert.equal(run("dailyResearchExperiment([{basis:'支持视频4K输出和局部编辑',sourceUrl:'https://example.org/official'}])"),null);
});

test('competitor research handoff uses verified recent capability and distinguishes AI from rule fallback',()=>{
 const {run}=setup({now:'2026-11-30T02:00:00+08:00'});
 const e={id:'research-test',claimType:'first-party-product-changelog',updateType:'product-improvement',publisherCalendarDay:'2026-11-26',featureName:'4K image generation',sourceUrl:'https://higgsfield.ai/creator-hub/changelog'};
 const basis='图像新增4K分辨率选项。';
 function task(event,description,analysis=null){return JSON.parse(run('JSON.stringify(competitorResearchTask('+JSON.stringify(event)+',"Higgsfield",'+JSON.stringify(description)+','+JSON.stringify(analysis)+',Date.now()))'))}
 const rule=task(e,basis);
 assert.equal(rule.method,'规则匹配 · 非 AI 分析');assert.match(rule.text,/较低分辨率和 4K/);assert.match(rule.text,/待实测/);assert.ok(rule.text.includes(e.sourceUrl));
 const ai=task(e,basis,{pain:'高分辨率交付可能需要额外返工',idea:'提供图像4K分辨率选项',test:'固定素材比较不同分辨率的细节与返工'});
 assert.equal(ai.method,'AI 产品启发');assert.match(ai.text,/Renoise 构想/);assert.match(ai.text,/实际测量值/);
 assert.equal(task({...e,publisherCalendarDay:'2026-11-20'},basis),null);
 assert.equal(task({...e,claimType:'external-product-report'},basis),null);
 assert.equal(task({...e,summaryMethod:'official-version-only'},basis),null);
 assert.equal(task({...e,sourceUrl:'javascript:alert(1)'},basis),null);
 assert.equal(task(e,'新的产品版本已发行'),null);
});


test('creative case research handoff is specific but does not invent viewed footage or metrics',()=>{
 const {run}=setup({now:'2026-11-30T02:00:00+08:00'});
 const r={title:'AI 动画短片复刻',url:'https://x.com/creator/status/12345',platform:'X',day:'2026-11-29',time:Date.parse('2026-11-29T08:00:00Z'),reportedTrend:true};
 function brief(row){return run('creativeCaseResearchHandoff('+JSON.stringify(row)+',Date.now())')}
 const out=brief(r);
 assert.match(out,/播放量未核实/);assert.match(out,/仅依据标题，先看片/);assert.match(out,/镜头叙事与连续性/);assert.match(out,/原创或授权素材/);assert.match(out,/不假定 Renoise 已具备/);assert.match(out,/https:\/\/x.com\/creator\/status\/12345/);
 assert.match(brief({...r,title:'AI 视觉特效转场'}),/视觉变化与转场/);
 assert.match(brief({...r,title:'圣诞品牌广告',reportedTrend:false}),/不是爆款认证/);
 assert.equal(brief({...r,url:'javascript:alert(1)'}),'');
 assert.equal(brief({...r,platform:'Instagram'}),'');
 assert.equal(brief({...r,time:Date.parse('2026-11-20T08:00:00Z'),day:'2026-11-20'}),'');
 assert.equal(brief({...r,title:'AI 视频会员套餐优惠券'}),'');
 const batches=[{name:'AIPick',items:[{title:'AI 爆款动画复刻',selected:true,publishedAt:'2026-11-29T08:00:00Z',links:{original:r.url}}]}];
 const html=run('creativeDemandMarkup('+JSON.stringify(batches)+',Date.now())');assert.match(html,/复制研发任务单/);assert.match(html,/先看片/);
});

test('rankings renderer is loaded only when visiting rankings',async()=>{
 const {run,node}=setup();
 assert.doesNotMatch(html,/<script src="radar-rankings.js"/);
 assert.equal(run('typeof rankingsPage'),'undefined');
 await run('loadData()');
 assert.equal(run('typeof rankingsPage'),'undefined');
 run("setView('rankings')"); await run('ensureViewData()');
 assert.equal(run('typeof rankingsPage'),'function');
 assert.match(node('content').innerHTML,/模型榜单/);assert.match(node('content').innerHTML,/Higgsfield Arena/);
});
test('model research pages use separate loaded scripts and retain shared entry points',()=>{
 const {run}=setup();
 for(const [name,entry] of [['radar-releases.js','recentReleasesPage'],['radar-models.js','modelPage']]){
  assert.ok(html.includes('<script src="'+name+'"></script>'),name);
  assert.equal(run('typeof '+entry),'function',entry);
 }
 assert.equal(run('typeof releaseDetailTarget'),'function');
 assert.equal(run('typeof modelDetails'),'function');
});

test('remaining business modules load their existing public entry points',()=>{
 const {run}=setup();
 for(const [file,entry] of [["radar-overview.js","overviewPage"],["radar-overview.js","feedsPage"],["radar-resources.js","opportunitiesPage"],["radar-resources.js","platformsPage"],["radar-resources.js","modelPracticePage"],["radar-social.js","socialPage"],["creator-competitors.js","competitorBriefPage"],["creator-competitors.js","competitorMatrixPage"],["creator-creative.js","creativeDemandRows"],["creator-innovation.js","innovationPage"],["creator-history.js","topicsPage"],["creator-reading.js","overviewResearchEntry"]]){
  assert.ok(html.includes('<script src="'+file+'"></script>'),file);
  assert.equal(run('typeof '+entry),'function',entry);
 }
});

test('static shell loads unique scripts and starts once, only after all dependencies',async()=>{
 assert.equal(new Set(scriptFiles).size,scriptFiles.length);
 assert.equal(scriptFiles.at(-1),'radar-start.js');
 assert.ok(scriptFiles.indexOf('radar-search.js')<scriptFiles.indexOf('radar-shell.js'));
 assert.doesNotMatch(html,/<script>/);
 let calls=0;
 const listeners=[];
 const ctx=vm.createContext({loadData:()=>{calls++;return Promise.resolve()},location:{protocol:'https:'},
  document:{addEventListener:type=>listeners.push(type)},refreshLiveViewData(){},liveInterval:60000,
  window:{addEventListener:type=>listeners.push(type),setInterval:(_,delay)=>listeners.push(delay)}});
 vm.runInContext(activeScripts.at(-1),ctx);
 await Promise.resolve();
 assert.equal(calls,1);
 assert.deepEqual(listeners,['visibilitychange','pageshow',60000]);
});
test('each of the public routes loads its own data and renders without duplicate fetches',async()=>{
 for(const view of ['overview','today','models','rankings','feeds','topics','social','platforms','practice','opportunities','prompts']){
  const {run,node,requested}=setup({query:'?view='+view});
  await run('loadData()');
  assert.equal(run('state.view'),view);
  assert.equal(run('state.dataReady'),true,view);
  assert.equal(run('Object.keys(state.dataErrors).length'),0,view);
  assert.ok(node('content').innerHTML.length>0,view);
  assert.equal(new Set(requested).size,requested.length,view);
 }
});

test('publisher-confirmed empty AIHOT edition advances latest date and is not a failed source',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=aihot',now:'2026-11-30T20:00:00+08:00'});
 await run('loadData()');
 run("state.aihotDaily={title:'AI 日报 2026-11-30',fetchedAt:'2026-11-30T11:47:00Z',items:[],editionStatus:'publisher-confirmed-empty'};state.juyaDaily={title:'2026-11-29',items:[{title:'昨日旧报道'}]};state.aihot={items:[]};state.briefingTab='aihot';render()");
 assert.equal(run('latestBriefingDay()'),'2026-11-30');
 assert.equal(run('briefIssueStale(state.aihotDaily,8,new Date())'),false);
 assert.match(node('content').innerHTML,/本期已正常出刊，上游未选出重大事件/);
 assert.doesNotMatch(node('content').innerHTML,/昨日旧报道/);
 run("delete state.aihotDaily.editionStatus");
 assert.equal(run('latestBriefingDay()'),'2026-11-29');
});


test('review inbox entries do not render in releases, competitors, or search',async()=>{
 const {run,node}=setup({now:'2026-11-30T20:45:00+08:00'});await run('loadAllForTests()');
 const candidate={id:'seed-audio-lead',modelFamilyId:'seed-audio',category:'audio',title:'Seed Audio 9.999 正式发布',url:'https://seed.bytedance.com/zh/blog/review-fixture',publishedAt:'2026-11-30',verificationStatus:'pending'};
 const app={...run('JSON.parse(JSON.stringify(state.appUpdates))'),targetedDiscovery:{queries:[{modelWatch:true,watchLead:true,modelFamilyId:'seed-audio',modelVersionId:'fixture',term:'Seed Audio 9.999 Fixture',publisherCalendarDay:'2026-11-30',publisherUrl:candidate.url}]},modelWatchSharedLeads:[{brand:'Higgsfield',title:'Higgsfield Fixture Integration Lead',claimType:'aggregate-model-watch-lead',reportPublishedAt:'2026-11-30',url:'https://example.org/unconfirmed-integration'}]};
 run('state.modelReleases=[];state.modelReleaseData={items:[],verifiedStages:[],pending:'+JSON.stringify([candidate])+'};state.appUpdates='+JSON.stringify(app)+';setView("today");render()');
 assert.doesNotMatch(node('content').innerHTML,/9\.999|待核验|review-fixture/);
 const markup=run("competitorBriefPage('','',[],Date.now(),'')");
 assert.doesNotMatch(markup,/9\.999|待核验|Fixture Integration Lead|unconfirmed-integration/);
 run('buildGlobalIndex()');
 assert.equal(run("globalIndex.some(x=>x.title.includes('9.999'))"),false);
 assert.equal(run('state.modelReleaseData.pending.length'),1);
});

test('an open release tab retries a failed read and refreshes without losing last-good data',async()=>{
 const asset='model-releases-30d.json';
 let next={ok:false,status:503};
 const {node,requested,run,advance}=setup({query:'?view=today&days=30&category=video',override:name=>name===asset?next:null});
 await run('loadData()');
 assert.match(node('content').innerHTML,/部分数据未加载/);
 const baseline=requested.filter(n=>n===asset).length;
 await run('refreshLiveViewData()');
 assert.equal(requested.filter(n=>n===asset).length,baseline);
 advance(61000);
 const marker='Synthetic launched video';
 const snapshot={...releaseSnapshot,items:[...releaseSnapshot.items,{id:'live-marker',category:'video',vendor:'Example',modelFamilyId:'example-video',modelVersionId:'example-video-1',summary:'',url:'https://example.com/release',evidenceType:'official-release',publishedAt:releaseSnapshot.windowEnd,modelName:marker}]};
 next={ok:true,json:async()=>snapshot};
 await run('Promise.all([refreshLiveViewData(),refreshLiveViewData()])');
 assert.equal(requested.filter(n=>n===asset).length,baseline+1);
 assert.match(node('content').innerHTML,new RegExp(marker));
 assert.equal(run('state.releaseWindow'), '30');
 assert.equal(run('state.releaseCategory'), 'video');
 assert.equal(run("state.dataErrors['model-releases-30d.json']"),undefined);
 advance(61000);
 next={ok:false,status:503};
 await run('refreshLiveViewData()');
 assert.match(node('content').innerHTML,new RegExp(marker));
 assert.match(node('content').innerHTML,/部分数据未加载/);
 advance(61000);
 next={ok:true,json:async()=>releaseSnapshot};
 await run('refreshLiveViewData()');
 assert.doesNotMatch(node('content').innerHTML,new RegExp(marker));
 assert.doesNotMatch(node('content').innerHTML,/部分数据未加载/);
});

test('a live release detail fetches the missing catalog family once on demand',async()=>{
 const familyId='synthetic-new-family',versionId='synthetic-new-version';
 const row={...releaseSnapshot.items[0],modelFamilyId:familyId,modelVersionId:versionId};
 const catalog=JSON.parse(fs.readFileSync(path.join(root,'site/data/models.json'),'utf8'));
 const model={...catalog[0],id:familyId,versions:[{...catalog[0].versions[0],id:versionId}]};
 let models=catalog;
 const {run,requested}=setup({query:'?view=today',override:name=>name==='models.json'?{ok:true,json:async()=>models}:null});
 await run('loadData()');await run("requestData('models')");
 await run("openModelDetails('ghost-family','ghost-version')");
 assert.equal(requested.filter(n=>n==='models.json').length,1);
 run("state.modelReleases.push("+JSON.stringify(row)+")");
 models=[...catalog,model];
 await run("openModelDetails('synthetic-new-family','synthetic-new-version')");
 assert.equal(requested.filter(n=>n==='models.json').length,2);
 assert.equal(run('state.selectedModelId'),familyId);
 assert.equal(run('state.selectedVersionId'),versionId);
});

test('decision shortlist keeps at most three actionable, sourced, usable changes',()=>{
 const v=setup();
 v.run(`var mockEvidence=(key,overrides={})=>Object.assign({category:'video',modelName:key,summary:'可按时间控制',publishedAt:'2026-12-15',access:'官方已开放',url:'https://example.com/'+key,eventKey:key,versions:[{modelVersionId:key}]},overrides);`);
 const f=(expr)=>v.run('overviewActionableEvents('+expr+').length');
 assert.equal(f("['pixverse-v7','lyria-4','gpt-6-3-astra','nano-banana-3'].map(key=>mockEvidence(key))"),3);
 assert.equal(f("[mockEvidence('pixverse-v7'),mockEvidence('pixverse-v7')]"),1);
 for(const override of ["access:''","access:'API 尚未开放'","url:''","verified:false","stage:'announcement'"]){
  assert.equal(f("[mockEvidence('pixverse-v7',{"+override+"})]"),0);
 }
 assert.equal(f("[mockEvidence('unknown')]"),0);
});

test('overview shows grounded model strengths without a collapsed test guide',()=>{
 const {run}=setup();
 const view=run('overviewPage()');
 assert.match(view,/模型擅长什么/);
 assert.doesNotMatch(view,/看试拍候选与教程|按拍片任务挑模型/);
 assert.ok(view.indexOf('今天值得做')<view.indexOf('近 7 天 · 新模型发布'));
 run("state.strengthFilter='动漫'");
 const panel=run('overviewStrengthPanel((url,label)=>url+label)');
 assert.match(panel,/Kling 4.5 Preview/);
 assert.match(panel,/PsKCdnXH3zY/);
 assert.doesNotMatch(panel,/PixVerse V7/);
 assert.match(panel,/data-strength="动漫" aria-pressed="true"/);
});

test('canonical API evidence uses canonical wording and dated official source, not the raw release list',()=>{
 const v=setup({now:'2026-12-16T10:00:00+08:00'});
 v.run(`state.canonicalEvents={items:[{id:'api',day:'2026-12-16',stage:'api-availability',category:'video',title:'Canonical API title',summary:'接口只开放文生视频',access:'北京区可用',sourceUrl:'https://example.com/canonical',modelVersionId:'pixverse-v7'}]};`);
 const selected=v.run('overviewDecisionEvidence(new Date(),[])');
 assert.equal(selected[0].modelName,'Canonical API title');
 assert.equal(selected[0].url,'https://example.com/canonical');
 assert.match(v.run('overviewPage()'),/Canonical API title/);
});

test('new releases only add supported video capabilities',()=>{
 const {run}=setup();
 run(`state.modelReleases=['支持动作迁移','暂不支持动作迁移','计划支持动作迁移'].map((summary,i)=>({modelName:'Demo'+i,category:'video',summary,url:'https://example.com/demo',verifiedAt:'2026-12-16',evidenceType:'official-release'}))`);
 assert.equal(run("overviewStrengths().filter(r=>r[0].startsWith('Demo')).map(r=>r[0]).join()"),'Demo0');
});

test('verified Gemini and PixVerse events keep official dates apart from edition dates',async()=>{
 const {run,node}=setup({now:'2026-12-16T12:00:00Z'});await run('loadAllForTests()');
 const items=[
  ['Google 发布决策模型 Gemini Decision 2','https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-decision-2/'],
  ['Google DeepMind 发布 Gemini Decision 2 决策模型','https://deepmind.google/blog/gemini-decision-2-a-frontier-decision-model/'],
  ['爱诗科技发布视频生成模型 PixVerse V7','https://pixverse.ai/en/blog/pixverse-unveils-v7']
 ].map(([title,url])=>({title,summary:'官方公告',category:'模型',links:[{label:'原文',url}]}));
 run('state.aihotDaily='+JSON.stringify({title:'AI 日报 2026-12-16',items})+';state.aihot.items=[];state.juyaDaily={items:[]};state.canonicalEvents={items:[{id:"pixverse",day:"2026-12-15",stage:"release",category:"video",title:"PixVerse V7",summary:"可按时间控制",access:"已开放",sourceUrl:"https://pixverse.ai/zh/blog/pixverse-unveils-v7",modelVersionId:"pixverse-v7"}]};render()');
 const events=JSON.parse(run("JSON.stringify(combinedNews('2026-12-16'))"));
 const decisions=events.filter(e=>/Gemini Decision 2/.test(e.title));
 assert.equal(decisions.length,1);
 assert.equal(decisions[0].rows.length,2);
 assert.equal(decisions[0].day,'2026-12-16');
 assert.equal(decisions[0].eventDate,'2026-12-15');
 assert.equal(decisions[0].eventStage,'公开预览');
 assert.equal(new Set(decisions[0].rows.flatMap(r=>r.links.map(l=>new URL(l.url).hostname)).filter(h=>/google/.test(h))).size,2);
 const pix=events.find(e=>/PixVerse V7/.test(e.title));
 assert.equal(pix.eventDate,'2026-12-15');
 assert.equal(pix.day,'2026-12-16');
 assert.equal(pix.eventStage,'正式发布');
 const home=node('content').innerHTML;
 assert.equal((home.match(/爱诗科技发布视频生成模型 PixVerse V7/g)||[]).length,0);
 run("setView('feeds',{briefingTab:'combined'});render()");
 assert.match(node('content').innerHTML,/12-15 正式发布 · 2026-12-16 收录/);
});


test('world release uses the shared taxonomy and overview categories sum to the total',async()=>{
 const {run,node}=setup({query:'?view=today&category=world',now:'2026-12-16T05:00:00Z'});await run('loadAllForTests()');
 const fixtures=[{id:'happy-world',modelFamilyId:'happyoyster',modelVersionId:'happy-oyster-1-5',modelName:'HappyOyster 1.5',publishedAt:'2026-12-15',category:'video',url:'https://example.org/world',verifiedAt:'2026-12-16'},
 {id:'seed-3d',modelFamilyId:'seed3d',modelVersionId:'seed3d-3-0',modelName:'Seed3D 3.0',publishedAt:'2026-12-15',category:'3d',url:'https://example.org/3d',verifiedAt:'2026-12-16'},
 {id:'video',modelFamilyId:'other',modelName:'Other Video',publishedAt:'2026-12-15',category:'video',url:'https://example.org/video',verifiedAt:'2026-12-16'}];
 run('state.modelReleases='+JSON.stringify(fixtures)+';render()');
 assert.match(node('content').innerHTML,/HappyOyster 1.5/);
 assert.equal(run("state.releaseCategory"),'world');
 run("setView('today',{releaseCategory:'video'});render()");
 assert.doesNotMatch(node('content').innerHTML,/HappyOyster 1.5/);
 run("setView('overview');render()");
 const html=node('content').innerHTML;
 const stats=html.match(/<section class="overview-metrics-panel">.*?<\/section>/s)[0];
 const counts=Array.from(stats.matchAll(/次正式发布/g));
 assert.equal(counts.length,6);
 assert.match(stats,/世界模型/);
 const total=Number(stats.match(/共 (\d+) 次发布/)[1]);
 const sum=Array.from(stats.matchAll(/：(\d+) 次正式发布/g),m=>Number(m[1])).reduce((a,b)=>a+b,0);
 assert.equal(sum,total);
});

test('Muse model cards show version-specific official access milestones',async()=>{
 const {run}=setup({query:'?view=models'});
 await run('loadAllForTests()');
 for(const [family,version] of [['muse-video','muse-video-2'],['muse-image','muse-image-2']]){
  const html=run(`state.selectedVersionId='${version}';modelDetails(state.models.find(m=>m.id==='${family}'))`);
  assert.match(html,/接入时间线/);
  assert.match(html,/厂商官宣/);
  assert.match(html,/Higgsfield.*平台可用|平台可用.*Higgsfield/);
  assert.match(html,/Meta Model API/);
  assert.match(html,/fal API/);
  assert.match(html,/datetime="2026-12-16"/);
  assert.match(html,/https:\/\/research\.meta\.ai\/blog\/muse-video2-and-image2/);
  assert.equal(/Black Swan/.test(html),family==='muse-video');
 }
 const observed=run(`modelAccessTimeline({accessTimeline:[{kind:'observed',date:'2026-12-17',surface:'测试平台',sourceUrl:'https://example.com/model'},{kind:'platform',date:'2026-12-17',surface:'不安全',sourceUrl:'javascript:alert(1)'},{kind:'rumor',date:'2026-12-17',surface:'传闻',sourceUrl:'https://example.com/model'}]})`);
 assert.match(observed,/首次看到/);
 assert.doesNotMatch(observed,/平台可用|不安全|传闻/);
});

test('Seedance model timelines separate the launch, creation platforms and mainland/overseas APIs',async()=>{
 const {run}=setup({query:'?view=models'});
 await run('loadAllForTests()');
 for(const v of ['seedance-2-6','seedance-2-6-flash']){
  const html=run(`modelAccessTimeline(state.models.find(m=>m.id==='seedance').versions.find(row=>row.id==='${v}'))`);
  assert.match(html,/厂商官宣/);
  assert.match(html,/平台可用 · Higgsfield/);
  assert.match(html,/21:9/);
  assert.match(html,/平台可用 · Dreamina（海外版）/);
  assert.match(html,/首次看到 · 即梦官网会员说明（中国大陆）/);
  assert.match(html,/首次看到 · LibTV/);
  assert.match(html,/higgsfield\.ai\/ai\/video\?model=seedance-2-6/);
  if(v.endsWith('flash')) assert.doesNotMatch(html,/API 可调用/);
  else {
   assert.match(html,/API 可调用 · 火山方舟 API（中国大陆）/);
   assert.match(html,/API 可调用 · BytePlus ModelArk API（海外）/);
   assert.match(html,/dreamina-seedance-2-6-261215/);
  }
 }
});

test('Arena product observations and separate OiiOii source surface without invented launch dates',async()=>{
 const {run}=setup({query:'?view=feeds&briefing=competitors'});
 await run('loadAllForTests()');
 const cfg=JSON.parse(fs.readFileSync(path.join(root,'config/app-update-sources.json'),'utf8'));
 const ids=['libtv-arena-public-observed-20261218','oiioii-arena-public-observed-20261218'];
 const reviewed=cfg.reviewedObservations.filter(x=>ids.includes(x.id));
 assert.equal(reviewed.length,2);
 assert.ok(reviewed.every(x=>x.releaseDate===null));
 for(const item of reviewed)assert.equal(run(`state.appUpdates.reviewedObservations.some(x=>x.id===${JSON.stringify(item.id)})`),true);
 const next=JSON.stringify({sources:cfg.sources,events:[],reviewedObservations:reviewed});
 const rows=JSON.parse(run(`JSON.stringify(competitorBriefRows(${next},[],{},Date.parse('2026-12-18T12:00:00+08:00')))`));
 assert.equal(rows.length,2);
 assert.ok(rows.every(x=>x.kind==='竞技场 / 榜单'&&x.proof.includes('非发布日期')));
 run("setView('rankings',{rankTab:'video'})");
 await run('ensureViewData()');
 assert.match(run("creatorArenaReferences('video','oiioii')"),/id="rank-oiioii"[\s\S]*https:\/\/www\.oiioii\.tv\/arena/);
 assert.doesNotMatch(run("creatorArenaReferences('image')"),/rank-oiioii/);
 assert.equal(run("competitorEventType('OiiOii 上线视频模型竞技场')"),'竞技场 / 榜单');
 assert.equal(run("competitorEventType('OiiOii 模型竞技场已开放')"),'竞技场 / 榜单');
 assert.equal(run("competitorEventType('LibTV Arena 视频模型竞技场已开放')"),'竞技场 / 榜单');
 assert.equal(run("competitorEventType('可灵登顶 LibTV 模型竞技场')"),'相关报道');
 assert.equal(run("competitorEventType('LibTV 代码成片')"),'工作流 / 插件 / API');
});

test('LibTV 代码成片 is a distinct official workflow observation, not a generic editor label',()=>{
 const {run}=setup({now:'2026-12-18T06:00:00Z'});
 const app={sources:[{id:'libtv-home',vendor:'LibTV',role:'competitor'}],events:[{
  sourceId:'libtv-home',claimType:'first-party-product-surface',kind:'new-product-surface',
  featureName:'代码成片',productArea:'代码成片入口',featureUrl:'https://www.libtv.com/',
  sourceUrl:'https://www.libtv.com/',observedAt:'2026-12-18'
 }],reviewedObservations:[]};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(app)+',[],{},Date.now(),[]))'));
 assert.equal(rows.length,1);
 assert.equal(rows[0].brand,'LibTV');
 assert.equal(rows[0].title,'代码成片');
 assert.equal(rows[0].kind,'工作流 / 插件 / API');
 assert.match(rows[0].note,/代码成片.*画布创作.*对话创作.*独立创作入口/);
 assert.match(rows[0].proof,/非发布日期/);
 assert.equal(rows[0].url,'https://www.libtv.com/');
});

test('official Arena and Renoise workflow observations use distinct competitor categories',()=>{
 const {run}=setup({now:'2026-12-18T06:00:00Z'});
 assert.equal(run("competitorKindLabel('模型接入')"),'接入模型');
 assert.equal(run("competitorKindLabel('产品 / 功能')"),'新功能');
 assert.equal(run("competitorKindLabel('竞技场 / 榜单')"),'竞技场与榜单');
 const app={sources:[],events:[],reviewedObservations:[
  {brand:'LibTV',sourceId:'libtv-home',title:'LibTV Arena 视频模型竞技场已开放',kind:'产品 / 功能',observedOn:'2026-12-18',sourceUrl:'https://www.libtv.com/arena',observationMethod:'官方竞技场页面'},
  {brand:'OiiOii',sourceId:'oiioii-agent-home',title:'OiiOii 模型竞技场已开放',kind:'产品 / 功能',observedOn:'2026-12-18',sourceUrl:'https://www.oiioii.tv/arena',observationMethod:'官方竞技场页面'},
  {brand:'Renoise',sourceId:'renoise-cutting-room-guide',title:'Cutting Room · Agent 多轨剪辑',kind:'产品 / 功能',observedOn:'2026-12-18',sourceUrl:'https://renoise.tv/features/ai-video-editor',observationMethod:'官方功能说明'}
 ]};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(app)+',[],{},Date.now(),[]))'));
 assert.equal(rows.find(x=>x.brand==='LibTV').kind,'竞技场 / 榜单');
 assert.equal(rows.find(x=>x.brand==='OiiOii').kind,'竞技场 / 榜单');
 assert.equal(rows.find(x=>x.brand==='Renoise').kind,'工作流 / 插件 / API');
});
test('new official competitor vendors are discovered and unreadable sources are not marked unchanged',()=>{
 const {run}=setup({now:'2026-12-18T06:00:00Z'});
 const eventApp={sources:[{id:'newbrand-home',vendor:'NewBrand',role:'competitor',type:'product-surface',status:'observed',lastSuccessAt:'2026-12-18T05:00:00Z',url:'https://newbrand.example/'}],events:[{
  sourceId:'newbrand-home',claimType:'first-party-product-surface',kind:'new-product-surface',
  featureName:'New Arena',productArea:'模型竞技场',observedAt:'2026-12-18',
  sourceUrl:'https://newbrand.example/',featureUrl:'https://newbrand.example/'
 }],reviewedObservations:[]};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(eventApp)+',[],{},Date.now(),[]))'));
 assert.equal(rows.length,1);assert.equal(rows[0].brand,'NewBrand');
 assert.ok(JSON.parse(run('JSON.stringify(creatorCompetitorBrands('+JSON.stringify(eventApp)+'))')).includes('NewBrand'));
 assert.ok(JSON.parse(run('JSON.stringify(creatorTrackedBrands('+JSON.stringify(eventApp)+'))')).includes('NewBrand'));
 const checkedApp={checkedAt:'2026-12-18T05:30:00Z',sources:eventApp.sources,competitorGapDiagnostics:{brands:[{brand:'NewBrand',readableOfficialSources:1,freshOfficialReads:1}]}};
 const ok=run('competitorSourceReadMarkup('+JSON.stringify(checkedApp)+',"NewBrand",Date.parse("2026-12-18T06:00:00Z"),false)');
 assert.match(ok,/已检查，无新增可核实记录/);
 assert.equal(run('competitorBrandUrl('+JSON.stringify(eventApp)+',"NewBrand")'),'https://newbrand.example/');
 assert.doesNotMatch(run('competitorSourceReadMarkup('+JSON.stringify(checkedApp)+',"NewBrand",Date.parse("2026-12-18T06:00:00Z"),true)'),/已检查，无新增可核实记录/);
 const stale={...checkedApp,checkedAt:'2026-12-16T05:30:00Z'};
 assert.doesNotMatch(run('competitorSourceReadMarkup('+JSON.stringify(stale)+',"NewBrand",Date.parse("2026-12-18T06:00:00Z"),false)'),/已检查，无新增可核实记录/);
 const blocked={checkedAt:'2026-12-18T05:30:00Z',sources:[{id:'updream-home',vendor:'Updream',role:'competitor',type:'navigation-only',status:'navigation-only',url:'https://www.updream.cn/'}],competitorGapDiagnostics:{brands:[{brand:'Updream',readableOfficialSources:0,freshOfficialReads:0}]}};
 const unavailable=run('competitorSourceReadMarkup('+JSON.stringify(blocked)+',"Updream",Date.parse("2026-12-18T06:00:00Z"),false)');
 assert.match(unavailable,/官方可读信源缺失/);
 assert.doesNotMatch(unavailable,/已检查，无新增可核实记录/);
});
test('TapNow Seed Audio 1.5 regional access and Studio are distinct verified competitor facts',()=>{
 const {run}=setup({now:'2026-12-18T06:00:00Z'});
 const app={sources:[
  {id:'tapnow-seed-audio-1-5-model-cn',vendor:'TapNow',role:'competitor',type:'product-surface',url:'https://app.tapnow.media/models/seed-audio-1-5'},
  {id:'tapnow-seed-audio-1-5-model-global',vendor:'TapNow',role:'competitor',type:'product-surface',url:'https://app.tapnow.ai/tools'},
  {id:'tapnow-app-catalog',vendor:'TapNow',role:'competitor',type:'product-surface',url:'https://app.tapnow.media/home/app-store'}
 ],events:[
  {sourceId:'tapnow-seed-audio-1-5-model-cn',claimType:'first-party-product-surface',kind:'new-product-surface',featureName:'Seed Audio 1.5',productArea:'音频模型目录',observedAt:'2026-12-18',sourceUrl:'https://app.tapnow.media/models/seed-audio-1-5',featureUrl:'https://app.tapnow.media/models/seed-audio-1-5'},
  {sourceId:'tapnow-seed-audio-1-5-model-global',claimType:'first-party-product-surface',kind:'new-product-surface',featureName:'Seed Audio 1.5',productArea:'音频模型目录',observedAt:'2026-12-18',sourceUrl:'https://app.tapnow.ai/tools',featureUrl:'https://app.tapnow.ai/tools'},
  {sourceId:'tapnow-app-catalog',claimType:'first-party-product-surface',kind:'new-product-surface',featureName:'Seed Audio 1.5 Studio',productArea:'应用市场',observedAt:'2026-12-18',sourceUrl:'https://app.tapnow.media/home/app-store',featureUrl:'https://app.tapnow.media/home/app-store?detail=skill&name=seed-audio-1-5-lab'}
 ],reviewedObservations:[
  {brand:'TapNow',title:'Seed Audio 1.5 · 国内站',kind:'模型接入',observedOn:'2026-12-18',sourceUrl:'https://app.tapnow.media/models/seed-audio-1-5',note:'国内站首次核实。'},
  {brand:'TapNow',title:'Seed Audio 1.5 · 海外站',kind:'模型接入',observedOn:'2026-12-18',sourceUrl:'https://app.tapnow.ai/tools',note:'海外站首次核实。'},
  {brand:'TapNow',title:'Seed Audio 1.5 Studio',kind:'产品 / 功能',observedOn:'2026-12-18',sourceUrl:'https://app.tapnow.media/home/app-store?detail=skill&name=seed-audio-1-5-lab',note:'官方应用市场。'}
 ]};
 const rows=JSON.parse(run('JSON.stringify(competitorBriefRows('+JSON.stringify(app)+',[],{},Date.parse("2026-12-18T06:00:00Z"),[]))'));
 assert.equal(rows.length,3);
 assert.equal(rows.filter(x=>x.kind==='模型接入').length,2);
 assert.equal(rows.filter(x=>x.kind==='产品 / 功能').length,1);
 assert.deepEqual(rows.map(x=>x.title).sort(),['Seed Audio 1.5 · 国内站','Seed Audio 1.5 · 海外站','Seed Audio 1.5 Studio'].sort());
});
test('competitor tabs show only the selected vendor and all verified records from the past seven calendar days',async()=>{
 const {run,node}=setup({query:'?view=feeds&briefing=competitors&brand=OiiOii',now:'2026-12-18T06:00:00Z'});
 await run('loadAllForTests()');
 const src='https://www.oiioii.tv/arena';
 const rows=[
  ...['18','17','16','15','12','11'].map(d=>({brand:'OiiOii',title:'单厂商样本'+d,sourceUrl:src,observedOn:'2026-12-'+d,kind:'产品 / 功能',releaseDate:null})),
  {brand:'LibTV',title:'其他厂商样本',sourceUrl:'https://www.libtv.com/arena',observedOn:'2026-12-18',kind:'产品 / 功能',releaseDate:null}
 ];
 run('state.appUpdates={sources:[],events:[],reviewedObservations:'+JSON.stringify(rows)+'};render()');
 const html=node('content').innerHTML;
 assert.match(html,/OiiOii · 近7天动态/);
 assert.match(html,/12-12 至 12-18/);
 for(const d of ['18','17','16','15','12'])assert.match(html,new RegExp('单厂商样本'+d));
 assert.doesNotMatch(html,/单厂商样本11|其他厂商样本|家有近7天记录/);
 assert.match(run('routeQuery()'),/brand=OiiOii/);
 run("applyRoute('?view=feeds&briefing=competitors&brand=bogus');render()");
 assert.match(node('content').innerHTML,/近7天厂商动态/);
 assert.doesNotMatch(run('routeQuery()'),/brand=/);
});

test('weekly views hide plugin releases and retain platform-specific Muse integrations without mixing them with vendor release',async()=>{
 const date='2026-12-18T05:00:00Z';
 const {run,node}=setup({query:'?view=feeds&briefing=competitors&brand=Higgsfield',now:date});
 await run('loadAllForTests()');
 const plugin=(sourceId,featureName,sourceUrl,publisherCalendarDay)=>({sourceId,featureName,sourceUrl,publisherCalendarDay,claimType:'first-party-plugin-release',publisherLabel:'官方 GitHub Release',updateType:'product-feature'});
 const app={sources:[{id:'renoise-plugin-releases',vendor:'Renoise'},{id:'shotlab-cli-releases',vendor:'ShotLab'}],events:[
  plugin('renoise-plugin-releases','Renoise Agent 插件 1.39.0','https://github.com/renoise-ai/renoise-plugins-official/releases/tag/renoise--v1.39.0','2026-12-15'),
  plugin('shotlab-cli-releases','ShotLab CLI / Skill 1.0.18','https://github.com/rumtime/shotlab-cli/releases/tag/v1.0.18','2026-12-17')],
  reviewedObservations:[{brand:'Renoise',title:'Cutting Room · Agent 多轨剪辑',kind:'产品 / 功能',observedOn:'2026-12-18',releaseDate:null,sourceUrl:'https://renoise.tv/features/ai-video-editor'}]};
 const access=['video','image'].map(k=>({brand:'Higgsfield',date:'2026-12-16',modelFamilyId:'muse-'+k,modelVersionId:'muse-'+k+'-2',modelName:'Muse '+(k==='video'?'Video':'Image')+' 2',sourceUrl:'https://higgsfield.ai/zh/blog/muse-2-0-on-higgsfield'}));
 run('state.appUpdates='+JSON.stringify(app)+';state.modelReleaseData.platformIntegrations='+JSON.stringify(access)+';render()');
 const html=node('content').innerHTML;
 for(const name of ['Muse Video 2','Muse Image 2'])assert.match(html,new RegExp(name));
 assert.match(html,/官方平台公告/);
 assert.match(html,/https:\/\/higgsfield\.ai\/zh\/blog\/muse-2-0-on-higgsfield/);
 assert.doesNotMatch(html,/Meta Research 官宣|fal API/);
 run("applyRoute('?view=feeds&briefing=competitors&brand=Renoise');render()");
 assert.doesNotMatch(node('content').innerHTML,/Renoise Agent 插件 1\.39\.0/);
 assert.doesNotMatch(node('content').innerHTML,/插件更新 · 官方 GitHub Release/);
 assert.match(node('content').innerHTML,/Cutting Room/);
 assert.match(node('content').innerHTML,/1 条已核实动态/);
 assert.match(node('content').innerHTML,/工作流 \/ 插件 \/ API/);
 assert.doesNotMatch(node('content').innerHTML,/Muse Video 2|Muse Image 2/);
 run("applyRoute('?view=feeds&briefing=competitors&brand=ShotLab');render()");
 assert.doesNotMatch(node('content').innerHTML,/1\.0\.18/);
 const synth=run("JSON.stringify(verifiedCompetitorFacts(competitorBriefRows({sources:[],events:[]},[],{},Date.parse('"+date+"'),[{brand:'Higgsfield',modelFamilyId:'bad',modelVersionId:'bad-2',modelName:'Fake',date:'2026-12-16',sourceUrl:'https://example.org/fake'}])))");
 assert.doesNotMatch(synth,/Fake/);
});

test('competitor diagnostics distinguish a readable but old official changelog',()=>{
 const {run}=setup({now:'2026-12-18T16:00:00+08:00'});
 const app={competitorGapDiagnostics:{brands:[{brand:'TapNow',freshOfficialReads:1,readableOfficialSources:2,gaps:['official-changelog-content-old'],oldOfficialChangelogs:[{sourceId:'tapnow-changelog',latestPublishedDay:'2026-10-13'}]}]}};
 const out=run('competitorGapMarkup('+JSON.stringify(app)+',"TapNow")');
 assert.match(out,/官方日志能读取，但已有 30 天未见新内容（最新 2026-10-13）/);
 assert.match(out,/1\/2 官方源/);
});

test('video Arena subboards retain original metrics, independent selections and unranked rows',async()=>{
 const {run}=setup({query:'?view=rankings'});
 await run('loadData()');await run('ensureViewData()');
 for(const [provider,n] of [['libtv',3],['oiioii',5],['higgsfield',0]]){
  const boards=JSON.parse(run('JSON.stringify(state.arenaBoards.'+provider+')'));
  if(n)assert.equal(boards.length,n);else assert.ok(boards.length>=6,'Higgsfield retires categories; keep at least the core ones');
  assert.equal(new Set(boards.map(b=>JSON.stringify(b.rows))).size,boards.length);
  for(const [i,board] of boards.entries()){
   run("state.arenaChoice={"+provider+":"+i+"}");
   const table=run("creatorArenaReferences('video','"+provider+"')");
   assert.ok(table.includes(board.name)&&table.includes(board.rows[0][2]));
   assert.equal((table.match(/<tr>/g)||[]).length,board.rows.length+1);
   assert.ok(board.rows.every(r=>r.length===board.cols.length));
  }
 }
});

test('tool badges reflect local stars and Astra appears in audio understanding and language resources',async()=>{
 const {run}=setup();await run('loadAllForTests()');
 const card="platformCard({name:'Demo',id:'demo',url:'https://example.com',status:'常用'})";
 assert.doesNotMatch(run(card),/常用|已收藏/);
 run("localStorage.getItem=()=>JSON.stringify(['demo'])");
 assert.match(run(card),/已收藏/);
 for(const category of ['大语言模型','全部音频','综合音频','语音','音乐']){
  const html=run("state.practiceCategory='"+category+"';state.modelPracticeType='all';modelPracticePage()");
  if(['语音','音乐'].includes(category)){assert.doesNotMatch(html,/GPT-6.3 Astra/);continue}
  assert.match(html,/GPT-6.3 Astra/);assert.match(html,/audio-understanding/);
  assert.match(html,/口型同步/);assert.doesNotMatch(html,/大语言模型模型/);
 }
});
test('competitor follow page groups dated official features by brand and window',async()=>{
 const {run,node,requested}=setup({query:'?view=follow',now:'2026-12-18T05:00:00Z'});await run('loadData()');
 assert.deepEqual([...new Set(requested)].sort(),['app-updates.json','arena-boards.json','creator-contests.json','creator-opportunity-discovery.json','model-releases-30d.json','scene-packaging.json','site-entries.json']);
 run('state.scenePackaging=null');// live packaging data has its own test; keep this one about official features
 const app={sources:[{id:'hf',vendor:'Higgsfield'},{id:'lib',vendor:'LibTV'},{id:'rn',vendor:'Renoise'}],events:[
  {sourceId:'hf',featureName:'Kling 4.5 Preview',publisherCalendarDay:'2026-12-14',updateType:'model-integration',productArea:'视频',sourceUrl:'https://higgsfield.ai/creator-hub/changelog',semanticSummaryZh:'按故事大纲自动分镜'},
  {sourceId:'hf',featureName:'旧功能',publisherCalendarDay:'2026-11-25',updateType:'product-update',sourceUrl:'https://higgsfield.ai/creator-hub/changelog'},
  {sourceId:'lib',featureName:'剪辑器',kind:'new-product-surface',observedAt:'2026-12-17T03:00:00+00:00',updateType:'surface-observation',featureUrl:'https://www.libtv.com/'},
  {sourceId:'lib',featureName:'基线入口',kind:'baseline-product-surface',observedAt:'2026-12-17T03:00:00+00:00',updateType:'surface-observation'},
  {sourceId:'rn',featureName:'自家功能',publisherCalendarDay:'2026-12-17',updateType:'product-update'},
  {sourceId:'hf',featureName:'<img src=x onerror=1>',publisherCalendarDay:'2026-12-16',updateType:'product-update',sourceUrl:'javascript:alert(1)'}]};
 app.reviewedObservations=[{brand:'OiiOii',title:'白模预演台',kind:'有日期的产品证据',historicalEvidenceDate:'2026-10-02',observedOn:'2026-12-01',sourceUrl:'https://www.oiioii.ai/',note:'人物调度与镜头路径'},
  {brand:'ShotLab',title:'CLI / MCP',kind:'当前功能',observedOn:'2026-12-16',sourceUrl:'https://shotlab.example/cli',note:'Agent 调用画布'},
  {brand:'LibTV',title:'画布模板',kind:'当前功能',observedOn:'2026-12-16',sourceUrl:'https://libtv.example/t',note:'模板'}];
 run('state.appUpdates='+JSON.stringify(app)+';state.modelReleaseData={platformIntegrations:[{brand:"TapNow（海外）",date:"2026-12-18",modelName:"Seed Audio 1.5",summary:"音频模型列表列出",sourceUrl:"https://app.tapnow.ai/tools"}]};render()');
 let out=node('content').innerHTML;const main=out;
 assert.match(out,/竞品功能/);assert.match(main,/<b>视频<\/b><span>接入 Kling 4\.5 Preview<\/span>/);assert.match(main,/<p>按故事大纲自动分镜/);
 assert.match(main,/Higgsfield <small>2 条 · 视频 1、其他 1<\/small>/);
 // Entries first seen on a brand's site sit with that brand, so it never reads as quiet.
 assert.doesNotMatch(out,/官网上新看到的/);assert.match(out,/LibTV <small>2 条 · 新发现 2<\/small>/);assert.match(out,/<b>新发现<\/b><a[^>]*>剪辑器<\/a><small>12-17 发现/);assert.match(out,/TapNow <small>1 条 · 新发现 1<\/small>[\s\S]*Seed Audio 1\.5/);
 assert.match(out,/TapNow 1/);assert.match(out,/Renoise 1/);assert.match(main,/自家功能/);
 assert.match(out,/近 14 天没有官方记录：[^<]*Flova/);
 assert.doesNotMatch(out,/旧功能|基线入口|<img src=x|javascript:|ShotLab|Updream/);
 assert.match(main,/OiiOii <small>近 14 天没有官方记录[\s\S]*更早的记录[\s\S]*<span>白模预演台<\/span><small>10-02/);
 run("state.releaseWindow='30';render()");out=node('content').innerHTML;assert.match(out,/旧功能/);
 run("state.followBrand='LibTV';render()");out=node('content').innerHTML;
 assert.match(out,/aria-pressed="true" data-follow="LibTV"/);assert.match(out,/<b>新发现<\/b><a[^>]*>剪辑器/);assert.doesNotMatch(out,/Kling 4\.5 Preview|旧功能/);
 assert.match(run('routeQuery()'),/brand=LibTV/);assert.equal(setup({query:'?view=follow&brand=LibTV&days=30'}).run('state.followBrand+state.releaseWindow'),'LibTV30');
 run("state.followBrand='不存在';render()");assert.match(node('content').innerHTML,/aria-pressed="true" data-follow="all"/);
});
test('model follow page lists verified releases by category with strengths',async()=>{
 const {run,node,requested}=setup({query:'?view=fresh',now:'2026-12-18T05:00:00Z'});await run('loadData()');
 assert.deepEqual([...new Set(requested)].sort(),['aihot-items.json','aipick-data.json','launch-films.json','model-releases-30d.json']);run('state.launchFilms=null');
 const rows=[{modelName:'PixVerse V7 Turbo',vendor:'PixVerse',category:'video',publishedAt:'2026-12-15',summary:'快',url:'https://example.com/t'},
  {modelName:'PixVerse V7',vendor:'PixVerse',category:'video',publishedAt:'2026-12-15',summary:'长镜头可原生生成音频',url:'https://pixverse.ai/en/blog/v7',access:'网页与 API'},
  {modelName:'Midjourney V9',vendor:'Midjourney',category:'image',publishedAt:'2026-12-17',summary:'设定',url:'https://example.com/mj'},
  {modelName:'Hy Image 3.5',vendor:'腾讯混元',category:'image',publishedAt:'2026-12-17',summary:'图像生成与编辑',url:'https://example.com/hy'},
  {modelName:'Fish Audio S3',vendor:'Fish Audio',category:'audio',publishedAt:'2026-12-15',summary:'语音',url:'https://example.com/f'},
  {modelName:'GPT-Live-1.2',vendor:'OpenAI',category:'audio',publishedAt:'2026-12-16',summary:'全双工视频',url:'https://openai.com/index/introducing-gpt-live-1-2',verificationMethod:'automatic-single-official'},
  {modelName:'Nemotron',vendor:'NVIDIA',category:'llm',publishedAt:'2026-12-15',summary:'路由',url:'https://example.com/n'},
  {modelName:'GPT 旧模型',vendor:'OpenAI',category:'llm',publishedAt:'2026-11-25',summary:'旧',url:'https://example.com/old'},
  {modelName:'Seed3D 3.0',vendor:'Seed',category:'3d',publishedAt:'2026-12-14',summary:'建模',url:'https://example.com/3d'}];
 run('state.modelReleases='+JSON.stringify(rows)+';state.modelReleaseData={verifiedStages:[{modelName:"Kling 4.5 Preview",vendor:"快手可灵",category:"video",stage:"preview",stageDate:"2026-12-14",summary:"预览",url:"https://example.com/k"}]};state.aihot.items=[];state.aipick={items:[{title:"火山引擎发布 Seedance 2.6 系列，新增 Flash 版",latestAt:"2026-12-18T03:00:00Z",links:{story:"https://aipick.news/story/1",original:"https://mp.weixin.qq.com/s/x"}},{title:"PixVerse V7 发布视频模型",latestAt:"2026-12-18T03:00:00Z",links:{story:"https://aipick.news/story/2"}},{title:"某公司发布财报",latestAt:"2026-12-18T03:00:00Z",links:{story:"https://aipick.news/story/3"}}]};render()');
 let out=node('content').innerHTML;
 assert.match(out,/Kling 4\.5 Preview/);assert.match(out,/<span class="pill">预览<\/span>/);assert.doesNotMatch(out,/Nemotron|Hy Image|Seed3D|Fish Audio/);
 assert.doesNotMatch(out,/未经官方核实|未核实|火山引擎发布 Seedance|财报|PixVerse V7 发布视频模型/);
 assert.match(out,/GPT-Live-1\.2/);assert.doesNotMatch(out,/官方单源/);assert.match(out,/href="\.\/opportunities\.html"/);
 assert.match(out,/模型上新/);assert.match(out,/视频 2/);assert.match(out,/图片 1/);assert.match(out,/大语言模型 0/);
 assert.match(out,/PixVerse V7 \/ PixVerse V7 Turbo/);assert.match(out,/适合：卡点广告、剧情预告/);assert.match(out,/官方指南/);
 assert.doesNotMatch(out,/旧模型/);
 assert.ok(out.indexOf('id="fresh-video"')<out.indexOf('id="fresh-image"')&&out.indexOf('id="fresh-image"')<out.indexOf('id="fresh-audio"')&&out.indexOf('id="fresh-audio"')<out.indexOf('id="fresh-llm"'));
 run("state.releaseWindow='30';render()");assert.match(node('content').innerHTML,/旧模型/);
 run("state.releaseCategory='image';render()");out=node('content').innerHTML;
 assert.match(out,/aria-pressed="true" data-release-cat="image"/);assert.match(out,/Midjourney V9/);assert.doesNotMatch(out,/PixVerse V7<|Hy Image/);
});

test('brief page groups competitors by kind, keeps undated finds apart and keeps only creative news',async()=>{
 const {run,node,requested}=setup({query:'',now:'2026-12-18T05:00:00Z'});await run('loadData()');run('state.juyaWeek=[]');
 for(const f of ['app-updates.json','model-releases-30d.json','aihot-items.json','aipick-data.json','juya-daily.json'])assert.ok(requested.includes(f),f);
 run(`state.appUpdates={sources:[{id:'libtv-home',vendor:'LibTV'},{id:'shot',vendor:'ShotLab'},{id:'tap',vendor:'TapNow'},{id:'jm',vendor:'即梦'}],events:[
  {sourceId:'libtv-home',featureName:'画布模板',summaryZh:'画布支持模板，长说明放在详情里。',publisherCalendarDay:'2026-12-17',featureUrl:'https://www.libtv.com/'},
  {sourceId:'libtv-home',featureName:'Introducing Kling 4.5 on LibTV',updateType:'model-integration',summaryZh:'可灵 4.5 生成 45 秒视频。',publisherCalendarDay:'2026-12-17',featureUrl:'https://www.libtv.com/k'},
  {sourceId:'tap',featureName:'Demo A',updateType:'product-demo',semanticTitleZh:'演示甲',publisherCalendarDay:'2026-12-17'},{sourceId:'tap',featureName:'Demo B',updateType:'product-demo',semanticTitleZh:'演示乙',publisherCalendarDay:'2026-12-17'},
  {sourceId:'jm',featureName:'3D 换配色',productArea:'3D 生成',publisherCalendarDay:'2026-12-17'},{sourceId:'jm',featureName:'Seed3D 多视角建模',productArea:'3D 生成',publisherCalendarDay:'2026-12-17'},
  {sourceId:'jm',featureName:'新入口',kind:'new-surface',observedAt:'2026-12-18T01:00:00Z'},
  {sourceId:'shot',featureName:'X',summaryZh:'不该出现',publisherCalendarDay:'2026-12-17',featureUrl:'https://shot.example/'}]};
  state.modelReleases=[{modelName:'HappyWan',vendor:'阿里巴巴',category:'video',publishedAt:'2026-12-18',summary:'长镜头',url:'https://example.com/w'},{modelName:'HappyWan Prime',vendor:'阿里巴巴',category:'video',publishedAt:'2026-12-18',summary:'优速',url:'https://example.com/p'}];state.modelReleaseData={};
  state.aihot.items=[{id:'1',category:'paper',title:'大模型数学证明论文',publishedAt:'2026-12-18T01:00:00Z',links:{original:'https://a.example/1'}},{id:'2',category:'ai-models',title:'Mistral 发布新模型',publishedAt:'2026-12-18T01:00:00Z',links:{original:'https://a.example/2'}},{id:'3',category:'industry',title:'某公司发布视频生成工具',publishedAt:'2026-12-17T01:00:00Z',links:{original:'https://a.example/3'}}];
  state.aipick={items:[{id:'4',category:'ai-models',title:'Mistral 发布新模型',publishedAt:'2026-12-18T02:00:00Z',links:{original:'https://b.example/4'}},{id:'5',category:'industry',title:'芯片融资新闻',publishedAt:'2026-12-18T02:00:00Z',links:{}}],hotTopics:[{title:'Seedance 2.6 实测',latestAt:'2026-12-18T03:00:00Z',links:{story:'https://b.example/s'}}]};
  state.juyaDaily={fetchedAt:'2026-12-18T02:17:33Z',items:[{category:'要闻',title:'OpenAI 重置额度',url:'https://example.com/j'}]};render()`);
 const out=node('content').innerHTML;
 assert.match(out,/今日速览/);assert.doesNotMatch(out,/不该出现/);assert.match(out,/<b>HappyWan<\/b>[^<]*<a[^>]*>另有 HappyWan Prime。长镜头/);
 assert.match(out,/<h3 class="bk">视频 <small>2<\/small>/);assert.match(out,/接入 Kling 4\.5/);assert.match(out,/TapNow<\/b><span>发了 2 条演示视频<\/span>/);
 assert.match(out,/<h3 class="bk">3D <small>1<\/small>/);assert.match(out,/3D 生成 · 2 项更新/);
 assert.match(out,/<h3 class="bk">工作室 \/ 智能体 <small>1<\/small>/);assert.match(out,/<span>画布模板<\/span>/);assert.match(out,/<p>画布支持模板，长说明放在详情里。/);
 const today=out.split('官网上新看到的')[0];assert.doesNotMatch(today,/新入口/);assert.match(out,/<details class="topic-section brief-block"><summary>官网上新看到的 <small>1 条/);
 const news=out.slice(out.indexOf('<h2>资讯'));
 assert.match(news,/Mistral 发布新模型<\/a><small>2 个来源 · AIHOT \/ AIPick<\/small>/);assert.match(news,/某公司发布视频生成工具/);assert.match(news,/Seedance 2\.6 实测/);
 assert.doesNotMatch(news,/数学证明|芯片融资|重置额度/);assert.match(out,/data-view="follow"/);
});

test('brief news groups reports about one model version under its launch report',async()=>{
 const {run,node}=setup({query:'',now:'2026-12-22T05:00:00Z'});await run('loadData()');run('state.juyaWeek=[]');
 const n=(id,title,h,category='ai-models')=>({id,category,title,publishedAt:'2026-12-22T0'+h+':00:00Z',links:{original:'https://a.example/'+id}});
 run('state.aihot.items='+JSON.stringify([n('1','Claude Opus 5.6 登顶智能指数',4),n('2','Anthropic 发布 Claude Opus 5.6 和 Sonnet 5.6',1),n('3','AWS 上线 Claude Sonnet 5.6',3),n('4','Kimi 发布 K3.2 Flash',2),n('5','演示自动回复视频号评论区',2,'tip')])+';state.aipick={};state.juyaDaily={};render()');
 const out=node('content').innerHTML,news=out.slice(out.indexOf('<h2>资讯'));
 assert.match(out,/资讯 2</);assert.match(news,/<summary><b>模型<\/b><span>Anthropic 发布 Claude Opus 5\.6 和 Sonnet 5\.6<\/span><small>AIHOT · 相关 3 条<\/small>/);
 for(const id of ['1','2','3','4'])assert.match(news,new RegExp('href="https://a\\.example/'+id+'"'));
 assert.doesNotMatch(news,/视频号/);
});

test('brief puts creative news and creative models before language models and far-off topics',async()=>{
 const {run,node}=setup({query:'',now:'2026-12-22T05:00:00Z'});await run('loadData()');
 const n=(title,h)=>({id:title,category:'ai-models',title,publishedAt:'2026-12-22T0'+h+':00:00Z',links:{original:'https://a.example/x'}});
 const m=(modelName,category,day)=>({modelName,category,vendor:'V',publishedAt:day,summary:'说明',url:'https://m.example/'});
 run('state.juyaWeek=[];state.juyaDaily={};state.aipick={items:'+JSON.stringify([n('某厂发布网络安全模型',4)])+'};state.aihot.items='+JSON.stringify([n('某厂发布网络安全模型',4),n('某厂发布推理模型',3),n('Runway 更新视频编辑',1)])+';state.modelReleaseData={};state.modelReleases='+JSON.stringify([m('Kimi K3.2 Flash','llm','2026-12-22'),m('Eleven Lipsync','video','2026-12-21')])+';render()');
 const out=node('content').innerHTML,at=s=>{const i=out.indexOf(s);assert.ok(i>=0,s);return i};
 assert.ok(at('Runway 更新视频编辑')<at('某厂发布推理模型'));assert.doesNotMatch(out,/某厂发布网络安全模型/);
 assert.ok(at('Eleven Lipsync')<at('Kimi K3.2 Flash'));
});

test('global search finds competitor features and packaged guides by plain words',async()=>{
 const {run}=setup({query:'',now:'2026-12-22T05:00:00Z'});
 run(`state.gap={features:[{name:'代码成片 / 动效（MG）',competitors:[{brand:'LibTV',title:'代码成片',url:'https://www.libtv.com/',day:'2026-12-18',observed:true}]}]};
  state.scenePackaging={items:[{brand:'Higgsfield',kind:'指南',title:'我们如何制作打斗戏',summary:'在 Houdini 中制作',url:'https://higgsfield.ai/zh/guides/east-reach',day:'2026-12-22',scenes:['代码 / CGI 制作'],models:[],tools:[],steps:['材质和灯光']}]};buildGlobalIndex()`);
 assert.deepEqual(JSON.parse(JSON.stringify(run("searchGlobal('代码成片','all').map(x=>x.title)"))),['代码成片 / 动效（MG）：LibTV']);
 run("state.gap.features[0].name='动漫 / 漫画工作室';buildGlobalIndex()");assert.equal(run("searchGlobal('动漫工作室','feature').length"),1);
 assert.equal(run("searchGlobal('houdini','feature')[0].action.url"),'https://higgsfield.ai/zh/guides/east-reach');
 run("state.view='brief';state.appUpdates={reviewedObservations:[{brand:'TapNow',title:'Animation Studio × Kling 4.5 Preview',observedOn:'2026-12-22',sourceUrl:'https://t.example/',packaging:{models:['Kling 4.5 Preview'],scenes:['动漫']}}]};state.modelReleaseData={}");
 const html=run('sceneChanceBlock(Date.now())');
 assert.match(html,/TapNow 把 Kling 4\.5 Preview 做成动漫方案/);assert.match(html,/Higgsfield：我们如何制作打斗戏/);assert.match(html,/他们的步骤：材质和灯光/);
});

test('juya keeps seven days: two days on the brief, any issue on the briefing page',async()=>{
 const issue=(d,items)=>({title:'AI 早报 '+d,sourceUrl:'https://daily.juya.uk/issues/'+d+'/',fetchedAt:'2026-12-22T04:00:00Z',items});
 const it=(category,title)=>({category,title,summary:title,url:'https://j.example/'+encodeURIComponent(title),links:[]});
 const today=issue('2026-12-22',[it('要闻','Google 推出 Antigravity 原生移动应用'),it('要闻','Claude 推出节日用量活动'),it('要闻','OpenAI 推出订阅用量活动')]);
 const week=[today,issue('2026-12-21',[it('产品应用','昨天的视频新闻')]),issue('2026-12-18',[it('产品应用','四天前的视频新闻')])];
 const seed='state.aihot.items=[];state.aipick={};state.juyaDaily='+JSON.stringify(today)+';state.juyaWeek='+JSON.stringify(week)+';render()';
 let {run,node,requested}=setup({query:'',now:'2026-12-22T05:00:00Z'});await run('loadData()');assert.ok(requested.includes('juya-week.json'));run(seed);
 const news=node('content').innerHTML.split('<h2>资讯')[1];
 assert.match(news,/Antigravity/);assert.match(news,/昨天的视频新闻/);assert.doesNotMatch(news,/四天前|用量活动/);
 ({run,node,requested}=setup({query:'?view=feeds&briefing=juya',now:'2026-12-22T05:00:00Z'}));await run('loadData()');assert.ok(requested.includes('juya-week.json'));run(seed);
 let out=node('content').innerHTML;assert.equal((out.match(/data-juya-issue=/g)||[]).length,3);assert.match(out,/aria-pressed="true" data-juya-issue="2026-12-22"/);assert.doesNotMatch(out,/四天前/);
 run("state.juyaIssue='2026-12-18';render()");out=node('content').innerHTML;assert.match(out,/四天前的视频新闻/);assert.match(out,/aria-pressed="true" data-juya-issue="2026-12-18"/);assert.match(out,/issues\/2026-12-18/);
});

test('official workflow guides remain visible without inventing model records',async()=>{
 const {run}=setup();await run('loadAllForTests()');
 const page=(category,type)=>run("state.practiceCategory='"+category+"';state.modelPracticeType='"+type+"';modelPracticePage()");
 assert.match(page('视频','tutorial'),/官方教程与工作流/);
 assert.match(page('视频','tutorial'),/higgsfield\.ai\/guides\/itokiri-anime/);
 assert.doesNotMatch(page('视频','model'),/itokiri-anime/);
 assert.doesNotMatch(page('图片','tutorial'),/itokiri-anime/);
});

test('opportunities page is self-contained, escapes data and shows no unverified wording',()=>{
 const page=fs.readFileSync(path.join(root,'site/opportunities.html'),'utf8');
 assert.match(page,/fetch\('\.\/data\/opportunities\.json'/);
 assert.doesNotMatch(page,/<script src=|<link rel="stylesheet"|未核实|待核实/);
 const script=page.match(/<script>([\s\S]*)<\/script>/)[1];
 const nodes={};const el=id=>nodes[id]||(nodes[id]={innerHTML:'',textContent:'',setAttribute(){}});
 let resolveDone;const done=new Promise(r=>resolveDone=r);
 const data={schema:'opportunities/v2',updatedAt:'2026-12-20T15:19:00Z',windowEnd:'2026-12-20',picks:['b'],cards:[
  {id:'a',kind:'early',title:'其他卡',category:'music',fact:'刚发布',ours:{level:'none',text:'没看到'},suggestion:'',evidence:[]},
  {id:'b',kind:'gap',title:'<img src=x onerror=1>',category:'image',fact:'Runway 已上线',ours:{level:'none',text:'官网和公开插件里没看到'},suggestion:'可考虑：接入',sourceUrl:'javascript:alert(1)',
   evidence:[{brand:'Runway',title:'<b>x</b>',url:'https://r.example/x',day:'2026-12-20',observed:true}]}]};
 const ctx={document:{getElementById:el,addEventListener(){},querySelectorAll:()=>[]},
  fetch:()=>Promise.resolve({ok:true,json:()=>Promise.resolve(data)}).finally(()=>setTimeout(resolveDone,0)),setTimeout,String,Object,Promise};
 vm.runInNewContext(script,ctx);
 return done.then(()=>{
  const out=nodes.picks.innerHTML;
  assert.doesNotMatch(out,/<img|<b>x|javascript:|其他卡/);assert.match(out,/&lt;img/);
  assert.match(out,/别家有，我们没看到/);assert.match(out,/可考虑：接入/);assert.match(out,/12-20 发现/);
  assert.match(nodes.rest.innerHTML,/其他卡/);
 });
});

test('competitor page lists the studios a brand runs, with its live model menu',async()=>{
 const {run}=setup();await run('loadAllForTests()');
 run('state.appUpdates='+JSON.stringify({sources:[{id:'capcut-studio-nav',vendor:'CapCut',role:'first-party',entries:{a:{featureName:'HappyWan',productArea:'CapCut 模型目录',visibleInLatestRead:true},b:{featureName:'Old Model',productArea:'CapCut 模型目录',visibleInLatestRead:false}}}],events:[],
  studioDirectory:[{brand:'CapCut',group:'剪辑 Agent',name:'EditPilot<b>',what:'一句话让它加字幕',url:'https://www.capcut.com/tools/edit-pilot',checkedOn:'2026-12-23'},{brand:'剪映',group:'工作室',name:'剪映 Hub',what:'桌面专业版里的创作画布',url:'https://www.jianying.com/',checkedOn:'2026-12-23',login:true}]}));
 run("state.followBrand='CapCut'");const one=run('competitorFollowPage()');
 assert.match(one,/CapCut 有哪些工作室/);assert.match(one,/一句话让它加字幕/);assert.match(one,/可选模型：HappyWan</);assert.doesNotMatch(one,/Old Model|EditPilot<b>|剪映 有哪些工作室/);
 run("state.followBrand='all'");const all=run('competitorFollowPage()');assert.match(all,/剪映 有哪些工作室/);assert.match(all,/登录后可见/);
 run('buildGlobalIndex()');assert.equal(run("searchGlobal('EditPilot','feature').length"),1);
});

test('articles on how others build things have their own block, are searchable and not listed twice',async()=>{
 const {run}=setup();await run('loadAllForTests()');
 run('state.essays='+JSON.stringify([
  {brand:'OpenAI',kind:'思路',title:'<b>智能界面</b>',url:'https://openai.com/x',day:'2026-12-18',takeaway:'先做好组件',topic:'界面与交互'},
  {brand:'Higgsfield',kind:'作品拆解',title:'我们如何制作打斗戏',url:'https://higgsfield.ai/zh/guides/e',day:'2026-12-22',takeaway:'四天做完',topic:'视频与创作'},
  {brand:'Higgsfield',kind:'开源',title:'代码画短片',url:'https://github.com/h/x',day:'',takeaway:'每一帧都用代码画',topic:'视频与创作'}]));
 const out=run('essaysBlock()');
 assert.doesNotMatch(out,/<b>智能/);assert.match(out,/值得细看/);
 assert.ok(out.indexOf('思路')<out.indexOf('作品拆解')&&out.indexOf('作品拆解')<out.indexOf('开源 '));
 assert.equal(run("filmBreakdown({kind:'指南',title:'我们如何制作打斗戏',url:'https://higgsfield.ai/zh/guides/e',models:[]})"),true);
 assert.equal(run("filmBreakdown({kind:'指南',title:'用 Kling 4.5 制作打斗戏',url:'https://higgsfield.ai/zh/guides/e',models:['Kling 4.5']})"),false);
 run('buildGlobalIndex()');assert.equal(run("searchGlobal('每一帧','feature').length"),1);
 run('state.essays=[]');assert.equal(run('essaysBlock()'),'');
});

test('followed official accounts always show, and sound news passes the news filter',async()=>{
 const {run}=setup();await run('loadAllForTests()');
 run("state.followed="+JSON.stringify([{account:'OpenAI Developers',handle:'OpenAIDevs',title:'改进声音<b>生成</b>',summary:'高保真立体声',url:'https://x.com/OpenAIDevs/status/1',publishedAt:'2026-12-24T00:21:15Z',more:[{title:'付费套餐开放',url:'https://x.com/OpenAIDevs/status/2'}]},
  {account:'OpenAI Developers',handle:'OpenAIDevs',title:'太旧的帖子',summary:'',url:'https://x.com/OpenAIDevs/status/3',publishedAt:'2026-12-10T00:00:00Z'}]));
 const out=run("followedBlock(Date.parse('2026-12-24T04:00:00Z'))");
 assert.match(out,/重点账号/);assert.match(out,/2 条帖子/);assert.match(out,/付费套餐开放/);assert.doesNotMatch(out,/<b>生成|太旧/);
 run('buildGlobalIndex()');assert.equal(run("searchGlobal('高保真立体声','feature').length"),1);
 run("state.aipick={};state.juyaDaily={};state.juyaWeek=[];state.aihot={items:[{title:'OpenAI 改进 ChatGPT 的声音生成能力',category:'ai-products',publishedAt:'2026-12-24T00:21:15Z',links:{original:'https://x.com/a/status/9'}}]}");
 assert.equal(run("briefNews(Date.parse('2026-12-24T04:00:00Z')).length"),1);
 run('state.followed=[]');assert.equal(run('followedBlock(Date.now())'),'');
});

test('model packaging table groups by what Renoise already has and escapes data',async()=>{
 const script=fs.readFileSync(path.join(root,'site/opportunities.html'),'utf8').match(/<script>([\s\S]*)<\/script>/)[1];
 const nodes={};const offer={brand:'Higgsfield',title:'<b>x</b>',url:'https://h.example/x',day:'2026-12-16',observed:false,scenes:['广告营销'],hook:'更多爆款',start:'/meta-ads',steps:['一','二']};
 const row=(name,model,packaging)=>({name,category:'video',day:'2026-12-15',offers:[offer],scenes:['广告营销'],renoise:{model,modelUrl:'https://renoise.ai/m',packaging,pages:[]}});
 const data={schema:'model-packaging/v1',pagesRead:206,models:[row('M1','version','scene'),row('M2','none','none'),row('M3','version','packaged')],scenes:[{name:'动漫',offers:[offer],renoise:{packaging:'none',pages:[]}}]};
 const ctx={document:{getElementById:id=>nodes[id]||(nodes[id]={innerHTML:'',textContent:'',scrollIntoView(){}})},location:{hash:''},
  fetch:u=>Promise.resolve({ok:u.includes('model-packaging'),json:()=>Promise.resolve(data)}),String,Object,Promise};
 vm.runInNewContext(script,ctx);await new Promise(r=>setTimeout(r,20));
 const out=nodes.pack.innerHTML;
 assert.doesNotMatch(out,/<b>x/);assert.match(out,/\/meta-ads/);assert.match(out,/一 → 二/);
 const at=s=>out.indexOf(s);
 assert.ok(at('模型已有，还没看到专门的包装')<at('M1')&&at('M1')<at('模型也没看到')&&at('M2')<at('已经在主推')&&at('已经在主推')<at('M3'));
 assert.match(out,/没看到不代表产品里没有/);
});

test('competitor rows without a Chinese summary fall back to the original title, never a placeholder',async()=>{
 const {run}=setup();await run('loadAllForTests()');
 assert.equal(run("followZh({featureName:'Meet Higgsfield Anime Studio: Short Story to Anime Video',updateType:'product-release'})"),'');
 assert.doesNotMatch(fs.readFileSync(path.join(root,'site/creator-intel.js'),'utf8'),/暂无中文说明/);
});

test('the same launch from a blog post and a changelog entry is one competitor item',async()=>{
 const {run}=setup();await run('loadAllForTests()');
 const rows=JSON.parse(run(`JSON.stringify(followEvents({sources:[{id:'hb',vendor:'Higgsfield'},{id:'hc',vendor:'Higgsfield'}],events:[
  {sourceId:'hb',featureName:'Meet Higgsfield Anime Studio: Short Story to Anime Video',semanticTitleZh:'推出 Higgsfield Anime Studio：把短故事变成动漫视频',publisherCalendarDay:'2026-12-19',sourceUrl:'https://higgsfield.ai/blog/anime'},
  {sourceId:'hc',featureName:'Anime Studio',semanticSummaryZh:'Higgsfield推出的Anime Studio工具支持根据脚本、漫画或创意生成3至45秒的带声音动画视频。',publisherCalendarDay:'2026-12-19',sourceUrl:'https://higgsfield.ai/changelog'},
  {sourceId:'hc',featureName:'Canvas',publisherCalendarDay:'2026-12-19'},{sourceId:'hc',featureName:'Canvas templates',publisherCalendarDay:'2026-12-19'}]},null,7,Date.parse('2026-12-20T00:00:00Z')))`));
 const anime=rows.filter(r=>/anime/i.test(r.name));
 assert.equal(anime.length,1);assert.match(anime[0].note,/3至45秒/);assert.equal(anime[0].url,'https://higgsfield.ai/changelog');
 assert.equal(rows.filter(r=>/canvas/i.test(r.name)).length,2,'short names are never merged');
});

test('brief news shows up to eight rows before folding, never fold a single leftover',async()=>{
 const {run,node}=setup({query:'',now:'2026-12-18T05:00:00Z'});await run('loadData()');run('state.juyaWeek=[]');
 const news=n=>{run(`state.aihot.items=[];state.aipick={};state.juyaDaily={fetchedAt:'2026-12-18T02:17:33Z',items:Array.from({length:${n}},(_, i)=>({category:'产品应用',title:'视频工具'+'甲乙丙丁戊己庚辛壬癸子丑'[i]+'上线第'+i+'号',url:'https://example.com/'+i}))};render()`);const out=node('content').innerHTML;return out.slice(out.indexOf('<h2>资讯')).split('</section>')[0]};
 assert.doesNotMatch(news(9),/其余/);assert.match(news(9),/第8号/);
 assert.match(news(10),/其余 2 条/);
});

test('model cards show official strengths read from the release page, hand-written readings win',async()=>{
 const {run,node}=setup({query:'?view=fresh',now:'2026-12-20T05:00:00Z'});await run('loadAllForTests()');
 run(`state.releaseWindow='14';state.modelReleases=[{modelName:'Midjourney V9',vendor:'Midjourney',category:'image',publishedAt:'2026-12-09',summary:'成为默认图像模型。',url:'https://example.com/mj',evidenceType:'official-release',verifiedAt:'x',strength:{tags:['文字渲染','高分辨率'],bestFor:'适合做带文字的海报和高清大图。'}},{modelName:'Kling 4.5 Preview',vendor:'快手',category:'video',publishedAt:'2026-12-14',summary:'s',url:'https://example.com/k',strength:{tags:['写实质感'],bestFor:'适合做写实广告。'}}];state.modelReleaseData={items:state.modelReleases};render()`);
 const out=node('content').innerHTML;
 assert.match(out,/Midjourney V9/,'12 days old is inside the default 14-day window');
 assert.match(out,/文字渲染/);assert.match(out,/适合：做带文字的海报和高清大图。/);
 assert.match(out,/动漫短片、连续动作分镜/,'hand-written Kling reading stays');assert.doesNotMatch(out,/写实广告/);
 assert.doesNotMatch(out,/近 7 天/);assert.match(out,/近 14 天/);
});

test('undated model-directory sightings of one brand fold into one row; window labels say the real range',async()=>{
 const {run,node}=setup({query:'',now:'2026-12-18T05:00:00Z'});await run('loadData()');
 run(`state.appUpdates={sources:[{id:'oi',vendor:'OiiOii'}],events:[
  {sourceId:'oi',featureName:'Kling 4.5',kind:'new-model',updateType:'surface-observation',observedAt:'2026-12-17T01:00:00Z'},
  {sourceId:'oi',featureName:'Magi 2',kind:'new-model',updateType:'surface-observation',observedAt:'2026-12-17T01:00:00Z'},
  {sourceId:'oi',featureName:'Animation Studio',kind:'new-surface',updateType:'product-release',summaryZh:'官方应用页列为最新。',observedAt:'2026-12-17T01:00:00Z'}]};
  state.modelReleases=[{modelName:'Kling 4.5',vendor:'快手',category:'video',publishedAt:'2026-12-10',summary:'长镜头',url:'https://example.com/k'}];state.modelReleaseData={};render()`);
 const out=node('content').innerHTML,seen=out.slice(out.indexOf('官网上新看到的'));
 assert.match(seen,/官网上新看到的 <small>2 条/);assert.match(seen,/<b>OiiOii<\/b><span>官网列出 Kling 4\.5、Magi 2<\/span>/);assert.match(seen,/<p>Kling 4\.5、Magi 2<\/p>/);
 assert.match(seen,/Animation Studio/,'evidence wording never becomes the headline');assert.doesNotMatch(seen,/>官方应用页列为最新/);
 assert.match(out,/模型上新 <small>今天和昨天没有新的，下面是近 14 天的/);
});

test('brief puts three or more brands doing the same model or feature on one line, earliest first',async()=>{
 const {run,node}=setup({query:'',now:'2026-12-19T05:00:00Z'});await run('loadData()');
 run(`state.appUpdates={sources:[{id:'h',vendor:'Higgsfield'},{id:'r',vendor:'Runway'},{id:'t',vendor:'TapNow'},{id:'n',vendor:'Renoise'},{id:'l',vendor:'LibTV'}],events:[
  {sourceId:'h',featureName:'Introducing Seedance 2.6 on Higgsfield',publisherCalendarDay:'2026-12-18',publisherReleaseAt:'2026-12-18T13:05:00Z',updateType:'model-integration'},
  {sourceId:'r',featureName:'Seedance 2.6 on Runway Dev',publisherCalendarDay:'2026-12-18',publisherReleaseAt:'2026-12-18T13:01:00Z',updateType:'model-integration'},
  {sourceId:'t',featureName:'What Would You Shoot with Seedance?',videoPublishedAt:'2026-12-18T13:09:00Z',updateType:'product-demo'},
  {sourceId:'n',featureName:'Seedance 2.6 默认上线',publisherCalendarDay:'2026-12-18',updateType:'product-release'},
  {sourceId:'h',featureName:'Anime Studio',publisherCalendarDay:'2026-12-17',updateType:'product-release'},
  {sourceId:'l',featureName:'动漫工作室上线',publisherCalendarDay:'2026-12-18',updateType:'product-release'},
  {sourceId:'r',featureName:'Kling 4.5 on Runway Dev',publisherCalendarDay:'2026-12-18',updateType:'model-integration'},
  {sourceId:'h',featureName:'Kling 4.5 Preview',publisherCalendarDay:'2026-12-18',updateType:'model-integration'}]};state.modelReleaseData={};render()`);
 const out=node('content').innerHTML;
 assert.ok(out.indexOf('几家同时在做')<out.indexOf('竞品动态'),'the shared move comes first');
 assert.match(out,/<b>3 家<\/b><span>都上了 Seedance 2\.6：Runway、Higgsfield、TapNow；Renoise 也有<\/span><small>8 分钟内<\/small>/);
 assert.match(out,/<li><(?:a|span)[^>]*>Renoise 12-18 · [^<]*Seedance 2\.6/,'our own entry is in the same list');
 assert.doesNotMatch(out,/都在做动漫工作室/,'two brands may be chance');assert.doesNotMatch(out,/都上了 Kling/);
});

test('shared moves count official-site finds and older starts, as long as the latest brand moved this week',async()=>{
 const {run,node}=setup({query:'',now:'2026-12-19T05:00:00Z'});await run('loadData()');
 run(`state.appUpdates={sources:[{id:'h',vendor:'Higgsfield'},{id:'o',vendor:'OiiOii'},{id:'f',vendor:'Flova'}],events:[
  {sourceId:'h',featureName:'Higgsfield Arena',publisherCalendarDay:'2026-12-05',kind:'new-changelog-entry',updateType:'product-release'},
  {sourceId:'o',featureName:'模型竞技场入口',kind:'new-product-surface',updateType:'surface-observation',observedAt:'2026-12-18T13:15:00Z'},
  {sourceId:'f',featureName:'MiniMax H3 图像',publisherCalendarDay:'2026-12-10',updateType:'model-integration'},
  {sourceId:'o',featureName:'MiniMax H3 Max',kind:'new-model',updateType:'surface-observation',observedAt:'2026-12-12T01:00:00Z'},
  {sourceId:'h',featureName:'MiniMax M4',publisherCalendarDay:'2026-12-18',updateType:'model-integration'},
  {sourceId:'h',featureName:'Kling O1',publisherCalendarDay:'2026-12-18',updateType:'model-integration'},{sourceId:'o',featureName:'Kling O1',kind:'new-model',updateType:'surface-observation',observedAt:'2026-12-18T01:00:00Z'},{sourceId:'f',featureName:'Kling 4.5',publisherCalendarDay:'2026-12-18',updateType:'model-integration'}],
  reviewedObservations:[{brand:'LibTV',title:'LibTV Arena 视频模型竞技场已开放',observedOn:'2026-12-18',sourceUrl:'https://example.com/a'}]};state.modelReleaseData={};render()`);
 const out=node('content').innerHTML;
 assert.match(out,/<b>3 家<\/b><span>都在做模型竞技场：Higgsfield、OiiOii、LibTV<\/span><small>最近 12-1[89]<\/small>/);
 assert.match(out,/OiiOii 12-19 发现|OiiOii 12-18 发现/);assert.doesNotMatch(out,/都上了 MiniMax/);assert.doesNotMatch(out,/都上了 Kling/,'Kling O1 and Kling 4.5 are different models');
});

test('follow page names demo models, keeps half-clause and symbol titles readable, and files partnerships apart',async()=>{
 const {run,node}=setup({query:'',now:'2026-12-19T05:00:00Z'});await run('loadData()');
 run(`state.view='follow';state.appUpdates={sources:[{id:'t',vendor:'TapNow'},{id:'f',vendor:'Flova'},{id:'h',vendor:'Higgsfield'}],events:[
  {sourceId:'t',featureName:'One Shot | Kling 4.5 on TapNow',videoPublishedAt:'2026-12-18T11:00:00Z',updateType:'product-demo'},
  {sourceId:'t',featureName:'Day0 | Seedance 2.6 in TapNow',videoPublishedAt:'2026-12-18T12:00:00Z',updateType:'product-demo'},
  {sourceId:'f',featureName:'Edit subtitles and text in an edit',publisherCalendarDay:'2026-12-17',updateType:'product-improvement',summaryZh:'在新的编辑器中，用户可以调整字幕时间轴、批量编辑字幕。'},
  {sourceId:'h',featureName:'Higgsfield Joins OpenAI as a Launch Partner of ChatGPT for Marketing',semanticTitleZh:'Higgsfield 成为 OpenAI ChatGPT 营销合作伙伴',publisherCalendarDay:'2026-12-18',updateType:'product-update'}],
  reviewedObservations:[{brand:'Flova',title:'Flova × WorkBuddy 连接器',kind:'当前功能',historicalEvidenceDate:'2026-12-16',observedOn:'2026-12-16',sourceUrl:'https://f.example/w'},{brand:'OiiOii',title:'模型竞技场入口',kind:'当前功能',observedOn:'2026-12-18',sourceUrl:'https://o.example/a'},{brand:'OiiOii',title:'OiiOii 模型竞技场已开放',kind:'当前功能',observedOn:'2026-12-18',sourceUrl:'https://o.example/b'}]};state.modelReleaseData={};render()`);
 const out=node('content').innerHTML;
 assert.match(out,/<span>发了 2 条演示视频：Kling 4\.5、Seedance 2\.6<\/span>/);
 assert.doesNotMatch(out,/>在新的编辑器中</);assert.match(out,/调整字幕时间轴/);
 assert.match(out,/>WorkBuddy 连接器</);assert.match(out,/OiiOii <small>1 条 · 新发现 1/,'one arena find, not two');assert.match(out,/<b>合作 \/ 营销<\/b>/);
});

test('scene radar: arena category leaders, competitor packaging and the scene view of the follow page',async()=>{
 const {run,node}=setup({query:'',now:'2026-12-21T05:00:00Z'});await run('loadData()');
 run(`state.arenaBoards={higgsfield:[{name:'商业广告',url:'https://higgsfield.ai/zh/arena?board=video&case=marketing',date:'2026-12-21',rows:[['1','Happy Wan','1168±45'],['2','Seedance 2.5','1130±46'],['—','Kling 4.5 Preview','校准中'],['3','Muse Video 2','1119±48']]},{name:'爆款 / 社交内容',url:'u',date:'2026-12-21',rows:[['1','Black Swan\\nMuse Video 2','1148±25'],['—','Kling 4.5 Preview\\n仅 T2V','1088±19'],['2','Happy Wan','1078±27']]},{name:'数字人',url:'u',date:'2026-12-21',rows:[['—','Happy Wan','校准中']]}]};
 state.scenePackaging={schema:'scene-packaging/v1',items:[
  {id:'higgsfield:meta-video-ads',brand:'Higgsfield',kind:'指南',title:'用 Meta Muse Video 2 和 Higgsfield 打造更多爆款广告',summary:'',url:'https://higgsfield.ai/zh/guides/meta-video-ads',day:'2026-12-16',observed:false,scenes:['广告营销'],models:['Muse Video 2'],oneClick:true,loop:true,files:true},
  {id:'higgsfield:old-course',brand:'Higgsfield',kind:'课程',title:'用 AI 创建品牌视觉',summary:'',url:'https://higgsfield.ai/zh/academy/courses/brand-visuals-ai',day:'2026-12-21',observed:true,baseline:true,scenes:['广告营销'],models:[],oneClick:false,loop:false,files:false}]};
 state.appUpdates={sources:[{id:'h',vendor:'Higgsfield'},{id:'n',vendor:'Renoise'}],events:[
  {sourceId:'h',featureName:'Anime Studio',featureDescription:'把短故事变成动漫视频',publisherCalendarDay:'2026-12-19',updateType:'product-release'},
  {sourceId:'h',featureName:'GPT-6.3 Astra',featureDescription:'可理解动画和音乐',publisherCalendarDay:'2026-12-18',updateType:'model-integration'},
  {sourceId:'n',featureName:'数字人工作台',publisherCalendarDay:'2026-12-18',updateType:'product-release'}]};state.modelReleaseData={}`);
 const leaders=JSON.parse(run('JSON.stringify(sceneLeaders())'));
 assert.deepEqual(leaders.map(x=>x.scene),['广告营销'],'a board with only calibrating models has no leaders');
 assert.deepEqual(leaders[0].boards.map(b=>b.top),[['HappyWan','Seedance 2.5','Muse Video 2'],['Muse Video 2','HappyWan']]);
 assert.deepEqual(JSON.parse(run("JSON.stringify(modelScenePlaces('Muse Video 2','广告营销'))")),['Higgsfield 商业广告 #3','Higgsfield 爆款 / 社交内容 #1']);
 run('render()');let out=node('content').innerHTML;
 assert.match(out,/竞品把模型用在哪/);
 assert.match(out,/Higgsfield 把 Muse Video 2 做成广告营销方案（一键开始 · 每周循环 · 可下载技能 \/ 模板）/);
 assert.match(out,/榜单依据：Muse Video 2：Higgsfield 商业广告 #3、Higgsfield 爆款 \/ 社交内容 #1/);
 assert.match(out,/Renoise 近 30 天没有这个场景的官方动作/);
 assert.doesNotMatch(out,/品牌视觉/,'courses already there on the first run are a baseline, not news');
 run("state.view='follow';render()");out=node('content').innerHTML;
 assert.match(out,/场景方案 1/);assert.match(out,/指南：用 Meta Muse Video 2/);
 run("state.followBy='scene';render()");out=node('content').innerHTML;
 assert.match(out,/<h2>广告营销 <small>1 家 · Higgsfield<\/small><\/h2>/);
 assert.match(out,/<h2>动漫 <small>1 家 · Higgsfield<\/small><\/h2>/);
 assert.match(out,/<h2>数字人口播 <small>1 家 · Renoise<\/small><\/h2>/);
 assert.doesNotMatch(out,/<h2>音乐 MV/,'a long note mentioning music does not file a model under music');
});

test('switching the video arena platform shows its own board before anything all platforms share',async()=>{
 const {run}=setup({query:'',now:'2026-12-21T05:00:00Z'});await run('loadData()');
 run("setView('rankings',{rankTab:'video'})");await run('ensureViewData()');
 run(`state.arenaBoards=Object.fromEntries(['higgsfield','libtv','oiioii','tapnow'].map(p=>[p,[{name:'总榜',url:'u',date:'2026-12-21',cols:['#','模型','评分'],rows:[['1',p+' top','1100±9'],['2','Other','1000±9']]},{name:'商业广告',url:'u',date:'2026-12-21',cols:['#','模型','评分'],rows:[['1',p+' ad','1100±9'],['2','Other','1000±9']]}]]))`);
 for(const p of ['higgsfield','libtv','oiioii','tapnow']){
  const out=run(`state.rankSource='${p}';unifiedRankingsPage()`),own=out.indexOf('id="rank-'+p+'"'),row=out.indexOf('<td>'+p+' top');
  assert.ok(own>0&&row>own,p+' shows its own board');
  for(const shared of ['rank-principles','总榜第 1 名','id="rank-scenes"'])assert.ok(out.indexOf(shared)>row,p+': '+shared+' follows the board');
 }
});

test('arena categories flagged as possibly retired stay hidden until they read again',async()=>{
 const {run}=setup({query:'',now:'2026-12-21T05:00:00Z'});
 run("dataFiles.arenaBoards[1]({higgsfield:[{name:'总榜',rows:[['1','A']]},{name:'数字人',gone:1,rows:[['1','A']]},{name:'新分类',rows:[]}]})");
 assert.deepEqual(JSON.parse(run('JSON.stringify(state.arenaBoards.higgsfield.map(b=>b.name))')),['总榜']);
});
test('model releases show what a model does, not how it was verified',()=>{
 const {run}=setup({query:'',now:'2026-12-22T05:00:00Z'});
 const note='厂商官方发布原文的明确发布标题与结构化发布日期；未自动推断许可或可用性。';
 const row=(id,name,category,strength)=>({id,modelFamilyId:id,modelVersionId:id,modelName:name,vendor:'V',category,summary:note,publishedAt:'2026-12-17',evidenceType:'official-release',verifiedAt:'2026-12-22',url:'https://example.com/'+id,strength});
 run('dataFiles.release[1]('+JSON.stringify({items:[row('gi','GPT Image 3','image'),row('live','Gemini Live 1','audio',{tags:['实时低延迟'],bestFor:'适合做实时语音助手。'})]})+')');
 const page=run('modelFollowPage(Date.now())');
 assert.match(page,/GPT Image 3/);assert.match(page,/适合：做实时语音助手/);assert.doesNotMatch(page,/厂商官方发布原文/);
 assert.equal(run('modelReadingSummary(state.modelReleases[1],[])'),'适合做实时语音助手。');
});

test('a first-seen item says how the feature is packaged, other checking remarks stay hidden',()=>{
 const {run}=setup({query:'',now:'2026-12-24T08:00:00Z'});
 const row=(title,note,extra)=>({brand:'LibTV',title,note,kind:'产品 / 功能',observedOn:'2026-12-18',releaseDate:null,sourceUrl:'https://www.libtv.com/',...extra});
 const app={reviewedObservations:[row('代码成片','模型用自家名字。日期为首次看到的日期，不是上线日。',{packaging:{models:[],scenes:[]}}),row('剪辑器入口','不推定上线日。')]};
 const html=run("briefSeenRows(followEvents("+JSON.stringify(app)+",{},14,Date.parse('2026-12-24T08:00:00Z')),'新发现').join('')");
 assert.match(html,/模型用自家名字。/);
 assert.doesNotMatch(html,/日期为|不推定/);
});

test('entries found on competitor menus join the feed without repeating a reviewed record',()=>{
 const {run}=setup({query:'',now:'2026-12-24T08:00:00Z'});
 const row=(title,kind)=>({brand:'TapNow',title,kind:kind||'产品 / 功能',observedOn:'2026-12-23',sourceUrl:'https://app.tapnow.ai/home'});
 run('state.appUpdates={reviewedObservations:['+JSON.stringify(row('电商工作室'))+']};dataFiles.siteEntries[1]('+JSON.stringify({schema:'site-entries/v1',items:[row('电商工作室'),row('官网新入口：模型测评'),row('Kling 5.0','模型接入')]})+')');
 const html=run("briefSeenRows(followEvents(state.appUpdates,{},14,Date.now()),'新发现').join('')");
 assert.equal(html.split('电商工作室').length,2);
 assert.match(html,/官网新入口：模型测评/);assert.match(html,/接入 Kling 5\.0/);
});

test('a maker with a platform of its own is not counted as adopting its own model',()=>{
 const {run}=setup({query:'',now:'2026-12-24T08:00:00Z'});
 const rows=['TapNow','LibTV','Flova','可灵'].map(brand=>({brand,name:'动画实验室 × Kling 9.9',area:'',type:'功能更新',day:'2026-12-23',observed:true,url:'https://example.com/a'}));
 const html=run('briefTogether('+JSON.stringify(rows)+',Date.now(),[]).join("")');
 assert.match(html,/3 家/);assert.doesNotMatch(html,/可灵/);
});

test('a menu entry joins the reviewed record of the same studio, and only that brand and day',()=>{
 const {run}=setup({query:'',now:'2026-12-24T08:00:00Z'});
 const day=run('chinaDay(new Date().toISOString())'),row=(title,brand='即梦')=>({brand,title,kind:'产品 / 功能',observedOn:day,sourceUrl:'https://example.com/'+encodeURIComponent(brand+title)});
 run('state.appUpdates='+JSON.stringify({reviewedObservations:[row('动漫工作室 × Kling 9.9')]})+';state.siteEntries='+JSON.stringify([row('官网新入口：动漫工作室'),row('官网新入口：动漫工作室','OiiOii'),row('官网新入口：画布')]));
 assert.deepEqual(JSON.parse(run('JSON.stringify(followEvents(state.appUpdates,{},14,Date.now()).map(function(x){return x.brand+x.name}).sort())')),['OiiOii官网新入口：动漫工作室','即梦动漫工作室 × Kling 9.9','即梦官网新入口：画布']);
});

test('a news item whose headline is only a link is left out of the brief',()=>{
 const {run}=setup({now:'2026-12-25T04:00:00Z'});
 const item=(title,n)=>({title,category:'ai-models',publishedAt:'2026-12-24T12:00:00Z',links:{original:'https://example.com/'+n}});
 run('state.aihot='+JSON.stringify({items:[item('https://x.com/arena/status/1',1),item('Kling 4.5 模型发布，见 https://example.com',2)]})+';state.aipick={};state.juyaWeek=null;state.juya=null');
 assert.deepEqual(JSON.parse(run("JSON.stringify(briefNews(Date.now()).map(x=>x.title))")),['Kling 4.5 模型发布，见 https://example.com']);
});

test('brief news keeps model launches and creative news, not safety audits, scores or look-alike words',()=>{
 const {run}=setup({now:'2026-12-25T04:00:00Z'});
 const keep=['可灵 Kling 4.5 登顶文生视频榜单','某厂开源旗舰模型 GLM-5.4','OpenAI 改进声音生成能力'];
 const drop=['某机构暂停 Inkling 2 训练','某内部模型智能体偏离任务创作艺术事件','某模型登顶 Code Arena 权重榜','某厂推出网络防御模型','某厂公开 4 项评测'];
 run('state.aihot='+JSON.stringify({items:[...keep,...drop].map((title,n)=>({title,category:/Inkling|创作/.test(title)?'industry':'ai-models',publishedAt:'2026-12-24T12:00:00Z',links:{original:'https://example.com/'+n}}))})+';state.aipick={};state.juyaWeek=null;state.juyaDaily={}');
 assert.deepEqual(JSON.parse(run("JSON.stringify(briefNews(Date.now()).map(x=>x.title).sort())")),[...keep].sort());
});

test('a missing Chinese description leaves the name alone, and upgrades do not read as new integrations',()=>{
 const {run}=setup({now:'2026-12-25T04:00:00Z'});
 assert.equal(run("shownReading(modelReadingSummary({summary:'Official update'},[]),'<p>')"),'');
 assert.equal(run("shownReading('支持长镜头','<p>')"),'<p>支持长镜头</p>');
 const title=(name,note)=>run('briefTitle('+JSON.stringify({brand:'Higgsfield',type:'模型接入',name,note})+')');
 assert.equal(title('FLUX.3 Upscaler now handles clips up to 60 seconds','FLUX.3 视频放大单段上限从 20 秒提高到 60 秒。'),'FLUX.3 视频放大单段上限从 20 秒提高到 60 秒');
 assert.equal(title('Kling 4.5 Preview','平台接入 Kling 4.5 Preview。'),'接入 Kling 4.5 Preview');
});

test('official videos on the product updates page show their own date',async()=>{
 const {run,node}=setup({query:'?view=today&status=apps',now:'2026-12-25T04:00:00Z'});await run('loadAllForTests()');
 run('state.appUpdates='+JSON.stringify({sources:[{id:'pika-youtube',vendor:'Pika',url:'https://www.youtube.com/@pika'}],events:[{sourceId:'pika-youtube',claimType:'first-party-product-video',featureName:'Muse 2 on Pika',videoPublishedAt:'2026-12-18T19:55:00Z',observedAt:'2026-12-24T01:00:00Z',sourceUrl:'https://www.youtube.com/watch?v=x'}]})+';render()');
 const out=node('content').innerHTML;assert.match(out,/官方视频发布于 2026-12-19/);assert.doesNotMatch(out,/undefined|暂无可靠/);
});

test('Renoise updates sit apart from competitors, and a quiet source is named on the brief',async()=>{
 const {run,node}=setup({query:'?view=brief',now:'2030-05-20T04:00:00Z'});await run('loadAllForTests()');
 const e=(sourceId,name,day)=>({id:sourceId+day,sourceId,claimType:'first-party-product-changelog',updateType:'product-feature',featureName:name,summaryZh:name+'。',publisherCalendarDay:day,sourceUrl:'https://example.com/'+sourceId});
 run('state.modelReleaseData={items:[],verifiedStages:[],newsLaunches:[{modelName:"Lumo 3",vendor:"Acme",category:"3d",publishedAt:"2030-05-19",url:"https://www.acme.com/lumo",summary:"Acme 发布 3D 模型 Lumo 3"}]};state.modelReleases=[]');
 run('state.appUpdates='+JSON.stringify({sources:[{id:'renoise-plugin-releases',vendor:'Renoise'}],events:[e('renoise-plugin-releases','插件支持新流程','2030-05-19')],sourceAlerts:[{name:'某资讯源',lastSuccessAt:'2030-05-15T02:00:00Z'}]})+';render()');
 const out=node('content').innerHTML;
 assert.match(out,/近两天：竞品 0 · 模型 1 · /);assert.match(out,/来源自检：某资讯源（05-15 起）/);assert.match(out,/<b>Lumo 3<\/b>/);
 const own=out.indexOf('<h2>Renoise 自己');assert.ok(own>out.indexOf('<h2>竞品动态'));assert.match(out.slice(own),/插件支持新流程/);
 run('state.appUpdates.sourceAlerts=[];render()');assert.doesNotMatch(node('content').innerHTML,/来源自检/);
});

test('a brand with many listed models names the first ones',()=>{
 const {run}=setup({now:'2030-05-20T04:00:00Z'});
 assert.equal(run("seenModels(['A 1','B 2','C 3','D 4'].map(name=>({name})))"),'官网列出 A 1、B 2、C 3 等 4 个模型');
});

test('prompts page links to every AIHOT prompt and follows the search',()=>{
 const {run}=setup({query:'?view=prompts'});
 const pages=html=>(html.match(/https:\/\/aihot\.news\/prompts\/[a-z0-9-]+/g)||[]);
 const links=pages(run('promptsPage()'));
 assert.equal(links.length,run('aihotPrompts.reduce((n,g)=>n+g[1].length,0)'));assert.equal(new Set(links).size,links.length);
 run("state.query=aihotPrompts[0][1][0][1]");assert.ok(pages(run('promptsPage()')).includes(links[0]));assert.ok(pages(run('promptsPage()')).length<links.length);
 run("state.query='没有这样的词'");assert.match(run('promptsPage()'),/没有匹配的提示词/);
});

test('an address saved while the product name was hidden still opens the same page',()=>{
 const {run}=setup();
 for(const brand of ['own','Renoise']){run('applyRoute('+JSON.stringify('?view=feeds&briefing=competitors&brand='+brand)+')');assert.match(run('routeQuery()'),/brand=Renoise/)}
});

test('vendor timeline index groups the vendors by one rule and shows the latest record',()=>{
 const {run}=setup({query:'?view=topics',now:'2030-05-20T12:00:00+08:00'});
 const row=date=>({date,title:'发布 '+date,url:'https://example.org/'+date,verificationStatus:'已核实'});
 const vendor=(id,name,...dates)=>({id,name,group:'公司与模型',domain:'example.org',milestones:dates.map(row)});
 assert.match(run('topicsPage()'),/正在读取模型厂商/);
 run('state.topics='+JSON.stringify([vendor('brand-new','新厂商','2029-12-31'),vendor('suno','Suno','2030-05-01'),vendor('kuaishou','快手','2030-05-01'),vendor('xai','xAI','2030-05-01'),vendor('openai','OpenAI','2030-04-02','2030-05-03')]));
 const page=run('topicsPage()');
 const groups=page.split('<h2>').slice(1).map(s=>[s.slice(0,s.indexOf('<')),Array.from(s.matchAll(/data-topic="([^"]+)"/g),m=>m[1])]);
 assert.deepEqual(groups.map(g=>g[0]),['创作平台','自己有模型的创作平台','模型厂商']);
 assert.ok(groups[0][1].includes('product-renoise'));
 assert.deepEqual(groups[1][1],['product-jimeng','kuaishou','suno']);assert.deepEqual(groups[2][1],['openai','xai','brand-new']);
 assert.match(page,/05-03 · 发布 2030-05-03/);assert.match(page,/2029-12-31 · 发布 2029-12-31/);assert.doesNotMatch(page,/条历史记录|正在读取|没有匹配|其他厂商/);
 run("state.query='没有这家'");assert.match(run('topicsPage()'),/没有匹配的厂商/);
});

const vendorHistory=(now,milestones,versions,extra={})=>{
 const {run}=setup({now});
 const models=[{id:'fam',vendor:'快手',name:'Kling',category:'video',versions}];
 run('state.models='+JSON.stringify(models)+';state.topics='+JSON.stringify([{id:'kuaishou',name:'快手',group:'公司与模型',milestones,...extra}])+';state.appUpdates={}');
 return {run,rows:JSON.parse(run("JSON.stringify(publishedChronicleRows(currentChronicleTopics().find(t=>t.id==='kuaishou')))"))};
};
const officialRow=(date,title,version,name,extra={})=>({date,title,kind:'模型发布',url:'https://kling.ai/'+date+version,autoCollected:true,sourceTier:'official-primary',verificationStatus:'官方一手来源自动收录 · 待复核',modelMentions:[{modelFamilyId:'fam',modelVersionId:version,matchedName:name}],...extra});

test('an official release shows without a second review; guides, reviews and repeats of it do not',()=>{
 const versions=[{id:'v9p',name:'Kling 9.5 Preview'},{id:'v8',name:'Kling 8.0'},{id:'v7',name:'Kling 7.0'}];
 const {rows}=vendorHistory('2030-05-20T12:00:00+08:00',[
  officialRow('2030-05-01','Kling 9.5 Preview is Now Live!','v9p','Kling 9.5 Preview'),
  officialRow('2030-05-10','Kling 9.5 Preview: A New Era','v9p','Kling 9.5 Preview'),
  officialRow('2030-04-01','Inside Kling 8.0: A Complete Guide','v8','Kling 8.0'),
  officialRow('2030-04-02','Kling 7.0 Review','v7','Kling 7.0'),
  officialRow('2030-04-03','Kling 7.0 is here','v7','Kling 7.0',{sourceTier:'aggregator'})
 ],versions);
 assert.deepEqual(rows.map(r=>[r.date,r.title]),[['2030-05-01','Kling 9.5 Preview 发布']]);
});
test('one release told twice becomes one row, but a preview and its release stay apart',()=>{
 const mention=[{modelFamilyId:'fam',modelVersionId:'v8',matchedName:'Kling 8.0'}],ok={verificationStatus:'已核实',modelMentions:mention};
 const {rows}=vendorHistory('2030-05-20T12:00:00+08:00',[
  {date:'2030-04-01',title:'快手发布 Kling 8.0',summary:'支持更长镜头。',url:'https://kling.ai/a',...ok},
  {date:'2030-04-02',title:'Kling 8.0 · 发布',url:'https://kling.ai/b',...ok},
  {date:'2030-04',title:'Kling 8.0 上线',url:'https://kling.ai/c',...ok},
  {date:'2030-04-01',title:'Kling 8.0 预览',url:'https://kling.ai/d',...ok}
 ],[{id:'v8',name:'Kling 8.0'}]);
 assert.deepEqual(rows.map(r=>r.title),['快手发布 Kling 8.0','Kling 8.0 预览']);
});
test('vendor timeline reads as stages with plain notes, and falls back to years without stages',()=>{
 const rows=[{date:'2030-04-01',title:'Kling 8.0 发布',summary:'Kling 8.0 于 2030-04-01 发布，单次生成 60 秒。该节点应与预览版区分。',url:'https://kling.ai/a',verificationStatus:'已核实'},{date:'2029-01-02',title:'Kling 1.0 发布',url:'https://kling.ai/b',verificationStatus:'已核实'}];
 const show=extra=>vendorHistory('2030-05-20T12:00:00+08:00',rows,[],extra).run("topicMilestoneMarkup(currentChronicleTopics().find(t=>t.id==='kuaishou'))");
 const staged=show({stages:[{from:'2029-01',title:'起步'},{from:'2030-02',title:'镜头更长'}]});
 assert.match(staged,/镜头更长 <small>2030\.02 起[\s\S]*Kling 8\.0[\s\S]*起步 <small>2029\.01 起[\s\S]*Kling 1\.0/);
 assert.match(staged,/>单次生成 60 秒。</);assert.doesNotMatch(staged,/该节点|2030-04-01 发布/);
 assert.match(show({}),/2030 年<[\s\S]*2029 年</);
});
test('platform history takes checked and first-seen records, says when a date is only first seen, and folds small changes',()=>{
 const {run}=setup({now:'2030-05-20T12:00:00+08:00'});
 const app={sources:[{id:'home',vendor:'LibTV',role:'competitor',type:'product-surface',url:'https://www.libtv.com/'}],
  reviewedObservations:[{sourceId:'home',brand:'LibTV',kind:'产品 / 功能',title:'LibTV 模型竞技场已开放',releaseDate:null,observedOn:'2030-05-10',sourceUrl:'https://www.libtv.com/arena',note:'可以盲选对比视频模型。'},
   {sourceId:'other',brand:'LibTV',kind:'产品 / 功能',title:'来源对不上',observedOn:'2030-05-10',sourceUrl:'https://www.libtv.com/x',note:'x'}],
  events:[{sourceId:'home',kind:'new-product-surface',featureName:'SD 9.0',productArea:'首页模型入口',observedAt:'2030-05-12T02:00:00Z'},
   {sourceId:'home',kind:'new-product-surface',featureName:'模型竞技场入口',productArea:'模型竞技场',observedAt:'2030-05-11T02:00:00Z'},
   {sourceId:'home',kind:'new-product-surface',featureName:'Seedance 1.0',productArea:'官方模型目录',observedAt:'2030-05-12T02:00:00Z'},
   {sourceId:'home',kind:'new-product-surface',featureName:'新工具',surfaceStage:'coming-soon',observedAt:'2030-05-12T02:00:00Z'}]};
 const models=[{id:'sd',vendor:'字节跳动 Seed',versions:[{id:'s9',name:'Seedance 9.0',releaseDate:'2030-05-09'},{id:'s1',name:'Seedance 1.0',releaseDate:'2025-06-11'}]}];
 run('state.models='+JSON.stringify(models)+';state.appUpdates='+JSON.stringify(app));
 const html=run("topicMilestoneMarkup(currentChronicleTopics().find(t=>t.id==='product-libtv'))");
 assert.match(html,/接入 Seedance 9\.0[\s\S]*模型接入 · 首次看到/);assert.match(html,/模型竞技场已开放[\s\S]*可以盲选对比视频模型/);
 assert.match(html,/1 项小更新[\s\S]*Seedance 1\.0/);assert.doesNotMatch(html,/来源对不上|新工具|竞技场入口/);
});

test('the brief can look back at one day of the last week, and a stale day falls back to today',async()=>{
 const {run,node}=setup({query:'?view=brief&day=2030-05-18',now:'2030-05-20T04:00:00Z'});await run('loadAllForTests()');
 const e=(name,day)=>({id:name,sourceId:'tap',claimType:'first-party-product-changelog',updateType:'product-feature',featureName:name,summaryZh:name+'。',publisherCalendarDay:day,sourceUrl:'https://example.com/'+encodeURIComponent(name)});
 const news=(title,publishedAt)=>({title,category:'ai-models',publishedAt,links:{original:'https://example.com/n'+publishedAt}});
 run('state.modelReleaseData={items:[],verifiedStages:[],newsLaunches:[["Lumo 3","2030-05-18"],["Lumo 4","2030-05-19"]].map(x=>({modelName:x[0],vendor:"Acme",category:"3d",publishedAt:x[1],url:"https://www.acme.com/"+x[1],summary:"Acme 发布 3D 模型"}))};state.modelReleases=[];state.aipick={};state.juya=null;state.juyaDaily={};state.juyaWeek=null');
 run('state.followed='+JSON.stringify([['当天的帖子','2030-05-18T03:00:00Z'],['别天的帖子','2030-05-19T03:00:00Z']].map(([title,publishedAt])=>({title,publishedAt,account:'A',handle:'a',summary:'s',url:'https://x.com/a/status/1'}))));
 run('state.appUpdates='+JSON.stringify({sources:[{id:'tap',vendor:'TapNow'}],events:[e('故事板上线','2030-05-18'),e('音色库上线','2030-05-19')],reviewedObservations:[{sourceId:'tap',brand:'TapNow',kind:'产品 / 功能',title:'镜头库入口',observedOn:'2030-05-17',sourceUrl:'https://example.com/lens',note:'可选镜头。'}]}));
 // 16:30 UTC is already the next day in China.
 run('state.aihot='+JSON.stringify({items:[news('Kling 7.0 模型发布','2030-05-18T01:00:00Z'),news('Vidu 9.0 模型发布','2030-05-18T16:30:00Z')]})+';render()');
 const past=node('content').innerHTML;
 assert.match(past,/aria-pressed="true" data-brief-day="2030-05-18">前天 05-18</);assert.match(past,/05-18：竞品 1 · 模型 1 · 资讯 1/);
 for(const s of ['故事板上线','Lumo 3','当天的帖子','Kling 7.0'])assert.ok(past.includes(s),s);
 for(const s of ['音色库上线','Lumo 4','别天的帖子','Vidu 9.0','今日机会','值得细看'])assert.ok(!past.includes(s),s);
 run("state.briefDay='2030-05-17';render()");const seen=node('content').innerHTML;assert.match(seen,/05-17：竞品 1 /);assert.match(seen,/<details open[^>]*><summary>官网上新看到的[\s\S]*镜头库入口/);
 run("state.briefDay='2030-05-16';render()");assert.match(node('content').innerHTML,/05-16 没有：竞品动态、模型上新、资讯</);
 assert.match(run('routeQuery()'),/day=2030-05-16/);
 for(const stale of ['','2030-05-13','2030-05-21','x']){run('state.briefDay='+JSON.stringify(stale)+';render()');const now=node('content').innerHTML;assert.match(now,/aria-pressed="true" data-brief-day="">今天和昨天</);assert.match(now,/音色库上线/)}
});

test('news reported by more outlets and more recently comes first, inside creative and other news alike',()=>{
 const {run}=setup({now:'2030-05-20T12:00:00Z'});
 const hot=(title,latestAt,sourceNames,n)=>({title,latestAt,sourceNames,links:{original:'https://site'+n+'.com/a',story:'https://story.com/'+n}});
 const item=(title,publishedAt,original,name)=>({title,category:'ai-models',publishedAt,source:{name},links:{original}});
 const order=(aihot,aipick,day)=>{run('state.aihot='+JSON.stringify({items:aihot})+';state.aipick='+JSON.stringify(aipick)+';state.juya=null;state.juyaDaily={};state.juyaWeek=null');return JSON.parse(run('JSON.stringify(briefNews(Date.now(),'+JSON.stringify(day||'')+').map(x=>[x.title,x.n]))'))};
 const rows=order([
  item('甲厂模型上线','2030-05-20T11:00:00Z','https://a.com/1','甲'),
  item('视频旧闻一则','2030-05-19T00:00:00Z','https://b.com/1','乙'),
  item('视频新闻今天','2030-05-20T10:00:00Z','https://c.com/1','丙')],
  {items:[],hotTopics:[hot('多家在说的音乐工具','2030-05-19T13:00:00Z',['公众号 · 子','丑','寅 · AI','卯'],1),hot('同一作者的动画预告','2030-05-19T01:00:00Z',['抖音 · 辰','公众号 · 辰'],2),hot('平台搜到的短剧做法','2030-05-18T14:00:00Z',['抖音 · 办公搜「一」','抖音 · 话题 #二'],3)]});
 assert.deepEqual(rows,[['多家在说的音乐工具',4],['视频新闻今天',1],['同一作者的动画预告',1],['视频旧闻一则',1],['平台搜到的短剧做法',1],['甲厂模型上线',1]]);
 // The same page passed on by two digests is one outlet; other pages about the same launch add up.
 const same='https://www.acme.com/lumo';
 const merged=order([item('Acme 发布 Lumo-Prime 模型','2030-05-20T01:00:00Z',same,'Acme'),item('首个 AI 模型来了：Acme 推出 Lumo-Prime，附上手感受','2030-05-20T02:00:00Z','https://x.com/reviewer/status/1','X：Reviewer (@reviewer)')],{items:[item('Acme 发布 Lumo-Prime 模型','2030-05-20T01:00:00Z',same,'Acme News')]});
 assert.equal(merged.length,1);assert.equal(merged[0][1],2);
 run('state.view="brief"');assert.match(run('briefPage(Date.now())'),/<small>2 个来源<\/small><\/summary><ul><li>[\s\S]*AIHOT \/ AIPick/);
});

test('filmmaking method lists every step, links only to resources on this site, and is searchable',async()=>{
 const {run,node}=setup({query:'?view=practice&type=method'});await run('loadAllForTests()');
 const method=JSON.parse(run('JSON.stringify(state.modelPractice.filmMethod)')),listed=JSON.parse(run('JSON.stringify(state.tutorials.concat(state.modelPractice.creatorLearning.articles).map(x=>x.url))'));
 const out=node('content').innerHTML;
 assert.match(out,/data-practice-type="method"[^>]*>做片方法/);
 assert.ok(method.steps.length>0);
 for(const step of method.steps){assert.ok(out.includes(step.name)&&out.includes(step.good)&&out.includes(step.avoid));for(const ref of step.refs)assert.ok(listed.includes(ref),ref)}
 for(const row of [...method.principles,...method.checklist])assert.ok(out.includes(row.detail));
 const desk=method.reviewDesk;for(const part of desk.parts)assert.ok(out.includes(part.name)&&out.includes(part.detail));assert.match(out,/data-copy-research-brief/);run('buildGlobalIndex()');assert.ok(run("searchGlobal("+JSON.stringify(desk.name)+",'resource').some(x=>x.action.view==='practice')"));
 run("setView('practice',{practiceCategory:'视频',modelPracticeType:'all'})");assert.match(node('content').innerHTML,/class="method-entry"/);
 run("setView('practice',{practiceCategory:'图片',modelPracticeType:'all'})");assert.doesNotMatch(node('content').innerHTML,/data-practice-type="method"/);
 run('buildGlobalIndex()');assert.ok(run("searchGlobal("+JSON.stringify(method.steps[0].name)+",'resource').some(x=>x.action.view==='practice'&&x.action.options.modelPracticeType==='method')"));
});

test('animation techniques each show wording to copy and a source, and are searchable',async()=>{
 const {run,node}=setup({query:'?view=practice&type=terms'});await run('loadAllForTests()');
 const m=JSON.parse(run('JSON.stringify(state.modelPractice.animationTerms)')),out=node('content').innerHTML,terms=m.groups.flatMap(g=>g.terms);
 assert.ok(terms.length>0);assert.equal(new Set(terms.map(x=>x.name)).size,terms.length);
 for(const x of terms){assert.ok(x.looks&&x.write&&x.avoid&&x.refs.length,x.name);assert.ok(out.includes(run('esc('+JSON.stringify(x.name)+')')),x.name);for(const ref of x.refs)assert.equal(new URL(ref.url).protocol,'https:')}
 assert.equal((out.match(/data-copy-research-brief/g)||[]).length,terms.length);
 for(const x of m.skills)assert.ok(x.does&&x.license&&['可商用','不可商用','没写许可'].includes(x.use)&&out.includes(x.url),x.name);
 for(const x of m.hits)assert.ok(x.count&&x.platform&&out.includes(x.url),x.title);
 run('buildGlobalIndex()');assert.ok(run("searchGlobal("+JSON.stringify(terms[0].name)+",'resource').some(x=>x.action.view==='practice'&&x.action.options.modelPracticeType==='terms')"));
 run("setView('practice',{practiceCategory:'视频',modelPracticeType:'all',query:''})");assert.match(node('content').innerHTML,/class="method-entry" data-practice-type="terms"/);
 run("setView('practice',{practiceCategory:'图片',modelPracticeType:'all'})");assert.doesNotMatch(node('content').innerHTML,/data-practice-type="terms"/);
});

test('video learning resources have shareable creator follow list and evidence links',async()=>{
 const {run,node}=setup({query:'?view=practice&type=creators'});await run('loadAllForTests()');
 const out=node('content').innerHTML;
 assert.match(out,/data-practice-type="creators"[^>]*>创作者与实战/);
 assert.match(out,/https:\/\/www\.instagram\.com\/shakhnazar_borboev\//);
 assert.match(out,/https:\/\/www\.instagram\.com\/paultrillo\//);
 assert.match(out,/https:\/\/www\.instagram\.com\/kaye\.creatives\//);
 assert.match(out,/https:\/\/www\.instagram\.com\/tim\.aubakir\//);
 assert.match(out,/标题 \/ 品牌动效设计师 <span>9<\/span>/);
 assert.match(out,/https:\/\/www\.danielmzhang\.tv\/openai-launch\//);assert.match(out,/https:\/\/www\.linkedin\.com\/in\/danielmzhang/);
 assert.match(out,/https:\/\/www\.instagram\.com\/x_cdrc\//);assert.match(out,/https:\/\/www\.instagram\.com\/holke79\//);
 assert.match(out,/https:\/\/www\.instagram\.com\/valerie_baudrier\//);assert.match(out,/https:\/\/www\.instagram\.com\/jake\.richardson__\//);
 assert.match(out,/https:\/\/www\.instagram\.com\/motion\.eddie\//);assert.match(out,/https:\/\/www\.instagram\.com\/allan_raffel\//);assert.match(out,/https:\/\/www\.instagram\.com\/onaminagi\//);
 assert.match(out,/https:\/\/x\.com\/umiga_odayaka/);assert.match(out,/歌词动画为合作设计师 Suguru Asakura/);
 assert.doesNotMatch(out,/Daniel M\. Zhang · @undefined|instagram\.com\/danielmzhang|x\.com\/danielmzhang/);
 assert.ok(out.indexOf('标题 / 品牌动效设计师')<out.indexOf('实战教程与标题动画'));
 assert.match(out,/作品官方署名未独立确认/);assert.doesNotMatch(out,/https:\/\/x\.com\/tim[._]?aubakir/);
 assert.ok(out.indexOf('Tim Aubakir · @tim.aubakir')<out.indexOf('Kaye Creatives · @kaye.creatives'));
 assert.match(out,/https:\/\/x\.com\/KayeCreatives/);assert.match(out,/https:\/\/x\.com\/PJaccetturo/);assert.match(out,/https:\/\/x\.com\/adilinthewild/);assert.doesNotMatch(out,/instagram\.com\/adilinthewild/);
 assert.match(out,/https:\/\/x\.com\/madmadhere"/);
 assert.match(out,/higgsfield\.ai\/%40kaye_creatives\/blogs\/claude-opus-5-6-video-editing/);
 assert.match(out,/https:\/\/x\.com\/madmadhere\/status\/2098480068423192664/);
 assert.match(out,/https:\/\/x\.com\/dkundel\/status\/2131522632688291959/);
 assert.match(out,/https:\/\/ai-video-tutorials\.vercel\.app\/tutorials\/iqrasaifi-minimax-h3-2d-intro/);
 assert.match(out,/https:\/\/ai-video-tutorials\.vercel\.app\/"[^>]*>打开成片拆解案例库/);
 assert.match(out,/https:\/\/cutsheet\.studio\/launch-videos\/higgsfield-anime-studio-launch-video-2026/);
 assert.match(out,/https:\/\/cutsheet\.studio\/launch-videos"[^>]*>打开 Cutsheet 发布片库/);
 assert.match(out,/https:\/\/cutsheet\.studio\/kinetic-typography-examples/);
 assert.match(out,/第三方逐镜拆解/);assert.match(out,/不证明标题动画作者/);
 assert.match(out,/https:\/\/x\.com\/OpenAIDevs\/status\/2131537032006762719/);
 assert.match(out,/近期帖子未直接读取/);
 assert.doesNotMatch(out,/instagram\.com\/madmadhere/);
 assert.doesNotMatch(out,/官方教程与工作流 <span>/);
 run("state.query='paultrillo';render()");assert.match(node('content').innerHTML,/paultrillo/);assert.doesNotMatch(node('content').innerHTML,/shakhnazar_borboev/);
});

test('official launch films have a dedicated shareable filter, grouped by model and linked to the catalog',async()=>{
 const {run,node}=setup({query:'?view=practice&type=launch'});await run('loadAllForTests()');
 const html=node('content').innerHTML;
 assert.match(html,/data-practice-type="launch"[^>]*>新品宣传片/);
 assert.match(html,/MAGI-2\.5/);assert.match(html,/Seedance 2\.6/);
 assert.match(html,/https:\/\/www\.youtube\.com\/watch\?v=KwTIzaOVReI/);
 assert.match(html,/https:\/\/www\.youtube\.com\/watch\?v=RADyvWzXqQI/);
 assert.match(html,/data-model-open="magi-2" data-model-version="magi-2-5"/);
 assert.doesNotMatch(html,/官方教程与工作流|class="method-entry"/);
 run("state.query='Dreamina';render()");assert.match(node('content').innerHTML,/Dreamina/);assert.doesNotMatch(node('content').innerHTML,/Higgsfield.*Seedance 2.6 和 Flash/);
});

test('a version sighted at an official place reaches the new-model page and brief, with its films, until its release is recorded',async()=>{
 const {run,node}=setup({query:'?view=fresh'});await run('loadAllForTests()');
 const day=run('chinaDay(Date.now())'),model={modelFamilyId:'kling',modelVersionId:'testmodel-9',modelName:'Testmodel 9',category:'video'};
 const film=(brand,n)=>({...model,brand,platform:'YouTube',title:'Film '+n,url:'https://www.youtube.com/watch?v=testfilm00'+n,day});
 const doc={schema:'launch-films/v1',sightings:[{...model,vendor:'Maker',day,sources:[{brand:'Higgsfield',url:'https://higgsfield.ai/test',day}]}],items:[film('Maker',1),film('LibTV',2)]};
 run('state.launchFilms='+JSON.stringify(doc)+';render()');
 assert.match(node('content').innerHTML,/抢先发现[\s\S]*Testmodel 9[\s\S]*Higgsfield 官方已出现这个新型号/);assert.match(node('content').innerHTML,/宣传片 2 条/);
 run("setView('brief')");assert.match(node('content').innerHTML,/新品宣传片[\s\S]*Testmodel 9[\s\S]*2 家发了/);
 run("setView('practice',{modelPracticeType:'launch',practiceCategory:'视频'})");assert.match(node('content').innerHTML,/Testmodel 9[\s\S]*testfilm001/);
 run('state.modelReleases.push('+JSON.stringify({...model,vendor:'Maker',publishedAt:day,summary:'s',url:'https://e.com'})+");setView('fresh')");
 assert.doesNotMatch(node('content').innerHTML,/抢先发现/);
});

test('contests run as one series are introduced together and each stays listed',async()=>{
 const {node,run}=setup({query:'?view=opportunities'});await run('loadAllForTests()');
 run(`state.opportunityTab='contests';state.opportunityData={series:[{id:'s',title:'同系列比赛',summary:'说明',sourceUrl:'https://example.com/s'}],items:['甲','乙'].map(function(n,i){return {id:n,title:n+'赛场',organizer:n+' × 主办',category:'video',region:'global',deadlineDate:'2099-01-01',sourceUrl:'https://example.com/'+i,entryUrl:'https://example.com/'+i,requirements:'要求',review:'official-post',series:'s',checkedAt:'2026-01-01'}})};render()`);
 const out=node('content').innerHTML;
 assert.match(out,/同系列比赛/);assert.match(out,/甲、乙/);assert.match(out,/甲赛场/);assert.match(out,/乙赛场/);
 run("state.opportunityData.items.forEach(function(x){x.deadlineDate='2000-01-01'});render()");
 assert.doesNotMatch(node('content').innerHTML,/同系列比赛/);
});

test('running contests from official pages are listed until they are written up',async()=>{
 const {node,run}=setup({query:'?view=opportunities'});await run('loadAllForTests()');
 run(`var seen=new Date().toISOString(),row=(id,extra)=>Object.assign({id,name:'Contest '+id,url:'https://example.com/'+id,sourceName:'Demo',firstSeenAt:seen,lastSeenAt:seen,live:true},extra);
  state.opportunityData={items:[{sourceUrl:'https://example.com/known'}]};
  state.opportunityDiscovery={candidates:[row('new'),row('known'),row('lead',{live:false}),row('gone',{lastSeenAt:'2020-01-01T00:00:00Z'})]}`);
 const html=run('liveContestMarkup(new Date())');
 assert.match(html,/Contest new/);assert.doesNotMatch(html,/Contest (known|lead|gone)/);
});

test('a subject several brands push in different ways reads as one trend',async()=>{
 const {run}=setup({query:'?view=brief'});await run('loadAllForTests()');
 const day=run('chinaDay(Date.now())'),later=run('chinaDay(Date.now()+20*864e5)');
 const contest=(b,extra)=>({organizer:b+' × 可灵',title:'Animation Prize',requirements:'用 Kling 9.9 制作',startDate:day,deadlineDate:later,review:'official-page',sourceUrl:'https://example.com/'+b,...extra});
 const feature=(brand,title)=>({brand,title,releaseDate:day,sourceUrl:'https://example.com/f/'+brand});
 const hot=(contests,features)=>{run('state.opportunityData='+JSON.stringify({items:contests,series:[{id:'s',title:'动画大赛',summary:'用 Kling 9.9'}]})+';state.opportunityDiscovery={candidates:[]};state.siteEntries=[];state.modelReleaseData={};state.appUpdates='+JSON.stringify({sources:[],events:[],reviewedObservations:features}));return JSON.parse(run('JSON.stringify(hotTopics(Date.now()))'))};
 const three=[contest('A'),contest('B'),contest('C',{title:'平行宇宙',requirements:'',series:'s'})];
 const [t]=hot(three,[feature('D','Anime Studio'),feature('E','Kling 9.9')]);
 assert.equal(t.topic,'动漫');assert.deepEqual([...t.brands].sort(),['A','B','C','D']);
 assert.deepEqual([...t.model.brands].sort(),['A','B','C','E'],'everyone who offers the model behind the contests');
 assert.match(run('hotTopicsBlock(Date.now())'),/3 家在办比赛，1 家上了相关功能，4 家能用 Kling 9\.9/);
 assert.equal(hot(three,[]).length,0,'contests alone are not a trend');
 assert.equal(hot(three,[feature('D','Caption animations')]).length,0,'text effects are not animation films');
 assert.equal(hot(three.map(x=>({...x,deadlineDate:'2020-01-01',startDate:'2019-12-01'})),[feature('D','Anime Studio')]).length,0,'closed contests no longer count');
});
