
var RANKING_VIEWS=[['video','视频'],['image','图像'],['coding','编程'],['music','音乐生成'],['tts','语音合成'],['audio-other','综合音频']];
var rankingRendererState='';
function loadRankingRenderer(){
 if(rankingRendererState)return;
 rankingRendererState='loading';
 var script=document.createElement('script');
 script.src='radar-rankings.js';
 script.onload=function(){rankingRendererState=typeof rankingsPage==='function'?'ready':'error';if(state.view==='rankings')render()};
 script.onerror=function(){rankingRendererState='error';script.remove();if(state.view==='rankings')render()};
 document.head.appendChild(script);
}
function render(){
 var previousTable=content.querySelector('.model-table-wrap'),tableScroll=previousTable?{top:previousTable.scrollTop,left:previousTable.scrollLeft}:null;
 document.querySelectorAll('#sidebar [data-view]').forEach(function(b){var active=b.dataset.view===state.view;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 document.getElementById('crumbTitle').textContent=labels[state.view]||'今日概览';
 state.dataReady=dataReadyFor(currentDataKeys());if(!state.dataReady){content.innerHTML='<div class="empty" role="status">正在加载'+esc(labels[state.view])+'…</div>';ensureViewData();return}
 if(state.view==='rankings'&&typeof rankingsPage!=='function'){
  content.innerHTML='<div class="empty" role="status">'+(rankingRendererState==='error'?'能力榜单加载失败，请刷新重试。':'正在加载能力榜单…')+'</div>';
  loadRankingRenderer();return;
 }
 if(state.view==='brief')content.innerHTML=briefPage();else if(state.view==='follow')content.innerHTML=competitorFollowPage();
 else if(state.view==='fresh')content.innerHTML=modelFollowPage();
 else if(state.view==='overview')content.innerHTML=overviewPage();
 else if(state.view==='today')content.innerHTML=timelinePage();
 else if(state.view==='models')content.innerHTML=modelPage();
 else if(state.view==='practice')content.innerHTML=modelPracticePage();
 else if(state.view==='rankings')content.innerHTML=rankingsPage();
 else if(state.view==='feeds')content.innerHTML=feedsPage();
 else if(state.view==='topics')content.innerHTML=topicsPage();
 else if(state.view==='social')content.innerHTML=socialPage();
 else if(state.view==='platforms')content.innerHTML=platformsPage();
 else if(state.view==='opportunities')content.innerHTML=opportunitiesPage();
 else if(state.view==='prompts')content.innerHTML=promptsPage();
 else content.innerHTML=overviewPage();
 if(state.view!=='overview'||state.selectedModelId){
  var failed=currentDataKeys().map(function(k){return dataFiles[k][0]}).filter(function(n){return state.dataErrors[n]});if(failed.length)content.insertAdjacentHTML('afterbegin','<p class="overview-notice" role="status">部分数据未加载：'+esc(failed.join('、'))+'。当前结果可能不完整，请刷新重试。</p>');
 }
 if(state.selectedModelId){
  var selectedModel=state.models.find(function(m){return m.id===state.selectedModelId});
  if(selectedModel){if(state.selectedVersionId&&!(selectedModel.versions||[]).some(function(v){return v.id===state.selectedVersionId})){state.selectedVersionId=null;state.routeNotice='链接中的具体型号不存在，已显示对应家族。'}content.insertAdjacentHTML('beforeend',modelDetails(selectedModel));focusModelVersion(false)}
  else {state.routeNotice='链接中的模型不存在或目录未加载。';state.selectedModelId=null;state.selectedVersionId=null}
 }
 if(state.routeNotice)content.insertAdjacentHTML('afterbegin','<p class="overview-notice" role="status">'+esc(state.routeNotice)+'</p>');
 if(routeScroll){restoreScroll(routeScroll);routeScroll=null}else if(tableScroll&&state.view==='models'){var nextTable=content.querySelector('.model-table-wrap');if(nextTable){nextTable.scrollTop=tableScroll.top;nextTable.scrollLeft=tableScroll.left}}
 if(routeFocus&&!state.selectedModelId){var focus=routeFocus,trigger=Array.from(content.querySelectorAll('[data-model-open]')).find(function(x){return x.dataset.modelOpen===focus.family&&(!focus.version||x.dataset.modelVersion===focus.version)});if(trigger)trigger.focus({preventScroll:true});routeFocus=null}
 saveRoute(false);
}

content.addEventListener('click',function(e){
 var strength=e.target.closest('[data-strength]');
 if(strength){
  state.strengthFilter=strength.dataset.strength;
  var top=strength.getBoundingClientRect().top;
  render();
  var active=content.querySelector('.strength-filters [aria-pressed="true"]');
  if(active){active.focus({preventScroll:true});window.scrollBy(0,active.getBoundingClientRect().top-top)}
  return;
 }
 var close=e.target.closest('[data-model-close]');if(close){closeModelDetails();return}
 var open=e.target.closest('[data-model-open]');if(open){openModelDetails(open.dataset.modelOpen,open.dataset.modelVersion);return}
 var groupToggle=e.target.closest('[data-model-group]');if(groupToggle){var key=groupToggle.dataset.modelGroup,expanded=groupToggle.getAttribute('aria-expanded')==='true';if(expanded)closedModelGroups.add(key);else closedModelGroups.delete(key);var next=groupToggle.closest('tr').nextElementSibling;while(next&&next.classList.contains('model-family-row')){next.hidden=expanded;next=next.nextElementSibling}groupToggle.setAttribute('aria-expanded',String(!expanded));var all=content.querySelector('[data-model-groups]');if(all)all.textContent=Array.from(content.querySelectorAll('[data-model-group]')).every(function(x){return x.getAttribute('aria-expanded')==='false'})?'全部展开':'全部收起';return}
 var groupMode=e.target.closest('[data-model-grouping]');if(groupMode){state.modelGrouping=groupMode.dataset.modelGrouping;render();return}
 var groupAll=e.target.closest('[data-model-groups]');if(groupAll){var buttons=Array.from(content.querySelectorAll('[data-model-group]')),expand=buttons.every(function(x){return x.getAttribute('aria-expanded')==='false'});buttons.forEach(function(x){if(expand)closedModelGroups.delete(x.dataset.modelGroup);else closedModelGroups.add(x.dataset.modelGroup);var next=x.closest('tr').nextElementSibling;while(next&&next.classList.contains('model-family-row')){next.hidden=!expand;next=next.nextElementSibling}x.setAttribute('aria-expanded',String(expand))});groupAll.textContent=expand?'全部收起':'全部展开';return}
 var topicAll=e.target.closest('[data-topic-events]');if(topicAll){Array.from(content.querySelectorAll('.topic-event-disclosure')).forEach(function(d){d.open=topicAll.dataset.topicEvents==='expand'});return}
 var b=e.target.closest('[data-view]');if(b){var options={};if(b.dataset.practiceFilms){options.modelPracticeType='launch';options.practiceCategory=b.dataset.practiceFilms;options.query=''}if(b.dataset.briefingTarget){options.briefingTab=b.dataset.briefingTarget;options.briefingCategory='all'}if(b.dataset.rankTarget){options.rankTab=b.dataset.rankTarget;options.query=''}if(b.dataset.releaseTarget)options.releaseCategory=b.dataset.releaseTarget;if(b.dataset.releaseModeTarget)options.releaseMode=b.dataset.releaseModeTarget;if(b.dataset.releaseWindowTarget)options.releaseWindow=b.dataset.releaseWindowTarget;setView(b.dataset.view,options);return}
 b=e.target.closest('[data-opportunity-tab],[data-opportunity-region],[data-opportunity-category],[data-opportunity-status],[data-program-kind]');if(b){[['opportunityTab','opportunityTab'],['opportunityRegion','opportunityRegion'],['opportunityCategory','opportunityCategory'],['opportunityStatus','opportunityStatus'],['programKind','programKind']].forEach(function(pair){if(b.dataset[pair[0]])state[pair[1]]=b.dataset[pair[0]]});render();return}
 if(copyResearchOrTemplate(e.target))return;
 b=e.target.closest('[data-practice-category]');if(b){state.practiceCategory=b.dataset.practiceCategory;if(['method','terms','creators'].includes(state.modelPracticeType))state.modelPracticeType='all';render();return}
 b=e.target.closest('[data-practice-type]');if(b){state.modelPracticeType=b.dataset.practiceType;render();return}

 b=e.target.closest('[data-brief-day]');if(b){state.briefDay=b.dataset.briefDay;render();return}
 b=e.target.closest('[data-follow]');if(b){state.followBrand=b.dataset.follow;render();return}
 b=e.target.closest('[data-follow-by]');if(b){state.followBy=b.dataset.followBy;render();return}
 b=e.target.closest('[data-release-mode]');if(b){state.releaseMode=b.dataset.releaseMode;render();return}
 b=e.target.closest('[data-release-sort]');if(b){state.releaseSort=b.dataset.releaseSort;render();return}
 b=e.target.closest('[data-release-cat]');if(b){state.releaseCategory=b.dataset.releaseCat;render();return}
 b=e.target.closest('[data-model-cat]');if(b){state.modelCategory=b.dataset.modelCat;render();return}

 b=e.target.closest('[data-region]');if(b){state.regionFilter=b.dataset.region;render();return}
 b=e.target.closest('[data-access]');if(b){state.accessFilter=b.dataset.access;render();return}
 b=e.target.closest('[data-rank-source],[data-arena-index],[data-arena-metric]');if(b){selectRankSource(b);return}
 b=e.target.closest('[data-rank-view]');if(b){state.rankTab=b.dataset.rankView;render();return}
 b=e.target.closest('[data-rank-video-task]');if(b){state.rankVideoTask=b.dataset.rankVideoTask;render();return}

 b=e.target.closest('[data-briefing-category]');if(b){state.briefingCategory=b.dataset.briefingCategory;render();return}
 b=e.target.closest('[data-creator-brand]');if(b){selectCreatorBrand(b);return}
 b=e.target.closest('[data-creator-refresh]');if(b){refreshCreatorIntel();return}
 b=e.target.closest('[data-creator-story]');if(b){refreshCreatorStory(b.dataset.creatorStory);return}
 b=e.target.closest('[data-juya-issue]');if(b){state.juyaIssue=b.dataset.juyaIssue;render();return}
 b=e.target.closest('[data-briefing]');if(b){state.briefingTab=b.dataset.briefing;creatorBrand='';render();return}
 b=e.target.closest('.topic-index-nav a');if(b){var target=document.querySelector(b.getAttribute('href'));if(target){e.preventDefault();window.history.replaceState(window.history.state,'',routeQuery()+b.getAttribute('href'));target.scrollIntoView({behavior:'auto',block:'start'})}return}
 b=e.target.closest('[data-topic-cat]');if(b){state.topicCategory=b.dataset.topicCat;render();return}
 b=e.target.closest('[data-topic]');if(b){setView('topics',{activeTopic:b.dataset.topic,topicYear:'all',topicReview:'all',topicCategory:'all'});return}
 b=e.target.closest('[data-topic-back]');if(b){setView('topics',{activeTopic:null});return}
 b=e.target.closest('[data-platform-favorite]');if(b){try{var saved=platformFavorites(),id=b.dataset.platformFavorite;localStorage.setItem('radar.platform-favorites-v1',JSON.stringify(saved.includes(id)?saved.filter(function(x){return x!==id}):saved.concat(id)));render()}catch(e){b.title='浏览器存储不可用，未保存'}return}
 b=e.target.closest('[data-platform-cat]');if(b){state.platformCategory=b.dataset.platformCat;render();return}
 var socialDetail=e.target.closest('[data-social-detail]');if(socialDetail){var detail=document.getElementById(socialDetail.dataset.socialDetail);if(detail){detail.hidden=!detail.hidden;socialDetail.setAttribute('aria-expanded',String(!detail.hidden))}return}
 var socialPageButton=e.target.closest('[data-social-page]');if(socialPageButton){state.socialPageIndex=(state.socialPageIndex||0)+Number(socialPageButton.dataset.socialPage);render();return}
 b=e.target.closest('[data-social-category]');if(b){state.socialCategory=b.dataset.socialCategory;state.socialPageIndex=0;render();return}
});
document.addEventListener('keydown',function(e){if((e.metaKey||e.ctrlKey)&&String(e.key).toLowerCase()==='k'){e.preventDefault();openGlobalSearch();return}if(document.getElementById('globalSearchDialog').open)return;var panel=content.querySelector('.model-detail-panel');if(!panel)return;if(e.key==='Escape'){closeModelDetails();return}if(e.key==='Tab'){var focusable=Array.from(panel.querySelectorAll('a[href],button:not([disabled]),[tabindex="0"]')).filter(function(x){return x.offsetParent!==null});if(!focusable.length)return;var first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}else if(!panel.contains(document.activeElement)){e.preventDefault();(e.shiftKey?last:first).focus()}}});
content.addEventListener('change',function(e){var matrix=e.target.closest('[data-matrix-focus]');if(matrix){competitorMatrixFocus=matrix.value;render();return}var opportunity=e.target.closest('[data-opportunity-select]');if(opportunity){var key=opportunity.dataset.opportunitySelect;if(['opportunityRegion','opportunityCategory','opportunityStatus','programKind'].includes(key)){state[key]=opportunity.value;render()}return}var socialSort=e.target.closest('[data-social-sort]');if(socialSort){state.socialSort=socialSort.value;state.socialPageIndex=0;render();return}var progress=e.target.closest('[data-creator-progress]');if(progress){try{var saved=creatorProgress();saved[progress.dataset.creatorProgress]=progress.value;localStorage.setItem('radar-creator-progress-v1',JSON.stringify(saved));progress.removeAttribute('aria-invalid')}catch(err){progress.setAttribute('aria-invalid','true');progress.insertAdjacentHTML('afterend','<span class="creator-note" role="status">本地存储不可用，未保存。</span>')}return}var select=e.target.closest('[data-release-sort-select]');if(select){state.releaseSort=select.value;render();return}select=e.target.closest('[data-release-category-select]');if(select){state.releaseCategory=select.value;render();return}select=e.target.closest('[data-release-window]');if(select){state.releaseWindow=select.value;render();return}select=e.target.closest('[data-model-filter]');if(select){var filterKey=select.dataset.modelFilter;if(['regionFilter','accessFilter'].includes(filterKey)){state[filterKey]=select.value;render()}return}select=e.target.closest('[data-model-sort]');if(select){state.modelSort=select.value;render();return}select=e.target.closest('[data-social-platform-filter]');if(select){state.socialRegion=select.value;state.socialPageIndex=0;render();return}select=e.target.closest('[data-topic-year]');if(select){state.topicYear=select.value;render();return}select=e.target.closest('[data-topic-category]');if(select){state.topicCategory=select.value;render();return}});
document.querySelectorAll('#sidebar [data-view]').forEach(function(b){b.addEventListener('click',function(){setView(b.dataset.view);revealActiveNav()})});
var localFilterTimer;document.getElementById('searchInput').addEventListener('input',function(e){state.query=e.target.value;if(state.view==='social')state.socialPageIndex=0;clearTimeout(localFilterTimer);localFilterTimer=setTimeout(function(){render()},90)});
bindGlobalSearchEvents();
if(window.addEventListener){var scrollSaveTimer;function scheduleScrollSave(){clearTimeout(scrollSaveTimer);var url=window.location.search;scrollSaveTimer=setTimeout(function(){if(url===window.location.search)saveRoute(false)},120)}window.addEventListener('popstate',function(e){clearTimeout(scrollSaveTimer);restoreNavigation(e.state)});window.addEventListener('scroll',scheduleScrollSave,{passive:true});content.addEventListener('scroll',function(e){if(e.target.matches&&e.target.matches('.model-table-wrap'))scheduleScrollSave()},{capture:true,passive:true});window.addEventListener('pagehide',function(){clearTimeout(scrollSaveTimer);saveRoute(false)});}
var desktopNavCompact=false,navGroupClosed={};
function loadNavPreference(){
 try{desktopNavCompact=localStorage.getItem('radar.nav.compact')==='1';var saved=JSON.parse(localStorage.getItem('radar.nav.groups')||'{}');['daily','research','resources'].forEach(function(k){navGroupClosed[k]=saved&&saved[k]===true})}catch(e){}
}
function applyNavPreference(){
 if(!mobileNavMedia)return;
 var compact=desktopNavCompact&&!mobileNavMedia.matches,toggle=document.getElementById('desktopNavToggle');
 document.documentElement.classList.toggle('nav-compact',compact);
 toggle.setAttribute('aria-expanded',String(!compact));toggle.setAttribute('aria-label',compact?'展开侧边栏':'收起侧边栏');toggle.title=compact?'展开侧边栏':'收起侧边栏';
 document.querySelectorAll('[data-nav-group]').forEach(function(g){var k=g.dataset.navGroup,closed=!compact&&!!navGroupClosed[k];g.classList.toggle('group-closed',closed);g.querySelector('[data-nav-group-toggle]').setAttribute('aria-expanded',String(!closed))});
}
function saveNavPreference(){try{localStorage.setItem('radar.nav.compact',desktopNavCompact?'1':'0');localStorage.setItem('radar.nav.groups',JSON.stringify(navGroupClosed))}catch(e){}}
function revealActiveNav(){if(!mobileNavMedia)return;var active=document.querySelector('#sidebar [data-view="'+state.view+'"]'),g=active&&active.closest('[data-nav-group]');if(g&&navGroupClosed[g.dataset.navGroup]){navGroupClosed[g.dataset.navGroup]=false;saveNavPreference();applyNavPreference()}}
var mobileNavOpen=false;
var mobileNavMedia=typeof window.matchMedia==='function'?window.matchMedia('(max-width:760px)'):null;
function setMobileNav(open,restore){
 if(!mobileNavMedia)return;
 var wasOpen=mobileNavOpen,sidebar=document.getElementById('sidebar'),toggle=document.getElementById('mobileMenu'),backdrop=document.getElementById('navBackdrop');
 mobileNavOpen=Boolean(open&&mobileNavMedia.matches);
 sidebar.classList.toggle('open',mobileNavOpen);
 toggle.setAttribute('aria-expanded',String(mobileNavOpen));
 toggle.setAttribute('aria-label',mobileNavOpen?'关闭导航':'打开导航');
 backdrop.hidden=!mobileNavOpen;
 document.body.classList.toggle('nav-open',mobileNavOpen);
 document.querySelector('main').inert=mobileNavOpen;
 sidebar.inert=mobileNavMedia.matches&&!mobileNavOpen;
 if(mobileNavOpen){

  var close=document.getElementById('mobileNavClose');close.getBoundingClientRect();close.focus({preventScroll:true});
  if(document.activeElement!==close)window.requestAnimationFrame(function(){if(mobileNavOpen)close.focus({preventScroll:true})});
 }else if(wasOpen&&restore&&mobileNavMedia.matches){
  toggle.getBoundingClientRect();toggle.focus({preventScroll:true});
  if(document.activeElement!==toggle)window.requestAnimationFrame(function(){if(!mobileNavOpen&&mobileNavMedia.matches)toggle.focus({preventScroll:true})});
 }
}
document.getElementById('desktopNavToggle').addEventListener('click',function(){desktopNavCompact=!desktopNavCompact;saveNavPreference();applyNavPreference()});
document.querySelectorAll('[data-nav-group-toggle]').forEach(function(b){b.addEventListener('click',function(){var k=b.dataset.navGroupToggle;navGroupClosed[k]=!navGroupClosed[k];saveNavPreference();applyNavPreference()})});
document.getElementById('mobileMenu').addEventListener('click',function(){setMobileNav(!mobileNavOpen,true)});
document.getElementById('mobileNavClose').addEventListener('click',function(){setMobileNav(false,true)});
document.getElementById('navBackdrop').addEventListener('click',function(){setMobileNav(false,true)});
document.addEventListener('keydown',function(e){
 if(!mobileNavOpen)return;
 if(e.key==='Escape'){e.preventDefault();setMobileNav(false,true);return}
 if(e.key!=='Tab')return;
 var controls=Array.from(document.getElementById('sidebar').querySelectorAll('button:not([disabled])')).filter(function(x){return x.getClientRects().length>0});
 if(!controls.length)return;var first=controls[0],last=controls[controls.length-1],active=document.activeElement;
 if(e.shiftKey&&(active===first||!controls.includes(active))){e.preventDefault();last.focus()}
 else if(!e.shiftKey&&(active===last||!controls.includes(active))){e.preventDefault();first.focus()}
});
if(mobileNavMedia){loadNavPreference();applyNavPreference();revealActiveNav();setMobileNav(false,false);var navViewportChange=function(){setMobileNav(false,false);applyNavPreference();revealActiveNav()};if(mobileNavMedia.addEventListener)mobileNavMedia.addEventListener('change',navViewportChange);else mobileNavMedia.addListener(navViewportChange)}
