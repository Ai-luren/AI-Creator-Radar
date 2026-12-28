function rankSourceOptions(view){
 var a=[['higgsfield','Higgsfield'],['main','Artificial Analysis']];
 if(view==='video')return a.concat([['libtv','LibTV'],['oiioii','OiiOii'],['tapnow','TapNow']]);
 if(view==='image')return a.concat([['libtv','LibTV'],['oiioii','OiiOii'],['tapnow','TapNow']].filter(function(x){return ((state.arenaBoards||{})[x[0]+'_image']||[]).length}));// shown once the platform has an image board
 return view==='coding'&&((state.arenaBoards||{}).higgsfield_llm||[]).length?[['higgsfield','Higgsfield 代码生视频'],['main','Arena 编程']]:[];
}
function rankingSourceNav(view, selected){
 var options=rankSourceOptions(view);
 if(!options.length)return '';
 return '<div class="tabs ranking-source-tabs" role="group" aria-label="切换榜单来源">'+options.map(function(x){
  return '<button type="button" class="tab '+(x[0]===selected?'active':'')+'" aria-pressed="'+(x[0]===selected)+'" data-rank-source="'+x[0]+'">'+x[1]+'</button>';
 }).join('')+'</div>';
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
// Which models lead each scene, read straight from the arena category boards.
function sceneRankBlock(){var L=typeof sceneLeaders==='function'?sceneLeaders():[];if(!L.length)return '';
 return '<section class="rank-board-nav creator-arena-references" id="rank-scenes"><h2>按场景看谁最强</h2><p>各平台分类榜前三，名次以原榜为准，不跨平台合并。</p><table class="scene-rank"><thead><tr><th scope="col">榜单</th><th scope="col">第 1</th><th scope="col">第 2</th><th scope="col">第 3</th></tr></thead>'+L.map(function(x){var w={};x.boards.forEach(function(b){w[b.top[0]]=(w[b.top[0]]||0)+1});
  var lead=x.boards.length>1?Object.keys(w).sort(function(a,b){return w[b]-w[a]}).map(function(m){return m+'（'+w[m]+' 个榜）'}).join('、'):'';
  return '<tbody><tr><th colspan="4" scope="rowgroup">'+esc(x.scene)+(lead?' <small>第 1 名：'+esc(lead)+'</small>':'')+'</th></tr>'+x.boards.map(function(b){return '<tr><td>'+esc(b.brand+' '+b.board)+'</td>'+[0,1,2].map(function(i){return '<td>'+esc(b.top[i]||'—')+'</td>'}).join('')+'</tr>'}).join('')+'</tbody>'}).join('')+'</table></section>'}
// Who leads each overall board; names differ only by spacing between platforms.
function rankLeadersLine(){var A=state.arenaBoards||{},by={};
 [['higgsfield','Higgsfield'],['libtv','LibTV'],['oiioii','OiiOii'],['tapnow','TapNow']].forEach(function(p){var b=(A[p[0]]||[])[0],r=b&&b.rows.find(function(r){return r[0]==='1'});if(r){var n=arenaName(r[1]),k=rankKey(n);(by[k]=by[k]||{n:n,p:[]}).p.push(p[1])}});
 var L=Object.values(by).sort(function(a,b){return b.p.length-a.p.length});
 return L.length?'<p class="rank-lead">总榜第 1 名：'+L.map(function(x){return '<b>'+esc(x.n)+'</b>（'+x.p.join('、')+'）'}).join('，')+'</p>':''}
function rankKey(n){return arenaName(n).toLowerCase().replace(/[\s-]/g,'')}
// The order a week before the reading, or the oldest one we kept.
function rankBefore(b){var h=b.history||[],t=new Date(Date.parse(b.date)-6048e5||0).toISOString().slice(0,10),x=h.filter(function(e){return e.date<=t}).pop()||h[0],m={};
 if(!x||x.date>=b.date)return null;Object.keys(x.ranks).forEach(function(k){m[rankKey(k)]=x.ranks[k]});return {day:x.date>t?x.date:t,ranks:m}}
// Places gained (+) or lost (-), a label for a model that was not listed or had too few votes for a rank, 0 when unknown.
function rankMove(r,w){if(!w||!+r[0])return 0;var p=w.ranks[rankKey(r[1])];return +p?p-r[0]:p?'刚有名次':'新上榜'}
function rankLead(b,w){var R=b.rows.filter(function(r){return +r[0]}),s=R.slice(0,2).map(function(r){var p=String(r[2]).replace(/,/g,'').split('±');return [+p[0],+p[1]||0]});if(R.length<2)return '';
 var gap=Math.round((s[0][0]-s[1][0])*10)/10,a=esc(arenaName(R[0][1])),z=esc(arenaName(R[1][1])),N=[],U=[];
 R.forEach(function(r){var m=rankMove(r,w),n=esc(arenaName(r[1]));if(m&&!+m)N.push(m+' '+n+' 第 '+r[0]);else if(m>0)U.push(n+' 升 '+m+' 名')});
 return '<p class="rank-lead"><b>'+a+'</b> 第 1，'+(gap<=s[0][1]+s[1][1]?'和第 2 名 '+z+' 分不出高下（差 '+gap+' 分'+(s[0][1]?'，在误差内':'')+'）':'比第 2 名 '+z+' 高 '+gap+' 分')+'。'+(w?'和 '+w.day.slice(5)+' 比：'+(N.concat(U).join('；')||'名次没变')+'。':'')+'</p>'}
// Verified public snapshot; ranks and score scales belong to the original Arena.
function creatorArenaReferences(view,selected){
 selected=selected||'higgsfield';
 var brand={higgsfield:'Higgsfield',libtv:'LibTV',oiioii:'OiiOii',tapnow:'TapNow'}[selected],image=view==='image',llm=view==='coding',key=selected+(image?'_image':llm?'_llm':'');
 if(!brand||!image&&!llm&&view!=='video')return '';
 var boards=(state.arenaBoards||{})[key]||[],index=(state.arenaChoice||{})[key]||0;
 var current=boards[index]||boards[0],rootUrl={higgsfield:'https://higgsfield.ai/arena'+(image?'?board=image':llm?'?board=llm':''),oiioii:'https://www.oiioii.tv/arena',libtv:'https://www.libtv.com/arena',tapnow:'https://app.tapnow.ai/home/challenge?section=models'}[selected];
 var start='<section id="rank-'+selected+'" class="rank-board-nav creator-arena-references"><h2>'+brand+' Arena · '+(image?'图片':llm?'代码生视频':'视频')+'</h2>'+(llm?'<p>让各家大模型写代码、渲染成视频，再由用户盲投。想做代码成片，看这张榜选模型。</p>':'');
 if(!current||!current.rows.length)return start+'<p>暂无可读取的榜单快照。<a href="'+rootUrl+'">查看原榜 ↗</a></p></section>';
 var nav=boards.map(function(board,i){
  return '<button type="button" class="tab '+(current===board?'active':'')+'" data-arena-provider="'+key+'" data-arena-index="'+i+'" aria-pressed="'+(current===board)+'">'+esc(board.name)+'</button>';
 }).join('');
 var metrics='',dims=current.dimensions;
 if(selected==='libtv'&&dims){
  var chosen=Object.keys(dims).includes(state.libMetric)?state.libMetric:'综合排行';
  metrics='<div class="tabs" role="group" aria-label="能力分项榜" style="flex-wrap:wrap">'+['综合排行'].concat(Object.keys(dims)).map(function(name){
   return '<button type="button" class="tab '+(name===chosen?'active':'')+'" aria-pressed="'+(name===chosen)+'" data-arena-metric="'+esc(name)+'">'+esc(name)+'</button>';
  }).join('')+'</div>';
  if(chosen!=='综合排行'){
   var data=dims[chosen];
   current=Object.assign({},current,{dimension:1,name:current.name+' · '+chosen,cols:['#','模型',chosen+'得分'],rows:data.slice(1)});
  }
 }
 var link=creatorOriginalUrl(current.url)||rootUrl,was=current.dimension?null:rankBefore(current);
 var meta='<p>'+esc(current.date)+' · '+esc(current.name)+' · '+current.rows.length+' 条 · <a href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">查看官方原榜 ↗</a></p>';
 var table='<div class="rank-table-wrap" role="region" tabindex="0" aria-label="'+esc(current.name)+'" style="overflow-x:auto">'+(image?'<table class="rank-table rank-table-curated">':'<table class="rank-table" style="width:max-content;min-width:100%;white-space:nowrap">')+'<thead><tr>'+current.cols.map(function(v){return '<th scope="col">'+esc(v)+'</th>'}).join('')+'</tr></thead><tbody>'+current.rows.map(function(row){
  var m=rankMove(row,was);return '<tr>'+row.map(function(v,i){return '<td>'+esc(i===1?arenaSpelling(v):String(v))+(i===1&&m?' <small class="rank-move'+(m<0?'">↓'+-m:' up">'+(m>0?'↑'+m:m))+'</small>':'')+'</td>'}).join('')+'</tr>';
 }).join('')+'</tbody></table></div>';
 var note=selected==='higgsfield'&&view==='video'?'<p id="rank-blind">— 表示原榜未列名次；校准中表示票数还不够，官方暂未给分。<a href="?view=models&amp;category=video&amp;model=muse-video&amp;version=muse-video-2">Black Swan 已揭晓 · Muse Video 2 ↗</a></p>':'';
 if(selected==='oiioii')note='<a href="'+rootUrl+'">竞技场首页 ↗</a>';
 return start+(boards.length>1?'<div class="tabs" style="flex-wrap:wrap" role="group" aria-label="分项榜">'+nav+'</div>':'')+metrics+rankLead(current,was)+meta+table+note+'</section>';
}
function unifiedRankingsPage(){
 var view=RANKING_VIEWS.some(function(x){return x[0]===state.rankTab})?state.rankTab:'image';state.rankTab=view;
 var rankParent=['music','tts','audio-other'].includes(view)?'music':view,views=[['image','图片'],['video','视频'],['coding','大语言模型'],['music','音频']].map(function(x){return '<button class="tab '+(rankParent===x[0]?'active':'')+'" aria-pressed="'+(rankParent===x[0])+'" data-rank-view="'+x[0]+'">'+x[1]+'</button>'}).join(''),rankSub=rankParent==='music'?'<div class="tabs audio-sub-tabs" role="group" aria-label="音频评测任务">'+[['music','音乐生成'],['tts','语音合成']].map(function(x){return '<button class="tab '+(view===x[0]?'active':'')+'" aria-pressed="'+(view===x[0])+'" data-rank-view="'+x[0]+'">'+x[1]+'</button>'}).join('')+'</div>':'',codingNote=view==='coding'?'<p class="page-desc">当前收录：编程能力原榜，不代表通用语言模型综合能力。</p>':'';
 // Keep old deep links readable while all new navigation uses the three provider tabs.
 var fragment=typeof window==='undefined'?'':String(window.location.hash||'');
 var requested=state.rankSource||({'#rank-blind':'higgsfield','#rank-higgsfield':'higgsfield','#rank-libtv':'libtv','#rank-oiioii':'oiioii','#rank-tapnow':'tapnow','#rank-main-source':'main'})[fragment];
  var sources=rankSourceOptions(view),arenaView=sources.length>0,selected=!arenaView||requested==='main'?'main':sources.some(function(x){return x[0]===requested})?requested:'higgsfield';
 var category=(state.unifiedRankings.categories||[]).find(function(x){return x.id===view}),videoTasks=[['text-to-video-audio','有声文生视频'],['image-to-video-audio','有声图生视频']],primaryBoards=category&&category.primaryLeaderboards;
 if(view==='video'&&videoTasks.some(function(x){return x[0]===state.rankVideoTask})===false)state.rankVideoTask='text-to-video-audio';
 var taskTabs=view==='video'?'<div class="tabs ranking-task-tabs" aria-label="有声视频任务">'+videoTasks.map(function(x){return '<button class="tab '+(state.rankVideoTask===x[0]?'active':'')+'" aria-pressed="'+(state.rankVideoTask===x[0])+'" data-rank-video-task="'+x[0]+'">'+x[1]+'</button>'}).join('')+'</div>':'';
 var nav=rankingSourceNav(view,selected),subtitle=arenaView&&selected!=='main'?'各平台自己的榜单':'其他能力评测参考';
 var principle=selected==='main'&&view!=='coding'?'<strong>Artificial Analysis 独立评测</strong><p>保留第三方评测原始口径，不与各平台竞技场分数合并。</p>':'<strong>每个平台单独一张榜，分数不能互相比</strong><p>各家打分方法和投票人数都不同；榜单上写的是读取日期。分数后的 ± 是误差，两个模型的范围重叠时，名次先后不能当真。</p>';
 var head=pageHead('模型榜单',subtitle,'实时分数看平台原榜')+
  '<div class="tabs ranking-view-tabs">'+views+'</div>'+nav+rankSub+(selected==='main'?codingNote:'');
 principle='<div class="rank-board-nav rank-principles">'+principle+'</div>';
 // The chosen platform's board comes first; what every platform shares follows, or switching looks like nothing changed.
 if(arenaView&&selected!=='main')return head+creatorArenaReferences(view,selected)+principle+(view==='video'?rankLeadersLine()+sceneRankBlock():'');
 head+=principle;
 if(!category)return head+empty(view==='audio-other'?'暂无可核验的语音识别、实时交互及综合音频原榜；不混用音乐或语音合成分数。':'榜单数据尚未生成。运行 scripts/build_unified_rankings.py 更新。');
 function renderBoard(primary){
 if(!primary)return empty('这个类别尚无经过来源确认的原榜快照。');
 var rows=primary.rows||[],lead=rows[1]&&rows[0].rank===1&&rows[1].rank===2?rankLead({rows:rows.slice(0,2).map(function(r){return [r.rank,r.name,r.score+(r.ciHigh!=null&&r.ciLow!=null?'±'+(r.ciHigh-r.ciLow)/2:'')]})}):'',displayRows=rows.slice(0,10).filter(function(row){return matches([row.name,row.provider].join(' '))});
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
 return lead+table+meta+foot
 }
 if(view==='video')return head+'<section id="rank-main-source" aria-label="Artificial Analysis">'+taskTabs+'<div class="rank-video-dual">'+videoTasks.map(function(task){return '<section class="rank-task-panel'+(state.rankVideoTask===task[0]?' rank-task-selected':'')+'" aria-label="'+esc(task[1])+'"><h2 class="rank-task-heading">'+esc(task[1])+'</h2>'+renderBoard(primaryBoards&&primaryBoards[task[0]])+'</section>'}).join('')+'</div></section>';
 if(view==='image')return head+'<section id="rank-main-source" aria-label="Artificial Analysis 图像评测">'+renderBoard(category.primaryLeaderboard)+'</section>';
 return head+renderBoard(category.primaryLeaderboard)
}
function rankingsPage(){return unifiedRankingsPage()}
