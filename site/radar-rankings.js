function rankingSourceNav(view, category){
 if(view!=='video'&&view!=='image')return '';
 var video=view==='video', dates=video?Object.values((category&&category.primaryLeaderboards)||{}).map(function(b){return b.snapshotDate}).filter(Boolean):[category&&category.primaryLeaderboard&&category.primaryLeaderboard.snapshotDate].filter(Boolean);
 var oldDates=[...new Set(dates.map(function(x){return x.slice(0,10)}))].join(' / ')||'未记录';
 var sources=[['rank-higgsfield','Higgsfield · 12月16日'],...(video?[['rank-libtv','LibTV · 12月16日'],['rank-oiioii','OiiOii']]:[]),['rank-main-source',(video?'Artificial Analysis':'Arena 文生图')+' · '+oldDates]];
 if(video)sources.unshift(['rank-blind','Black Swan · 官方盲测']);
 return '<nav class="rank-board-nav" aria-label="跳转到榜单来源"><p><strong>来源：</strong>'+sources.map(function(x){return '<a href="#'+x[0]+'">'+esc(x[1])+'</a>'}).join('　·　')+'</p></nav>';
}
// Verified public snapshot; ranks and score scales belong to the original Arena.
function creatorArenaReferences(view){
 var imageRows=[[1,'Seedream 5.5','1055±15','58.0%'],[2,'Nano Banana 3','1051±18','57.5%'],[3,'Seedream 5.0 Pro','1015±17','53.5%'],[4,'Nano Banana 2.1','1005±18','51.4%'],[5,'GPT Image 2.6 Sunburst','983±15','49.7%']];
 var libVideoRows=[[1,'HappyWan','1119.5±29','67.7%'],[2,'Seedance 2.5','1103.6±28','65.0%'],[3,'MAGI-2','1002.9±23','51.2%'],[4,'Seedance 2.0','1002.1±23','51.1%'],[5,'PixVerse V7','988.6±16','48.3%']];
 function arenaTop(rows,label){return '<details><summary>展开原榜前五</summary><div class="rank-table-wrap" role="region" tabindex="0" aria-label="'+label+'"><table class="rank-table"><thead><tr><th scope="col">原榜</th><th scope="col">模型</th><th scope="col">原榜分数</th><th scope="col">胜率</th></tr></thead><tbody>'+rows.map(function(r){return '<tr><td>#'+r[0]+'</td><td>'+esc(r[1])+'</td><td>'+r[2]+'</td><td>'+r[3]+'</td></tr>'}).join('')+'</tbody></table></div></details>'}
 if(view==='image')return '<section class="rank-board-nav creator-arena-references" aria-label="图像竞技场原榜"><h2>图像竞技场原榜</h2><div class="rank-video-dual"><div id="rank-higgsfield" tabindex="-1" style="scroll-margin-top:72px"><h3>Higgsfield Arena</h3><p>2026-12-16 官方图像总榜快照 · 43,413 票（图像榜）</p>'+arenaTop(imageRows,'Higgsfield 图像原榜快照')+'<p><a href="https://higgsfield.ai/arena" target="_blank" rel="noopener noreferrer">打开原站并选择 Image ↗</a></p></div><div><h3>LibTV Arena</h3><p>官方 Arena 目前仅确认视频榜，没有可核对的图像榜。</p><p><a href="https://www.libtv.com/arena" target="_blank" rel="noopener noreferrer">查看官方 Arena ↗</a></p></div></div></section>';
 var rows=[
  [1,'Happy Wan','1176±7','68.7%','54,562'],
  [2,'Seedance 2.5','1121±8','58.0%','49,379'],
  [null,'Kling 4.5 Preview','1100±18','64.5%','6,840'],
  [3,'Seedance 2.0','1018±6','52.4%','60,288'],
  [4,'MAGI-2','1015±6','50.4%','60,358'],
  [5,'Wan 3.0','950±6','48.4%','60,297'],
  [6,'FLUX 3.1 Video','932±13','43.0%','19,610'],
  [7,'Kling 4.0','879±7','43.9%','60,081'],
  [8,'MiniMax H3','808±8','31.0%','59,383']
 ];
 var source=function(url){return '<a href="'+url+'" target="_blank" rel="noopener noreferrer">打开官方原榜 ↗</a>'};
 var body=rows.map(function(r){return '<tr><td>'+(r[0]?'#'+r[0]:'—')+'</td><td>'+esc(r[1])+(r[0]?'':' · 仅文生视频')+'</td><td>'+r[2]+'</td><td>'+r[3]+'</td><td>'+r[4]+'</td></tr>'}).join('');
 return '<section class="rank-board-nav creator-arena-references" aria-label="创作者竞技场对照"><h2>创作者竞技场对照</h2><p>先按同类任务看，不合成总分。题库、投票者和参赛版本不同；刊例价只作为成本参考。</p><div class="rank-video-dual">'+
 '<div id="rank-higgsfield" tabindex="-1" style="scroll-margin-top:72px"><h3>Higgsfield Arena</h3><p>2026-12-16 官方视频总榜快照 · 215,399 票（全榜）</p><p>可看一致性、参考保持、运镜与口型同步；盲测人类偏好。</p><p>'+source('https://higgsfield.ai/arena')+'</p>'+
 '<details><summary>展开原榜名次、分数和票数</summary><p>保留总榜表原序号。限定文生视频的预览条目没有总榜序号；票数不是独立评审人数。</p><div class="rank-table-wrap" role="region" tabindex="0" aria-label="Higgsfield 官方快照"><table class="rank-table"><thead><tr><th scope="col">原榜</th><th scope="col">模型</th><th scope="col">原榜分数</th><th scope="col">胜率</th><th scope="col">对战票数</th></tr></thead><tbody>'+body+'</tbody></table></div></details></div>'+
 '<div id="rank-libtv" tabindex="-1" style="scroll-margin-top:72px"><h3>LibTV Arena</h3><p>2026-12-16 官方视频总榜快照 · 3,956 有效票（平台当时所示）</p><p>可查画面一致性、参考保持、镜头与运镜；声音效果和口型同步不是同一指标。创作者出题、专业创作者双向匿名评审。</p><p>'+source('https://www.libtv.com/arena')+'</p>'+arenaTop(libVideoRows,'LibTV 视频原榜快照')+'</div>'+
 '<div id="rank-oiioii" tabindex="-1" style="scroll-margin-top:72px"><h3>OiiOii 模型竞技场</h3><p>同题比较不同视频模型；可按业务场景选看案例和评分。当前仅提供官方原榜入口，不引用未复核的分数。</p><p>'+source('https://www.oiioii.tv/arena')+'</p></div></div></section>';
}

// Unified capability leaderboard presentation; no new score or ranking calculation.
function unifiedRankingsPage(){
 var view=RANKING_VIEWS.some(function(x){return x[0]===state.rankTab})?state.rankTab:'image';state.rankTab=view;
 var rankParent=['music','tts','audio-other'].includes(view)?'music':view,views=[['video','视频'],['image','图像'],['coding','大语言模型'],['music','音频']].map(function(x){return '<button class="tab '+(rankParent===x[0]?'active':'')+'" aria-pressed="'+(rankParent===x[0])+'" data-rank-view="'+x[0]+'">'+x[1]+'</button>'}).join(''),rankSub=rankParent==='music'?'<div class="tabs audio-sub-tabs" role="group" aria-label="音频评测任务">'+[['music','音乐生成'],['tts','语音合成'],['audio-other','其他音频任务']].map(function(x){return '<button class="tab '+(view===x[0]?'active':'')+'" aria-pressed="'+(view===x[0])+'" data-rank-view="'+x[0]+'">'+x[1]+'</button>'}).join('')+'</div>':view==='coding'?'<p class="page-desc">当前收录：编程能力原榜，不代表通用语言模型综合能力。</p>':'';
 var category=(state.unifiedRankings.categories||[]).find(function(x){return x.id===view}),videoTasks=[['text-to-video-audio','有声文生视频'],['image-to-video-audio','有声图生视频']],primaryBoards=category&&category.primaryLeaderboards;
 if(view==='video'&&videoTasks.some(function(x){return x[0]===state.rankVideoTask})===false)state.rankVideoTask='text-to-video-audio';
 var taskTabs=view==='video'?'<div class="tabs ranking-task-tabs" aria-label="有声视频任务">'+videoTasks.map(function(x){return '<button class="tab '+(state.rankVideoTask===x[0]?'active':'')+'" aria-pressed="'+(state.rankVideoTask===x[0])+'" data-rank-video-task="'+x[0]+'">'+x[1]+'</button>'}).join('')+'</div>':'';
 var head=pageHead('创作者能力参考榜','Top 10 合资格模型 · 保留来源原榜名次和分数。','本地整理 · '+(state.unifiedRankings.calculatedAt||'待生成'))+'<div class="rank-board-nav rank-principles"><strong>保留来源原榜，不混合分数</strong><details><summary>如何阅读名次与评测区间</summary><p>主表保留评测源自己的分数刻度。不同机构、视频任务池之间不直接相加。名次表示该来源任务中的盲测偏好，不代表市场使用量或创作者采用率；当前没有可靠的创作者实际使用份额数据可以直接替代这项评测。</p><p>经资格筛选后保留原榜序号，不保证序号连续。分数区间和名次范围有重叠时，不能把单个位次当成稳定胜负。</p></details></div><div class="tabs ranking-view-tabs">'+views+'</div>'+rankSub;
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
 var excludedHtml=excluded.length?'<details class="rank-board-nav"><summary>查看主榜筛选记录（'+excluded.length+' 项）</summary><p>筛选只改变本项目是否把一个来源条目作为基础模型主榜候选，不篡改原榜分数或名次。</p>'+excluded.map(function(x){var origin=x.task?esc(x.task)+' · ':'';return '<p><strong>'+origin+'原榜 #'+esc(x.rank)+' · '+esc(x.name)+'</strong> · '+esc(x.reason)+'</p>'}).join('')+'</details>':'';
 var method='<details class="rank-board-nav"><summary>评测口径、来源和规则</summary><p><strong>'+esc(primary.sourceName)+'</strong> · '+esc(primary.evaluationVersion||'原榜版本未标注')+' · '+esc(primary.snapshotPublisher||'来源快照')+' · '+sourceDate+checked+'</p><p>'+esc(primary.methodNote||category.description||'')+'</p><p>95% CI 是分数区间；AA 的名次范围也反映不确定性。若相邻模型区间重叠，不能把一位之差解释成稳定的能力差距。比较次数/样本量不是独立评审者人数。</p><p>'+sourceLink+' · <a href="./ranking-rules.html" target="_blank" rel="noopener noreferrer">本榜规则说明 ↗</a></p>'+excludedHtml+'</details>';
 var rankEvidence='<details class="rank-board-nav"><summary>原榜分数区间与名次范围</summary><ul>'+displayRows.map(function(row){return '<li>'+esc(row.name)+' · '+esc(rankLabel(row))+' · '+(row.ciLow!=null&&row.ciHigh!=null?'95% CI '+esc(row.ciLow)+'–'+esc(row.ciHigh):'来源未提供区间')+'</li>'}).join('')+'</ul></details>';
 var scope=primary.snapshotScope?' · '+esc(primary.snapshotScope):'';
 var meta='<div class="rank-board-nav"><strong>'+esc(primary.sourceName)+' · 主榜合资格候选前 10</strong><p>'+esc(primary.snapshotPublisher||'')+' · '+sourceDate+checked+scope+' · 显示 '+displayRows.length+' / '+rows.length+' 个合资格候选</p>'+method+rankEvidence+'</div>';
 var table=displayRows.length?'<div class="rank-snapshot"><div class="rank-snapshot-meta"><span>'+esc(primary.sourceName)+' · '+esc(primary.evaluationVersion||'原榜版本待核实')+'</span><span>'+sourceDate+'</span></div><p class="table-scroll-hint">横向滑动查看原榜分数与样本量。</p><div class="rank-table-wrap" role="region" tabindex="0" aria-label="原榜表格，可横向滚动"><table class="rank-table rank-table-curated"><thead><tr><th scope="col">原榜</th><th scope="col">模型 / 厂商</th><th scope="col">'+esc(primary.scoreLabel||'原榜分数')+'</th><th scope="col">'+esc(primary.sampleLabel||'样本量')+'</th></tr></thead><tbody>'+body+'</tbody></table></div><div class="rank-pagination"><span>最多显示前 10 个合资格候选；保留来源原榜名次，不把过滤后的顺序重新标成官方名次。</span></div></div>':empty(state.query?'没有匹配的主榜候选；可清除当前页面筛选。':'当前来源没有可显示的榜单记录。');
 var foot='<div class="footer"><span>跨来源试算仅保留在审计数据中，尚未通过可比性验证，不作为主榜名次。</span><span>'+sourceLink+'</span></div>';
 return table+meta+foot
 }
 if(view==='video')return head+rankingSourceNav(view,category)+'<section id="rank-main-source" tabindex="-1" style="scroll-margin-top:72px" aria-label="Artificial Analysis">'+taskTabs+'<div class="rank-video-dual">'+videoTasks.map(function(task){return '<section class="rank-task-panel'+(state.rankVideoTask===task[0]?' rank-task-selected':'')+'" aria-label="'+esc(task[1])+'"><h2 class="rank-task-heading">'+esc(task[1])+'</h2>'+renderBoard(primaryBoards&&primaryBoards[task[0]])+'</section>'}).join('')+'</div></section>'+'<section class="rank-board-nav" id="rank-blind" tabindex="-1" style="scroll-margin-top:72px" aria-label="官方视频盲测"><h2>Black Swan · 官方视频盲测</h2><p>2026-12-16 核对 · Higgsfield Arena 已开放盲测入口。尚无公开名次；不代表正式上线。厂商与 API 未公布。</p><p><a href="https://higgsfield.ai/arena" target="_blank" rel="noopener noreferrer">去 Higgsfield Arena 找盲测 ↗</a></p></section>'+creatorArenaReferences()
 if(view==='image')return head+rankingSourceNav(view,category)+'<section id="rank-main-source" tabindex="-1" style="scroll-margin-top:72px" aria-label="Arena 文生图">'+renderBoard(category.primaryLeaderboard)+'</section>'+creatorArenaReferences('image')
 return head+renderBoard(category.primaryLeaderboard)
}
function rankingsPage(){return unifiedRankingsPage()}
