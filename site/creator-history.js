// Read-only model and product history projections and pages.
// Shared read-only history projection: no duplicate snapshot or copied release facts.
var chronicleVendorAliases={"anthropic":"anthropic","deepseek":"deepseek","elevenlabs":"elevenlabs","google":"google","google deepmind":"google","meta":"meta","meta superintelligence labs":"meta","midjourney":"midjourney","minimax":"minimax","openai":"openai","pixverse / 爱诗科技":"pixverse","suno":"suno","xai":"xai","字节跳动 seed":"bytedance","字节跳动 seed / 即梦":"bytedance","快手":"kuaishou","kling ai":"kuaishou","昆仑万维":"mureka","智谱 / z.ai":"zhipu","月之暗面 / moonshot ai":"kimi","生数科技":"shengshu","腾讯混元":"tencent","阿里巴巴":"qwen","阿里巴巴通义千问":"qwen","阿里巴巴通义万相":"qwen","alibaba cloud model studio":"qwen","sand.ai":"sandai","cursor":"cursor","anysphere":"cursor"};

var productChronicleIds={Higgsfield:'product-higgsfield',LibTV:'product-libtv',TapNow:'product-tapnow',OiiOii:'product-oiioii',Flova:'product-flova',ShotLab:'product-shotlab',Updream:'product-updream',Renoise:'product-renoise','即梦':'product-jimeng',Dreamina:'product-dreamina',Gemini:'product-gemini'};
var productChronicleCategories=[['all','全部'],['integration','模型接入'],['workflow','Agent / 工作流'],['tools','创作工具'],['delivery','协作 / 交付'],['other','其他重大功能']];
function chronicleModelTopic(family){
 return chronicleVendorAliases[String(family&&family.vendor||'').trim().toLowerCase()]||null;
}
function chronicleDay(day){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 var parsed=new Date(day+'T00:00:00Z');
 return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===day&&day<=chinaDay(Date.now());
}
function chronicleReleaseNode(family,version,topicId){
 var e=version.releaseEvidence||{},day=String(e.publishedAt||'').slice(0,10),url=creatorOriginalUrl(e.sourceUrl);
 if(!family.id||!version.id||!version.name||!e.eventId||!url||!e.verifiedAt||!chronicleDay(String(e.verifiedAt).slice(0,10))||!chronicleDay(day)||version.releaseDate&&String(version.releaseDate).slice(0,10)!==day||e.chronicleTopicId&&e.chronicleTopicId!==topicId||/pending|unverified/i.test(String(e.verificationStatus||'')))return null;
 if(e.verificationMethod==='automatic-dual-official'&&(!Array.isArray(e.corroboratingSources)||e.corroboratingSources.length<2))return null;
 return {date:day,kind:'模型发布',title:(e.modelName||version.name)+' 发布',summary:e.summary||'',url:url,sourceName:e.sourceName,verificationStatus:'已核实：模型库发布证据',verificationDate:e.verifiedAt,canonicalReleaseEventId:e.eventId,modelCategory:[e.category||family.category],modelMentions:[{modelFamilyId:family.id,modelVersionId:version.id,matchedName:e.modelName||version.name}],...(e.verificationMethod==='automatic-dual-official'?{autoCollected:true,verificationMethod:e.verificationMethod,automaticReleaseEventId:e.eventId,corroboratingSources:e.corroboratingSources}:{}),canonicalAuditId:e.chronicleAuditId||''};
}
function chronicleSameRelease(existing,node){
 if(!publishedChronicleNode(existing)||existing.date!==node.date)return false;
 if(node.canonicalAuditId&&existing.auditId===node.canonicalAuditId)return true;
 if(existing.automaticReleaseEventId===node.canonicalReleaseEventId||existing.canonicalReleaseEventId===node.canonicalReleaseEventId)return true;
 var ref=node.modelMentions[0],matchesRef=(existing.modelMentions||[]).some(function(r){return r.modelFamilyId===ref.modelFamilyId&&r.modelVersionId===ref.modelVersionId});
 return matchesRef&&newsUrlKey(existing.url)===newsUrlKey(node.url)&&!/预览|预告|测试|默认|公测|服务开放|API|preview|alpha|beta/i.test(existing.title||'');
}
function productChronicleCategory(e){
 if(e.updateType==='model-integration')return 'integration';
 var name=e.featureName+' '+(e.productArea||'');
 if(/collab|team|export|deliver|sharing|asset library|协作|交付|导出|资产库/i.test(name))return 'delivery';
 if(/agent|canvas|workflow|skill|project|quick chat|画布|工作流|智能体|项目/i.test(name))return 'workflow';
 if(/studio|video|image|audio|music|editing|camera|shot|scene|upscal|relight|generation|frame|漫画|分镜|镜头|剪辑|生成|音频/i.test(name))return 'tools';
 return 'other';
}
function productChronicleDate(e){
 if(!e)return '';
 if(productDatedEvent(e)&&chronicleDay(e.publisherCalendarDay))return e.publisherCalendarDay;
 var month=e.publisherCalendarMonth;
 return e.claimType==='first-party-product-milestone'&&e.datePrecision==='month'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')&&month<=chinaDay(Date.now()).slice(0,7)?month:'';
}
function productChronicleEligible(e){
 if(!e||!productChronicleDate(e)||!e.featureName||!['model-integration','product-release','product-feature','product-improvement','product-update'].includes(e.updateType))return false;
 if(/pricing|discount|coupon|credits|giveaway|contest|black friday|promotion|trailer|showcase|demo video|tutorial|academy|bug fix|profile management|unread conversation|conversation allowance|next.message suggestions|jump between turns|predict your next message|remember project grid layout|价格|积分|优惠|促销|宣传片|宣传视频|教程|修复bug|修复漏洞/i.test(e.featureName))return false;
 return true;
}
function productChronicleModelRefs(e,models){
 if(e.updateType!=='model-integration')return [];
 var refs=[];
 (models||[]).forEach(function(f){(f.versions||[]).forEach(function(v){if(v.name&&competitorModelPattern(v.name).test(e.featureName))refs.push({modelFamilyId:f.id,modelVersionId:v.id,matchedName:v.name})})});
 return refs.length===1?refs:[];
}
function reviewedProductHistoryClaim(e){return !!e&&['corroborated-product-milestone','corroborated-product-observation','reviewed-dated-product-evidence'].includes(e.claimType)}
function productCapabilityClaim(e){return !!e&&e.claimType==='first-party-documented-capability'}
function productChronicleCurrentRows(app,brand){
 app=app||{};var rows=[],seen=new Set(),sources=(app.sources||[]).filter(function(s){return ['competitor','first-party'].includes(s.role)&&(s.vendor==='字节跳动'&&/^jimeng/.test(s.id)?'即梦':s.vendor)===brand});
 function add(title,url,day,note,proof){url=creatorOriginalUrl(url);if(!title||!url||!chronicleDay(day))return;var key=innovationModelKey(title);if(seen.has(key))return;seen.add(key);rows.push({title:title,url:url,day:day,note:note,proof:proof})}
 (app.reviewedObservations||[]).filter(function(e){return e.brand===brand&&productCapabilityClaim(e)&&e.releaseDate===null&&['官方公开文档','官方社媒说明'].includes(e.observationMethod)}).forEach(function(e){var source=sources.find(function(s){return s.id===e.sourceId}),url=creatorOriginalUrl(e.sourceUrl),official=source&&creatorOriginalUrl(source.url);if(url&&official&&(e.observationMethod==='官方社媒说明'?url===official:new URL(url).hostname===new URL(official).hostname))add(e.title,url,e.observedOn,e.note,e.observationMethod)});
 sources.filter(function(s){return s.type==='product-surface'}).forEach(function(s){Object.values(s.entries||{}).filter(function(e){return e.claimType==='first-party-product-surface'&&e.visibleInLatestRead===true&&!['coming-soon','lifecycle-notice'].includes(e.surfaceStage)&&e.productArea!=='官方模型目录'&&e.productArea!=='公开导航入口'}).forEach(function(e){add(e.featureName,e.featureUrl||s.url,chinaDay(e.lastObservedAt),'最近成功读取时可见，不代表当前仍可用或已登录实测。','自动官网观察')})});
 return rows;
}
function productChronicleCurrentMarkup(app,brand){
 var rows=productChronicleCurrentRows(app,brand);
 return '<section class="overview-panel"><div class="section-head"><div><h2>当前功能图谱</h2><p>独立于有日期的发展史；仅展示官方文档或上次成功读取时可见的功能，不代表首发日期、实际开放或实时可用。</p></div><span class="head-meta">'+rows.length+' 条能力证据</span></div><div class="briefing-list">'+(rows.map(function(r){return '<article class="overview-row"><div class="overview-row-main"><div class="overview-row-meta">'+esc(r.proof+' · 核对 '+r.day)+'</div><h3>'+esc(r.title)+'</h3><p>'+esc(r.note||'')+'</p></div>'+creatorLink(r.url,'证据原文')+'</article>'}).join('')||empty('当前尚无经过核对的功能说明；不是没有功能。'))+'</div></section>';
}
function productChronicleTopics(app,models){
 app=app||{};var sources=app.sources||[],nodes=new Map(),indexed=new Map(),seen=new Set();
 (app.events||[]).forEach(function(e){
  if(!productChronicleEligible(e))return;
  var source=sources.find(function(s){return s.id===e.sourceId}),brand=source&&(source.vendor==='字节跳动'&&/^jimeng/.test(source.id)?'即梦':source.vendor);
  if(!source||!productChronicleIds[brand]||!['competitor','first-party'].includes(source.role))return;
  var url=creatorOriginalUrl(e.sourceUrl),official=creatorOriginalUrl(source.url);
  if(!url||!official||new URL(url).hostname!==new URL(official).hostname)return;
  if(e.claimType==='first-party-developer-change'&&(source.type!=='github-feature-merge'||!url.startsWith(official.replace(/\/$/,'')+'/pull/')||!/\/pull\/[1-9][0-9]*$/.test(url)||e.updateType!=='product-feature'))return;
  if(e.claimType==='first-party-plugin-release'){var root=official.replace(/\/$/,'');var commit=source.type==='github-plugin-release'&&url.startsWith(root+'/commit/')&&/\/commit\/[a-f0-9]{40}$/.test(url);var tag=source.id==='renoise-plugin-releases'&&source.type==='github-tag-release'&&url===root+'/releases/tag/renoise--v'+e.productVersion&&/^\d+\.\d+\.\d+$/.test(e.productVersion||'');if(!commit&&!tag)return;}
  var eventDay=productChronicleDate(e),key=[brand,eventDay,String(e.featureName).normalize('NFKC').trim().toLowerCase(),e.updateType].join('|');
  if(seen.has(key))return;seen.add(key);
  var kinds={'model-integration':'模型接入','product-release':'产品发布','product-feature':'新功能','product-improvement':'能力改进','product-update':'功能更新'};
  var row={date:eventDay,title:productReadingTitle(e.featureName),kind:kinds[e.updateType],url:url,readingSummary:productReadingSummary(e,models),summary:[e.productVersion?'版本 '+e.productVersion:'',e.productArea||'',(e.claimType==='first-party-developer-change'?'官方 Skills 功能合并日期；不代表网页功能上线或模型接入。':e.claimType==='first-party-plugin-release'?'GitHub 官方插件版本发布记录；不代表网页功能上线日。':e.datePrecision==='month'?'官方日志仅标注月份；不推断具体日期。':'官方日志日期；不代表当前仍可用。')].filter(Boolean).join(' · '),verificationStatus:'已核实：'+productEventProof(e),productCategory:productChronicleCategory(e),modelMentions:productChronicleModelRefs(e,models),sourceEventId:e.id||key};
  if(!nodes.has(brand))nodes.set(brand,[]);nodes.get(brand).push(row);
 });
 // Reviewed media milestones use the existing persisted observation lane; they
 // never count as official changelog, integration, or recent observation.
 (app.reviewedObservations||[]).forEach(function(e){
  if(!reviewedProductHistoryClaim(e))return;
  if(e.claimType==='reviewed-dated-product-evidence'){
   var day=e.historicalEvidenceDate,src=sources.find(function(s){return s.id===e.sourceId&&s.vendor===e.brand&&['competitor','first-party'].includes(s.role)}),u=creatorOriginalUrl(e.sourceUrl),proof=creatorOriginalUrl(e.verificationUrl),method=e.observationMethod;
   if(!src||!productChronicleIds[e.brand]||!u||!chronicleDay(day)||!chronicleDay(e.observedOn)||e.observedOn<day||e.releaseDate!==null||!e.id||!e.title||!e.note||!e.featureName||!['product-release','product-feature','product-improvement','product-update','model-integration'].includes(e.updateType))return;
   var media=method==='媒体交叉报道 · 历史可见日期',social=method==='官方社媒原帖（公开索引）',official=method==='官方公告发布日期';
   if(media?(!proof||new URL(u).hostname===new URL(proof).hostname):(!(social||official)||src.type!=='navigation-only'||u!==creatorOriginalUrl(src.url)))return;
   if(!productChronicleEligible(Object.assign({},e,{claimType:'first-party-product-changelog',publisherCalendarDay:day})))return;
   var key=[e.brand,day,e.featureName,e.updateType].join('|');if(seen.has(key))return;seen.add(key);
   // Index-only evidence is a curated research reference, not a published history
   // node. Keep it out of the shared verified timeline/count/search projection.
   var lane=social?indexed:nodes,rows=lane.get(e.brand)||[];
   rows.push({date:day,title:e.title,kind:media?'历史披露':social?'社媒索引':'官方公告',url:u,verificationUrl:proof,summary:e.note,verificationStatus:media?'已核实：媒体交叉报道 · 非首发日期':social?'仅公开索引 · 原页待复核':'已核实：官方公告 · 非全量开放日期',verificationDate:e.observedOn,productCategory:productChronicleCategory(e),sourceEventId:e.id,reviewedProductHistory:true,historicalObservation:true,publisherEvidence:true,externalUnreviewed:social,indexedSocialEvidence:social});
   lane.set(e.brand,rows);return;
  }
  var observed=e.claimType==='corroborated-product-observation',historyDay=observed?e.historicalEvidenceDate:e.releaseDate;
  if((observed?(e.releaseDate!==null||e.observationMethod!=='媒体交叉实测 · 历史可见日期'||e.updateType==='product-release'):e.observationMethod!=='媒体交叉报道 · 原始官方发布页未取得')||!chronicleDay(historyDay)||!chronicleDay(e.observedOn)||e.observedOn<historyDay||!e.id||!e.title||!e.featureName||!e.note||!['product-release','product-feature','product-improvement','product-update'].includes(e.updateType))return;
  var source=sources.find(function(s){return s.id===e.sourceId&&((s.vendor===e.brand&&s.role==='competitor')||(e.brand==='即梦'&&s.vendor==='字节跳动'&&s.id==='jimeng'&&s.type==='visible-model-labels'))}),url=creatorOriginalUrl(e.sourceUrl),proof=creatorOriginalUrl(e.verificationUrl);
  if(!source||!productChronicleIds[e.brand]||!url||!proof||new URL(url).hostname.replace(/^www\.|^m\./,'')===new URL(proof).hostname.replace(/^www\.|^m\./,''))return;
  if(!productChronicleEligible(Object.assign({},e,{claimType:'first-party-product-changelog',publisherCalendarDay:historyDay})))return;
  var rows=nodes.get(e.brand)||[],key=[e.brand,historyDay,String(e.featureName).normalize('NFKC').trim().toLowerCase(),e.updateType].join('|');
  if(seen.has(key)||rows.some(function(r){return r.date===historyDay&&r.title===e.title}))return;
  seen.add(key);
  rows.push({date:historyDay,title:e.title,kind:observed?'截至该日已实测':e.kind||'产品发布',url:url,verificationUrl:proof,summary:e.note,verificationStatus:observed?'已核实：交叉实测 · 非首发日期':'已核实：媒体交叉报道（非官方日志）',verificationDate:e.observedOn,productCategory:productChronicleCategory(e),sourceEventId:e.id,reviewedProductHistory:true,historicalObservation:observed});
  nodes.set(e.brand,rows);
 });
 return trackingBrands.filter(function(brand){return brand!=='Gemini'}).map(function(brand){
  var own=sources.filter(function(s){return (s.vendor===brand||brand==='即梦'&&s.vendor==='字节跳动'&&/^jimeng/.test(s.id))&&creatorOriginalUrl(s.url)}),url=(own.find(function(s){return /changelog/.test(s.type||'')})||own[0]||{}).url||competitorSites[brand]||'';
  return {id:productChronicleIds[brand],name:brand,group:'创作平台',description:'面向 Renoise 产品设计研究的模型接入、创作工具与工作流演进。仅展示有明确官方日期或经过交叉核对的重大历史节点；未收录不代表没有更新。',topicUrl:url,milestones:nodes.get(brand)||[],indexedEvidence:indexed.get(brand)||[],productBrand:brand};
 });
}
function chronicleTopics(raw,models,app){
 var topics=(raw||[]).filter(function(t){return t.group==='公司与模型'}).map(function(t){return Object.assign({},t,{milestones:(t.milestones||[]).slice()})}),byId=new Map(topics.map(function(t){return [t.id,t]}));
 (models||[]).forEach(function(f){
  var id=chronicleModelTopic(f),topic=byId.get(id);if(!topic)return;
  (f.versions||[]).forEach(function(v){
   var node=chronicleReleaseNode(f,v,id);
   if(!node)return;
   var at=topic.milestones.findIndex(function(x){return chronicleSameRelease(x,node)});
   if(at<0){topic.milestones.push(node);return}
   var existing=topic.milestones[at],refs=(existing.modelMentions||[]).slice();
   node.modelMentions.forEach(function(ref){if(!refs.some(function(r){return r.modelFamilyId===ref.modelFamilyId&&r.modelVersionId===ref.modelVersionId}))refs.push(ref)});
   topic.milestones[at]=Object.assign({},existing,{modelMentions:refs});
  });
 });
 return topics.concat(productChronicleTopics(app,models));
}
function currentChronicleTopics(){return chronicleTopics(state.topics,state.models,state.appUpdates);}

function productIndexedEvidenceMarkup(t){
 var rows=(t.indexedEvidence||[]).slice().sort(function(a,b){return b.date.localeCompare(a.date)});
 if(!rows.length)return '';
 return '<section class="overview-panel"><div class="section-head"><div><h2>补充研究资料 · 社媒公开索引</h2><p>仅核对公开索引，原帖尚未直连复核；不计已核验历史、不进入正式发布或全局事件搜索。</p></div><span class="head-meta">'+rows.length+' 条</span></div><div class="briefing-list">'+rows.map(function(r){return '<article class="overview-row"><div class="overview-row-main"><div class="overview-row-meta">'+esc(r.date+' · '+r.verificationStatus)+'</div><h3>'+esc(r.title)+'</h3><p>'+esc(r.summary)+'</p></div>'+creatorLink(r.url,'尝试打开原帖')+(r.verificationUrl?creatorLink(r.verificationUrl,'补充报道'):'')+'</article>'}).join('')+'</div></section>';
}
function topicCard(t){
 var brand=t.group==='内容类型'?'<span class="brand-box topic-type-icon topic-type-'+esc(t.id)+'">'+icon(t.icon||'book')+'</span>':t.group==='技术方向'?'<span class="brand-box topic-brand-icon topic-brand-'+esc(t.id)+'">'+icon(({agent:'brain',coding:'code',multimodal:'spark','image-gen':'image',video:'video',voice:'music','open-source':'layers'})[t.id]||'spark')+'</span>':(t.domain||t.chronicleSourceUrl||t.topicUrl)?brandBox(t.name,t.domain?'https://'+t.domain:(t.chronicleSourceUrl||t.topicUrl),t.id):'<span class="brand-box">'+icon('book')+'</span>';
 var counts=topicMilestoneCounts(t),cap=t.productBrand?productChronicleCurrentRows(state.appUpdates,t.productBrand).length:0;var nodeCount=t.productBrand?'<small class="topic-count">'+(counts.verified?'历史 '+counts.verified+' 条':(t.indexedEvidence||[]).length?'索引 '+t.indexedEvidence.length+' 条':'历史待补')+' · '+(cap?'能力 '+cap+' 条':'能力待核')+'</small>':t.group==='公司与模型'?'<small class="topic-count">'+(counts.verified?counts.verified+' 个已核验节点':'历史待补')+'</small>':'';
 return '<button class="topic-card" data-topic="'+esc(t.id)+'">'+brand+'<span style="min-width:0"><strong>'+esc(t.name)+'</strong>'+nodeCount+'</span><span class="topic-arrow" aria-hidden="true">'+icon('chevron')+'</span></button>'
}

function topicMilestoneMarkup(record){
 record=record||currentChronicleTopics().find(function(x){return x.id===state.activeTopic});
 var rows=publishedChronicleRows(record).filter(function(x){return topicEventCategoryMatches(x,state.topicCategory,record)&&matches([x.title,x.readingSummary,x.summary,x.date].join(' '))&&(state.topicYear==='all'||String(x.date).slice(0,4)===state.topicYear)}).sort(function(a,b){return b.date.localeCompare(a.date)});
 if(!rows.length)return '<div class="topic-milestone-empty">'+(publishedChronicleRows(record).length?'当前筛选暂无匹配的历史节点。':'历史日期证据待补，不代表该平台没有更新。'+(record&&record.productBrand?' 请查看功能图谱和来源入口。':''))+'</div>';
 var yearStats=new Map();rows.forEach(function(x){var y=x.date.slice(0,4),s=yearStats.get(y)||{count:0,verified:0};s.count++;s.verified++;yearStats.set(y,s)});var html='',year='';rows.forEach(function(x){var parts=x.date.split('-'),nextYear=parts[0];if(nextYear!==year){year=nextYear;var s=yearStats.get(year);html+='<li class="topic-year"><span>'+year+' 年</span><span class="topic-year-count">'+s.count+' 条 · '+s.verified+' 已核验</span><span class="topic-year-track" aria-hidden="true"><i style="width:'+(s.verified/s.count*100)+'%"></i></span></li>'}var label=parts.length===1?'全年':parts.length===2?parts[1]+' 月':parts[1]+'.'+parts[2];var href=x.url?safeUrl(x.url):'#',source=href!=='#'?'<a class="text-link" href="'+href+'" target="_blank" rel="noopener noreferrer">'+(x.publisherEvidence?'证据原文':x.reviewedProductHistory?'原始报道':'原始公告')+' '+icon('external')+'</a>':'';var summary=x.summary?esc(x.summary):'';if(x.verificationUrl&&x.verificationUrl!==x.url)summary+=(summary?' · ':'')+'<a class="topic-evidence-link" href="'+safeUrl(x.verificationUrl)+'" target="_blank" rel="noopener noreferrer">交叉证据 ↗</a>';var status=topicEvidenceStatus(x);html+='<li class="topic-event"><time class="topic-event-day" datetime="'+esc(x.date)+'" title="'+esc(x.date)+'">'+esc(label)+'</time><details class="topic-event-disclosure"><summary class="topic-event-content"><span class="topic-event-label"><span class="topic-event-title">'+esc(x.title)+'</span><small class="reading-summary">'+esc(x.readingSummary||(record&&record.productBrand?meaningfulReadingSummary(x.summary)||'暂无可靠中文功能概述，请查看原始证据。':modelReadingSummary(x,state.models)))+'</small></span><span class="topic-event-kind">'+esc(x.kind||'进展')+'</span><span class="topic-event-review confirmed" aria-label="已核验"></span>'+icon('chevron')+'</summary><div class="topic-event-expanded"><div class="topic-event-meta">'+status+'</div>'+(summary?'<p class="topic-event-summary">'+summary+'</p>':'')+'<div class="topic-event-links">'+source +modelMentionLinks(x)+'</div></div></details></li>'});
 return '<div class="topic-event-tools"><button type="button" class="text-link v34-control" data-topic-events="expand">全部展开</button><button type="button" class="text-link v34-control" data-topic-events="collapse">全部收起</button><small>'+rows.length+' 个展示节点</small></div><ol class="topic-events">'+html+'</ol>'
}
function topicEventCategoryMatches(event,category,topic){
 var kind=String(event.kind||'').toLowerCase(),text=String(event.title||'').toLowerCase(),explicit=event.modelCategory;
 if(category==='all')return true;
 if(topic&&topic.group==='创作平台')return event.productCategory===category;
 if(kind==='公司')return true;
 if(['music','speech','audio-other'].includes(category)){if(!topicEventCategoryMatches(event,'audio',topic))return false;var linked=(event.modelMentions||[]).map(function(r){return state.models.find(function(m){return m.id===r.modelFamilyId})}).filter(Boolean),leaves=linked.map(audioLeaf).filter(Boolean);if(leaves.length)return leaves.includes(category);var values=Array.isArray(explicit)?explicit:[explicit];if(values.includes('music'))return category==='music';if(values.includes('tts'))return category==='speech';if(/\b(?:asr|tts)\b|语音识别|语音合成|语音转写|声音克隆/i.test(text))return category==='speech';if(/音乐|\bmusic\b|suno|mureka|lyria/i.test(text))return category==='music';if(/实时交互|实时语音|音效|realtime|gpt-live|sound effects|sfx|音频理解/i.test(text))return category==='audio-other';return false}
 if(explicit){var categories=Array.isArray(explicit)?explicit:[explicit];return categories.some(function(c){return c===category||(category==='audio'&&['music','tts'].includes(c))})}
 var image=/图片|图像|生图|文生图|图像编辑|image|imagen|nano banana|seedream|seededit|flux|dall.?e|grok imagine image|muse image|qwen[- ]image|kling image|mai[- ]?image|craft|h3.?image|aurora/;
 var video=/视频|文生视频|图生视频|video|sora|veo|seedance|kling|hailuo|wan|muse video|ray\s?\d|pixverse|vidu|hunyuanvideo|ltx|runway|pika|happyhorse|minimax h3|agnes[- ]?video|hidream[- ]?o1|utopai|hyperflow|skyreels|magi[- ]?2/;
 var audio=/音频|语音|音乐|语音合成|文本转语音|audio|speech|voice|tts|asr|music|suno|mureka|udio|stable audio|seed audio|step.?audio|mimo.*tts|lyria|eleven music|ace music|melodia|sonic|simba|fish audio|realtime tts/;
 if(category==='image')return image.test(text);
 if(category==='video')return video.test(text)&&!(/kling image|hunyuanimage|图像生成模型|muse image/.test(text));
 if(category==='audio')return audio.test(text)&&!(/视频|video|kling|sora|veo|seedance|wan|pixverse|vidu|hunyuanvideo/.test(text));
 return (kind==='助手'||kind==='agent'||kind==='智能体')||(!image.test(text)&&!video.test(text)&&!audio.test(text));
}
function topicsPage(){
 if(state.activeTopic){
  var t=currentChronicleTopics().find(function(x){return x.id===state.activeTopic});
  if(!t)return empty('主题不存在。');
  var localMilestones=publishedChronicleRows(t),source=t.chronicleSourceUrl||t.topicUrl||'https://aihot.news/topics/'+encodeURIComponent(t.aihotSlug||t.id);
  var count=function(v){return v==null?'—':Number(v).toLocaleString('zh-CN')};
  var counts=topicMilestoneCounts(t),verifiedCount=counts.verified;
  var capCount=t.productBrand?productChronicleCurrentRows(state.appUpdates,t.productBrand).length:0;var stats='<div class="topic-detail-stats"><span><strong>'+count(verifiedCount)+'</strong> 条历史证据</span>'+(t.productBrand?'<span><strong>'+count(capCount)+'</strong> 条功能证据</span>':'')+'</div>';
  var heading='<header class="topic-detail-head"><div class="eyebrow">'+esc(t.group)+' · 已收录历史节点</div><h1>'+esc(t.name)+' <span>发展动态</span></h1><details class="topic-intro-disclosure"><summary>厂商简介</summary><p>'+esc(t.description)+'</p></details>'+stats+'</header>';
  var auditedDates=localMilestones.map(function(x){return x.verificationDate||x.verifiedAt}).filter(Boolean).sort();var updated=auditedDates.length?'最近记录审核 '+auditedDates[auditedDates.length-1]:'按已核验记录整理';
  var categoryFilter=t.group==='创作平台'?'<div class="tabs topic-category-tabs">'+productChronicleCategories.map(function(c){return '<button class="tab '+(state.topicCategory===c[0]?'active':'')+'" aria-pressed="'+(state.topicCategory===c[0])+'" data-topic-cat="'+esc(c[0])+'">'+esc(c[1])+'</button>'}).join('')+'</div>':'<div class="tabs topic-category-tabs">'+modelCategoryControls(state.topicCategory,'data-topic-cat',true)+'</div>'+audioCategoryControls(state.topicCategory,'data-topic-cat');var allDates=localMilestones.map(function(x){return x.date}).sort(),chronology=allDates.length?allDates[0].slice(0,4):'';
  var years=Array.from(new Set(allDates.map(function(x){return x.slice(0,4)}))).filter(function(x){return /^\d{4}$/.test(x)}).sort().reverse();var yearFilter='<div class="topic-v2-filters"><label class="compact-select">年份<select data-topic-year><option value="all">全部年份</option>'+years.map(function(y){return '<option value="'+esc(y)+'" '+(state.topicYear===y?'selected':'')+'>'+esc(y)+' 年</option>'}).join('')+'</select></label></div>';
  return heading+'<section class="topic-detail"><div class="topic-detail-actions"><button data-topic-back>← 返回厂商列表</button><a href="'+safeUrl(source)+'" target="_blank" rel="noopener noreferrer">'+'查看来源目录 ↗'+'</a></div><div class="topic-milestone-title"><h2>发展大事记</h2><span>'+(chronology?esc(chronology)+' 年至今 · ':'')+esc(updated)+'</span></div>'+categoryFilter+yearFilter+'<div aria-live="polite">'+topicMilestoneMarkup(t)+'</div><div class="topic-detail-source">'+(t.group==='创作平台'?'历史证据包括官方日志、明确日期的官方发布和经核对的历史披露；原帖日期、公告日期及实测日期不等于首次上线。无日期的功能说明独立展示。'+(verifiedCount?'':' 当前未取得完整核验的历史证据。')+' <a href="?view=feeds&amp;briefing=competitors">查看竞品动态 ↗</a> · <a href="?view=feeds&amp;briefing=matrix">功能矩阵 ↗</a>':'仅展示已核验历史；不代表厂商完整历史。')+'</div></section>'+(t.productBrand?productChronicleCurrentMarkup(state.appUpdates,t.productBrand)+productIndexedEvidenceMarkup(t):'')
 }
 var allTopics=currentChronicleTopics(),platforms=allTopics.filter(function(t){return t.group==='创作平台'&&matches([t.name,t.description].join(' '))}),list=allTopics.filter(function(t){return t.group==='公司与模型'&&matches([t.name,t.description].join(' '))});
 var priority=platforms.filter(function(t){return priorityCompetitors.includes(t.productBrand)}).sort(function(a,b){return priorityCompetitors.indexOf(a.productBrand)-priorityCompetitors.indexOf(b.productBrand)}),firstParty=platforms.filter(function(t){return firstPartyProducts.includes(t.productBrand)}),otherProducts=platforms.filter(function(t){return !priorityCompetitors.includes(t.productBrand)&&!firstPartyProducts.includes(t.productBrand)});
 function productGroup(title,desc,items){return items.length?'<section class="topic-section"><div class="topic-section-head"><div><h2>'+esc(title)+'</h2><p>'+esc(desc)+'</p></div></div><div class="topic-grid">'+items.map(topicCard).join('')+'</div></section>':''}
 var coreIds=['openai','anthropic','google','bytedance','kuaishou','minimax','qwen','deepseek','shengshu','pixverse','suno','elevenlabs','mureka','midjourney'];var core=list.filter(function(t){return coreIds.includes(t.id)}).sort(function(a,b){return coreIds.indexOf(a.id)-coreIds.indexOf(b.id)}),others=list.filter(function(t){return !coreIds.includes(t.id)});var totals=list.reduce(function(total,t){var counts=topicMilestoneCounts(t);total.verified+=counts.verified;return total},{verified:0}),syncDate=state.chronicleSync.checkedAt?date(state.chronicleSync.checkedAt):'等待首次自动采集';
 return pageHead('厂商发展史','Renoise 产品研究 · 创作平台演进与模型技术历史，共用已有证据。',platforms.length+' 个创作平台 · '+list.length+' 家模型厂商')+productGroup('重点研究 · 五大竞品','Higgsfield、LibTV、TapNow、OiiOii、Flova · 重大功能、模型接入、工作流',priority)+productGroup('第一方创作产品','研究原生模型如何转化为创作能力',firstParty)+productGroup('其他创作平台','历史与当前能力分别显示；记录数量不是平台能力排名',otherProducts)+'<section class="topic-section" id="topic-group-company"><div class="topic-section-head"><div><h2>重点模型厂商</h2><p>核心模型厂商及创作相关厂商 · 非能力排名</p></div></div><div class="topic-grid">'+(core.length?core.map(topicCard).join(''):empty('没有匹配的重点厂商。'))+'</div></section>'+(others.length?'<section class="topic-section"><div class="topic-section-head"><h2>其他厂商</h2></div><div class="topic-grid">'+others.map(topicCard).join('')+'</div></section>':'')+'<p class="page-desc">官方来源同步检查：'+esc(syncDate)+'</p><div class="footer"><span>每条节点保留原始来源；发现线索由内部流程核验后入库。</span><span>每日采集日期 '+esc(syncDate)+'</span></div>'
}


// One shared consumer eligibility predicate for timeline, counts, search.
function publishedChronicleNode(x){
 if(!x||x.externalUnreviewed||!x.title||!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(x.date||'')||safeUrl(x.url)==='#')return false;
 if(x.autoCollected===true)return x.verificationMethod==='automatic-dual-official'&&!!x.automaticReleaseEventId&&Array.isArray(x.corroboratingSources)&&x.corroboratingSources.length>=2;
 return /^(已确认|已核实)/.test(String(x.verificationStatus||''))&&!/待复核|待核验/.test(String(x.verificationStatus||''));
}
function publishedChronicleRows(topic){
 var seen=new Set();
 return (topic&&Array.isArray(topic.milestones)?topic.milestones:[]).filter(publishedChronicleNode).filter(function(x){
  var key=x.auditId?'audit|'+x.auditId:x.automaticReleaseEventId||x.canonicalReleaseEventId?'release|'+(x.automaticReleaseEventId||x.canonicalReleaseEventId):[x.date,x.kind||'',String(x.title).trim().toLowerCase(),x.url].join('|');
  if(seen.has(key))return false;seen.add(key);return true;
 });
}
function topicMilestoneCounts(topic){
 var rows=publishedChronicleRows(topic);
 return {verified:rows.length,total:rows.length};
}
function topicEvidenceStatus(x){
 return '<span class="topic-event-status confirmed">'+esc(x.verificationStatus||'已核验')+(x.autoCollected&&x.sourceName?' · '+esc(x.sourceName):'')+'</span>';
}
