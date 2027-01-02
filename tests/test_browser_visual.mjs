import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {checkPayloadBudget,OVERVIEW_FILES as overviewFiles} from './check_payload_budget.mjs';
checkPayloadBudget();
const require=createRequire(path.join(process.env.RADAR_BROWSER_DEPS||process.cwd(),'package.json'));
const engine=process.env.RADAR_BROWSER_ENGINE||'chromium';
const browserType=require('playwright')[engine];
assert.ok(browserType,'unsupported browser engine '+engine);
const base='http://127.0.0.1:8765/';
const out=process.env.RADAR_SCREENSHOTS||'/tmp/radar-screenshots';
fs.mkdirSync(out,{recursive:true});
const digest=JSON.parse(fs.readFileSync('site/data/model-releases-30d.json','utf8'));
let browser=await browserType.launch({headless:true});
const failures=[];
try{
 for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:360,height:800}]){
  const label=viewport.width===1440?'desktop':String(viewport.width);
  let context,page;const errors=[];
  // Each scenario begins from a fresh browser context; within a scenario reloads
  // retain storage/history. A crashed renderer must not poison following scenarios.
  const routes=['brief','follow','fresh','overview','today','feeds','social','models','rankings','topics','practice','platforms','opportunities','prompts'];
  async function check(name,fn){
   for(let attempt=0;attempt<2;attempt++){
    context=null;page=null;const errorStart=errors.length;let retry=false;
    try{
     if(!browser.isConnected())browser=await browserType.launch({headless:true});
     context=await browser.newContext({viewport,locale:'zh-CN',deviceScaleFactor:1,reducedMotion:'reduce'});
     await context.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
     // Image board is written by the nightly Action; supply a stand-in until it exists.
     await context.route('**/data/arena-boards.json*',async route=>{const r=await route.fetch(),d=await r.json();d.higgsfield_image=d.higgsfield_image&&d.higgsfield_image[0]&&d.higgsfield_image[0].rows.length?d.higgsfield_image:[{name:'总榜',url:'https://higgsfield.ai/zh/arena?board=image',date:'2026-12-21',cols:['#','模型','评分','胜率','投票'],rows:[['1','Muse Image 2','1072±23','61.3%','3,693'],['2','Seedream 5.5','1049±16','57.8%','10,893'],['3','Nano Banana 3','1044±14','56.9%','10,758']]}];await route.fulfill({response:r,json:d})});
     // The digest can be empty when its publisher pauses; the reader still needs an issue to lay out.
     await context.route('**/data/juya-week.json*',async route=>{const r=await route.fetch(),d=await r.json();if(!d.issues.length)d.issues=[{source:'橘鸦 AI 早报',sourceUrl:'https://daily.juya.uk/issues/'+digest.windowEnd+'/',title:'AI 早报 '+digest.windowEnd,fetchedAt:digest.windowEnd+'T02:00:00Z',items:[{category:'要闻',title:'示例资讯',summary:'示例摘要',url:'https://example.com/news',links:[]}]}];await route.fulfill({response:r,json:d})});
     page=await context.newPage();page.on('pageerror',e=>errors.push(name+': '+e.message));
     await page.clock.setFixedTime(new Date(digest.windowEnd+'T14:00:00+08:00'));
     await fn();console.log('PASS '+label+' '+name);return;
    }catch(e){
     // Only explicit renderer/process crashes qualify; assertions, JS errors and
     // ordinary timeouts remain real failures. Retry once in a fresh context.
     retry=attempt===0&&errors.length===errorStart&&( /page crashed|browser has been closed|browser disconnected/i.test(e.message)||!browser.isConnected());
     if(retry){console.warn('RETRY '+label+' '+name+': '+e.message);}
     else{failures.push(label+' '+name+': '+e.message);console.log('FAIL '+label+' '+name+': '+e.stack);if(page)await page.screenshot({path:path.join(out,label+'-failure-'+name.replaceAll(' ','-')+'.png'),animations:'disabled',timeout:5000}).catch(()=>{})}
    }finally{
     if(context)await context.close().catch(e=>{if(!retry)failures.push(label+' '+name+' context close: '+e.message)});
    }
    if(!retry)return;
   }
  }
  for(const view of routes)await check(view,async()=>{
   const loaded=new Set();const capture=req=>{if(req.url().includes('/data/'))loaded.add(new URL(req.url()).pathname.split('/').pop())};page.on('request',capture);
   await page.goto(base+'?view='+view,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>state.dataReady);
   await page.locator('#content h1').first().waitFor();
   await page.screenshot({path:path.join(out,label+'-'+view+'.png'),animations:'disabled'});
   const sizes=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,heading:parseFloat(getComputedStyle(document.querySelector('#content h1')).fontSize)}));
   assert.ok(sizes.scroll<=sizes.width+2,'document overflow '+JSON.stringify(sizes));
   assert.ok(sizes.heading>=23,'heading too small');
   if(view==='models'){
    assert.equal(await page.locator('.model-table-grouped').count(),0);
    const dates=await page.locator('.model-family-row .model-date').evaluateAll(nodes=>nodes.map(el=>el.querySelector('time')?.dateTime||''));
    assert.deepEqual(dates,dates.slice().sort().reverse(),'default model library must be globally newest first');
    if(viewport.width<761){const filters=await page.locator('.model-filter-selects select').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,h:r.height}}));assert.equal(filters.length,3);assert.ok(filters.every(r=>Math.abs(r.y-filters[0].y)<=1&&Math.abs(r.h-filters[0].h)<=1));}
    await page.locator('[data-model-grouping="vendor"]').click();
    const groupedGeometry=await page.locator('.model-table-grouped').evaluate(t=>{const th=t.querySelector('thead th'),first=t.querySelector('.model-family-row td:first-child'),region=t.querySelector('.model-family-row td:nth-child(4)'),name=t.querySelector('.model-family-row td:nth-child(2)');return {header:th.getBoundingClientRect().width,indent:first.getBoundingClientRect().width,region:region.getBoundingClientRect().width,name:name.getBoundingClientRect().width}});
    assert.ok(groupedGeometry.indent<=40&&groupedGeometry.header<=40&&groupedGeometry.region>=50&&groupedGeometry.name>=140,'grouped table column allocation '+JSON.stringify(groupedGeometry));
    const result=await page.locator('.model-table').evaluate(t=>({font:parseFloat(getComputedStyle(t).fontSize),vendor:getComputedStyle(t.querySelector('tbody td:first-child')).position,model:getComputedStyle(t.querySelector('tbody td:nth-child(2)')).position,wrap:t.parentElement.clientWidth,table:t.scrollWidth}));
    assert.ok(result.font>=13);assert.equal(result.model,'sticky');if(viewport.width<761){assert.equal(result.vendor,'static');assert.ok(result.table>result.wrap)}
   }
   if(view==='overview'){assert.equal(await page.locator('.overview-dashboard .overview-column').count(),2);assert.equal(await page.locator('.overview-category').count(),4);assert.equal(await page.locator('.overview-metrics-panel').count(),1);assert.equal(await page.locator('.overview-module,.overview-count-track,.overview-stage-count').count(),0);const cards=await page.locator('.overview-category').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect(),n=el.querySelector('strong').getBoundingClientRect();return {h:r.height,offset:n.top-r.top,overflow:el.scrollWidth-el.clientWidth}}));for(const c of cards){assert.ok(Math.abs(c.h-cards[0].h)<=1&&Math.abs(c.offset-cards[0].offset)<=1&&c.overflow<=1,'overview metric geometry '+JSON.stringify(cards));}if(viewport.width>=1280)assert.equal(await page.locator('.overview-category-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),4);}
   if(view==='social'){const filters=await page.locator('.social-filter-selects select').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}}));assert.equal(filters.length,2);assert.ok(Math.abs(filters[0].y-filters[1].y)<=1&&Math.abs(filters[0].h-filters[1].h)<=1&&filters[0].x+filters[0].w<=filters[1].x,'social filter alignment '+JSON.stringify(filters));}
   if(view==='feeds'){const list=page.locator('.combined-news-list').first();if(await list.count()){const layout=await list.evaluate(el=>({display:getComputedStyle(el).display,cols:getComputedStyle(el).gridTemplateColumns.split(' ').length}));if(viewport.width>=1280){assert.equal(layout.display,'grid');assert.equal(layout.cols,2)}else assert.equal(layout.display,'block');}}
   if(view==='rankings'){
    assert.equal(await page.locator('.rank-model > .rank-original-link').count(),0,'no mixed provider rows on source-specific arena boards');
    assert.equal(await page.locator('.rank-row-evidence').count(),0);
    assert.equal(await page.locator('.creator-arena-references').count(),1);
    assert.ok(await page.locator('.ranking-source-tabs [data-rank-source]').count()>=2);
    assert.equal(await page.locator('[data-rank-source="higgsfield"]').getAttribute('aria-pressed'),'true');
    assert.ok(await page.locator('.rank-table:visible tbody tr').count()>0);
    const providerTop=await page.locator('[data-rank-source="higgsfield"]').evaluate(el=>el.getBoundingClientRect().top);
    const mediaTop=await page.locator('[data-rank-view="image"]').evaluate(el=>el.getBoundingClientRect().top);
    assert.ok(mediaTop<providerTop,'category tabs must appear before source tabs');
    assert.match(await page.locator('.rank-principles').innerText(),/分数不能互相比/);
    const table=await page.locator('.rank-table:visible').evaluate(el=>({font:parseFloat(getComputedStyle(el).fontSize),header:getComputedStyle(el.querySelector('th')).position,numeric:getComputedStyle(el.querySelector('th:nth-child(3)')).textAlign}));
    assert.ok(table.font>=13);assert.equal(table.header,'sticky');assert.equal(table.numeric,'right');
    if(viewport.width<761){const fit=await page.locator('.rank-table:visible').evaluate(el=>({width:el.scrollWidth,container:el.parentElement.clientWidth}));assert.ok(fit.width<=fit.container+2,'mobile ranking table must fit without horizontal overflow');}
   }
   if(view==='models'){const group=page.locator('[data-model-group]').first();assert.equal(await group.getAttribute('aria-expanded'),'true');await group.click();assert.equal(await group.getAttribute('aria-expanded'),'false');await group.click();assert.equal(await group.getAttribute('aria-expanded'),'true');await page.locator('[data-model-grouping="flat"]').click();assert.equal(await page.locator('.model-table-grouped').count(),0);await page.locator('[data-model-grouping="vendor"]').click();await page.locator('[data-model-grouping="flat"]').click();}
   if(view==='models'&&viewport.width>=1200){const fit=await page.locator('.model-table').evaluate(el=>({width:el.scrollWidth,container:el.parentElement.clientWidth}));assert.ok(fit.width<=fit.container+2,'model table horizontal overflow '+JSON.stringify(fit));}
   if(view==='platforms'){const fav=page.locator('.platform-favorite').first();if(await fav.count()){const checkCenter=async()=>{const delta=await fav.evaluate(el=>{const a=el.getBoundingClientRect(),b=el.querySelector('svg').getBoundingClientRect();return {x:Math.abs(a.x+a.width/2-b.x-b.width/2),y:Math.abs(a.y+a.height/2-b.y-b.height/2)}});assert.ok(delta.x<=1&&delta.y<=1,'favorite star not centered '+JSON.stringify(delta));};await checkCenter();await fav.click();await checkCenter();await fav.click();}}
   if(viewport.width>=1440&&['practice','platforms'].includes(view)){const grid=page.locator(view==='practice'?'.practice-grid':'.platform-grid').first();if(await grid.count())assert.equal(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),4);}
   if(view==='today'){const expected=await page.evaluate(()=>releaseEvents((state.modelReleases||[]).filter(x=>releaseCategoryOrder(x.category)<99&&withinDays(x.publishedAt,Number(state.releaseWindow),new Date()))).length+(state.modelReleaseData.verifiedStages||[]).filter(x=>withinDays(x.stageDate,Number(state.releaseWindow),new Date())).length);assert.equal(await page.locator('.release-company .release-main').count(),expected,'only verified releases and service stages are counted');if(!expected)assert.match(await page.locator('#content').textContent(),/最近 \d+ 天没有符合当前筛选的已核实模型动态/);}
   if(view==='overview'){assert.equal(loaded.size,6);assert.ok(loaded.has('canonical-events.json'));assert.equal(await page.evaluate(()=>state.canonicalEvents&&state.canonicalEvents.schema),'canonical-radar-events/v1');assert.ok(!loaded.has('models.json'));assert.ok(!loaded.has('unified-rankings.json'))}if(view==='rankings')assert.deepEqual([...loaded].sort(),['arena-boards.json','unified-rankings.json']);page.off('request',capture);
   console.log('DATA '+label+' '+view+' '+loaded.size+' requests');
  });
  await check('Muse release cards open access timelines',async()=>{
   for(const [category,family,version] of [['video','muse-video','muse-video-2'],['image','muse-image','muse-image-2']]){
    await page.goto(base+'?view=today&category='+category+'&days=30',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>state.dataReady);
    // Releases leave the page after 30 days, so the card is supplied here.
    await page.evaluate(([category,family,version])=>{state.modelReleases=[{id:'fixture-release',modelFamilyId:family,modelVersionId:version,modelName:version,vendor:'Meta',category,publishedAt:chinaDay(new Date()),summary:'',url:'https://research.meta.ai/blog/muse-video2-and-image2',evidenceType:'official-release'}];render()},[category,family,version]);
    await page.locator('[data-model-open="'+family+'"][data-model-version="'+version+'"]').first().click();
    const panel=page.getByRole('dialog');
    const timeline=panel.locator('[data-version-id="'+version+'"] .model-access-timeline');
    await timeline.waitFor();
    assert.equal(await timeline.locator('time[datetime="2026-12-16"]').count()>=6,true);
    assert.match(await timeline.innerText(),/Higgsfield/);
    assert.match(await timeline.innerText(),/Meta Model API/);
    assert.match(await timeline.innerText(),/fal API/);
    const fit=await timeline.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
    assert.ok(fit.scroll<=fit.width+2,'model access timeline overflows '+JSON.stringify(fit));
   }
  });
  await check('video model strength filters and evidence links',async()=>{
   await page.goto(base+'?view=overview',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>state.dataReady);
   const group=page.locator('.model-strengths');
   const choose=name=>group.getByRole('button',{name,exact:true}).click();
   await choose('动漫');
   assert.equal(await group.getByRole('button',{name:'动漫',exact:true}).getAttribute('aria-pressed'),'true');
   assert.equal(await group.getByRole('link',{name:/官方样片/}).getAttribute('href'),'https://www.youtube.com/watch?v=PsKCdnXH3zY');
   assert.doesNotMatch(await group.textContent(),/PixVerse V7/);
   await choose('长镜头');
   assert.equal(await group.locator('a[href*="happywan-video-generation-prompt-guide"]').count(),1);
   assert.equal(await group.locator('a[href*="pixverse-v7-prompt-guide"]').count(),1);
   await choose('全部');
   assert.match(await group.textContent(),/Muse Video 2/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),'strength filters cause page overflow');
  });
  await check('arena provider switching and image snapshot evidence',async()=>{
   await page.goto(base+'?view=rankings&category=video',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   const rankSources=page.getByRole('group',{name:'切换榜单来源'});
   await rankSources.getByRole('button').first().waitFor(); // the rankings renderer loads after the data
   assert.equal(await rankSources.getByRole('button').count(),5);
   await rankSources.getByRole('button',{name:'TapNow',exact:true}).click();
   assert.equal(new URL(page.url()).searchParams.get('source'),'tapnow');
   assert.match(await page.locator('#rank-tapnow').innerText(),/TapNow Arena · 视频/);
   await rankSources.getByRole('button',{name:'Higgsfield',exact:true}).click();
   assert.equal(await page.locator('[data-rank-source="higgsfield"]').getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('#rank-higgsfield table').isVisible(),true);
   assert.ok(await page.locator('#rank-higgsfield tbody tr').count()<=10);
   await page.screenshot({path:path.join(out,label+'-video-higgsfield.png')});
   await rankSources.getByRole('button',{name:'Artificial Analysis',exact:true}).click();
   assert.equal(new URL(page.url()).searchParams.get('source'),'main');
   assert.equal(await page.locator('#rank-main-source table:visible').count()>0,true);
   await rankSources.getByRole('button',{name:'Higgsfield',exact:true}).click();
   await rankSources.getByRole('button',{name:'LibTV',exact:true}).click();
   assert.equal(new URL(page.url()).searchParams.get('source'),'libtv');
   assert.equal(await page.locator('#rank-libtv table').isVisible(),true);
   assert.equal(await page.locator('#rank-libtv details').count(),0);
   await page.getByRole('button',{name:'文生视频榜',exact:true}).click();
   await page.getByRole('button',{name:'镜头与运镜',exact:true}).click();
   assert.match(await page.locator('#rank-libtv table').innerText(),/镜头与运镜得分/);
   await page.getByRole('button',{name:'参考生视频榜',exact:true}).click();
   assert.match(await page.locator('#rank-libtv table').innerText(),/镜头与运镜得分/);
   await rankSources.getByRole('button',{name:'OiiOii',exact:true}).click();
   assert.equal(new URL(page.url()).searchParams.get('source'),'oiioii');
   assert.equal(await page.locator('#rank-oiioii table').count(),1);
   await page.getByRole('button',{name:'品牌广告',exact:true}).click();
   assert.match(await page.locator('#rank-oiioii table').innerText(),/材质与光影/);
   assert.equal(await page.locator('#rank-oiioii a').first().getAttribute('href'),'https://www.oiioii.tv/zh/arena');
   await page.locator('[data-rank-view="image"]').click();
   assert.equal(await rankSources.getByRole('button').count(),await page.evaluate(()=>2+['libtv','oiioii','tapnow'].filter(k=>(state.arenaBoards[k+'_image']||[]).length).length),'only platforms with an image board');
   assert.equal(await page.locator('#rank-higgsfield table').isVisible(),true);
   await page.reload();await page.locator('#rank-higgsfield table').waitFor();
  });
  await check('legacy ranking link resolves on cold load',async()=>{
   await page.goto(base+'?view=rankings&category=video#rank-blind',{waitUntil:'domcontentloaded'});
   await page.locator('#rank-blind').waitFor();
   assert.equal(await page.locator('[data-rank-source="higgsfield"]').getAttribute('aria-pressed'),'true');
   assert.match(await page.locator('#rank-blind').textContent(),/Black Swan 已揭晓.*Muse Video 2/);
  });

  if(viewport.width===1440)await check('desktop folding navigation',async()=>{
   await page.goto(base+'?view=overview',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   const sidebar=page.locator('#sidebar'),toggle=sidebar.locator('#desktopNavToggle');
   const geometry=()=>toggle.evaluate(el=>{const b=el.getBoundingClientRect(),side=el.closest('.sidebar').getBoundingClientRect(),avatar=el.closest('.brand').querySelector('.brand-mark').getBoundingClientRect(),svg=el.querySelector('svg').getBoundingClientRect();return {inside:b.left>=side.left&&b.right<=side.right&&b.top>=side.top&&b.bottom<=side.bottom,centerX:Math.abs(b.left+b.width/2-side.left-side.width/2),avatarY:Math.abs(b.top+b.height/2-avatar.top-avatar.height/2),below:b.top>=avatar.bottom,iconX:Math.abs(b.left+b.width/2-svg.left-svg.width/2),iconY:Math.abs(b.top+b.height/2-svg.top-svg.height/2)}});
   const expandedGeometry=await geometry();assert.ok(expandedGeometry.inside&&expandedGeometry.avatarY<=1&&expandedGeometry.iconX<=1&&expandedGeometry.iconY<=1,'expanded toggle misaligned '+JSON.stringify(expandedGeometry));
   assert.equal(await toggle.getAttribute('aria-expanded'),'true');const expanded=await sidebar.evaluate(el=>el.getBoundingClientRect().width);const startY=await sidebar.locator('[data-view="follow"]').evaluate(el=>el.getBoundingClientRect().y);
   await toggle.click();assert.equal(await toggle.getAttribute('aria-expanded'),'false');await page.waitForFunction(()=>document.getElementById('sidebar').getBoundingClientRect().width<=66);assert.ok(await sidebar.evaluate(el=>el.getBoundingClientRect().width)<expanded);
   const compactGeometry=await geometry();assert.ok(compactGeometry.inside&&compactGeometry.below&&compactGeometry.centerX<=1&&compactGeometry.iconX<=1&&compactGeometry.iconY<=1,'compact toggle misaligned '+JSON.stringify(compactGeometry));
   assert.ok(Math.abs(startY-await sidebar.locator('[data-view="follow"]').evaluate(el=>el.getBoundingClientRect().y))<=2,'navigation items jump vertically');
   await page.screenshot({path:path.join(out,label+'-compact-nav.png')});
   await page.reload();await page.waitForFunction(()=>state.dataReady);assert.equal(await toggle.getAttribute('aria-expanded'),'false');await page.waitForFunction(()=>document.getElementById('sidebar').getBoundingClientRect().width<=66);
   await sidebar.locator('[data-view="topics"]').click();await page.waitForFunction(()=>state.dataReady);assert.equal(await page.evaluate(()=>state.view),'topics');
   await toggle.click();await page.waitForFunction(()=>document.getElementById('sidebar').getBoundingClientRect().width>=214);const group=sidebar.locator('[data-nav-group-toggle="resources"]');await group.click();assert.equal(await group.getAttribute('aria-expanded'),'false');assert.equal(await sidebar.locator('[data-view="practice"]').isVisible(),false);
   await page.reload();await page.waitForFunction(()=>state.dataReady);assert.equal(await group.getAttribute('aria-expanded'),'false');await group.click();
   assert.equal(await sidebar.locator('[data-view="practice"]').isVisible(),true);
  });
  if(viewport.width<761)await check('mobile navigation',async()=>{
   await page.goto(base+'?view=overview',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   const menu=page.locator('#mobileMenu'),sidebar=page.locator('#sidebar');
   assert.equal(await menu.getAttribute('aria-expanded'),'false');
   assert.equal(await sidebar.evaluate(el=>el.inert),true,'closed sidebar must be inert');
   await menu.click();assert.equal(await menu.getAttribute('aria-expanded'),'true');
   assert.equal(await page.locator('main').evaluate(el=>el.inert),true,'open menu must make main inert');
   await page.waitForFunction(()=>document.activeElement===document.getElementById('mobileNavClose'),null,{timeout:2000});
   await page.keyboard.press('Shift+Tab');assert.equal(await sidebar.locator('[data-view]').last().evaluate(el=>el===document.activeElement),true,'reverse Tab must wrap');
   await page.keyboard.press('Tab');assert.equal(await page.locator('#mobileNavClose').evaluate(el=>el===document.activeElement),true,'Tab must wrap');
   await page.screenshot({path:path.join(out,label+'-mobile-nav.png')});
   await page.keyboard.press('Escape');assert.equal(await menu.getAttribute('aria-expanded'),'false');
   await page.waitForFunction(()=>document.activeElement===document.getElementById('mobileMenu'),null,{timeout:2000});
   await menu.click();await sidebar.locator('[data-view="topics"]').click();await page.waitForFunction(()=>state.dataReady);
   assert.equal(await page.evaluate(()=>state.view),'topics');assert.equal(await menu.getAttribute('aria-expanded'),'false');
   assert.equal(await page.locator('main').evaluate(el=>el.inert),false);
   await menu.click();await page.locator('#navBackdrop').click({position:{x:viewport.width-10,y:100}});assert.equal(await menu.getAttribute('aria-expanded'),'false');
  });
  await check('unverified announcement is absent from the public release page',async()=>{
   await page.clock.setFixedTime(new Date('2026-12-03T14:00:00+08:00'));
   await page.goto(base+'?view=today',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   const result=await page.evaluate(()=>{
    state.modelReleases=[];
    state.modelReleaseData={verifiedStages:[],pending:[{modelFamilyId:'seed-audio',category:'audio',verificationStatus:'pending',publishedAt:'2026-11-30',url:'https://seed.bytedance.com/zh/blog/seed-audio-fixture',title:'Seed Audio 1.5 正式发布'}]};
    const preview=document.createElement('div');
    preview.innerHTML=recentReleasesPage();
    return {pending:preview.querySelectorAll('.launch-section .release-main').length,verified:preview.querySelectorAll('.release-company .release-main').length,text:preview.textContent};
   });
   assert.equal(result.pending,0,'internal pending lead does not render');
   assert.equal(result.verified,0,'pending lead cannot enter the verified event section');
   assert.doesNotMatch(result.text,/待核验|Seed Audio 1.5/);
   assert.match(result.text,/最近 14 天没有符合当前筛选的已核实模型动态/);
  });
  await check('verified preview preserves limited access',async()=>{
   await page.goto(base+'?view=today',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   const result=await page.evaluate(()=>{
    state.modelReleases=[];
    state.modelReleaseData={pending:[],verifiedStages:[{id:'fake-reviewed',stage:'preview',stageDate:new Date().toISOString().slice(0,10),category:'video',vendor:'Kling',modelName:'Kling Preview',summary:'fixture',access:'订阅用户抢先预览',url:'https://kling.ai/blog/fixture'}]};
    const el=document.createElement('div');el.innerHTML=recentReleasesPage();return el.textContent;
   });
   assert.match(result,/订阅用户抢先预览/);
   assert.doesNotMatch(result,/公开预览/);
   assert.match(result,/0 次正式发布/);
  });
  if(viewport.width!==360)await check('release controls',async()=>{
   // This scenario asserts a specific historical product observation stays inside the 7-day window.
   await page.clock.setFixedTime(new Date('2026-12-03T14:00:00+08:00'));
   await page.goto(base+'?view=today',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   if(viewport.width<761){assert.equal(await page.locator('[data-release-category-select]').isVisible(),true);await page.locator('[data-release-category-select]').selectOption('video');assert.equal(await page.evaluate(()=>state.releaseCategory),'video');await page.locator('[data-release-category-select]').selectOption('all')}assert.deepEqual(await page.locator('[data-release-mode]').evaluateAll(els=>els.map(el=>el.dataset.releaseMode)),['confirmed','apps']);await page.locator('[data-release-window]').selectOption('14');assert.equal(await page.evaluate(()=>state.releaseWindow),'14');
   await page.locator('[data-release-sort-select]').selectOption('date');assert.equal(await page.evaluate(()=>state.releaseSort),'date');
   await page.screenshot({path:path.join(out,label+'-release-controls.png')});
   await page.goto(base+'?view=today&status=pending',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.equal(await page.evaluate(()=>state.releaseMode),'confirmed');
   assert.equal(await page.locator('[data-release-mode="pending"],.release-review-label').count(),0);
   assert.ok(await page.evaluate(()=>Array.isArray(state.modelReleaseData.pending)),'internal queue retained even when empty');
   await page.goto(base+'?view=today&status=announcements&days=3',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.equal(await page.evaluate(()=>state.releaseMode),'confirmed');
   assert.equal(await page.evaluate(()=>state.releaseWindow),'14');
   assert.equal(await page.locator('.release-review-label,[data-release-mode="announcements"]').count(),0);
   assert.equal(await page.evaluate(()=>Boolean(dataSettled.announcements)),false);
   await page.locator('[data-release-mode="apps"]').click();await page.waitForFunction(()=>state.dataReady&&state.appUpdates);
   assert.equal(await page.locator('[data-release-mode="apps"]').getAttribute('aria-pressed'),'true');
   assert.ok(new URL(page.url()).searchParams.get('status')==='apps');
   assert.equal(await page.locator('[data-release-window]').isVisible(),true);
   assert.equal(await page.locator('[data-release-window]').inputValue(),'14');
   await page.locator('[data-release-window]').selectOption('30');
   assert.equal(await page.evaluate(()=>state.releaseWindow),'30');
   await page.locator('[data-release-window]').selectOption('14');
   assert.equal(await page.evaluate(()=>state.releaseWindow),'14');
   assert.ok(await page.evaluate(()=>Array.from(document.querySelectorAll('.source-health-row a')).filter(a=>a.textContent.includes(' · AIHOT')).every(a=>new URL(a.href).hostname==='aihot.news')));
   await page.locator('details.source-health').filter({has:page.locator('summary',{hasText:'数据与信源诊断'})}).locator(':scope > summary').click();
   assert.equal(await page.getByRole('link',{name:'官方更新日志 ↗',exact:true}).and(page.locator('a[href="https://bytedance.larkoffice.com/wiki/QxMCwlqmhisbwhklwPLctMyNncb"]')).count(),1,'即梦官方更新日志入口必须唯一');
   assert.equal(await page.getByRole('link',{name:'官方教程专区 ↗',exact:true}).count(),1);
   assert.equal(await page.getByRole('link',{name:'即梦 / 字节专题 ↗',exact:true}).getAttribute('href'),'https://aipick.news/topics/doubao');
   assert.ok(await page.getByRole('heading',{name:'即梦 AI · SeedAudio 1.5 已在即梦界面出现',exact:true}).isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'app updates horizontal overflow');
   await page.screenshot({path:path.join(out,label+'-app-updates.png')});
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady&&state.appUpdates);assert.equal(await page.evaluate(()=>state.releaseMode),'apps');
   await page.locator('[data-release-mode="confirmed"]').click();await page.waitForFunction(()=>state.dataReady);assert.equal(await page.locator('[data-release-window]').isVisible(),true);
  });
  if(viewport.width!==360)await check('news category and details',async()=>{
   await page.goto(base+'?view=feeds&briefing=combined',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   const days=await page.evaluate(()=>({day:latestBriefingDay(),events:combinedNews(latestBriefingDay()).map(x=>x.day)}));assert.ok(days.events.every(d=>d===days.day),'mixed briefing dates');assert.ok(await page.locator('.briefing-digest-section').count()<=1,'multiple briefing days');
   await page.locator('[data-briefing="juya"]').click();await page.waitForFunction(()=>state.dataReady&&document.querySelector('[data-juya-issue]'));assert.equal(await page.locator('.briefing-list .briefing-list').count(),0);assert.equal(await page.locator('.briefing-digest-groups').count(),1);await page.screenshot({path:path.join(out,label+'-juya-digest.png')});await page.locator('[data-briefing="combined"]').click();
   await page.locator('[data-briefing-category="模型"]').click();assert.equal(await page.evaluate(()=>state.briefingCategory),'模型');
   const details=page.locator('.combined-news-card details').first();if(await details.count()){await details.locator('summary').click();assert.equal(await details.evaluate(el=>el.open),true);}else{assert.equal(await page.evaluate(()=>combinedNews(latestBriefingDay()).filter(x=>x.category==='模型').length),0);assert.ok(await page.locator('#content .empty').count()>0);}
   await page.screenshot({path:path.join(out,label+'-news-detail.png')});
  });
  await check('vendor first briefing responsive reading',async()=>{
   await page.goto(base+'?view=feeds&briefing=competitors',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.ok(await page.locator('.competitor-brand-section').count()>=8);
   assert.ok(await page.getByRole('button',{name:'Runway',exact:true}).count()>0,'new official competitor vendors should be discovered');
   assert.ok(await page.getByRole('button',{name:'Recraft',exact:true}).count()>0,'new official competitor vendors should be discovered');
   const brandOrder=await page.locator('[data-creator-brand]').evaluateAll(els=>els.map(el=>el.getAttribute('data-creator-brand')).filter(Boolean));
   assert.deepEqual(brandOrder.slice(0,5),['LibTV','Higgsfield','OiiOii','TapNow','Renoise']);
   assert.equal(await page.locator('.vendor-model details[open]').count(),0);
   assert.equal(await page.locator('.vendor-grid').count(),2);
   assert.equal(await page.locator('[data-briefing="competitors"]').getAttribute('aria-pressed'),'true');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'vendor briefing horizontal overflow');
   await page.screenshot({path:path.join(out,label+'-vendor-briefing.png'),animations:'disabled'});
   await page.getByRole('button',{name:'Runway',exact:true}).click();
   const weekly=page.locator('.vendor-week');
   assert.match(await weekly.getByRole('heading',{level:2}).innerText(),/Runway · 近7天动态/);
   assert.equal(new URL(page.url()).searchParams.get('brand'),'Runway');
   await page.getByRole('button',{name:'全部',exact:true}).click();
   await page.getByRole('button',{name:'LibTV',exact:true}).click();
   // Which kinds show depends on the last seven days; the label wording is covered in test_overview.
   assert.match(await weekly.getByRole('heading',{level:2}).innerText(),/LibTV · 近7天动态/);
   assert.doesNotMatch(await weekly.innerText(),/竞技场 \/ 榜单|undefined|NaN/);
   await page.getByRole('button',{name:'全部',exact:true}).click();
   await page.getByRole('button',{name:'Renoise',exact:true}).click();
   assert.match(await weekly.getByRole('heading',{level:2}).innerText(),/Renoise · 近7天动态/);
   assert.doesNotMatch(await weekly.innerText(),/undefined|NaN/);
   await page.getByRole('button',{name:'全部',exact:true}).click();
   await page.getByRole('button',{name:'OiiOii',exact:true}).click();
   assert.equal(await weekly.count(),1);
   assert.match(await weekly.getByRole('heading',{level:2}).innerText(),/OiiOii · 近7天动态/);
   assert.equal(await page.locator('.vendor-grid').count(),0);
   assert.equal(new URL(page.url()).searchParams.get('brand'),'OiiOii');
   assert.equal(await page.getByRole('button',{name:'OiiOii',exact:true}).getAttribute('aria-pressed'),'true');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await page.reload();await weekly.waitFor();
   await page.getByRole('button',{name:'LibTV',exact:true}).click();
   assert.match(await weekly.getByRole('heading',{level:2}).innerText(),/LibTV · 近7天动态/);
   await page.goBack();assert.match(await weekly.getByRole('heading',{level:2}).innerText(),/OiiOii/);
   await page.getByRole('button',{name:'全部',exact:true}).click();
   assert.ok(await page.locator('.competitor-brand-section').count()>=8);

  });
  await check('innovation opportunity responsive reading',async()=>{
   await page.goto(base+'?view=feeds&briefing=innovation',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.equal(await page.locator('[data-briefing="innovation"]').getAttribute('aria-pressed'),'true');
   assert.equal(await page.getByRole('heading',{name:'新能力与功能探索'}).count(),1);
   const cards=page.locator('.briefing-card details');if(await cards.count()){await cards.first().locator('summary').click();assert.equal(await cards.first().getAttribute('open'),'');}
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'innovation horizontal overflow');
   await page.screenshot({path:path.join(out,label+'-innovation.png'),animations:'disabled'});
  });
  await check('competitor matrix responsive reading',async()=>{
   await page.goto(base+'?view=feeds&briefing=matrix',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.equal(await page.locator('[data-briefing="matrix"]').getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('.competitor-matrix thead th').count(),8);
   assert.equal(await page.locator('.competitor-matrix thead').getByText('Unsloth',{exact:true}).count(),1);
   await page.locator('[data-matrix-focus]').selectOption('canvas');assert.equal(await page.locator('.competitor-matrix tbody tr').count(),1);await page.locator('[data-matrix-focus]').selectOption('all');
   assert.ok(await page.locator('.competitor-matrix').getByText('LibTV 3D-BOX',{exact:false}).count());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'matrix horizontal overflow');
   if(viewport.width<761){
    const wrap=page.locator('.competitor-matrix-wrap');
    const first=wrap.locator('tbody tr').first().locator('th');
    const before=await first.evaluate(el=>el.getBoundingClientRect().left);
    await wrap.evaluate(el=>{el.scrollLeft=200});
    assert.ok(await wrap.evaluate(el=>el.scrollLeft>0));
    const after=await first.evaluate(el=>el.getBoundingClientRect().left);
    assert.ok(Math.abs(before-after)<2,'matrix row label should stay visible while scrolling');
    await wrap.evaluate(el=>{el.scrollLeft=0});
   }
   await page.screenshot({path:path.join(out,label+'-competitor-matrix.png'),animations:'disabled'});
  });
  if(viewport.width!==360)await check('social views',async()=>{
   await page.goto(base+'?view=social',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   const brand=page.locator('.social-brand-record').first(),button=brand.locator('[data-social-detail]');assert.equal(await page.locator('.social-matrix th').count(),10);assert.equal(await page.locator('.social-brand-record').count(),12);assert.equal(await page.locator('.social-total').count(),12);if(viewport.width===1440){const fit=await page.locator('.social-matrix-footer').evaluate(el=>({bottom:el.getBoundingClientRect().bottom,height:innerHeight}));assert.ok(fit.bottom<=fit.height,'social matrix page and total must fit '+JSON.stringify(fit));}const firstTotal=await page.locator('.social-matrix-footer strong').textContent();await page.locator('[data-social-page="1"]').click();assert.equal(await page.locator('.social-matrix-footer strong').textContent(),firstTotal);await page.locator('[data-social-page="-1"]').click();await button.click();assert.equal(await button.getAttribute('aria-expanded'),'true');assert.equal(await page.locator('.social-matrix-detail').first().isVisible(),true);await page.screenshot({path:path.join(out,label+'-social-brand-expanded.png')});
   assert.equal(await page.locator('[data-social-view="platforms"]').count(),0);await page.locator('[data-social-platform-filter]').selectOption('platform:X');assert.equal(await page.locator('.social-matrix th').count(),3);assert.ok(await page.locator('.social-brand-record').count()>0);await page.locator('[data-social-sort]').selectOption('X');assert.equal(await page.locator('[data-social-sort]').inputValue(),'X');await page.screenshot({path:path.join(out,label+'-social-platform-filter.png')});
   assert.equal(await page.locator('[data-social-view="posts"]').count(),0);await page.goto(base+'?view=social&tab=platforms',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);assert.equal(await page.evaluate(()=>state.socialView),'brands');assert.equal(await page.locator('.social-brand-record').count(),12);assert.equal(await page.locator('.social-v3-status').getByText('未去重').count(),0);
  });
  if(viewport.width!==360)await check('search-and-version',async()=>{
   await page.goto(base+'?view=models&category=image',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   await page.keyboard.press('Control+k');await page.locator('#globalSearchDialog').waitFor({state:'visible'});await page.waitForFunction(()=>state.indexReady);assert.equal(await page.evaluate(()=>globalIndex.some(x=>(x.type==='release'||x.type==='topic'||x.type==='social')&&/待复核|待核验/.test(x.meta))),false);assert.ok(await page.evaluate(()=>globalIndex.filter(x=>x.type==='release').every(x=>state.modelReleases.concat(state.modelReleaseData.verifiedStages||[]).some(r=>r.modelName===x.title))));
   await page.locator('#globalSearchInput').fill('Seedance 2.0');
   await page.locator('[data-global-type="model"]').click();await page.screenshot({path:path.join(out,label+'-search.png')});
   await page.locator('#globalSearchInput').press('Enter');await page.locator('.model-detail-version-selected').waitFor({state:'visible'});
   assert.equal(await page.locator('.model-detail-version-selected').getAttribute('data-version-id'),'seedance-2-0');
   await page.screenshot({path:path.join(out,label+'-version.png')});
   await page.keyboard.press('Escape');await page.locator('.model-detail-panel').waitFor({state:'hidden'});
   assert.equal(await page.evaluate(()=>state.modelCategory),'image');
  });
  if(viewport.width!==360)await check('creator workflow',async()=>{
   await page.goto(base+'?view=opportunities&tab=programs',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);assert.equal(await page.evaluate(()=>dataSettled.creatorDiscovery===true&&!state.dataErrors[dataFiles.creatorDiscovery[0]]),true);const regionFilter=page.locator('[data-opportunity-select="opportunityRegion"]');await regionFilter.selectOption('domestic');assert.equal(await page.evaluate(()=>state.opportunityRegion),'domestic');await regionFilter.selectOption('all');
   const progress=page.locator('[data-creator-progress]').first();await progress.selectOption('watch');await page.reload();await page.waitForFunction(()=>state.dataReady);assert.equal(await page.locator('[data-creator-progress]').first().inputValue(),'watch');
   await page.screenshot({path:path.join(out,label+'-programs.png')});
   await page.goto(base+'?view=platforms',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);const fav=page.locator('[data-platform-favorite]').first(),favoriteId=await fav.getAttribute('data-platform-favorite');await fav.click();await page.reload();await page.waitForFunction(()=>state.dataReady);assert.equal(await page.locator('[data-platform-favorite="'+favoriteId+'"]').getAttribute('aria-pressed'),'true');
   await page.goto(base+'?view=practice',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);assert.equal(await page.locator('[data-practice-type="prompt"]').count(),0);await page.screenshot({path:path.join(out,label+'-prompts.png')});
   await page.locator('[data-practice-type="launch"]').first().click();
   assert.equal(await page.locator('[data-practice-type="launch"]').first().getAttribute('aria-pressed'),'true');
   assert.ok(await page.locator('.launch-film-card').count()>=12);
   assert.equal(await page.locator('.launch-film-card').filter({hasText:'Seedance 2.6 和 Flash 上线 Higgsfield'}).getByRole('link',{name:'观看官方原片 ↗'}).getAttribute('href'),'https://www.youtube.com/watch?v=KwTIzaOVReI');
   assert.ok(await page.locator('.launch-film-card').filter({hasText:'MAGI-2.5 正式发布！'}).getByRole('link',{name:'打开官方账号 ↗'}).isVisible());
   await page.reload();await page.waitForFunction(()=>state.dataReady);assert.equal(await page.locator('[data-practice-type="launch"]').first().getAttribute('aria-pressed'),'true');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
   await page.locator('[data-practice-type="creators"]').click();
   assert.equal(await page.getByRole('link',{name:'Instagram 关注 @shakhnazar_borboev ↗',exact:true}).getAttribute('href'),'https://www.instagram.com/shakhnazar_borboev/');
   assert.equal(await page.getByRole('link',{name:'OpenAI Devs 官方转发 ↗',exact:true}).getAttribute('href'),'https://x.com/OpenAIDevs/status/2131537032006762719');
   assert.equal(await page.getByRole('link',{name:'Instagram 关注 @kaye.creatives ↗',exact:true}).getAttribute('href'),'https://www.instagram.com/kaye.creatives/');
   assert.equal(await page.getByRole('link',{name:'Instagram 关注 @tim.aubakir ↗',exact:true}).getAttribute('href'),'https://www.instagram.com/tim.aubakir/');
   assert.equal(await page.getByRole('link',{name:'LinkedIn 关注 ↗',exact:true}).getAttribute('href'),'https://www.linkedin.com/in/danielmzhang');
   assert.equal(await page.getByRole('link',{name:'Instagram 关注 @x_cdrc ↗',exact:true}).getAttribute('href'),'https://www.instagram.com/x_cdrc/');
   assert.equal(await page.getByRole('link',{name:'Instagram 关注 @allan_raffel ↗',exact:true}).getAttribute('href'),'https://www.instagram.com/allan_raffel/');
   assert.equal(await page.getByRole('link',{name:'X 关注 @umiga_odayaka ↗',exact:true}).getAttribute('href'),'https://x.com/umiga_odayaka');
   assert.equal(await page.getByRole('link',{name:'相关案例 · 第三方逐镜拆解 ↗',exact:true}).getAttribute('href'),'https://cutsheet.studio/launch-videos/higgsfield-anime-studio-launch-video-2026');
   assert.equal(await page.getByRole('link',{name:'相关案例 · Higgsfield 官方发布片 ↗',exact:true}).getAttribute('href'),'https://www.youtube.com/watch?v=ogegl6S9Kc4');
   assert.equal(await page.getByRole('link',{name:'打开成片拆解案例库 ↗',exact:true}).getAttribute('href'),'https://ai-video-tutorials.vercel.app/');
   assert.equal(await page.getByRole('link',{name:'打开 Cutsheet 发布片库 ↗',exact:true}).getAttribute('href'),'https://cutsheet.studio/launch-videos');
   assert.equal(await page.getByRole('link',{name:'动态字体案例 ↗',exact:true}).getAttribute('href'),'https://cutsheet.studio/kinetic-typography-examples');
   assert.equal(await page.getByRole('link',{name:'X 关注 @KayeCreatives ↗',exact:true}).getAttribute('href'),'https://x.com/KayeCreatives');
   assert.equal(await page.getByRole('link',{name:'X 关注 @adilinthewild ↗',exact:true}).getAttribute('href'),'https://x.com/adilinthewild');
   assert.equal(await page.getByRole('link',{name:'X 关注主页 ↗',exact:true}).getAttribute('href'),'https://x.com/madmadhere');
   await page.reload();await page.waitForFunction(()=>state.dataReady);assert.equal(await page.locator('[data-practice-type="creators"]').getAttribute('aria-pressed'),'true');
   assert.ok(await page.getByRole('link',{name:'Instagram 关注 @paultrillo ↗',exact:true}).isVisible());
   await page.screenshot({path:path.join(out,label+'-creator-learning.png')});
   await page.locator('[data-practice-category="图片"]').click();assert.equal(await page.locator('[data-practice-type="creators"]').count(),0);assert.equal(await page.locator('[data-practice-type="all"]').getAttribute('aria-pressed'),'true');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
  });
  if(viewport.width!==360)await check('public history and cold model navigation',async()=>{
   const local=[];const listener=req=>{if(req.url().includes('/__local/'))local.push(req.url())};page.on('request',listener);
   await page.goto(base+'?view=topics&topic=google',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   await page.locator('.topic-event').first().waitFor();assert.equal(local.length,0);assert.ok(await page.locator('.topic-year-count').count()>0);const firstEvent=page.locator('.topic-event-disclosure').first();assert.equal(await firstEvent.evaluate(el=>el.open),false);await firstEvent.locator('summary').click();assert.equal(await firstEvent.evaluate(el=>el.open),true);await page.locator('[data-topic-events="collapse"]').click();assert.equal(await firstEvent.evaluate(el=>el.open),false);
   await page.goto(base+'?view=topics&topic=google&review=pending',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.equal(await page.locator('[data-topic-review="pending"],.topic-event-review.pending').count(),0);
   assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('.topic-event-title')).every((t=>el=>publishedChronicleRows(t).some(m=>historyTitle(m,t)===el.textContent))(currentChronicleTopics().find(t=>t.id==='google')))),true);
   assert.equal(await page.evaluate(()=>topicMilestoneCounts(currentChronicleTopics().find(t=>t.id==='google')).verified),await page.locator('.topic-event').count());
   assert.equal(await page.evaluate(()=>{const base={title:'Injected candidate',url:'https://example.com/pending',date:'2026-11-27',verificationStatus:'已核实'};return [publishedChronicleNode({...base,externalUnreviewed:true}),publishedChronicleNode({...base,autoCollected:true}),publishedChronicleNode({...base,autoCollected:true,verificationMethod:'automatic-dual-official',automaticReleaseEventId:'test',corroboratingSources:[]})].some(Boolean)}),false);
   await page.locator('[data-topic-cat="image"]').click();assert.equal(await page.evaluate(()=>state.topicCategory),'image');
   await page.screenshot({path:path.join(out,label+'-history.png')});
   await page.goto(base+'?view=topics&topic=midjourney',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   const niji=page.locator('.topic-event').filter({hasText:'Niji 8 发布'});assert.equal(await niji.count(),1);
   assert.equal(await niji.locator('time').getAttribute('datetime'),'2026-11-24');
   await niji.locator('summary').click();await niji.locator('[data-model-open="midjourney"][data-model-version="niji-8"]').click();
   await page.locator('.model-detail-version-selected').waitFor({state:'visible'});assert.equal(await page.locator('.model-detail-version-selected').getAttribute('data-version-id'),'niji-8');
   await page.keyboard.press('Escape');await page.locator('.model-detail-panel').waitFor({state:'hidden'});
   await page.goto(base+'?view=topics&topic=sandai',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.equal(await page.locator('.topic-event').filter({has:page.locator('time[datetime="2026-11-24"]')}).filter({hasText:'MAGI-2'}).count(),1);
   await page.goto(base+'?view=topics',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.deepEqual(await page.locator('.topic-card').evaluateAll(els=>els.slice(0,6).map(el=>el.dataset.topic)),['product-higgsfield','product-libtv','product-tapnow','product-oiioii','product-flova','product-renoise']);
   await page.locator('[data-topic="product-higgsfield"]').click();await page.locator('.topic-event').filter({hasText:'MAGI-2'}).first().waitFor();
   await page.locator('[data-topic-cat="integration"]').click();assert.ok(await page.evaluate(()=>document.querySelectorAll('.topic-event').length>0&&Array.from(document.querySelectorAll('.topic-event-kind')).every(el=>el.textContent.startsWith('模型接入'))));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
   await page.screenshot({path:path.join(out,label+'-product-history.png')});
   await page.goto(base+'?view=today&days=30',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>state.dataReady);
   assert.equal(await page.evaluate(()=>!!dataSettled.models),false);
   await page.evaluate(([category,family,version])=>{state.modelReleases=[{id:'fixture-release',modelFamilyId:family,modelVersionId:version,modelName:version,vendor:'Meta',category,publishedAt:chinaDay(new Date()),summary:'',url:'https://research.meta.ai/blog/muse-video2-and-image2',evidenceType:'official-release'}];render()},['video','muse-video','muse-video-2']);
   const first=page.locator('.release-model-link').first();const version=await first.getAttribute('data-model-version');await first.click();
   await page.locator('.model-detail-panel').waitFor({state:'visible'});if(version)assert.equal(await page.locator('.model-detail-version-selected').getAttribute('data-version-id'),version);
   await page.keyboard.press('Escape');await page.locator('.model-detail-panel').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>state.view),'today');
   page.off('request',listener);
  });
  await check('no runtime errors',async()=>assert.deepEqual(errors,[]));
 }
}finally{await browser.close()}
if(failures.length){console.error(failures.join('\n'));process.exitCode=1}
