var creatorBrands={competitors:['Higgsfield','LibTV','TapNow','OiiOii','Flova','Renoise'],vendors:['Gemini','即梦','可灵','Kling','Seedance','Seedream','Sand.ai','MiniMax','海螺','Vidu','PixVerse','ElevenLabs','ElevenCreative','Midjourney','Niji','OpenAI','Google','Suno']};
var priorityCompetitors=['Higgsfield','LibTV','TapNow','OiiOii','Flova'],competitorBriefPriority=['LibTV','Higgsfield','OiiOii','TapNow','Renoise','Flova'],firstPartyProducts=['即梦','Gemini'];
var trackingBrands=creatorBrands.competitors.concat(firstPartyProducts);
function creatorTrackedBrands(app){
 var sources=app&&Array.isArray(app.sources)?app.sources:((state.appUpdates||{}).sources||[]);
 var discovered=sources.filter(function(s){return s&&s.role==='competitor'&&typeof s.vendor==='string'&&s.vendor.trim()}).map(function(s){return s.vendor.trim()});
 return Array.from(new Set(trackingBrands.concat(discovered)));
}
function creatorCompetitorBrands(app){
 var sources=app&&Array.isArray(app.sources)?app.sources:((state.appUpdates||{}).sources||[]);
 var discovered=sources.filter(function(s){return s&&s.role==='competitor'&&typeof s.vendor==='string'&&s.vendor.trim()}).map(function(s){return s.vendor.trim()});
 return Array.from(new Set(creatorBrands.competitors.concat(discovered)));
}
var creatorBrand='',creatorPrivate={},creatorBusy=false,creatorLiveCache={},creatorLiveCooldown={};
function readRankSource(){
 if(state.view!=='rankings')return;
 if(!['','main','higgsfield','libtv','oiioii','tapnow'].includes(state.rankSource))state.rankSource='';
}
function readCreatorBrand(params){
 var brand=params.get('brand')||'';
 creatorBrand=state.view==='feeds'&&state.briefingTab==='competitors'&&creatorTrackedBrands(state.appUpdates).includes(brand)?brand:'';
}
function writeCreatorBrand(params){
 if(state.view==='feeds'&&state.briefingTab==='competitors'&&creatorTrackedBrands(state.appUpdates).includes(creatorBrand))params.set('brand',creatorBrand);
}
function selectCreatorBrand(button){
 var value=button.dataset.creatorBrand;
 if(value===creatorBrand)return;
 if(state.briefingTab==='competitors')saveRoute(false);
 creatorBrand=value;
 if(state.briefingTab==='competitors')saveRoute(true);
 render();
 var target=Array.from(content.querySelectorAll('[data-creator-brand]')).find(function(b){return b.dataset.creatorBrand===value});
 if(target)target.focus({preventScroll:true});
}
function creatorOriginalUrl(value){
 try{var u=new URL(value);if(u.protocol==='http:'&&u.hostname==='mp.weixin.qq.com'&&!u.username&&!u.password&&!u.port&&/^\/s(?:\/|$)/.test(u.pathname))u.protocol='https:';if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443')return '';return u.href}catch(e){return ''}
}
function creatorLink(url,label){var u=safeUrl(creatorOriginalUrl(url));return u==='#'?'':'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>'}
function creatorRows(batches,now){
 var seen=new Map(),cutoff=now-7*86400000;
 batches.forEach(function(batch){(batch.items||[]).forEach(function(x){
  var links=x.links||{},story=!!x.latestAt&&!!links.story,t=Date.parse(story?x.latestAt:x.publishedAt||x.discoveredAt||''),link=creatorOriginalUrl(story?links.story:links.original),k=newsUrlKey(link);
  if(!k||!x.title||!Number.isFinite(t)||t<cutoff||t>now)return;
  if(!seen.has(k))seen.set(k,{item:x,providers:[],time:t,story:story});
  var row=seen.get(k);if(!row.providers.includes(batch.name))row.providers.push(batch.name);if(!story&&x.publishedAt&&(!row.item.publishedAt||row.item.digestReportedOn)){row.item=x;row.time=t}
 })});return Array.from(seen.values()).sort(function(a,b){return b.time-a.time})
}
function creatorSubject(title,brand){var t=String(title||'').normalize('NFKC').toLowerCase().trim(),b=brand.toLowerCase();if(t.slice(0,b.length)!==b)return false;return !/^[a-z0-9]/i.test(t.slice(b.length))}
function creatorIntegrationTarget(title,brand){
 var t=String(title||'').normalize('NFKC').toLowerCase(),b=brand.toLowerCase(),i=t.indexOf(b);
 while(i>=0){if(/(?:上线|上架|接入|登陆|登录)\s*$/.test(t.slice(0,i))&&!/^[a-z0-9]/i.test(t.slice(i+b.length)))return true;i=t.indexOf(b,i+b.length)}
 return false
}
// An explicit brand mention in a creator review is a lead, not launch evidence.
function creatorLaunchSignal(title,brand){
 var t=String(title||''),b=String(brand||'');if(!b||/折扣|优惠|黑五|促销|赠送|抽奖|discount|coupon|black friday|giveaway/i.test(t))return false;
 var pos=t.toLowerCase().indexOf(b.toLowerCase());
 while(pos>=0){if(!/[A-Za-z0-9]$/.test(t.slice(0,pos))&&!/^[A-Za-z0-9]/.test(t.slice(pos+b.length))&&/实测|测评|评测|体验|上手|教程|演示|制作|案例|review|tutorial|demo|hands[- ]on|workflow/i.test(t)&&/新功能|新增|发布|上线|上新|接入|升级|首发|功能|模型|工作流|工作室|画布|feature|model|launch|workflow|studio|canvas/i.test(t))return true;pos=t.toLowerCase().indexOf(b.toLowerCase(),pos+b.length)}
 return false;
}
function creatorBrandMatch(title,mode,term){
 var brands=creatorBrands[mode]||[],active=term?[term]:brands;
 var targets=creatorBrands.competitors.filter(function(b){return creatorIntegrationTarget(title,b)});
 if(mode==='vendors'&&targets.length&&!/发布|正式推出|introduc|release/i.test(title))return false;
 return active.some(function(b){return creatorSubject(title,b)||creatorIntegrationTarget(title,b)})
}
// Upstream rankings are independent observations, not additive traffic metrics.
function creatorHotGroups(batches,now,releases){
 var groups=new Map();
 var canonical=(releases||[]).filter(function(m){return m.modelFamilyId&&m.modelVersionId&&m.verifiedAt&&m.evidenceType&&m.verificationStatus!=='pending'});
 batches.forEach(function(batch){(batch.items||[]).forEach(function(x){
  var t=Date.parse(x.latestAt||''),title=String(x.title||'').trim(),l=x.links||{},story=creatorOriginalUrl(l.story),original=creatorOriginalUrl(l.original);
  if(!title||!Number.isFinite(t)||t>now||!withinDays(x.latestAt,3,new Date(now))||!(story||original)||/黑五|黑色星期五|折扣|优惠券|促销|套餐|积分充值|black friday|discount|coupon|pricing|giveaway/i.test(title))return;
  var normalized=title.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  var models=canonical.filter(function(m){return competitorModelPattern(m.modelName).test(title)});
  var platforms=trackingBrands.filter(function(b){return creatorSubject(title,b)||creatorIntegrationTarget(title,b)});
  var stage=/预览|预告|公测|preview|beta|alpha|coming soon/i.test(title)?'preview':/接入|上架|上线|integrat|now available/i.test(title)?'availability':/发布|正式推出|release|introduc/i.test(title)?'release':'discussion';
  // Only a single verified identity and an explicit, single platform are
  // sufficient for an integration key. Launch, adoption and testing differ.
  var key='title|'+normalized;
  if(models.length===1&&platforms.length===1&&stage==='availability'&&!/实测|测评|评测|对比|review|test/i.test(title)){
   key='adoption|'+platforms[0]+'|'+models[0].modelFamilyId+'|'+models[0].modelVersionId;
  }else if(models.length===1&&stage==='release'&&!platforms.length&&!/实测|测评|评测|对比|review|test/i.test(title)){
   // Do not merge an ambiguous media title with a canonical launch.
   var vendor=String(models[0].vendor||'').toLowerCase();
   if(vendor&&normalized.includes(vendor))key='release|'+models[0].modelFamilyId+'|'+models[0].modelVersionId+'|'+models[0].publishedAt;
  }
  var group=groups.get(key);
  if(!group){group={key:key,title:title,latest:t,records:[],sourceLabels:[]};groups.set(key,group)}
  if(t>group.latest){group.latest=t;group.title=title}
  var record={provider:batch.name,rank:Number.isInteger(x.rank)?x.rank:null,sourceCount:Number.isInteger(x.sourceCount)?x.sourceCount:null,participantCount:Number.isInteger(x.participantCount)?x.participantCount:null,url:story||original};
  if(!group.records.some(function(r){return r.provider===record.provider&&newsUrlKey(r.url)===newsUrlKey(record.url)}))group.records.push(record);
  (Array.isArray(x.sourceNames)?x.sourceNames:[]).forEach(function(n){if(typeof n==='string'&&n.trim()&&!group.sourceLabels.includes(n.trim()))group.sourceLabels.push(n.trim())});
 })});
 return Array.from(groups.values()).sort(function(a,b){var providers=function(g){return new Set(g.records.map(function(r){return r.provider})).size};var best=function(g){return Math.min.apply(null,g.records.map(function(r){return r.rank||999}))};return providers(b)-providers(a)||best(a)-best(b)||b.latest-a.latest});
}
function semanticHotDigestMarkup(app,snapshots,now){
 var digest=app.semanticHotDigest||{},groups=digest.version===2?digest.groups||[]:[],current=new Map();
 snapshots.forEach(function(batch){(batch.items||[]).forEach(function(x){
  if(!x||!x.id)return;var l=x.links||{},story=!!(x.latestAt&&l.story),timestamp=story?x.latestAt:x.publishedAt;
  if(!story&&x.selected!==true)return;
  current.set(batch.name+':'+x.id,{title:x.title,url:story?l.story:l.original,timestamp:timestamp,description:String(x.summary||'').length>650?'':String(x.summary||'')});
 })});
 var visible=groups.filter(function(g){
  var r=g&&g.result,inputs=g&&g.inputs;
  return r&&typeof r.title==='string'&&typeof r.summary==='string'&&Array.isArray(inputs)&&inputs.length&&inputs.every(function(i){
   var c=current.get(i.id);
   return c&&c.title===i.title&&c.url===i.url&&c.timestamp===i.timestamp&&c.description===i.description&&withinDays(i.timestamp,3,new Date(now))&&creatorOriginalUrl(i.url);
  })&&matches([r.title,r.summary].join(' '));
 });
 if(!visible.length)return '';
 return '<section class="briefing-digest-section"><div class="section-head"><h2>AI 热点事件汇总</h2><span class="head-meta">近3天 · '+visible.length+' 组</span></div><p class="page-desc">Gemini 基于已保存的聚合报道归纳，属于待核实的阅读线索，不是官方事实或热度排名；原榜与原文仍独立保留。</p><div class="briefing-list">'+visible.map(function(g){
  return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">AI 归纳 · '+esc(g.inputs.length+' 条关联线索')+'</span><strong>'+esc(g.result.title)+'</strong><span>'+esc(g.result.summary)+'</span></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded">'+g.inputs.map(function(i){return '<p>'+esc(i.provider+' · '+i.title)+' '+creatorLink(i.url,i.story?'报道合集':'原文')+'</p>'}).join('')+'</div></details></article>';
 }).join('')+'</div></section>';
}
function creatorUnifiedHotMarkup(batches,now,releases){
 var rows=creatorHotGroups(batches,now,releases).filter(function(g){return matches([g.title,g.sourceLabels.join(' ')].join(' '))});
 return '<section class="briefing-digest-section"><div class="section-head"><h2>事件热点 · 跨源去重</h2><span class="head-meta">近3天 · '+rows.length+' 个观察事件</span></div><p class="page-desc">双榜共同关注优先，保留各榜排名；来源标签仅按原文名称去重，不等于独立媒体数。事件热度不证明上线或首发，未能可靠关联的报道不强行合并。</p><div class="briefing-list">'+(rows.map(function(g){var n=new Set(g.records.map(function(r){return r.provider})).size;return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc((n>1?'双榜共同关注':'单榜关注')+' · '+g.records.map(function(r){return r.provider+(r.rank?' #'+r.rank:'')}).join(' / '))+'</span><strong>'+esc(g.title)+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p>'+esc(g.sourceLabels.join('、')||'来源名单未提供')+'</p><div class="briefing-original-links">'+g.records.map(function(r){return creatorLink(r.url,r.provider+' 报道合集'+(r.sourceCount===null?'':' · 原榜 '+r.sourceCount+' 个来源'))}).join('')+'</div></div></details></article>'}).join('')||empty('当前近3天无符合条件的榜单事件；请读取上游实时榜。'))+'</div></section>';
}
// A dossier is a reading projection, not an extra release or event database.
function creatorDossiers(releases,batches,app,social,digests,now){
 var models=(releases||[]).filter(function(m){return m.modelFamilyId&&m.modelVersionId&&m.modelName&&m.verifiedAt&&['official-release','official-model-card'].includes(m.evidenceType)&&m.verificationStatus!=='pending'&&creatorOriginalUrl(m.url)&&withinDays(m.publishedAt,30,new Date(now))});
 var reports=creatorRows(batches.concat(creatorStoryBatches(now)),now),responses=verifiedCompetitorFacts(competitorBriefRows(app,reports,social,now)),out=[];
 models.forEach(function(m){
  var pattern=competitorModelPattern(m.modelName),byKey=new Map(),launchDay=chinaDay(m.publishedAt);
  function add(title,when,url,provider,kind,proof,extra){
   var day=chinaDay(when),link=creatorOriginalUrl(url);
   if(!title||!day||day<launchDay||!withinDays(day,7,new Date(now))||!link||!pattern.test(title)||/黑五|黑色星期五|折扣|优惠券|促销|套餐|积分充值|black friday|discount|coupon|pricing|giveaway/i.test(title))return;
   // Distinct features can share a changelog URL; only identical titles on
   // that page merge. An original social/media article has one identity.
   var k=newsUrlKey(link),isOfficial=proof==='官方日志'||proof==='官方开发生态合并'||proof==='官方插件发布提交';
   if(isOfficial)k+='|'+newsTitleKey(title);
   var row=byKey.get(k);
   if(!row){row={title:title,day:day,url:link,providers:[],kind:kind,proof:proof,extra:extra||null};byKey.set(k,row)}
   if(provider)String(provider).split(' / ').forEach(function(p){if(p&&!row.providers.includes(p))row.providers.push(p)});
   if(extra&&extra.brand&&!row.extra){row.extra=extra;row.kind=kind;row.proof=proof}
  }
  responses.forEach(function(r){if(r.kind==='融资 / 公司动态')return;add(r.title,r.day,r.url,(r.providers||[]).join(' / '),r.kind,r.proof,{brand:r.brand,modelName:r.modelName});});
  reports.forEach(function(r){var x=r.item,l=x.links||{},kind=r.story?'上游报道合集':/实测|测评|评测|对比|review|test/i.test(x.title)?'创作者反馈 / 测评':'关联报道';
   (r.providers||[]).forEach(function(provider){add(x.title,r.story?x.latestAt:x.publishedAt||x.discoveredAt,r.story?l.story:l.original,provider,kind,r.story?'专题最近进展 · 非发布日期':x.publishedAt?'报道时间 · 非上线日期':'发现时间 · 非发布日期',null)});
  });
  (digests||[]).forEach(function(d){var day=briefIssueDay(d.data);(d.data&&d.data.items||[]).forEach(function(x){var link=briefArticleLinks(x)[0];if(link)add(x.title,day,link.url,d.name,'日报关联线索','日报刊期 · 非上线日期',null)})});
  var updates=Array.from(byKey.values()).sort(function(a,b){return b.day.localeCompare(a.day)||competitorEvidenceRank(a)-competitorEvidenceRank(b)||a.title.localeCompare(b.title)});
  var latest=updates.reduce(function(day,r){return r.day>day?r.day:day},launchDay);
  if(!withinDays(latest,7,new Date(now)))return;
  // No unrelated old release resurrection just because its catalog was read.
  var currentResponses=responses.filter(function(r){return r.day>=launchDay&&withinDays(r.day,7,new Date(now))&&pattern.test(r.title)&&r.kind!=='融资 / 公司动态'});
  var brands=priorityCompetitors.concat(firstPartyProducts).map(function(brand){var rows=currentResponses.filter(function(r){return r.brand===brand});return {brand:brand,status:competitorResponseStatus(rows)}});
  out.push({id:m.modelFamilyId+'|'+m.modelVersionId,model:m,latestDay:latest,updates:updates,brands:brands});
 });
 return out.sort(function(a,b){return b.latestDay.localeCompare(a.latestDay)||b.updates.length-a.updates.length||b.model.publishedAt.localeCompare(a.model.publishedAt)});
}
// Personal reading only. Never persist upstream Story content to public snapshots.
var creatorStoryCache={},creatorStoryBusy='';
function creatorStoryTarget(link){
 try{var u=new URL(link),m=u.pathname.match(/^\/story\/([A-Za-z0-9-]{1,128})\/?$/),provider={'aihot.news':'AIHOT','aipick.news':'AIPick'}[u.hostname];
 if(!provider||!m||u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)return null;
 return {provider:provider,id:m[1],url:u.origin+'/story/'+m[1],api:u.origin+'/api/v1/stories/'+m[1]};
 }catch(e){return null}
}
function creatorKnownStory(link){
 var target=creatorStoryTarget(link);if(!target)return null;
 var a=state.aipick||{},rows=target.provider==='AIPick'?(a.hotTopics||[]).concat(a.items||[]):((state.aihot||{}).items||[]);
 Object.values(creatorPrivate).forEach(function(priv){var p=(priv.sources||{})[target.provider];rows=rows.concat(p&&p.data&&p.data.items||[])});
 return rows.some(function(r){var t=creatorStoryTarget(r.links&&r.links.story);return t&&t.url===target.url})?target:null;
}
async function readCreatorStory(link,request){
 var t=creatorKnownStory(link);if(!t)throw Error('仅允许读取上游已返回的专题');
 var now=Date.now(),cached=creatorStoryCache[t.url]||{},prior=cached.entry||{};
 if(now<(creatorLiveCooldown[t.provider]||0))return Object.assign({},prior,{error:'上游冷却中，仍可打开原专题'});
 if(cached.checkedAt&&now-cached.checkedAt<(cached.ttl||600000))return prior;
 try{
  var headers={Accept:'application/json'};if(cached.etag)headers['If-None-Match']=cached.etag;
  var opts={method:'GET',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',headers:headers};
  if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')opts.signal=AbortSignal.timeout(15000);
  var res=await (request||fetch)(t.api,opts);
  if(res.status===304&&prior.story){creatorStoryCache[t.url]=Object.assign({},cached,{checkedAt:now});return prior}
  if(!res.ok){var retry=res.headers&&res.headers.get('Retry-After'),n=Number(retry),d=Date.parse(retry||'');creatorLiveCooldown[t.provider]=now+Math.max(res.status===403?86400000:res.status===429||res.status===503?3600000:600000,Number.isFinite(n)?n*1000:0,Number.isFinite(d)?d-now:0);throw Error('HTTP '+res.status)}
  var raw=await res.text();if(raw.length>2097152)throw Error('响应过大');
  var json=JSON.parse(raw),s=json.story;if(!s||s.publicId!==t.id||typeof s.title!=='string'||!Array.isArray(s.reports)||s.reports.length>500)throw Error('专题数据格式异常');
  var seen=new Set(),rows=[];
  s.reports.forEach(function(r){if(!r||typeof r.title!=='string'||!r.title||!r.links)return;var url=creatorOriginalUrl(r.links.original),k=newsUrlKey(url);if(!k||seen.has(k)||!withinDays(r.publishedAt,7,new Date(now))||!Number.isFinite(Date.parse(r.publishedAt))||Date.parse(r.publishedAt)>now)return;seen.add(k);rows.push({title:r.title.slice(0,300),url:url,day:chinaDay(r.publishedAt),publishedAt:r.publishedAt,selected:r.selected===true,source:String(r.source&&r.source.name||'').slice(0,120)})});
  rows.sort(function(a,b){return b.day.localeCompare(a.day)});
  var neighbors=[],neighborSeen=new Set();
  // Related stories are navigation pointers, not verified facts or report counts.
  [s.storyline,s.related].forEach(function(list,index){if(!Array.isArray(list))return;list.slice(0,50).forEach(function(n){var v=creatorStoryTarget(n&&n.links&&n.links.aihot);if(!v||v.provider!==t.provider||v.id!==n.publicId||v.id===t.id||neighborSeen.has(v.id)||typeof n.title!=='string')return;neighborSeen.add(v.id);neighbors.push({title:n.title.slice(0,300),url:v.url,relation:String(n.relation||'').slice(0,120),group:index===0?'事件进展':'关联专题'})})});
  var story={digest:typeof s.digest==='string'?s.digest.slice(0,2400):'',latest:typeof s.latest==='string'?s.latest.slice(0,600):'',neighbors:neighbors.slice(0,30),title:s.title,reportCount:Number.isInteger(s.reportCount)&&s.reportCount>=0?s.reportCount:null,sourceCount:Number.isInteger(s.sourceCount)&&s.sourceCount>=0?s.sourceCount:null,latestAt:s.latestAt,rows:rows.slice(0,50)};
  var cc=res.headers&&res.headers.get('Cache-Control')||'',m=cc.match(/(?:s-maxage|max-age)=(\d+)/i),ttl=Math.max(600000,m?Number(m[1])*1000:0),entry={story:story,observedAt:new Date(now).toISOString()};
  creatorStoryCache[t.url]={entry:entry,checkedAt:now,ttl:ttl,etag:res.headers&&res.headers.get('ETag')||''};
  var keys=Object.keys(creatorStoryCache).sort(function(a,b){return creatorStoryCache[a].checkedAt-creatorStoryCache[b].checkedAt});while(keys.length>12)delete creatorStoryCache[keys.shift()];
  return entry
 }catch(e){if(!(creatorLiveCooldown[t.provider]>now))creatorLiveCooldown[t.provider]=now+600000;return Object.assign({},prior,{error:String(e.message||e)})}
}
var creatorStoryDisplay={};
// Session-only report projection, not a new public snapshot or release record.
function creatorStoryBatches(now){
 var groups={AIHOT:[],AIPick:[]};
 Object.entries(creatorStoryDisplay).forEach(function(pair){
  var target=creatorStoryTarget(pair[0]),entry=pair[1],story=entry&&entry.story;
  if(!target||!story||!Array.isArray(story.rows))return;
  story.rows.forEach(function(r){
   if(!r.title||!creatorOriginalUrl(r.url)||!withinDays(r.publishedAt,7,new Date(now))||!Number.isFinite(Date.parse(r.publishedAt))||Date.parse(r.publishedAt)>now)return;
   groups[target.provider].push({title:r.title,publishedAt:r.publishedAt,selected:r.selected===true,links:{original:r.url},source:{name:r.source},storyReportOf:target.url});
  });
 });
 return Object.keys(groups).map(function(provider){return {name:provider,items:groups[provider]}})
}
// A user-triggered brand read may expand at most one recent relevant story.
// No recursive traversal; reuse the existing shared cooldown and story cache.
function creatorStoryCandidate(result,term,now){
 if(!term||!result)return null;
 var candidates=[];
 Object.entries(result.sources||{}).forEach(function(pair){
  var source=pair[1];if(!source||source.error)return;
  ((source.data||{}).items||[]).forEach(function(r){
   var t=creatorStoryTarget((r.links||{}).story);
   if(!t||t.provider!==pair[0]||!creatorKnownStory(t.url)||!withinDays(r.latestAt||r.publishedAt,7,new Date(now))||(!creatorSubject(r.title,term)&&!creatorIntegrationTarget(r.title,term)&&!creatorLaunchSignal(r.title,term)))return;
   if(/折扣|优惠|黑五|促销|discount|coupon|black friday/i.test(r.title)||creatorStoryDisplay[t.url]||creatorStoryCache[t.url]||now<(creatorLiveCooldown[t.provider]||0))return;
   candidates.push({url:t.url,time:Date.parse(r.latestAt||r.publishedAt)});
  });
 });
 candidates.sort(function(a,b){return b.time-a.time||a.url.localeCompare(b.url)});
 return candidates.length?candidates[0].url:null;
}
async function creatorExpandOneStory(result,term,now,request){
 var url=creatorStoryCandidate(result,term,now);if(!url)return;
 creatorStoryDisplay[url]=await readCreatorStory(url,request);
 var keys=Object.keys(creatorStoryDisplay);while(keys.length>12)delete creatorStoryDisplay[keys.shift()];
}

function creatorStoryReadMarkup(link){
 var t=creatorKnownStory(link);if(!t)return '';
 var entry=creatorStoryDisplay[t.url]||{},s=entry.story;
 return '<div class="briefing-expanded"><button type="button" class="tab" data-creator-story="'+esc(t.url)+'" '+(creatorStoryBusy?'disabled':'')+'>'+(creatorStoryBusy===t.url?'读取中…':'个人阅读 · 展开上游报道')+'</button>'+(entry.error?'<p class="page-desc">'+esc(entry.error)+' · 请打开原专题。</p>':'')+(s?'<p class="page-desc">'+esc(t.provider+' 原专题统计：'+(s.reportCount===null?'报道数未知':s.reportCount+' 篇报道')+' · '+(s.sourceCount===null?'来源数未知':s.sourceCount+' 个来源')+'；以下为近7天最多50条去重原文，时间可能为上游采集时间。')+'</p>'+(s.latest?'<p><strong>上游最新进展：</strong>'+esc(s.latest)+'</p>':'')+(s.digest?'<details class="source-health"><summary>上游事件综述 · AI 整理，需核实</summary><p>'+esc(s.digest)+'</p></details>':'')+(s.neighbors.length?'<div class="briefing-original-links">'+s.neighbors.map(function(n){return creatorLink(n.url,n.group+' · '+n.title)}).join('')+'</div>':'')+'<h4>近期报道原文</h4>'+s.rows.map(function(r){return '<div class="vendor-event"><time>'+esc(r.day.slice(5))+'</time><div class="vendor-event-main"><strong>'+esc(r.title)+'</strong><small>'+esc(r.source+' · 上游报道，非接入确认')+'</small></div>'+creatorLink(r.url,'原文')+'</div>'}).join(''):'')+'</div>'
}
async function refreshCreatorStory(link){
 var t=creatorKnownStory(link);if(!t||creatorStoryBusy)return;
 creatorStoryBusy=t.url;render();
 try{creatorStoryDisplay[t.url]=await readCreatorStory(t.url)}catch(e){creatorStoryDisplay[t.url]={error:String(e.message||e)}}
 finally{creatorStoryBusy='';var keys=Object.keys(creatorStoryDisplay);while(keys.length>12)delete creatorStoryDisplay[keys.shift()];render()}
}
function creatorDossierMarkup(dossiers,now){
 function item(r){return '<div class="vendor-event"><time>'+esc(r.day.slice(5))+'</time><div class="vendor-event-main"><strong>'+esc(productReadingTitle(r.title))+'</strong><small>'+esc(r.kind+' · '+r.proof+(r.providers.length?' · '+r.providers.join(' / '):''))+'</small></div>'+creatorLink(r.url,'原文')+'</div>'+creatorStoryReadMarkup(r.url)}
 function card(d){var m=d.model,known=d.brands.filter(function(b){return b.status.level!=='unknown'}).length,primary=d.updates.filter(function(r){return withinDays(r.day,3,new Date(now))}),followup=d.updates.filter(function(r){return !withinDays(r.day,3,new Date(now))});
  return '<article class="briefing-card vendor-model"><details '+(d.updates.some(function(r){return creatorStoryBusy===r.url||creatorStoryDisplay[r.url]})?'open':'')+'><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(m.vendor+' · 最近进展 '+d.latestDay+' · '+known+' 家有相关证据 · '+d.updates.length+' 条关联记录')+'</span><strong>'+esc(m.modelName+' · 事件专题')+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p>'+esc(m.summary||'')+'</p><p class="page-desc">'+esc('正式发布 '+m.publishedAt+' · 不因新报道改写首发日')+'</p><div class="briefing-original-links">'+creatorLink(m.url,'模型官方发布')+'</div><h3>各平台响应</h3><div class="vendor-response">'+d.brands.map(function(b){return '<span class="vendor-response-item"><span class="vendor-dot '+esc(b.status.level)+'"></span><span><strong>'+esc(b.brand)+'</strong><small>'+esc(b.status.label+(b.status.day?' · '+b.status.day.slice(5):''))+'</small></span></span>'}).join('')+'</div><h3>最近3天进展</h3>'+(primary.map(item).join('')||empty('暂无近3天相关记录。'))+(followup.length?'<details class="source-health" '+(followup.some(function(r){return creatorStoryBusy===r.url||creatorStoryDisplay[r.url]})?'open':'')+'><summary>第4–7天进展 · '+followup.length+' 条</summary>'+followup.map(item).join('')+'</details>':'')+'<div class="briefing-original-links">'+creatorLink(m.url,'首发证据')+'</div><p class="page-desc">关联记录按已读原文和明确模型名称归拢，不等于新增发布次数；报道、演示和官网观察不是实际接入确认。上游报道全集请打开对应 Story。</p></div></details></article>'
 }
 var filtered=dossiers.filter(function(d){return matches([d.model.modelName,d.model.vendor,d.updates.map(function(r){return r.title}).join(' ')].join(' '))}),primary=filtered.filter(function(d){return withinDays(d.latestDay,3,new Date(now))}),followup=filtered.filter(function(d){return !withinDays(d.latestDay,3,new Date(now))});
 return '<section class="briefing-digest-section"><div class="section-head"><h2>事件专题</h2><span class="head-meta">近3天 '+primary.length+' 个 · 近7天 '+filtered.length+' 个</span></div><p class="page-desc">一个已核实模型版本，一个专题；按最近关联进展排序，近期有新进展的较早发布仍可回到前面。</p><div class="briefing-list">'+(primary.map(card).join('')||empty('近3天暂无可核实的模型专题进展。'))+'</div>'+(followup.length?'<details class="source-health" '+(followup.some(function(d){return d.updates.some(function(r){return creatorStoryBusy===r.url||creatorStoryDisplay[r.url]})})?'open':'')+'><summary>第4–7天专题 · '+followup.length+' 个</summary><div class="briefing-list">'+followup.map(card).join('')+'</div></details>':'')+'</section>';
}
function creatorHotMarkup(rows,name,stamp,now){
 var list=(rows||[]).filter(function(x){var t=Date.parse(x.latestAt||'');return x.title&&Number.isFinite(t)&&t<=now&&t>=now-48*3600000&&matches([x.title,(x.sourceNames||[]).join(' ')].join(' '))});
 return '<section class="briefing-digest-section"><div class="section-head"><h2>'+esc(name)+' 原榜</h2><span class="head-meta">'+esc(stamp?overviewTime(stamp):'未读取')+'</span></div><div class="briefing-list">'+(list.map(function(x){var l=x.links||{},n=Number.isInteger(x.participantCount)?x.participantCount+' 位参与者':'参与者未提供';return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc('原榜 '+(x.rank||'—')+' · '+n+(Number.isInteger(x.sourceCount)?' · '+x.sourceCount+' 个来源':'')+' · '+overviewTime(x.latestAt))+'</span><strong>'+esc(x.title)+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p>'+esc((x.sourceNames||[]).join('、')||'来源名单未提供')+'</p><div class="briefing-original-links">'+creatorLink(l.story,'报道合集')+creatorLink(l.original,'原帖')+creatorLink(l.aihot,'资讯条目')+'</div></div></details></article>'}).join('')||empty('当前48小时暂无可展示快照；请查看上游实时榜。'))+'</div></section>'
}
function creatorOfficialMarkup(now,term){
 var app=state.appUpdates||{},sources=(app.sources||[]).filter(function(s){return (s.role==='competitor'||s.id==='higgsfield-changelog')&&(!term||term===(s.vendor||'Higgsfield'))});
 // Keep the first-party entry available before the first successful probe.
 if((!term||term==='Higgsfield')&&!sources.some(function(s){return s.id==='higgsfield-changelog'}))sources.push({id:'higgsfield-changelog',vendor:'Higgsfield',url:'https://higgsfield.ai/creator-hub/changelog',links:[{url:'https://higgsfield.ai/',kind:'New drops'},{url:'https://higgsfield.ai/blog/editorials',kind:'功能详解'}]});
 if(!sources.length)return '';
 var cards=sources.map(function(source){
  var brand=source.vendor||'Higgsfield',all=(app.events||[]).filter(function(e){return productDatedEvent(e)&&e.sourceId===source.id&&e.featureName}),latest=all.map(function(e){return e.publisherCalendarDay}).sort().pop(),rows=all.filter(function(e){return withinDays(e.publisherCalendarDay,7,new Date(now))&&matches([e.featureName,e.productArea].join(' '))}).sort(function(a,b){return String(b.publisherCalendarDay).localeCompare(a.publisherCalendarDay)});
  var stateLabel=source.status==='navigation-only'?'入口已确认 · 正文未读':source.lastSuccessAt?'最近读取 '+overviewTime(source.lastSuccessAt):'待自动读取';
  return '<section class="briefing-digest-section"><div class="section-head"><h2>'+esc(brand)+' · 官方功能与模型接入</h2><span class="head-meta">'+esc(stateLabel)+'</span></div><div class="briefing-original-links">'+creatorLink(source.url,'官方更新入口')+(source.links||[]).map(function(l){return creatorLink(l.url,l.kind)}).join('')+'</div>'+(latest?'<p class="page-desc">最近公开日志 '+esc(latest)+(withinDays(latest,30,new Date(now))?'':' · 超过30天，不能代表近期无更新')+'</p>':'')+(source.error?'<p class="overview-notice">'+esc(source.error)+'</p>':'')+'<div class="briefing-list">'+(rows.map(function(e){var kind={'model-integration':'模型接入','product-feature':'新功能','product-release':'产品发布','product-improvement':'能力改进'}[e.updateType]||'产品更新';return '<article class="briefing-card"><div class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(e.publisherCalendarDay+' · '+kind+' · '+(e.productArea||'官方更新日志'))+'</span><strong>'+esc(e.featureName)+'</strong></span><div class="briefing-original-links">'+creatorLink(e.sourceUrl,'官方记录')+'</div></div></article>'}).join('')||empty('暂无近7天自动读取的官方条目；查看官方入口或聚合报道。'))+'</div></section>'
 });
 return cards.join('')
}

function coreCompetitorChannelCoverage(app,social){
 app=app||{};social=social||{};
 return priorityCompetitors.map(function(brand){
  var record=(social.brands||[]).find(function(b){return String(b.name||'').replace(/\s+AI$/i,'').toLowerCase()===brand.toLowerCase()}),accounts=(record&&record.accounts||[]).filter(function(a){return a.status==='verified'&&creatorOriginalUrl(a.url)});
  var posts=(social.posts||[]).filter(function(p){return record&&p.brandId===record.id&&publishedSocialPost(p)});
  var sources=(app.sources||[]).filter(function(s){return s.vendor===brand&&s.role==='competitor'});
  return {brand:brand,accounts:accounts,postCount:new Set(posts.map(function(p){return newsUrlKey(p.url)})).size,sources:sources,officialReads:sources.filter(function(s){return s.type!=='navigation-only'&&s.lastSuccessAt}).length};
 });
}
function coreCompetitorChannelMarkup(app,social,term){
 var rows=coreCompetitorChannelCoverage(app,social).filter(function(r){return !term||r.brand===term});
 return '<details class="source-health"><summary>五大竞品 · 多渠道真实覆盖</summary><p class="page-desc">官方账号、原帖快照、可读官网、开发生态证据分别核算。零原帖不代表没有更新；账号登记不计原帖成功。微信公号与视频号仅在取得原文时计证据。</p>'+rows.map(function(r){return '<section class="briefing-digest-section"><div class="section-head"><h3>'+esc(r.brand)+'</h3><span class="head-meta">'+r.accounts.length+' 个已登记账号 · '+r.postCount+' 条已核验原帖 · '+r.officialReads+' 个有成功记录的官方源</span></div><div class="briefing-original-links">'+r.accounts.map(function(a){return creatorLink(a.url,a.platform)}).join('')+'</div><div class="briefing-original-links">'+r.sources.map(function(s){return creatorLink(s.url,s.name||s.id)}).join('')+'</div></section>'}).join('')+'</details>';
}
function creatorSourceLearningMarkup(app,mode,term){
 var rows=((app||{}).propagationSources||{}).candidates||[],brands=mode==='competitors'?trackingBrands:creatorBrands.vendors;
 var relevant=rows.filter(function(r){return (r.brands||[]).some(function(b){return term?b===term:brands.includes(b)})});
 if(!relevant.length)return '';
 return '<details class="source-health"><summary>高价值传播信源候选 · 近30天</summary><p class="page-desc">按不同命名产品事件数观察，重复报道同一事件不加分。来源名称或原帖账号不代表已验证作者、官方身份或合作关系；不自动订阅。</p>'+relevant.slice(0,12).map(function(r){var proof=r.identity==='account-in-post-url'?'原帖账号路径':r.identity==='publisher-id-in-post-url'?'公众号发布主体标识':'上游归属名称 · 未核实';return '<div class="overview-row"><span><strong>'+esc(r.label)+'</strong> · '+esc(r.platform+' · '+proof)+'<small class="overview-row-meta"> · '+esc((r.brands||[]).join('、'))+'</small></span><span class="overview-row-meta">'+esc(r.distinctEvents+' 个不同事件'+(Number.isInteger(r.exclusiveObservedEvents)?' · 样本独有 '+r.exclusiveObservedEvents+' / 近7天 '+r.recentSevenDayEvents:'')+' · '+r.lastPublishedDay)+(r.profileUrl?' · '+creatorLink(r.profileUrl,'主页'):'')+'</span></div>'}).join('')+'</details>';
}
function competitorGapMarkup(app,term){
 var rows=((app||{}).competitorGapDiagnostics||{}).brands||[];
 if(!rows.length)return '';
 var labels={'official-source-missing':'缺官方可读源','official-read-stale-or-unavailable':'官方读取过期或失败','official-changelog-content-old':'官方日志能读取，但已有 30 天未见新内容','aggregate-query-missing':'缺聚合定向查询','aggregate-query-incomplete':'双源近期查询不完整','no-relevant-aggregate-sample':'近期查询无有效情报样本'};
 return '<details class="source-health"><summary>竞品覆盖缺口 · 实际采集诊断</summary><p class="page-desc">近24小时读取状态与现有查询配置，不是事件召回率，也不代表厂商没有更新。</p>'+rows.filter(function(r){return !term||r.brand===term}).map(function(r){return '<div class="overview-row"><span><strong>'+esc(r.brand)+'</strong> · '+esc((r.gaps||[]).map(function(g){var days=(r.oldOfficialChangelogs||[]).map(function(log){return log.latestPublishedDay}).filter(Boolean);return (labels[g]||g)+(g==='official-changelog-content-old'&&days.length?'（最新 '+days.join('、')+'）':'')}).join(' / ')||'当前读取样本正常')+'</span><span class="overview-row-meta">'+esc(r.freshOfficialReads+'/'+r.readableOfficialSources+' 官方源 · '+(r.freshAggregateProviders||[]).join(' / '))+'</span></div>'}).join('')+'</details>';
}
function creatorCoverageMarkup(mode,term){
 var app=state.appUpdates||{},cov=app.platformCoverage||{},queries=(app.targetedDiscovery||{}).queries||[],platforms=cov.platforms||[];
 if(!platforms.length&&!queries.length)return '';
 var status={'original-observed':'已发现原文','hot-mention-only':'仅热点来源提及','not-observed':'样本未覆盖'};
 var monitored=platforms.filter(function(x){return x.role==='social'}),hit=monitored.filter(function(x){return x.originalCount>0}).length;
 var platformRows=platforms.map(function(x){return '<div class="overview-row"><span><strong>'+esc(x.label)+'</strong> · '+esc(status[x.status]||'未测量')+'</span><span class="overview-row-meta">'+esc((x.originalCount||0)+' 条原文'+(x.providers&&x.providers.length?' · '+x.providers.join(' / '):'')+(x.hotSourceMentionCount?' · 热点来源提及 '+x.hotSourceMentionCount:'')+(x.role==='reference'?' · 资料参考':x.role==='discovery'?' · 发现入口':''))+'</span></div>'}).join('');
 var relevant=queries.filter(function(q){return term?q.label===term:(creatorBrands[mode]||[]).includes(q.label)});
 var queryRows=relevant.map(function(q){var c=q.counts||{},actual=q.lastAttemptAt?'最近查询 '+overviewTime(q.lastAttemptAt):'尚未执行',provider=q.provider||'AIPick';return '<div class="overview-row"><span><strong>'+esc(q.label)+'</strong> · '+esc(provider)+'</span><span class="overview-row-meta">'+esc(actual+' · '+(q.status==='unavailable'?'读取失败':Number.isInteger(c.items)?c.items+' 条检索结果'+(Number.isInteger(c.selectedProductFeatures)?' · 功能 '+c.selectedProductFeatures+' / 接入 '+c.selectedModelIntegrations:'')+(Number.isInteger(c.selectedCreatorSignals)?' / 创作者线索 '+c.selectedCreatorSignals:''):'未测量'))+'</span></div>'}).join('');
 return ((mode==='competitors'||mode==='vendors')?creatorSourceLearningMarkup(app,mode,term):'')+(mode==='competitors'?coreCompetitorChannelMarkup(app,state.social,term)+competitorGapMarkup(app,term):'')+'<details class="source-health"><summary>实际信源覆盖'+(platforms.length?' · 社媒 '+hit+'/'+monitored.length:'')+'</summary><p class="page-desc">当前七天精选快照的独立原文链接；未观察不代表平台不可访问。热点来源提及不算原文覆盖。定向查询结果数量不是已确认事件数。</p><div class="briefing-original-links">'+(cov.sources||[]).map(function(s){return '<span class="head-meta">'+esc(s.provider+' '+(s.fetchedAt?overviewTime(s.fetchedAt):'未读取')+(s.stale?' · 快照较旧':''))+'</span>'}).join('')+'</div>'+platformRows+(queryRows?'<h3>关注厂商查询记录</h3>'+queryRows:'')+'</details>'
}
function creatorIntelPage(tabs){
 var mode=state.briefingTab,hot=mode==='hot',cases=mode==='cases',now=Date.now(),a=state.aipick||{},brands=mode==='competitors'?creatorCompetitorBrands(state.appUpdates).sort(function(a,b){var ai=competitorBriefPriority.indexOf(a),bi=competitorBriefPriority.indexOf(b);return (ai<0?999:ai)-(bi<0?999:bi)||a.localeCompare(b)}):(creatorBrands[mode]||[]),term=brands.includes(creatorBrand)?creatorBrand:'',priv=creatorPrivate[mode+'|'+term]||{},sources=priv.sources||{},from=function(name,key,fallback){return sources[name]&&sources[name].data?sources[name].data[key]||[]:fallback||[]},stamp=function(name,fallback){return sources[name]&&sources[name].data?sources[name].observedAt:fallback};
 var head=pageHead('行业简报',hot?'近3天优先 · 按事件最近进展聚合发布、接入、功能与实测':cases?'最近7天 · 创作者精选与原帖，不冒充播放量排名':'最近7天 · '+(mode==='competitors'?'聚合平台与创作工具':'模型厂商及自有产品')+'相关动态','AIHOT + AIPick');
 var links=creatorLink('https://aihot.news/hot','AIHOT 实时热点')+creatorLink('https://aipick.news/hot','AIPick 实时热点');
 if(cases||hot)links+=creatorLink('https://www.revid.ai/search','Revid · 海外爆款搜索');
 if(term)links+=['aihot.news','aipick.news'].map(function(h){return creatorLink('https://'+h+'/api/v1/items?mode=all&window=7d&limit=20&q='+encodeURIComponent(term),h.split('.')[0]+' 查询')}).join('');
 var filters=brands.length?'<div class="filter-row briefing-category-filters" role="group" aria-label="切换竞品">'+['全部'].concat(brands).map(function(b){var v=b==='全部'?'':b;return '<button class="filter-chip '+(v===term?'active':'')+'" aria-pressed="'+(v===term)+'" data-creator-brand="'+esc(v)+'">'+esc(b)+'</button>'}).join('')+'</div>':'';
 var live='<button type="button" class="tab" data-creator-refresh '+(creatorBusy?'disabled':'')+'>'+(creatorBusy?'读取中…':hot?'个人阅读 · 双源实时热点':'个人阅读 · 双源最新精选')+'</button>';
 var status=Object.keys(sources).map(function(n){var x=sources[n];return n+' '+(x.error?'读取失败，保留可用记录：'+x.error:x.observedAt?overviewTime(x.observedAt):'未读取')}).join(' · ');
 var toolbar='<div class="tabs briefing-tabs" role="group" aria-label="简报来源">'+tabs+'</div>'+filters+'<div class="news-toolbar"><p class="page-desc">'+(isLocalAihot()?'个人阅读实时查询，仅内存缓存。':'点击个人阅读，从你的浏览器直连双源，仅本次会话内存读取；不向本站服务器同步。失败可打开上游原站。')+'</p>'+live+'</div><div class="briefing-original-links">'+links+'</div>'+(status?'<p class="overview-notice">'+esc(status)+'</p>':'');
 if(hot){var dossierBatches=[{name:'AIHOT',items:(state.aihot.items||[]).concat(from('AIHOT','items',[]))},{name:'AIPick',items:(a.items||[]).concat(a.hotTopics||[],from('AIPick','items',[]))}];return head+toolbar+semanticHotDigestMarkup(state.appUpdates||{},[{name:'AIHOT',items:state.aihot.items||[]},{name:'AIPick',items:(a.items||[]).concat(a.hotTopics||[])}],now)+creativeDemandMarkup(dossierBatches,now)+creativeCampaignMarkup(now)+creatorDossierMarkup(creatorDossiers(state.modelReleases,dossierBatches,state.appUpdates||{},state.social||{},[{name:'AIHOT 日报',data:state.aihotDaily},{name:'橘鸦',data:state.juyaDaily}],now),now)+creatorUnifiedHotMarkup([{name:'AIHOT',items:from('AIHOT','items',[])},{name:'AIPick',items:from('AIPick','items',a.hotTopics)}],now,state.modelReleases)+creatorHotMarkup(from('AIHOT','items',[]),'AIHOT',stamp('AIHOT',''),now)+creatorHotMarkup(from('AIPick','items',a.hotTopics),'AIPick',stamp('AIPick',a.fetchedAt),now)+'<p class="page-desc">原榜分别展示，不将两个平台的参与者或来源数相加；报道合集包含同一事件的多篇报道。热度不等于事实核实。</p>'+creatorCoverageMarkup(mode,term);}
 var batches=[{name:'AIHOT',items:competitorReadItems(state.aihot.items,from('AIHOT','items',[]))},{name:'AIPick',items:competitorReadItems((a.items||[]).concat(a.hotTopics||[]),from('AIPick','items',[]))}];
 if(mode==='competitors')batches=batches.concat([{name:'AIHOT 日报',items:competitorDigestItems(state.aihotDaily,now)},{name:'橘鸦早报',items:competitorDigestItems(state.juyaDaily,now)}],creatorStoryBatches(now));
 var rows=creatorRows(batches,now).filter(function(r){var x=r.item;return (cases||!/黑五|黑色星期五|折扣|优惠券|限时促销|black friday|discount|coupon/i.test(x.title))&&matches([x.title,x.source&&x.source.name].join(' '))&&(cases?innovationCreativeCase(x):mode==='competitors'?((!r.story&&function(){var lead=competitorOfficialXLead(x,state.social||{})||competitorOfficialXLead(x,state.social||{},1);return lead&&(!term||lead.brand===term)}())||(term?[term]:trackingBrands).some(function(b){return !r.story&&x.selected===false?competitorUnselectedLead(x,b,state.social||{}):creatorSubject(x.title,b)||creatorIntegrationTarget(x.title,b)||(!r.story&&creatorLaunchSignal(x.title,b))})):(creatorBrandMatch(x.title,mode,term)||mode==='vendors'&&!r.story&&(term?[term]:creatorBrands.vendors).some(function(b){return creatorLaunchSignal(x.title,b)})))});
 if(mode==='competitors')return competitorBriefPage(head,'<div class="tabs briefing-tabs" role="group" aria-label="简报来源">'+tabs+'</div>'+filters+'<div class="briefing-original-links"><button type="button" class="tab" data-creator-refresh '+(creatorBusy?'disabled':'')+'>'+(creatorBusy?'读取中…':term?'补充读取 '+esc(term)+' 近7天全部动态':'个人阅读 · 近7天双源精选')+'</button></div>',rows,now,term,toolbar.replace('<div class="tabs briefing-tabs" role="group" aria-label="简报来源">'+tabs+'</div>'+filters,''));
 var body=rows.map(function(r){var x=r.item,l=x.links||{};return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc([r.story?'讨论 '+overviewDateLabel(x.latestAt):x.publishedAt?overviewDateLabel(x.publishedAt):x.discoveredAt?'发现 '+overviewDateLabel(x.discoveredAt)+' · 发布日未知':'日期待确认',aihotCategoryName(x.category),r.providers.join(' / '),x.source&&x.source.name||''].filter(Boolean).join(' · '))+'</span><strong>'+esc(x.title)+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><div class="briefing-original-links">'+creatorLink(l.original,r.story?'代表帖':'原帖')+creatorLink(l.story,'报道合集')+creatorLink(l.aihot,'资讯条目')+'</div><p class="page-desc">相关报道 · 不自动确认为产品已上线或模型首发。</p></div></details></article>'}).join('');
 return head+toolbar+(cases?creativeDemandMarkup([{name:'AIHOT',items:competitorReadItems(state.aihot.items,from('AIHOT','items',[]))},{name:'AIPick',items:competitorReadItems(a.items,from('AIPick','items',[]))}],now)+creativeCampaignMarkup(now):'')+(mode==='vendors'?creatorPropagationMarkup(rows,state.modelReleases||[],verifiedCompetitorFacts(competitorBriefRows(state.appUpdates||{},rows,state.social||{},now)),now,term,'vendors')+curatedCreativeMarkup(now,term,rows):'')+'<section class="briefing-digest-section"><div class="section-head"><h2>'+esc(term|| (cases?'创作线索':mode==='competitors'?'竞品相关报道':'厂商相关报道'))+'</h2><span class="head-meta">'+rows.filter(function(r){return !r.story}).length+' 条原文去重'+(rows.some(function(r){return r.story})?' · '+rows.filter(function(r){return r.story}).length+' 个事件合集':'')+'</span></div><div class="briefing-list">'+(body||empty('当前快照无匹配报道，不代表没有更新。请按厂商打开上游或在本地查询。'))+'</div></section>'+(cases?'':creatorCoverageMarkup(mode,term))
}
function refreshCreatorIntel(){
 if(creatorBusy)return;
 var mode=state.briefingTab,term=(creatorBrands[mode]||[]).includes(creatorBrand)?creatorBrand:'',key=mode+'|'+term;
 creatorBusy=true;render();
 var task=isLocalAihot()?fetch('/__local/creator-intel?mode='+encodeURIComponent(mode)+'&term='+encodeURIComponent(term),{cache:'no-store'}).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json()}):readCreatorSources(mode,term);
 return task.then(async function(x){creatorPrivate[key]=x;var keys=Object.keys(creatorPrivate);while(keys.length>24)delete creatorPrivate[keys.shift()];if(mode==='competitors'&&term)await creatorExpandOneStory(x,term,Date.now())}).catch(function(e){var previous=creatorPrivate[key]||{};creatorPrivate[key]={sources:Object.assign({},previous.sources||{},{"个人阅读":{error:String(e.message||e)}})}}).then(function(){creatorBusy=false;render()})
}
function creatorApiUrl(name,mode,term){
 var host={'AIHOT':'https://aihot.news','AIPick':'https://aipick.news'}[name];
 if(!host||!['competitors','vendors','hot','cases'].includes(mode)||term&&!(creatorBrands[mode]||[]).includes(term))throw Error('未知查询');
 if(mode==='hot')return host+'/api/v1/hot-topics';
 var q=new URLSearchParams({mode:mode==='competitors'&&term?'all':'selected',window:'7d',by:'published',limit:'20'});
 if(term)q.set('q',term);
 else if(mode==='competitors'||mode==='vendors')q.set('category',mode==='competitors'?'ai-products':'ai-models');
 return host+'/api/v1/items?'+q.toString()
}
async function readCreatorSources(mode,term,request){
 var results={};request=request||fetch;
 for(var name of ['AIHOT','AIPick']){
  var url=creatorApiUrl(name,mode,term),now=Date.now(),cached=creatorLiveCache[url]||{},prior=cached.entry||{};
  if(now<(creatorLiveCooldown[name]||0)){results[name]=Object.assign({},prior,{error:'上游冷却中'});continue}
  if(cached.checkedAt&&now-cached.checkedAt<600000){results[name]=prior;continue}
  try{
   var headers={Accept:'application/json'};if(cached.etag)headers['If-None-Match']=cached.etag;
   var options={method:'GET',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',headers:headers};
   if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')options.signal=AbortSignal.timeout(15000);
   var response=await request(url,options);
   if(response.status===304&&prior.data){results[name]=prior;creatorLiveCache[url]=Object.assign({},cached,{checkedAt:now});continue}
   if(!response.ok){var retry=response.headers&&response.headers.get('Retry-After'),delay=Number(retry),absolute=Date.parse(retry||'');creatorLiveCooldown[name]=now+Math.max(response.status===429||response.status===403||response.status===503?3600000:600000,Number.isFinite(delay)?delay*1000:0,Number.isFinite(absolute)?absolute-now:0);throw Error('HTTP '+response.status)}
   var raw=await response.text();if(raw.length>2097152)throw Error('响应过大');var data=JSON.parse(raw);
   if(!data||!Array.isArray(data.items)||data.items.length>(mode==='hot'?10:20)||data.items.some(function(x){return !x||typeof x!=='object'||Array.isArray(x)}))throw Error('数据格式异常');
   var entry={data:data,observedAt:new Date(now).toISOString()};results[name]=entry;creatorLiveCache[url]={checkedAt:now,etag:response.headers&&response.headers.get('ETag')||'',entry:entry};
  }catch(err){if(!(creatorLiveCooldown[name]>now))creatorLiveCooldown[name]=now+600000;results[name]=Object.assign({},prior,{error:String(err.message||err)})}
 }
 var keys=Object.keys(creatorLiveCache).sort(function(a,b){return creatorLiveCache[a].checkedAt-creatorLiveCache[b].checkedAt});while(keys.length>48)delete creatorLiveCache[keys.shift()];
 return {mode:mode,term:term,sources:results}
}


function followWindowSelect(){var w=state.releaseWindow==='30'?'30':'14';return '<label class="compact-select">范围<select data-release-window aria-label="时间范围"><option value="14" '+(w==='14'?'selected':'')+'>近 14 天</option><option value="30" '+(w==='30'?'selected':'')+'>近 30 天</option></select></label>'}
function followKinds(text){return [['视频',/视频|video|镜头|运镜|分镜|seedance|kling|可灵|veo|pixverse|happywan|magi/i],['图片',/图片|图像|image|生图|seedream|banana|midjourney|flux/i],['音频',/音频|音效|配音|声音|语音|音乐|audio|voice|music|sfx|tts/i],['3D',/3D|白模|建模/i],['Agent',/agent|skill|mcp|cli|插件|智能体/i]].filter(function(p){return p[1].test(text)}).map(function(p){return p[0]})}
// Only titles the collector has no Chinese title for; the rest come from semanticTitleZh.
var followLiteral={'Skill is introduced':'推出 Skill 功能','Manual editing opened up across the project':'全项目可手动编辑','All-new four-panel workspace':'全新的四栏工作区','One-click migration for older projects':'旧项目可一键迁移'};
function followZh(e){
 var name=e.featureName||'',t=typeof productReadingSummary==='function'?productReadingSummary(e,state.models||[]):e.semanticSummaryZh||e.summaryZh||'';
 if(t&&!/^暂无可靠/.test(t))return t;
 if(followLiteral[name])return followLiteral[name];
 if(e.semanticTitleZh)return (e.claimType==='first-party-product-video'?'官方演示视频：':'')+e.semanticTitleZh;
 if(/[\u4e00-\u9fff]/.test(name))return '';
 if(e.claimType==='first-party-product-video'){var m=name.match(/(?:^|\|\s*)([A-Za-z0-9][A-Za-z0-9 .-]*?)\s+on\s+TapNow/);return '官方演示视频'+(m?'：演示 TapNow 上的 '+m[1].trim():'')+'。'}
 if(e.updateType==='model-integration'||e.updateType==='surface-observation')return '平台页面列出该项';
 return '';
}
function followEvents(app,release,days,now){
 var vendor={},seen={},rows=[];((app||{}).sources||[]).forEach(function(s){vendor[s.id]=s.vendor});
 var labels={'model-integration':'模型接入','product-release':'版本发布','product-improvement':'优化','surface-observation':'新入口','product-demo':'官方视频'};
 ((app||{}).events||[]).forEach(function(e){
  var dated=chinaDay(e.publisherCalendarDay||e.videoPublishedAt),day=dated||(/^new-/.test(e.kind||'')?chinaDay(e.observedAt):'');
  rows.push({brand:vendor[e.sourceId]||'',day:day,observed:!dated,name:e.featureName||'',t:e.semanticTitleZh,note:followZh(e),area:e.productArea||'',type:labels[e.updateType]||'功能更新',url:e.featureUrl||e.sourceUrl,at:e.publisherReleaseAt||e.videoPublishedAt});
 });
 // Entries found on competitors' own menus come last, so a reviewed record of the same thing wins.
 ((app||{}).reviewedObservations||[]).concat(app&&app===state.appUpdates&&state.siteEntries||[]).forEach(function(r){var dated=chinaDay(r.releaseDate||r.historicalEvidenceDate||r.publisherPublishedAt);rows.push({brand:r.brand||vendor[r.sourceId]||'',day:dated||chinaDay(r.observedOn),observed:!dated,name:r.title||r.featureName||'',note:r.note||'',packaged:!!r.packaging,area:r.productArea||'',type:r.kind||'功能更新',url:r.sourceUrl,told:r.announcementUrl})});
 // The launch video of something already described in a reviewed record is the same news.
 var told=rows.map(function(r){return r.told}).filter(Boolean);rows=rows.filter(function(r){return r.type!=='官方视频'||told.indexOf(r.url)<0});
 ((release||{}).platformIntegrations||[]).forEach(function(x){rows.push({brand:String(x.brand||'').replace(/（.*）$/,''),day:chinaDay(x.date),observed:true,name:x.modelName||'',note:x.summary||'',area:'',type:'模型接入',url:x.sourceUrl})});
 var nk=function(v){return String(v||'').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g,'')},kept=[];
 rows.filter(function(x){var key=x.brand+'|'+x.name.toLowerCase();if(!x.brand||!x.name||!x.day||calendarAge(x.day,now)<0||seen[key])return false;seen[key]=1;x.recent=withinDays(x.day,days,now);return true}).forEach(function(x){
  // Same brand, same day, one name inside the other (blog post + changelog entry): one item, richer text wins.
  // A menu entry is only its label, so it also joins a reviewed record that names it.
  var a=nk(x.name),d=kept.find(function(y){if(y.brand!==x.brand||y.day!==x.day)return false;var b=nk(y.name),entry=/^官网新入口：/.test(x.name)?nk(x.name.slice(6)):'';return entry.length>=4&&b.indexOf(entry)>=0||Math.min(a.length,b.length)>=8&&(a.indexOf(b)>=0||b.indexOf(a)>=0)});
  if(!d)return kept.push(x);if(!d.t)d.t=x.t;if((x.note||'').length>(d.note||'').length){d.note=x.note;d.url=x.url}if(!d.note)d.note=x.note});
 return kept.sort(function(a,b){return b.day.localeCompare(a.day)});
}
var briefNewsRe=/视频(?!号)|声音|立体声|环境音|图像|图片|生图|绘画|音频|音乐|歌曲|配音|音效|播客|动画|动漫|漫剧|短剧|影视|电影|剪辑|镜头|特效|3D|数字人|海报|(?:内容|AI|AIGC|视觉)\s?创作|创作(?:者|工具|平台)|可灵|海螺|即梦|\b(?:sound|tts|videos?|images?|audio|music|voice|films?|anime|seedance|seedream|kling|veo|sora|runway|hailuo|vidu|pixverse|midjourney|flux|banana|imagen|suno|eleven\w*|lyria|higgsfield|tapnow|libtv|oiioii|flova|happywan|magi)(?![a-z])/i;
// Security, safety audits, test scores and policy are about models but not something to create with;
// they only show folded under the launch they belong to.
var briefOffRe=/网络(?:安全|防御|攻击)|\bcyber|漏洞|木马|恶意|密码学|审计|监管|监控|对齐|作弊|失当|出口管制|调查|安全(?:评估|监督|事件|论证|测试)|评测|测评|基准|得分|benchmark|\barena\b|权重榜|编码榜|智能指数|系统卡|限流|额度|配额|\bRNA\b|医学|科学发现/i;
function briefCut(s,n){s=String(s||'').trim();return s.length>n?s.slice(0,n-1)+'…':s}
// One short plain-Chinese headline per competitor item; the long note stays behind a click.
function briefTitle(x){
 if(x.type==='官方视频'){var plain=function(s){return String(s||'').replace(/^(第\s*\d+\s*天|day\s*\d+)\s*/i,'').replace(/\p{Extended_Pictographic}|\uFE0F/gu,'').replace(/[！!]+$/,'').trim()};x=Object.assign({},x,{name:plain(x.name),t:plain(x.t)})}
 var z=/[\u4e00-\u9fff]/,n=x.name.replace(/^(Introducing|Meet)\s+/i,'').replace(/\s+on\s+[A-Z]\w*\b.*$/,'').replace(/\s+(and|&)\s+/g,' / '),s=((x.note||'').split(/[。；;]/)[0].split(/[，,]/).filter(function(c){return !/^在|时$/.test(c)})[0]||'').replace(/^用户(可以|可通过|可)?\s*/,'');
 // "X now does Y" is an upgrade of something already there, so it reads from its description instead.
 if(x.type==='模型接入'&&!/\bnow\b/i.test(n))return '接入 '+briefCut(n,36);
 return briefCut(String(x.t||(z.test(x.name)&&!/[A-Za-z]+ [A-Za-z]+ [A-Za-z]+/.test(x.name)?x.name:z.test(s)&&!/官方|官网|应用页|页面|列出|确认/.test(s)?s:n)).split(x.brand+' 上的 ').join('').replace(x.brand+' ','').replace(/^[×|:：·\s-]+/,'').replace(/[，,]?(新增)?以下(特性|功能|内容)[：:]?$/,''),40);
}
function briefKind(x,title){var s=title+' '+x.name+' '+x.area;return /工作室|studio|agent|智能体|skill|插件|画布|canvas|剪辑/i.test(s)?'工作室 / 智能体':/合作|伙伴|partner|营销|marketing|大赛|比赛|奖池|促销|折扣/i.test(s)?'合作 / 营销':followKinds(s).filter(function(k){return k!=='Agent'})[0]||'其他'}
// Juya issues of the last seven days, newest first; the daily file wins for its own day.
function juyaIssues(){
 var d=state.juyaDaily,seen={};
 return (d&&(d.items||[]).length?[d]:[]).concat(state.juyaWeek||[]).filter(function(x){var k=briefIssueDay(x);return !seen[k]&&(seen[k]=1)}).sort(function(a,b){return briefIssueDay(b).localeCompare(briefIssueDay(a))});
}
// An issue counts from 10:00 Beijing time on its own day, not from when it was fetched.
function juyaNews(){return [].concat.apply([],juyaIssues().map(function(j){var day=briefIssueDay(j),at=day?day+'T02:00:00Z':j.fetchedAt;return (j.items||[]).map(function(x){return Object.assign({},x,{publishedAt:at})})}))}
// How close a headline is to the reader's work: creative media and competitors, other models, then far-off topics.
function briefRank(title){return /3D ?打印/i.test(title)?1:briefNewsRe.test(title)||/语音|对口型/.test(title)?0:/网络安全|cyber|embedding|向量|基准|benchmark/i.test(title)?2:1}
// Creative models lead, language models follow; each part keeps its newest-first order.
function briefCreativeFirst(rows){return rows.filter(function(x){return x.category!=='llm'}).concat(rows.filter(function(x){return x.category==='llm'}))}
function juyaPicker(issues,day){return '<div class="filter-row" role="group" aria-label="橘鸦刊期">'+issues.map(function(x){var d=briefIssueDay(x);return '<button class="filter-chip '+(d===day?'active':'')+'" aria-pressed="'+(d===day)+'" data-juya-issue="'+d+'">'+d.slice(5)+' · '+x.items.length+' 条</button>'}).join('')+'</div>'}
// Juya headlines about a major vendor's new product; offers, quotas and trials stay out.
function juyaLaunch(x){return /^(要闻|产品应用)$/.test(x.category||'')&&/^(OpenAI|Google|Meta|Anthropic|Apple|Microsoft|微软|字节|腾讯|阿里|快手|剪映|百度|美团).{0,24}(推出|发布|上线|升级|改进|开放)/i.test(x.title)&&!/试点|活动|额度|用量|计费|测试|账号|报告/.test(x.title)}
function briefGram(s){var t=String(s).toLowerCase().replace(/[^a-z0-9.\u4e00-\u9fff]/g,''),g=new Set();for(var i=0;i<t.length-1;i++)g.add(t.substr(i,2));return g}
function followCard(x,meta){return '<article class="release-card"><div class="release-meta"><time>'+esc(x.day)+(x.observed?' 观察到':'')+'</time>'+meta+'</div><div class="release-main"><h3>'+esc(x.name)+'</h3>'+(x.note?'<p>'+esc(x.note)+'</p>':'')+'</div><div class="release-actions">'+(x.fit?'<p class="release-access">'+esc(x.fit)+'</p>':'')+(safeUrl(x.url)==='#'?'':'<a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.link||'官方原文')+' ↗</a>')+'</div></article>'}
function followSection(id,title,cards,emptyText){var first=cards.slice(0,8),rest=cards.slice(8);return '<section class="topic-section" id="'+id+'"><h2>'+esc(title)+' <small>'+cards.length+' 条</small></h2>'+(cards.length?'<div class="release-grid">'+first.join('')+'</div>'+(rest.length?'<details><summary>其余 '+rest.length+' 条</summary><div class="release-grid">'+rest.join('')+'</div></details>':''):empty(emptyText))+'</section>'}
var followBrands=['Higgsfield','LibTV','TapNow','OiiOii','Flova','Renoise','ChatCut','Descript','invideo','即梦','可灵','剪映','CapCut'];
// Which studios, agents and skill plazas a brand runs, checked by hand; its selectable models come from the live site menu.
function studioDirectory(brand){return ((state.appUpdates||{}).studioDirectory||[]).filter(function(x){return (!brand||x.brand===brand)&&matches([x.brand,x.name,x.what,x.group].join(' '))})}
function studioModels(brand){var v=[];((state.appUpdates||{}).sources||[]).forEach(function(s){if(s.vendor===brand)Object.values(s.entries||{}).forEach(function(e){if(/模型(目录|广场)/.test(e.productArea||'')&&e.visibleInLatestRead)v.push(e.featureName)})});return Array.from(new Set(v))}
function studioBlock(pick){return followBrands.filter(function(b){return pick==='all'||b===pick}).map(function(b){var d=studioDirectory(b),m=studioModels(b);if(!d.length)return '';
 var rows=d.map(function(x){return briefLi(0,x.group,x.name,x.url,'','<p>'+esc(x.what)+'</p><p>'+briefLink(x.url,'打开看看 ↗')+(x.login?' <small>登录后可见</small>':'')+'</p>')});
 return '<section class="topic-section brief-block"><h2>'+esc(b)+' 有哪些工作室 <small>'+esc(d[0].checkedOn.slice(5))+' 逐个看过，点开看能做什么</small></h2>'+briefList(rows,pick==='all'?4:20)+(m.length?'<p class="page-desc">官网列出的可选模型：'+esc(m.join('、'))+'</p>':'')+'</section>'}).join('')}
// Model-directory sightings of one brand read as one row; the model names sit behind a click.
// How a competitor packages a feature is worth reading; notes on other first sightings are only checking remarks.
function packagedNote(x){var n=x.packaged?x.note.replace(/日期为[^。]*。/g,''):'';return n?'<p>'+esc(n)+' '+briefLink(x.url,'原文 ↗')+'</p>':''}
function modelNames(v){return Array.from(new Set(v.map(function(x){return x.name})))}
function seenModels(v){var n=modelNames(v);return '官网列出 '+n.slice(0,3).join('、')+(n.length>3?' 等 '+n.length+' 个模型':'')}
// A source that silently stopped makes the page look quiet; say so instead.
function sourceAlertLine(){var r=(state.appUpdates||{}).sourceAlerts||[];return r.length?'<p class="page-desc source-alert">来源自检：'+esc(r.map(function(x){return x.name+'（'+chinaDay(x.lastSuccessAt).slice(5)+' 起）'}).join('、'))+' 一直没有更新成功，这部分可能不全。</p>':''}
function briefSeenRows(seen,lab){var rows=[],m={},d=function(x){return x.day.slice(5)+(lab?' 发现':'')};seen.forEach(function(x){if(x.type!=='模型接入'&&!/平台页面列出该项/.test(x.note)){var g=briefGram(briefTitle(x));return rows.some(function(r){var n=0,h=!r.v&&r.brand===x.brand&&briefGram(briefTitle(r));if(h)h.forEach(function(v){if(g.has(v))n++});return h&&n/Math.min(g.size,h.size)>.6})||rows.push(x)}if(!m[x.brand])rows.push(m[x.brand]={brand:x.brand,day:x.day,v:[]});m[x.brand].v.push(x)});
 return rows.map(function(r){var x=r.v&&r.v.length<2?r.v[0]:r;return x.v?briefLi(0,lab||x.brand,seenModels(x.v),x.v[0].url,d(x),'<p>'+esc(modelNames(x.v).join('、'))+'</p>'):briefLi(0,lab||x.brand,briefTitle(x),x.url,d(x),packagedNote(x))})}
function briefSeenBlock(seen,open){var r=briefSeenRows(seen);return r.length?'<details'+(open?' open':'')+' class="topic-section brief-block"><summary>官网上新看到的 <small>'+r.length+' 条 · 官方没写日期，这里是我们第一次看到的日期</small></summary><ul class="bl">'+r.join('')+'</ul></details>':''}
function briefLink(url,text){return safeUrl(url)==='#'?'<span>'+esc(text)+'</span>':'<a href="'+safeUrl(url)+'" target="_blank" rel="noopener noreferrer">'+esc(text)+'</a>'}
function packagingItems(days,t){var d=state.scenePackaging&&state.scenePackaging.items||[];return d.filter(function(x){return !x.baseline&&withinDays(x.day,days,t)})}
function packagingTraits(x){return [x.oneClick&&'一键开始',x.loop&&'每周循环',x.files&&'可下载技能 / 模板'].filter(Boolean)}
// What the page sells, what it runs on, and the steps it walks through.
function packagingNote(x){var tr=packagingTraits(x),tools=(x.tools||[]).length?x.tools:x.models;
 return '<p>'+esc([x.scenes.length?'面向 '+x.scenes.join('、'):'',tools.length?'用到 '+tools.join('、'):'',x.command?'一句命令启动：'+x.command:'',tr.join(' · ')].filter(Boolean).join('；'))+' '+briefLink(x.url,'原文 ↗')+'</p>'+((x.steps||[]).length?'<p>他们的步骤：'+esc(x.steps.join(' → '))+'</p>':'')}
function packagingRow(x,prev,label){return briefLi(prev&&x.day>=prev,label||x.brand,x.kind+'：'+x.title,x.url,x.day.slice(5)+(x.observed?' 发现':''),(x.summary?'<p>'+esc(x.summary)+'</p>':'')+packagingNote(x))}
// Workspaces a person recorded on a competitor's own site, in the same shape as collected guides.
function packagedSurfaces(days,t){return ((state.appUpdates||{}).reviewedObservations||[]).filter(function(r){return r.packaging&&withinDays(r.observedOn,days,t)}).map(function(r){return {brand:r.brand,kind:'工作室',title:r.title,url:r.sourceUrl,day:r.observedOn,observed:true,summary:r.note||'',scenes:r.packaging.scenes||[],models:r.packaging.models||[]}})}
// Scene chance: a competitor packaged a model for a scene; show the arena evidence and whether Renoise has an official move there.
function sceneChanceBlock(t){var mine=followEvents(state.appUpdates,state.modelReleaseData,30,t).filter(function(x){return x.brand==='Renoise'});
 var rows=packagingItems(14,t).concat(packagedSurfaces(14,t)).filter(function(x){return x.scenes.length&&matches(x.brand+' '+x.title+' '+x.scenes.join(' '))&&!filmBreakdown(x)}).sort(function(a,b){return b.day.localeCompare(a.day)}).map(function(x){
  var ev=[],m=x.models.filter(function(v){return sceneKey(x.title).includes(sceneKey(v).replace(/^muse/,''))})[0]||(x.kind==='工作室'?x.models[0]:''),tr=packagingTraits(x),r=mine.filter(function(y){return sceneOf(briefTitle(y)+' '+y.area).some(function(s){return x.scenes.includes(s)})});
  x.models.forEach(function(v){x.scenes.forEach(function(s){var p=modelScenePlaces(v,s);if(p.length)ev.push(v+'：'+p.join('、'))})});
  return briefLi(0,x.scenes[0],x.brand+(m?' 把 '+m+' 做成'+x.scenes.join('、')+'方案':'：'+x.title)+(tr.length?'（'+tr.join(' · ')+'）':''),x.url,x.day.slice(5)+(x.observed?' 发现':''),'<p>'+esc(x.kind+'：'+x.title)+'</p>'+packagingNote(x)+(ev.length?'<p>榜单依据：'+esc(ev.join('；'))+'</p>':'')+'<p>'+(r.length?'Renoise 近 30 天也有：'+esc(r.slice(0,2).map(function(y){return y.day.slice(5)+' '+briefTitle(y)}).join('；')):'Renoise 近 30 天没有这个场景的官方动作')+'</p>')});
 return rows.length?'<section class="topic-section brief-block"><h2>竞品把模型用在哪 <small>近 14 天，他们怎么把模型包装成自己的能力，点开看步骤</small><a class="text-link" href="./opportunities.html#pack">和 Renoise 对照 →</a></h2>'+briefList(rows,6)+'</section>':''}
// A film or game breakdown that is not about one model belongs in 值得细看 only.
function filmBreakdown(x){return x.kind!=='工作室'&&(state.essays||[]).some(function(e){return e.url===x.url})&&!x.models.some(function(v){return sceneKey(x.title).includes(sceneKey(v).replace(/^muse/,''))})}
// How others make things: ideas, film breakdowns and opened tools, apart from release news.
function essaysBlock(){var rows=(state.essays||[]).filter(function(x){return matches([x.brand,x.title,x.takeaway,x.topic].join(' '))});
 var body=['思路','作品拆解','开源'].map(function(k){var r=rows.filter(function(x){return x.kind===k});return r.length?'<h3 class="bk">'+k+' <small>'+r.length+'</small></h3>'+briefList(r.map(function(x){return briefLi(0,x.brand,x.title,x.url,x.day?x.day.slice(5):'','<p>'+esc(x.takeaway)+'</p><p>'+briefLink(x.url,'看原文 ↗')+'</p>')}),3):''}).join('');
 return body?'<section class="topic-section brief-block"><h2>值得细看 <small>别人怎么想、怎么做、开源了什么，点开看要点</small></h2>'+body+'</section>':''}
// Official accounts the user asked to follow: every thread worth a line, whatever the news filters say.
function followedRows(t,D){return (state.followed||[]).filter(function(x){return (D?chinaDay(x.publishedAt)===D:t-Date.parse(x.publishedAt)<6048e5)&&matches([x.account,x.handle,x.title,x.summary].join(' '))})}
function followedBlock(t,D){var prev=briefPrev(),rows=followedRows(t,D),names=Array.from(new Set(rows.map(function(x){return '@'+x.handle})));
 return rows.length?'<section class="topic-section brief-block"><h2>重点账号 <small>'+esc(names.join('、'))+' '+(D?D.slice(5):'近 7 天')+'，同一串帖子合成一行</small></h2>'+briefList(rows.map(function(x){var day=chinaDay(x.publishedAt),more=x.more||[];return briefLi(prev&&day>=prev,'@'+x.handle,x.title,x.url,day.slice(5)+(more.length?' · '+(more.length+1)+' 条帖子':''),'<p>'+esc(x.summary)+'</p><p>'+briefLink(x.url,'看原帖 ↗')+'</p>'+(more.length?'<ul>'+more.map(function(m){return '<li>'+briefLink(m.url,m.title)+'</li>'}).join('')+'</ul>':''))}),5)+'</section>':''}
// Search rows for competitor moves: [title, meta, extra words, url].
function searchFeatures(){var out=[];
 ((state.gap||{}).features||[]).forEach(function(f){f.competitors.forEach(function(c){out.push([f.name+'：'+c.brand,c.day+(c.observed?' 发现':'')+' · '+c.title,'竞品功能 '+f.name.split(' / ').map(function(p){return /工作室$/.test(f.name)?p.replace(/工作室$/,'')+'工作室':p}).join(' '),c.url])})});
 (((state.scenePackaging||{}).items)||[]).forEach(function(x){out.push([x.title,[x.brand,x.kind,x.day+(x.observed?' 发现':'')].join(' · '),[x.summary,x.originalTitle,x.scenes.join(' '),x.models.join(' '),(x.tools||[]).join(' '),(x.steps||[]).join(' ')].join(' '),x.url])});
 followEvents(state.appUpdates,state.modelReleaseData,3650,Date.now()).forEach(function(x){out.push([x.brand+' · '+briefTitle(x),[x.type,x.day+(x.observed?' 发现':'')].join(' · '),[x.name,x.note,x.area].join(' '),x.url])});
 studioDirectory().forEach(function(x){out.push([x.name,[x.brand,x.group].join(' · '),x.what+' 工作室 AI 功能',x.url])});
 (state.followed||[]).forEach(function(x){out.push([x.title,[x.account,'官方账号',chinaDay(x.publishedAt)].join(' · '),[x.summary,x.handle].concat((x.more||[]).map(function(m){return m.title})).join(' '),x.url])});
 (state.essays||[]).forEach(function(x){out.push([x.title,[x.brand,x.kind,x.day].filter(Boolean).join(' · '),[x.takeaway,x.originalTitle,x.topic,'值得细看'].join(' '),x.url])});
 return out}
function briefLi(fresh,label,title,url,extra,detail){var h=(fresh?'<span class="pill blue">新</span>':'')+'<b>'+esc(label)+'</b>',e=extra?'<small>'+esc(extra)+'</small>':'';return '<li>'+(detail?'<details><summary>'+h+'<span>'+esc(title)+'</span>'+e+'</summary>'+detail+'</details>':h+briefLink(url,title)+e)+'</li>'}
// A video that announces a product (not a model demo) is news by itself.
function launchVideo(x){var s=x.name+' '+(x.t||'');return /上线|来了|推出|\b(is here|is live|introducing|now available|launch(es|ed)?)\b/i.test(s)&&!briefModels(s).length}
// One row per thing a competitor did: demo videos of one brand fold into one row, as do same-day updates of one product area.
function briefItems(c){
 var items=[],demo={},ov=function(a,b){a=briefGram(a);b=briefGram(b);var n=0;a.forEach(function(v){if(b.has(v))n++});return n/Math.min(a.size,b.size)>.8};
 c.forEach(function(x){
  if(x.type==='官方视频'&&!launchVideo(x)){if(!demo[x.brand])items.push(demo[x.brand]={brand:x.brand,day:x.day,v:[]});return demo[x.brand].v.push(x)}
  var title=briefTitle(x),area=/[\u4e00-\u9fff]/.test(x.area)&&x.type!=='模型接入'&&!/官方/.test(x.area)?x.area:'',d=items.find(function(y){return y.x&&y.brand===x.brand&&y.day===x.day&&(area&&y.area===area||ov(y.title,title))});
  if(!d)return items.push({brand:x.brand,day:x.day,title:title,x:x,area:area,more:[]});if(area&&d.area===area&&!ov(d.title,title))return d.more.push(x);if(title.length>d.title.length)d.title=title;if((x.note||'').length>(d.x.note||'').length)d.x=x});
 return items;
}
function briefGroup(y){return y.v?'视频':y.more.length?briefKind({name:'',area:''},y.area):briefKind(y.x,y.title)}
function briefRow(y,prev,label){var fresh=prev&&y.day>=prev,d=y.day.slice(5);label=label||y.brand;
 if(y.v){var ms=[];y.v.forEach(function(v){briefModels(v.name+' '+(v.t||'')).forEach(function(m){if(ms.indexOf(m[1])<0)ms.push(m[1])})});return briefLi(fresh,label,'发了 '+y.v.length+' 条演示视频'+(ms.length?'：'+ms.slice(0,4).join('、')+(ms.length>4?' 等':''):''),y.v[0].url,d,'<ul>'+y.v.map(function(v){return '<li>'+briefLink(v.url,briefCut((v.note||v.name).replace(/^官方演示视频：/,''),48))+'</li>'}).join('')+'</ul>')}
 if(y.more.length)return briefLi(fresh,label,y.area+' · '+(y.more.length+1)+' 项更新',y.x.url,d,'<ul>'+[y.x].concat(y.more).map(function(v){return '<li>'+briefLink(v.url,briefTitle(v))+'</li>'}).join('')+'</ul>');
 var x=y.x,note=/^平台日志确认接入|平台页面列出该项/.test(x.note)||x.note===y.title?'':x.note;return briefLi(fresh,label,y.title,x.url,d,note?'<p>'+esc(note)+' '+briefLink(x.url,'原文 ↗')+'</p>':'')}
var followWatch={video:/\bkling|可灵|seedance|hailuo|海螺|vidu|pixverse|wan|magi|veo|muse|grok|lip ?sync|starlight|hyperion|\bastra/i,image:/seedream|seededit|midjourney|niji|gpt|nano banana|imagen|muse/i,audio:/seed|minimax|mureka|eleven|suno|\budio|lyria|gemini|gpt|mirelo|muse|voxtral|zonos/i,'3d':/martel/i,llm:/gpt|claude|gemini|deepseek|kimi|minimax|grok/i};
function freshRows(days,now){
 var groups=[['video','视频'],['image','图片'],['audio','音频'],['3d','3D'],['llm','大语言模型']],watch=function(x,n){return groups.some(function(g){return (x?categoryFilter(x,g[0]):n.k.includes(g[1]))&&followWatch[g[0]].test(x?x.modelName:n.t)})};
 var rows=(state.modelReleases||[]).concat(((state.modelReleaseData||{}).verifiedStages||[]).map(function(x){return Object.assign({publishedAt:x.stageDate},x)})).filter(function(x){return x.modelName&&watch(x)&&withinDays(x.publishedAt,days,now)&&matches(x.modelName+' '+x.vendor+' '+x.summary)}).sort(function(a,b){return String(b.publishedAt).localeCompare(String(a.publishedAt))});
 // Creative launches from the news by makers outside the watch list, already checked on the maker's own page.
 rows=rows.concat(((state.modelReleaseData||{}).newsLaunches||[]).filter(function(x){return withinDays(x.publishedAt,days,now)&&matches(x.modelName+' '+x.vendor+' '+x.summary)})).sort(function(a,b){return String(b.publishedAt).localeCompare(String(a.publishedAt))});
 // Versions an official place already shows while the maker's release is not in the library yet.
 rows=rows.concat(((state.launchFilms||{}).sightings||[]).filter(function(x){return withinDays(x.day,days,now)&&matches(x.modelName+' '+x.vendor)&&!(state.modelReleases||[]).concat((state.modelReleaseData||{}).verifiedStages||[]).some(function(y){return y.modelVersionId===x.modelVersionId||y.modelName===x.modelName})}).map(function(x){var b=x.sources.map(function(s){return s.brand});return {modelName:x.modelName,modelVersionId:x.modelVersionId,vendor:x.vendor,category:x.category,publishedAt:x.day,stage:'sighted',summary:b.slice(0,4).join('、')+(b.length>4?' 等 '+b.length+' 家':'')+' 官方已出现这个新型号',url:x.sources[0].url}})).sort(function(a,b){return String(b.publishedAt).localeCompare(String(a.publishedAt))});
 // Announced, then opened: one model, shown at its opening.
 rows=rows.filter(function(x){return x.stage!=='announcement'||!rows.some(function(y){return y!==x&&y.modelName===x.modelName&&y.stage!=='announcement'})});
 var also={};rows=rows.filter(function(x){var b=rows.find(function(y){return y.vendor==x.vendor&&chinaDay(y.publishedAt)==chinaDay(x.publishedAt)&&!x.modelName.indexOf(y.modelName)&&/^[ -]/.test(x.modelName.slice(y.modelName.length))});if(b)(also[b.modelName]=also[b.modelName]||[]).push(x.modelName);return !b});
 return {rows:rows,also:also,watch:watch,groups:groups};
}
function modelFollowPage(now){
 var films={};launchFilmGroups(90,now||Date.now()).forEach(function(g){films[g.model]=g});
 var days=state.releaseWindow==='30'?30:14,strength={};if(typeof overviewStrengths==='function')overviewStrengths().forEach(function(r){strength[r[0]]=r});
 var f=freshRows(days,now),rows=f.rows,also=f.also,watch=f.watch,groups=f.groups;
 var card=function(x){var s=strength[x.modelName],g=x.strength;if(!s&&g&&g.tags)s=[x.modelName,g.tags,x.summary,g.bestFor.replace(/^适合[：:]?/,''),x.url,'官方发布'];return followCard({day:chinaDay(x.publishedAt),name:[x.modelName].concat(also[x.modelName]||[]).join(' / '),note:s?s[2]:x.summary,fit:s&&s[3]?'适合：'+s[3]:x.access,url:s?s[4]:x.url,link:s?s[5]:x.stage==='sighted'?'最早出现处':'官方发布'},'<small class="release-vendor">'+esc(x.vendor||'')+'</small>'+(x.stage?'<span class="pill">'+esc(releaseStageLabel(x.stage))+'</span>':'')+(s?s[1].map(function(t){return '<span class="pill blue">'+esc(t)+'</span>'}).join(''):'')+(films[x.modelName]?'<button type="button" class="text-link" data-view="practice" data-practice-films="'+esc(filmCategories[x.category]||'视频')+'">宣传片 '+films[x.modelName].rows.length+' 条 →</button>':''))};
 var cat=groups.some(function(g){return g[0]===state.releaseCategory})?state.releaseCategory:'all';
 var nav='<div class="tabs" role="group" aria-label="模型类别">'+[['all','全部 '+rows.length]].concat(groups.map(function(g){return [g[0],g[1]+' '+rows.filter(function(x){return categoryFilter(x,g[0])}).length]})).map(function(t){return '<button type="button" class="tab '+(cat===t[0]?'active':'')+'" aria-pressed="'+(cat===t[0])+'" data-release-cat="'+t[0]+'">'+t[1]+'</button>'}).join('')+'</div>';
 var t=now||Date.now(),label=(groups.find(function(g){return g[0]===cat})||[])[1];

 var body=groups.filter(function(g){return cat==='all'||g[0]===cat}).map(function(g){return followSection('fresh-'+g[0],g[1],rows.filter(function(x){return categoryFilter(x,g[0])}).map(card),'近 '+days+' 天没有'+g[1]+'模型发布')}).join('');
 return pageHead('模型上新','新模型擅长什么，能拿来做什么 demo','<span>共 '+rows.length+' 个 · 关注的厂商，加上资讯报过、官网能查到的创作类新模型</span>')+followWindowSelect()+nav+body+'<p class="page-desc"><a href="./opportunities.html">这些新模型谁已经接了、Renoise 有没有 ↗</a></p><p class="page-desc">玩法与提示词文档见 <button type="button" class="text-link" data-view="practice">案例与教程</button>；全部型号见 <button type="button" class="text-link" data-view="models">模型库</button>。</p>';
}
