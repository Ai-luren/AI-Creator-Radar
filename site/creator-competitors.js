// Competitor evidence, product descriptions, adoption tracing and feature matrix.
// Vendor-first reading projection; no new store or inferred publication.
var competitorSites={Higgsfield:'https://higgsfield.ai/',LibTV:'https://www.libtv.com/',TapNow:'https://tapnow.ai/',OiiOii:'https://www.oiioii.ai/zh/',Flova:'https://www.flova.ai/',ChatCut:'https://chatcut.io/',Descript:'https://www.descript.com/',invideo:'https://invideo.io/',Renoise:'https://renoise.tv/'};
function productDatedEvent(e){return !!e&&['first-party-product-changelog','first-party-plugin-release','first-party-developer-change'].includes(e.claimType)}
function productEventProof(e){return e.claimType==='first-party-developer-change'?'官方开发生态合并':e.claimType==='first-party-plugin-release'?(e.publisherLabel==='官方 GitHub Release'?'官方 GitHub Release':'官方插件发布提交'):'官方日志'}
function arenaLaunchHeadline(title){
 var t=String(title||'');
 return !/传闻|爆料|疑似|即将|预告|coming soon|rumou?r|leak/i.test(t)&&/(?:上线|推出|发布|开放|launch(?:es|ed)?|introduc(?:es|ed))\s*(?:(?:视频|图像)?模型竞技场|(?:model|video|image) arena|Arena\b)|(?:模型竞技场|\bArena)\s*(?:正式|现已|已)?\s*(?:上线|开放|开启公测|goes live|now live)/i.test(t);
}
function competitorKindLabel(kind){
 if(kind==='模型接入')return '接入模型';
 if(kind==='产品 / 功能')return '新功能';
 if(kind==='竞技场 / 榜单')return '竞技场与榜单';
 return kind;
}
function competitorEventType(title){
 var v=String(title||'');
 if(arenaLaunchHeadline(v))return '竞技场 / 榜单';
 if(/已下架|正式下架|即将下架|计划下架|停止服务|停止支持|不再提供|\b(?:will be retired|has been retired|is discontinued|will be discontinued|end of support)\b/i.test(v)&&!/是否|会不会|可能|风险|如果|传闻|\?|？/.test(v))return '下架 / 停服通知';
 if(/融资|投资轮|募资|funding|raises?|series [a-f]\b/i.test(v))return '融资 / 公司动态';
 if(/宣传片|官方演示|宣传|预告|showcase|trailer|demo/i.test(v))return '宣发 / 演示';
 if(/实测|测评|评测|教程|案例|使用心得|上手|\breview\b|\btutorial\b|\bhands[- ]on\b/i.test(v))return '实测 / 创作案例';
 if(/接入|上架|独家首发|模型上新|model integration/i.test(v))return '模型接入';
 if(/代码成片|Cutting Room|MCP|插件|\bAPI\b|\bCLI\b|\bSkills\b/i.test(v))return '工作流 / 插件 / API';
 if(/发布|上线|推出|launch|introduc/i.test(v))return '产品 / 功能';
 return '相关报道';
}
function competitorEvidenceRank(row){
 return ['官方日志','官方插件发布提交','官方 GitHub Release','官方平台公告','官方开发生态合并'].includes(row.proof)?0:['官方社媒原帖','视频发布日期 · 非上线日期'].includes(row.proof)?1:row.proof==='官方文档所述日期'||row.proof==='官方文章'?2:/官网/.test(row.proof)?3:4;
}
function verifiedCompetitorFacts(rows){
 return rows.filter(function(r){return competitorEvidenceRank(r)<4}).map(function(r){
  return Object.assign({},r,{alternates:(r.alternates||[]).filter(function(other){return competitorEvidenceRank(other)<4})});
 });
}
function competitorResponseStatus(rows){
 var official=rows.filter(function(r){return r.kind==='模型接入'&&['官方日志','官方平台公告'].includes(r.proof)}).sort(function(a,b){return a.day.localeCompare(b.day)})[0];
 if(official)return {label:'官方接入',day:official.day,level:'confirmed'};
 var promo=rows.find(function(r){return r.kind.indexOf('宣发')>=0&&competitorEvidenceRank(r)<4});
 if(promo)return {label:'官方宣发记录',day:promo.day,level:'observed'};
 var observed=rows.find(function(r){return competitorEvidenceRank(r)<4});
 if(observed)return {label:'官方相关记录',day:observed.day,level:'observed'};
 if(rows.length)return {label:'相关报道',day:rows[0].day,level:'reported'};
 return {label:'暂无记录',day:'',level:'unknown'};
}
// The existing verified account directory can attribute an X permalink.
 // Aggregator text is a lead; account or date never proves availability.
// Unselected items are useful only as substantive dated product leads.
function competitorUnselectedLead(item,brand,social){
 if(!item||!item.publishedAt||!creatorOriginalUrl((item.links||{}).original))return false;
 var title=String(item.title||'');
 if(/折扣|优惠|黑五|促销|赠送|抽奖|积分|价格|discount|coupon|black friday|giveaway|pricing/i.test(title))return false;
 if(creatorSubject(title,brand)&&arenaLaunchHeadline(title))return true;
 var official=competitorOfficialXLead(item,social||{})||competitorOfficialXLead(item,social||{},1);
 if(official&&official.brand===brand)return true;
 return (creatorSubject(title,brand)||creatorIntegrationTarget(title,brand))&&
 /新功能|发布|推出|上线|上新|接入|新增|升级|更新|预告|内测|停用|下架|支持|\b(?:launch\w*|introduc\w*|release\w*|update\w*|integrat\w*|preview|beta|discontinu\w*|now (?:available|supports?))\b/i.test(title)&&
 /模型|功能|工具|工作流|工作室|画布|智能体|分镜|生成|剪辑|插件|MAGI[- ]?\d|Seedance|Seedream|Kling|\b(?:model|feature|tool|workflow|studio|canvas|agent|editor|plugin|storyboard)\b/i.test(title)&&
 !/创作案例|教程|实测|测评|评测|提示词|\b(?:tutorial|review|hands[- ]on)\b/i.test(title);
}
// people=1: verified team member's post, a lead only.
function competitorOfficialXLead(item,social,people){
 if(!item||!(item.publishedAt||item.digestReportedOn)||!item.title)return null;
 var title=String(item.title),url=creatorOriginalUrl((item.links||{}).original);
 if(!url||/折扣|优惠|黑五|促销|赠送|抽奖|积分|discount|coupon|black friday|giveaway|pricing/i.test(title))return null;
 if(!people&&(!/发布|上线|上新|接入|新增|升级|更新|预告|内测|下架|停用|演示|首发|现已支持|\b(?:launch\w*|introduc\w*|release\w*|update\w*|integrat\w*|preview|beta|deprecat\w*|discontinu\w*|demo|now (?:available|supports?)|new)\b/i.test(title)||!/模型|功能|工具|工作流|工作室|画布|智能体|分镜|生成|剪辑|插件|\b(?:model|feature|tool|workflow|studio|canvas|agent|editor|plugin|storyboard)\b/i.test(title)))return null;
 var u=new URL(url),p=/^\/([a-z0-9_]{1,15})\/status\/([0-9]+)\/?$/i.exec(u.pathname),X=['x.com','www.x.com','twitter.com','www.twitter.com'];
 if(!p||!X.includes(u.hostname))return null;
 var matches=new Map();
 (social.brands||[]).forEach(function(b){
  // Jimeng/Dreamina share one account: no region/product inference.
  var brand=trackingBrands.find(function(n){return n.toLowerCase()===String(b.name||'').replace(/\s+AI$/i,'').toLowerCase()});
  if(!brand||brand==='即梦'||brand==='Dreamina')return;
  (people?b.keyPeople||[]:[].concat.apply([],(b.accounts||[]).map(function(a){return a.platform==='X'?[a].concat(a.relatedPages||[]):[]}))).forEach(function(a){
   var h=a&&a.status==='verified'&&creatorOriginalUrl(a.url),m=h&&/^\/([a-z0-9_]{1,15})\/?$/i.exec(new URL(h).pathname);
   if(m&&X.includes(new URL(h).hostname)&&m[1].toLowerCase()===p[1].toLowerCase())matches.set(brand,a);
  });
 });
 if(matches.size!==1)return null;
 var e=Array.from(matches)[0];
 return {brand:e[0],url:'https://x.com/'+p[1].toLowerCase()+'/status/'+p[2],person:people&&e[1]};
}
function productDesignHypothesis(app,e,brand,description,now){
 var entry=(app.productDesignAnalysis||{})[e.id],i=entry&&entry.input,x=entry&&entry.analysis;
 if(!entry||entry.version!==3||!i||!x||i.id!==e.id||i.brand!==brand||i.day!==e.publisherCalendarDay||i.title!==e.featureName||i.sourceUrl!==e.sourceUrl||i.basis!==description||!withinDays(i.day,7,new Date(now)))return null;
 return ['pain','idea','test'].every(function(k){return typeof x[k]==='string'&&x[k].length>0&&x[k].length<=100})?x:null;
}
function competitorResearchTask(e,brand,description,analysis,now){
 if(!productDatedEvent(e)||!['product-feature','product-improvement','product-update','product-release','model-integration'].includes(e.updateType)||!creatorOriginalUrl(e.sourceUrl)||!withinDays(e.publisherCalendarDay,7,new Date(now))||typeof description!=='string'||!description.trim()||e.summaryMethod==='official-version-only')return null;
 var source={brand:brand,day:e.publisherCalendarDay,title:e.featureName,sourceUrl:e.sourceUrl,basis:description};
 if(analysis){
  return {method:'AI 产品启发',text:['# 产品研究｜'+brand+' · '+productReadingTitle(e.featureName),'状态：待实测；非已立项或已实现。','官方依据：'+source.day+' · '+source.sourceUrl,'能力摘要：'+description,'潜在痛点：'+analysis.pain,'Renoise 构想：'+analysis.idea,'最小验证：'+analysis.test,'实施前：确认内部产品基线、可用权限和授权素材；固定输入、版本、输出规格。','交付：对照样例、失败记录、实际测量值与是否值得产品化的建议。'].join('\n')};
 }
 var experiment=dailyResearchExperiment([source]);
 return experiment?{method:'规则匹配 · 非 AI 分析',text:dailyExperimentHandoff(experiment)}:null;
}
function competitorBriefRows(app,reports,social,now,integrations){
 app=app||{};social=social||{};var rows=[],seen=new Map(),sources=app.sources||[];
 function add(brand,title,day,kind,url,proof,meta){
  url=creatorOriginalUrl(url);if(!creatorTrackedBrands(app).includes(brand)||!title||!url||!withinDays(day,30,new Date(now)))return;
  if(/黑五|黑色星期五|优惠券|限时促销|discount|coupon|black friday|积分充值/i.test(title))return;
  // The same dated original with the same title is one reading item.
  // Distinct claims, dates and model versions stay separate.
  var row=Object.assign({brand:brand,title:title,day:chinaDay(day),kind:kind,url:url,proof:proof,alternates:[]},meta||{});
  var key=[brand,newsUrlKey(url),title.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase(),row.day].join('|'),old=seen.get(key);
  if(old){
   if(competitorEvidenceRank(row)<competitorEvidenceRank(old)){row.alternates=old.alternates.concat([{proof:old.proof,url:old.url}]);rows[rows.indexOf(old)]=row;seen.set(key,row)}
   else if(old.proof!==proof&&!old.alternates.some(function(x){return x.proof===proof&&x.url===url}))old.alternates.push({proof:proof,url:url});
   return;
  }
  seen.set(key,row);rows.push(row);
 }
 (app.events||[]).forEach(function(e){
  var s=sources.find(function(x){return x.id===e.sourceId}),brand=s&&(s.vendor==='字节跳动'&&/^jimeng/.test(s.id)?'即梦':s.vendor||(s.id==='higgsfield-changelog'?'Higgsfield':''));
  if(e.claimType==='first-party-product-video'){
   if(s&&/-(youtube|bilibili)$/.test(s.id)&&withinDays(e.videoPublishedAt,7,new Date(now)))add(brand,e.featureName,e.videoPublishedAt,'官方视频',e.sourceUrl,'视频发布日期 · 非上线日期',{note:brand+' 官方频道发布，产品上线时间以更新日志为准。'});
  }else if(e.claimType==='external-product-report'){
   if(s&&s.role==='discovery'&&withinDays(e.reportPublishedAt,7,new Date(now)))add(e.reportedBrand,e.featureName,e.reportPublishedAt,'第三方产品线索',e.sourceUrl,'第三方报道日期 · 非上线日期',{note:'独立来源补缺，需交叉确认事件实际日期。'});
  }else if(productDatedEvent(e)){
   var kinds={'model-integration':'模型接入','product-feature':'新功能','product-release':'产品发布','product-improvement':'能力改进','product-update':'功能更新'};
   var description=productReadingSummary(e,typeof state!=='undefined'?state.models:[]),analysis=productDesignHypothesis(app,e,brand,description,now);
   add(brand,e.featureName,e.publisherCalendarDay,e.claimType==='first-party-plugin-release'?'插件更新':kinds[e.updateType]||'官方产品更新',e.sourceUrl,productEventProof(e),{modelName:e.updateType==='model-integration'?e.featureName:'',note:description,designAnalysis:analysis,researchTask:competitorResearchTask(e,brand,description,analysis,now)});
  }else if(e.claimType==='first-party-store-version'&&firstPartyProducts.includes(brand)){
   // Store timestamps date the client version, not a model or feature.
   if(/^\d+(?:\.\d+){1,4}$/.test(String(e.storeVersion||''))&&withinDays(e.storeVersionReleasedAt,7,new Date(now)))add(brand,'iOS 客户端 '+e.storeVersion,e.storeVersionReleasedAt,'客户端版本',e.sourceUrl,'App Store 版本日期 · 非模型发布日期',{note:'仅确认客户端版本记录，不推断功能或模型首次上线。'});
  }else if(e.claimType==='first-party-visible-label'&&e.kind==='new-visible-label'&&firstPartyProducts.includes(brand)){
   add(brand,e.modelName,e.observedAt,'模型可见',e.sourceUrl,'官网入口变化 · 非发布日期',{modelName:e.modelName});
  }else if(e.claimType==='first-party-product-surface'&&e.kind==='new-product-surface'){
   var arena=e.productArea==='模型竞技场',editor=e.sourceId==='renoise-cutting-room-guide',appEntry=e.sourceId==='tapnow-app-catalog'||e.sourceId==='tapnow-seed-audio-1-5-studio',flova=e.sourceId==='flova-public-home',libtvCode=e.sourceId==='libtv-home'&&e.featureName==='代码成片',seedAudioModel=e.sourceId==='tapnow-seed-audio-1-5-model-cn'||e.sourceId==='tapnow-seed-audio-1-5-model-global',url=e.featureUrl||e.sourceUrl,known=(arena||editor||appEntry||flova||libtvCode||seedAudioModel)&&(app.reviewedObservations||[]).some(function(r){return r.brand===brand&&newsUrlKey(r.sourceUrl)===newsUrlKey(url)&&withinDays(r.observedOn,30,new Date(now))});
   if(!known&&e.surfaceStage!=='catalog-listed'){
    if(libtvCode)add(brand,'代码成片',e.observedAt,'工作流 / 插件 / API',url,'官网入口变化 · 非发布日期',{note:'LibTV 官方首页将“代码成片”与“画布创作”“对话创作”并列为独立创作入口；目前只确认入口文案可见，未确认首次上线时间、具体能力或全量开放范围。'});
    else add(brand,e.featureName,e.observedAt,arena?'竞技场 / 榜单':editor?'工作流 / 插件 / API':appEntry?'产品 / 功能':(flova||seedAudioModel)?'模型接入':competitorEventType(e.featureName),url,'官网入口变化 · 非发布日期');
   }
  }
 });
 // Public model labels from a migration/baseline are not a product launch.
 // They are useful availability observations only when an exact active watch
 // matches an explicit model label or recent recommendation.
 var watches=((app.targetedDiscovery||{}).queries||[]).filter(function(q){return q.modelWatch&&withinDays(q.publisherCalendarDay,7,new Date(now))});
 sources.forEach(function(s){
  var brand=s.vendor==='字节跳动'&&/^jimeng/.test(s.id)?'即梦':s.vendor;
  if(!trackingBrands.includes(brand))return;
  Object.values(s.entries||{}).forEach(function(e){
   if(!e.visibleInLatestRead||!e.lastObservedAt||['coming-soon','lifecycle-notice'].includes(e.surfaceStage))return;
   var label=e.modelName||e.featureName||'';
   if(e.claimType!=='first-party-visible-label'&&!(e.claimType==='first-party-product-surface'&&(e.surfaceStage==='catalog-listed'||/独家首发|模型上新|模型接入|模型上线/i.test(label))))return;
   watches.forEach(function(q){
    var name=String(q.term||'');if(!name)return;
    var pattern=competitorModelPattern(name);
    if(e.surfaceStage==='catalog-listed'?innovationModelKey(label)!==innovationModelKey(name):!pattern.test(label))return;
    add(brand,label,e.firstObservedAt||e.lastObservedAt,e.surfaceStage==='catalog-listed'?'模型目录展示':'模型可见 / 官网推荐',e.featureUrl||s.url,'官网可见 · 非发布日期',{modelName:name,note:platformSpecLabel(e.platformSpecs)});
   });
  });
 });
 // Model-card platform milestones: not announcements, listings or API access.
 (integrations||[]).forEach(function(e){
  var own=competitorSites[e.brand]||(e.brand==='即梦'?'https://jimeng.jianying.com/':''),url=creatorOriginalUrl(e.sourceUrl);
  if(!own||!url||!e.modelFamilyId||!e.modelVersionId||!e.modelName||!chronicleDay(e.date))return;
  var host=function(u){return new URL(u).hostname.replace(/^www\./,'')};
  var source=host(url),allowed=source===host(own)||(e.brand==='LibTV'&&source==='libtv.com')||(e.brand==='Renoise'&&source==='renoise.ai')||(e.brand==='OiiOii'&&source==='oiioii.tv')||(e.brand==='TapNow'&&['tapnow.media','docs.tapnow.ai'].includes(source));
  if(!allowed||rows.some(function(r){return r.brand===e.brand&&r.day===e.date&&r.kind==='模型接入'&&r.modelName===e.modelName}))return;
  add(e.brand,e.modelName,e.date,'模型接入',url,'官方平台公告',{modelName:e.modelName,note:e.summary||'平台公告确认可用，具体范围以原文为准。'});
 });
 (app.reviewedObservations||[]).forEach(function(e){
  if(reviewedProductHistoryClaim(e)||productCapabilityClaim(e))return;
  var s=sources.find(function(x){return x.id===e.sourceId}),brand=e.brand||(s&&s.vendor==='字节跳动'&&/^jimeng/.test(s.id)?'即梦':s&&s.vendor);
  if(!brand)return;
  var corroboration=e.observationMethod==='官方竞技场页面'&&creatorOriginalUrl(e.verificationUrl),observationKind=arenaLaunchHeadline(e.title)?'竞技场 / 榜单':(/Cutting Room|代码成片/i.test(e.title)||e.sourceId==='renoise-cutting-room-guide')?'工作流 / 插件 / API':e.kind;
  add(brand,e.title,e.releaseDate||e.observedOn,observationKind,e.sourceUrl,e.releaseDate?(e.observationMethod==='官方文章发布日期'?'官方文章':'官方文档所述日期'):'官网人工观察 · 非发布日期',{modelName:e.modelName||'',note:e.note||'',...(corroboration?{alternates:[{proof:'媒体报道 · 日期参考',url:corroboration}]}:{})});
 });
 (app.modelWatchSharedLeads||[]).forEach(function(e){
  if(e.claimType!=='aggregate-model-watch-lead'||!withinDays(e.reportPublishedAt,7,new Date(now)))return;
  add(e.brand,e.title,e.reportPublishedAt,'模型接入 / 宣发线索',e.url,'聚合快照 · 非官方确认',{modelName:e.modelName,providers:e.providers||[],note:'模型与平台相关报道，待核实实际接入状态。'});
 });
 (reports||[]).forEach(function(r){
  var x=r.item||{},l=x.links||{};
  if(!r.story&&x.selected===false&&!trackingBrands.some(function(b){return competitorUnselectedLead(x,b,social)}))return;
  var official=!r.story&&(competitorOfficialXLead(x,social)||competitorOfficialXLead(x,social,1)),k=official&&official.person;
  if(k)return add(official.brand,x.title,x.publishedAt||x.digestReportedOn,'核心成员动态',official.url,k.role+'原帖线索 · 非官方确认',{providers:r.providers||[],note:k.name+' 个人账号，不等于官方公告。'});
  if(official){
   var kind=competitorEventType(x.title);
   if(!arenaLaunchHeadline(x.title)&&/预告|内测|\b(?:preview|beta|coming soon)\b/i.test(x.title))kind='预告 / 内测';
   else if(/下架|停用|\b(?:deprecat\w*|discontinu\w*)\b/i.test(x.title))kind='模型 / 功能停用线索';
   else if(kind==='模型接入')kind='模型接入 / 宣发';
   else if(kind==='相关报道')kind='官方产品宣发线索';
   add(official.brand,x.title,x.publishedAt||x.digestReportedOn,kind,official.url,x.digestReportedOn?'官方账号线索 · 日报刊期，原帖日期未核实':'官方账号原帖线索 · 聚合摘要',{providers:r.providers||[],note:'账号与原帖链接匹配；未独立读取原帖正文，不代表正式上线。'});
   return;
  }
  trackingBrands.filter(function(brand){return !r.story&&x.selected===false?competitorUnselectedLead(x,brand,social):creatorSubject(x.title,brand)||creatorIntegrationTarget(x.title,brand)||(!r.story&&creatorLaunchSignal(x.title,brand))}).forEach(function(brand){
   add(brand,x.title,x.publishedAt||x.latestAt||x.discoveredAt,(!r.story&&creatorLaunchSignal(x.title,brand)&&!creatorSubject(x.title,brand)&&!creatorIntegrationTarget(x.title,brand)?'创作者发现线索':competitorEventType(x.title)),r.story?l.story:l.original,r.story?'讨论合集 · 非官方确认':x.digestReportedOn?'日报刊期 · 非原帖发布日期':x.storyReportOf?'合集子报道 · 非官方确认':x.publishedAt?'相关报道 · 非官方确认':'发现时间 · 非发布日期',{providers:r.providers||[]});
  });
 });
 (social.posts||[]).forEach(function(x){
  if(!publishedSocialPost(x))return;
  var brand=(social.brands||[]).find(function(b){return b.id===x.brandId}),name=trackingBrands.find(function(b){return b.toLowerCase()===String(brand&&brand.name||x.brand||'').replace(/\s+AI$/i,'').toLowerCase()});
  add(name,x.title,x.sortKey||x.publishedLabel,competitorEventType(x.type+' '+x.title),x.url,'官方社媒原帖');
 });
 return rows.sort(function(a,b){return b.day.localeCompare(a.day)||competitorEvidenceRank(a)-competitorEvidenceRank(b)||a.brand.localeCompare(b.brand)});
}
var modelPatterns={};
function competitorModelPattern(name){
 if(modelPatterns[name])return modelPatterns[name];
 var core=String(name||'').trim().split(/[\s_-]+/).map(function(s){return s.replace(/[.*+?^$()|[\]\\]/g,function(c){return '\\'+c})}).join('[\\s_-]*');
 return modelPatterns[name]=new RegExp('(^|[^a-z0-9])'+core+'(?![a-z0-9.]|[-_][a-z0-9]|\\s+(?:pro|fast|lite|flash|mini|max|turbo|ultra|preview|plus)\\b)','i');
}
// Earliest observed official dated integration, not a global first launch.
function earliestIntegrationEvidence(rows,launch,now){
 var valid=(rows||[]).filter(function(r){return r.kind==='模型接入'&&['官方日志','官方平台公告'].includes(r.proof)&&r.brand!=='Renoise'&&r.day>=launch&&withinDays(r.day,30,new Date(now))&&creatorOriginalUrl(r.url)});
 if(!valid.length)return null;
 var day=valid.map(function(r){return r.day}).sort()[0],evidence=valid.filter(function(r){return r.day===day}),brands=Array.from(new Set(evidence.map(function(r){return r.brand}))).sort();
 return {day:day,brands:brands,evidence:evidence.filter(function(r,i,a){return a.findIndex(function(x){return x.brand===r.brand&&newsUrlKey(x.url)===newsUrlKey(r.url)})===i})};
}
function integrationEvidenceMarkup(value){
 if(!value)return '<p class="page-desc">暂无符合条件的官方接入日期；宣发、目录可见和第三方报道不计作首发。</p>';
 return '<p><strong>目前最早的官方接入证据：</strong>'+esc(value.day+' · '+value.brands.join('、'))+(value.brands.length>1?'（同日，不排序）':'')+'。仅代表已收录证据，不代表行业实际首发。 '+value.evidence.map(function(e){return creatorLink(e.url,e.brand+' 官方日志')}).join(' · ')+'</p>';
}
function competitorModelTrace(rows,releases,now){
 return (releases||[]).filter(function(m){return m.modelFamilyId&&m.modelVersionId&&m.verifiedAt&&m.evidenceType&&m.verificationStatus!=='pending'&&withinDays(m.publishedAt,7,new Date(now))&&creatorOriginalUrl(m.url)}).map(function(m){
  var name=String(m.modelName||''),needle=innovationModelKey(name);
  if(!needle)return null;
  var pattern=competitorModelPattern(name);
  var related=rows.filter(function(r){return withinDays(r.day,7,new Date(now))&&(r.kind==='模型目录展示'?innovationModelKey(r.modelName||r.title)===needle:((r.modelName&&innovationModelKey(r.modelName)===needle)||(!r.modelName||r.modelName===r.title)&&pattern.test(r.title)))&&r.kind!=='融资 / 公司动态'});
  var brands=priorityCompetitors.concat(trackingBrands.filter(function(b){return !priorityCompetitors.includes(b)})).filter(function(brand){return related.some(function(r){return r.brand===brand})});
  if(!brands.length)return null;
  return {model:m,brands:brands,rows:related,earliest:earliestIntegrationEvidence(related,chinaDay(m.publishedAt),now)};
 }).filter(Boolean).sort(function(a,b){return b.brands.length-a.brands.length||String(b.model.publishedAt).localeCompare(String(a.model.publishedAt))});
}
// Short Chinese labels for known changelog titles; evidence intact.
// Reviewed paraphrases come from the generated data script loaded first.
function meaningfulReadingSummary(value){
 var s=String(value||'').trim();
 if(!/[\u3400-\u9fff]/.test(s)||/^(官方(?:更新日志|日志日期|产品页面|公开功能入口)|已核实|厂商官方发布原文|两条不同官方站点|请查看官方原文|模型接入$|功能更新$)/.test(s))return '';
 return s;
}
// A model or feature without a Chinese description shows its name only, never a stand-in sentence.
function shownReading(s,tag){s=/^暂无可靠/.test(s||'')?'':s||'';return tag&&s?tag+esc(s)+(tag==='<p>'?'</p>':'</small>'):s}
function modelReadingSummary(item,models){
 var direct=meaningfulReadingSummary(item.readingSummaryZh)||meaningfulReadingSummary(item.summary)||(item.strength||{}).bestFor;if(direct)return direct;
 var refs=item.modelMentions||[];
 if(item.modelFamilyId&&item.modelVersionId)refs=[{modelFamilyId:item.modelFamilyId,modelVersionId:item.modelVersionId}];
 if(refs.length===1){var f=(models||[]).find(function(x){return x.id===refs[0].modelFamilyId}),v=f&&(f.versions||[]).find(function(x){return x.id===refs[0].modelVersionId});if(v){var canonical=meaningfulReadingSummary((v.releaseEvidence||{}).summary)||((state.modelReleases||[]).find(function(r){return r.modelVersionId===v.id&&r.modelFamilyId===f.id&&r.strength})||{strength:{}}).strength.bestFor||meaningfulReadingSummary(v.note);if(canonical)return canonical;}}
 return '暂无可靠中文能力概述，请查看原始证据。';
}
// Deliberately narrow literal facts, not a general translation engine.
function literalProductCapability(e){
 if(!e||!productDatedEvent(e)||!creatorOriginalUrl(e.sourceUrl))return '';
 var title=String(e.featureName||''),m;
 if((m=title.match(/^([A-Za-z][A-Za-z0-9 .+&-]{0,75}) now supports? (720p|1080p|2K|4K|8K)$/i)))return m[1]+' 新增 '+m[2]+' 分辨率支持。';
 if((m=title.match(/^(Chinese|Spanish|Korean|Japanese|Korean and Japanese) language support$/i)))return '新增'+({'chinese':'中文','spanish':'西班牙语','korean':'韩语','japanese':'日语','korean and japanese':'韩语与日语'}[m[1].toLowerCase()])+'语言支持。';
 if((m=title.match(/^(TXT|Document) upload limit increased to ([0-9,]+) ?(MB|characters)$/i)))return (m[1].toLowerCase()==='txt'?'TXT 文件':'文档')+'上传上限提升至 '+m[2]+(m[3].toLowerCase()==='mb'?' MB。':' 字符。');
 return '';
}
function productReadingSummary(e,models){
 var title=e.featureName||e.modelName||'',day=e.publisherCalendarDay||e.publisherCalendarMonth||'',row=reviewedProductSummaries.find(function(r){return r[0]===e.sourceId&&r[1]===day&&r[2]===title&&newsUrlKey(r[4])===newsUrlKey(e.sourceUrl)});
 if(row)return row[3];
 // Wording checked by hand wins over the automatic summary. Only translate unambiguous literal titles, never infer from branding.
 var exact={'Seedream 5.5 now supports 4K':'Seedream 5.5 新增 4K 输出支持。','Seedance 2.5 now supports 4K':'Seedance 2.5 新增 4K 输出支持。','Chinese language support':'新增中文语言支持。','Standalone video upscaler':'新增独立视频超分工具。','Upload spreadsheet documents':'支持上传电子表格文档。','Start a project with a Skill':'可使用 Skill 启动项目。','Expert mode for music generation':'音乐生成新增专家模式。','Enable up to 40 Skills per project':'每个项目最多启用 40 个 Skill。','Team collaboration in projects and the asset library':'项目与资产库支持团队协作。','FLUX.3 Upscaler now handles clips up to 60 seconds':'FLUX.3 视频放大单段上限从 20 秒提高到 60 秒。帧率跟随原片，最高 30 fps；创意模式最多放大 5 倍。','Sound Effects':'给成片自动配音效，Agent 找出关键画面，从音效库挑选或现场生成，并和动作对齐；保留原声和音乐，不新增配乐或人声。','Claude Opus 5.6 and Claude Sonnet 5.6':'Supercomputer 接入 Claude Opus / Sonnet 5.6，前者用于代码、分析和设计等复杂任务，后者用于日常任务。','Renoise Agent 插件 1.39.3 · route copyrighted subjects away from Seedance；route expressive speech and repair finished talking shots':'Agent 插件 1.39.3 涉及版权的题材不再交给 Seedance；有情绪的对白、修补已完成的说话镜头，也指定了做法。'};
 if(Object.hasOwn(exact,title)&&productDatedEvent(e))return exact[title];
 var direct=meaningfulReadingSummary(e.summaryZh)||meaningfulReadingSummary(e.note)||meaningfulReadingSummary(e.semanticSummaryZh);if(direct)return direct;
 if(e.updateType==='model-integration'){
  var refs=chronicleModelsIn(e.featureName,models),s=modelReadingSummary({modelMentions:refs},models);
  return s.indexOf('暂无可靠')===0?'平台日志确认接入 '+title+'。':'平台接入 '+title+'。模型原生能力：'+s+'（平台具体开放能力以原文为准。）';
 }
 var literal=literalProductCapability(e);if(literal)return literal;
 return '暂无可靠中文功能概述，请查看原始证据。';
}
function productReadingTitle(title){
 var v=String(title||''),map={'Seedream 5.5 now supports 4K':'Seedream 5.5 支持 4K 输出','Video and timeline audio translation':'视频与时间线音频翻译','Submit generation and upscale tasks in parallel':'并行提交生成与超分任务','Audio processing and track separation':'音频处理与音轨分离'};
 return map[v]||v;
}
function competitorRecentBuckets(rows,now){
 var primary=[],followup=[],review=[];
 rows.forEach(function(r){if(withinDays(r.day,3,new Date(now)))primary.push(r);else if(withinDays(r.day,7,new Date(now)))followup.push(r);else if(withinDays(r.day,30,new Date(now)))review.push(r)});
 return {primary:primary,followup:followup,review:review};
}
// Loaded daily editions are attributed discovery, never release evidence.
function curatedCreativeLeads(digests,now,term,existingUrls){
 var seen=new Map(),existing=new Set((existingUrls||[]).map(newsUrlKey).filter(Boolean));
 (digests||[]).forEach(function(d){
  var day=briefIssueDay(d.data);
  if(!withinDays(day,3,new Date(now)))return;
  (d.data&&d.data.items||[]).forEach(function(x){
   var title=String(x.title||'').trim();
   if(!title||/折扣|优惠|黑五|积分充值|免费赠送|支持计划|限免|discount|coupon|pricing|giveaway|black friday/i.test(title))return;
   var brand=trackingBrands.concat(creatorBrands.vendors).find(function(b){return creatorSubject(title,b)||creatorIntegrationTarget(title,b)});
   // Adjacent creator capabilities count without a model category.
   var adjacent=/^(?:腾讯混元|混元|豆包工作)\b/i.test(title)||/^(?:腾讯混元|混元|豆包工作)/.test(title);
   if(adjacent&&!/3D|三维|建模|剪映|剪辑|视频|图像|音频|创作|PBR/i.test(title))adjacent=false;
   if(!brand&&!adjacent||term&&brand!==term&&!creatorSubject(title,term))return;
   if(!/发布|推出|上线|上新|接入|更新|升级|开放|支持|新功能|新增|launch|release|introduc|update|integrat|now available/i.test(title))return;
   var links=briefArticleLinks(x).map(function(l){return creatorOriginalUrl(l.url)}).filter(function(url){
    if(!url)return false;var u=new URL(url);
    return !(u.hostname==='daily.juya.uk'&&u.pathname.startsWith('/issues/')||u.hostname==='aihot.news'&&/^\/(?:daily|topics|leaderboard)(?:\/|$)/.test(u.pathname));
   });
   var url=links[0],key=newsUrlKey(url);
   if(!key||existing.has(key))return;
   var old=seen.get(key);
   if(old){if(!old.providers.includes(d.name))old.providers.push(d.name);return}
   seen.set(key,{title:title,day:day,url:url,providers:[d.name],brand:brand||'',proof:'日报刊期 · 非发布日期'});
  });
 });
 return Array.from(seen.values()).sort(function(a,b){return b.day.localeCompare(a.day)||a.title.localeCompare(b.title)});
}
function curatedCreativeMarkup(now,term,reports){
 var rows=curatedCreativeLeads([{name:'AIHOT 日报',data:state.aihotDaily},{name:'橘鸦 AI 早报',data:state.juyaDaily}],now,term,(reports||[]).map(function(r){return r.url||r.item&&r.item.links&&r.item.links.original}));
 rows=rows.filter(function(r){return matches([r.title,r.brand,r.providers.join(' ')].join(' '))});
 if(!rows.length)return '';
 return '<section class="briefing-digest-section"><div class="section-head"><h2>近3天 · 创作产品与模型线索</h2><span class="head-meta">'+rows.length+' 条日报补缺</span></div><p class="page-desc">复用精选日报的原始链接；日期为刊期，不代表模型发布或平台接入日期。未核实线索不写入正式模型库。</p><div class="briefing-list">'+rows.map(function(r){return '<article class="briefing-card"><div class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(r.day+' · '+r.providers.join(' / ')+' · '+r.proof)+'</span><strong>'+esc(r.title)+'</strong></span>'+creatorLink(r.url,'来源')+'</div></article>'}).join('')+'</div></section>';
}
// Reuse upstream story pointers and exact named feature/model anchors.
// Never merge upstream counts or infer creator identity/sponsorship.
function creatorPropagationGroups(reports,releases,events,now,term,scope){
 var groups=new Map(),brands=term?[term]:scope==='vendors'?creatorBrands.vendors:priorityCompetitors.concat(firstPartyProducts);
 var models=(releases||[]).filter(function(m){return m.modelName&&m.modelFamilyId&&m.modelVersionId&&m.verifiedAt&&['official-release','official-model-card'].includes(m.evidenceType)&&m.verificationStatus!=='pending'});
 function identity(title,brand){
  var hits=models.filter(function(m){return competitorModelPattern(m.modelName).test(title)});
  if(hits.length===1)return {name:hits[0].modelName,key:'model:'+hits[0].modelFamilyId+'|'+hits[0].modelVersionId,pattern:competitorModelPattern(hits[0].modelName)};
  if(hits.length>1)return null;
  var i=title.toLowerCase().indexOf(brand.toLowerCase()),tail=i<0?'':title.slice(i+brand.length).trim();
  // Only explicit names, not generic words such as "new feature" or "AI".
  var m=tail.match(/^([\u4e00-\u9fff]{2,8}(?:工作室|导演台|造型室|编辑器|工具箱))/)||title.match(/(?:新功能|功能|feature)\s*[「『“"]?([A-Za-z][A-Za-z0-9-]{2,35})(?=[」』”"\s，,。:：]|$)/i)||title.match(/[「『“"]([^」』”"\n]{3,35})[」』”"]\s*(?:功能|工作流|工具)/);
  if(!m||/^(?:new|the|and|with|for|model|feature|workflow|studio|canvas|video|image|audio)$/i.test(m[1]))return null;
  var name=m[1],escaped=Array.from(name).map(function(c){return /[.*+?^$\x7b\x7d()|[\]\\]/.test(c)?'\\'+c:c}).join(''),pattern=new RegExp((/^[A-Za-z0-9]/.test(name)?'(?<![A-Za-z0-9])':'')+escaped+(/[A-Za-z0-9]$/.test(name)?'(?![A-Za-z0-9])':''),'i');
  return {name:name,key:'feature:'+name.normalize('NFKC').toLowerCase(),pattern:pattern};
 }
 (reports||[]).forEach(function(r){
  var x=r.item||{},title=String(x.title||''),links=x.links||{},date=r.story?x.latestAt:x.publishedAt;
  if(!title||!date||!withinDays(date,3,new Date(now))||/黑五|折扣|优惠|促销|抽奖|discount|coupon|black friday|pricing|giveaway/i.test(title))return;
  var bs=brands.filter(function(b){return creatorSubject(title,b)||creatorIntegrationTarget(title,b)});
  if(!bs.length&&!r.story)bs=brands.filter(function(b){return creatorLaunchSignal(title,b)});
  if(bs.length!==1)return;
  var brand=bs[0],id=identity(title,brand),url=creatorOriginalUrl(r.story?links.story:links.original),story=r.story&&creatorStoryTarget(url);
  if(!url||r.story&&!story)return;
  var labels=r.story?Array.from(new Set((Array.isArray(x.sourceNames)?x.sourceNames:[]).filter(function(n){return typeof n==='string'&&n.trim()}))):[];
  var productReport=creatorLaunchSignal(title,brand)||((creatorSubject(title,brand)||creatorIntegrationTarget(title,brand))&&/发布|推出|上线|上新|接入|首发|更新|升级|launch|release|introduc|now available|integrat/i.test(title));
  if(r.story&&labels.length<2||!r.story&&(!id||!productReport))return;
  var key=brand+'|'+(id?id.key:'story:'+newsUrlKey(url)),g=groups.get(key);
  if(!g){g={brand:brand,name:id?id.name:title,pattern:id?id.pattern:null,originals:[],stories:[],latest:0,official:[]};groups.set(key,g)}
  g.latest=Math.max(g.latest,Date.parse(date));
  var lane=r.story?g.stories:g.originals;
  if(!lane.some(function(z){return newsUrlKey(z.url)===newsUrlKey(url)}))lane.push({url:url,title:title,day:chinaDay(date),source:String(x.source&&x.source.name||''),labels:labels,providers:r.providers||[]});
 });
 return Array.from(groups.values()).filter(function(g){return g.originals.length>=2||g.stories.length}).map(function(g){
  if(g.pattern){g.official=(events||[]).filter(function(e){return e.brand===g.brand&&g.pattern.test(e.title)&&['官方日志','官方插件发布提交','官方 GitHub Release','官方平台公告','官方开发生态合并'].includes(e.proof)&&e.kind!=='下架 / 停服通知'});
   if(scope==='vendors')models.filter(function(m){return String(m.vendor||'').toLowerCase()===g.brand.toLowerCase()&&m.modelName===g.name&&creatorOriginalUrl(m.url)&&m.publishedAt&&Date.parse(m.publishedAt)<=now}).forEach(function(m){g.official.push({day:m.publishedAt,kind:'模型发布记录',title:m.modelName,url:m.url})});
  }
  return g;
 }).sort(function(a,b){return b.latest-a.latest||b.originals.length-a.originals.length}).slice(0,12);
}
function creatorPropagationMarkup(reports,releases,events,now,term,scope){
 var groups=creatorPropagationGroups(reports,releases,events,now,term,scope);
 if(!groups.length)return '';
 return '<section class="briefing-digest-section"><div class="section-head"><h2>近期新品传播信号</h2><span class="head-meta">近3天 · '+groups.length+' 个线索</span></div><p class="page-desc">复用聚合专题与同名功能原文；集中传播不等于商业合作或新品上线。上游来源标签与本站原文数分开记录，不相加。</p><div class="briefing-list">'+groups.map(function(g){return '<article class="briefing-card"><details '+(g.stories.some(function(r){return creatorStoryBusy===r.url||creatorStoryDisplay[r.url]})?'open':'')+'><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(chinaDay(new Date(g.latest).toISOString())+' · '+(g.official.length?'有官方相关记录':'待官方核验')+' · '+g.originals.length+' 条去重原文 / '+g.stories.length+' 个上游合集')+'</span><strong>'+esc(g.brand+' · '+g.name)+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded">'+g.official.map(function(r){return '<p>'+esc(r.day+' · '+r.kind+' · '+r.title)+' '+creatorLink(r.url,'官方记录')+'</p>'}).join('')+g.stories.map(function(r){return '<p>'+esc((r.providers||[]).join(' / ')+' · '+r.labels.join('、'))+' '+creatorLink(r.url,'报道合集')+'</p>'+creatorStoryReadMarkup(r.url)}).join('')+g.originals.map(function(r){return '<div class="vendor-event"><time>'+esc(r.day.slice(5))+'</time><div class="vendor-event-main"><strong>'+esc(r.title)+'</strong><small>'+esc(r.source+' · 创作者线索')+'</small></div>'+creatorLink(r.url,'原文')+'</div>'}).join('')+'<div class="briefing-original-links">'+creatorLink('https://aipick.news/api/v1/items?mode=all&window=7d&limit=20&q='+encodeURIComponent(g.brand+' '+g.name),'专项寻源')+'</div></div></details></article>'}).join('')+'</div></section>';
}
// Decision aid, not a popularity score or a claim of missing integration.
function modelAdoptionOpportunities(releases,reports,app,social,now){
 var models=(releases||[]).filter(function(m){return m.modelName&&m.modelFamilyId&&m.modelVersionId&&m.verifiedAt&&['official-release','official-model-card'].includes(m.evidenceType)&&m.verificationStatus!=='pending'&&['video','image','audio','music','tts','speech','audio-other'].includes(m.category)&&creatorOriginalUrl(m.url)&&withinDays(m.publishedAt,30,new Date(now))});
 var rows=verifiedCompetitorFacts(competitorBriefRows(app,reports,social,now)),out=[],seen=new Set();
 models.forEach(function(m){
  var key=m.modelFamilyId+'|'+m.modelVersionId;if(seen.has(key))return;seen.add(key);
  var pattern=competitorModelPattern(m.modelName),launch=chinaDay(m.publishedAt),originals=new Map(),stories=new Map();
  (reports||[]).forEach(function(r){
   var x=r.item||{},l=x.links||{},when=r.story?x.latestAt:x.publishedAt,day=chinaDay(when),title=String(x.title||'');
   if(!when||!day||day<launch||!withinDays(when,3,new Date(now))||Date.parse(when)>now||!pattern.test(title)||/黑五|折扣|优惠|促销|抽奖|discount|coupon|black friday|giveaway/i.test(title))return;
   var url=creatorOriginalUrl(r.story?l.story:l.original);if(!url)return;
   var k=newsUrlKey(url);if(!k)return;
   if(r.story){
    if(!creatorStoryTarget(url))return;
    var labels=Array.from(new Set((Array.isArray(x.sourceNames)?x.sourceNames:[]).filter(function(n){return typeof n==='string'&&n.trim()})));
    if(labels.length>=2)stories.set(k,{url:url,title:title,labels:labels,day:day});
   }else if(x.selected===true||innovationCreativeCase(x)){
    originals.set(k,{url:url,title:title,day:day,source:x.source&&x.source.name||''});
   }
  });
  var related=rows.filter(function(r){return r.day>=launch&&pattern.test(r.modelName||r.title)&&r.kind!=='融资 / 公司动态'});
  var official=related.filter(function(r){return r.brand!=='Renoise'&&r.kind==='模型接入'&&['官方日志','官方平台公告'].includes(r.proof)});
  var confirmed=Array.from(new Set(official.map(function(r){return r.brand})));
  var observed=Array.from(new Set(related.filter(function(r){return r.brand!=='Renoise'&&!confirmed.includes(r.brand)&&competitorEvidenceRank(r)<4}).map(function(r){return r.brand})));
  var own=related.filter(function(r){return r.brand==='Renoise'&&competitorEvidenceRank(r)<4});
  var strong=originals.size>=2||stories.size>0||confirmed.length>=2;
  var fresh=withinDays(m.publishedAt,3,new Date(now));
  if(!strong&&!fresh&&!confirmed.length)return;
  var watches=((app||{}).targetedDiscovery||{}).queries||[];
  var queryCounts=watches.filter(function(q){return q.modelWatch&&q.modelFamilyId===m.modelFamilyId&&q.modelVersionId===m.modelVersionId&&q.lastSuccessAt&&withinDays(q.lastSuccessAt,3,new Date(now))&&q.counts&&Number.isInteger(q.counts.exactTitleMatches)}).map(function(q){return {provider:q.provider,count:q.counts.exactTitleMatches,truncated:!!q.counts.hasNextCursor}});
  var priority=strong?'优先评估':confirmed.length?'竞品已接入 · 核对价值':'新模型 · 观察';
  out.push({model:m,priority:priority,strong:strong,confirmed:confirmed,observed:observed,official:official,earliest:earliestIntegrationEvidence(official,launch,now),own:own,originals:Array.from(originals.values()),stories:Array.from(stories.values()),queryCounts:queryCounts});
 });
 return out.sort(function(a,b){return Number(b.strong)-Number(a.strong)||b.confirmed.length-a.confirmed.length||String(b.model.publishedAt).localeCompare(String(a.model.publishedAt))}).slice(0,8);
}
function modelAdoptionOpportunityMarkup(releases,reports,app,social,now){
 var rows=modelAdoptionOpportunities(releases,reports,app,social,now).filter(function(r){return matches([r.model.modelName,r.model.vendor,r.model.summary].join(' '))});
 if(!rows.length)return '';
 return '<section class="briefing-digest-section"><div class="section-head"><h2>模型接入机会</h2><span class="head-meta">近3天传播 · 近30天正式模型</span></div><p class="page-desc">传播证据、接入证据和本方证据分别呈现。优先评估不代表必须接入；暂无证据不等于未接入。原榜、查询命中及原文数不相加。</p><div class="briefing-list">'+rows.map(function(r){return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(r.priority+' · '+r.model.publishedAt+' · '+r.model.vendor)+'</span><strong>'+esc(r.model.modelName)+'</strong><span>'+esc(r.confirmed.length+' 家官方来源确认接入 · '+r.originals.length+' 条近3天原文 · '+r.stories.length+' 个上游专题')+'</span></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p>'+esc(r.model.summary||'模型能力详见官方发布')+' '+creatorLink(r.model.url,'官方发布')+'</p>'+modelCapabilityReviewMarkup(r.model)+'<p><strong>竞品接入：</strong>'+esc(r.confirmed.join('、')||'当前无官方来源确认')+'</p>'+integrationEvidenceMarkup(r.earliest)+'<p><strong>其他官方线索：</strong>'+esc(r.observed.join('、')||'暂无')+'</p>'+r.official.map(function(e){return '<p>'+esc(e.brand+' · '+e.day)+' '+creatorLink(e.url,e.proof)+'</p>'}).join('')+'<p><strong>Renoise：</strong>'+esc(r.own.length?'已有官方相关记录；需核对具体地区及实际可用性':'暂无可核实记录；先核对内部实际状态')+'</p>'+r.own.slice(0,3).map(function(e){return '<p>'+esc(e.title+' · '+(e.note||e.proof))+' '+creatorLink(e.url,'原始证据')+'</p>'}).join('')+'<p><strong>需求传播：</strong>'+esc(r.queryCounts.map(function(q){return q.provider+' '+q.count+' 条精确命中'+(q.truncated?'（未翻页）':'')}).join(' / ')||'尚无近期定向查询统计')+'</p>'+r.stories.slice(0,3).map(function(e){return '<p>'+esc(e.labels.join('、'))+' '+creatorLink(e.url,'报道合集')+'</p>'}).join('')+r.originals.slice(0,4).map(function(e){return '<p>'+esc(e.title)+' '+creatorLink(e.url,'原文')+'</p>'}).join('')+'<p><strong>下一步：</strong>核实官方接入条件、商业使用权限和本方可用性，用相同输入对比目标创作场景；已有接入则研究能力差异和工作流，而非重复接入。</p></div></details></article>'}).join('')+'</div></section>';
}
// Source freshness is independent of product event recency. A successful
// read of one surface is not proof of complete brand coverage.
function competitorSourceReadStatus(app,brand,now){
 var sources=(app.sources||[]).filter(function(s){return (s.vendor==='字节跳动'&&/^jimeng/.test(s.id)?'即梦':s.vendor)===brand&&s.role!=='discovery'});
 var automatic=sources.filter(function(s){return s.type!=='navigation-only'&&s.status!=='navigation-only'});
 var successful=automatic.map(function(s){return Date.parse(s.lastSuccessAt||'')}).filter(function(t){return Number.isFinite(t)&&t<=now}).sort(function(a,b){return b-a});
 var fresh=automatic.filter(function(s){var t=Date.parse(s.lastSuccessAt||'');return Number.isFinite(t)&&t<=now&&now-t<=12*3600000&&s.status!=='probe-unavailable'}).length;
 var failed=automatic.filter(function(s){return s.status==='probe-unavailable'}).length;
 var checkedAt=Date.parse(app.checkedAt||''),diagnosticsFresh=Number.isFinite(checkedAt)&&checkedAt<=now&&now-checkedAt<=24*60*60*1000;
 var diagnostic=diagnosticsFresh?((app.competitorGapDiagnostics||{}).brands||[]).find(function(x){return x.brand===brand})||null:null;
 return {automatic:automatic.length,fresh:fresh,failed:failed,last:successful.length?new Date(successful[0]).toISOString():'',navigation:sources.length-automatic.length,diagnostic:diagnostic};
}
function competitorSourceReadMarkup(app,brand,now,hasRecentFacts){
 var r=competitorSourceReadStatus(app,brand,now),d=r.diagnostic,message;
 if(d&&d.readableOfficialSources===0)message='官方可读信源缺失 · 仅有导航入口或尚未建立可读取页面；不判定为无变化';
 else if(d&&d.readableOfficialSources>0&&d.freshOfficialReads<d.readableOfficialSources)message='官方信源检查 '+d.freshOfficialReads+'/'+d.readableOfficialSources+' · 尚有信源未完成读取';
 else if(d&&d.readableOfficialSources>0&&d.freshOfficialReads>=d.readableOfficialSources&&!hasRecentFacts)message='已检查，无新增可核实记录 · 官方信源 '+d.freshOfficialReads+'/'+d.readableOfficialSources;
 else message=r.automatic?'近12小时有效读源 '+r.fresh+'/'+r.automatic+(r.failed?' · '+r.failed+' 个最近读取失败':'')+(r.last?' · 最近成功 '+overviewTime(r.last):' · 尚无成功读取'):r.navigation?'仅有导航入口，未自动读取官方内容':'尚无官方自动读源';
 return '<p class="overview-row-meta">'+esc(message)+' · 不代表完整更新覆盖</p>';
}
function competitorBrandUrl(app,brand){
 if(competitorSites[brand])return competitorSites[brand];
 var candidates=(app.sources||[]).filter(function(s){return s&&s.vendor===brand&&s.role==='competitor'&&s.url});
 candidates.sort(function(a,b){return (a.type==='product-surface'?0:1)-(b.type==='product-surface'?0:1)});
 return candidates.length?candidates[0].url:'';
}
// Keep technical evidence available to research and source diagnostics.
function creatorFacingUpdate(row){
 var title=String(row.title||'').trim();
 if(row.kind==='插件更新'||/^(?:.*?\s)?(?:插件|plugin)\s*v?\d+\.\d+/i.test(title))return false;
 if(/^(?:bug fixes?|hotfix|maintenance release|常规修复|修复已知问题|修复若干问题|例行维护)(?:$|[\s：:·，。])/i.test(title))return false;
 if(/(?:SDK|(?:^|\s)API)\s*(?:v?\d+\.\d+|更新|升级|版本|release|changelog)|(?:模型路由|模型调度|model routing)(?:策略|规则|调整| updates?| changes?)/i.test(title))return false;
 return true;
}

function competitorBriefPage(head,toolbar,reports,now,term,diagnostics){
 var app=state.appUpdates||{},all=verifiedCompetitorFacts(competitorBriefRows(app,reports,state.social||{},now,(state.modelReleaseData||{}).platformIntegrations)).filter(creatorFacingUpdate),brands=term?[term]:creatorCompetitorBrands(app).slice().sort(function(a,b){var ai=competitorBriefPriority.indexOf(a),bi=competitorBriefPriority.indexOf(b);return (ai<0?999:ai)-(bi<0?999:bi)||a.localeCompare(b)});
 var filtered=all.filter(function(r){return brands.includes(r.brand)&&matches([r.brand,r.title,productReadingTitle(r.title),r.kind,r.note].join(' '))});
 function event(r){return '<div class="vendor-event"><time>'+esc(r.day.slice(5))+'</time><div class="vendor-event-main"><strong>'+esc(productReadingTitle(r.title))+'</strong><small>'+esc(competitorKindLabel(r.kind)+' · '+r.proof)+'</small>'+shownReading(r.note,'<small class="reading-summary">')+(r.researchTask?'<details class="vendor-note"><summary>'+esc(r.researchTask.method)+' · 建议实验</summary>'+(r.designAnalysis?'<p><strong>潜在痛点：</strong>'+esc(r.designAnalysis.pain)+'</p><p><strong>Renoise 构想：</strong>'+esc(r.designAnalysis.idea)+'</p><p><strong>最小验证：</strong>'+esc(r.designAnalysis.test)+'</p>':'')+researchHandoffMarkup(r.researchTask.text)+'</details>':'')+((r.alternates||[]).length?'<details class="vendor-note"><summary>补充证据</summary>'+r.alternates.map(function(a){return creatorLink(a.url,a.proof)}).join(' · ')+'</details>':'')+'</div>'+creatorLink(r.url,'原文')+'</div>'}
 function recentFor(brand){return filtered.filter(function(r){return r.brand===brand&&withinDays(r.day,7,new Date(now))})}
 function hasRecentFacts(brand){return all.some(function(r){return r.brand===brand&&withinDays(r.day,7,new Date(now))})}
 if(term){
  var week=recentFor(term),start=chinaDay(new Date(now-6*86400000)),end=chinaDay(new Date(now)),url=competitorBrandUrl(app,term);
  return head+toolbar+'<section class="competitor-brand-section overview-panel vendor-week" aria-labelledby="vendorWeekTitle"><div class="section-head"><div><h2 id="vendorWeekTitle">'+esc(term)+' · 近7天动态</h2><p>'+esc(start.slice(5)+' 至 '+end.slice(5))+'</p></div><span class="head-meta">'+week.length+' 条已核实动态 · '+creatorLink(url,'官网')+'</span></div>'+
  (week.map(event).join('')||'<p class="overview-empty">近7天没有可确认的动态；不代表该平台没更新。</p>')+
  '<details class="source-health"><summary>数据与信源</summary>'+competitorSourceReadMarkup(app,term,now,hasRecentFacts(term))+creatorCoverageMarkup('competitors',term)+creatorOfficialMarkup(now,term)+'</details></section>';
 }
 var traceRows=competitorModelTrace(term?filtered:all.filter(function(r){return matches([r.brand,r.title,r.kind,r.note].join(' '))}),state.modelReleases||[],now);
 // An internally tracked lead never substitutes for a public model release.
 // Targeted queries publish counts only, never claims of actual integration.
 if(!term){
  var watches=((app.targetedDiscovery||{}).queries||[]).filter(function(q){return q.modelWatch&&withinDays(q.publisherCalendarDay,7,new Date(now))});
  watches.forEach(function(q){
   var model=(state.modelReleases||[]).find(function(m){return m.modelFamilyId===q.modelFamilyId&&m.modelVersionId===q.modelVersionId&&m.publishedAt===q.publisherCalendarDay});
   if(!model||!matches([model.modelName,model.vendor].join(' ')))return;
   var trace=traceRows.find(function(x){return x.model.modelFamilyId===q.modelFamilyId&&x.model.modelVersionId===q.modelVersionId});
   if(!trace){var related=all.filter(function(r){return withinDays(r.day,7,new Date(now))&&(r.modelName?innovationModelKey(r.modelName)===innovationModelKey(model.modelName):competitorModelPattern(model.modelName).test(r.title))});trace={model:model,brands:Array.from(new Set(related.map(function(r){return r.brand}))),rows:related};traceRows.push(trace)}
   (trace.watchQueries||(trace.watchQueries=[])).push(q);
  });
 }
 var traces=traceRows.map(function(x){return '<article class="briefing-card vendor-model"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(x.model.publishedAt+' · '+x.model.vendor+' · '+x.brands.length+' 家有相关证据')+'</span><strong>'+esc(x.model.modelName+' · 接入与宣发')+'</strong><span class="vendor-response">'+(x.brands.length?x.brands:[]).map(function(brand){var rs=x.rows.filter(function(r){return r.brand===brand}),status=competitorResponseStatus(rs);return '<span class="vendor-response-item"><span class="vendor-dot '+esc(status.level)+'"></span><span><strong>'+esc(brand)+'</strong><small>'+esc(status.label+(status.day?' · '+status.day.slice(5):''))+'</small></span></span>'}).join('')+'</span></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded">'+creatorLink(x.model.url,'模型官方发布')+integrationEvidenceMarkup(x.earliest)+(x.watchQueries?'<p class="page-desc">专项定向发现：'+esc(x.watchQueries.map(function(q){return q.provider+' · '+(q.status==='unavailable'?'最近查询未成功':q.lastSuccessAt?'已查询':q.lastAttemptAt?'查询未成功':'待查询')}).join(' / '))+'。命中数量不等于接入证据。</p>':'')+x.brands.map(function(brand){return '<h3>'+esc(brand)+'</h3>'+x.rows.filter(function(r){return r.brand===brand}).map(event).join('')}).join('')+(!term?'<p class="page-desc">重点平台尚无相关证据：'+esc(competitorBriefPriority.concat(firstPartyProducts).filter(function(b){return !x.brands.includes(b)}).join('、')||'无')+'</p>':'')+'</div></details></article>'}).join('');
 var matrix=competitorMatrixRows(app,now,competitorMatrixReviewed);
 // Dated facts before same-day reports; observed signals separate.
 var orderedBrands=brands.slice().sort(function(a,b){var ar=recentFor(a),br=recentFor(b);var pa=competitorBriefPriority.indexOf(a),pb=competitorBriefPriority.indexOf(b);return (pa<0?99:pa)-(pb<0?99:pb)||String(br[0]&&br[0].day||'').localeCompare(String(ar[0]&&ar[0].day||''))||Number(br.length>0)-Number(ar.length>0)||brands.indexOf(a)-brands.indexOf(b)});
 var cards=orderedBrands.map(function(brand){
  var buckets=competitorRecentBuckets(filtered.filter(function(r){return r.brand===brand}),now),recent=buckets.primary,followup=buckets.followup;
  var evidence=matrix.filter(function(r){return r.brand===brand&&!r.day}),highlights=evidence.slice(0,3).map(function(r){return creatorLink(r.url,r.name)}).join(' · ');
  return '<section class="competitor-brand-section overview-panel"><div class="section-head"><h2>'+esc(brand)+'</h2><span class="head-meta">'+recent.length+' 条近3天 / '+(recent.length+followup.length)+' 条近7天 · '+creatorLink(competitorBrandUrl(app,brand),'官网')+'</span></div>'+(recent.slice(0,3).map(event).join('')||'<p class="overview-empty">近3天暂无记录</p>')+(recent.length>3?'<details class="source-health vendor-more"><summary>其余 '+(recent.length-3)+' 条近3天动态</summary>'+recent.slice(3).map(event).join('')+'</details>':'') +competitorSourceReadMarkup(app,brand,now,hasRecentFacts(brand))+(highlights?'<p class="vendor-highlights"><strong>现有能力</strong> '+highlights+'</p>':'')+(followup.length?'<details class="source-health vendor-more"><summary>第4–7天补缺 · '+followup.length+' 条</summary>'+followup.map(event).join('')+'</details>':'')+'</section>'
 }).join('');
 var firstParty=term?'':'<section class="briefing-digest-section"><div class="section-head"><h2>一手产品动态</h2></div><div class="vendor-grid">'+firstPartyProducts.map(function(brand){var rs=all.filter(function(r){return r.brand===brand&&withinDays(r.day,7,new Date(now))&&matches([r.brand,r.title,r.kind].join(' '))}),buckets=competitorRecentBuckets(rs,now),source=(app.sources||[]).find(function(s){return s.vendor===brand||brand==='即梦'&&s.id==='jimeng'}),url=source&&source.url||'';return '<section class="overview-panel"><div class="section-head"><h2>'+esc(brand)+'</h2>'+creatorLink(url,'官网')+'</div>'+(buckets.primary.slice(0,3).map(event).join('')||'<p class="overview-empty">近3天暂无记录</p>') +competitorSourceReadMarkup(app,brand,now,hasRecentFacts(brand))+(buckets.primary.length>3?'<details class="source-health"><summary>其余 '+(buckets.primary.length-3)+' 条近3天记录</summary>'+buckets.primary.slice(3).map(event).join('')+'</details>':'')+(buckets.followup.length?'<details class="source-health"><summary>第4–7天补缺 · '+buckets.followup.length+' 条</summary>'+buckets.followup.map(event).join('')+'</details>':'')+'</section>'}).join('')+'</div></section>';
 var originalCount=new Set(filtered.filter(function(r){return withinDays(r.day,7,new Date(now))}).map(function(r){return newsUrlKey(r.url)})).size;
 var active=brands.filter(function(b){return recentFor(b).length>0}).length,primaryActive=brands.filter(function(b){return recentFor(b).some(function(r){return withinDays(r.day,3,new Date(now))})}).length;
 return head+toolbar+(!term?modelAdoptionOpportunityMarkup(state.modelReleases||[],creatorRows([{name:'AIHOT',items:state.aihot.items||[]},{name:'AIPick',items:((state.aipick||{}).items||[]).concat((state.aipick||{}).hotTopics||[])}],now).concat(reports),app,state.social||{},now):'')+creatorPropagationMarkup(reports,state.modelReleases||[],all,now,term)+'<div class="vendor-overview-summary"><span><strong>'+primaryActive+'/'+brands.length+'</strong> 家有近3天记录</span><span><strong>'+active+'/'+brands.length+'</strong> 家有近7天记录</span><span><strong>'+traceRows.length+'</strong> 个模型响应追踪</span></div>'+(traces?'<section class="briefing-digest-section"><div class="section-head"><h2>重点模型 · 各平台接入与宣发</h2></div>'+traces+'</section>':'')+'<div class="briefing-original-links"><a href="?view=feeds&amp;briefing=hot">查看事件专题与报道合集 ↗</a></div><div class="section-head"><h2>近3天优先 · 近7天厂商动态</h2><span class="head-meta">'+originalCount+' 条已核实原文</span></div><div class="vendor-grid">'+cards+'</div>'+firstParty+curatedCreativeMarkup(now,term,filtered)+'<p class="page-desc">近3天为重点，4–7天补缺；更早的已核实历史在厂商发展史自然沉淀。暂无记录不等于没有更新；现有能力不计作近期上新。模型响应仅统计可关联记录，不代表全部平台已接入。</p><details class="source-health"><summary>数据与信源诊断</summary>'+diagnostics+creatorCoverageMarkup('competitors',term)+'<details><summary>官方来源与历史观察</summary>'+creatorOfficialMarkup(now,term)+'</details></details>';
}
// A private refresh supplements persisted evidence; an empty or failed
// upstream read must never erase the working production snapshot.
// Daily issue dates are reporting dates, never the original post date.
function competitorDigestItems(digest,now){
 var day=briefIssueDay(digest||{});
 if(!day||!withinDays(day,7,new Date(now)))return [];
 return ((digest||{}).items||[]).map(function(item){
  var links=Array.isArray(item.links)?item.links:[],original=creatorOriginalUrl(item.url||((links.find(function(l){return l.label==='原文'})||{}).url));
  if(!original||!item.title)return null;
  var u=new URL(original);
  if(['aihot.news','aipick.news','daily.juya.uk'].includes(u.hostname.replace(/^www\./,'')))return null;
  return {title:item.title,category:item.category,digestReportedOn:day,discoveredAt:day,links:{original:original},source:{name:item.sourceName||digest.source}};
 }).filter(Boolean);
}
function competitorReadItems(base,privateItems){
 return (Array.isArray(base)?base:[]).concat(Array.isArray(privateItems)?privateItems:[]);
}
// Observed official capabilities are context, not releases or access;
// collector logs remain the only live input.
var competitorMatrixBrands=creatorBrands.competitors.concat(['Unsloth']);
var competitorMatrixDimensions=[
 {id:'desktop',name:'桌面端与客户端',pattern:/桌面|客户端|desktop|macOS|Windows|Computer Use|操作电脑/i},
 {id:'canvas',name:'画布与工作流',pattern:/画布|canvas|workflow|工作流|node|节点/i},
 {id:'project',name:'项目与协作',pattern:/项目|协作|团队|共享|权限|project|collaborat|team workspace|sharing/i},
 {id:'asset',name:'资产与素材',pattern:/资产|素材|角色库|资源库|asset|media library|reference library/i},
 {id:'script',name:'剧本与分镜',pattern:/剧本|脚本|分镜|storyboard|screenplay|script writing/i},
 {id:'studio',name:'垂直 Studio',pattern:/Mangaka|漫画|漫剧|Short Drama Studio|Property Studio|Shorts Studio|Ads Studio|Cinema Studio|studio\b/i},
 {id:'image',name:'图像与角色',pattern:/角色|三视图|character|image (?:edit|generat)|图片(?:编辑|生成)|图像(?:编辑|生成)|reframe.*panel/i},
 {id:'video',name:'视频生成与预演',pattern:/白模|预演|3D.BOX|视频生成|video generat|camera control|运镜|镜头控制/i},
 {id:'editing',name:'剪辑与后期',pattern:/Editing Room|video edit|智能剪辑|剪辑|时间线|字幕|调色|修复|去水印|timeline|subtitle|upscal|relight/i},
 {id:'sound',name:'音频与对白',pattern:/audio|音频|音轨|对白|lip.sync|Intone|配音/i},
 {id:'agent',name:'Agent / Skills',pattern:/agent|Supercomputer|导演分身|TV Director|skills|Computer Use|Browser Use|操作电脑|操作浏览器/i},
 {id:'plugin',name:'插件与开放生态',pattern:/插件|plugin|extension|MCP|SDK|\bAPI\b|开发者/i},
 {id:'delivery',name:'导出与交付',pattern:/导出|下载|交付|export|render output|download/i},
 {id:'integration',name:'模型接入',pattern:null},
 {id:'other',name:'其他产品功能',pattern:null}
];
var competitorMatrixReviewed=[
 {brand:'即梦',name:'画布 CLI 1.6.0 · 导演工具箱与工作流',dimensions:['plugin','agent','canvas','video','sound'],url:'https://jimeng.jianying.com/tutorials/canvas-cli',reviewedOn:'2027-01-02',note:'官方日志 12/18：相机、风格、色卡与运镜预设；工作流模板查询、创建、实例化及保存前检查；上传素材可建节点。视频接入 Seedance 2.6/Flash、HappyWan Prime、Kling 4.5 Preview、PixVerse V7，音频 Labs V3/V4。仅为 CLI 版本记录，不等同所有端首次上线。超时先查原任务，避免重复提交。'},
 {brand:'Unsloth',name:'Creative Studio · 桌面图像视频音频工作区',dimensions:['desktop','image','video','sound'],url:'https://github.com/unslothai/unsloth/releases/tag/v0.1.944-beta',reviewedOn:'2027-01-01',note:'桌面 Beta 将图像、视频和音频创作合并；Mac Apple Silicon、Windows、Linux。12/30 版本发布，不代表各模型在所有机器上可运行。'},
 {brand:'Unsloth',name:'Creative Studio · 拼接与切换模型保留输入',dimensions:['desktop','editing','canvas'],url:'https://github.com/unslothai/unsloth/releases/tag/v0.1.945-beta',reviewedOn:'2027-01-01',note:'12/31 版本支持选择多个视频拼接；切换视频模型不再丢弃输入或中止正在生成的片段。版本日志说明，未实测。'},
 {brand:'即梦',name:'即梦桌面 · AE 可编辑片头',dimensions:['desktop','agent','plugin','editing'],url:'https://jimeng.jianying.com/tutorials/desktop-manual',reviewedOn:'2026-12-31',note:'手册 2.6.2：连接本地 After Effects，制作 5 秒竖屏片头；画布预览，AE 工程保留图层和关键帧。属于专用连接器，不等同 Computer Use；手册未给上线日。'},
 {brand:'ChatCut',name:'桌面端 · 外部 Agent 直连时间线',dimensions:['desktop','agent','plugin','editing'],url:'https://chatcut.io/zh/docs/changelog/2026-12-30-kling-4-5-multi-ref-local-agent-plugins-web-hdr-fixes',reviewedOn:'2026-12-31',note:'12/30 日志：Cursor、Codex 本地等七款通过本地 MCP 访问素材、编辑时间线并导出。与云端网页插件分开；以 Desktop 版本和插件文档为准。'},
 {brand:'即梦',name:'即梦桌面 · Computer Use（操作电脑）',dimensions:['desktop','agent'],url:'https://jimeng.jianying.com/tutorials/desktop-manual',reviewedOn:'2026-12-31',note:'官方手册 2.9：支持的客户端版本在本地会话中选择操作电脑，经授权操作应用；示例用剪映剪辑。核对日不是上线日。'},
 {brand:'即梦',name:'即梦桌面 · Browser Use 与应用连接器',dimensions:['desktop','agent','plugin'],url:'https://jimeng.jianying.com/tutorials/desktop-manual',reviewedOn:'2026-12-31',note:'官方桌面手册列出浏览器操作、Blender、After Effects、ComfyUI 等连接器；不推定每个客户端版本均支持。'},
 {brand:'OiiOii',name:'画布式镜头编辑器',dimensions:['canvas','editing'],url:'https://www.oiioii.ai/zh/changelog',reviewedOn:'2026-11-28',note:'官方 v4.0 日志明确说明自由画布与单镜头重生成；日志仅标2026年2月，不当作近期上新。'},
 {brand:'TapNow',name:'Agentic Creative Canvas',dimensions:['canvas','agent'],url:'https://docs.tapnow.ai/en/docs/new-canvas/meet-the-new-canvas',reviewedOn:'2026-11-28',note:'官方画布指南；Agent 对话及画布创作。非本周上新。'},
 {brand:'TapNow',name:'画布项目管理',dimensions:['project'],url:'https://docs.tapnow.ai/zh/docs/projects/manage-canvases',reviewedOn:'2026-11-28',note:'官方项目管理指南。'},
 {brand:'Renoise',name:'Canvas · 素材、生成与视频编辑',dimensions:['canvas','asset','editing'],url:'https://renoise.ai/docs/canvas-guide',reviewedOn:'2026-11-28',note:'国际站官方文档；国内站未独立实测。'},
 {brand:'ShotLab',name:'ShotLab 创作画布 / CLI',dimensions:['canvas','plugin'],url:'https://www.xinpianchang.com/open-platform?from=navigator',reviewedOn:'2026-11-28',note:'新片场官方开放平台展示画布 CLI。'},
 {brand:'Updream',name:'画布与 3D 预演台',dimensions:['canvas','video'],url:'https://www.updream.cn/',reviewedOn:'2026-11-28',note:'官网入口；编辑器未实测。'},
 {brand:'Updream',name:'剧本、角色与分镜',dimensions:['script','image'],url:'https://www.updream.cn/',reviewedOn:'2026-11-28',note:'官网展示创作入口。'},
 {brand:'OiiOii',name:'多视角角色设计',dimensions:['image','asset'],url:'https://www.oiioii.ai/zh/features/character-design',reviewedOn:'2026-11-28',note:'官方角色功能说明。'},
 {brand:'OiiOii',name:'动画创作 Agent',dimensions:['agent','studio'],url:'https://www.oiioii.ai/zh/',reviewedOn:'2026-11-28',note:'官方产品说明。'},
 {brand:'Flova',name:'视频 Agent / 分镜与画布编辑',dimensions:['canvas','agent','script','editing'],url:'https://www.flova.ai/en/docs/introduction/understanding-flova/',reviewedOn:'2026-11-28',note:'官方创作流程文档。'},
 {brand:'Higgsfield',name:'Mangaka · 漫画工作台',dimensions:['studio','image'],url:'https://higgsfield.ai/blog/higgsfield-introduces-mangaka',reviewedOn:'2026-11-28',note:'官方介绍角色、场景、道具复用及画格编辑。'},
 {brand:'Higgsfield',name:'Canvas',dimensions:['canvas'],url:'https://higgsfield.ai/canvas',reviewedOn:'2026-11-28',note:'官网导航显示入口；未实测节点范围。'},
 {brand:'LibTV',name:'LibTV 画布',dimensions:['canvas'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官方首页展示画布入口。'},
 {brand:'LibTV',name:'LibTV 3D-BOX',dimensions:['video'],url:'https://www.libtv.com/3d-box',reviewedOn:'2026-11-28',note:'官方说明含搭景、站位及手绘运镜；未实测镜头参数。'},
 {brand:'LibTV',name:'LibTV Agent BETA',dimensions:['agent'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官方首页展示 Beta 入口。'},
 {brand:'LibTV',name:'音频生成',dimensions:['sound'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官方首页列出能力；未实测具体音频工具。'},
 {brand:'LibTV',name:'智能剪辑',dimensions:['editing'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官方首页列出能力；未实测。'},
 {brand:'LibTV',name:'项目',dimensions:['project'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官网显示入口；未实测内部功能。'},
 {brand:'LibTV',name:'资产',dimensions:['asset'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官网显示入口；未实测内部功能。'},
 {brand:'LibTV',name:'插件',dimensions:['plugin'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官网显示入口；未实测内部功能。'},
 {brand:'LibTV',name:'视频生成',dimensions:['video'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官网显示入口；未实测内部功能。'},
 {brand:'LibTV',name:'图片生成',dimensions:['image'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官网显示入口；未实测内部功能。'},
 {brand:'LibTV',name:'剧本生成',dimensions:['script'],url:'https://www.libtv.com/',reviewedOn:'2026-11-28',note:'官网显示入口；未实测内部功能。'}
];
function platformSpecLabel(spec){
 if(!spec||typeof spec!=='object')return '';
 var parts=[];
 var resolutions=Array.isArray(spec.resolutions)?spec.resolutions.filter(function(x){return typeof x==='string'&&/^(?:\d{3,4}p|1(?:\.5)?K|2K|4K)$/.test(x)}).slice(0,8):[];
 if(resolutions.length)parts.push('输出 '+resolutions.join('/'));
 if(typeof spec.durationSeconds==='string'&&/^\d{1,3}(?:[-/]\d{1,3})*$/.test(spec.durationSeconds))parts.push(spec.durationSeconds.replace(/-/g,'–')+' 秒');
 [['omniReferenceMax','混合参考最多'],['imageReferenceMax','图像参考最多'],['referenceMax','参考最多']].forEach(function(pair){var n=spec[pair[0]];if(Number.isInteger(n)&&n>0&&n<=100)parts.push(pair[1]+n+' 个')});
 if(spec.nativeAudio===true)parts.push('标注原生音频');
 if(Array.isArray(spec.projectRestrictions)&&spec.projectRestrictions.includes('new-projects'))parts.push('含新项目限制');
 if(Array.isArray(spec.projectRestrictions)&&spec.projectRestrictions.includes('old-projects'))parts.push('含旧项目限制');
 return parts.length?'平台文档 · '+parts.join(' · '):'';
}
function competitorMatrixRows(app,now,reviewed){
 app=app||{};var seen=new Map(),rows=[],sources=app.sources||[];
 function add(row){
  var name=String(row.name||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  var key=[row.brand,name,row.day?'dated':'surface',row.day||''].join('|');
  var old=seen.get(key);
  if(old){
   old.dimensions=Array.from(new Set(old.dimensions.concat(row.dimensions)));
   if(row.url!==old.url&&!old.alternates.some(function(x){return x.url===row.url}))old.alternates.push({url:row.url,kind:row.kind,day:row.day||row.reviewedOn});
   return;
  }
  row.alternates=[];seen.set(key,row);rows.push(row);
 }
 (app.events||[]).forEach(function(e){
  if(!productDatedEvent(e)||!e.featureName||!e.publisherCalendarDay||!withinDays(e.publisherCalendarDay,30,new Date(now)))return;
  var source=sources.find(function(s){return s.id===e.sourceId&&s.role==='competitor'}),brand=source&&source.vendor,url=creatorOriginalUrl(e.sourceUrl);
  if(!competitorMatrixBrands.includes(brand)||!url||/折扣|促销|积分|价格|discount|coupon|pricing|credits|contest|giveaway|black friday/i.test(e.featureName))return;
  var dimensions=e.updateType==='model-integration'?['integration']:competitorMatrixDimensions.filter(function(x){return x.pattern&&x.pattern.test(e.featureName+' '+(e.productArea||''))}).map(function(x){return x.id});
  add({brand:brand,name:e.featureName,dimensions:dimensions.length?dimensions:['other'],url:url,day:chinaDay(e.publisherCalendarDay),kind:productEventProof(e),note:e.claimType==='first-party-developer-change'?'官方功能合并记录，不代表网页上线或模型接入。':e.claimType==='first-party-plugin-release'?'官方插件版本发布记录，不代表网页功能上线日。':'日志记录，不代表当前仍可用。'});
 });
 sources.filter(function(s){return s.type==='product-surface'&&s.role==='competitor'&&competitorMatrixBrands.includes(s.vendor)}).forEach(function(source){
  Object.values(source.entries||{}).filter(function(e){return e.claimType==='first-party-product-surface'&&e.visibleInLatestRead===true&&e.featureName&&e.lastObservedAt}).forEach(function(e){
   var url=creatorOriginalUrl(e.featureUrl||source.url);if(!url||/^(独家首发|模型上新|View all presets)$/i.test(e.featureName))return;
   var dimensions=e.productArea==='官方模型目录'||/模型上新|模型接入|模型上线|已接入|独家首发/i.test(e.featureName)?['integration']:competitorMatrixDimensions.filter(function(x){return x.pattern&&x.pattern.test(e.featureName)}).map(function(x){return x.id});
   add({brand:source.vendor,name:e.featureName,dimensions:dimensions.length?dimensions:['other'],url:url,day:null,reviewedOn:chinaDay(e.lastObservedAt),kind:e.surfaceStage==='coming-soon'?'官方预告 · 未上线':'官网自动观察',platformSpec:platformSpecLabel(e.platformSpecs),note:'最近成功读取的公开入口，不代表发布日期或登录后的完整功能。'});
  })
 });
 (reviewed||[]).forEach(function(x){if(competitorMatrixBrands.includes(x.brand)&&creatorOriginalUrl(x.url))add(Object.assign({},x,{kind:'官网观察',day:null}))});
 return rows.sort(function(a,b){return String(b.day||'').localeCompare(String(a.day||''))||a.name.localeCompare(b.name)});
}
var competitorMatrixFocus='all';
function competitorMatrixPage(tabs){
 var app=state.appUpdates||{},rows=competitorMatrixRows(app,Date.now(),competitorMatrixReviewed),sources=app.sources||[],dimensions=competitorMatrixDimensions.filter(function(dim){return competitorMatrixFocus==='all'||dim.id===competitorMatrixFocus});
 var select='<label class="compact-select">能力筛选<select data-matrix-focus aria-label="筛选能力维度"><option value="all">全部能力</option>'+competitorMatrixDimensions.map(function(dim){return '<option value="'+esc(dim.id)+'" '+(competitorMatrixFocus===dim.id?'selected':'')+'>'+esc(dim.name)+'</option>'}).join('')+'</select></label>';
 var body=dimensions.map(function(dim){
  return '<tr><th scope="row">'+esc(dim.name)+'</th>'+competitorMatrixBrands.map(function(brand){
   var cell=rows.filter(function(x){return x.brand===brand&&x.dimensions.includes(dim.id)&&matches([brand,dim.name,x.name,x.note].join(' '))});
   function entry(x){return '<div class="matrix-feature">'+creatorLink(x.url,productReadingTitle(x.name))+'<small>'+esc(x.day?x.kind+' · '+x.day.slice(5):x.kind==='官方预告 · 未上线'?'官方预告 · 未上线':'官网观察 · 非上新')+'</small>'+(x.platformSpec?'<small>'+esc(x.platformSpec)+'</small>':'')+(x.alternates.length?'<details class="matrix-evidence"><summary>补充证据 '+x.alternates.length+' 条</summary>'+x.alternates.map(function(e){return creatorLink(e.url,e.kind+' · '+(e.day||'日期未确认'))}).join('')+'</details>':'')+'</div>'}
   return '<td>'+(cell.length?cell.slice(0,2).map(entry).join('')+(cell.length>2?'<details><summary>另 '+(cell.length-2)+' 条</summary>'+cell.slice(2).map(entry).join('')+'</details>':''):'<small class="matrix-unknown" aria-label="当前未观察">—</small>')+'</td>'
  }).join('')+'</tr>'
 }).join('');
 var health=competitorMatrixBrands.map(function(brand){var ss=sources.filter(function(s){return s.vendor===brand&&s.role==='competitor'});return '<p>'+esc(brand+' · '+(ss.length?ss.map(function(s){return s.type==='navigation-only'?'官网入口 · 功能日志未读':s.lastSuccessAt?'最近成功 '+overviewTime(s.lastSuccessAt):'尚无成功采集'}).join(' / '):'暂无已配置官方日志'))+'</p>'}).join('');
 return pageHead('行业简报','从官方功能证据横向比较创作平台，发现值得进一步验证的能力。','功能矩阵 · '+competitorMatrixBrands.length+' 家')+'<div class="tabs briefing-tabs" role="group" aria-label="简报来源">'+tabs+'</div><p class="page-desc">整个平台的近30天官方功能更新 + 已核查官网能力，不限于画布。新增产品形态无法匹配时仍保留在其他产品功能。未观察不等于不支持；官网观察不是发布日期，也不是实际功能测试。</p><div class="matrix-controls">'+select+'<span class="head-meta">— 暂无证据 · 不代表不支持</span></div><p class="matrix-scroll-hint">左右滑动比较厂商，左侧能力维度保持可见。</p><div class="competitor-matrix-wrap" tabindex="0" role="region" aria-label="竞品功能矩阵，可横向滚动"><table class="competitor-matrix"><thead><tr><th scope="col">能力维度</th>'+competitorMatrixBrands.map(function(x){return '<th scope="col">'+esc(x)+'</th>'}).join('')+'</tr></thead><tbody>'+body+'</tbody></table></div><details class="source-health"><summary>来源覆盖与局限</summary>'+health+'<p>其他关注平台仍在竞品动态定向发现中；尚未进入本矩阵，不代表不关注。</p></details>'
}
