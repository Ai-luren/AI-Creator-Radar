function rankSourceOptions(view){
 return view==='video'||view==='image'?[['higgsfield','Higgsfield'],['libtv','LibTV'],['oiioii','OiiOii']]:[];
}
function rankingSourceNav(view, selected){
 var options=rankSourceOptions(view);
 if(!options.length)return '';
 return '<div class="tabs ranking-source-tabs" role="group" aria-label="切换榜单来源">'+options.map(function(x){
  return '<button type="button" class="tab '+(x[0]===selected?'active':'')+'" aria-pressed="'+(x[0]===selected)+'" data-rank-source="'+x[0]+'">'+x[1]+'</button>';
 }).join('')+'</div>';
}
function rankingOtherSourceNav(view,selected){
 if(view!=='video'&&view!=='image')return '';
 return '<div class="rank-other-source" role="group" aria-label="其他评测来源"><span>其他评测</span><button type="button" class="tab '+(selected==='main'?'active':'')+'" aria-pressed="'+(selected==='main')+'" data-rank-source="main">Artificial Analysis</button></div>';
}
function selectRankSource(b){
 var source=b.dataset.rankSource||b.dataset.arenaProvider;
 if(b.dataset.arenaMetric!==undefined){
  state.libMetric=b.dataset.arenaMetric;render();
  var ctl=content.querySelector('[data-arena-metric][aria-pressed="true"]');if(ctl)ctl.focus({preventScroll:true});return;
 }
 if(b.dataset.arenaIndex!==undefined){
  var index=Number(b.dataset.arenaIndex);
  if(!Number.isInteger(index)||!((state.arenaBoards||{})[source]||[])[index])return;
  state.arenaChoice=state.arenaChoice||{};state.arenaChoice[source]=index;render();
  var tab=content.querySelector('[data-arena-index="'+index+'"]');if(tab)tab.focus({preventScroll:true});
  return;
 }
 if((source!=='main'&&!rankSourceOptions(state.rankTab).some(function(r){return r[0]===source}))||state.rankSource===source)return;
 saveRoute(false);state.rankSource=source;saveRoute(true);render();
 var current=content.querySelector('[data-rank-source="'+source+'"]');if(current)current.focus({preventScroll:true});
}
// Verified public snapshot; ranks and score scales belong to the original Arena.
function creatorArenaReferences(view,selected){
 selected=selected||'higgsfield';
 var imageRows=[[1,'Seedream 5.5','1055±15','58.0%'],[2,'Nano Banana 3','1051±18','57.5%'],[3,'Seedream 5.0 Pro','1015±17','53.5%'],[4,'Nano Banana 2.1','1005±18','51.4%'],[5,'GPT Image 2.6 Sunburst','983±15','49.7%']];
 function arenaTop(rows,label){return '<div class="rank-table-wrap" role="region" tabindex="0" aria-label="'+label+'"><table class="rank-table rank-table-curated"><thead><tr><th scope="col">原榜</th><th scope="col">模型</th><th scope="col">分数</th><th scope="col">胜率</th></tr></thead><tbody>'+rows.map(function(r){return '<tr><td>#'+r[0]+'</td><td>'+esc(r[1])+'</td><td>'+r[2]+'</td><td>'+r[3]+'</td></tr>'}).join('')+'</tbody></table></div>'}
 if(view==='image'&&selected!=='higgsfield'){
  var imageProvider=selected==='libtv'?'LibTV':'OiiOii',imageUrl=selected==='libtv'?'https://www.libtv.com/arena':'https://www.oiioii.tv/arena';
  return '<section id="rank-'+selected+'" class="rank-board-nav creator-arena-references"><h2>'+imageProvider+' Arena · 图片</h2><p>截至 2026-12-18，未找到可核实的官方图片榜快照。本站不展示未经核实的分数或排名。</p><p><a href="'+imageUrl+'" target="_blank" rel="noopener noreferrer">看实时官方原榜 ↗</a></p></section>';
 }
 if(view==='image')return '<section id="rank-higgsfield" class="rank-board-nav creator-arena-references" aria-label="图像竞技场原榜"><h2>Higgsfield Arena · 图片</h2><p>2026-12-16 官方图像总榜快照 · 43,413 票（图片榜）</p><p><a href="https://higgsfield.ai/arena?board=image" target="_blank" rel="noopener noreferrer">看实时官方原榜 ↗</a></p>'+arenaTop(imageRows,'Higgsfield 图片原榜快照')+'</section>';
 // Higgsfield video Overall, official 2026-12-18 source snapshot.
 var brand={higgsfield:'Higgsfield',libtv:'LibTV',oiioii:'OiiOii'}[selected];
 if(!brand||view!=='video')return '';
 var boards=(state.arenaBoards||{})[selected]||[],index=(state.arenaChoice||{})[selected]||0;
 var current=boards[index]||boards[0],rootUrl={higgsfield:'https://higgsfield.ai/arena',oiioii:'https://www.oiioii.tv/arena',libtv:'https://www.libtv.com/arena'}[selected];
 var start='<section id="rank-'+selected+'" class="rank-board-nav creator-arena-references"><h2>'+brand+' Arena · 视频</h2>';
 if(!current)return start+'<p>暂无可读取的榜单快照。<a href="'+rootUrl+'">查看原榜 ↗</a></p></section>';
 var nav=boards.map(function(board,i){
  return '<button type="button" class="tab '+(current===board?'active':'')+'" data-arena-provider="'+selected+'" data-arena-index="'+i+'" aria-pressed="'+(current===board)+'">'+esc(board.name)+'</button>';
 }).join('');
 var metrics='',dims=current.dimensions;
 if(selected==='libtv'&&dims){
  var chosen=Object.keys(dims).includes(state.libMetric)?state.libMetric:'综合排行';
  metrics='<div class="tabs" role="group" aria-label="能力分项榜" style="flex-wrap:wrap">'+['综合排行'].concat(Object.keys(dims)).map(function(name){
   return '<button type="button" class="tab '+(name===chosen?'active':'')+'" aria-pressed="'+(name===chosen)+'" data-arena-metric="'+esc(name)+'">'+esc(name)+'</button>';
  }).join('')+'</div>';
  if(chosen!=='综合排行'){
   var data=dims[chosen];
   current=Object.assign({},current,{name:current.name+' · '+chosen,cols:['#','模型',chosen+'得分'],rows:data.slice(1)});
  }
 }
 var link=creatorOriginalUrl(current.url)||rootUrl;
 var meta='<p>'+esc(current.date)+' · '+esc(current.name)+' · '+current.rows.length+' 条 · <a href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">查看官方原榜 ↗</a></p>';
 var table='<div class="rank-table-wrap" role="region" tabindex="0" aria-label="'+esc(current.name)+'" style="overflow-x:auto"><table class="rank-table" style="width:max-content;min-width:100%;white-space:nowrap"><thead><tr>'+current.cols.map(function(v){return '<th scope="col">'+esc(v)+'</th>'}).join('')+'</tr></thead><tbody>'+current.rows.map(function(row){
  return '<tr>'+row.map(function(v){return '<td>'+esc(String(v))+'</td>'}).join('')+'</tr>';
 }).join('')+'</tbody></table></div>';
 var note=selected==='higgsfield'?'<p id="rank-blind">— 表示原榜未列名次。<a href="?view=models&amp;category=video&amp;model=muse-video&amp;version=muse-video-2">Black Swan 已揭晓 · Muse Video 2 ↗</a></p>':'';
 if(selected==='oiioii')note='<a href="'+rootUrl+'">竞技场首页 ↗</a>';
 return start+'<div class="tabs" style="flex-wrap:wrap" role="group" aria-label="视频分项榜">'+nav+'</div>'+metrics+meta+table+note+'</section>';
}
function unifiedRankingsPage(){
 var view=RANKING_VIEWS.some(function(x){return x[0]===state.rankTab})?state.rankTab:'image';state.rankTab=view;
 var rankParent=['music','tts','audio-other'].includes(view)?'music':view,views=[['image','图片'],['video','视频'],['coding','大语言模型'],['music','音频']].map(function(x){return '<button class="tab '+(rankParent===x[0]?'active':'')+'" aria-pressed="'+(rankParent===x[0])+'" data-rank-view="'+x[0]+'">'+x[1]+'</button>'}).join(''),rankSub=rankParent==='music'?'<div class="tabs audio-sub-tabs" role="group" aria-label="音频评测任务">'+[['music','音乐生成'],['tts','语音合成'],['audio-other','其他音频任务']].map(function(x){return '<button class="tab '+(view===x[0]?'active':'')+'" aria-pressed="'+(view===x[0])+'" data-rank-view="'+x[0]+'">'+x[1]+'</button>'}).join('')+'</div>':view==='coding'?'<p class="page-desc">当前收录：编程能力原榜，不代表通用语言模型综合能力。</p>':'';
 // Keep old deep links readable while all new navigation uses the three provider tabs.
 var fragment=typeof window==='undefined'?'':String(window.location.hash||'');
 var requested=state.rankSource||({'#rank-blind':'higgsfield','#rank-higgsfield':'higgsfield','#rank-libtv':'libtv','#rank-oiioii':'oiioii','#rank-main-source':'main'})[fragment];
 var arenaView=view==='video'||view==='image';
 var selected=arenaView?(requested==='main'?'main':rankSourceOptions(view).some(function(x){return x[0]===requested})?requested:'higgsfield'):'main';
 var category=(state.unifiedRankings.categories||[]).find(function(x){return x.id===view}),videoTasks=[['text-to-video-audio','有声文生视频'],['image-to-video-audio','有声图生视频']],primaryBoards=category&&category.primaryLeaderboards;
 if(view==='video'&&videoTasks.some(function(x){return x[0]===state.rankVideoTask})===false)state.rankVideoTask='text-to-video-audio';
 var taskTabs=view==='video'?'<div class="tabs ranking-task-tabs" aria-label="有声视频任务">'+videoTasks.map(function(x){return '<button class="tab '+(state.rankVideoTask===x[0]?'active':'')+'" aria-pressed="'+(state.rankVideoTask===x[0])+'" data-rank-video-task="'+x[0]+'">'+x[1]+'</button>'}).join('')+'</div>':'';
 var nav=rankingSourceNav(view,selected),otherNav=rankingOtherSourceNav(view,selected),subtitle=arenaView&&selected!=='main'?'各家竞技场原榜':'其他能力评测参考';
 var principle=selected==='main'?'<strong>Artificial Analysis 独立评测</strong><p>保留第三方评测原始口径，不与各平台竞技场分数合并。</p>':'<strong>保留各平台原榜，不混合分数</strong><p>各平台评分口径、样本和名次独立；本站快照标明日期，实时数据以官方原榜为准。</p>';
 var head=pageHead('模型榜单',subtitle,'本站只展示可核实快照；实时分数请看平台原榜')+
  nav+
  '<div class="tabs ranking-view-tabs">'+views+'</div>'+otherNav+rankSub+
  '<div class="rank-board-nav rank-principles">'+principle+'</div>';
 if(arenaView&&selected!=='main')return head+creatorArenaReferences(view,selected);
 if(!category)return head+empty(view==='audio-other'?'暂无可核验的语音识别、实时交互及综合音频原榜；不混用音乐或语音合成分数。':'榜单数据尚未生成。运行 scripts/build_unified_rankings.py 更新。');
 function renderBoard(primary){
 if(!primary)return empty('这个类别尚无经过来源确认的原榜快照。');
 var rows=primary.rows||[],displayRows=rows.slice(0,10).filter(function(row){return matches([row.name,row.provider].join(' '))});
 var rankLabel=function(row){var value='原榜 #'+row.rank;if(row.rankRange&&row.rankRange.length===2&&(row.rankRange[0]!==row.rank||row.rankRange[1]!==row.rank))value+=' · 名次范围 #'+row.rankRange[0]+'–#'+row.rankRange[1];return value};
 var maxScore=Math.max(0,...rows.slice(0,10).map(function(r){return r.score!=null&&Number.isFinite(Number(r.score))?Number(r.score):0}));
 var body=displayRows.map(function(row){
  var score=Number(row.score),scoreText=row.score!==null&&row.score!==undefined&&Number.isFinite(score)?(primary.scoreLabel==='Arena Rating'?score.toFixed(1):String(Math.round(score))):'—';
   var count=row.sampleCount!==null&&row.sampleCount!==undefined?Number(row.sampleCount).toLocaleString('en-US'):'—';
  var linked=!!(row.modelFamilyId&&row.modelVersionId),original=row.url&&safeUrl(row.url)!=='#'?safeUrl(row.url):'',name=linked?'<button type="button" class="text-link rank-model-link" data-model-open="'+esc(row.modelFamilyId)+'" data-model-version="'+esc(row.modelVersionId)+'">'+esc(row.name)+'</button>':original?'<a class="rank-external-name" href="'+original+'" target="_blank" rel="noopener noreferrer">'+esc(row.name)+'</a>':esc(row.name);var provider='<span class="rank-provider-name">'+esc(rankProviderLabel(row.provider))+(row.releasedAt?' · '+esc(row.releasedAt):'')+'</span>'+(original?(linked?'<a class="rank-original-link" href="'+original+'" target="_blank" rel="noopener noreferrer" aria-label="打开原榜">'+icon('external')+'</a>':'<span class="rank-provider-external" aria-hidden="true">'+icon('external')+'</span>'):'');
  return '<tr><td><strong>#'+esc(row.rank)+'</strong></td><td class="rank-model">'+name+'<small class="rank-provider">'+provider+'</small></td><td><strong>'+esc(scoreText)+'</strong>'+((row.score!=null&&Number.isFinite(score)&&score>=0&&maxScore>0)?'<span class="rank-score-track" aria-hidden="true"><i style="width:'+Math.min(100,score/maxScore*100)+'%"></i></span>':'')+'</td><td>'+esc(count)+'</td></tr>'
 }).join('');
 var sourceDate=primary.snapshotDate?'数据快照 '+esc(primary.snapshotDate.slice(0,10)):'数据快照时间未记录';
 var checked=primary.checkedAt?' · 来源核对 '+esc(primary.checkedAt):'';
 var sourceLink='<a href="'+safeUrl(primary.sourceUrl)+'" target="_blank" rel="noopener noreferrer">打开 '+esc(primary.sourceName)+' 原榜 ↗</a>';
 var excluded=primary.excluded||[];
 var excludedHtml=excluded.length?'<div class="rank-board-nav"><h3>主榜筛选记录（'+excluded.length+' 项）</h3><p>筛选只改变本项目是否把一个来源条目作为基础模型主榜候选，不篡改原榜分数或名次。</p>'+excluded.map(function(x){var origin=x.task?esc(x.task)+' · ':'';return '<p><strong>'+origin+'原榜 #'+esc(x.rank)+' · '+esc(x.name)+'</strong> · '+esc(x.reason)+'</p>'}).join('')+'</div>':'';
 var method=function(){return '<details class="rank-board-nav"><summary>口径、区间与筛选</summary><p><strong>'+esc(primary.sourceName)+'</strong> · '+esc(primary.evaluationVersion||'原榜版本未标注')+' · '+esc(primary.snapshotPublisher||'来源快照')+' · '+sourceDate+checked+'</p><p>'+esc(primary.methodNote||category.description||'')+'</p><p>95% CI 是分数区间；AA 的名次范围也反映不确定性。若相邻模型区间重叠，不能把一位之差解释成稳定的能力差距。比较次数/样本量不是独立评审者人数。</p><p>'+sourceLink+' · <a href="./ranking-rules.html" target="_blank" rel="noopener noreferrer">本榜规则说明 ↗</a></p>'+rankEvidence+excludedHtml+'</details>'};
 var rankEvidence='<div class="rank-board-nav"><h3>原榜分数区间与名次范围</h3><ul>'+displayRows.map(function(row){return '<li>'+esc(row.name)+' · '+esc(rankLabel(row))+' · '+(row.ciLow!=null&&row.ciHigh!=null?'95% CI '+esc(row.ciLow)+'–'+esc(row.ciHigh):'来源未提供区间')+'</li>'}).join('')+'</ul></div>';
 var scope=primary.snapshotScope?' · '+esc(primary.snapshotScope):'';
 var meta='<div class="rank-board-nav"><strong>'+esc(primary.sourceName)+' · 主榜合资格候选前 10</strong><p>'+esc(primary.snapshotPublisher||'')+' · '+sourceDate+checked+scope+' · 显示 '+displayRows.length+' / '+rows.length+' 个合资格候选</p>'+method()+'</div>';
 var table=displayRows.length?'<div class="rank-snapshot"><div class="rank-snapshot-meta"><span>'+esc(primary.sourceName)+' · '+esc(primary.evaluationVersion||'原榜版本待核实')+'</span><span>'+sourceDate+'</span></div><p class="table-scroll-hint">横向滑动查看原榜分数与样本量。</p><div class="rank-table-wrap" role="region" tabindex="0" aria-label="原榜表格，可横向滚动"><table class="rank-table rank-table-curated"><thead><tr><th scope="col">原榜</th><th scope="col">模型 / 厂商</th><th scope="col">'+esc(primary.scoreLabel||'原榜分数')+'</th><th scope="col">'+esc(primary.sampleLabel||'样本量')+'</th></tr></thead><tbody>'+body+'</tbody></table></div><div class="rank-pagination"><span>最多显示前 10 个合资格候选；保留来源原榜名次，不把过滤后的顺序重新标成官方名次。</span></div></div>':empty(state.query?'没有匹配的主榜候选；可清除当前页面筛选。':'当前来源没有可显示的榜单记录。');
 var foot='<div class="footer"><span>跨来源试算仅保留在审计数据中，尚未通过可比性验证，不作为主榜名次。</span><span>'+sourceLink+'</span></div>';
 return table+meta+foot
 }
 if(view==='video')return head+'<section id="rank-main-source" aria-label="Artificial Analysis">'+taskTabs+'<div class="rank-video-dual">'+videoTasks.map(function(task){return '<section class="rank-task-panel'+(state.rankVideoTask===task[0]?' rank-task-selected':'')+'" aria-label="'+esc(task[1])+'"><h2 class="rank-task-heading">'+esc(task[1])+'</h2>'+renderBoard(primaryBoards&&primaryBoards[task[0]])+'</section>'}).join('')+'</div></section>';
 if(view==='image')return head+'<section id="rank-main-source" aria-label="Artificial Analysis 图像评测">'+renderBoard(category.primaryLeaderboard)+'</section>';
 return head+renderBoard(category.primaryLeaderboard)
}
function rankingsPage(){return unifiedRankingsPage()}
