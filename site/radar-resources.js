// Creator opportunities, tutorials, model selection, and creation tools.
function contestStatus(x,now){
 var today=chinaDay(now),age=calendarAge(x.deadlineDate,now),closed=x.deadlineAt?now.getTime()>=Date.parse(x.deadlineAt):age>1;
 if(closed)return {key:'closed',label:'已截止'};
 if(x.startDate&&today<x.startDate)return {key:'unknown',label:'尚未开始'};
 if(!x.deadlineDate)return {key:'unknown',label:'截止待确认'};
 if(!x.deadlineAt&&age>=0)return {key:'unknown',label:'截止时区待确认'};
 if(x.review==='partner-announcement')return {key:'unknown',label:'需核对主办方'};
 return {key:'window',label:x.deadlineAt&&Date.parse(x.deadlineAt)-now.getTime()<86400000?'24小时内截止':'征集期内（按公告）'};
}
function stableCreatorKey(url){var h=2166136261;for(var ch of String(url||'')){h=Math.imul(h^ch.codePointAt(0),16777619)}return (h>>>0).toString(16)}
function creatorReachability(url){
 var norm=String(url||'').split('#')[0],result=(state.creatorLinkStatus.results||[]).find(function(x){return x.url===norm});
 var label=result?({'available':'链接响应正常','restricted':'访问受限','missing':'链接可能失效','server-error':'服务器异常','unknown':'无法确认'}[result.status]||'未确认'):'未检测';
 return '<small class="creator-link-health">'+esc(label)+(state.creatorLinkStatus.checkedAt?' · '+esc(chinaDay(state.creatorLinkStatus.checkedAt)):'')+'</small>';
}
function creatorPrograms(){
 var result=[];(state.platforms||[]).forEach(function(p){['domestic','overseas','global'].forEach(function(scope){var v=(p.creatorPrograms||{})[scope];(Array.isArray(v)?v:v?[v]:[]).forEach(function(x,i){if(!x||safeUrl(x.url)==='#')return;var id='program-'+p.id+'-'+scope+'-'+stableCreatorKey(x.url);result.push({id:id,platform:p.name,scope:scope,platformId:p.id,applicationReview:x.applicationReview,name:x.programName||x.type,kind:/CPP|Partnership|Partners Program/i.test([x.type,x.programName].join(' '))?'cpp':'other',type:x.type,url:x.url,sourceUrl:x.sourceUrl,note:x.note,checkedAt:p.creatorPrograms.checkedAt,provenance:/用户提供|用户说明|用户标注/.test(x.note||'')?'用户登记':'既有来源登记'})})})});return result;
}
function programReview(x,now){
 var r=x.applicationReview||{},age=r.checkedAt?calendarAge(r.checkedAt,now):Infinity,valid=age>=0&&age<=14;
 var signal=(state.opportunityDiscovery.programSignals||[]).find(function(v){return v.platformId===x.platformId&&v.scope===x.scope&&v.sourceUrl===r.sourceUrl});
 var conflict=signal&&signal.status==='reachable'&&((r.status==='open'||r.status==='application-listed')&&(signal.signal==='closure-signal'||signal.signal==='invitation-signal'||signal.signal==='ambiguous'));
 if(!valid||conflict)return {key:'unknown',label:conflict?'开放状态未确认':r.checkedAt?'开放状态未确认':'开放状态待确认'};
 var labels={open:'官方说明开放', 'application-listed':'官方申请入口',closed:'官方说明暂停',invitation:'官方说明邀请制',unconfirmed:'开放状态待确认'};
 return {key:r.status==='open'?'window':r.status==='closed'?'closed':'unknown',label:labels[r.status]||'开放状态待确认'};
}
function publishedContest(x){return !!x&&x.review==='official-page'&&safeUrl(x.sourceUrl)!=='#'}
function creatorProgress(){try{return JSON.parse(localStorage.getItem('radar-creator-progress-v1')||'{}')||{}}catch(e){return {}}}
function progressSelect(id){var selected=creatorProgress()[id]||'none';return '<label class="creator-progress"><span>我的进度</span><select data-creator-progress="'+esc(id)+'" aria-label="我的申请或投稿进度">'+[['none','未跟进'],['watch','关注'],['prepare','准备中'],['submitted','已提交'],['done','已结束']].map(function(p){return '<option value="'+p[0]+'" '+(selected===p[0]?'selected':'')+'>'+p[1]+'</option>'}).join('')+'</select></label>'}
function creatorAnchor(url,label){return safeUrl(url)!=='#'?'<a class="text-link" href="'+safeUrl(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':''}
function creatorTabs(items,attr,active){return '<div class="tabs creator-tabs" role="group" aria-label="创作资源筛选">'+items.map(function(x){return '<button type="button" class="tab '+(active===x[0]?'active':'')+'" aria-pressed="'+(active===x[0])+'" '+attr+'="'+esc(x[0])+'">'+esc(x[1])+'</button>'}).join('')+'</div>'}
function opportunitySelect(items,key,label){return '<label class="compact-select opportunity-select">'+esc(label)+'<select data-opportunity-select="'+esc(key)+'" aria-label="'+esc(label)+'">'+items.map(function(x){return '<option value="'+esc(x[0])+'"'+(state[key]===x[0]?' selected':'')+'>'+esc(x[1])+'</option>'}).join('')+'</select></label>'}
function opportunitiesPage(){
 var now=new Date(),programs=creatorPrograms(),contests=(state.opportunityData.items||[]).filter(publishedContest),regions={domestic:'国内登记',overseas:'海外登记',global:'全球 / 国际登记'},reviewLabels={'official-page':'官方原文已读取','official-indexed':'官方索引摘要 · 细则待打开','partner-announcement':'合作方公告 · 待复核'};
 var common='<div class="opportunity-toolbar">'+creatorTabs([['contests','AI 创作比赛'],['programs','CPP / 创作者计划']],'data-opportunity-tab',state.opportunityTab)+opportunitySelect([['all','全部地区'],['domestic','国内'],['overseas','海外'],['global','全球 / 国际']],'opportunityRegion','地区')+'</div>';
 var regionMatch=function(r){return state.opportunityRegion==='all'||state.opportunityRegion===r};
 var body='',matchedContests=contests.filter(function(x){return regionMatch(x.region)}),matchedPrograms=programs.filter(function(x){return regionMatch(x.scope)}),upcoming=matchedContests.filter(function(x){var days=-calendarAge(x.deadlineDate,now);return days>=0&&days<7&&contestStatus(x,now).key==='window'}).length,open=matchedPrograms.filter(function(x){return programReview(x,now).key==='window'}).length;
 var snapshot='<div class="opportunity-summary summary-grid" aria-label="当前地区机会摘要"><div><small>近7天按公告截止</small><strong>'+upcoming+'</strong></div><div><small>按公告征集期内</small><strong>'+matchedContests.filter(function(x){return contestStatus(x,now).key==='window'}).length+'</strong></div><div><small>已核验开放计划</small><strong>'+open+'</strong></div><div><small>计划状态待确认</small><strong>'+matchedPrograms.filter(function(x){return programReview(x,now).key==='unknown'}).length+'</strong></div></div>';
 if(state.opportunityTab==='contests'){
  var list=contests.filter(function(x){var st=contestStatus(x,now);return regionMatch(x.region)&&(state.opportunityCategory==='all'||state.opportunityCategory===x.category)&&(state.opportunityStatus==='all'||state.opportunityStatus===st.key)&&matches([x.title,x.organizer,x.requirements,x.category].join(' '))}).sort(function(a,b){var aClosed=contestStatus(a,now).key==='closed',bClosed=contestStatus(b,now).key==='closed';return Number(aClosed)-Number(bClosed)||String(a.deadlineDate||'9999').localeCompare(String(b.deadlineDate||'9999'))});
  body='<div class="opportunity-toolbar">'+opportunitySelect([['all','全部类型'],['video','视频'],['image','图像'],['music','音乐']],'opportunityCategory','类型')+opportunitySelect([['all','全部状态'],['window','征集期内'],['unknown','待确认'],['closed','已截止']],'opportunityStatus','状态')+'</div><p class="creator-note">截止状态按已登记日期和时区计算，不代表实时接受投稿。日期无时区时保留待确认窗口；地域仅用于导航，不代表申请资格。</p><div class="creator-list">'+(list.map(function(x){var st=contestStatus(x,now);return '<article class="creator-row"><div class="creator-when"><strong>'+esc(x.deadlineDate||'待确认')+'</strong><span class="creator-status '+st.key+'">'+esc(st.label)+'</span><small>'+esc(x.deadlineAt?'北京时间 '+overviewTime(x.deadlineAt):'原公告日期 · 时区未注明')+'</small></div><div class="creator-main"><div class="overview-row-meta">'+esc([x.organizer,categoryName(x.category),regions[x.region]||x.region].join(' · '))+'</div><h3>'+esc(x.title)+'</h3><p>'+esc(x.requirements)+'</p><p class="creator-note">'+esc(x.reward||'奖励待确认')+' · '+esc(reviewLabels[x.review]||'待复核')+' · '+esc(x.checkedAt)+'</p></div><div class="creator-actions">'+creatorAnchor(x.sourceUrl,'规则 / 公告')+(x.entryUrl!==x.sourceUrl?creatorAnchor(x.entryUrl,'赛事入口'):'')+(x.secondSource&&x.secondSource!==x.entryUrl?creatorAnchor(x.secondSource,'补充来源'):'') +creatorReachability(x.sourceUrl)+progressSelect('contest-'+x.id)+'</div></article>'}).join('')||empty('没有匹配赛事，可调整筛选。'))+'</div><details class="source-health"><summary>赛事发现信源（第三方，仅作线索）</summary><p>仅展示已读取官方原文的赛事；投稿前仍需核对最新主办方规则、截止时间、费用与授权。</p><div class="practice-links">'+(state.opportunityData.discoverySources||[]).map(function(x){return creatorAnchor(x.url,x.name)}).join('')+'</div></details>';
 }else{
  var rows=programs.filter(function(x){return regionMatch(x.scope)&&(state.programKind==='all'||x.kind===state.programKind)&&matches([x.platform,x.name,x.type,x.note].join(' '))});
  body='<div class="opportunity-toolbar">'+opportunitySelect([['all','全部计划'],['cpp','CPP / 合作伙伴'],['other','其他创作者 / 大使']],'programKind','计划类型')+'</div>'+'<p class="creator-note">官方状态核验有效期 14 天；申请入口与开放状态分开，自动文本信号不升级为正式状态。申请前核对官方条款及地区资格。</p><div class="creator-list">'+(rows.map(function(x){var review=programReview(x,now),r=x.applicationReview||{};return '<article class="creator-row"><div class="creator-when"><strong>'+esc(x.platform)+'</strong><small>'+esc(regions[x.scope])+'</small><span class="creator-status '+review.key+'">'+esc(review.label)+'</span></div><div class="creator-main"><h3>'+esc(x.name)+'</h3><div class="overview-row-meta">'+esc(x.type||'创作者计划')+' · '+esc(x.provenance)+'</div><p>'+esc(x.note||'请查看计划规则。')+'</p><p class="creator-note">登记检查 '+esc(x.checkedAt||'待确认')+'</p>'+(r.checkedAt?'<p class="creator-note">状态核验 '+esc(r.checkedAt)+' · '+esc(r.note||'')+' '+creatorAnchor(r.sourceUrl,'核验依据')+'</p>':'')+'</div><div class="creator-actions">'+creatorAnchor(x.url,'计划 / 申请入口')+(x.sourceUrl&&x.sourceUrl!==x.url?creatorAnchor(x.sourceUrl,'规则来源'):'') +creatorReachability(x.url)+progressSelect(x.id)+'</div></article>'}).join('')||empty('没有匹配计划。'))+'</div>';
 }
 return pageHead('创作机会','赛事截止、CPP 申请与个人跟进。',contests.length+' 条赛事 · '+programs.length+' 个计划入口')+'<details class="opportunity-summary-disclosure"><summary>机会统计</summary>'+snapshot+'</details>'+common+body+'<div class="footer"><span>进度仅保存在当前浏览器，不提交申请；链接响应不代表开放报名。</span><span>赛事资料整理 '+esc(state.opportunityData.checkedAt||'待确认')+'</span></div>';
}
function practiceModels(){
 var cards=(state.modelPractice.models||[]).slice(),extra=[];
 (state.models||[]).filter(function(f){return f.category==='llm'}).forEach(function(f){
  var verified=(f.versions||[]).filter(function(v){
   var e=v.releaseEvidence;
   return e&&e.evidenceType==='official-release'&&e.summary&&e.sourceUrl&&e.verifiedAt&&v.releaseDate;
  }).sort(function(a,b){return b.releaseDate.localeCompare(a.releaseDate)});
  verified.forEach(function(v,i){
   var astra=v.id==='gpt-6-3-astra',e=v.releaseEvidence;
   if(i&&!astra)return;
   var card={model:e.modelName||v.name,vendor:f.vendor,category:'大语言模型',modelFamilyId:f.id,modelVersionId:v.id,
    summary:e.summary,officialUrl:e.sourceUrl,apiUrl:v.modelCardUrl,tags:['官方发布'],date:v.releaseDate};
   if(astra)Object.assign(card,{model:'GPT-6.3 Astra',alsoAudio:true,tags:['音频理解','视频理解','口型同步','说话人识别'],
    summary:'上传录音或视频，检查对白与口型是否同步，定位抢话、长停顿和背景杂音。支持音频输入，不能直接生成配音或音乐。',
    officialUrl:'https://openai.com/zh-Hans-CN/index/introducing-gpt-6-3-astra/',entryUrl:'https://chatgpt.com/'});
   var at=cards.findIndex(function(x){return x.modelVersionId===v.id||x.model===card.model});
   if(at<0)extra.push(card);
   else if(astra)cards[at]=Object.assign({},cards[at],card);
  });
 });
 return extra.sort(function(a,b){return b.date.localeCompare(a.date)}).concat(cards);
}
function practiceLeaf(x){if(x.category==='音乐')return '音乐';if(x.category!=='音频')return x.category;var f=state.models.find(function(m){return m.id===x.modelFamilyId});return f&&audioLeaf(f)==='speech'||/\b(?:speech|tts)\b/i.test(x.model||'')?'语音':'综合音频'}
function practiceMatches(x,c){if(x.alsoAudio&&['综合音频','全部音频'].includes(c))return true;return c==='全部音频'?['音乐','音频'].includes(x.category):c==='语音'||c==='综合音频'?practiceLeaf(x)===c:x.category===c}
function practiceSourceCategories(c){return c==='全部音频'?['音乐','音频']:['语音','综合音频'].includes(c)?['音频']:[c]}
function promptResources(category){
 var repoCats={'视频':['video','image-video','commercial','skills'],'图片':['image','image-video'],'音乐':['music'],'音频':['audio','tts']};var repos=(state.resourceSources.repositories||[]).filter(function(x){return practiceSourceCategories(category).some(function(c){return (repoCats[c]||[]).includes(x.category)})&&matches([x.name,x.description,(x.highlights||[]).join(' ')].join(' '))});
 var own=(state.promptTemplates.items||[]).filter(function(x){return practiceSourceCategories(category).includes(x.category)&&matches([x.title,x.body].join(' '))});
 var guides=(state.tutorials||[]).filter(function(x){return x.official===true&&/提示词|prompt/i.test(x.type+' '+x.title)&&practiceModels().some(function(m){return practiceMatches(m,category)&&m.model===x.model})&&matches([x.title,x.model,x.description].join(' '))});
 // Case feeds lack reliable media category; only explicitly linked canonical versions are used for category filtering.
 var cats={'视频':['video'],'图片':['image'],'音乐':['music'],'音频':['audio','tts']};
 var cases=(state.feedItems||[]).filter(function(x){return x.category==='cases'&&x.promptPreview&&(x.modelMentions||[]).some(function(r){return state.models.some(function(f){return f.id===r.modelFamilyId&&practiceSourceCategories(category).some(function(c){return (cats[c]||[]).includes(f.category)})&&(category!=='语音'||audioLeaf(f)==='speech')&&(category!=='综合音频'||audioLeaf(f)==='audio-other')})})&&matches([x.title,x.summary,x.promptPreview].join(' '))}).sort(function(a,b){return String(b.publishedAt||'').localeCompare(String(a.publishedAt||''))}).slice(0,15);
 return '<div class="section-head"><h2>可复制创作模板</h2><span class="head-meta">通用原创 · 非官方</span></div><div class="creator-list">'+(own.map(function(x){return '<article class="prompt-row"><h3>'+esc(x.title)+'</h3><p class="creator-note">'+esc(x.note)+'</p><pre>'+esc(x.body)+'</pre><button type="button" class="filter-chip" data-copy-template="'+esc(x.id)+'">复制模板</button></article>'}).join('')||empty('本分类暂无自编模板。'))+'</div><div class="section-head"><h2>官方提示词指南</h2></div><div class="creator-list">'+(guides.map(function(x){return '<article class="prompt-row"><h3>'+esc(x.title)+'</h3><p>'+esc(x.description||'')+'</p>'+creatorAnchor(x.url,'官方指南')+'</article>'}).join('')||empty('暂无匹配官方指南。'))+'</div><div class="section-head"><h2>社区案例 · 提示词节选</h2><span class="head-meta">最多15条 · 按明确模型关联</span></div><div class="creator-list">'+(cases.map(function(x){return '<article class="prompt-row"><div class="overview-row-meta">'+esc(x.sourceName||'社区来源')+' · '+esc(overviewDateLabel(x.publishedAt))+'</div><h3>'+esc(x.title)+'</h3><p>'+esc(x.summary||'')+'</p><pre>'+esc(x.promptPreview)+'</pre><div class="practice-links">'+creatorAnchor(x.url,'查看原案例 / 完整提示词（如有）')+modelMentionLinks(x)+'</div></article>'}).join('')||empty('暂无有明确类别关联的社区提示词。'))+'</div><div class="section-head"><h2>开源提示词与 Skill 索引</h2><span class="head-meta">社区资源 · 许可按仓库与原作品核对</span></div><div class="creator-list">'+(repos.map(function(x){return '<article class="prompt-row"><h3>'+esc(x.name)+'</h3><p>'+esc(x.description||'')+'</p><div class="practice-links">'+creatorAnchor(x.repo?'https://github.com/'+x.repo:'','GitHub 仓库')+creatorAnchor(x.liveUrl,'资源网站')+'</div></article>'}).join('')||empty('本分类暂无登记仓库。'))+'</div><p class="creator-note">社区内容非官方验证，节选不等于完整可执行提示词；使用前核对原作者及许可。Skill 先审阅代码再安装。</p>';
}
function modelSelection(category){
 var models=practiceModels().filter(function(x){return practiceMatches(x,category)&&matches([x.model,x.summary,(x.tags||[]).join(' ')].join(' '))});
 var board={'视频':'video','图片':'image','音乐':'music','音频':'tts','语音':'tts','综合音频':'audio-other','全部音频':'music','大语言模型':'coding'}[category];
 return '<div class="creator-note">选型先按任务查官方能力，再到原榜比较；本表不生成主观评分、不推断价格、授权或可用地区。预览版不等于稳定可用。</div><div class="creator-list">'+(models.map(function(x){return '<article class="creator-row selection-row"><div class="creator-main"><h3>'+esc(x.model)+'</h3><div class="overview-row-meta">'+esc(x.vendor)+'</div><div class="practice-tags">'+(x.tags||[]).map(function(t){return '<span class="pill">'+esc(t)+'</span>'}).join('')+'</div><p>'+esc(x.summary||'')+'</p></div><div class="creator-actions">'+creatorAnchor(x.officialUrl,'官方能力')+creatorAnchor(x.entryUrl,'体验')+creatorAnchor(x.apiUrl,'接口')+(x.modelFamilyId?'<button class="text-link" data-model-open="'+esc(x.modelFamilyId)+'"'+(x.modelVersionId?' data-model-version="'+esc(x.modelVersionId)+'"':'')+'>型号与证据 →</button>':'')+'</div></article>'}).join('')||empty('没有匹配的官方模型资料。'))+'</div><div class="practice-links"><button class="filter-chip" data-view="rankings" data-rank-target="'+board+'">对照能力原榜 →</button></div>';
}

function modelPracticePage(){
 var models=practiceModels(),allCases=(state.modelPractice.cases||[]).slice(),tutorialTypes=/教程|指南|提示词|skill|工作流|course|academy|prompt/i,category=state.practiceCategory||'视频';
 var linkCounts=(state.modelResourceStatus||{}).counts||{},linkStatusText=state.modelResourceStatus.checkedAt?'官方链接检查 '+date(state.modelResourceStatus.checkedAt)+'：'+(linkCounts.available||0)+' 可访问 · '+(linkCounts.restricted||0)+' 受限 · '+((linkCounts.unknown||0)+(linkCounts['server-error']||0))+' 无法确认 · '+(linkCounts.missing||0)+' 失效':'官方链接检查等待每日任务首次运行。';
 if(category==='音频')category='全部音频';var categoryNames=['视频','图片','大语言模型','全部音频'];
 var categoryModels=models.filter(function(x){return practiceMatches(x,category)});
 var officialGuides=(state.tutorials||[]).slice();
 if(categoryModels.some(function(x){return x.alsoAudio&&x.modelVersionId==='gpt-6-3-astra'})){
  allCases.push({model:'GPT-6.3 Astra',vendor:'OpenAI',kind:'官方演示',title:'听声音、看画面，检查对白与口型',summary:'查看官方音视频演示，了解如何结合声音与画面辨认说话人、分析镜头运动和音画同步。',tags:['音视频理解'],url:'https://openai.com/zh-Hans-CN/index/introducing-gpt-6-3-astra/'});
  officialGuides.push({model:'GPT-6.3 Astra',official:true,type:'使用指南',title:'用 Astra 分析录音',description:'通过 Responses API 直接传入录音，分析说话语气、重叠对白和环境声。',url:'https://developers.openai.com/api/docs/guides/audio-understanding'});
 }
 var categoryModelNames=categoryModels.map(function(x){return x.model});
 var filteredModels=state.modelPracticeType==='demo'||state.modelPracticeType==='tutorial'?[]:categoryModels.filter(function(x){return matches([x.model,x.vendor,x.summary,(x.tags||[]).join(' ')].join(' '))});
 var cases=state.modelPracticeType==='model'||state.modelPracticeType==='tutorial'?[]:allCases.filter(function(x){return categoryModelNames.indexOf(x.model)>=0&&matches([x.model,x.vendor,x.kind,x.title,x.summary,(x.tags||[]).join(' ')].join(' '))});
 var tutorials=state.modelPracticeType==='model'||state.modelPracticeType==='demo'?[]:officialGuides.filter(function(x){return x.official===true&&!/接口|模型卡/i.test(x.type||'')&&categoryModelNames.indexOf(x.model)>=0&&tutorialTypes.test([x.type,x.title].join(' '))&&matches([x.model,x.title,x.type,x.description].join(' '))});
 var modelCards=filteredModels.length?'<div class="practice-category">模型卡片 <span>'+filteredModels.length+'</span></div><div class="practice-grid">'+filteredModels.map(function(x){return '<article class="practice-card"><div class="timeline-meta"><span class="pill">'+esc(x.vendor)+'</span></div><h3>'+esc(x.model)+'</h3><p>'+esc(x.summary)+'</p><div class="practice-tags">'+Array.from(new Set((x.tags||[]).filter(function(tag){return tag!==x.vendor&&tag!==x.model&&tag!==x.kind}))).map(function(tag){return '<span class="pill">'+esc(tag)+'</span>'}).join('')+'</div><div class="practice-links">'+(x.officialUrl?'<a href="'+safeUrl(x.officialUrl)+'" target="_blank" rel="noopener noreferrer">模型说明 ↗</a>':'')+(x.demoUrl?'<a href="'+safeUrl(x.demoUrl)+'" target="_blank" rel="noopener noreferrer">官方演示 ↗</a>':'')+(x.entryUrl?'<a href="'+safeUrl(x.entryUrl)+'" target="_blank" rel="noopener noreferrer">前往体验 ↗</a>':'')+(x.apiUrl?'<a href="'+safeUrl(x.apiUrl)+'" target="_blank" rel="noopener noreferrer">官方接口 ↗</a>':x.apiStatus?'<span class="pill">'+esc(x.apiStatus)+'</span>':'')+(x.modelFamilyId?'<button type="button" class="text-link" data-model-open="'+esc(x.modelFamilyId)+'"'+(x.modelVersionId?' data-model-version="'+esc(x.modelVersionId)+'"':'')+'>模型库详情 →</button>':x.modelLinkStatus==='unresolved'?'<span class="pill">目录版本待核验</span>':'')+'</div></article>'}).join('')+'</div>':'';
 var caseCards=cases.length?'<div class="practice-category">官方演示 / 宣传片 <span>'+cases.length+'</span></div><div class="practice-grid">'+cases.map(function(x){return '<article class="practice-card"><div class="timeline-meta"><span class="pill blue">'+esc(x.kind)+'</span><span class="pill">'+esc(x.model)+'</span></div><h3>'+esc(x.title)+'</h3><p>'+esc(x.summary)+'</p><div class="practice-tags">'+Array.from(new Set((x.tags||[]).filter(function(tag){return tag!==x.vendor&&tag!==x.model&&tag!==x.kind}))).map(function(tag){return '<span class="pill">'+esc(tag)+'</span>'}).join('')+'</div><div class="practice-links"><a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">打开官方演示 ↗</a></div></article>'}).join('')+'</div>':'';
 var tutorialCards=tutorials.length?'<div class="practice-category">官方教程 <span>'+tutorials.length+'</span></div><div class="practice-grid">'+tutorials.map(function(x){return '<article class="practice-card"><div class="timeline-meta"><span class="pill green">'+esc(x.model)+'</span><span class="pill">'+esc(x.type)+'</span></div><h3>'+esc(x.title)+'</h3><p>'+esc(x.description||'查看厂商官方教程与使用说明。')+'</p><div class="practice-links"><a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">打开教程 ↗</a></div></article>'}).join('')+'</div>':'';
 var practiceAudio=['全部音频','音乐','语音','综合音频'].includes(category),categoryTabs=categoryNames.map(function(x){var active=x==='全部音频'?practiceAudio:category===x;return '<button class="practice-category-tab '+(active?'active':'')+'" aria-pressed="'+active+'" data-practice-category="'+esc(x)+'">'+(x==='全部音频'?'音频':x==='图片'?'图像':x)+'</button>'}).join(''),practiceSub=practiceAudio?'<div class="tabs audio-sub-tabs" role="group" aria-label="音频资料子分类">'+['全部音频','音乐','语音','综合音频'].map(function(x){return '<button class="tab '+(category===x?'active':'')+'" aria-pressed="'+(category===x)+'" data-practice-category="'+x+'">'+(x==='音乐'?'音乐生成':x)+'</button>'}).join('')+'</div>':'';
 var filterTabs=[['all','全部'],['model','模型卡'],['demo','官方演示'],['tutorial','教程'],['prompt','提示词'],['select','模型选型']].map(function(x){return '<button class="filter-chip '+(state.modelPracticeType===x[0]?'active':'')+'" aria-pressed="'+(state.modelPracticeType===x[0])+'" data-practice-type="'+x[0]+'">'+x[1]+'</button>'}).join('');
 var emptyMessage=state.modelPracticeType==='all'?'当前分类下没有匹配资料。':'当前'+category+'分类下暂无'+({model:'模型卡',demo:'官方演示',tutorial:'教程'}[state.modelPracticeType]||'资料')+'；可切换“全部”查看其他内容。';
 return pageHead('教程与案例','官方教程、演示、提示词与模型选型。',''+categoryModelNames.length+' 个模型 · '+cases.length+' 个演示 · '+tutorials.length+' 份教程')+'<div class="practice-category-tabs" role="group" aria-label="模型类型">'+categoryTabs+'</div>'+practiceSub+'<div class="practice-toolbar"><span>资料</span><div class="filter-row">'+filterTabs+'</div></div><details class="source-health"><summary>资料来源与链接检查</summary><p>模型卡保留接口入口，教程区收录提示词指南、使用说明和创作流程。'+esc(linkStatusText)+'</p></details>'+(state.modelPracticeType==='prompt'?promptResources(category):state.modelPracticeType==='select'?modelSelection(category):(tutorialCards+caseCards+modelCards||empty(emptyMessage)))+'<div class="footer"><span>按模型类型分开展示 · 来源为厂商官网与官方文档</span><span>内容整理 '+esc(state.modelPractice.updatedAt||'')+'</span></div>'
}
function platformCardSummary(p){
 var note=String(p.note||'');
 var modelNames=(p.modelMentions||[]).concat(p.modelFamilyMentions||[]).map(function(x){return x.matchedName||''}).filter(Boolean);
 if(!note||!modelNames.length)return note||'官方创作入口。';
 var parts=note.split(/([。；;])/),kept=[];
 for(var i=0;i<parts.length;i+=2){var phrase=(parts[i]||'')+(parts[i+1]||'');if(!modelNames.some(function(name){return phrase.toLowerCase().indexOf(name.toLowerCase())>=0}))kept.push(phrase)}
 return kept.join('').trim().replace(/^[；;，,。\s]+|[；;，,。\s]+$/g,'')||'进入官方平台体验创作功能。';
}
function platformFavorites(){try{var x=JSON.parse(localStorage.getItem('radar.platform-favorites-v1')||'[]');return Array.isArray(x)?x.filter(function(id){return typeof id==='string'}):[]}catch(e){return []}}
function platformCard(p){
 var related=(p.relatedLinks||[]).filter(function(x){return x.url}),regional=/^(国内站|海外站)$/;
 var mainLabel=regional.test(p.primaryLabel||'')?(p.primaryLabel==='国内站'?'国内入口':'海外入口'):'打开平台';
 var mainLinks='<span class="platform-action"><a href="'+safeUrl(p.url)+'" target="_blank" rel="noopener noreferrer">'+mainLabel+' ↗</a></span>',secondarySites=[];
 related.forEach(function(x){
  if(regional.test(x.label||'')&&regional.test(p.primaryLabel||'')){
   var label=x.label==='国内站'?'国内入口':'海外入口';
   mainLinks+='<span class="platform-action"><a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">'+label+' ↗</a></span>';
  }else secondarySites.push('<a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.label||'其他入口')+' ↗</a>');
 });
 var modelLinks=modelMentionLinks(p).replace(/>查看 /g,'>').replace(/ 详情 ↗</g,' ↗</g');
 var modelBlock=modelLinks?'<div class="platform-more-group"><span class="platform-more-label">关联模型</span><div class="platform-more-links">'+modelLinks+'</div></div>':'';
 var siteBlock=secondarySites.length?'<div class="platform-more-group"><span class="platform-more-label">其他官方入口</span><div class="platform-more-links">'+secondarySites.join('')+'</div></div>':'';
 var programScopes=[];[['国内',p.creatorPrograms&&p.creatorPrograms.domestic],['海外',p.creatorPrograms&&p.creatorPrograms.overseas],['全球',p.creatorPrograms&&p.creatorPrograms.global]].forEach(function(scope){var entries=Array.isArray(scope[1])?scope[1]:scope[1]?[scope[1]]:[];entries.forEach(function(entry){if(entry&&entry.url)programScopes.push([scope[0],entry])})});
 var programLinks=programScopes.map(function(x){
  var program=x[1],name=program.programName||program.type||'官方创作者计划',uncertain=/待确认|待核实|暂未找到|无法确认|未能确认|未独立核验/.test(program.note||''),region=uncertain?'':'<span class="platform-action-label">'+x[0]+'</span>';
  return '<span class="platform-action">'+region+'<a href="'+safeUrl(program.url)+'" target="_blank" rel="noopener noreferrer" title="'+esc(program.note||name)+'">'+esc(name)+'</a>'+(uncertain?'<span class="platform-action-label">地区待核实</span>':'')+(program.sourceUrl&&program.sourceUrl!==program.url?'<a href="'+safeUrl(program.sourceUrl)+'" target="_blank" rel="noopener noreferrer" title="官方来源依据">来源依据 ↗</a>':'')+'</span>';
 }).join('');
 var programBlock=programLinks?'<div class="platform-more-group"><span class="platform-more-label">官方计划</span><div class="platform-more-links">'+programLinks+'</div></div>':'';
 var moreBody='<div class="platform-more-group"><span class="platform-more-label">工具类型</span><p class="platform-more-note">'+esc(p.type||'AI 创作工具')+'</p></div>'+modelBlock+siteBlock+programBlock;
 var summary=platformCardSummary(p);
 var saved=platformFavorites().includes(p.id),favorite='<button type="button" class="platform-favorite" data-platform-favorite="'+esc(p.id)+'" aria-label="'+esc((saved?'取消收藏 ':'收藏 ')+p.name)+'" aria-pressed="'+saved+'" title="'+(saved?'取消收藏':'收藏')+'">'+'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.5l2.6 5.27 5.82.85-4.21 4.1.99 5.8L12 16.78l-5.2 2.74.99-5.8-4.21-4.1 5.82-.85L12 3.5Z"/></svg></button>';return '<article class="platform-card"><div class="card-top"><div class="card-brand">'+brandBox(p.name,p.url,p.logoKey||p.logo)+'<div class="card-title">'+esc(p.name)+'</div></div>'+(saved?'<span class="platform-status common">已收藏</span>':'')+favorite+'</div><p class="card-note" title="'+esc(summary)+'">'+esc(summary)+'</p><div class="card-foot"><div class="platform-actions">'+mainLinks+'</div><details class="platform-more"><summary>更多信息</summary><div class="platform-more-body">'+moreBody+'</div></details></div></article>'
}
function platformHasOfficialEntry(platform){
 if((platform.categories||[]).indexOf('social')>=0)return true;
 try{var u=new URL(platform.url);return u.protocol==='https:'&&!!u.hostname}catch(e){return false}
}
function visiblePlatformItems(){return (state.platforms||[]).filter(platformHasOfficialEntry)}
function platformsPage(){
 var cats=[['image','图像','image'],['video','视频','video'],['music','音乐','music'],['text','文字','type'],['aggregate','聚合平台','layers'],['social','社交媒体','megaphone'],['opensource','开源创新雷达','layers']];
 if(!cats.some(function(x){return x[0]===state.platformCategory}))state.platformCategory='video';
 var visible=visiblePlatformItems(),favorites=platformFavorites(),items=visible.filter(function(p){return (p.categories||[]).indexOf(state.platformCategory)>=0&&matches([p.name,p.type,p.note].join(' '))});items.sort(function(a,b){return Number(favorites.includes(b.id))-Number(favorites.includes(a.id))});
 var tabs=cats.map(function(x){return '<button class="platform-tab '+(state.platformCategory===x[0]?'active':'')+'" aria-pressed="'+(state.platformCategory===x[0])+'" data-platform-cat="'+x[0]+'">'+icon(x[2])+x[1]+'</button>'}).join('');
 if(state.platformCategory==='opensource')return repositoryRadarPage(tabs);
 var category=cats.find(function(x){return x[0]===state.platformCategory})[1];
 return pageHead('创作工具','已收藏的工具排在前面 · 直达官方平台。',new Set(visible.map(function(p){return p.name})).size+' 个工具 · '+visible.filter(function(p){return favorites.includes(p.id)}).length+' 个已收藏')+'<div class="platform-tabs">'+tabs+'</div><div class="section-head"><div><h2>'+category+'</h2></div><span class="head-meta">'+items.length+' 个平台</span></div><div class="platform-grid">'+(items.length?items.map(platformCard).join(''):empty('这个分类暂时没有官方入口的工具。'))+'</div>'
}

