// Evidence-based innovation hypotheses and agent research.
// V4 opportunity reading: a deterministic topic match across existing snapshots.
// Never feed hypotheses into canonical model facts, search or product observations.
var innovationThemes=[
 {id:'sound',title:'影视声音工作台',form:'画布节点 / 垂直工作台',pain:'生成视频的对白、环境音与配乐难以独立修订。',idea:'探索音轨拆分、局部声音替换与时间线同步。',test:'先做同一条视频的音轨分离、对白替换和回写对照，检查音画同步与原声损伤。',pattern:/音轨|音视频生成|音频翻译|对白替换|口型同步|音效生成|人声分离|audio processing|track separation|audio separat|audio translation|lip.sync|sound effect|audio.video generation|whisperx/i},
 {id:'character',title:'角色与漫画资产工作台',form:'垂直 Studio / 资产节点',pain:'角色跨画格、分镜和场景的一致性难以维护。',idea:'探索角色档案、参考图复用、画格重绘和可编辑交付。',test:'用同一人物生成多场景画格，再修改单格，检查人物一致性与编辑范围。',pattern:/漫画|漫剧|三视图|角色一致性|角色设定|角色资产|角色多视角|character consistency|character turnaround|character sheet|mangaka|manga workspace|comic panel|comic studio/i},
 {id:'previs',title:'白模导演与镜头预演',form:'独立工具 / 画布节点',pain:'复杂镜头的站位、视角和运动难以通过纯文字控制。',idea:'探索白模调度、结构化分镜、镜头参数与参考帧交付。',test:'用相同镜头分别进行纯提示词与白模辅助测试，比较站位和运镜遵循度。',pattern:/白模|灰模|镜头预演|分镜|运镜控制|镜头控制|camera control|camera movement|storyboard|previs|shot planning/i},
 {id:'graphic',title:'可编辑视觉与动态图形素材',form:'小工具 / 资产节点',pain:'生成的文字、图形和视觉资产难以精确修改或重复利用。',idea:'探索文字校正、矢量或透明素材、动态表情包的可编辑交付。',test:'按原始需求分别验证文字准确度、背景分离与实际导出格式，不假定模型原生支持这些格式。',pattern:/文字.*(?:修正|校正|渲染|编辑)|矢量|透明背景|动态图形|表情包|sprite sheet|vector asset|transparent background|text rendering|text correction|\bsvg\b|\bgif\b/i},
 {id:'workflow',title:'多模型创作与后期编排',form:'画布节点 / 工作流模板',pain:'跨模型切换、生成任务依赖和后期处理耗费重复操作。',idea:'探索可复用节点、并行生成、质量检查与时间线输出。',test:'先跑一条两阶段创作流程，验证输入输出契约、错误重试与结果可编辑性。',pattern:/工作流|多模型串联|并行生成|节点编排|时间线剪辑|画布节点|comfyui|workflow|parallel|timeline edit|video editor|frame.*render/i}
];
// Editorial category is a hint, not a creative-relevance guarantee.
// Keep actual creative experiments across categories; leave unrelated reporting
// in its original briefing. Never treat selected reports as official launches.
function innovationCreativeCase(item){
 var title=String(item&&item.title||'');
 if(seasonalCreativeCase(item))return true;
 if(!title||/折扣|积分|促销|优惠|discount|coupon|黑五|黑色星期五|black friday/i.test(title))return false;
 var creative=/(?:视频|图像|图片|音频|音乐)(?:生成|模型|编辑)|(?:生成|制作|创作)[^。；，,]{0,32}(?:视频|图像|图片|音频|音乐)|文生图|图生图|图生视频|文生视频|图像模型|文生图模型|AI\s*(?:视频|短片|短剧|动画|漫剧|影像|电影|绘画|广告|音乐)|影视|短片|短剧|漫剧|漫画|动画|分镜|三视图|角色一致性|角色设定|角色资产|音轨|音效|配音|对白|音画同步|字体动画|动效|镜头|运镜|白模|三维作品|3D\s*(?:动画|场景|建模)|落地页|提示词.*(?:视频|图像|角色|场景)|(?:video|image|audio|music)\s+(?:generat|edit|model)|storyboard|cinemat|animation|VFX|LoRA|Blender ID pass|motion capture/i;
 if(!creative.test(title))return false;
 if(['tip','opinion'].includes(item.category))return true;
 // Creative demonstrations and explicit workflow reports may carry the
 // ai-products/ai-models category or no category at all.
 return /实测|实操|对比|盲评|拆解|制作|教程|工作流|用.+(?:生成|创作|做成|制作)|创作者|提示词|演示|开源工具|benchmark|tutorial|demo|workflow|case study/i.test(title);
}
function innovationSignals(snapshot,now){
 var signals=[],seen=new Set(),dateNow=new Date(now),app=snapshot.app||{};
 function add(type,title,detail,url,day,origin,meta){
  var link=creatorOriginalUrl(url);
  if(!title||!link||!day||!withinDays(day,7,dateNow))return;
  var key=[type,newsUrlKey(link),String(title).trim().toLowerCase()].join('|');
  if(seen.has(key))return;seen.add(key);
  signals.push(Object.assign({type:type,title:String(title),detail:String(detail||''),url:link,day:chinaDay(day),origin:String(origin||'')},meta||{}));
 }
 (snapshot.releases||[]).forEach(function(x){
  if(!x||!x.modelFamilyId||!x.modelVersionId||!x.verifiedAt||!x.evidenceType||releaseCategoryOrder(x.category)>=99||x.verificationStatus==='pending')return;
  add('model',x.modelName,x.summary,x.url,x.publishedAt,x.vendor,{category:x.category,modelFamilyId:x.modelFamilyId,modelVersionId:x.modelVersionId,evidenceType:x.evidenceType,access:x.access||''});
 });
 (app.events||[]).forEach(function(x){
  if(!productDatedEvent(x)||!x.publisherCalendarDay)return;
  var source=(app.sources||[]).find(function(s){return s.id===x.sourceId});
  if(!source||!(source.role==='competitor'||source.id==='higgsfield-changelog'))return;
  if(/discount|coupon|pricing|credits|折扣|积分|价格|促销/i.test(x.featureName||''))return;
  add('product',x.featureName,x.productArea,x.sourceUrl,x.publisherCalendarDay,source.vendor||source.name,{updateType:x.updateType});
 });
 (snapshot.batches||[]).forEach(function(batch){
  (batch.items||[]).forEach(function(x){
   if(!x||x.selected!==true||!x.publishedAt||x.links&&x.links.story||!innovationCreativeCase(x))return;
   add('case',x.title,'',x.links&&x.links.original,x.publishedAt,batch.name);
  })
 });
 return signals;
}
function innovationOpportunityRows(snapshot,now){
 var signals=innovationSignals(snapshot,now),repos=snapshot.repos||{},typeOrder={model:0,product:1,case:2};
 return innovationThemes.map(function(theme){
  var found=signals.filter(function(s){return theme.pattern.test(s.title+' '+s.detail)}).sort(function(a,b){return b.day.localeCompare(a.day)||typeOrder[a.type]-typeOrder[b.type]});
  // Reviewed repositories are reference context only, never a recent product claim.
  var references=[],repoSeen=new Set();
  function repoRef(x){
   if(!x||x.archived===true||!x.research||!['readme-reviewed','metadata-reviewed'].includes(x.research.review))return;
   var link=creatorOriginalUrl(x.url),u;try{u=new URL(link)}catch(e){return}
   if(u.hostname!=='github.com'||u.pathname.replace(/\/$/,'').toLowerCase()!=='/'+String(x.repo||'').toLowerCase()||repoSeen.has(x.repo.toLowerCase()))return;
   if(!theme.pattern.test([x.name,x.description,x.research.idea].join(' ')))return;
   repoSeen.add(x.repo.toLowerCase());references.push({title:x.name||x.repo,url:link,review:x.research.review,caution:x.research.caution||'',idea:x.research.idea||'',license:x.license||''});
  }
  (repos.items||[]).forEach(repoRef);
  var shown=[],counts={};
  found.forEach(function(s){counts[s.type]=(counts[s.type]||0)+1;if(counts[s.type]<=2)shown.push(s)});
  return {id:theme.id,title:theme.title,form:theme.form,pain:theme.pain,idea:theme.idea,test:theme.test,signals:shown,signalCount:found.length,references:references.slice(0,3),latest:found[0]&&found[0].day||'',types:Object.keys(counts).length};
 }).filter(function(row){return row.signalCount>0}).sort(function(a,b){return b.latest.localeCompare(a.latest)||b.types-a.types||a.id.localeCompare(b.id)});
}
// Explore beyond the fixed themes without inventing a capability or declaring novelty.
// Exact normalized names only; punctuation and whitespace may vary, never drop version digits.
function innovationModelKey(title){return String(title||'').normalize('NFKC').trim().toLowerCase().replace(/[\s_-]+/g,'')}
function innovationExplorationRows(snapshot,now){
 var signals=innovationSignals(snapshot,now),models=signals.filter(function(s){return s.type==='model'}),products=signals.filter(function(s){return s.type==='product'}),rows=[];
 products.forEach(function(s){
  var links=s.updateType==='model-integration'?models.filter(function(m){return innovationModelKey(m.title)===innovationModelKey(s.title)}):[];
  rows.push({signal:s,related:links.length===1?links[0]:null,question:s.updateType==='model-integration'?'该型号可用的输入、输出与控制项是什么？能否封装成独立工具，而非只增加模型选项？':'这个功能把哪项创作操作变成了独立入口、节点或可重复流程？是否可用更少操作实现同一交付？'});
 });
 models.forEach(function(s){
  if(!['video','image','audio','music','tts','speech','audio-other'].includes(s.category)&&!innovationThemes.some(function(t){return t.pattern.test(s.title+' '+s.detail)})&&!(s.category==='llm'&&modelCreativeLlmCandidate(s.detail)))return;
  rows.push({signal:s,related:null,question:'对照上一代，用固定素材分别验证可控性、失败边界及输出；再决定是否值得封装。'});
 });
 signals.filter(function(s){return s.type==='case'&&!innovationThemes.some(function(t){return t.pattern.test(s.title+' '+s.detail)})}).forEach(function(s){
  rows.push({signal:s,related:null,question:'阅读创作者原帖，拆出输入、关键步骤和可复现结果；先判断是否属于创作产品机会。'});
 });
 return rows.sort(function(a,b){return b.signal.day.localeCompare(a.signal.day)||({product:0,model:1,case:2}[a.signal.type]-{product:0,model:1,case:2}[b.signal.type])});
}
// Research axes are prompts for verification, not structured claims of model support.
function modelCreativeLlmCandidate(text){
 return /视频理解|视频分析|视频剪辑|剪辑决策|镜头理解|分镜规划|创作规划|工具调用|多模态.{0,18}(?:视频|图像|音频)|video understanding|video analysis|video edit|shot planning|storyboard|tool.calling|multimodal.{0,24}(?:video|image|audio)|编程|编码|软件工程|代码生成|网页|前端|游戏|3D|三维|脚本|coding|software engineering|code generation|web development|front.end|game development|scripting/i.test(String(text||''));
}
function modelCapabilityReview(model){
 if(!model||!['official-release','official-model-card'].includes(model.evidenceType)||!creatorOriginalUrl(model.url))return null;
 var detail=String(model.summary||model.detail||''),category=model.category||'',axes=[];
 var rules=[
  {id:'resolution',label:'画质与输出规格',pattern:/(?:\b(?:4K|8K|1080p|720p|768p|2160p|4320p)\b|高清生成|超分辨率|分辨率|native resolution|upscal)/i,check:'确认原生生成还是后置超分、各模式的实际像素及压缩；同素材比较细节与交付可用性。'},
  {id:'duration',label:'时长与连续叙事',pattern:/\d+\s*(?:秒|分钟|seconds?|minutes?)|多镜头|多场景|连续叙事|multi.shot|multi.scene/i,check:'逐档测试最长可用时长、动作和镜头连续性；核对时长与分辨率、参考控制是否可同时使用。'},
  {id:'control',label:'空间、运镜与白模控制',pattern:/3D\s*运镜|三维运镜|白模|灰模|相机轨迹|镜头控制|运镜|3D camera|camera path|camera control|previs|depth map|深度图|姿态控制/i,check:'验证相机轨迹、几何布局、遮挡与白模参考遵循；明确需要何种输入，不默认支持白模渲染。'},
  {id:'reference',label:'参考资产与局部编辑',pattern:/首尾帧|参考图|参考生成|图像编辑|角色一致性|角色保持|人物一致性|多参考|reference image|keyframe|image edit|character consistency|identity preservation/i,check:'固定产品或角色参考，测试身份、Logo、姿态、风格保持及局部编辑边界。'},
  {id:'audio',label:'声音与音画联动',pattern:/原生音频|原生音视频|音视频生成|音画同步|音频生成|配音|口型同步|native audio|audio.video generation|lip.sync/i,check:'核对可用音轨、对白声线、同步、音质与分轨输出，区分原生生成和后期合成。'},
  {id:'repair',label:'视觉自检与修复',pattern:/自我修正|自我纠错|画面文字|文字校正|self.correct|self.repair|text rendering|text correction/i,check:'提供带准确品牌文案的失败样本，测试错误检测、局部修复、误改率及人工审美。'},
  {id:'agent',label:'Agent 理解、规划与剪辑',pattern:/视频理解|视频分析|视频剪辑|剪辑决策|镜头理解|分镜规划|创作规划|工具调用|video understanding|video analysis|video edit|shot planning|storyboard|tool.calling/i,check:'固定原片及创作 brief，要求结构化镜头表、剪辑点、工具参数及可执行时间线；验证实际工具执行，不把视频理解等同于剪辑能力。'},
  {id:'creative-code',label:'创意编程、网页、游戏与三维工具',pattern:/编程|编码|软件工程|代码生成|网页|前端|游戏|3D|三维|脚本|coding|software engineering|code generation|web development|front.end|game development|scripting/i,check:'用同一交互网页、游戏小样或三维场景 brief 比较代码可运行性、视觉还原、交互、动画、性能及可编辑交付；验证实际渲染器和工具执行，不把编码能力等同于原生渲染。'},
  {id:'economy',label:'推理效率与生成经济性',pattern:/低成本|高性价比|推理成本|低延迟|推理加速|生成速度|吞吐|cost.efficien|inference cost|low.latency|throughput|faster inference/i,check:'同模式、同输出规格、同质量门槛记录实际生成成本和等待时间；计入失败、重试及后期，不拿套餐折扣当推理成本。'}
 ];
 rules.forEach(function(r){if((r.id!=='creative-code'||category==='llm')&&r.pattern.test(detail))axes.push({id:r.id,label:r.label,check:r.check})});
 if(category==='llm'&&modelCreativeLlmCandidate(detail)&&!axes.some(function(r){return r.id==='agent'||r.id==='creative-code'}))axes.push({id:'agent',label:'Agent 多模态创作研究',check:'固定素材，验证理解准确性、结构化规划和真实工具执行；不预设支持视频编辑。'});
 return {axes:axes,access:String(model.access||''),detail:detail,source:model.url};
}
function copyResearchOrTemplate(target){
 var b=target.closest('[data-copy-research-brief],[data-copy-template]');
 if(!b)return false;
 var brief=b.parentElement.querySelector('[data-research-brief]'),item=b.hasAttribute('data-copy-template')?(state.promptTemplates.items||[]).find(function(x){return x.id===b.dataset.copyTemplate}):null,value=brief?brief.textContent:item&&item.body;
 if(value&&navigator.clipboard)navigator.clipboard.writeText(value).then(function(){b.textContent='已复制'}).catch(function(){b.textContent='复制失败，请手动选择'});else b.textContent='请手动选择文本';
 return true;
}
function researchHandoffMarkup(text){
 return '<div class="prompt-row"><h3>研发任务单 · 可复制</h3><p class="page-desc">复制后可粘贴到研发讨论或任务文档；不自动立项。</p><pre data-research-brief>'+esc(text)+'</pre><button type="button" class="filter-chip" data-copy-research-brief>复制研发任务单</button></div>';
}
function modelResearchHandoff(model,review){
 return ['# 模型能力验证｜'+(model.modelName||model.title),'状态：待实测；非已立项或已接入。','官方来源：'+review.source,'官方摘要：'+(review.detail||'现有摘要不足，先查官方模型卡及规格。'),'访问条件：'+(review.access||'待核实 API、权限及商用许可。'),'目标：改善 Renoise Agent 创作质量、效率或可控性。','实验：固定授权素材、创作 brief、输出规格和当前产品基线；记录精确模型版本、接口模式、参数及重复样本。','专项验证：'].concat(review.axes.length?review.axes.map(function(a){return '- '+a.label+'：'+a.check}):['- 先核实输入输出契约、能力边界及可执行接口。'],['统一验收：人工盲评与技术检查分开；记录失败、返工、耗时、生成/重试/后期总成本及可用交付数。','交付：最小可复现工作流/Skill 或工具契约、输入输出样例、失败样本、对比结果及接入/暂缓建议。','决策：未实测不得填入效果提升；先核对内部现状和授权。']).join('\n');
}
function agentResearchHandoff(r){
 return ['# Agent 研发任务｜'+r.title,'状态：待实测；非已立项或已实现。','目标：提升创作者的有效交付质量与操作效率。','固定输入：'+r.brief,'候选流程：'+r.plan,'当前基线：同素材、同约束使用现有流程，记录版本及失败样本。','验收：'+r.checks,'体验指标：首次可用作品时间、人工操作、干预、返工、有效交付；指标待测。','工具契约：明确输入、输出、模型版本、异常与重试、可编辑中间产物。','交付：可复现工作流/Skill、对照样片、失败记录和是否产品化的建议。','近期研究证据：'].concat(r.signals.map(function(s){return '- '+s.day+'｜'+s.origin+'｜'+s.title+'｜'+s.url}),['注意：关联记录不等于独立验证或真实用户需求；用户留存需实际授权数据。']).join('\n');
}
function modelCapabilityReviewMarkup(model){
 var r=modelCapabilityReview(model);if(!r)return '';
 return '<h3>能力上限与产品化研究 · 待实测</h3><p class="page-desc">以下按已有官方来源摘要匹配研究维度；提及不等于已支持，未提及不等于不支持。上限与模式组合仍需查官方规格及实测。</p>'+(r.access?'<p><strong>已记录访问方式：</strong>'+esc(r.access)+'</p>':'')+(r.axes.length?'<div class="briefing-list">'+r.axes.map(function(a){return '<p><strong>'+esc(a.label)+'：</strong>'+esc(a.check)+'</p>'}).join('')+'</div>':'<p>现有摘要不足以识别明确的特殊能力，先检查官方模型卡与接口规格。</p>')+'<p><strong>统一经济性验证：</strong>同质量门槛下记录总生成、重试、后期成本与可用交付数，计算每个可用作品成本；未取得实际数据前不判断便宜程度。</p><p><strong>产品化判断：</strong>将可重复验证的能力封装成工具、Skill 或画布节点，再验证 Agent 是否可以稳定调用。 '+creatorLink(r.source,'官方能力证据')+'</p>'+researchHandoffMarkup(modelResearchHandoff(model,r));
}
function innovationModelTestPlan(signal){
 if(!signal||signal.type!=='model')return null;
 var plans={
  video:['固定参考图、提示词、镜头及可比时长','对比主体一致性、运动轨迹、镜头控制、音画同步（如官方支持）','记录失败样本、重复生成稳定性及输出限制'],
  image:['固定角色参考、文本、布局与编辑区域','对比角色保持、文字准确度、局部编辑范围','检查输出分辨率、透明或矢量格式是否确实可用'],
  audio:['固定视频或音频参考、对白和环境音','对比音质、时间戳、声源保持和同步','检查独立音轨、可编辑输出与授权限制'],
  music:['固定场景、时长、情绪及参考节奏','对比结构、节奏、情绪和重复生成一致性','检查编辑、分轨和授权边界'],
  tts:['固定多语言台词、情绪与发音词表','对比可懂度、发音、停顿与情绪稳定性','核查说话人授权和对齐时间戳'],
  llm:['固定同一创作 brief、素材、可用工具与交付规格，比较不同模型作为 Agent 主脑','对比剧本分镜、镜头与剪辑决策、视觉理解、网页/游戏原型或三维脚本（按任务选用），实际执行后评价作品','核对工具调用、代码运行、渲染输出、错误恢复、人工干预与可复现性；区别模型推理与工具完成的结果']
 };
 return {status:'待实测',baseline:'上一可用版本；若接口或输入不可比，记录差异，不强行评分',steps:plans[signal.category]||plans.llm};
}
function innovationImplementationPlan(row){
 var lanes={
  sound:['输入：原始视频及授权音频','处理：音轨拆分 → 局部生成或替换 → 对齐时间线','交付：可编辑轨道及回写视频'],
  character:['输入：授权人物参考与剧本','处理：固定角色档案 → 多视图 → 分镜及画格编辑','交付：可复用角色资产与画格'],
  previs:['输入：场景、人物站位与镜头描述','处理：结构化场景 → 灰模预演 → 视频模型参考','交付：参考帧、轨迹及镜头结果'],
  graphic:['输入：构图、文字、透明或矢量资产需求','处理：生成 → 校正 → 独立格式验证','交付：可编辑素材及实际格式'],
  workflow:['输入：统一素材与创作任务','处理：节点输入输出 → 生成编排 → 失败恢复与质检','交付：可重跑工作流与媒体结果']
 };
 return {steps:lanes[row.id]||[],references:row.references||[],status:'实现路径假设 · 未运行第三方代码'};
}
function innovationExplorationMarkup(snapshot,now){
 var rows=innovationExplorationRows(snapshot,now).filter(function(r){return matches([r.signal.title,r.signal.origin,r.signal.detail,r.question].join(' '))}),labels={model:'已核实模型发布',product:'官方产品日志',case:'创作者精选线索'};
 var list=rows.slice(0,12).map(function(r){var s=r.signal,plan=innovationModelTestPlan(s);
  return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(s.day+' · '+labels[s.type]+' · '+s.origin)+'</span><strong>'+esc(s.title)+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded">'+(s.detail?'<p>'+esc(s.detail)+'</p>':'')+(s.type==='model'?modelCapabilityReviewMarkup(s):'')+'<p><strong>探索问题：</strong>' +esc(r.question)+'</p>'+(plan?'<p><strong>能力测试清单 · '+esc(plan.status)+'</strong></p><p>'+esc(plan.baseline)+'</p><ol>'+plan.steps.map(function(x){return '<li>'+esc(x)+'</li>'}).join('')+'</ol>':'')+'<div class="briefing-original-links">'+creatorLink(s.url,'原始记录')+'</div>'+(r.related?'<p><strong>同名型号关联：</strong>'+esc(r.related.origin+' · '+r.related.title+' · '+r.related.day)+' '+creatorLink(r.related.url,'独立模型记录')+'。同名候选，不证明接口、权重或能力完全一致。</p>':'')+'</div></details></article>';
 }).join('');
 return '<section class="briefing-digest-section"><div class="section-head"><h2>新能力与功能探索</h2><span class="head-meta">'+Math.min(rows.length,12)+' / '+rows.length+' 条</span></div><p class="page-desc">保留主题之外的信号；不把既有模型功能认定为新增能力，不把官方日志日期当模型首发日期。</p><div class="briefing-list">'+(list||empty('近七天暂无符合条件的探索信号。'))+'</div></section>';
}
function innovationSurfaceMarkup(app,now){
 var sources=(app||{}).sources||[],rows=((app||{}).events||[]).filter(function(e){
  return e.kind==='new-product-surface'&&e.claimType==='first-party-product-surface'&&e.featureName&&withinDays(e.observedAt,7,new Date(now))&&creatorOriginalUrl(e.featureUrl||e.sourceUrl);
 }).map(function(e){var source=sources.find(function(s){return s.id===e.sourceId&&s.role==='competitor'&&s.type==='product-surface'});return source?{event:e,brand:source.vendor}:null}).filter(Boolean).filter(function(r){return matches([r.brand,r.event.featureName].join(' '))});
 rows.sort(function(a,b){return String(b.event.observedAt).localeCompare(String(a.event.observedAt))});
 return '<section class="briefing-digest-section"><div class="section-head"><h2>产品入口变化 · 观察时间</h2><span class="head-meta">'+rows.length+' 条</span></div><p class="page-desc">仅比较成功读取后的新增可见入口；首次基线不算更新，入口消失不代表下线。</p><div class="briefing-list">'+(rows.slice(0,12).map(function(r){var e=r.event;return '<article class="briefing-card"><div class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(r.brand+' · '+chinaDay(e.observedAt)+' · '+(e.surfaceStage==='coming-soon'?'官方预告 · ':'')+'首次观察，非发布日期')+'</span><strong>'+esc(e.featureName)+'</strong></span>'+creatorLink(e.featureUrl||e.sourceUrl,'官方入口')+'</div></article>'}).join('')||empty('暂无已成功观察的入口变化；查看功能矩阵中的现有能力。'))+'</div></section>'
}
// Reuse the existing evidence pipeline; these are test hypotheses, not tested capabilities.
var agentCreativeTasks=[
 {id:'product-ad',title:'产品广告 / 宣传片',brief:'授权产品参考图、品牌卖点、目标受众与交付规格。',pattern:/产品广告|产品宣传|产品一致性|商品一致性|商品图|产品摄影|商业摄影|品牌广告|产品展示|产品保真|product (?:advertis|commercial|photograph|showcase|consistency|preserv)|brand commercial|\bTVC\b/i,plan:'理解卖点与产品真值 → 创意分镜 → 产品参考资产 → 镜头生成 → 声音与落版。',checks:'产品外形、Logo、材质和卖点表达；镜头节奏、品牌信息准确度。'},
 {id:'story',title:'短片 / 短剧连续叙事',brief:'剧本、角色参考、场景约束、镜头时长与叙事目标。',pattern:/短片|短剧|漫剧|分镜|多场景|多镜头|storyboard|short film|multi.scene|multi.shot|character consistency/i,plan:'结构化剧本 → 角色场景资产 → 分镜与镜头依赖 → 镜头生成 → 连贯性检查。',checks:'人物、场景、道具连续性；叙事清楚、镜头衔接、局部重做影响范围。'},
 {id:'character-assets',title:'人物三视图与风格资产',brief:'固定授权人物参考、身份与服装描述、正侧背视角、目标风格及场景。',pattern:/人物三视图|角色三视图|角色一致性|角色设定|角色多视角|角色资产|角色.{0,8}LoRA|身份一致性|character consistency|character turnaround|character sheet|character asset|identity preservation/i,plan:'结构化角色档案 → 三视图与风格变体 → 复用角色参考生成不同场景 → 检测一致性与局部修正。',checks:'身份、体型、服装和视角正确性；跨镜头保持、风格差异与资产复用。'},
 {id:'visual-qa',title:'视觉质量与广告文字校验',brief:'固定授权品牌/产品图、必须正确的文字和 Logo、目标构图及交付分辨率。',pattern:/画面文字|文字.{0,8}(?:修正|校正|准确|渲染)|字体动画|文字编辑|Logo.{0,8}(?:准确|保真|一致)|4K (?:输出|生成)|supports 4K|text (?:rendering|correction|accuracy)|typography|logo preservation/i,plan:'锁定品牌资产与文案 → 图像生成/编辑 → 检查文字、构图和材质 → 定向修正 → 验证实际交付分辨率。',checks:'文字与品牌信息准确、产品保真、细节质感、修改范围；人工审美和技术检查分别记录。'},
 {id:'agent-workflow',title:'Agent 自动编排与可编辑交付',brief:'明确创作任务、素材、可用模型工具与期望输出。',pattern:/(?:创作|creation|creative|模型|model).{0,20}(?:Agent|路由|routing|编排|orchestrat)|(?:Agent|路由|routing|编排|orchestrat).{0,24}(?:创作|creation|creative|模型|model)|\blibtv-use\b|多模型串联|并行生成|parallel.*generat|generat.*parallel|生成.*并行|并行.*生成/i,plan:'结构化需求 → 任务拆解 → 工具与模型路由 → 保存中间结果 → 失败恢复及局部修改。',checks:'任务完成率、用户操作步骤、人工干预、失败恢复及交付可编辑性。'},
 {id:'sound',title:'声音设计与音画交付',brief:'同一授权视频、台词、声线、情绪、音乐和音效要求。',pattern:/音轨|音频翻译|配音|声线|音画同步|口型同步|原生音视频|audio processing|track separation|audio translation|voiceover|lip.sync|audio.video generation/i,plan:'对白与音乐规划 → 角色声线 → 音轨生成/拆分 → 时间线对齐 → 局部替换。',checks:'发音、情绪、音质、原声保护、音画同步和分轨可编辑性。'}
];
function agentTaskResearchRows(snapshot,now){
 var signals=innovationSignals(snapshot,now);
 return agentCreativeTasks.map(function(task){
  var found=signals.filter(function(s){return task.pattern.test(s.title+' '+s.detail)}).sort(function(a,b){return b.day.localeCompare(a.day)||({product:0,model:1,case:2}[a.type]-{product:0,model:1,case:2}[b.type])});
  var unique=[],keys=new Set();
  // Distinct dated product entries can share a changelog URL. Keep their event identities;
  // other originals are deduplicated across providers, not treated as independent confirmations.
  found.forEach(function(s){var url=newsUrlKey(s.url);if(!url)return;var k=s.type==='product'?url+'|'+newsTitleKey(s.title)+'|'+s.day:url;if(!keys.has(k)){keys.add(k);unique.push(s)}});
  var selected=[],selectedKeys=new Set(),types=new Set();
  // Prefer diverse evidence: latest record, then one example of each other type,
  // then fill the remaining slots without changing the actual evidence count.
  unique.forEach(function(s){if(selected.length<3&&!types.has(s.type)){selected.push(s);selectedKeys.add(s);types.add(s.type)}});
  unique.forEach(function(s){if(selected.length<3&&!selectedKeys.has(s)){selected.push(s);selectedKeys.add(s)}});
  return {id:task.id,title:task.title,brief:task.brief,plan:task.plan,checks:task.checks,signals:selected,signalCount:unique.length,latest:unique[0]&&unique[0].day||''};
 }).filter(function(r){return r.signalCount>0}).sort(function(a,b){return b.latest.localeCompare(a.latest)||b.signalCount-a.signalCount||a.id.localeCompare(b.id)});
}
function agentTaskResearchMarkup(snapshot,now){
 var rows=agentTaskResearchRows(snapshot,now).filter(function(r){return matches([r.title,r.brief,r.plan,r.checks,r.signals.map(function(s){return s.title+' '+s.origin}).join(' ')].join(' '))});
 if(!rows.length)return '';
 var labels={model:'已核实模型发布',product:'官方产品日志',case:'创作者精选线索'};
 return '<section class="briefing-digest-section"><div class="section-head"><h2>Agent 创作任务验证</h2><span class="head-meta">近7天 · '+rows.length+' 个有证据的研究方向</span></div><p class="page-desc">把近期信号转成可与工程师讨论的商业创作任务。以下是候选测试方案，不代表已实现或已取得效果提升。</p><div class="briefing-list">'+rows.map(function(r){return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(r.latest+' · '+r.signalCount+' 条关联记录 · 待实测')+'</span><strong>'+esc(r.title)+'</strong><span>'+esc(r.checks)+'</span></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p><strong>固定输入：</strong>'+esc(r.brief)+'</p><p><strong>Agent 方案假设：</strong>'+esc(r.plan)+'</p><p><strong>对照实验：</strong>先用当前产品流程建立基线，再用候选 Agent 流程处理同一素材和约束；记录模型及工作流版本、失败样本与人工评审。</p><p><strong>质量验收：</strong>'+esc(r.checks)+'</p><p><strong>体验验收：</strong>记录有效交付、首次可用作品所需时间、人工操作与返工；后续用经授权的实际使用数据验证用户是否更愿意持续使用。不填造指标值。</p><h3>近期研究证据</h3>'+r.signals.map(function(s){return '<div class="overview-row"><span>'+esc(labels[s.type]+' · '+s.day+' · '+s.origin)+'<br><strong>'+esc(s.title)+'</strong></span>'+creatorLink(s.url,'原始证据')+'</div>'}).join('')+researchHandoffMarkup(agentResearchHandoff(r))+'</div></details></article>'}).join('')+'</div></section>';
}
function agentResearchCharterMarkup(){
 return '<details class="source-health"><summary>Renoise Agent · 产品研究与质量标准</summary><p class="page-desc">研究目标：让用户更轻松、可控地创作高质量商业作品；以下为研究清单与待验证标准，不是现有能力或已测效果。</p><h3>五项工作职责</h3><p>产品体验优化 · 工作流封装 · 新功能研发 · 竞品差异化 · 创作质量提升</p><h3>与 Agent 工程师协作</h3><p>理解用户简报 → 创意与分镜规划 → 模型路由 → 可复用工具及资产 → 质量检查 → 局部修改 → 可编辑交付。</p><h3>创作环节与验证</h3><p>创意与品牌卖点；人物三视图、角色/产品/场景一致性与风格；分镜及白模；图像、视频动作与镜头连续性；声线、配音、音乐、音效与音画同步；剪辑、落版及交付。</p><p><strong>最小实验：</strong>同素材、同约束、记录模型和工作流版本，比较生成质量、操作效率、可控性及返工成本。无实测不宣称改进。</p><p><strong>研发讨论：</strong>原始证据 → 用户痛点 → 竞品做法 → Agent / 工具 / 节点方案 → 最小实验 → 决策。优先产品广告、产品发布宣传、品牌短片及其他实际创作场景。</p>'+creatorLink('https://github.com/Ai-luren/AI-Creator-Radar/blob/main/docs/renoise-agent-research.md','完整研究纲领')+'</details>';
}
function innovationPage(tabs){
 var snapshot={releases:state.modelReleases,app:state.appUpdates,repos:state.repoRadar,batches:[{name:'AIHOT',items:state.aihot.items},{name:'AIPick',items:(state.aipick||{}).items}]},now=Date.now();
 var rows=innovationOpportunityRows(snapshot,now);
 var filtered=rows.filter(function(row){return matches([row.title,row.idea,row.form].concat(row.signals.map(function(s){return s.title+' '+s.origin})).join(' '))});
 var labels={model:'已核实模型发布',product:'官方产品日志',case:'创作者精选线索'};
 var body=filtered.map(function(row){
  var implementation=innovationImplementationPlan(row);
  var evidence=row.signals.map(function(s){return '<div class="overview-row"><span><span class="overview-row-meta">'+esc(labels[s.type]+' · '+s.day+' · '+s.origin)+'</span><br><strong>'+esc(s.title)+'</strong></span><span>'+creatorLink(s.url,'原始证据')+'</span></div>'}).join('');
  var refs=row.references.map(function(x){return '<div class="overview-row"><span><strong>'+esc(x.title)+'</strong> · '+esc(x.review==='readme-reviewed'?'README 已阅读':'仅元数据核查')+'<br><span class="overview-row-meta">'+esc([x.idea,x.license?'仓库许可 '+x.license:'许可待核验',x.caution].filter(Boolean).join(' · '))+'</span></span>'+creatorLink(x.url,'仓库')+'</div>'}).join('');
  return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(row.latest+' · '+row.form+' · 产品机会假设')+'</span><strong>'+esc(row.title)+'</strong><span>'+esc(row.idea)+'</span></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p><strong>待验证的痛点：</strong>'+esc(row.pain)+'</p><p><strong>最小验证：</strong>'+esc(row.test)+'</p><h3>近七天主题信号 · '+row.signalCount+' 条（每类最多展示两条）</h3>'+evidence+'<h3>最小实现路径 · '+esc(implementation.status)+'</h3><ol>'+implementation.steps.map(function(s){return '<li>'+esc(s)+'</li>'}).join('')+'</ol><h3>开源研究参考 · 不代表可直接采用</h3>'+(refs||'<p class="page-desc">当前快照暂无已核查的匹配仓库。</p>')+'</div></details></article>'
 }).join('');
 return pageHead('行业简报','将近期模型、竞品功能和创作者实验关联为可验证的产品机会。','创新机会 · 近7天')+'<div class="tabs briefing-tabs" role="group" aria-label="简报来源">'+tabs+'</div>'+agentTaskResearchMarkup(snapshot,now)+'<p class="page-desc">规则匹配 · 按最近信号日期排序；主题相近不代表技术已兼容或竞品采用该仓库。所有产品构想均为假设，不是发布事实，不使用模型推理 API。</p><section class="briefing-digest-section"><div class="section-head"><h2>值得原型验证</h2><span class="head-meta">'+filtered.length+' 个方向</span></div><div class="briefing-list">'+(body||empty('当前七天快照暂无符合规则的主题信号；不代表没有创新机会。'))+'</div></section>'+innovationExplorationMarkup(snapshot,now)+innovationSurfaceMarkup(snapshot.app,now)+agentResearchCharterMarkup()+'<details class="source-health"><summary>产品创新研究方法与官方入口</summary><p class="page-desc">研究资料不算近期上线事件。LibTV 官网可见版本更新入口，当前自动采集尚未读到功能级日志。</p><div class="briefing-original-links">'+creatorLink('https://higgsfield.ai/blog/inside-higgsfield','Inside Higgsfield · 产品研发复盘')+creatorLink('https://higgsfield.ai/blog/editorials','Higgsfield · 功能拆解')+creatorLink('https://www.liblib.tv/','LibTV · 官方产品与版本更新')+'</div></details>'
}

// Product signals are a reading priority, not a publication or model fact gate.
function isCoreProductNews(row){
 if(!row||row.category!=='产品')return false;
 var title=String(row.title||'');
 if(/折扣|优惠券|限时促销|黑五|黑色星期五|积分充值|discount|coupon|black friday|pricing/i.test(title))return false;
 return /Higgsfield|LibTV|OiiOii|TapNow|Flova|即梦|Dreamina|Gemini|可灵|Kling|海螺|MiniMax|Vidu|PixVerse/i.test(title);
}
function prioritizeProductNews(rows){
 return rows.slice().sort(function(a,b){return Number(isCoreProductNews(b))-Number(isCoreProductNews(a))});
}
function overviewProductNews(rows){
 // Explicit promotional headlines do not consume scarce home-page slots;
 // the full briefing remains untouched, including mixed technical reports.
 return prioritizeProductNews(rows.filter(function(x){return !/免费赠送|限免|限时免费|折扣|优惠券|限时促销|黑五|黑色星期五|积分充值|black friday|discount|coupon/i.test(String(x.title||''))}));
}

