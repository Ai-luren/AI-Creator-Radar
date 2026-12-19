// Shared research reading, release rendering and capability comparison.
// Reuse the overview's existing row/action renderers and snapshots.
// One proposed experiment based on an explicit observed capability, never a claim of Renoise's current features.
function dailyResearchExperiment(recent){
 var rules=[
  {match:function(r){return /模型路由|意图分流/.test(r.basis)&&/生图|生视频|音频/.test(r.basis)},title:'验证多模态 Agent 意图路由',input:'固定同一份产品广告 brief、参考图和交付要求。',compare:'手动选择模型与工具 vs 待验证的统一意图路由原型；原型不存在时先做离线路由模拟。',measure:'记录任务路由正确性、人工确认与返工次数、可用素材比例和完成耗时。'},
  {match:function(r){return /4K/i.test(r.basis)&&/图像|图片/.test(r.basis)&&(/分辨率/.test(r.basis)||/输出.{0,24}4K.{0,12}选项/i.test(r.basis))&&!/仅支持超分|仅支持放大/.test(r.basis)},title:'验证高分辨率图像交付价值',input:'固定产品参考图、提示词和画幅，先确认地区与分辨率实际可用。',compare:'对比同模型可选的较低分辨率和 4K 输出；如具备超分工具，可另设对照组，不假定为同一技术。',measure:'盲评文字、产品细节、边缘伪影和可交付比例，记录耗时。'},
  {match:function(r){return /翻译/.test(r.basis)&&/对白/.test(r.basis)&&/可编辑/.test(r.basis)},title:'验证多语言视频交付工作流',input:'固定一段有授权的中文或英文对白视频及目标语言。',compare:'人工翻译、配音及对齐流程 vs 待验证的自动翻译与可编辑副本流程；原型不存在则先模拟。',measure:'记录翻译准确性、对白时序、原画保留情况、修改次数与完成耗时。'},
  {match:function(r){return /音视频联合生成|音画联合生成|同步生成音视频/.test(r.basis)&&/局部编辑/.test(r.basis)},title:'验证音视频联合生成与局部编辑',input:'固定一段有授权的参考图、对白和目标镜头，确认模型接口及可用地区。',compare:'分别生成画面与音频再对齐 vs 音视频联合生成；另用同一生成结果比较整段重生成和局部编辑（仅在实际支持时）。',measure:'盲评口型与声音同步、画面一致性、非编辑区域保留、返工次数与耗时。'}
 ];
 for(var i=0;i<recent.length;i++){
  var r=recent[i];
  if(!r||typeof r.basis!=='string'||!creatorOriginalUrl(r.sourceUrl))continue;
  var rule=rules.find(function(x){return x.match(r)});
  if(rule)return Object.assign({source:r},rule);
 }
 return null;
}
function dailyExperimentHandoff(experiment){
 return ['# 产品研究实验｜'+experiment.title,'状态：待实测；非已立项或已实现。','官方依据：'+experiment.source.brand+' · '+experiment.source.day+' · '+experiment.source.title,'原文：'+experiment.source.sourceUrl,'能力摘要：'+experiment.source.basis,'固定输入：'+experiment.input,'对照方案：'+experiment.compare,'验收指标：'+experiment.measure,'交付：记录实际使用的模型及版本、输入输出样例、失败样本、对照结果和是否值得产品化的建议。','注意：先确认内部产品现状与权限；未实测不填写提升数值。'].join('\n');
}
function overviewResearchEntry(row,action,releaseCount,focus,now){
 var recent=focus&&focus.asOf&&withinDays(focus.asOf,2,now)&&Array.isArray(focus.competitorUpdates)?focus.competitorUpdates.filter(function(r){return r&&r.brand&&r.title&&typeof r.basis==='string'&&r.basis.trim()&&creatorOriginalUrl(r.sourceUrl)&&withinDays(r.day,7,now)}).slice(0,4):[];
 var experiment=dailyResearchExperiment(recent);
 function evidence(r){return row(productReadingTitle(r.title),r.brand+' · '+r.day+' · 官方记录',r.basis,creatorLink(r.sourceUrl,'原文'))}
 var main=experiment?experiment.source:recent[0],other=recent.filter(function(r){return r!==main});
 var experimentCard=experiment?row(experiment.title,'今日建议实验 · 规则匹配 · 待验证 · '+experiment.source.brand,experiment.measure,creatorLink(experiment.source.sourceUrl,'依据'))+'<details class="source-health"><summary>展开并复制今日实验任务单</summary>'+researchHandoffMarkup(dailyExperimentHandoff(experiment))+'</details>':'';
 var secondary=other.length?'<details class="source-health"><summary>其余近期官方记录 · '+other.length+' 条</summary>'+other.map(function(r){var task=dailyResearchExperiment([r]);return evidence(r)+(task?'<details class="source-health"><summary>'+esc(task.title)+' · 规则匹配 · 待验证</summary>'+researchHandoffMarkup(dailyExperimentHandoff(task))+'</details>':'')}).join('')+'</details>':'';
 var links=action('feeds','查看竞品动态','data-briefing-target="competitors"')+' '+action('today','查看模型动态（'+releaseCount+'）','data-release-target="all" data-release-mode-target="confirmed" data-release-window-target="7"')+' '+action('feeds','查看创新机会','data-briefing-target="innovation"')+' '+action('feeds','查看海外爆款','data-briefing-target="cases"');
 return '<section class="overview-panel"><header class="overview-panel-head"><div><h2>今日研究入口</h2><p>先选择一项待验证的研究任务，再阅读相关证据。</p></div></header><div class="overview-list">'+
 experimentCard+(main?evidence(main):'<p class="overview-empty">当前快照暂无可展示的近期竞品功能摘要；不代表没有更新。</p>')+secondary+
 '<div class="briefing-original-links">'+links+'</div></div></section>';
}


function unifiedReleaseBody(releases,stages,promos,releaseRow,promoMatches,companyHtml,stageHtml,audioEmpty){ var unifiedRows=releases.map(function(x){return {day:x.publishedAt,html:releaseRow(x,promos.filter(function(post){return x.versions.some(function(v){return promoMatches(post,v)})}))}}).concat(stages.map(function(x){return {day:x.stageDate,html:releaseRow(Object.assign({},x,{publishedAt:x.stageDate,access:releaseStageAccess(x)}),[])}})).sort(function(a,b){return String(b.day).localeCompare(String(a.day))});
 return state.releaseSort==='date'?(unifiedRows.length?'<section class="release-company"><div class="release-company-head"><h2>模型动态 · 时间倒序</h2><span>'+unifiedRows.length+' 条事件</span></div><div class="release-grid">'+unifiedRows.map(function(x){return x.html}).join('')+'</div></section>':empty(audioEmpty)):(companyHtml+stageHtml||empty(audioEmpty));
}

var videoSpecFields=[['resolution','最高输出'],['fps','输出帧率'],['duration','时长'],['images','参考图'],['videos','参考视频'],['audioRefs','参考音频/声音'],['nativeAudio','音频能力'],['keyframes','关键帧'],['editing','编辑能力']];
function capabilityRows(families){
 var ids=new Map((families||[]).filter(function(f){return f.category==='video'}).map(function(f){return [f.id,f]})),seen=new Set();
 return (Array.isArray(state.capabilities)?state.capabilities:[]).flatMap(function(c){var f=ids.get(c.familyId),v=f&&(f.versions||[]).find(function(v){return v.id===c.versionId}),key=c.familyId+'|'+c.versionId+'|'+c.endpoint;if(!v||!c.endpoint||!c.scope||!chronicleDay(c.verifiedOn)||!Array.isArray(c.sources)||!c.sources.length||!c.sources.every(function(u){return !!creatorOriginalUrl(u)})||!c.specs||typeof c.specs!=='object'||seen.has(key))return [];seen.add(key);return [{record:c,family:f,version:v}]});
}
function capabilityValue(c,k){var value=c.specs[k];return value==null?((c.officialNotStated||[]).includes(k)?'官方未注明':'暂无数据'):value===0?'不支持':String(value)+(k==='fps'?' fps':typeof value==='number'&&['images','videos','audioRefs'].includes(k)?' 个':'')}
function capabilityEvidence(c){return '<small>'+esc(c.scope+' · 核对 '+c.verifiedOn)+'</small><p>'+esc(c.limits||'')+'</p><div class="model-detail-links">'+(c.sources||[]).map(function(u,i){return creatorLink(u,'官方文档 '+(i+1))}).join('')+'</div>'}
function versionCapabilityMarkup(f,v){
 if(f.category!=='video')return '';
 var rows=capabilityRows([f]).filter(function(r){return r.version.id===v.id});
 if(state.dataErrors&&state.dataErrors['model-capabilities.json'])return '<p class="model-detail-note">官方规格数据暂未读取成功，请刷新后重试；不代表该型号缺少能力。</p>';
 return rows.length?rows.map(function(r){var c=r.record;return '<div class="model-detail-note"><strong>官方接口能力 · '+esc(c.endpoint)+'</strong><dl class="model-detail-facts">'+videoSpecFields.map(function(k){return '<div><dt>'+esc(k[1])+'</dt><dd>'+esc(capabilityValue(c,k[0]))+'</dd></div>'}).join('')+'</dl>'+capabilityEvidence(c)+'</div>'}).join(''):'<p class="model-detail-note">暂无版本级官方规格核验；未知不等于不支持。</p>';
}
function videoCapabilityComparison(families){
 if(state.modelCategory!=='video')return '';
 if(state.dataErrors&&state.dataErrors['model-capabilities.json'])return '<section class="overview-panel"><h2>视频模型能力对比</h2><p class="page-desc">官方规格数据暂未读取成功，请刷新后重试。</p></section>';
 var rows=capabilityRows(families),total=(families||[]).reduce(function(n,f){return n+(f.versions||[]).length},0),covered=new Set(rows.map(function(r){return r.family.id+'|'+r.version.id})).size;
 return '<section class="overview-panel"><div class="section-head"><div><h2>视频模型能力对比</h2><p>按具体型号及官方服务端点比较，不等同于聚合平台实际开放能力。</p></div><span class="head-meta">'+covered+' / '+total+' 个筛选版本已有规格</span></div>'+(rows.length?'<div class="capability-table-wrap" style="overflow:auto;max-width:100%" role="region" aria-label="视频能力对比，可横向滚动" tabindex="0"><table class="capability-table" style="width:100%;min-width:1100px;border-collapse:collapse;font-size:12px;text-align:left"><thead><tr><th scope="col" style="padding:9px 10px;border-bottom:1px solid var(--line)">型号 / 服务</th>'+videoSpecFields.map(function(k){return '<th scope="col" style="padding:9px 10px;border-bottom:1px solid var(--line)">'+esc(k[1])+'</th>'}).join('')+'<th scope="col" style="padding:9px 10px;border-bottom:1px solid var(--line)">使用限制 / 证据</th></tr></thead><tbody>'+rows.map(function(r){var c=r.record;return '<tr><td style="padding:10px;border-bottom:1px solid var(--line);vertical-align:top"><button type="button" class="text-link" data-model-open="'+esc(r.family.id)+'" data-model-version="'+esc(r.version.id)+'">'+esc(r.version.name)+'</button><small class="model-row-note">'+esc(c.scope)+'</small></td>'+videoSpecFields.map(function(k){return '<td style="padding:10px;border-bottom:1px solid var(--line);vertical-align:top">'+esc(capabilityValue(c,k[0]))+'</td>'}).join('')+'<td style="min-width:200px;padding:10px;border-bottom:1px solid var(--line);vertical-align:top">'+capabilityEvidence(c)+'</td></tr>'}).join('')+'</tbody></table></div>':'<p class="overview-empty">当前筛选下暂无版本级核实规格。</p>')+'<p class="page-desc">未知项不写作不支持；不同模式的最大分辨率、时长及素材数量可能不能同时达到。其余版本保留在下方目录，逐步补证。</p></section>';
}


// Release day comes from canonical evidence, not from a platform observation.
function modelAccessTimeline(version){
 var labels={announced:'厂商官宣',platform:'平台可用',api:'API 可调用',observed:'首次看到'};
 var rows=Array.isArray(version.accessTimeline)?version.accessTimeline.slice():[];
 var proof=version.releaseEvidence;
 if(proof&&proof.publishedAt&&proof.sourceUrl)rows.unshift({kind:'announced',date:proof.publishedAt,surface:proof.sourceName||'厂商原文',sourceUrl:proof.sourceUrl});
 else if(Array.isArray(version.historicalMilestones))version.historicalMilestones.forEach(function(m){
  if(m&&m.stage==='announcement'&&m.datePrecision==='day'&&m.verifiedAt)
   rows.push({kind:'announced',date:m.date,surface:m.sourceName||'厂商原文',sourceUrl:m.sourceUrl});
 });
 var seen=new Set();
 rows=rows.filter(function(r){
  if(!r||!Object.prototype.hasOwnProperty.call(labels,r.kind)||!r.surface||!/^\d{4}-\d{2}-\d{2}$/.test(r.date||'')||safeUrl(r.sourceUrl)==='#')return false;
  var key=[r.kind,r.date,r.surface].join('|');
  if(seen.has(key))return false;
  seen.add(key);return true;
 }).sort(function(a,b){return a.date.localeCompare(b.date)||Object.keys(labels).indexOf(a.kind)-Object.keys(labels).indexOf(b.kind)});
 if(!rows.length)return '';
 return '<div class="model-access-timeline"><h4>接入时间线</h4><ol>'+rows.map(function(r){
  var link=function(url,label){return '<a href="'+esc(safeUrl(url))+'" target="_blank" rel="noopener noreferrer">'+label+' ↗</a>'};
  return '<li><time datetime="'+esc(r.date)+'">'+esc(r.date)+'</time><div><strong>'+esc(labels[r.kind])+' · '+esc(r.surface)+'</strong><p>'+(r.detail?esc(r.detail)+' ':'')+link(r.sourceUrl,'原文')+(safeUrl(r.trialUrl)!=='#'?' · '+link(r.trialUrl,'打开体验'):'')+(safeUrl(r.policyUrl)!=='#'?' · '+link(r.policyUrl,'地区政策'):'')+'</p></div></li>';
 }).join('')+'</ol></div>';
}

function latestDatedVersion(m){
 return (m.versions||[]).filter(function(v){return /^\d{4}-\d{2}-\d{2}$/.test(v.releaseDate||'')}).slice().sort(function(a,b){return b.releaseDate.localeCompare(a.releaseDate)||String(a.name).localeCompare(String(b.name))})[0]||null
}
var closedModelGroups=new Set();
function historicalMilestoneLabel(s){return ({"release":"发布","early-access":"早期访问","general-availability":"全面开放","api-availability":"API 可用","preview":"预览","alpha":"Alpha 公开","announcement":"已官宣","official-introduction":"官方介绍","development-milestone":"研发阶段","documented-availability":"已有可用记录","model-update":"模型更新"})[s]||"历史节点"}

// Keep curated examples and supplement missing language families from verified releases.
function practiceModels(){
 var cards=(state.modelPractice.models||[]).slice(),extra=[];
 (state.models||[]).forEach(function(f){
  if(f.category!=='llm')return;
  var v=(f.versions||[]).filter(function(item){
   var e=item.releaseEvidence;
   return e&&e.evidenceType==='official-release'&&e.summary&&e.sourceUrl&&e.verifiedAt&&item.releaseDate;
  }).sort(function(a,b){return b.releaseDate.localeCompare(a.releaseDate)})[0];
  if(!v||cards.some(function(x){return x.modelVersionId===v.id||x.model===v.name}))return;
  var e=v.releaseEvidence;
  extra.push({model:e.modelName||v.name,vendor:f.vendor,category:'大语言模型',modelFamilyId:f.id,modelVersionId:v.id,
   summary:e.summary,officialUrl:e.sourceUrl,apiUrl:v.modelCardUrl,tags:['官方发布'],date:v.releaseDate});
 });
 return cards.concat(extra.sort(function(a,b){return b.date.localeCompare(a.date)}));
}
