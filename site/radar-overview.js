
function selectedValidationStamp(){
 var fetched=state.aihot.updatedAt,checked=state.aihot.checkedAt,downloadTime=Date.parse(fetched||''),checkTime=Date.parse(checked||'');
 return Number.isFinite(downloadTime)&&Number.isFinite(checkTime)&&checkTime>=downloadTime?checked:fetched
}
function briefIssueDay(data){
 var title=String((data||{}).title||''),m=title.match(/(20\d{2})\s*(?:年|-)\s*(\d{1,2})\s*(?:月|-)\s*(\d{1,2})/);
 return m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'):'';
}
function briefIssueStale(data,hour,now){
 now=now||new Date();var local=new Date(now.getTime()+8*3600000),today=chinaDay(now),expected=local.getUTCHours()*60+local.getUTCMinutes()>=hour*60+5?today:chinaDay(new Date(now.getTime()-86400000));
 var issue=briefIssueDay(data),stamp=Date.parse((data||{}).fetchedAt||'');
 return !issue||issue<expected||issue>today||!Number.isFinite(stamp)||stamp>now.getTime()||chinaDay(new Date(stamp))<issue;
}
function briefArticleLinks(item){
 var entries=Array.isArray(item.links)?item.links:[],out=[];
 function add(url,label){if(safeUrl(url)==='#'||out.some(function(x){return x.url===url}))return;out.push({url:url,label:label})}
 if(item.url)add(item.url,'条目来源');
 entries.filter(function(x){return /^(原文|原始来源|官方原文|original)$/i.test(String(x.label||'').trim())}).forEach(function(x){add(x.url,'原文')});
 entries.filter(function(x){return x.label===item.title||x.label==='资讯条目'}).slice(0,1).forEach(function(x){add(x.url,'资讯条目')});
 return out.slice(0,2);
}


var NEWS_EQUIVALENT_URLS=[
 ['https://claude.com/blog/install-as-app','https://claude.com/resources/articles/install-as-app'],
 ['https://x.com/AnthropicAI/status/2125341904644763678','https://safeguards.anthropic.com/2026/siren'],
 ['https://x.com/OpenAI/status/2125334383490105601','https://openai.com/index/gpt-6-models-demonstrate-intrinsic-protein-design-capabilities'],
 ['https://x.com/_philschmid/status/2125296446459056156','https://developers.google.com/workspace/guides/workspace-cli']
];

var NEWS_EVENT_DATES=[
 ['2026-12-15','公开预览','https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-decision-2/','https://deepmind.google/blog/gemini-decision-2-a-frontier-decision-model/'],
 ['2026-12-15','正式发布','https://pixverse.ai/zh/blog/pixverse-unveils-v7','https://pixverse.ai/en/blog/pixverse-unveils-v7']
];
function newsUrlKey(value){
 try{var u=new URL(value);if(u.protocol!=='https:')return '';
  var keys=Array.from(u.searchParams.keys());keys.forEach(function(k){if(/^utm_/i.test(k)||/^(fbclid|gclid)$/.test(k))u.searchParams.delete(k)});u.searchParams.sort();

  var host=u.hostname.toLowerCase().replace(/^www\./,'');
  if(host==='twitter.com')host='x.com';
  return host+u.pathname.replace(/\/+$/,'')+u.search+u.hash
 }catch(e){return ''}
}
function newsTitleKey(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'')}
function newsIdentityKeys(item,selected){
 var links=selected?item.links||{}:null;
 var urls=selected?[links.original,links.aihot]:[item.url].concat((item.links||[]).filter(function(l){return /^(原文|原始来源|官方原文|original)$/i.test(String(l.label||'').trim())||l.label===item.title||l.label==='资讯条目'}).map(function(l){return l.url}));
 var keys=urls.map(newsUrlKey).filter(function(k){return k&&!/^(?:aihot\.news\/(?:daily|topics|leaderboard)|daily\.juya\.uk\/issues\/)/.test(k)});
 var out=keys.map(function(k){return 'url:'+k});
 NEWS_EQUIVALENT_URLS.forEach(function(group,i){if(group.map(newsUrlKey).some(function(k){return keys.includes(k)}))out.push('reviewed:'+i)});
 NEWS_EVENT_DATES.forEach(function(group,i){if(group.slice(2).map(newsUrlKey).some(function(k){return keys.includes(k)}))out.push('stage:'+i)});
 var title=newsTitleKey(item.title);if(item.contentStatus!=='link-only'&&title.length>=12)out.push('title:'+title);
 return Array.from(new Set(out))
}
function newsCategory(item){
 var c=String(item.category||''),headline=String(item.title||'');
 if(/^(?:报道称|据报道|传闻)|难以安全发布|员工.*担忧/.test(headline))return '行业';
 if(/模型发布|^ai-models$/.test(c)||/发布(?:并开源)?(?:第.{0,8}代)?(?:编码|翻译|语言|图像|视频|语音)?模型|模型.{0,12}(?:发布|开源)|\bH3 Family\b/i.test(headline))return '模型';
 if(/产品发布|^ai-products$/.test(c))return '产品';
 if(/论文|研究|技术与洞察|^paper$/.test(c))return '研究';
 if(/行业|^industry$/.test(c))return '行业';
 if(/观点|技巧|^tip$|^opinion$/.test(c))return '观点';
 return '其他'
}
function newsPriority(item){
 var text=String(item.title||''),cat=item.category;
 if(cat==='模型'&&/视频|图像|图片|音乐|语音|音频|音效|Seedance|Seedream|Kling|Veo|Vidu|PixVerse|Niji|Midjourney|MAGI|H3 Family|Suno|Mureka|ElevenLabs/i.test(text))return 0;
 if(cat==='模型'&&/OpenAI|GPT[- ]?\d|Claude|Anthropic|Gemini|Google|DeepSeek|GLM|Qwen|Kimi|MiniMax/i.test(text))return 1;
 if(cat==='产品'&&/OpenAI|ChatGPT|Claude|Gemini|Google|即梦|可灵|创作|视频|图像|音频|Agent|Work/i.test(text))return 2;
 if(cat==='模型')return 3;
 return 4
}

function latestBriefingDay(){
 var today=chinaDay(new Date()),days=[state.aihotDaily,state.juyaDaily].filter(function(d){return d&&((d.items||[]).some(function(x){return x.title})||d.editionStatus==='publisher-confirmed-empty'&&Array.isArray(d.items)&&!d.items.length)}).map(briefIssueDay);
 (state.aihot.items||[]).forEach(function(x){if(x.selected===true&&x.title)days.push(chinaDay(x.publishedAt))});
 return days.filter(function(d){return d&&d<=today&&chinaDay(d)===d}).sort().pop()||''
}
function latestSelectedNews(day){return (state.aihot.items||[]).filter(function(x){return x.selected===true&&x.title&&day&&chinaDay(x.publishedAt)===day}).slice().sort(function(a,b){return String(b.publishedAt||'').localeCompare(String(a.publishedAt||''))})}
function latestDigest(data,day){data=data||{};return Object.assign({},data,{items:day&&briefIssueDay(data)===day?(data.items||[]):[]})}
function combinedNews(day){
 var inputs=[];
 function add(data,source,selected){(data.items||[]).filter(function(x){return x.title&&(!selected||x.selected===true)}).forEach(function(x){
  var links=selected?[{url:(x.links||{}).original,label:'原文'},{url:(x.links||{}).aihot,label:'AIHOT 条目'}].filter(function(l){return safeUrl(l.url)!=='#'}):briefArticleLinks(x);
  inputs.push({title:x.title,summary:x.summary||'',category:newsCategory(x),source:source,day:selected?chinaDay(x.publishedAt):briefIssueDay(data),dateKind:selected?'来源发布时间':'日报刊期',links:links,keys:newsIdentityKeys(x,selected),raw:x})
 })}
 add(state.aihotDaily||{},'AIHOT 日报',false);add(state.juyaDaily||{},'橘鸦早报',false);add(state.aihot||{},'AIHOT 精选',true);
 if(typeof day==='string')inputs=inputs.filter(function(row){return !!day&&row.day===day});
 var groups=[];
 inputs.forEach(function(row){
  var matched=groups.filter(function(g){return row.keys.some(function(k){return g.keys.has(k)})});
  if(!matched.length){groups.push({rows:[row],keys:new Set(row.keys)});return}
  var target=matched[0];target.rows.push(row);row.keys.forEach(function(k){target.keys.add(k)});
  matched.slice(1).forEach(function(g){target.rows.push.apply(target.rows,g.rows);g.keys.forEach(function(k){target.keys.add(k)});groups.splice(groups.indexOf(g),1)})
 });
 return groups.map(function(g){

  var best=g.rows.slice().sort(function(a,b){return (a.category==='其他')-(b.category==='其他')||(a.category==='模型'?-1:0)-(b.category==='模型'?-1:0)||b.summary.length-a.summary.length})[0];
  var sources=Array.from(new Set(g.rows.map(function(x){return x.source}))),day=g.rows.map(function(x){return x.day||''}).sort().pop()||'';
  var known=NEWS_EVENT_DATES.filter(function(_,i){return g.keys.has('stage:'+i)}),official=known.length===1?known[0]:[];
  return {title:best.title,summary:best.summary,category:best.category,day:day,eventDate:official[0],eventStage:official[1],sources:sources,rows:g.rows,keys:Array.from(g.keys),priority:newsPriority(best)}
 }).sort(function(a,b){return b.day.localeCompare(a.day)||a.priority-b.priority||a.title.localeCompare(b.title,'zh-CN')})
}
function newsMatches(x){return matches([x.title,x.summary,x.category,x.sources.join(' ')].concat(x.rows.map(function(r){return r.title+' '+r.summary})).join(' '))}
function newsEventLinks(x){
 var seen=new Set();return x.rows.flatMap(function(r){return r.links.map(function(l){return {url:l.url,label:r.source+' · '+l.label}})}).filter(function(l){var k=newsUrlKey(l.url);if(!k||seen.has(k))return false;seen.add(k);return true})
}
function newsEventSourceLine(x){return x.sources.join(' / ')}
function uniqueNewsSummary(text,seen){var value=String(text||'').trim(),key=value.replace(/\s+/g,' ');if(!key||seen.has(key))return '';seen.add(key);return '<p class="briefing-quote">'+esc(value)+'</p>'}
function newsEventDateLine(x){return x.eventDate?x.eventDate+' '+x.eventStage+(x.eventDate!==x.day&&x.day?' · '+x.day+' 收录':''):x.day?'收录 '+x.day:''}
function newsEventCard(x){
 var links=newsEventLinks(x),first=links[0],short=Array.from(String(x.summary||'来源未提供摘要。').replace(/\s+/g,' ')),preview=short.slice(0,100).join('')+(short.length>100?'…':'');
 var seenSummaries=new Set(),mainSummary=uniqueNewsSummary(x.summary,seenSummaries);
 return '<article class="briefing-card combined-news-card"><details class="news-source-details"><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc([newsEventDateLine(x),x.category,newsEventSourceLine(x)].filter(Boolean).join(' · '))+'</span><strong>'+esc(x.title)+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><div class="briefing-preview">'+(mainSummary||'<p>来源未提供摘要。</p>')+'</div><div class="briefing-original-links">'+(first?'<a href="'+safeUrl(first.url)+'" target="_blank" rel="noopener noreferrer">查看来源 ↗</a>':'')+'</div><p class="briefing-source-caption">完整摘要与来源 ('+x.rows.length+')</p>'+x.rows.map(function(r){return '<div><strong>'+esc(r.source+' · '+r.title)+'</strong><small>'+esc(r.dateKind+' '+(r.day||'待确认'))+'</small>'+uniqueNewsSummary(r.summary,seenSummaries)+r.links.map(function(l){return '<a href="'+safeUrl(l.url)+'" target="_blank" rel="noopener noreferrer">'+esc(l.label)+' ↗</a>'}).join('')+'</div>'}).join('')+'</div></details></article>'
}
function modelSuccessStamp(status){if(!status)return null;if(Object.prototype.hasOwnProperty.call(status,'lastSuccessfulCheckAt'))return status.lastSuccessfulCheckAt;if(status.successSources===0)return (status.sources||[]).map(function(s){return s.lastSuccessAt}).filter(Boolean).sort().pop()||null;return status.checkedAt}
function overviewSummary(now){
 var confirmed=releaseEvents((state.modelReleases||[]).filter(function(x){return releaseCategoryOrder(modelEditorialCategory(x))<99&&withinDays(x.publishedAt,7,now)}),'priority');
 var selected=(state.aihot.items||[]).filter(function(x){return x.selected===true&&['ai-models','ai-products'].indexOf(x.category)>=0&&withinDays(x.publishedAt,7,now)}).sort(function(a,b){return String(b.publishedAt||'').localeCompare(String(a.publishedAt||''))});
 return {confirmed:confirmed,selected:selected};
}

var OVERVIEW_NEXT_STEP={
 'pixverse-v7':'拿同一段 21:9 双人分镜试 15 秒，固定参考图，检查切镜时间和人物站位。',
 'lyria-4':'先试改一段配乐，比较修改前后其他乐器分轨有没有被带动。',
 'gpt-6-3-astra':'用同一份分镜任务对照现有主模型，检查镜头约束和可执行的工具调用。',
 'nano-banana-3':'用同一张角色图只换一个道具，检查脸、服装和画面其他区域是否保持。',
 'midjourney-v9':'先用现有提示词做一组小样，检查画面文字和小物件，不急着换默认生产流程。'
};
function overviewDecisionEvidence(now,verifiedReleases){
 var items=(state.canonicalEvents||{}).items;
 if(!Array.isArray(items))return verifiedReleases;
 var order={'api-availability':0,'platform-integration':1,'release':2,'model-update':3,'preview':4};
 return items.filter(function(event){
  return Object.prototype.hasOwnProperty.call(order,event.stage)&&withinDays(event.day,7,now);
 }).sort(function(a,b){return String(b.day).localeCompare(String(a.day))||order[a.stage]-order[b.stage]}).map(function(event){
  return Object.assign({},event,{category:modelEditorialCategory(event),eventKey:event.id,modelName:event.title,publishedAt:event.day,url:event.sourceUrl,vendor:event.platform||event.sourceName||'',versions:[event]});
 });
}
function overviewActionableEvents(events){
 var seen=new Set(),out=[];
 for(var row of events||[]){
  if(!row||row.verified===false||row.stage==='announcement'||!row.summary||!/^https?:\/\//i.test(row.url||'')||!row.access||/^(?:[^。；]*?)(?:未开放|未确认|尚未|即将)/.test(row.access))continue;
  var versions=row.versions||[row];
  var matched=versions.find(function(v){return Object.prototype.hasOwnProperty.call(OVERVIEW_NEXT_STEP,v.modelVersionId)});
  var key=matched?matched.modelVersionId:row.modelVersionId;
  var next=matched?OVERVIEW_NEXT_STEP[key]:'';
  if(!next&&key&&/^(api-availability|platform-integration)$/.test(row.stage||'')&&/即梦|LibTV|Higgsfield|火山方舟|百炼|OpenAI|Anthropic|Google/i.test(row.platform||'')){
   next=row.stage==='api-availability'?'先对照模型 ID、接口能力与权限，再用固定输入做一轮接入小测。':'先用一段固定分镜比较这个入口支持的控制项，不把平台能选到当成 API 已开放。';
  }
  if(!next||seen.has(key))continue;
  seen.add(key);
  out.push(Object.assign({},row,{nextStep:next}));
  if(out.length===3)break;
 }
 return out;
}
function overviewStrengths(){
 var rows=[
  ['Kling 4.5 Preview',['动漫','长镜头'],'可灵用动画短片展示这一版的表现，单次生成最长 45 秒。','动漫短片、连续动作分镜','https://www.youtube.com/watch?v=PsKCdnXH3zY','官方样片'],
  ['PixVerse V7',['多镜头叙事','音画同步','长镜头'],'可按 0.1 秒时间点安排切镜、动作与声音。60 秒连续模式仍在测试。','卡点广告、剧情预告','https://pixverse.ai/en/blog/pixverse-v7-prompt-guide','官方指南'],
  ['HappyWan',['长镜头','首尾帧控制'],'支持指定起始和结束画面，单次可生成最长 45 秒的有声视频。','产品转场、一镜到底','https://help.aliyun.com/zh/model-studio/happywan-video-generation-prompt-guide','官方指南'],
  ['Starlight 2.7',['视频放大','画质修复'],'把 AI 视频和老片放大到 4K，人脸、皮肤、布料更自然，单帧价格和 2.6 一样。','成片交付前放大、老片修复','https://community.topazlabs.com/t/release-12-10-2026-3-new-video-models-starlight-2-7-hyperion-3-hdr-hyperion-3-bit-depth/106162','官方发布'],
  ['Hyperion 3 HDR',['HDR'],'把普通视频自动转成 HDR，比上一版 2.5 明显更快。','HDR 成片交付','https://community.topazlabs.com/t/release-12-10-2026-3-new-video-models-starlight-2-7-hyperion-3-hdr-hyperion-3-bit-depth/106162','官方发布'],
  ['Hyperion 3 Bit-Depth',['后期调色'],'把 8-bit 视频转成 10-bit 或 16-bit，不改变亮度，渐变更平滑。','AI 视频调色、后期合成','https://community.topazlabs.com/t/release-12-10-2026-3-new-video-models-starlight-2-7-hyperion-3-hdr-hyperion-3-bit-depth/106162','官方发布'],
  ['Muse Video 2',['视频编辑','原生音频'],'能延长已有镜头，也能生成和编辑带声音的短片。','补拍片尾、延长空镜','https://research.meta.ai/blog/muse-video2-and-image2','官方说明'],
  ['FLUX 3.1 Video',['多模态参考','视频编辑'],'一次生成可同时参考图片、视频和音频。','按品牌素材改编短片','https://bfl.ai/blog/flux-3-1-video','官方说明']
 ];
 var rules=[['动漫',/动画风格|二次元|动漫/],['写实',/照片级写实|写实风格/],['动作',/动作控制|动作迁移/],['运镜',/运镜控制|镜头运动控制/],['人物一致性',/人物一致性|角色一致性/],['物理效果',/物理模拟|物理交互/],['长镜头',/长镜头|一镜到底/],['音画同步',/音画同步|声画同步/],['多镜头叙事',/多镜头叙事|多镜头生成/],['视频编辑',/视频编辑|编辑视频/],['原生音频',/原生音频|原生音视频/]];
 (state.modelReleases||[]).forEach(function(x){
  if(x.category!=='video'||x.evidenceType!=='official-release'||!x.verifiedAt||!x.modelName||!x.summary||!x.url||safeUrl(x.url)==='#'||rows.some(r=>r[0]===x.modelName))return;
  var tags=rules.filter(function(pair){return x.summary.split(/[，。；！？]/).some(function(s){return pair[1].test(s)&&!/不|尚未|暂无|计划|将支持|即将|缺乏|未开放|待验证/.test(s)})}).map(pair=>pair[0]);
  if(tags.length)rows.push([x.modelName,tags,x.summary,'',x.url,'发布依据']);
 });
 return rows;
}
function overviewStrengthPanel(sourceLink){
 var rows=overviewStrengths(),tags=['全部'].concat(Array.from(new Set(rows.flatMap(r=>r[1]))));
 var selected=tags.includes(state.strengthFilter)?state.strengthFilter:'全部';
 var visible=rows.filter(r=>selected==='全部'||r[1].includes(selected));
 return '<section class="overview-panel overview-decision-panel model-strengths"><header class="overview-panel-head"><div><h2>模型擅长什么</h2><p>标签来自样片和发布资料，场景仅供选型参考。</p></div></header>'+
 '<div class="strength-filters tabs" role="group" aria-label="筛选视频模型能力">'+tags.map(t=>'<button class="tab'+(selected===t?' active':'')+'" data-strength="'+esc(t)+'" aria-pressed="'+(selected===t)+'">'+esc(t)+'</button>').join('')+'</div>'+
 '<div aria-live="polite">'+visible.map(function(r){return '<article class="overview-row"><div class="overview-row-main"><div><h3>'+esc(r[0])+'</h3><small>'+esc(r[1].join(' · '))+'</small></div><div><p>'+esc(r[2])+'</p>'+(r[3]?'<small>适合 '+esc(r[3])+'</small>':'')+'</div></div>'+sourceLink(r[4],r[5])+'</article>'}).join('')+'</div></section>';
}
function overviewPage(){
 var now=new Date(),today=chinaDay(now),summary=overviewSummary(now),releaseData=state.modelReleaseData,monitor=state.modelMonitorStatus,allRecent=summary.confirmed;
 var releaseMissing=!releaseData||!Array.isArray(releaseData.items),dataDate=releaseData&&releaseData.windowEnd,releaseStale=!!dataDate&&dataDate<today;
 var failed=Object.keys(state.dataErrors).filter(function(k){return ['model-releases-30d.json','model-monitor-status.json','aihot-items.json','aihot-daily.json','juya-daily.json'].includes(k)});
 function action(view,label,attrs){return '<button type="button" class="overview-link" data-view="'+view+'" '+(attrs||'')+'>'+esc(label)+' →</button>'}
 function row(title,meta,detail,links,modelButton){return '<article class="overview-row"><div class="overview-row-main"><div class="overview-row-meta">'+esc(meta)+'</div><h3>'+(modelButton||esc(title||'未命名记录'))+'</h3>'+(detail?'<p>'+esc(detail)+'</p>':'')+'</div>'+(links||'')+'</article>'}
 function sourceLink(url,label){return safeUrl(url)!=='#'?'<a class="overview-row-link" href="'+safeUrl(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':''}
 function panel(title,sub,rows,button,emptyText,variant){return '<section class="overview-panel'+(variant?' '+variant:'')+'"><header class="overview-panel-head"><div><h2>'+esc(title)+'</h2><p>'+esc(sub)+'</p></div>'+ '<div class="overview-panel-actions">'+button+'</div></header><div class="overview-list">'+(rows||'<p class="overview-empty">'+esc(emptyText)+'</p>')+'</div></section>'}
 var categories=MODEL_TABS.map(function(x){return x[0]});
 var counts=categories.map(function(c){var count=allRecent.filter(function(x){return categoryFilter(x,c)}).length;return '<button type="button" class="overview-category'+(!releaseMissing&&!count?' zero':'')+'" data-view="today" data-release-target="'+c+'" data-release-mode-target="confirmed" data-release-window-target="7" aria-label="'+esc(categoryName(c)+'：'+(releaseMissing?'正式发布数据暂缺':count+' 次正式发布'))+'"><span class="overview-category-label">'+esc(categoryName(c))+'</span><span class="overview-category-metric"><strong>'+esc(releaseMissing?'—':count)+'</strong></span></button>'}).join('');
 var extraCounts=['3d','world'].map(function(c){var count=allRecent.filter(function(x){return categoryFilter(x,c)}).length;return '<button type="button" class="text-link" data-view="today" data-release-target="'+c+'" data-release-mode-target="confirmed" data-release-window-target="7" aria-label="'+esc(categoryName(c)+'：'+(releaseMissing?'正式发布数据暂缺':count+' 次正式发布'))+'">'+esc(categoryName(c)+' '+(releaseMissing?'—':count))+'</button>'}).join(' · ');
 var confirmed=allRecent.filter(releaseEventMatches),seen={},shortlist=confirmed.filter(function(x){var c=x.category;seen[c]=(seen[c]||0)+1;return seen[c]<=1}).slice(0,4);
 if(shortlist.length<4)shortlist=shortlist.concat(confirmed.filter(function(x){return !shortlist.includes(x)}).slice(0,4-shortlist.length));

 function releaseModelButton(event){
  var target=releaseDetailTarget(event);
  return target?'<button type="button" class="overview-model-open"'+releaseDetailAttrs(target)+' aria-label="查看 '+esc(event.modelName)+' '+(target.version?'型号':'家族')+'详情">'+esc(event.modelName||'未命名记录')+'</button>':'';
 }
 var recentRows=shortlist.map(function(x){return row(x.modelName,[overviewDateLabel(x.publishedAt),categoryName(x.category),x.vendor].join(' · '),x.summary|| (x.versions.length>1?x.versions.length+' 个型号':''),sourceLink(x.url,'证据'),releaseModelButton(x))}).join('');
 var actionable=overviewActionableEvents(overviewDecisionEvidence(now,confirmed));
 var actionRows=actionable.map(function(x){return row(x.modelName,[overviewDateLabel(x.publishedAt),categoryName(x.category),x.vendor].join(' · '),'变化：'+x.summary+' 可用入口：'+x.access+' 下一步：'+x.nextStep,sourceLink(x.url,'官方证据'),releaseModelButton(x))}).join('');


 var confirmedUrls=new Set(shortlist.flatMap(function(e){return e.versions.map(function(v){return newsUrlKey(v.url)})}).filter(Boolean));
 actionable.forEach(function(e){confirmedUrls.add(newsUrlKey(e.url))});
 var coveredReleaseNews=[
  {family:'magi-2',day:'2026-11-24',article:'https://mp.weixin.qq.com/s/JkZM9s6tC_Wz5MKeYcccxw'},
  {family:'tencent-hy-mt',day:'2026-11-24',article:'https://huggingface.co/collections/tencent/hy-mt3'},
  {family:'sensenova-u',day:'2026-11-24',article:'https://huggingface.co/sensenova/SenseNova-U1.6-8B-MoT-Native/tree/ed98cc5ca5a1891028db2041f665b43b96a43cfa'}
 ];
 coveredReleaseNews.forEach(function(x){if(shortlist.some(function(e){return e.modelFamilyId===x.family&&chinaDay(e.publishedAt)===x.day}))confirmedUrls.add(newsUrlKey(x.article))});
 NEWS_EVENT_DATES.forEach(function(group){var keys=group.slice(2).map(newsUrlKey);if(keys.some(function(k){return confirmedUrls.has(k)}))keys.forEach(function(k){confirmedUrls.add(k)})});
 var news=combinedNews(latestBriefingDay()).filter(newsMatches).filter(function(e){return !e.keys.some(function(k){return k.startsWith('url:')&&confirmedUrls.has(k.slice(4))})});
 var featured=overviewProductNews(news).slice(0,4),newsRows=featured.map(function(x){var first=newsEventLinks(x)[0];return row(x.title,[newsEventDateLine(x),isCoreProductNews(x)?'产品情报 · 相关报道':x.category,x.sources.length+' 类来源'].join(' · '),'',first?sourceLink(first.url,'来源'):'')}).join('');
 function stale(value,hours){var age=(now.getTime()-Date.parse(value||''))/3600000;return !Number.isFinite(age)||age<0||age>hours}
 var monitorSuccess=modelSuccessStamp(monitor),monitorStale=stale(monitorSuccess,2);
 var freshness=[['模型信源',monitorSuccess,monitorStale],['发布清单',releaseData&&releaseData.updatedAt,stale(releaseData&&releaseData.updatedAt,2)],['AIHOT 精选验证',selectedValidationStamp(),stale(selectedValidationStamp(),2)],['AIHOT 日报',state.aihotDaily&&state.aihotDaily.fetchedAt,briefIssueStale(state.aihotDaily,8,now)],['橘鸦早报',state.juyaDaily&&state.juyaDaily.fetchedAt,briefIssueStale(state.juyaDaily,10,now)]];
 var delayed=freshness.filter(function(x){return x[2]});
 return pageHead('今日概览','AI 创作产品与模型情报','北京时间 '+esc(today))+
 (failed.length?'<p class="overview-notice" role="status">部分概览数据未加载，以下内容可能不完整。请刷新重试。</p>':'')+
 (releaseStale?'<p class="overview-notice">发布清单截止 '+esc(dataDate)+'，并非今日完整数据。</p>':'')+

 panel('今天值得做','近 7 天 · 已核实入口与建议动作',actionRows,action('today','查看上新与接入'),'暂没有符合条件且入口已核实的行动建议。','overview-decision-panel')+
 overviewResearchEntry(row,action,allRecent.length,releaseData&&releaseData.researchFocus,now)+
 '<section class="overview-metrics-panel"><div class="overview-section-heading"><h2>近 7 天 · 新模型发布</h2><span>'+(releaseMissing?'数据待同步':'共 '+allRecent.length+' 次发布')+'</span></div><div class="overview-category-grid" aria-label="近七天正式发布事件计数">'+counts+'</div><p class="page-desc">另计：'+extraCounts+'</p></section>'+
 '<div class="overview-grid overview-dashboard"><div class="overview-column">'+panel('模型重点','近 7 天 · 创作优先',recentRows,action('today','全部上新','data-release-target="all" data-release-mode-target="confirmed" data-release-window-target="7"'),releaseMissing?'发布数据暂不可用。':'近 7 天暂无符合条件的已核实发布证据。')+'</div><div class="overview-column">'+panel('今日行业简报',latestBriefingDay()||'日期待确认',newsRows,action('feeds','竞品总览','data-briefing-target="competitors"')+' '+action('feeds','行业资讯','data-briefing-target="combined"'),'暂无可展示的资讯。')+'</div></div>'+

 overviewStrengthPanel(sourceLink)+
 '<details class="source-health"><summary>数据状态 · V3.6 · '+(delayed.length?'部分信源延迟':monitor&&monitor.failedSources?'部分信源异常':'最近检查 '+esc(overviewTime(monitor&&monitor.checkedAt)))+'</summary>'+(delayed.length?'<p>同步延迟 · '+esc(delayed.map(function(x){return x[0]}).join('、'))+'；以下保留最近已采集数据。</p>':'')+'<p>模型信源最近尝试 '+esc(overviewTime(monitor&&monitor.checkedAt))+' · 最近成功读取 '+esc(overviewTime(monitorSuccess))+'。</p><p>发布清单生成 '+esc(overviewTime(releaseData&&releaseData.updatedAt))+' · '+(monitor?Number(monitor.failedSources||0)+' 个采集异常':'检查状态暂不可用')+'；类别为零表示当前清单没有对应正式发布证据，不代表没有新模型；服务开放不计入正式发布；未经核验的发现不进入正式信息流。</p><p>AIHOT 日报刊期 '+esc(briefIssueDay(state.aihotDaily)||'待确认')+' · 橘鸦早报刊期 '+esc(briefIssueDay(state.juyaDaily)||'待确认')+'。</p><p>最近成功读取或验证（北京时间）：'+freshness.map(function(x){return esc(x[0]+' '+overviewTime(x[1])+(x[2]?'（延迟或未记录）':''))}).join(' · ')+'</p></details>'+
 '<div class="footer"><span>本页仅整理已采集快照，不代表全网实时覆盖。</span></div>';
}


function aihotCategoryName(v){return {'ai-models':'人工智能模型','ai-products':'人工智能产品',industry:'行业动态',paper:'论文',tip:'教程',opinion:'观点'}[v]||v||'行业动态'}


function feedsPage(){
 var sources=[['competitors','竞品动态',''],['innovation','创新机会',''],['matrix','功能矩阵',''],['vendors','模型厂商',''],['hot','事件专题',''],['cases','海外爆款',''],['combined','综合资讯',''],['aihot','AIHOT 日报',''],['juya','橘鸦 AI 早报',''],['selected','AIHOT 精选','']];
 var day=latestBriefingDay(),active=sources.find(function(x){return x[0]===state.briefingTab});if(!active){active=sources[0];state.briefingTab=active[0]}
 var industry=['combined','vendors','hot','aihot','juya','selected'],inIndustry=industry.includes(state.briefingTab);
 function tab(x,label,active){return '<button class="tab '+(active?'active':'')+'" aria-pressed="'+active+'" data-briefing="'+x[0]+'">'+esc(label||x[1])+'</button>'}
 var tabs=[tab(sources[0],'竞品总览',state.briefingTab==='competitors'),tab(sources[2],null,state.briefingTab==='matrix'),tab(sources[1],null,state.briefingTab==='innovation'),tab(sources[5],null,state.briefingTab==='cases'),tab(sources[6],'行业资讯',inIndustry)].join('');
 if(inIndustry)tabs+='</div><div class="tabs briefing-tabs" role="group" aria-label="行业资讯分类">'+sources.filter(function(x){return industry.includes(x[0])&&x[0]!=='combined'}).map(function(x){return tab(x,null,state.briefingTab===x[0])}).join('');
 if(state.briefingTab==='innovation')return innovationPage(tabs);
 if(state.briefingTab==='matrix')return competitorMatrixPage(tabs);
 if(['competitors','vendors','hot','cases'].includes(state.briefingTab))return creatorIntelPage(tabs);
 var body='',count=0,updated='',data={},entries=[];
 var overdue=[['AIHOT 日报',state.aihotDaily,8],['橘鸦早报',state.juyaDaily,10]].filter(function(x){return briefIssueStale(x[1],x[2],new Date())}).map(function(x){return x[0]});
 var freshnessNotice=overdue.length?'<div class="overview-notice" role="status">刊期待同步：'+esc(overdue.join('、'))+' · 保留最近有效内容。</div>':'';
 function digestMarkup(data){
  var items=(data.items||[]).filter(function(x){return matches([x.title,x.summary,x.category,x.sourceName].join(' '))});
  var groups=[];items.forEach(function(x){var key=x.category||'今日要闻';var group=groups.find(function(g){return g.name===key});if(!group){group={name:key,items:[]};groups.push(group)}group.items.push(x)});
  return groups.map(function(g){return '<section class="briefing-digest-section"><div class="section-head"><h2>'+esc(g.name)+'</h2><span class="head-meta">'+g.items.length+' 条</span></div><div class="briefing-list">'+g.items.map(function(x){return '<article class="briefing-card"><details><summary class="briefing-headline"><strong>'+esc(x.title||'未命名资讯')+'</strong><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p class="briefing-quote">'+esc(x.summary||'来源没有提供摘要。')+'</p>'+'<div class="briefing-original-links">'+briefArticleLinks(x).map(function(l){return '<a href="'+safeUrl(l.url)+'" target="_blank" rel="noopener noreferrer">'+esc(l.label)+' ↗</a>'}).join('')+modelMentionLinks(x)+'</div></div></details></article>'}).join('')+'</div></section>'}).join('')
 }
 if(state.briefingTab==='combined'){
  var allEvents=combinedNews(day).filter(newsMatches),filter=state.briefingCategory,events=allEvents.filter(function(x){return filter==='all'||(filter==='focus'?x.priority<=2:x.category===filter)}),totalReports=events.reduce(function(n,e){return n+e.rows.length},0);
  var categoryFilters=[['all','全部'],['focus','重点关注'],['模型','模型'],['产品','产品'],['行业','行业'],['研究','研究'],['观点','观点'],['其他','其他']].map(function(x){var n=allEvents.filter(function(e){return x[0]==='all'||(x[0]==='focus'?e.priority<=2:e.category===x[0])}).length;return '<button class="filter-chip '+(filter===x[0]?'active':'')+'" aria-pressed="'+(filter===x[0])+'" data-briefing-category="'+x[0]+'">'+x[1]+' '+n+'</button>'}).join('');
  var dates=[['AIHOT 日报',briefIssueDay(state.aihotDaily)],['橘鸦早报',briefIssueDay(state.juyaDaily)],['AIHOT 精选下载',overviewTime(state.aihot.updatedAt)],['精选验证',overviewTime(selectedValidationStamp())]].map(function(x){return x[0]+' '+(x[1]||'待确认')}).join(' · ');
  var byDate=new Map();events.forEach(function(x){if(!byDate.has(x.day))byDate.set(x.day,[]);byDate.get(x.day).push(x)});
  var sections=Array.from(byDate.entries()).map(function(entry){return '<section class="briefing-digest-section"><div class="section-head"><h2>'+esc(entry[0]||'日期待确认')+'</h2><span class="head-meta">'+entry[1].length+' 条新闻</span></div><div class="briefing-list combined-news-list">'+entry[1].map(newsEventCard).join('')+'</div></section>'}).join('');
  return pageHead('行业简报','最新一天的 AI 新闻，三个来源合在一起，重复的只留一条。',(day||'日期待确认')+' · '+events.length+' 条新闻 · 合并自 '+totalReports+' 条报道')+'<div class="tabs briefing-tabs" role="group" aria-label="简报来源">'+tabs+'</div><div class="filter-row briefing-category-filters" role="group" aria-label="资讯分类">'+categoryFilters+'</div>'+freshnessNotice+(sections||empty('当前筛选下暂无综合资讯。'))+'<details class="source-health"><summary>来源日期与归并规则</summary><p>'+esc(dates)+'</p><p>分组按收录日期；能核对时另标官方事件日期及阶段。仅合并明确相同或已核对的报道，疑似重复保持独立。</p></details>';
 }
 if(state.briefingTab==='aihot'){
  data=latestDigest(state.aihotDaily,day);entries=data.items||[];count=entries.filter(function(x){return matches([x.title,x.summary,x.category,x.sourceName].join(' '))}).length;updated=data.fetchedAt||'';body=digestMarkup(data);if(data.editionStatus==='publisher-confirmed-empty'&&briefIssueDay(data)===day&&entries.length===0)body=empty('本期已正常出刊，上游未选出重大事件。');
 }else if(state.briefingTab==='selected'){
  data={items:latestSelectedNews(day),fetchedAt:state.aihot.updatedAt};entries=data.items;count=entries.filter(function(x){return matches([x.title,x.summary,x.category,x.source&&x.source.name].join(' '))}).length;updated=data.fetchedAt||'';body=entries.filter(function(x){return matches([x.title,x.summary,x.category,x.source&&x.source.name].join(' '))}).map(function(x){var links=x.links||{};return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc([overviewDateLabel(x.publishedAt),aihotCategoryName(x.category),x.source&&x.source.name||'AIHOT'].join(' · '))+'</span><strong>'+esc(x.title)+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p class="briefing-quote">'+esc(x.summary||'来源没有提供摘要。')+'</p><div class="briefing-original-links">'+(safeUrl(links.original)!=='#'?'<a href="'+safeUrl(links.original)+'" target="_blank" rel="noopener noreferrer">原文 ↗</a>':'')+(safeUrl(links.aihot)!=='#'?'<a href="'+safeUrl(links.aihot)+'" target="_blank" rel="noopener noreferrer">AIHOT 条目 ↗</a>':'')+modelMentionLinks(x)+'</div></div></details></article>'}).join('');
 }else{
  var issues=juyaIssues();data=issues.find(function(x){return briefIssueDay(x)===state.juyaIssue})||issues[0]||{};day=briefIssueDay(data)||day;entries=data.items||[];count=entries.filter(function(x){return matches([x.title,x.summary,x.category].join(' '))}).length;updated=data.fetchedAt||'';body=digestMarkup(data);if(issues.length)tabs+='</div>'+juyaPicker(issues,day)+'<div>';
 }
 var desc=state.briefingTab==='selected'?'AIHOT 已选动态，按来源发布时间倒序展示；原文与条目分开链接。':state.briefingTab==='aihot'?'按原刊栏目阅读，点击标题展开。':'按原刊栏目阅读，点击标题展开。';
 var sourceUrl=data.sourceUrl||(state.briefingTab==='selected'?'https://aihot.news/':state.briefingTab==='aihot'?'https://aihot.news/daily':'https://daily.juya.uk/archive/');
 return pageHead('行业简报',state.briefingTab==='juya'?'近 7 天的橘鸦早报，可按日期翻看。':'只显示最新一期。',(day||'日期待确认')+' · '+count+' 条 · '+(briefIssueDay(data)&&briefIssueDay(data)!==day?'最近刊期 '+esc(briefIssueDay(data))+' · ':'')+(updated?'抓取 '+esc(overviewTime(updated)):'等待同步'))+'<div class="tabs briefing-tabs" role="group" aria-label="简报来源">'+tabs+'</div>'+freshnessNotice+'<div class="news-toolbar"><p class="page-desc briefing-description">'+esc(desc)+'</p><span>'+count+' 条</span></div><div class="'+(state.briefingTab==='selected'?'briefing-list':'briefing-digest-groups')+'">'+(body||empty('最新日期暂无该来源的内容，不回填前一天。'))+'</div><div class="footer"><span>AIHOT / 橘鸦 · 自动同步由 GitHub Actions 运行</span><a class="text-link" href="'+safeUrl(sourceUrl)+'" target="_blank" rel="noopener noreferrer">打开当前信源 ↗</a></div>'
}

function isLocalAihot(){return location.protocol==='http:'&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname||'')&&['8080','8081'].includes(location.port)}
var briefSeen;
function briefPrev(){if(briefSeen==null)try{var t=chinaDay(Date.now()),v=JSON.parse(localStorage.getItem('radarBrief')||'{}');if(v.last!==t){v.prev=v.last;v.last=t;localStorage.setItem('radarBrief',JSON.stringify(v))}briefSeen=v.prev||''}catch(e){briefSeen=''}return briefSeen}
var briefGroups=['视频','图片','音频','3D','工作室 / 智能体','合作 / 营销','其他'];
// Scenes: same words as scripts/collect_scene_packaging.py SCENES; keep in step.
var sceneWords=[['广告营销',/广告|营销|带货|投放|品牌|商品|电商|\bads?\b|marketing|commercial|ugc/i],['短剧',/短剧|短漫剧|drama/i],['动漫',/动漫|动画|漫画|二次元|anime|animation|cartoon|comic/i],['电影短片',/电影|短片|影片|大片|film|cinematic|movie/i],['数字人口播',/数字人|口播|对口型|avatar|talking|lip.?sync/i],['音乐 MV',/音乐|\bmv\b|music/i],['游戏 3D',/游戏|3d|game/i],['自媒体',/频道|账号|博主|无脸|faceless|youtube|tiktok|涨粉/i],['代码 / CGI 制作',/代码成片|代码动画|\bcgi\b|houdini|unreal|blender/i]];
function sceneOf(s){return sceneWords.filter(function(w){return w[1].test(s||'')}).map(function(w){return w[0]})}
// Arena category boards that speak for a scene.
var sceneBoards={'广告营销':[['higgsfield','商业广告'],['higgsfield','爆款 / 社交内容'],['oiioii','品牌广告'],['oiioii','电商'],['tapnow','营销广告']],'短剧':[['higgsfield','短剧'],['oiioii','短漫剧'],['tapnow','短剧']],'动漫':[['higgsfield','动画'],['oiioii','动漫'],['tapnow','动画']],'电影短片':[['higgsfield','电影'],['tapnow','电影']],'数字人口播':[['higgsfield','数字人'],['tapnow','数字人和 UGC']]};
// Platforms spell the same model differently; show one spelling.
function arenaSpelling(n){return String(n).replace(/\bHappy Wan\b/g,'HappyWan').replace(/\bMAGI[- ]2\b/gi,'MAGI-2').replace(/\bMiniMax-H(?=\d)/g,'MiniMax H')}
function arenaName(n){return arenaSpelling(n).split('\n').filter(function(l){return !/^(新|仅)/.test(l)}).pop().replace(/ · 仅.*$/,'')}
function sceneLeaders(){var A=state.arenaBoards||{},B={higgsfield:'Higgsfield',oiioii:'OiiOii',tapnow:'TapNow'};
 return Object.keys(sceneBoards).map(function(s){return {scene:s,boards:sceneBoards[s].map(function(p){var b=(A[p[0]]||[]).find(function(x){return x.name===p[1]}),top=b?b.rows.filter(function(r){return /^\d+$/.test(r[0])}).slice(0,3).map(function(r){return arenaName(r[1])}):[];return top.length?{brand:B[p[0]],board:p[1],date:b.date,url:b.url,top:top}:null}).filter(Boolean)}}).filter(function(x){return x.boards.length})}
function sceneKey(n){return String(n).toLowerCase().replace(/\s+/g,'')}
// Where a model places top 3 on a scene board, e.g. 'Higgsfield 商业广告 #3'.
function modelScenePlaces(name,scene){var k=sceneKey(name),out=[];sceneLeaders().forEach(function(s){if(scene&&s.scene!==scene)return;s.boards.forEach(function(b){var i=b.top.map(sceneKey).indexOf(k);if(i>=0)out.push(b.brand+' '+b.board+' #'+(i+1))})});return out}
// A subject is hot when several brands push it at once in different ways: running contests, new features, official guides.
var topicNoise=/(?:caption|text|title|motion|code|logo)s?[ -]?animations?|代码(?:成片|动画)[^；，。]*|(?:3D|字幕|文字)\s?动画/gi;
function topicsOf(s){return sceneOf(String(s||'').replace(topicNoise,' '))}
function hotTopics(t){
 var g={},add=function(topic,kind,x){var k=(g[topic]||(g[topic]={topic:topic,contest:{},feature:{},guide:{},models:{}}))[kind],o=k[x.brand];if(!o||x.day>o.day)k[x.brand]=x};
 var brandOf=function(o){return String(o||'').split(/[×\/（(]/)[0].replace(/[\u4e00-\u9fff]+\s+(?=[A-Za-z])/,'').replace(/官方比赛/,'').trim()};
 var contest=function(brand,name,url,day,text){if(!brand||brand==='Renoise')return;topicsOf(name+' '+text).forEach(function(k){add(k,'contest',{brand:brand,name:name,url:url,day:day});
  briefModels(text).forEach(function(m){if(/\d$/.test(m[0]))(g[k].models[m[0]]||(g[k].models[m[0]]={name:m[1],by:{}})).by[brand]=1})})};
 var items=(state.opportunityData||{}).items||[],known=items.map(function(x){return x.sourceUrl}),series={};((state.opportunityData||{}).series||[]).forEach(function(x){series[x.id]=x.title+' '+x.summary});
 items.filter(function(x){return publishedContest(x)&&contestStatus(x,new Date(t)).key!=='closed'&&(x.startDate?withinDays(x.startDate,30,t):!!x.series)}).forEach(function(x){contest(brandOf(x.organizer),x.title,x.sourceUrl,x.startDate||'',series[x.series]||x.title+' '+x.requirements)});
 ((state.opportunityDiscovery||{}).candidates||[]).filter(function(x){return x.live&&known.indexOf(x.url)<0&&calendarAge(x.lastSeenAt,t)<=3&&withinDays(x.firstSeenAt,30,t)}).forEach(function(x){contest(brandOf(x.sourceName),x.name,x.url,chinaDay(x.firstSeenAt),x.name)});
 var rows=followEvents(state.appUpdates,state.modelReleaseData,30,t).filter(function(x){return x.recent}),own=rows.filter(function(x){return x.brand==='Renoise'});rows=rows.filter(function(x){return x.brand!=='Renoise'});
 rows.forEach(function(x){if(x.type==='模型接入'||x.type==='官方视频')return;topicsOf(x.name+' '+(x.t||'')).forEach(function(k){add(k,/教程|拆解|guide|how to/i.test(x.name+' '+x.type+' '+(x.t||''))&&!/工作室|studio/i.test(x.name)?'guide':'feature',x)})});
 return Object.keys(g).map(function(k){var e=g[k],all={};['contest','feature','guide'].forEach(function(n){e[n]=Object.keys(e[n]).map(function(b){all[b]=1;return e[n][b]}).sort(function(a,b){return b.day.localeCompare(a.day)})});
  // The model most of these contests are built on, and everyone who offers it.
  var m=Object.keys(e.models).map(function(id){return Object.assign({id:id},e.models[id])}).sort(function(a,b){return Object.keys(b.by).length-Object.keys(a.by).length})[0];
  if(m&&Object.keys(m.by).length>2){var has=function(x){return briefModels(x.name+' '+(x.t||'')).some(function(y){return y[0]===m.id})};rows.forEach(function(x){if(has(x)&&!ownModel(x.brand,m.id))m.by[x.brand]=1});e.model={name:m.name,brands:Object.keys(m.by),own:own.some(has)}}
  e.brands=Object.keys(all);e.latest=[].concat(e.contest,e.feature,e.guide).map(function(x){return x.day}).sort().pop()||'';return e
 }).filter(function(e){return e.brands.length>3&&[e.contest,e.feature,e.guide].filter(function(l){return l.length}).length>1&&Math.max(e.contest.length,e.feature.length)>2&&withinDays(e.latest,7,t)}).sort(function(a,b){return b.brands.length-a.brands.length});
}
function hotTopicsBlock(t){
 var list=function(h,l){return l.length?'<p>'+h+'</p><ul>'+l.map(function(x){return '<li>'+briefLink(x.url,x.brand+(x.day?' '+x.day.slice(5):'')+' · '+(x.type?briefTitle(x):x.name))+'</li>'}).join('')+'</ul>':''};
 var r=hotTopics(t).filter(function(e){return matches(e.topic+' '+e.brands.join(' '))}).map(function(e){
  var say=[e.contest.length?e.contest.length+' 家在办比赛':'',e.feature.length?e.feature.length+' 家上了相关功能':'',e.guide.length?e.guide.length+' 家出了官方教程':'',e.model?e.model.brands.length+' 家能用 '+e.model.name:''].filter(Boolean).join('，');
  return briefLi(0,e.topic,say,'',e.brands.length+' 家 · 最近 '+e.latest.slice(5),list('在办比赛',e.contest)+list('相关功能',e.feature)+list('官方教程',e.guide)+(e.model?'<p>能用 '+esc(e.model.name)+' 的：'+esc(e.model.brands.join('、'))+(e.model.own?'；Renoise 也有':'')+'</p>':''))});
 return r.length?'<section class="topic-section brief-block hot-topics"><h2>最近在火 <small>近 30 天，至少 4 家用不同方式在推同一个题材</small></h2>'+briefList(r,4)+'</section>':'';
}
function briefTogetherBlock(t){var a=followEvents(state.appUpdates,state.modelReleaseData,30,t).filter(function(x){return matches(x.brand+' '+x.name+' '+x.note)}),r=briefTogether(a.filter(function(x){return x.recent}),t,a.filter(function(x){return !x.recent}));return r.length?'<section class="topic-section brief-block"><h2>几家同时在做 <small>近 30 天至少 3 家做了同一件事，右边是先后间隔，日期不全的写最近一次</small></h2>'+briefList(r,5)+'</section>':''}
// What competitors already offer and Renoise's public pages do not; the full table lives on opportunities.html.
function chancePicks(){var d=state.chances||{},by={};(d.cards||[]).forEach(function(c){by[c.id]=c});return (d.picks||[]).map(function(id){return by[id]}).filter(Boolean)}
// Films makers and platforms published for new models, one line per model.
function briefFilmsBlock(t){var prev=briefPrev(),rows=launchFilmGroups(7,t);
 return rows.length?'<section class="topic-section brief-block"><h2>新品宣传片 <small>近 7 天，模型方和平台自己发的</small><button type="button" class="text-link" data-view="practice" data-practice-films="视频">查看全部 →</button></h2>'+briefList(rows.map(function(g){var d=g.rows[0].publishedOn;return briefLi(prev&&d>=prev,g.model,(g.brands.length>1?g.brands.length+' 家发了：':'')+g.brands.slice(0,4).join('、')+(g.brands.length>4?' 等':''),g.rows[0].url,d.slice(5)+' · '+g.rows.length+' 条','<ul>'+g.rows.map(function(x){return '<li>'+briefLink(x.url,x.publisher+' · '+x.title)+' <small>'+esc(x.publishedOn.slice(5))+'</small></li>'}).join('')+'</ul>')}),5)+'</section>':''}
function briefChanceBlock(){var rows=chancePicks().filter(function(c){return matches(c.title+' '+c.fact)});
 return rows.length?'<section class="topic-section brief-block"><h2>今日机会 <small>最多 3 个，做不做由你定</small><a class="text-link" href="./opportunities.html">全部机会 →</a></h2><div class="chances">'+rows.map(function(c){return '<article><h3>'+esc(c.title)+'</h3><p>'+esc(c.fact)+'</p><p>Renoise：'+(c.ours.url?briefLink(c.ours.url,c.ours.text):esc(c.ours.text))+'</p><p class="idea">'+esc(c.suggestion)+'</p></article>'}).join('')+'</div></section>':''}
function briefGapBlock(){var g=state.gap||{},top=chancePicks().map(function(c){return c.title}),rows=(g.models||[]).concat(g.features||[]).filter(function(m){return (m.renoise.level==='none'||m.renoise.level==='family')&&m.competitors.length&&!top.includes(m.name)&&matches(m.name)});
 return rows.length?'<section class="topic-section brief-block"><h2>'+'别家有、我们没看到 <small>只查了 Renoise 官网和公开插件</small><a class="text-link" href="./opportunities.html">完整差距表 →</a></h2>'+briefList(rows.map(function(m){return briefLi(0,m.name,m.competitors.map(function(c){return c.brand}).join('、')+(m.renoise.level==='family'?' 已有 · 我们有同系列，没看到这一版':' 已有'),'',m.competitors[0].day.slice(5)+(m.competitors[0].observed?' 发现':' 上线'),'<ul>'+m.competitors.map(function(c){return '<li>'+briefLink(c.url,c.brand+' '+c.day.slice(5)+(c.observed?' 发现':'')+' · '+c.title)+'</li>'}).join('')+'</ul>'+(m.renoise.url?'<p>Renoise 同系列：'+briefLink(m.renoise.url,m.renoise.title)+'</p>':''))}),4)+'</section>':''}
// One past day of the last week, picked on the brief; empty means today and yesterday together.
function briefPage(now){
 var t=now||Date.now(),prev=briefPrev(),age=calendarAge(state.briefDay,t),D=age>0&&age<7?state.briefDay:'',on=D.slice(5),win=function(d){return D?on:d<3?'今天和昨天':'今天和昨天没有新的，下面是近 '+d+' 天的'};
 var gone=[],block=function(title,meta,inner,view,none){if(D&&!inner){gone.push(title);return ''}return '<section class="topic-section brief-block"><h2>'+esc(title)+' <small>'+esc(meta)+'</small>'+(view?'<button type="button" class="text-link" data-view="'+view+'">查看全部 →</button>':'')+'</h2>'+(inner||empty(none))+'</section>'};
 var week=followEvents(state.appUpdates,state.modelReleaseData,7,t).filter(function(x){return x.recent&&(!D||x.day===D)&&followBrands.includes(x.brand)&&matches(x.brand+' '+x.name+' '+x.note)});
 // Items without an official date only show when we first saw them, so they never sit under today or yesterday.
 var own=function(x){return x.brand==='Renoise'},mine=briefItems(week.filter(function(x){return !x.observed&&own(x)}));
 var dated=week.filter(function(x){return !x.observed&&!own(x)}),seen=week.filter(function(x){return x.observed}),cd=2,c=dated.filter(function(x){return D||withinDays(x.day,2,t)});if(!D&&!c.length){cd=7;c=dated}
 var items=briefItems(c),groups=briefGroups.map(function(k){var r=items.filter(function(y){return briefGroup(y)===k});return r.length?'<h3 class="bk">'+k+' <small>'+r.length+'</small></h3>'+briefList(r.map(function(y){return briefRow(y,prev)}),4):''}).join('');
 var md=2,f=freshRows(D?7:2,t);if(D)f.rows=f.rows.filter(function(x){return chinaDay(x.publishedAt)===D});else if(!f.rows.length){md=14;f=freshRows(14,t)}
 var mseen={},models=briefCreativeFirst(f.rows).filter(function(x){return !mseen[x.modelName]&&(mseen[x.modelName]=1)}).map(function(x){var day=chinaDay(x.publishedAt),s=x.strength&&x.strength.bestFor||(/官方发布原文|独立官方来源/.test(x.summary)?'':x.summary);return briefLi(prev&&day>=prev,x.modelName,briefCut((f.also[x.modelName]?'另有 '+f.also[x.modelName].join('、')+'。':'')+String(s||x.vendor+' 的新模型').split(/[。；;]/)[0],44),x.url,day.slice(5)+(x.stage?' · '+releaseStageLabel(x.stage):''))});
 var news=briefNews(t,D);
 var days='<div class="tabs" role="group" aria-label="看哪天">'+[0,1,2,3,4,5,6].map(function(n){var d=n?chinaDay(t-n*864e5):'';return '<button type="button" class="tab '+(d===D?'active':'')+'" aria-pressed="'+(d===D)+'" data-brief-day="'+d+'">'+(n?['','昨天 ','前天 '][n]||'':'今天和昨天')+d.slice(5)+'</button>'}).join('')+'</div>';
 return pageHead('今日速览',chinaDay(t)+' · 竞品、模型、资讯','<span>'+(on||'近两天')+'：竞品 '+(cd>2?0:items.length+(D?briefSeenRows(seen).length:0))+' · 模型 '+(md>2?0:f.rows.length)+' · 资讯 '+news.length+'</span>')+days
  +(D?'':sourceAlertLine()+hotTopicsBlock(t)+briefChanceBlock()+briefTogetherBlock(t)+briefGapBlock()+sceneChanceBlock(t))
  +block('竞品动态',win(cd)+' · 点开看详情',groups,'follow','这几天没有读到竞品官方记录')
  +(D?briefSeenBlock(seen,1):'')
  +(mine.length?block('Renoise 自己',on||'近 7 天',briefList(mine.map(function(y){return briefRow(y,prev,briefGroup(y))}),4)):'')
  +block('模型上新',win(md),briefList(models,6),'fresh','关注名单内这几天没有新模型')
  +(D?'':briefFilmsBlock(t))
  +followedBlock(t,D)
  +(D?'':essaysBlock())
  +block('资讯',(news.length?(on||'近两天')+' · ':'')+'只留模型和创作相关，创作类在前，报的来源多、时间新的往前排',briefList(news.map(function(p){return briefLi(0,p.c,p.title,p.url,(p.n>1?p.n+' 个来源':'')+(p.n>1&&p.more.length?'':(p.n>1?' · ':'')+p.src.join(' / ')+(p.more.length?' · 相关 '+(p.more.length+1)+' 条':'')),p.more.length?'<ul>'+[p].concat(p.more).map(function(x){return '<li>'+briefLink(x.url,x.title)+' <small>'+esc(x.src.join(' / '))+'</small></li>'}).join('')+'</ul>':'')}),8),'','近两天没有和模型、创作相关的资讯')
  +(D?gone.length?'<p class="page-desc">'+on+' 没有：'+gone.join('、')+'</p>':'':briefSeenBlock(seen));
}
// One section per scene: which brands moved there, plus their packaged use cases.
function followSceneBody(rows,pk,prev,days){var items=briefItems(rows);return sceneWords.map(function(w){var s=w[0],r=items.filter(function(y){return sceneOf(y.title+' '+y.area).includes(s)}),p=pk.filter(function(x){return x.scenes.includes(s)}),brands=Array.from(new Set(r.map(function(y){return y.brand}).concat(p.map(function(x){return x.brand}))));
 if(!brands.length)return '';var lead=sceneLeaders().find(function(x){return x.scene===s});
 return '<section class="topic-section brief-block"><h2>'+esc(s)+' <small>'+brands.length+' 家 · '+esc(brands.join('、'))+'</small></h2>'+(lead?'<p class="page-desc">榜单前三：'+esc(lead.boards.map(function(b){return b.brand+' '+b.board+' '+b.top.join(' > ')}).join('；'))+'</p>':'')+briefList(p.map(function(x){return packagingRow(x,prev,x.brand+' · 场景方案')}).concat(r.map(function(y){return briefRow(y,prev,y.brand)})),5)+'</section>'}).join('')||'<p class="page-desc">近 '+days+' 天没有能归到场景的官方记录。</p>'}
function competitorFollowPage(now){
 var t=now||Date.now(),days=state.releaseWindow==='30'?30:14,prev=briefPrev(),pick=followBrands.includes(state.followBrand)?state.followBrand:'all';
 var all=followEvents(state.appUpdates,state.modelReleaseData,days,t).filter(function(x){return followBrands.includes(x.brand)&&matches(x.brand+' '+x.name+' '+x.note+' '+x.area)}),mine=function(b){return all.filter(function(x){return x.brand===b&&x.recent&&!x.observed})},seen={};
 var by={},pack={},total=0,n=function(b){return by[b].length+seen[b].length+pack[b].length};// Entries first seen on a brand's own site belong with that brand, so a busy brand never reads as quiet.
 var pk=packagingItems(days,t);followBrands.forEach(function(b){by[b]=briefItems(mine(b));pack[b]=pk.filter(function(x){return x.brand===b}).map(function(x){return packagingRow(x,prev,'场景方案')});seen[b]=briefSeenRows(all.filter(function(x){return x.brand===b&&x.recent&&x.observed}),'新发现');total+=by[b].length+seen[b].length+pack[b].length});
 var nav='<div class="tabs" role="group" aria-label="竞品">'+[['all','全部 '+total]].concat(followBrands.map(function(b){return [b,b+' '+n(b)]})).map(function(x){return '<button type="button" class="tab '+(pick===x[0]?'active':'')+'" aria-pressed="'+(pick===x[0])+'" data-follow="'+esc(x[0])+'">'+esc(x[1])+'</button>'}).join('')+'</div>';
 var shown=followBrands.filter(function(b){return pick==='all'||b===pick}),quiet=[];
 // Busy brands first; each brand reads as a few one-line rows labelled by kind.
 var body=shown.slice().sort(function(a,b){return n(b)-n(a)}).map(function(b){var items=by[b],k={};
  if(!n(b)){var old=briefItems(all.filter(function(x){return x.brand===b&&!x.recent&&!x.observed})).slice(0,2);if(pick==='all'&&!old.length){quiet.push(b);return ''}return '<section class="topic-section brief-block"><h2>'+esc(b)+' <small>近 '+days+' 天没有官方记录</small></h2>'+(old.length?'<p class="page-desc">更早的记录</p>'+briefList(old.map(function(y){return briefRow(y,'',briefGroup(y))}),2):'')+'</section>'}
  items.forEach(function(y){var g=briefGroup(y);k[g]=(k[g]||0)+1});
  if(pack[b].length)k['场景方案']=pack[b].length;if(seen[b].length)k['新发现']=seen[b].length;
  return '<section class="topic-section brief-block"><h2>'+esc(b)+' <small>'+n(b)+' 条 · '+esc(briefGroups.concat('场景方案','新发现').filter(function(g){return k[g]}).map(function(g){return g+' '+k[g]}).join('、'))+'</small></h2>'+briefList(items.map(function(y){return briefRow(y,prev,briefGroup(y))}).concat(pack[b],seen[b]),5)+'</section>'}).join('');
 if(state.followBy==='scene')body=followSceneBody(all.filter(function(x){return x.recent&&!x.observed&&shown.includes(x.brand)}),pk.filter(function(x){return shown.includes(x.brand)}),prev,days),quiet=[];
 var by2='<div class="tabs" role="group" aria-label="查看方式">'+[['brand','按厂商'],['scene','按场景']].map(function(x){var on=(state.followBy==='scene'?'scene':'brand')===x[0];return '<button type="button" class="tab '+(on?'active':'')+'" aria-pressed="'+on+'" data-follow-by="'+x[0]+'">'+x[1]+'</button>'}).join('')+'</div>';
 return pageHead('竞品功能','各家最近在做什么','<span>近 '+days+' 天 · '+total+' 条</span>')+followWindowSelect()+hotTopicsBlock(t)+briefTogetherBlock(t)+by2+nav+(pick==='all'?'':studioBlock(pick))+body+(pick==='all'?studioBlock(pick):'')+(quiet.length?'<p class="page-desc">近 '+days+' 天没有官方记录：'+esc(quiet.join('、'))+'</p>':'')+'<p class="page-desc">每家完整历史见 <button type="button" class="text-link" data-view="topics">厂商发展史</button>。</p>';
}
function briefList(rows,n){if(rows.length<n+2)n=rows.length;return rows.length?'<ul class="bl">'+rows.slice(0,n).join('')+'</ul>'+(rows.length>n?'<details class="more"><summary>其余 '+(rows.length-n)+' 条</summary><ul class="bl">'+rows.slice(n).join('')+'</ul></details>':''):''}
// Who first reported an item: the site or account behind the link, whichever digest passed it on. WeChat links hide the account, so its name counts.
function newsOutlet(x,url){var m=/^https?:\/\/(?:www\.)?([^/:?#]+)(?:\/@?([^/?#]+))?/i.exec(url||''),name=(x.source||{}).name||'';if(!m||/weixin/.test(m[1]))return outletName(name)||'?';return (/^(x|twitter)\.com$/i.test(m[1])?m[2]||m[1]:m[1].split('.').slice(-2)[0]).toLowerCase()}
// One author on two platforms is one outlet; finds from a platform search count as that platform.
function outletName(n){var m=/^(公众号|X|抖音|TikTok|小红书|B站|快手)\s*[·：]\s*(.+)/.exec(n)||[n,'',n];return (/搜「|话题/.test(m[2])?m[1]:m[2]).split(/\s*[·：（(]/)[0].toLowerCase()}
// More outlets lift a story, age sinks it: a day-old story needs twice the outlets of a fresh one.
function newsHeat(x,t){var all=[x].concat(x.more),u=function(k){return new Set([].concat.apply([],all.map(function(z){return z[k]}))).size};x.n=Math.max.apply(0,all.map(function(z){return z.hot}).concat(u('from')));
 return (x.n+u('src'))/(1+Math.max(0,t-Math.max.apply(0,all.map(function(z){return Date.parse(z.when)})))/864e5)}
function briefNews(t,D){
 var nn={'ai-models':'模型','ai-products':'产品',tip:'技巧',paper:'论文',industry:'行业',opinion:'观点'},pool=[],a=state.aipick||{};
 [['AIHOT',(state.aihot||{}).items],['AIPick',a.items],['AIPick',a.hotTopics,1],['橘鸦',juyaNews()]].forEach(function(s){(s[1]||[]).forEach(function(x){
  var l=x.links||{},when=x.publishedAt||x.latestAt||'',from=newsOutlet(x,l.original||x.url),hot=new Set((x.sourceNames||[]).map(outletName)).size,c=nn[x.category]||x.category||'热议',g;
  // Papers and broad industry news stay out unless the headline is about models or creative media.
  if(!x.title||/^https?:\S+$/.test(x.title)||!(D?chinaDay(when)===D:t-Date.parse(when)<1728e5)||!(briefNewsRe.test(x.title)||/模型/.test(c)||s[0]==='橘鸦'&&juyaLaunch(x))||!matches(x.title))return;
  g=briefGram(x.title);var d=pool.find(function(p){var n=0;g.forEach(function(v){if(p.g.has(v))n++});return n/Math.min(g.size,p.g.size)>(p.src.indexOf(s[0])<0?.6:.8)});// one source rarely repeats itself: near titles there are usually two events
  if(d){if(d.src.indexOf(s[0])<0)d.src.push(s[0]);d.from.push(from);d.hot=Math.max(d.hot,hot);return}
  pool.push({off:!briefNewsRe.test(x.title)&&briefOffRe.test(x.title),g:g,title:x.title,c:c,when:when,src:[s[0]],from:[from],hot:hot,url:s[2]?l.story||l.aihot:l.original||l.aihot||x.url})})});
 pool.sort(function(a,b){return a.off-b.off||b.src.length-a.src.length||Date.parse(b.when)-Date.parse(a.when)});
 // Reports naming the same model version share one row, led by the launch report; the others open on click.
 var out=[];
 pool.forEach(function(x){
  x.m=(x.title.match(/[a-z]+[ -]?v?\d+\.\d+/gi)||[]).concat((/(?:发布|推出)[^，,：]{0,20}?\b([a-z]+-[a-z]{3,})/i.exec(x.title)||[]).slice(1)).map(function(s){return s.toLowerCase().replace(/[ -]/g,'')});x.more=[];
  var hit=out.filter(function(y){return y.m.some(function(k){return x.m.indexOf(k)>=0})}),y=hit[0];
  if(!y)return x.off||out.push(x);
  var all=hit.reduce(function(l,h){return l.concat(h,h.more)},[]).concat(x),lead=all.find(function(z){return /发布|推出/.test(z.title)})||y;
  all.forEach(function(z){z.more=[]});lead.more=all.filter(function(z){return z!==lead});lead.m=all.reduce(function(l,z){return l.concat(z.m)},[]);
  out[out.indexOf(y)]=lead;out=out.filter(function(z){return z===lead||hit.indexOf(z)<0});
 });
 out.forEach(function(x){x.heat=newsHeat(x,t)});
 return out.sort(function(a,b){return briefRank(a.title)-briefRank(b.title)||b.heat-a.heat});
}
// Several brands doing the same thing within a month (the latest this week) read as one line: the same model, or the same kind of feature.
var briefFeat=[['模型竞技场',/arena|竞技场/i],['动漫 / 漫画工作室',/(anime|animation) studio|(动漫|动画|漫画)工作室/i],['MCP',/\bmcp\b/i],['桌面端',/桌面(端|版|客户端|应用)|PC 客户端|\bdesktop\b/i],['数字人',/数字人|avatar|lip ?sync|对口型/i],['音乐',/音乐|music|歌曲/i],['3D',/\b3D\b|建模|白模/i],['剧本 / 分镜',/剧本|分镜|storyboard/i]],
 briefModelRe=/\b(seedance|kling|muse|happy ?wan|veo|sora|nano ?banana|gpt|mirelo|pixverse|krea|fish audio|seedream|hailuo|vidu|flux|midjourney|suno|magi)(?:[\s-]*(sfx|image|video|prime))?[\s-]*v?([a-z]?\d+(?:\.\d+)?(?![\dks]))?/gi;
function briefModels(s){var m,r=[];briefModelRe.lastIndex=0;while((m=briefModelRe.exec(s)))r.push([(m[1]+(m[3]||'')).toLowerCase().replace(/ /g,''),m[1]+(m[3]?' '+m[3]:''),m[2]||'']);return r}
function ownModel(brand,id){return id.indexOf(brand==='可灵'?'kling':brand.toLowerCase())===0}
function briefTogether(rows,t,past){
 var g={},hm=function(x){return x.at?new Date(Date.parse(x.at)+288e5).toISOString().slice(11,16):''},key=function(x){return x.day+hm(x)},add=function(k,name,x,feat,v){var e=g[k]||(g[k]={name:name,feat:feat,by:{},v:{}}),o=e.by[x.brand];if(v)e.v[v[0].toUpperCase()+v.slice(1).toLowerCase()]=1;if(!o||key(x)<key(o))e.by[x.brand]=x};
 rows.forEach(function(x){var s=x.name+' '+(x.t||'')+' '+x.area;
  // A maker's own channel ("Seedance 2.6 on PixVerse") does not adopt its own model.
  briefModels(s).forEach(function(m){if(!ownModel(x.brand,m[0]))add(m[0],m[1],x,0,m[2])});
  briefFeat.forEach(function(f){if(f[1].test(s))add(f[0],f[0],x,f[1])})});
 // A model named without a version joins the one versioned entry of its family.
 Object.keys(g).forEach(function(k){if(g[k].feat||/\d$/.test(k))return;var v=Object.keys(g).filter(function(o){return o!==k&&o.indexOf(k)===0&&/\d$/.test(o)});if(v.length!==1)return;for(var b in g[k].by)if(!g[v[0]].by[b])g[v[0]].by[b]=g[k].by[b];delete g[k]});
 return Object.keys(g).map(function(k){var e=g[k];return {e:e,r:e.by.Renoise,l:Object.keys(e.by).filter(function(b){return b!=='Renoise'}).map(function(b){return e.by[b]}).sort(function(a,b){return key(a).localeCompare(key(b))})}}).filter(function(z){return z.l.length>2&&withinDays(z.l[z.l.length-1].day,7,t)}).sort(function(a,b){return b.l.length-a.l.length||key(b.l[b.l.length-1]).localeCompare(key(a.l[a.l.length-1]))}).map(function(z){
  var l=z.l,a=l[0],b=l[l.length-1],v=Object.keys(z.e.v),m=(Date.parse(b.at)-Date.parse(a.at))/6e4,span=l.some(function(x){return x.observed})?'最近 '+b.day.slice(5):a.day!==b.day?(Date.parse(b.day)-Date.parse(a.day))/864e5+1+' 天内':m>=0&&m<60?Math.max(1,Math.round(m))+' 分钟内':'同一天';
  // Brands that had the feature before this month are named too, so nobody looks missing.
  var had={};if(z.e.feat)(past||[]).forEach(function(x){if(x.brand!=='Renoise'&&!z.e.by[x.brand]&&z.e.feat.test(x.name+' '+(x.t||'')+' '+x.area)&&!(had[x.brand]&&had[x.brand].day<=x.day))had[x.brand]=x});had=Object.keys(had).map(function(b){return briefLink(had[b].url,b+' '+had[b].day)}).join('、');
  // A release that bundles many things may lead with something else; under a model, name the model.
  var named=function(x){var s=briefTitle(x);return z.e.feat||briefModels(s).some(function(m){return m[1].split(' ')[0].toLowerCase()===z.e.name.split(' ')[0].toLowerCase()})?s:'接入 '+z.e.name};
  return briefLi(0,l.length+' 家',(z.e.feat?'都在做':'都上了 ')+z.e.name+(v.length?' 系列（含 '+v.join('、')+'）':'')+'：'+l.map(function(x){return x.brand}).join('、')+(z.r?'；Renoise 也有':''),a.url,span,'<ul>'+l.map(function(x){return '<li>'+briefLink(x.url,x.brand+' '+x.day.slice(5)+(x.observed?' 发现':hm(x)?' '+hm(x):'')+' · '+named(x))+'</li>'}).join('')+(z.r?'<li>'+briefLink(z.r.url,'Renoise '+(z.r.observed?'':z.r.day.slice(5)+' ')+'· '+briefTitle(z.r))+'</li>':'')+'</ul>'+(had?'<p>更早就有：'+had+'</p>':''))});
}
