function releaseStageLabel(stage){return ({announcement:'已官宣',preview:'预览','api-availability':'服务上线'})[stage]||(stage?'已核实动态':'正式发布')}
function releaseStageAccess(row){return row.access||({announcement:'官方已宣布 · 开放范围未确认',preview:'官方预览 · 非首发日期','api-availability':'官方模型服务上线 · 非首发日期'})[row.stage]||''}
// Recent releases and shared release event presentation. Canonical model facts remain in site/data.
// Presentation-only event layer. Canonical version IDs and dates remain intact.
// Reviewed batch rules are narrow: exact family, date and explicit member names.
var RELEASE_BATCHES=[
 {family:'happywan',day:'2026-12-07',title:'HappyWan / HappyWan Prime',names:['HappyWan','HappyWan Prime'],source:'https://help.aliyun.com/zh/model-studio/newly-released-models',summary:'百炼同批上架标准版与优速版。标准版面向多参考有声视频；Prime 的能力与标准版对齐，任务完成更快。'},
 {family:'eleven-scribe',day:'2026-11-09',title:'Scribe v3 系列',names:['Scribe v3','Scribe v3 Live'],summary:'录音转写和实时语音识别两种型号同批上线；保留各自证据。'},
 {family:'tencent-hy-mt',day:'2026-11-24',title:'Hy-MT3 系列',names:['Hy-MT3-1.8B','Hy-MT3-7B','Hy-MT3-30B-A3B'],summary:'第三代多语言翻译模型，包含三个参数版本。'},
 {family:'ovhcloud-olala',day:'2026-11-19',title:'Olala v1.0 系列',names:['Olala-v1.0-translate','Olala-v1.0-summarise','Olala-v1.0-mini-7A1B-base','Olala-v1.0-mini-7A1B-SFT','Olala-v1.0-mini-7A1B'],summary:'同批模型目录中的翻译、摘要与基础 / 微调检查点。'},
 {family:'gpt',day:'2026-11-17',title:'GPT-6.2 Astra / Sol',names:['GPT-6.2 Astra','GPT-6.2 Sol']},
 {family:'claude',day:'2026-11-09',title:'Claude Fable / Mythos 5.2',names:['Claude Fable 5.2','Claude Mythos 5.2']},
 {family:'mai-image',day:'2026-11-17',title:'MAI Image 2.7 系列',names:['MAI Image 2.7','MAI Image 2.7 Flash']},
 {family:'mai-code',day:'2026-11-17',title:'MAI Code 2 系列',names:['MAI Code 2','MAI Code 2 Flash']},
 {family:'gpt-image',day:'2026-11-04',title:'GPT-Image-2.6 系列',names:['GPT-Image-2.6 Flare','GPT-Image-2.6 Sunburst']}
];
function releasePriority(vendor){
 var v=String(vendor||'').toLowerCase();
 if(/^(openai|anthropic|google)(?:$|[\s/])/.test(v))return 0;
 if(/deepseek|阿里|alibaba|智谱|z\.ai|月之暗面|kimi|minimax|字节|bytedance|腾讯|tencent|^xai\b|^meta\b/.test(v))return 1;
 return 2
}
function releaseCategoryOrder(c){var i=['video','image','llm','music','tts','audio'].indexOf(c);return i<0?99:i}
function releaseEvents(rows,order){
 var groups=new Map();
 (rows||[]).forEach(function(x,i){
  var day=chinaDay(x.publishedAt),batch=RELEASE_BATCHES.find(function(b){return b.family===x.modelFamilyId&&b.day===day&&b.names.includes(x.modelName)&&(!b.source||(x.url===b.source&&x.verifiedAt))});
  // Exact shared official announcement may group same-family, same-day releases.
  // Model cards, undated rows and general release-note URLs are not inferred to be a batch.
  var shared=x.evidenceType==='official-release'&&x.url&&/\/(?:blog|news|index)\/[^/?#]+/.test(x.url)&&!/(?:release-notes|changelog)/i.test(x.url);
  var key=batch?'reviewed:'+batch.family+':'+batch.day:shared&&day&&x.modelFamilyId?'announcement:'+x.modelFamilyId+':'+day+':'+x.url:'version:'+(x.id||i);
  if(!groups.has(key))groups.set(key,{key:key,batch:batch,versions:[]});
  groups.get(key).versions.push(x)
 });
 return Array.from(groups.values()).map(function(g){
  var versions=g.versions.slice().sort(function(a,b){return String(a.modelName||'').localeCompare(String(b.modelName||''),'en',{numeric:true})}),first=versions[0];
  return Object.assign({},first,{eventKey:g.key,versions:versions,modelName:g.batch&&versions.length>1?g.batch.title:versions.map(function(v){return v.modelName}).join(' / '),summary:g.batch&&versions.length>1&&g.batch.summary?g.batch.summary:versions.length>1?'同一发布批次，具体能力、许可和开放状态见各型号。':first.summary,priority:releasePriority(first.vendor)})
 }).sort(function(a,b){
  var time=String(b.publishedAt||'').localeCompare(String(a.publishedAt||''));
  if(order==='date')return time||String(a.modelName).localeCompare(String(b.modelName));
  return releaseCategoryOrder(a.category)-releaseCategoryOrder(b.category)||(a.category==='llm'?a.priority-b.priority:0)||time||String(a.modelName).localeCompare(String(b.modelName))
 })
}
// Shared target policy for overview, verified release events and service stages.
// Never infer a version from the first member of a multi-version announcement.
function releaseDetailTarget(event){
 var family=routeId(event.modelFamilyId),versions=Array.isArray(event.versions)?event.versions:[event];
 if(!family||!versions.length||versions.some(function(v){return v.modelFamilyId!==family}))return null;
 var version=versions.length===1?routeId(versions[0].modelVersionId):null;
 if(versions.length===1&&!version)return null;
 return {family:family,version:version};
}
function releaseDetailAttrs(target){
 return ' data-model-open="'+esc(target.family)+'"'+(target.version?' data-model-version="'+esc(target.version)+'"':'');
}
function releaseEventMatches(x){return matches([x.vendor,x.modelName,x.summary].concat(x.versions.map(function(v){return [v.modelName,v.summary].join(' ')})).join(' '))}
function timelinePage(){return recentReleasesPage()}
function modelSourceHealth(){
 var status=state.modelMonitorStatus;
 if(!status||!Array.isArray(status.sources))return '<p class="page-desc">官方信源检查状态暂不可用。</p>';
 var age=(Date.now()-Date.parse(modelSuccessStamp(status)))/3600000,stale=!Number.isFinite(age)||age<0||age>2;
 var dateTime=function(v){var d=new Date(v);return v&&!isNaN(d)?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(d):'未记录'};
 var rows=status.sources.map(function(s){var failed=!!s.error,zero=!failed&&(s.resultStatus==='zero-match'||s.itemCount===0);return '<div class="source-health-row"><a href="'+safeUrl(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.name)+' ↗</a><span class="pill">'+(failed?'采集异常':zero?'零匹配 · 待查':'已匹配')+'</span><span>'+esc(failed?s.error:zero?'未匹配到条目':s.itemCount+' 条匹配')+'</span><span>最近成功 '+esc(dateTime(s.lastSuccessAt))+'</span></div>'}).join('');
 var zero=status.sources.filter(function(s){return !s.error&&(s.resultStatus==='zero-match'||s.itemCount===0)}).length;
 var cov=status.effectiveCoverage||{},rec=state.releaseRecall||{},sample=rec.activeWindow||{},recovery=rec.recoverySummary||{};
 var quality='<p class="page-desc">'+(Number.isFinite(cov.matchedFamilies)?'本轮实际匹配 '+esc(cov.matchedFamilies)+' / '+esc((status.coverage||{}).catalogFamilies||'—')+' 个家族；近30天有日期候选 '+esc(cov.recentDatedFamilies||0)+' 个家族。':'')+(sample.events?' 独立抽样 '+esc(sample.events)+' 个发布事件：当次准确抓取 '+esc(sample.currentDated||0)+' 个，累计正确发现（含原文补查） '+esc(Number.isFinite(sample.endToEndDated)?sample.endToEndDated:sample.retainedDated||0)+' 个；不代表全量召回率。':'')+(Number.isFinite(recovery.uniqueOfficialUrls)?' 辅助原文补查：'+esc(recovery.uniqueOfficialUrls)+' 个链接，'+esc(recovery.articleDateVerified||0)+' 个文章日期已核对，'+esc(recovery.unresolved||0)+' 个未解决。':'')+'</p>';
 return '<details class="source-health"><summary>官方信源 · '+(stale?'成功读取已延迟':'检查时间 '+esc(dateTime(status.checkedAt)))+' · '+Number(status.failedSources||0)+' 异常 · '+zero+' 零匹配</summary><p>匹配状态不代表发布事实已经核实；零匹配需检查信源或解析器。'+(status.coverage?' 当前配置覆盖 '+status.coverage.configuredFamilies+' / '+status.coverage.catalogFamilies+' 个目录家族。':'')+(typeof status.newRecentDated==='number'?' 本轮首次登记：近30天有日期 '+status.newRecentDated+' 条，历史 '+status.newHistorical+' 条，日期未知 '+status.newUndated+' 条。':'')+'</p>'+quality+rows+'</details>';
}
function intelligenceMethodMarkup(){
 return '<details class="source-health"><summary>资讯发布与验收规则</summary><p>看原文核对型号、官方日期和开放范围。官宣、预览、正式发布、API 开放与平台接入分开。</p><p>近 3 天优先，四类独立抽查。只发布已核实的动态；采集时间不是发布日期，榜单观察也不是上新。</p><p>上线后复核公开数据与实际页面。<a href="https://github.com/Ai-luren/AI-Creator-Radar/blob/main/docs/intelligence-methodology.md">30 天复盘与完整方法 ↗</a></p></details>';
}
function recentReleasesPage(){
 if(!['confirmed','apps'].includes(state.releaseMode))state.releaseMode='confirmed';if(!['7','30'].includes(String(state.releaseWindow)))state.releaseWindow='7';if(state.releaseCategory==='tts')state.releaseCategory='speech';
 var windowDays=Number(state.releaseWindow)||7,now=new Date();var allRows=(state.modelReleases||[]).filter(function(x){return releaseCategoryOrder(x.category)<99&&withinDays(x.publishedAt,windowDays,now)});
 var allEvents=releaseEvents(allRows,state.releaseSort),releases=allEvents.filter(function(x){return categoryFilter(x,state.releaseCategory)&&releaseEventMatches(x)}),allStages=((state.modelReleaseData||{}).verifiedStages||[]).filter(function(x){return withinDays(x.stageDate,windowDays,now)}),stages=allStages.filter(function(x){return categoryFilter(x,state.releaseCategory)&&matches([x.modelName,x.vendor,x.summary].join(' '))});
 var names=Array.from(new Set(releases.map(function(x){return x.vendor}))),versionCount=releases.reduce(function(n,x){return n+x.versions.length},0);
 var brands=state.social.brands||[],brandById={};brands.forEach(function(b){brandById[b.id]=b});
 var promos=(state.social.posts||[]).filter(function(x){var brand=brandById[x.brandId]||{},valid=x.type==='模型发布'&&publishedSocialPost(x)&&withinDays(x.sortKey||x.publishedLabel,windowDays,now)&&(state.releaseCategory==='all'||!x.category||categoryFilter(x,state.releaseCategory))&&matches([x.brand,brand.name,brand.company,brand.category,x.platform,x.title,x.type].join(' '));return valid}).sort(function(a,b){return String(b.sortKey||b.publishedLabel||'').localeCompare(String(a.sortKey||a.publishedLabel||''))});
 var promoMatches=function(post,model){var relation=String(post.relatedModelId||'').toLowerCase().replace(/[^a-z0-9]/g,''),modelName=String(model.modelName||'').toLowerCase().replace(/[^a-z0-9]/g,'');return (post.relatedModelName&&post.relatedModelName===model.modelName)||(relation&&modelName.indexOf(relation)>=0)};
 function releaseRow(x,linked){
  var stamp=date(x.publishedAt),source=safeUrl(x.url)!=='#'?'<a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.sourceName||'官方原文')+' ↗</a>':'';
  var target=releaseDetailTarget(x);
  var model=target?'<button type="button" class="text-link release-model-link"'+releaseDetailAttrs(target)+'>'+ (target.version?'查看模型版本':'查看模型家族')+' →</button>':'';
  var versions=x.versions&&x.versions.length>1?'<details class="release-version-details"><summary>'+x.versions.length+' 个型号 · 展开版本与证据</summary>'+x.versions.map(function(v){return '<div class="release-version-entry"><strong>'+esc(v.modelName)+'</strong><p>'+esc(modelReadingSummary(v,state.models))+'</p><small>'+esc(v.access||'')+'</small> <a href="'+safeUrl(v.url)+'" target="_blank" rel="noopener noreferrer">官方证据 ↗</a> '+(releaseDetailTarget(v)?'<button type="button" class="text-link"'+releaseDetailAttrs(releaseDetailTarget(v))+'>型号详情 →</button>':'')+'</div>'}).join('')+'</details>':'';
  var demos=(linked||[]).map(function(post){return '<a href="'+safeUrl(post.url)+'" target="_blank" rel="noopener noreferrer">'+esc(post.platform)+' 官方演示 ↗</a>'+modelMentionLinks(post)}).join('');
  return '<article class="release-card"><div class="release-meta"><time>'+esc(stamp)+'</time><small class="release-vendor">'+esc(x.vendor||'')+'</small><span class="pill blue">'+esc(x.audioSubtype||categoryName(x.category))+'</span><span class="pill">'+esc(releaseStageLabel(x.stage))+'</span></div><div class="release-main"><h3>'+esc(x.modelName)+'</h3><p>'+esc(modelReadingSummary(x,state.models))+'</p>'+versions+(demos?'<div class="launch-links">'+demos+'</div>':'')+'</div><div class="release-actions">'+((!x.versions||x.versions.length===1)&&x.access?'<p class="release-access">'+esc(x.access)+'</p>':'')+source+model+'</div></article>';
 }
 var sections=new Map();releases.forEach(function(x){var key=state.releaseSort==='date'?'按发布日期':categoryName(x.category)+(x.category==='llm'?[' · 核心关注',' · 重点关注',' · 其他厂商'][x.priority]:'');if(!sections.has(key))sections.set(key,[]);sections.get(key).push(x)});
 var companyHtml=Array.from(sections.entries()).map(function(entry){return '<section class="release-company"><div class="release-company-head"><h2>'+esc(entry[0])+'</h2><span>'+entry[1].length+' 次发布</span></div><div class="release-grid">'+entry[1].map(function(x){return releaseRow(x,promos.filter(function(post){return x.versions.some(function(v){return promoMatches(post,v)})}))}).join('')+'</div></section>'}).join('');
 var releaseCategories=[['all','全部']].concat(MODEL_TABS),tabs=modelCategoryControls(state.releaseCategory,'data-release-cat',true),audioTabs=audioCategoryControls(state.releaseCategory,'data-release-cat'),categorySelect='<label class="compact-select release-category-select">类别<select data-release-category-select aria-label="模型类别">'+releaseCategories.map(function(x){return '<option value="'+x[0]+'"'+(categoryParent(state.releaseCategory)===x[0]?' selected':'')+'>'+x[1]+'</option>'}).join('')+'</select></label>';
 var unlinkedPromos=promos.filter(function(post){return !releases.some(function(model){return model.versions.some(function(v){return promoMatches(post,v)})})});
 var promoRows=unlinkedPromos.map(function(x){var brand=brandById[x.brandId]||{},kind=brand.category==='模型聚合平台'?'模型聚合平台宣传':'模型厂商宣传';return '<article class="promo-row"><time class="promo-date">'+esc(x.sortKey||x.publishedLabel||'')+'</time><div><div class="launch-meta"><span class="pill blue">'+esc(x.brand||brand.name||'官方账号')+'</span><span class="pill">'+esc(x.platform)+'</span><span class="pill">'+kind+'</span></div><h3>'+esc(x.title)+'</h3><p>'+esc(x.type||'官方宣传')+'</p><div class="launch-links"><a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">打开原帖 / 原视频 ↗</a></div></div></article>'}).join('');
 var stamp=state.modelReleaseData&&state.modelReleaseData.updatedAt?date(state.modelReleaseData.updatedAt):'暂无生成时间';
 var modes=[['confirmed','模型动态'],['apps','产品更新']].map(function(x){return '<button class="tab '+(state.releaseMode===x[0]?'active':'')+'" aria-pressed="'+(state.releaseMode===x[0])+'" data-release-mode="'+x[0]+'">'+x[1]+'</button>'}).join('');
 var sort='<label class="compact-select">排序<select data-release-sort-select aria-label="发布排序"><option value="priority" '+(state.releaseSort==='priority'?'selected':'')+'>创作优先</option><option value="date" '+(state.releaseSort==='date'?'selected':'')+'>时间倒序</option></select></label><label class="compact-select">范围<select data-release-window aria-label="发布日期范围"><option value="7" '+(state.releaseWindow==='7'?'selected':'')+'>近 7 天</option><option value="30" '+(state.releaseWindow==='30'?'selected':'')+'>近 30 天</option></select></label>';
 var stageHtml=stages.length?'<section class="launch-section"><div class="section-head"><div><h2>已核实模型阶段</h2><p>官宣、预览与服务上线不计入正式首发次数。</p></div><span class="head-meta">'+stages.length+' 条</span></div><div class="release-grid">'+stages.map(function(x){return releaseRow(Object.assign({},x,{publishedAt:x.stageDate,access:releaseStageAccess(x)}),[])}).join('')+'</div></section>':'';
 var audioEmpty='最近 '+windowDays+' 天没有符合当前筛选的已核实模型动态。';
 if(state.releaseMode==='apps'){
  var app=state.appUpdates||{},sources=app.sources||[],manual=(app.reviewedObservations||[]).filter(function(x){return !reviewedProductHistoryClaim(x)&&!productCapabilityClaim(x)&&withinDays(x.observedOn,windowDays,now)&&matches([x.title,x.modelName,x.note].join(' '))}).sort(function(a,b){return String(b.observedOn).localeCompare(String(a.observedOn))}),allAppEvents=(app.events||[]).filter(function(x){return x.claimType!=='first-party-product-milestone'&&x.claimType!=='external-product-report'&&matches([x.modelName,x.featureName,x.storeVersion,x.sourceId,productReadingSummary(x,state.models)].join(' '))});
  function appPublishedDay(x){return chinaDay(productDatedEvent(x)?x.publisherCalendarDay:x.claimType==='first-party-store-version'?x.storeVersionReleasedAt:null)}
  var events=allAppEvents.filter(function(x){return withinDays(appPublishedDay(x),windowDays,now)}).sort(function(a,b){return appPublishedDay(b).localeCompare(appPublishedDay(a))||String(a.featureName||a.storeVersion||'').localeCompare(String(b.featureName||b.storeVersion||''))});
  var undated=allAppEvents.filter(function(x){return !appPublishedDay(x)&&withinDays(x.observedAt,windowDays,now)}).sort(function(a,b){return String(b.observedAt).localeCompare(String(a.observedAt))});
  var appRange='<label class="compact-select">范围<select data-release-window aria-label="产品更新日期范围"><option value="7" '+(state.releaseWindow==='7'?'selected':'')+'>近 7 天</option><option value="30" '+(state.releaseWindow==='30'?'selected':'')+'>近 30 天</option></select></label>';
  var sourcesHtml=sources.map(function(s){var links=(s.links||[]).map(function(l){return '<div class="launch-links"><a href="'+safeUrl(l.url)+'" target="_blank" rel="noopener noreferrer">'+esc(l.kind)+' ↗</a><small>'+esc(l.access||'')+'</small></div>'}).join('');return '<article class="release-card"><div class="release-meta"><span class="pill">'+esc(s.status==='observed'?'页面已读取':s.status==='probe-unavailable'?'采集异常':'尚未探测')+'</span></div><div class="release-main"><h3>'+esc(s.name)+'</h3><p>最近成功：'+esc(s.lastSuccessAt?date(s.lastSuccessAt):'未记录')+'</p>'+(s.error?'<p>'+esc(s.error)+'</p>':'')+links+'</div><div class="release-actions"><a href="'+safeUrl(s.url)+'" target="_blank" rel="noopener noreferrer">官方产品入口 ↗</a></div></article>'}).join('');
  var manualHtml=manual.map(function(x){return '<article class="release-card"><div class="release-meta"><time>'+esc(x.observedOn)+'</time><span class="pill">'+esc(x.kind)+'</span></div><div class="release-main"><h3>'+esc((x.brand||((sources.find(function(s){return s.id===x.sourceId})||{}).vendor==='字节跳动'?'即梦 AI':(sources.find(function(s){return s.id===x.sourceId})||{}).vendor)||'产品未确认')+' · '+x.title)+'</h3><p>'+esc(x.note)+'</p><small>'+esc(x.observationMethod)+'</small></div><div class="release-actions"><a href="'+safeUrl(x.sourceUrl)+'" target="_blank" rel="noopener noreferrer">官方页面 ↗</a></div></article>'}).join('');
  function appEventRow(x){var published=appPublishedDay(x),source=sources.find(function(s){return s.id===x.sourceId})||{},product=source.vendor==='字节跳动'?'即梦 AI':source.vendor||source.name||'产品未确认';return '<article class="release-card"><div class="release-meta"><time>'+esc(published||date(x.observedAt))+'</time><span class="pill">'+(published?(x.claimType==='first-party-store-version'?'应用版本':'官方更新'):'观察时间 · 非发布日期')+'</span></div><div class="release-main"><h3>'+esc(product+' · '+(x.storeVersion?'iOS '+x.storeVersion:productReadingTitle(x.featureName||x.modelName)))+'</h3><p>'+esc(productReadingSummary(x,state.models))+'</p><small>'+esc(x.storeVersion?'中国区 App Store 应用版本日期 '+date(x.storeVersionReleasedAt)+' · 不代表模型首发。':x.claimType==='first-party-developer-change'?'GitHub 官方功能合并 · '+x.publisherCalendarDay+' · 非网页上线或模型接入日期。':x.claimType==='first-party-plugin-release'?'GitHub 官方插件版本发布提交 · '+x.publisherCalendarDay+' · 不代表网页上线日。':x.claimType==='first-party-product-surface'?(x.surfaceStage==='coming-soon'?'官方预告 · 未上线。':'官方公开功能入口 · 观察时间，不是发布日期。'):x.featureName?'官方更新日志日期 '+x.publisherCalendarDay+' · '+x.publisherLabel+' · 不代表模型首发。':'官方产品页面可见型号 · 观察时间，不是发布日期。')+'</small></div><div class="release-actions"><a href="'+safeUrl(x.sourceUrl)+'" target="_blank" rel="noopener noreferrer">官方页面 ↗</a></div></article>'}
  var eventsHtml=events.map(appEventRow).join(''),undatedHtml=undated.map(appEventRow).join('');
  var queryRows=((app.targetedDiscovery||{}).queries||[]).map(function(q){var c=q.counts||{},provider=q.provider==='AIHOT'?'AIHOT':'AIPick',url=(provider==='AIHOT'?'https://aihot.news':'https://aipick.news')+'/api/v1/items?mode=all&window=7d&by=published&limit=30&q='+encodeURIComponent(q.term)+(q.category?'&category='+encodeURIComponent(q.category):'');return '<div class="source-health-row"><a href="'+safeUrl(url)+'" target="_blank" rel="noopener noreferrer">'+esc(q.label+' · '+provider)+' ↗</a><span>'+esc(q.status==='unavailable'?'暂不可用':q.lastSuccessAt?'已读取':'待探测')+'</span><span>'+esc(Number.isFinite(c.items)?c.items+' 条 / 微信 '+c.wechatOriginalLinks+' 条':'暂无样本')+'</span><span>'+esc(q.lastSuccessAt?'最近成功 '+date(q.lastSuccessAt):'未记录')+'</span></div>'}).join('');
  return pageHead('近期上新','产品更新按官方日期倒序；未注明日期的观察与模型首发分开。',events.length+' 条有日期更新')+'<div class="release-view-controls"><div class="tabs release-mode-tabs" role="group" aria-label="发布核验状态">'+modes+'</div><div class="compact-selects">'+appRange+'</div></div><section class="launch-section"><div class="section-head"><div><h2>近 '+windowDays+' 天官方产品更新</h2><p>按官方更新日志或应用商店版本日期倒序，不使用采集日期冒充发布日。</p></div><span class="head-meta">'+events.length+' 条</span></div><div class="release-grid">'+(eventsHtml||empty('当前范围暂无已核实的有日期产品更新。'))+'</div></section><section class="launch-section"><div class="section-head"><h2>已人工核对的近期产品观察</h2></div><div class="release-grid">'+(manualHtml||empty('暂无匹配记录。'))+'</div></section>'+(undated.length?'<details class="source-health"><summary>日期待确认的近期自动观察 · '+undated.length+' 条</summary><p>仅代表近期观察，不代表新发布。</p><div class="release-grid">'+undatedHtml+'</div></details>':'')+'<details class="source-health"><summary>数据与信源诊断</summary><p class="page-desc">官方产品入口、采集状态及定向查询；统计不代表实际发布数量。</p><div class="release-grid">'+(sourcesHtml||empty('产品数据尚未加载。'))+'</div><details class="source-health"><summary>展开查询记录 · '+((app.targetedDiscovery||{}).queries||[]).length+' 项</summary>'+(queryRows||empty('定向查询尚未形成生产快照。'))+'</details><div class="launch-links"><a href="https://aipick.news/topics/doubao" target="_blank" rel="noopener noreferrer">即梦 / 字节专题 ↗</a><a href="https://aipick.news/api/v1/items?mode=all&amp;window=7d&amp;category=ai-products&amp;q=%E5%8D%B3%E6%A2%A6&amp;limit=30" target="_blank" rel="noopener noreferrer">即梦产品查询（JSON）↗</a><a href="https://aipick.news/api/v1/items?mode=all&amp;window=7d&amp;q=SeedAudio&amp;limit=30" target="_blank" rel="noopener noreferrer">SeedAudio 查询（JSON）↗</a></div></details>';
 }
 var releaseMeta=releases.length+' 次正式发布 · '+stages.length+' 条已核实服务阶段';
 var releaseBody=unifiedReleaseBody(releases,stages,promos,releaseRow,promoMatches,companyHtml,stageHtml,audioEmpty);
 return pageHead('近期上新','官宣、预览、正式发布与服务上线统一阅读，事件类型独立统计。',releaseMeta)+'<div class="release-view-controls"><div class="tabs release-mode-tabs" role="group" aria-label="发布核验状态">'+modes+'</div><div class="release-compact-toolbar"><div class="tabs release-tabs" role="group" aria-label="模型类别">'+tabs+'</div><div class="compact-selects">'+categorySelect+sort+'</div></div>' +audioTabs+'</div>'+releaseBody+(promoRows?'<details class="source-health"><summary>相关官方发布视频 · '+unlinkedPromos.length+' 条</summary><div class="promo-list">'+promoRows+'</div></details>':'')+modelSourceHealth()+intelligenceMethodMarkup()+'<div class="footer"><span>清单生成 '+esc(stamp)+' · 正式发布统计仅包含已核实记录</span><span>官方宣传快照 '+esc(state.social.updatedAt||'暂无日期')+'</span></div>'
}
