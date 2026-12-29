// Read-only model and product history projections and pages.
var chronicleVendorAliases={"anthropic":"anthropic","deepseek":"deepseek","elevenlabs":"elevenlabs","google":"google","google deepmind":"google","meta":"meta","meta superintelligence labs":"meta","midjourney":"midjourney","minimax":"minimax","openai":"openai","pixverse / 爱诗科技":"pixverse","suno":"suno","xai":"xai","字节跳动 seed":"bytedance","字节跳动 seed / 即梦":"bytedance","快手":"kuaishou","kling ai":"kuaishou","昆仑万维":"mureka","智谱 / z.ai":"zhipu","月之暗面 / moonshot ai":"kimi","生数科技":"shengshu","腾讯混元":"tencent","阿里巴巴":"qwen","阿里巴巴通义千问":"qwen","阿里巴巴通义万相":"qwen","alibaba cloud model studio":"qwen","sand.ai":"sandai","cursor":"cursor","anysphere":"cursor"};

var productChronicleIds={Higgsfield:'product-higgsfield',LibTV:'product-libtv',TapNow:'product-tapnow',OiiOii:'product-oiioii',Flova:'product-flova',Renoise:'product-renoise',ChatCut:'product-chatcut',Descript:'product-descript',invideo:'product-invideo','即梦':'product-jimeng',Gemini:'product-gemini'};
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
 return {date:day,kind:'模型发布',title:(/^[\d.]+B$/.test(version.name)?family.name+' ':'')+(e.modelName||version.name)+' 发布',summary:e.summary||'',url:url,sourceName:e.sourceName,verificationStatus:'已核实：模型库发布证据',verificationDate:e.verifiedAt,canonicalReleaseEventId:e.eventId,modelCategory:[e.category||family.category],modelMentions:[{modelFamilyId:family.id,modelVersionId:version.id,matchedName:e.modelName||version.name}],...(e.verificationMethod==='automatic-dual-official'?{autoCollected:true,verificationMethod:e.verificationMethod,automaticReleaseEventId:e.eventId,corroboratingSources:e.corroboratingSources}:{}),canonicalAuditId:e.chronicleAuditId||''};
}
function chronicleSameRelease(existing,node){
 if(!publishedChronicleNode(existing)||existing.date!==node.date)return false;
 if(node.canonicalAuditId&&existing.auditId===node.canonicalAuditId)return true;
 if(existing.automaticReleaseEventId===node.canonicalReleaseEventId||existing.canonicalReleaseEventId===node.canonicalReleaseEventId)return true;
 var ref=node.modelMentions[0],matchesRef=(existing.modelMentions||[]).some(function(r){return r.modelFamilyId===ref.modelFamilyId&&r.modelVersionId===ref.modelVersionId});
 return matchesRef&&newsUrlKey(existing.url)===newsUrlKey(node.url)&&!/预览|预告|测试|默认|公测|服务开放|API|preview|alpha|beta/i.test(existing.title||'');
}
function chronicleNamed(text,name){
 text=String(text||'').replace(/发布|推出|更新|并|开源|：/g,' ');var tail=name.replace(/^\S+[\s-]+/,'');
 return competitorModelPattern(name).test(text)||tail.length>3&&tail!==name&&competitorModelPattern(tail).test(text);
}
// One release told twice (company news and model library, or month and day) is one row: the fuller text stays.
function chronicleFold(rows){
 var gone=new Set(),kept=[],rank=function(x){return (x.date.length===10?1e6:0)+(x.canonicalReleaseEventId?0:1e5)+(x.summary||'').length};
 rows.filter(publishedChronicleNode).sort(function(a,b){return rank(b)-rank(a)}).forEach(function(x){
  var names=(x.modelMentions||[]).map(function(r){return r.matchedName}).filter(Boolean),old=names.length&&kept.find(function(y){
   var month=x.date.length===7&&y.date.startsWith(x.date),gap=month?0:Math.abs(Date.parse(x.date)-Date.parse(y.date))/864e5;
   return gap<=2&&!/预览|预告|测试|preview|alpha|beta/i.test(x.title+y.title)&&names.every(function(n){return chronicleNamed(y.title+(gap||y.canonicalReleaseEventId?'':' '+y.summary),n)});
  });
  if(!old){kept.push(x);return}
  gone.add(x);old.modelMentions=(old.modelMentions||[]).concat(x.modelMentions.filter(function(r){return !(old.modelMentions||[]).some(function(o){return o.modelVersionId===r.modelVersionId})}));
 });
 return rows.filter(function(x){return !gone.has(x)});
}
// An official release is verified by itself. Feeds also carry guides, reviews and translations of one
// announcement, so a record is shown only when it brings a version the history does not have yet.
var chronicleAsideTitle=/\b(?:guide|how to|review|cost|pricing|tutorial|behind|tips|prompts|campaign)\b|评测|指南|教程|技巧|规则|提示词|企业.{0,6}接入/i;
function chronicleOfficialRows(topic,models){
 var shown=topic.milestones.filter(publishedChronicleNode),out=[];
 topic.milestones.filter(function(x){return x.autoCollected===true&&x.sourceTier==='official-primary'&&!publishedChronicleNode(x)&&chronicleDay(x.date)&&creatorOriginalUrl(x.url)&&!chronicleAsideTitle.test(x.title||'')}).sort(function(a,b){return a.date.localeCompare(b.date)}).forEach(function(x){
  var refs=(x.modelMentions||[]).map(function(r){var f=(models||[]).find(function(m){return m.id===r.modelFamilyId}),v=f&&(f.versions||[]).find(function(y){return y.id===r.modelVersionId});return v&&chronicleModelTopic(f)===topic.id?Object.assign({},r,{matchedName:v.name,category:f.category}):null}).filter(function(r){
   return r&&!shown.concat(out).some(function(y){return (y.modelMentions||[]).some(function(m){return m.modelVersionId===r.modelVersionId})||competitorModelPattern(r.matchedName).test(y.title||'')})});
  if(refs.length)out.push({date:x.date,kind:'模型发布',title:refs.map(function(r){return r.matchedName}).join('、')+' 发布',summary:meaningfulReadingSummary(x.summary),url:x.url,sourceName:x.sourceName,verificationStatus:'已核实：官方发布',modelCategory:Array.from(new Set(refs.map(function(r){return r.category}).filter(Boolean))),modelMentions:refs});
 });
 return out;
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
// Model versions named in a title; LibTV writes Seedance as "SD".
function chronicleModelsIn(text,models){
 var refs=[];text=String(text||'').replace(/\bSD (?=\d)/,'Seedance ');
 (models||[]).forEach(function(f){(f.versions||[]).forEach(function(v){if(/^[a-z].*\d/i.test(v.name||'')&&!refs.some(function(r){return r.matchedName===v.name})&&competitorModelPattern(v.name).test(text))refs.push({modelFamilyId:f.id,modelVersionId:v.id,matchedName:v.name})})});
 return refs;
}
function reviewedProductHistoryClaim(e){return !!e&&['corroborated-product-milestone','corroborated-product-observation'].includes(e.claimType)}
function productCapabilityClaim(e){return !!e&&e.claimType==='first-party-documented-capability'}
// The same words or the same model on one day; an item first seen on the site also matches one from the 45 days around it.
function chronicleSameMove(old,x){
 var nk=function(v){return String(v||'').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g,'')},a=nk(old.title),b=nk(x.title),gap=Math.abs(Date.parse(old.date)-Date.parse(x.date))/864e5;
 if(gap<1&&Math.min(a.length,b.length)>=6&&(a.includes(b)||b.includes(a)))return true;
 if(old.kind!==x.kind&&(old.kind==='模型接入'||x.kind==='模型接入')||!(gap<1||x.observed&&gap<=45))return false;
 if(x.kind==='模型接入'){
  var key=function(t){return briefModels(t).map(function(m){return m[0]})},k=key(x.title),had=key(old.title),n=x.names||[];
  return !!k.length&&k.every(function(m){return had.includes(m)})||!!n.length&&n.every(function(m){return competitorModelPattern(m).test(old.title)});
 }
 return briefFeat.some(function(f){return /竞技场|动漫|桌面端/.test(f[0])&&f[1].test(old.title)&&f[1].test(x.title)});
}
function chronicleKeepMove(rows,x){
 var old=rows.find(function(r){return !r.reviewedProductHistory&&chronicleSameMove(r,x)});if(!old){rows.push(x);return}
 var plain=function(s){return /^平台|^$/.test(s||'')};
 if(plain(old.readingSummary)&&!plain(x.readingSummary))old.readingSummary=x.readingSummary;
 old.titleZh=old.titleZh||x.titleZh;
 if(old.names)old.names=Array.from(new Set(old.names.concat(x.names||[])));
}
// Records checked by hand, then features that newly appeared on the official site. Without an official
// date the day is when we first saw it, and the row says so.
function productChronicleSeen(app,sources,models){
 var rows=[],add=function(brand,title,url,day,dated,model,note,catalog){
  if(!productChronicleIds[brand]||!title||!creatorOriginalUrl(url)||!chronicleDay(day))return;
  var refs=chronicleModelsIn(title,models);model=model||catalog!==undefined&&!!refs.length;
  rows.push({brand:brand,date:day,title:title,kind:model?'模型接入':'新功能',url:url,readingSummary:note||'',observed:!dated,names:model?refs.map(function(r){return r.matchedName}):null,
   // A directory also lists old models; one released within the last month is news, the rest are not.
   minor:!!catalog&&!refs.some(function(r){var v=models.find(function(f){return f.id===r.modelFamilyId}).versions.find(function(v){return v.id===r.modelVersionId});return withinDays(v.releaseDate,30,new Date(day))}),
   verificationStatus:'已核实：官方页面',productCategory:productChronicleCategory({updateType:model?'model-integration':'',featureName:title}),publisherEvidence:true});
 };
 (app.reviewedObservations||[]).forEach(function(e){
  if(!e.claimType&&['产品 / 功能','模型接入'].includes(e.kind)&&sources.some(function(s){return s.id===e.sourceId&&s.vendor===e.brand}))add(e.brand,e.title,e.sourceUrl,e.releaseDate||e.observedOn,!!e.releaseDate,e.kind==='模型接入',e.note);
 });
 (app.events||[]).forEach(function(e){
  var s=sources.find(function(x){return x.id===e.sourceId});
  if(s&&e.kind==='new-product-surface'&&!['coming-soon','lifecycle-notice'].includes(e.surfaceStage))add(s.vendor,e.featureName,e.featureUrl||s.url,chinaDay(e.observedAt),false,false,'',e.productArea==='官方模型目录');
 });
 return rows.sort(function(a,b){return a.observed-b.observed||a.date.localeCompare(b.date)});
}
function productChronicleTopics(app,models){
 app=app||{};var sources=app.sources||[],nodes=new Map(),seen=new Set();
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
  var refs=e.updateType==='model-integration'?chronicleModelsIn(e.featureName,models):null,row={date:eventDay,title:productReadingTitle(e.featureName),kind:kinds[e.updateType],url:url,readingSummary:productReadingSummary(e,models),summary:e.productArea||'',titleZh:e.semanticTitleZh,names:refs&&refs.map(function(r){return r.matchedName}),verificationStatus:'已核实：'+productEventProof(e),productCategory:productChronicleCategory(e),modelMentions:refs&&refs.length===1?refs:[],sourceEventId:e.id||key};
  if(!nodes.has(brand))nodes.set(brand,[]);chronicleKeepMove(nodes.get(brand),row);
 });
 // Media-reported milestones never count as an official changelog, integration or recent observation.
 (app.reviewedObservations||[]).forEach(function(e){
  if(!reviewedProductHistoryClaim(e))return;
  var observed=e.claimType==='corroborated-product-observation',historyDay=observed?e.historicalEvidenceDate:e.releaseDate;
  if((observed?(e.releaseDate!==null||e.observationMethod!=='媒体交叉实测 · 历史可见日期'||e.updateType==='product-release'):e.observationMethod!=='媒体交叉报道 · 原始官方发布页未取得')||!chronicleDay(historyDay)||!chronicleDay(e.observedOn)||e.observedOn<historyDay||!e.id||!e.title||!e.featureName||!e.note||!['product-release','product-feature','product-improvement','product-update'].includes(e.updateType))return;
  var source=sources.find(function(s){return s.id===e.sourceId&&((s.vendor===e.brand&&s.role==='competitor')||(e.brand==='即梦'&&s.vendor==='字节跳动'&&s.id==='jimeng'&&s.type==='visible-model-labels'))}),url=creatorOriginalUrl(e.sourceUrl),proof=creatorOriginalUrl(e.verificationUrl);
  if(!source||!productChronicleIds[e.brand]||!url||!proof||new URL(url).hostname.replace(/^www\.|^m\./,'')===new URL(proof).hostname.replace(/^www\.|^m\./,''))return;
  if(!productChronicleEligible(Object.assign({},e,{claimType:'first-party-product-changelog',publisherCalendarDay:historyDay})))return;
  var rows=nodes.get(e.brand)||[],key=[e.brand,historyDay,String(e.featureName).normalize('NFKC').trim().toLowerCase(),e.updateType].join('|');
  if(seen.has(key)||rows.some(function(r){return r.date===historyDay&&r.title===e.title}))return;
  seen.add(key);
  rows.push({date:historyDay,title:e.title,kind:observed?'截至该日已实测':e.kind||'产品发布',url:url,verificationUrl:proof,readingSummary:e.note,verificationStatus:'已核实：媒体交叉报道',productCategory:productChronicleCategory(e),sourceEventId:e.id,reviewedProductHistory:true,historicalObservation:observed});
  nodes.set(e.brand,rows);
 });
 productChronicleSeen(app,sources,models||[]).forEach(function(x){
  var rows=nodes.get(x.brand)||[];chronicleKeepMove(rows,x);nodes.set(x.brand,rows);
 });
 return Object.keys(productChronicleIds).filter(function(brand){return brand!=='Gemini'}).map(function(brand){
  var own=sources.filter(function(s){return (s.vendor===brand||brand==='即梦'&&s.vendor==='字节跳动'&&/^jimeng/.test(s.id))&&creatorOriginalUrl(s.url)}),url=(own.find(function(s){return /changelog/.test(s.type||'')})||own[0]||{}).url||competitorSites[brand]||'';
  return {id:productChronicleIds[brand],name:brand,group:'创作平台',topicUrl:url,milestones:nodes.get(brand)||[],productBrand:brand};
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
 topics.forEach(function(t){t.milestones=chronicleFold(t.milestones.concat(chronicleOfficialRows(t,models)))});
 return topics.concat(productChronicleTopics(app,models));
}
// Cursor/智谱/腾讯 histories stay as model evidence but are not shown as vendor pages.
function currentChronicleTopics(){return chronicleTopics(state.topics,state.models,state.appUpdates).filter(function(t){return !/^(cursor|zhipu|tencent)$/.test(t.id)});}

// Our own checking notes ("not a launch date", "to be confirmed") stay in the data, not on the page.
var historyAside=/不应|待查|待核|待补|区分|需要?另|不(?:推定|推断|代表|等于|等同|据|把|外推|判断|声称|作为|计入|按|重复|写底层)|不标|未(?:标|核实|实测|注明|逐|自动)|没有写|非(?:首次|首发|全量|官方)|首次(?:核实|看到|上线日)|本(?:条|工作台|站)|该节点|当前记录|应(?:与|以)|口径|观察日|证据|出处|佐证|稿件|精度|报道|记载|日志记录|技术报告|已核验|起始时间|官方预告介绍|实操|实测文章|实测均|回述|原文标注|\d{4}-\d{2}-\d{2}.*公告|收录|官方目录记录|公告明确|无法独立|日期(?:为|待|不|按)|正式上线日|不一致|另记为|^厂商官方发布原文/;
function historyNote(text,title){
 var s=String(text||'').replace(/平台(?:日志确认)?接入[^。]*。|模型原生能力：|（平台[^）]*）/g,''),m;
 while((m=s.match(/^[^，。；]{0,50}于 ?\d{4}-\d{2}(?:-\d{2})?[^，。；]{0,60}[，。；]/))&&s.length>m[0].length+8)s=s.slice(m[0].length);
 s=meaningfulReadingSummary(s);
 var nk=function(v){return v.toLowerCase().replace(/发布|推出|正式|上线|[^a-z0-9\u4e00-\u9fff]/g,'')},t=nk(title||'');
 return (s.match(/[^。；;]+[。；;]?/g)||[]).filter(function(p){var a=nk(p);return !historyAside.test(p)&&!(t&&(a===t||a.includes(t)&&a.length<t.length+12))}).join('').trim().replace(/^(?:并|同时)(?=[^且])/,'').replace(/[；;]$/,'。');
}
function historyTitle(x,record){
 if(record&&record.productBrand){
  if(x.kind==='模型接入'&&(x.names||[]).length&&!/\bnow\b|支持|上限/i.test(x.title))return '接入 '+briefCut(x.names.join(' / '),40);
  return briefTitle({name:x.title.replace(/ (is here|launched)$/i,''),t:x.titleZh,note:historyNote(x.readingSummary),type:x.kind,brand:record.productBrand});
 }
 return x.title.replace(/\s*·\s*发布$/,' 发布').replace(/(上线|部署|公开)记录$/,'$1').replace(/官方公告$/,'');
}
// Platforms log every small change; only moves worth a glance stay open, the rest fold by month.
var historyMajor=/工作室|\bstudio\b|\bagents?\b|智能体|竞技场|\barena\b|\bmcp\b|\bcli\b|桌面|客户端|\bdesktop\b|(?:无限|智能|推出|全新).{0,4}画布|剪辑器|\beditor\b|代码成片|code to video|短剧|漫画|数字人|\bavatars?\b|团队版|正式版|正式推出|[ v]\d+\.0\b/i;
function historyIsMinor(x,record){
 if(!record||!record.productBrand||x.reviewedProductHistory)return false;
 // Old entries nobody has put into Chinese yet stay folded.
 if(!x.publisherEvidence&&x.kind!=='模型接入'&&!/[\u4e00-\u9fff]/.test(historyTitle(x,record)))return true;
 if(x.minor||/插件 \d|更新$/.test(x.title)||!x.publisherEvidence&&x.kind!=='模型接入'&&/^[^·]{2,10} · /.test(x.title))return true;
 return !(x.kind==='模型接入'&&!/\bnow\b|支持|上限/i.test(x.title)||x.kind==='产品发布'||x.publisherEvidence||x.kind!=='能力改进'&&historyMajor.test(x.title));
}
function topicCard(t){
 var brand=(t.domain||t.chronicleSourceUrl||t.topicUrl)?brandBox(t.name,t.domain?'https://'+t.domain:(competitorSites[t.productBrand]||t.chronicleSourceUrl||t.topicUrl),t.id):'<span class="brand-box">'+icon('book')+'</span>';
 var rows=publishedChronicleRows(t).sort(function(a,b){return b.date.localeCompare(a.date)}),x=rows.find(function(r){return !historyIsMinor(r,t)})||rows[0],year=chinaDay(new Date()).slice(0,4);
 var latest=x?'<small class="topic-count">'+esc((x.date.slice(0,4)===year?x.date.slice(5)||x.date:x.date)+' · '+historyTitle(x,t))+'</small>':'';
 return '<button class="topic-card" data-topic="'+esc(t.id)+'">'+brand+'<span style="min-width:0"><strong>'+esc(t.name)+'</strong>'+latest+'</span><span class="topic-arrow" aria-hidden="true">'+icon('chevron')+'</span></button>'
}
function topicEventMarkup(x,record){
 var parts=x.date.split('-'),label=parts.length===1?'全年':parts.length===2?parts[1]+' 月':parts[1]+'.'+parts[2],title=historyTitle(x,record),refs=x.modelMentions||[],stage=((state.modelReleaseData||{}).verifiedStages||[]).find(function(r){return refs.length===1&&r.modelVersionId===refs[0].modelVersionId}),full=historyNote(x.readingSummary||(record.productBrand?'':x.summary),title)||!record.productBrand&&stage&&stage.stageDate===x.date&&historyNote(stage.summary)||(!record.productBrand&&refs.length===1&&chronicleNamed(title,refs[0].matchedName||'')?historyNote(modelReadingSummary(Object.assign({},x,{summary:''}),state.models),title):''),lead=(full.match(/^[^。]+。?/)||[''])[0],href=x.url?safeUrl(x.url):'#';
 var link=href!=='#'?'<a class="text-link" href="'+href+'" target="_blank" rel="noopener noreferrer">'+(x.reviewedProductHistory&&!x.publisherEvidence?'原始报道':'官方原文')+' '+icon('external')+'</a>':'';
 if(x.verificationUrl&&x.verificationUrl!==x.url)link+='<a class="topic-evidence-link" href="'+safeUrl(x.verificationUrl)+'" target="_blank" rel="noopener noreferrer">另一篇报道 ↗</a>';
 return '<li class="topic-event"><time class="topic-event-day" datetime="'+esc(x.date)+'" title="'+esc(x.date)+'">'+esc((record.stages?parts[0].slice(2)+'.':'')+label)+'</time><details class="topic-event-disclosure"><summary class="topic-event-content"><span class="topic-event-label"><span class="topic-event-title">'+esc(title)+'</span>'+(lead?'<small class="reading-summary">'+esc(briefCut(lead,90))+'</small>':'')+'</span><span class="topic-event-kind">'+esc(x.historicalObservation?'媒体实测':x.reviewedProductHistory&&!x.publisherEvidence?'媒体报道':x.kind||'进展')+(x.observed?' · 首次看到':'')+'</span>'+icon('chevron')+'</summary><div class="topic-event-expanded">'+(full.length>lead.length||lead.length>90?'<p class="topic-event-summary">'+esc(full)+'</p>':'')+'<div class="topic-event-links">'+link+modelMentionLinks(x)+'</div></div></details></li>'
}
function topicMilestoneMarkup(record){
 record=record||currentChronicleTopics().find(function(x){return x.id===state.activeTopic});
 var all=publishedChronicleRows(record),rows=all.filter(function(x){return topicEventCategoryMatches(x,state.topicCategory,record)&&matches([x.title,historyTitle(x,record),x.readingSummary,x.summary,x.date].join(' '))&&(state.topicYear==='all'||String(x.date).slice(0,4)===state.topicYear)}).sort(function(a,b){return b.date.localeCompare(a.date)});
 if(!rows.length)return '<div class="topic-milestone-empty">'+(all.length?'没有匹配的记录。':'还没有收到这家的官方记录。')+'</div>';
 var platform=!!record.productBrand,fold=platform&&state.topicCategory==='all'&&!state.query,groups=new Map(),stages=record.stages||[];
 rows.forEach(function(x){var s=stages.filter(function(s){return s.from<=x.date||s.from.startsWith(x.date)}).pop(),k=platform?x.date.slice(0,7):s?s.from+'|'+s.title:x.date.slice(0,4);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)});
 var html=Array.from(groups).map(function(g){
  var k=g[0],small=fold?g[1].filter(function(x){return historyIsMinor(x,record)}):[],big=g[1].filter(function(x){return !small.includes(x)});
  return '<li class="topic-year"><span>'+(k.includes('|')?esc(k.split('|')[1])+' <small>'+k.slice(0,7).replace('-','.')+' 起</small>':k.slice(0,4)+' 年'+(k.length>4?' '+Number(k.slice(5))+' 月':''))+'</span><span class="topic-year-count">'+g[1].length+' 条</span></li>'+big.map(function(x){return topicEventMarkup(x,record)}).join('')
   +(small.length?'<li class="topic-minor"><details><summary>'+(big.length?'另有 ':'')+small.length+' 项小更新</summary><ul>'+small.map(function(x){return '<li><time datetime="'+esc(x.date)+'">'+esc(x.date.slice(5).replace('-','.'))+'</time> '+briefLink(x.url,historyTitle(x,record))+(x.observed?' <small>首次看到</small>':'')+'</li>'}).join('')+'</ul></details></li>':'')
 }).join('');
 return '<div class="topic-event-tools"><button type="button" class="text-link v34-control" data-topic-events="expand">全部展开</button><button type="button" class="text-link v34-control" data-topic-events="collapse">全部收起</button><small>'+rows.length+' 条</small></div><ol class="topic-events">'+html+'</ol>'
}
// One line that says what this company has been busy with.
function topicRecentLine(t){
 var rows=publishedChronicleRows(t);
 if(t.productBrand){
  var near=rows.filter(function(x){return x.date.length===10&&withinDays(x.date,90,Date.now())}),n=productChronicleCategories.slice(1).map(function(c){return [c[1],near.filter(function(x){return x.productCategory===c[0]}).length]}).filter(function(c){return c[1]}).sort(function(a,b){return b[1]-a[1]});
  return n.length?'近 90 天：'+n.map(function(c){return c[0]+' '+c[1]}).join(' · '):'近 90 天没有收到官方更新';
 }
 var year=rows.filter(function(x){return x.date.length===10&&withinDays(x.date,365,Date.now())});
 return year.length?'近一年 '+year.length+' 条发布':'近一年没有收到官方发布';
}
function topicEventCategoryMatches(event,category,topic){
 var kind=String(event.kind||'').toLowerCase(),text=String(event.title||'').toLowerCase(),explicit=event.modelCategory;
 if(category==='all')return true;
 if(topic&&topic.group==='创作平台')return event.productCategory===category;
 if(kind==='公司')return true;
 if(['music','speech','audio-other'].includes(category)){if(!topicEventCategoryMatches(event,'audio',topic))return false;var linked=(event.modelMentions||[]).map(function(r){return state.models.find(function(m){return m.id===r.modelFamilyId})}).filter(Boolean),leaves=linked.map(audioLeaf).filter(Boolean);if(leaves.length)return leaves.includes(category);var values=Array.isArray(explicit)?explicit:[explicit];if(values.includes('music'))return category==='music';if(values.includes('tts'))return category==='speech';if(/\b(?:asr|tts)\b|语音识别|语音合成|语音转写|声音克隆/i.test(text))return category==='speech';if(/音乐|\bmusic\b|suno|mureka|lyria/i.test(text))return category==='music';if(/实时交互|实时语音|音效|realtime|gpt-live|sound effects|sfx|音频理解/i.test(text))return category==='audio-other';return false}
 if(explicit){var categories=Array.isArray(explicit)?explicit:[explicit];return categories.some(function(c){return c===category||(category==='audio'&&['music','tts'].includes(c))})}
 var image=/图片|图像|生图|image|nano banana|seedream|seededit|flux|dall.?e|craft|aurora/;
 var video=/视频|video|sora|veo|seedance|kling|hailuo|wan|ray\s?\d|pixverse|vidu|ltx|runway|pika|happyhorse|minimax h3|hidream[- ]?o1|utopai|hyperflow|skyreels|magi[- ]?2/;
 var audio=/音频|语音|音乐|audio|speech|voice|tts|asr|music|suno|mureka|udio|lyria|melodia|sonic|simba/;
 if(category==='image')return image.test(text);
 if(category==='video')return video.test(text)&&!(/kling image|hunyuanimage|图像生成模型|muse image/.test(text));
 if(category==='audio')return audio.test(text)&&!(/视频|video|kling|sora|veo|seedance|wan|pixverse|vidu/.test(text));
 return (kind==='助手'||kind==='agent'||kind==='智能体')||(!image.test(text)&&!video.test(text)&&!audio.test(text));
}
function topicsPage(){
 if(state.activeTopic){
  var t=currentChronicleTopics().find(function(x){return x.id===state.activeTopic});
  if(!t)return empty('主题不存在。');
  var localMilestones=publishedChronicleRows(t),source=t.chronicleSourceUrl||t.topicUrl||'https://aihot.news/topics/'+encodeURIComponent(t.aihotSlug||t.id);
  var heading='<header class="topic-detail-head"><h1>'+esc(t.name)+' <span>发展史</span></h1><p class="page-desc">'+esc(topicRecentLine(t))+'</p>'+(!t.productBrand&&t.description?'<details class="topic-intro-disclosure"><summary>厂商简介</summary><p>'+esc(t.description)+'</p></details>':'')+'</header>';
  var categoryFilter=t.group==='创作平台'?'<div class="tabs topic-category-tabs">'+productChronicleCategories.map(function(c){return '<button class="tab '+(state.topicCategory===c[0]?'active':'')+'" aria-pressed="'+(state.topicCategory===c[0])+'" data-topic-cat="'+esc(c[0])+'">'+esc(c[1])+'</button>'}).join('')+'</div>':'<div class="tabs topic-category-tabs">'+modelCategoryControls(state.topicCategory,'data-topic-cat',true)+'</div>'+audioCategoryControls(state.topicCategory,'data-topic-cat');var allDates=localMilestones.map(function(x){return x.date}).sort(),chronology=allDates.length?allDates[0].slice(0,4):'';
  var years=Array.from(new Set(allDates.map(function(x){return x.slice(0,4)}))).filter(function(x){return /^\d{4}$/.test(x)}).sort().reverse();var yearFilter='<div class="topic-v2-filters"><label class="compact-select">年份<select data-topic-year><option value="all">全部年份</option>'+years.map(function(y){return '<option value="'+esc(y)+'" '+(state.topicYear===y?'selected':'')+'>'+esc(y)+' 年</option>'}).join('')+'</select></label></div>';
  return heading+'<section class="topic-detail"><div class="topic-detail-actions"><button data-topic-back>← 返回厂商列表</button><a href="'+safeUrl(source)+'" target="_blank" rel="noopener noreferrer">'+'查看来源目录 ↗'+'</a></div><div class="topic-milestone-title"><h2>发展大事记</h2><span>'+(chronology?esc(chronology)+' 年至今':'')+'</span></div>'+categoryFilter+yearFilter+'<div aria-live="polite">'+topicMilestoneMarkup(t)+'</div><div class="topic-detail-source">'+(t.productBrand?'标「首次看到」的，日期是我们第一次在官网见到它的那天，不是上线日。 <a href="?view=feeds&amp;briefing=competitors">查看竞品动态 ↗</a> · <a href="?view=feeds&amp;briefing=matrix">功能矩阵 ↗</a>':'只收官方发布，可能不全。')+'</div></section>'
 }
 // One rule: vendors that mainly make video, image or sound tools on their own models sit in the middle group
 // (video, then image, then sound); general model labs, and any vendor not listed yet, are model vendors.
 var ownModel=['product-jimeng','kuaishou','minimax','shengshu','pixverse','qwen','sandai','midjourney','suno','mureka','elevenlabs'],labs=['openai','google','anthropic','bytedance','deepseek','meta','xai','kimi'];
 var all=currentChronicleTopics().filter(function(t){return (t.group==='创作平台'||t.group==='公司与模型')&&matches([t.name,t.description].join(' '))});
 var by=function(order,key){var at=function(t){var i=order.indexOf(t[key]);return i<0?99:i};return function(a,b){return at(a)-at(b)}};
 var both=all.filter(function(t){return ownModel.includes(t.id)}).sort(by(ownModel,'id')),rest=all.filter(function(t){return !both.includes(t)});
 var platforms=rest.filter(function(t){return t.group==='创作平台'}).sort(by(priorityCompetitors,'productBrand')),vendors=rest.filter(function(t){return t.group==='公司与模型'}).sort(by(labs,'id'));
 var group=function(title,items){return items.length?'<section class="topic-section"><div class="topic-section-head"><h2>'+title+'</h2></div><div class="topic-grid">'+items.map(topicCard).join('')+'</div></section>':''};
 var waiting=!state.query&&!vendors.length?empty(state.dataErrors['topics.json']?'模型厂商没读到，刷新再试。':'正在读取模型厂商…'):'';
 return pageHead('厂商发展史','点开一家，看它什么时候发了什么。',state.chronicleSync.checkedAt?'更新于 '+esc(date(state.chronicleSync.checkedAt)):'')+group('创作平台',platforms)+group('自己有模型的创作平台',both)+group('模型厂商',vendors)+waiting+(all.length||waiting?'':empty('没有匹配的厂商。'));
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
