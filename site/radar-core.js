// Shared workbench state, navigation, and on-demand data loading.
// Classic script: loaded after creator-intel.js and before the page render/bootstrap.
const DATA='./data/';
var state={view:'brief',briefDay:'',followBrand:'all',query:'',overviewReady:false,dataReady:false,indexReady:false,dataErrors:{},models:[],platforms:[],opportunityData:{items:[],discoverySources:[]},promptTemplates:{items:[]},resourceSources:{},creatorLinkStatus:{results:[]},opportunityDiscovery:{sources:[],programSignals:[],candidates:[]},opportunityTab:'contests',opportunityRegion:'all',opportunityCategory:'all',opportunityStatus:'all',programKind:'all',tutorials:[],modelPractice:{items:[]},modelResourceStatus:{},chronicleSync:{},modelPracticeType:'all',practiceCategory:'视频',maomuRankings:{categories:[]},referenceRankings:{boards:[]},unifiedRankings:{categories:[]},topics:[],feedItems:[],aihotDaily:{items:[],fetchedAt:'',title:''},juyaDaily:{items:[],fetchedAt:'',title:''},briefingTab:'competitors',briefingCategory:'all',aihot:{items:[],status:'idle',updatedAt:'',checkedAt:'',error:'',etag:''},aihotTopics:{},social:{brands:[],posts:[]},modelReleases:[],modelReleaseData:null,modelMonitorStatus:null,releaseCategory:'all',releaseMode:'confirmed',releaseSort:'date',releaseWindow:'14',modelCategory:'video',regionFilter:'all',accessFilter:'all',modelSort:'recent',modelGrouping:'flat',selectedModelId:null,selectedVersionId:null,routeNotice:'',modelDetailReturn:null,rankTab:'image',rankSource:'',rankVideoTask:'text-to-video-audio',platformCategory:'video',socialRegion:'all',socialCategory:'all',socialView:'brands',activeTopic:null,topicCategory:'all',topicYear:'all',topicReview:'all'};
var content=document.getElementById('content');
var labels={brief:'今日速览',follow:'竞品功能',fresh:'模型上新',overview:'今日概览',today:'近期上新',models:'模型库',practice:'案例与教程',rankings:'模型榜单',feeds:'行业简报',topics:'厂商发展史',social:'官方账号监控',platforms:'创作工具',opportunities:'创作机会',prompts:'提示词'};
var routeFields={brief:['briefDay'],follow:['followBrand','releaseWindow'],fresh:['releaseCategory','releaseWindow'],overview:[],today:['releaseCategory','releaseMode','releaseSort','releaseWindow'],models:['modelCategory','regionFilter','accessFilter','modelSort','modelGrouping'],practice:['practiceCategory','modelPracticeType'],rankings:['rankTab','rankVideoTask','rankSource'],feeds:['briefingTab','briefingCategory'],topics:['activeTopic','topicCategory','topicYear','topicReview'],social:['socialRegion','socialCategory','socialView'],platforms:['platformCategory'],opportunities:['opportunityTab','opportunityRegion','opportunityCategory','opportunityStatus','programKind'],prompts:[]};
var routeNames={briefDay:'day',followBrand:'brand',releaseCategory:'category',releaseMode:'status',releaseSort:'sort',releaseWindow:'days',modelCategory:'category',regionFilter:'region',accessFilter:'access',modelSort:'sort',modelGrouping:'group',practiceCategory:'category',modelPracticeType:'type',rankTab:'category',rankVideoTask:'task',rankSource:'source',briefingTab:'briefing',briefingCategory:'category',activeTopic:'topic',topicCategory:'category',topicYear:'year',topicReview:'review',socialRegion:'platform',socialCategory:'category',socialView:'tab',platformCategory:'category',opportunityTab:'tab',opportunityRegion:'region',opportunityCategory:'category',opportunityStatus:'status',programKind:'kind'};
var routeDefaults={};Object.values(routeFields).flat().forEach(function(k){routeDefaults[k]=state[k]});
var routeChoices={releaseCategory:['all','video','image','llm','music','tts','audio','speech','audio-other','3d','world'],releaseMode:['confirmed','apps'],releaseSort:['priority','date'],releaseWindow:['14','30'],modelCategory:['video','image','music','audio','tts','llm','speech','sfx','audio-other','3d','world'],regionFilter:['all','中国','海外'],accessFilter:['all','开源权重','闭源'],modelSort:['priority','vendor','name','coverage','recent'],modelGrouping:['vendor','flat'],practiceCategory:['图片','视频','大语言模型','音乐','音频','语音','综合音频','全部音频'],modelPracticeType:['all','method','terms','model','demo','launch','tutorial','creators'],briefingTab:['combined','competitors','innovation','matrix','vendors','hot','cases','aihot','juya','selected'],briefingCategory:['all','focus','模型','产品','行业','研究','观点','其他'],topicCategory:['all','image','video','audio','llm','music','speech','audio-other','integration','workflow','tools','delivery','other'],topicReview:['all','verified'],socialView:['brands'],platformCategory:['image','video','music','text','aggregate','social','opensource'],opportunityTab:['contests','programs'],opportunityRegion:['all','domestic','overseas','global'],opportunityCategory:['all','video','image','music'],opportunityStatus:['all','window','closed','unknown'],programKind:['all','cpp','other']};
var restoringRoute=false,routeScroll=null,routeFocus=null;
function routeString(p,k){return String(p.get(k)||'').slice(0,180)}
function routeId(v){return /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,160}$/.test(v||'')?v:null}
function applyRoute(search){
 state.routeNotice='';
 var p=new URLSearchParams(String(search||'').replace('brand=own','brand=Renoise')),v=p.get('view');if(v==='evaluations')v='today';state.view=Object.prototype.hasOwnProperty.call(labels,v)?v:'brief';
 Object.keys(routeDefaults).forEach(function(k){state[k]=routeDefaults[k]});
 (routeFields[state.view]||[]).forEach(function(k){var value=routeString(p,routeNames[k]);if(!value)return;if(routeChoices[k]&&!routeChoices[k].includes(value))return;if(k==='activeTopic'){state[k]=routeId(value);return}state[k]=value});
 readCreatorBrand(p);readRankSource();state.query=routeString(p,'q');state.selectedModelId=routeId(p.get('model'));state.selectedVersionId=state.selectedModelId?routeId(p.get('version')):null;state.modelDetailReturn=null;
 document.getElementById('searchInput').value=state.query;
}
function routeQuery(){
 var p=new URLSearchParams();p.set('view',state.view);
 (routeFields[state.view]||[]).forEach(function(k){if(state[k]!=null&&state[k]!==''&&state[k]!==routeDefaults[k])p.set(routeNames[k],String(state[k]))});
 writeCreatorBrand(p);if(state.query)p.set('q',state.query.slice(0,180));if(state.selectedModelId){p.set('model',state.selectedModelId);if(state.selectedVersionId)p.set('version',state.selectedVersionId)}
 return '?'+p.toString();
}
function currentScroll(){var t=content.querySelector('.model-table-wrap');return {y:window.scrollY||0,tableTop:t?t.scrollTop:0,tableLeft:t?t.scrollLeft:0}}
function saveRoute(push,extra){if(!window.history||restoringRoute)return;var prior=window.history.state||{},entry=Object.assign({},push?{}:prior,{radar:true,scroll:currentScroll()},extra||{});if(push)window.history.pushState(entry,'',routeQuery());else window.history.replaceState(entry,'',routeQuery()+(window.location.hash||''))}
function restoreScroll(position){if(!position)return;window.scrollTo(0,position.y||0);var t=content.querySelector('.model-table-wrap');if(t){t.scrollTop=position.tableTop||0;t.scrollLeft=position.tableLeft||0}}
function restoreNavigation(entry){restoringRoute=true;applyRoute(window.location.search);revealActiveNav();routeScroll=entry&&entry.scroll||{y:0};routeFocus=entry&&entry.focus||null;render();restoringRoute=false}
applyRoute(window.location.search);
if(window.history){window.history.scrollRestoration='manual';var initialEntry=window.history.state;if(initialEntry&&initialEntry.radar)routeScroll=initialEntry.scroll||null;else saveRoute(false)}

// Each active module requests only the snapshots it needs. All callers share one promise per URL.
var dataRequests={},dataSettled={},activeViewLoad=null,searchLoad=null;
var dataFiles={
 release:['model-releases-30d.json',function(x){state.modelReleaseData=x;state.modelReleases=(x&&x.items||[]).map(function(r){return /^(厂商官方发布原文|两条不同官方站点)/.test(r.summary)?Object.assign({},r,{summary:''}):r})}],
 monitor:['model-monitor-status.json',function(x){state.modelMonitorStatus=x}],
 recall:['release-recall-status.json',function(x){state.releaseRecall=x}],
 canonicalEvents:['canonical-events.json',function(x){if(x.schema==='canonical-radar-events/v1'&&Array.isArray(x.items))state.canonicalEvents=x}],
 appUpdates:['app-updates.json',function(x){state.appUpdates=x||{}}],
 aipick:['aipick-data.json',function(x){state.aipick=x||{}}],
 selected:['aihot-items.json',function(x){if(x){state.aihot.items=Array.isArray(x.items)?x.items:[];state.aihot.updatedAt=x.fetchedAt||'';state.aihot.checkedAt=Array.isArray(x.items)?x.checkedAt||'':''}}],
 aihot:['aihot-daily.json',function(x){if(x)state.aihotDaily=x}],
 juya:['juya-daily.json',function(x){if(x)state.juyaDaily=x}],
 juyaWeek:['juya-week.json',function(x){if(x&&x.schema==='juya-week/v1')state.juyaWeek=x.issues||[]}],
 capabilities:['model-capabilities.json',function(x){if(x.schema!=='model-capabilities/v1'||!Array.isArray(x.items))throw new Error('模型规格数据格式无效');state.capabilities=x.items}],
 models:['models.json',function(x){state.models=Array.isArray(x)?x:[]}],
 reference:['reference-rankings.json',function(x){if(x)state.referenceRankings=x}],
 maomu:['maomu-rankings.json',function(x){if(x)state.maomuRankings=x}],
 topics:['topics.json',function(x){state.topics=Array.isArray(x)?x:[]}],
 cases:['feed-items.json',function(x){state.feedItems=x&&x.items||[]}],
 social:['social-accounts.json',function(x){if(x){state.social=x;youtubeFollowers()}}],
 youtube:['social-youtube.json',function(x){if(x&&x.schema==='social-youtube/v1')state.youtube=x.items||{};youtubeFollowers()}],
 platforms:['social-platforms.json',function(x){state.platforms=Array.isArray(x)?x:[]}],
 practice:['model-practice.json',function(x){if(x)state.modelPractice=x}],
 tutorials:['tutorials.json',function(x){state.tutorials=Array.isArray(x)?x:[]}],
 chronicle:['chronicle-updates-status.json',function(x){if(x)state.chronicleSync=x}],
 resourceStatus:['model-resource-status.json',function(x){if(x)state.modelResourceStatus=x}],
 arenaBoards:['arena-boards.json',function(x){if(x){Object.keys(x).forEach(function(k){if(Array.isArray(x[k]))x[k]=x[k].filter(function(b){return !b.gone&&b.rows&&b.rows.length})});state.arenaBoards=x}}],// a category the source may have retired stays hidden until it reads again
 siteEntries:['site-entries.json',function(x){if(x&&x.schema==='site-entries/v1')state.siteEntries=x.items||[]}],
 packaging:['scene-packaging.json',function(x){if(x&&x.schema==='scene-packaging/v1')state.scenePackaging=x}],
 followed:['followed-posts.json',function(x){if(x&&x.schema==='followed-posts/v1')state.followed=x.items||[]}],
 films:['launch-films.json',function(x){if(x&&x.schema==='launch-films/v1')state.launchFilms=x}],
 essays:['essays.json',function(x){if(x&&x.schema==='essays/v1')state.essays=x.items||[]}],
 chances:['opportunities.json',function(x){if(x&&x.schema==='opportunities/v2')state.chances=x}],
 gap:['renoise-gap.json',function(x){if(x&&x.schema==='renoise-gap/v1')state.gap=x}],
 ranking:['unified-rankings.json',function(x){if(x)state.unifiedRankings=x}],
 contests:['creator-contests.json',function(x){if(x)state.opportunityData=x}],
 prompts:['creator-prompts.json',function(x){if(x)state.promptTemplates=x}],
 resources:['resource-sources.json',function(x){if(x)state.resourceSources=x}],
 repoRadar:['awesome-repos.json',function(x){state.repoRadar=x||{}}],
 creatorStatus:['creator-link-status.json',function(x){if(x)state.creatorLinkStatus=x}],
 creatorDiscovery:['creator-opportunity-discovery.json',function(x){if(x)state.opportunityDiscovery=x}]
};
var viewData={
 brief:['appUpdates','release','selected','aipick','juya','juyaWeek','arenaBoards','packaging','gap','chances','essays','followed','siteEntries','films','contests','creatorDiscovery'],follow:['appUpdates','release','arenaBoards','packaging','siteEntries','contests','creatorDiscovery'],
 fresh:['release','selected','aipick','films'],
 overview:['release','monitor','selected','aihot','juya','canonicalEvents'],
 today:['release','monitor','social','recall'],
 models:['models','reference','maomu','capabilities'],
 practice:['practice','films','tutorials','resourceStatus','prompts','cases','resources','models'],
 rankings:['ranking','arenaBoards'],
 feeds:['selected','aihot','juya'],
 topics:['topics','chronicle','models','appUpdates','release'],
 social:['social','youtube','selected','aipick','followed'],
 platforms:['platforms'],prompts:[],
 opportunities:['contests','platforms','creatorStatus','creatorDiscovery']
};
function currentDataKeys(){return Array.from(new Set((viewData[state.view]||viewData.overview).concat(state.view==='today'&&state.releaseMode==='apps'?['appUpdates']:[],state.view==='feeds'&&['competitors','vendors','hot','cases'].includes(state.briefingTab)?['aipick']:[],state.view==='feeds'&&['competitors','vendors','hot','cases'].includes(state.briefingTab)?['appUpdates']:[],state.view==='feeds'&&state.briefingTab==='juya'?['juyaWeek']:[],state.view==='feeds'&&state.briefingTab==='innovation'?['release','appUpdates','aipick','repoRadar']:[],state.view==='feeds'&&state.briefingTab==='matrix'?['appUpdates']:[],state.view==='feeds'&&state.briefingTab==='competitors'?['release','social']:[],state.view==='feeds'&&state.briefingTab==='hot'?['release','social']:[],state.view==='platforms'&&state.platformCategory==='opensource'?['repoRadar']:[],state.selectedModelId?viewData.models:[])))}
var liveKeys=new Set(['release','monitor','selected','aihot','juya','juyaWeek','aipick','appUpdates']),liveAttempts={},liveBodies={},liveDirty=new Set(),liveRefresh=null,liveInterval=60000;
function requestData(key,refresh){
 if(dataRequests[key])return dataRequests[key];
 if(dataSettled[key]&&refresh!==true)return Promise.resolve(false);
 var spec=dataFiles[key],name=spec[0],options={cache:'no-cache'},watched=liveKeys.has(key);
 if(watched)liveAttempts[key]=Date.now();
 if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')options.signal=AbortSignal.timeout(15000);
 dataRequests[key]=Promise.resolve().then(function(){return fetch(DATA+name+'?schema=1',options)}).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(function(x){
  if(x==null||typeof x!=='object')throw new Error('数据格式无效');
  var body=watched?JSON.stringify(x):null,changed=!watched||body!==liveBodies[key];
  if(changed){spec[1](x);if(watched)liveBodies[key]=body}
  var recovered=Boolean(state.dataErrors[name]);delete state.dataErrors[name];return changed||recovered
 }).catch(function(e){var message=String(e.message||e),changed=state.dataErrors[name]!==message;state.dataErrors[name]=message;return changed}).then(function(changed){
  delete dataRequests[key];dataSettled[key]=true;state.overviewReady=viewData.overview.every(function(k){return dataSettled[k]});return changed
 });
 return dataRequests[key];
}
function mayRefreshLiveView(){return !document.hidden&&!state.selectedModelId&&!document.getElementById('globalSearchDialog').open}
function paintLiveRefresh(){
 if(!mayRefreshLiveView())return;
 var visible=currentDataKeys().filter(function(k){return liveDirty.has(k)});
 if(!visible.length)return;
 visible.forEach(function(k){liveDirty.delete(k)});render();
}
function refreshLiveViewData(){
 if(liveRefresh)return liveRefresh;
 if(!mayRefreshLiveView())return Promise.resolve();
 var keys=currentDataKeys().filter(function(k){return liveKeys.has(k)&&dataSettled[k]&&Date.now()-liveAttempts[k]>=liveInterval});
 if(!keys.length){paintLiveRefresh();return Promise.resolve()}
 liveRefresh=Promise.all(keys.map(function(k){return requestData(k,true)})).then(function(changed){
  keys.forEach(function(k,i){if(changed[i])liveDirty.add(k)});
  if(changed.some(Boolean)&&state.indexReady){buildGlobalIndex();if(document.getElementById('globalSearchDialog').open)renderGlobalSearch()}
  paintLiveRefresh();
 }).finally(function(){liveRefresh=null});
 return liveRefresh;
}
function dataReadyFor(keys){return keys.every(function(k){return dataSettled[k]})}
function ensureViewData(){
 var keys=currentDataKeys(),signature=keys.join(',');
 if(dataReadyFor(keys)){state.dataReady=true;return Promise.resolve()}
 if(activeViewLoad&&activeViewLoad.signature===signature)return activeViewLoad.promise;
 var task={signature:signature};activeViewLoad=task;
 task.promise=Promise.all(keys.map(requestData)).then(function(){if(activeViewLoad===task)activeViewLoad=null;if(dataReadyFor(currentDataKeys())){state.dataReady=true;render();if(state.selectedModelId)focusModelVersion(true)}});
 return task.promise;
}
function ensureSearchData(){
 if(searchLoad)return searchLoad;
 // Search needs model identities, but not the bulky model-to-board evidence snapshots.
 var keys=['release','selected','aihot','juya','models','topics','appUpdates','practice','tutorials','cases','platforms','contests','prompts','resources','social','ranking','packaging','gap','essays','followed'];
 searchLoad=Promise.all(keys.map(requestData)).then(function(){state.indexReady=true;buildGlobalIndex();if(document.getElementById('globalSearchDialog').open)renderGlobalSearch()});
 return searchLoad;
}
async function loadData(){
 render();await ensureViewData();
 if(location.protocol==='file:'&&currentDataKeys().every(function(k){return state.dataErrors[dataFiles[k][0]]}))throw new Error('本地数据暂不可用');
}

function setView(v,options){
 if(!Object.prototype.hasOwnProperty.call(labels,v))return;
 options=options||{};saveRoute(false);
 if(state.view!==v||options.activeTopic!==undefined){state.query='';document.getElementById('searchInput').value=''}
 state.view=v;state.routeNotice='';state.selectedModelId=null;state.selectedVersionId=null;state.modelDetailReturn=null;state.activeTopic=null;
 Object.keys(options).forEach(function(k){if((routeFields[v]||[]).includes(k)||k==='query')state[k]=k==='socialView'?'brands':options[k]});
 document.getElementById('searchInput').value=state.query;
 setMobileNav(false,true);revealActiveNav();
 window.scrollTo(0,0);saveRoute(true,{scroll:{y:0}});render();window.scrollTo(0,0);
}
var lastCatalogRefresh=-Infinity,catalogIntent=0;
function openModelDetails(fid,vid,checked){
 if(!routeId(fid))return;
 if(vid&&!routeId(vid))vid=null;
 var intent=++catalogIntent,family=state.models.find(function(m){return m.id===fid});
 var versionMissing=Boolean(vid&&(!family||!(family.versions||[]).some(function(v){return v.id===vid})));
 var listed=(state.modelReleases||[]).concat((state.modelReleaseData||{}).verifiedStages||[]).some(function(row){
  return row.modelFamilyId===fid&&(!vid||row.modelVersionId===vid)
 });
 if(dataSettled.models&&listed&&(!family||versionMissing)&&!checked&&(dataRequests.models||Date.now()-lastCatalogRefresh>=liveInterval)){
  var route=location.search;
  if(!dataRequests.models)lastCatalogRefresh=Date.now();
  return requestData('models',true).then(function(changed){
   if(changed&&state.indexReady)buildGlobalIndex();
   if(intent===catalogIntent&&route===location.search)return openModelDetails(fid,vid,true)
  });
 }
 if(dataSettled.models&&!family){
  if(listed){state.routeNotice='上新已显示，模型详情尚未同步。请稍后重试。';render()}
  return
 }
 if(family&&versionMissing)vid=null;
 if(state.selectedModelId===fid&&state.selectedVersionId===(vid||null))return;
 state.routeNotice='';var focus={family:fid,version:vid||null};
 saveRoute(false,{focus:focus});state.modelDetailReturn=fid;state.selectedModelId=fid;state.selectedVersionId=vid||null;
 saveRoute(true,{modelOverlay:true});render();focusModelVersion(true);
}
function focusModelVersion(moveFocus){
 var panel=content.querySelector('.model-detail-panel');if(!panel)return;
 var target=state.selectedVersionId&&Array.from(panel.querySelectorAll('[data-version-id]')).find(function(x){return x.dataset.versionId===state.selectedVersionId});
 if(target){target.scrollIntoView({block:'nearest',behavior:'auto'});if(moveFocus)target.focus({preventScroll:true})}
 else if(moveFocus)panel.focus({preventScroll:true});
}
function closeModelDetails(){
 if(window.history&&window.history.state&&window.history.state.modelOverlay){window.history.back();return}
 var id=state.selectedModelId,vid=state.selectedVersionId;state.routeNotice='';state.selectedModelId=null;state.selectedVersionId=null;state.modelDetailReturn=null;saveRoute(false,{modelOverlay:false});render();
 var trigger=Array.from(content.querySelectorAll('[data-model-open]')).find(function(x){return x.dataset.modelOpen===id&&(!vid||x.dataset.modelVersion===vid)});if(trigger)trigger.focus({preventScroll:true});
}

