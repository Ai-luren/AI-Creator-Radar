// Global search indexing, results, navigation and dialog events.
var globalIndex=[],globalResults=[],globalType='all',globalActive=0,globalReturn=null;
var searchTypes=[['all','全部'],['model','模型'],['release','上新'],['feature','竞品功能'],['topic','厂商历史'],['news','资讯'],['resource','教程案例'],['tool','创作工具'],['program','创作者计划'],['contest','比赛'],['social','官方账号'],['ranking','榜单']];
function searchNormal(v){return String(v||'').normalize('NFKC').toLowerCase().trim()}
function searchCompact(v){return searchNormal(v).replace(/[^\p{L}\p{N}]/gu,'')}
function buildGlobalIndex(){
 var index=[],seen=new Set();
 function add(type,title,meta,terms,action){if(!title||!action)return;var key=type+'|'+JSON.stringify(action)+'|'+title;if(seen.has(key))return;seen.add(key);var plain=searchNormal([title,meta,terms].join(' '));index.push({type:type,title:String(title),meta:String(meta||''),plain:plain,compact:searchCompact(plain),name:searchNormal(title),nameCompact:searchCompact(title),action:action})}
 function external(url){return safeUrl(url)!=='#'?{url:url}:null}
 function route(view,options){return {view:view,options:options||{}}}
 (state.models||[]).forEach(function(f){add('model',f.name,f.vendor+' · '+categoryName(f.category)+' · 家族',(f.aliases||[]).join(' ')+' '+(f.note||''),{family:f.id});(f.versions||[]).forEach(function(v){add('model',v.name,[f.vendor,categoryName(f.category),v.releaseDate||'发布日期待确认'].join(' · '),[f.name,f.id,v.id,(f.aliases||[]).join(' '),v.note,(v.leaderboardAliases||[]).map(function(a){return a.name}).join(' ')].join(' '),{family:f.id,version:v.id})})});
 (state.modelReleases||[]).forEach(function(x){add('release',x.modelName,[x.vendor,x.publishedAt,'已核实'].join(' · '),shownReading(modelReadingSummary(x,state.models)),x.modelFamilyId?{family:x.modelFamilyId,version:x.modelVersionId}:external(x.url))});
 ((state.modelReleaseData||{}).verifiedStages||[]).forEach(function(x){add('release',x.modelName,[x.vendor,x.stageDate,historicalMilestoneLabel(x.stage)].join(' · '),x.summary,x.modelFamilyId?{family:x.modelFamilyId,version:x.modelVersionId}:external(x.url))});
 searchFeatures().forEach(function(x){add('feature',x[0],x[1],x[2],external(x[3]))});
 currentChronicleTopics().forEach(function(t){add('topic',t.name,'厂商发展史',t.description,route('topics',{activeTopic:t.id}));publishedChronicleRows(t).forEach(function(x){add('topic',x.title,[t.name,x.date,x.verificationStatus||'历史节点'].join(' · '),[x.readingSummary,x.summary].join(' '),external(x.url)||route('topics',{activeTopic:t.id}))})});
 [state.aihotDaily,state.juyaDaily].forEach(function(d,i){latestDigest(d,latestBriefingDay()).items.forEach(function(x){var link=briefArticleLinks(x)[0];add('news',x.title,[d.source||'日报',briefIssueDay(d),x.category].join(' · '),x.summary,external(link&&link.url)||route('feeds',{briefingTab:i?'juya':'aihot',query:x.title}))})});
 latestSelectedNews(latestBriefingDay()).forEach(function(x){add('news',x.title,[x.source&&x.source.name||'AIHOT',overviewDateLabel(x.publishedAt),'精选'].join(' · '),x.summary,external(x.links&&(x.links.original||x.links.aihot))||route('feeds',{briefingTab:'selected',query:x.title}))});
 var practice=state.modelPractice||{};(practice.models||[]).forEach(function(x){add('resource',x.model,[x.vendor,'官方模型资料'].join(' · '),x.summary,external(x.officialUrl||x.entryUrl)||route('practice',{practiceCategory:x.category,modelPracticeType:'model',query:x.model}))});
 if(practice.filmMethod)practice.filmMethod.steps.forEach(function(x,i){add('resource','做片方法 '+(i+1)+'：'+x.name,practice.filmMethod.title,[x.do,x.good,x.avoid].join(' '),route('practice',{practiceCategory:'视频',modelPracticeType:'method'}))});
 var desk=(practice.filmMethod||{}).reviewDesk;if(desk)add('resource',desk.name,practice.filmMethod.title,[desk.summary,desk.tip].concat(desk.steps).join(' '),route('practice',{practiceCategory:'视频',modelPracticeType:'method'}));
 ((practice.animationTerms||{}).skills||[]).forEach(function(x){add('resource',x.name+' Skill · '+x.by,'可灵 4.5 Skill · '+x.use,x.does,route('practice',{practiceCategory:'视频',modelPracticeType:'terms',query:x.name}))});
 ((practice.animationTerms||{}).groups||[]).forEach(function(g){g.terms.forEach(function(x){add('resource',x.name+' · '+x.en,'动画手法 · '+g.name,[x.looks,x.write].join(' '),route('practice',{practiceCategory:'视频',modelPracticeType:'terms',query:x.name}))})});
 (practice.cases||[]).forEach(function(x){add('resource',x.title,[x.model,x.kind].join(' · '),x.summary,external(x.url))});
 (state.tutorials||[]).filter(function(x){return x.official===true}).forEach(function(x){add('resource',x.title,[x.model,x.type].join(' · '),x.description,external(x.url))});
 (state.platforms||[]).forEach(function(p){add('tool',p.name,p.type,p.note,external(p.url));['domestic','overseas','global'].forEach(function(scope){var v=(p.creatorPrograms||{})[scope];(Array.isArray(v)?v:v?[v]:[]).forEach(function(x){add('program',x.programName||x.type||'创作者计划',[p.name,{domestic:'国内登记',overseas:'海外登记',global:'全球登记'}[scope],'按来源规则核实'].join(' · '),[x.note,'CPP 超创 创作者 合作'].join(' '),external(x.url))})})});
 (state.opportunityData.items||[]).filter(publishedContest).forEach(function(x){add('contest',x.title,[x.organizer,x.deadlineDate,contestStatus(x,new Date()).label].join(' · '),x.requirements,route('opportunities',{opportunityTab:'contests',opportunityRegion:'all',opportunityCategory:'all',opportunityStatus:'all',query:x.title}))});
 (state.resourceSources.repositories||[]).forEach(function(x){add('resource',x.name,'社区开源索引 · '+x.category,[x.description,(x.highlights||[]).join(' ')].join(' '),external(x.repo?'https://github.com/'+x.repo:x.liveUrl))});
 (state.promptTemplates.items||[]).forEach(function(x){add('resource',x.title,'原创提示词模板 · '+x.category,x.body,route('practice',{practiceCategory:x.category,modelPracticeType:'prompt',query:x.title}))});
 (state.feedItems||[]).filter(function(x){return x.category==='cases'&&x.promptPreview}).forEach(function(x){add('resource',x.title,'社区案例 · 提示词节选',x.summary,external(x.url))});
 (state.social.brands||[]).forEach(function(b){(b.accounts||[]).filter(publishedSocialAccount).forEach(function(a){add('social',b.name+' · '+a.platform,[a.handle,'已核验主页'].join(' · '),b.company,external(a.url))})});
 (state.social.posts||[]).filter(function(x){return publishedSocialPost(x)}).forEach(function(x){add('social',x.title,[x.brand,x.platform,x.type].join(' · '),x.summary,external(x.url))});
 RANKING_VIEWS.forEach(function(x){add('ranking',x[1]+'能力榜','能力榜单 · 原榜口径',x[0],route('rankings',{rankTab:x[0]}))});
 (state.unifiedRankings.categories||[]).forEach(function(c){
  if(!RANKING_VIEWS.some(function(x){return x[0]===c.id}))return;
  var boards=c.id==='video'?Object.entries(c.primaryLeaderboards||{}):[['',c.primaryLeaderboard]];
  boards.forEach(function(pair){var task=pair[0],board=pair[1];if(!board)return;(board.rows||[]).slice(0,10).forEach(function(row){
   var opts={rankTab:c.id,query:row.name};if(task)opts.rankVideoTask=task;
   var taskName=task==='text-to-video-audio'?'有声文生视频':task==='image-to-video-audio'?'有声图生视频':categoryName(c.id);
   add('ranking',row.name,[row.provider,board.sourceName,taskName,'原榜 #'+row.rank].filter(Boolean).join(' · '),'榜单 排名 '+taskName,route('rankings',opts));
  })});
 });
 Object.keys(labels).forEach(function(v){add('tool',labels[v],'工作台页面','导航',route(v))});
 globalIndex=index;
}
function searchGlobal(query,type){
 var q=searchNormal(query),compact=searchCompact(q),tokens=q.split(/\s+/).filter(Boolean);if(!q)return [];
 return globalIndex.filter(function(x){return (type==='all'||x.type===type)&&(tokens.every(function(t){return x.plain.includes(t)})||(compact&&x.compact.includes(compact)))}).map(function(x){var score=x.name===q||x.nameCompact===compact?100:x.name.startsWith(q)||compact&&x.nameCompact.startsWith(compact)?75:x.name.includes(q)||compact&&x.nameCompact.includes(compact)?55:15;return {item:x,score:score+(x.type==='model'?4:0)}}).sort(function(a,b){return b.score-a.score||a.item.title.length-b.item.title.length||a.item.title.localeCompare(b.item.title,'zh-CN')}).map(function(x){return x.item});
}
function renderGlobalSearch(){
 var input=document.getElementById('globalSearchInput'),q=input.value||'',all=searchGlobal(q,globalType);globalResults=all.slice(0,40);globalActive=Math.max(0,Math.min(globalActive,globalResults.length-1));
 document.getElementById('globalSearchFilters').innerHTML=searchTypes.map(function(t){return '<button type="button" data-global-type="'+t[0]+'" aria-pressed="'+(globalType===t[0])+'">'+t[1]+'</button>'}).join('');
 document.getElementById('globalSearchMeta').textContent=(q.trim()?all.length+' 条匹配'+(all.length>40?' · 显示前40条':''):'输入关键词，搜索已收录的本地数据')+(!state.indexReady?' · 完整索引加载中':Object.keys(state.dataErrors).length?' · 部分数据未加载':'');
 document.getElementById('globalSearchResults').innerHTML=globalResults.map(function(x,i){var type=searchTypes.find(function(t){return t[0]===x.type}),label=x.action.url?'打开来源':'打开详情';return '<button type="button" class="global-result'+(i===globalActive?' current':'')+'" data-global-result="'+i+'"><span class="global-result-type">'+esc(type&&type[1]||x.type)+'</span><span class="global-result-content"><strong>'+esc(x.title)+'</strong><small>'+esc(x.meta)+'</small></span><span class="global-result-action">'+label+(x.action.url?' ↗':' →')+'</span></button>'}).join('')||(q.trim()&&!state.indexReady?'<p class="overview-empty">正在加载更多检索资料…</p>':q.trim()?'<p class="overview-empty">没有匹配记录。可尝试完整型号、厂商名或较短关键词。</p>':'<p class="overview-empty">例如 Seedance 2.0、代码成片、动漫工作室、提示词指南。</p>');
}
function selectGlobal(index){var x=globalResults[index];if(!x)return;closeGlobalSearch();if(x.action.family)openModelDetails(x.action.family,x.action.version);else if(x.action.view)setView(x.action.view,x.action.options);else if(safeUrl(x.action.url)!=='#')window.open(safeUrl(x.action.url),'_blank','noopener,noreferrer')}
function openGlobalSearch(){setMobileNav(false,true);var d=document.getElementById('globalSearchDialog');if(d.open)return;globalReturn=document.activeElement;globalActive=0;if(!state.indexReady)buildGlobalIndex();renderGlobalSearch();d.showModal();document.getElementById('globalSearchInput').focus();ensureSearchData()}
function closeGlobalSearch(){var d=document.getElementById('globalSearchDialog');if(d.open)d.close();if(globalReturn&&globalReturn.isConnected)globalReturn.focus({preventScroll:true});globalReturn=null}
function stepGlobal(delta){if(!globalResults.length)return;globalActive=(globalActive+delta+globalResults.length)%globalResults.length;renderGlobalSearch();var el=document.getElementById('globalSearchResults').querySelector('.current');if(el)el.scrollIntoView({block:'nearest',behavior:'auto'})}


function bindGlobalSearchEvents(){
document.getElementById('globalSearchTrigger').addEventListener('click',openGlobalSearch);
document.getElementById('globalSearchClose').addEventListener('click',closeGlobalSearch);
document.getElementById('globalSearchDialog').addEventListener('cancel',function(e){e.preventDefault();closeGlobalSearch()});
document.getElementById('globalSearchDialog').addEventListener('click',function(e){if(e.target===this){var r=this.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeGlobalSearch();return}var t=e.target.closest('[data-global-type]');if(t){globalType=t.dataset.globalType;globalActive=0;renderGlobalSearch();document.getElementById('globalSearchInput').focus();return}var b=e.target.closest('[data-global-result]');if(b)selectGlobal(Number(b.dataset.globalResult))});
document.getElementById('globalSearchInput').addEventListener('input',function(){globalActive=0;renderGlobalSearch()});
document.getElementById('globalSearchInput').addEventListener('keydown',function(e){if(e.isComposing)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();stepGlobal(e.key==='ArrowDown'?1:-1)}else if(e.key==='Enter'){e.preventDefault();selectGlobal(globalActive)}});
}
