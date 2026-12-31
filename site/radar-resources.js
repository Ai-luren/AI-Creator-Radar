// Creator opportunities, tutorials, model selection, and creation tools.
function contestStatus(x,now){
 var today=chinaDay(now),age=calendarAge(x.deadlineDate,now),closed=x.deadlineAt?now.getTime()>=Date.parse(x.deadlineAt):age>1;
 if(closed)return {key:'closed',label:'已截止'};
 if(x.startDate&&today<x.startDate)return {key:'unknown',label:'尚未开始'};
 if(!x.deadlineDate)return {key:'unknown',label:'截止待确认'};
 if(!x.deadlineAt&&age>=0)return {key:'unknown',label:'截止时区待确认'};
 if(x.review==='partner-announcement')return {key:'unknown',label:'需核对主办方'};
 return {key:'window',label:x.deadlineAt&&Date.parse(x.deadlineAt)-now.getTime()<86400000?'24小时内截止':'正在征集'};
}
function stableCreatorKey(url){var h=2166136261;for(var ch of String(url||'')){h=Math.imul(h^ch.codePointAt(0),16777619)}return (h>>>0).toString(16)}
function creatorReachability(url){
 var norm=String(url||'').split('#')[0],result=(state.creatorLinkStatus.results||[]).find(function(x){return x.url===norm});
 var label=result?({'available':'链接能打开','restricted':'访问受限','missing':'链接可能失效','server-error':'服务器异常','unknown':'无法确认'}[result.status]||'未确认'):'未检测';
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
function publishedContest(x){return !!x&&['official-page','official-post'].includes(x.review)&&safeUrl(x.sourceUrl)!=='#'}
// Contests running on an organiser's own page that have no written-up entry yet.
function liveContestMarkup(now){
 var known=(state.opportunityData.items||[]).flatMap(function(x){return [x.sourceUrl,x.entryUrl]});
 var rows=(state.opportunityDiscovery.candidates||[]).filter(function(x){return x.live&&safeUrl(x.url)!=='#'&&!known.includes(x.url)&&calendarAge(x.lastSeenAt,now)<=3&&matches(x.name+' '+x.sourceName)});
 return rows.length?'<article class="practice-card contest-series contest-live"><h3>平台官方页面上正在进行的其他比赛</h3><ul>'+rows.map(function(x){return '<li>'+creatorAnchor(x.url,x.name)+' <small>'+esc(x.sourceName)+' · '+esc(chinaDay(x.firstSeenAt))+' 发现</small></li>'}).join('')+'</ul><p class="creator-note">自动收录，奖金和截止日期看活动页。</p></article>':'';
}
function creatorProgress(){try{return JSON.parse(localStorage.getItem('radar-creator-progress-v1')||'{}')||{}}catch(e){return {}}}
function progressSelect(id){var selected=creatorProgress()[id]||'none';return '<label class="creator-progress"><span>我的进度</span><select data-creator-progress="'+esc(id)+'" aria-label="我的申请或投稿进度">'+[['none','未跟进'],['watch','关注'],['prepare','准备中'],['submitted','已提交'],['done','已结束']].map(function(p){return '<option value="'+p[0]+'" '+(selected===p[0]?'selected':'')+'>'+p[1]+'</option>'}).join('')+'</select></label>'}
function creatorAnchor(url,label){return safeUrl(url)!=='#'?'<a class="text-link" href="'+safeUrl(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':''}
function creatorTabs(items,attr,active){return '<div class="tabs creator-tabs" role="group" aria-label="创作资源筛选">'+items.map(function(x){return '<button type="button" class="tab '+(active===x[0]?'active':'')+'" aria-pressed="'+(active===x[0])+'" '+attr+'="'+esc(x[0])+'">'+esc(x[1])+'</button>'}).join('')+'</div>'}
function opportunitySelect(items,key,label){return '<label class="compact-select opportunity-select">'+esc(label)+'<select data-opportunity-select="'+esc(key)+'" aria-label="'+esc(label)+'">'+items.map(function(x){return '<option value="'+esc(x[0])+'"'+(state[key]===x[0]?' selected':'')+'>'+esc(x[1])+'</option>'}).join('')+'</select></label>'}
function opportunitiesPage(){
 var now=new Date(),programs=creatorPrograms(),contests=(state.opportunityData.items||[]).filter(publishedContest),regions={domestic:'国内登记',overseas:'海外登记',global:'全球 / 国际登记'},reviewLabels={'official-page':'已看过官方规则','official-post':'官方公告 · 完整规则看活动页','official-indexed':'官方索引摘要 · 细则待打开','partner-announcement':'合作方公告 · 待复核'};
 var common='<div class="opportunity-toolbar">'+creatorTabs([['contests','AI 创作比赛'],['programs','CPP / 创作者计划']],'data-opportunity-tab',state.opportunityTab)+opportunitySelect([['all','全部地区'],['domestic','国内'],['overseas','海外'],['global','全球 / 国际']],'opportunityRegion','地区')+'</div>';
 var regionMatch=function(r){return state.opportunityRegion==='all'||state.opportunityRegion===r};
 var body='',matchedContests=contests.filter(function(x){return regionMatch(x.region)}),matchedPrograms=programs.filter(function(x){return regionMatch(x.scope)}),upcoming=matchedContests.filter(function(x){var days=-calendarAge(x.deadlineDate,now);return days>=0&&days<7&&contestStatus(x,now).key==='window'}).length,open=matchedPrograms.filter(function(x){return programReview(x,now).key==='window'}).length;
 var snapshot='<div class="opportunity-summary summary-grid" aria-label="当前地区机会摘要"><div><small>近7天按公告截止</small><strong>'+upcoming+'</strong></div><div><small>正在征集</small><strong>'+matchedContests.filter(function(x){return contestStatus(x,now).key==='window'}).length+'</strong></div><div><small>已核验开放计划</small><strong>'+open+'</strong></div><div><small>计划状态待确认</small><strong>'+matchedPrograms.filter(function(x){return programReview(x,now).key==='unknown'}).length+'</strong></div></div>';
 if(state.opportunityTab==='contests'){
  var list=contests.filter(function(x){var st=contestStatus(x,now);return regionMatch(x.region)&&(state.opportunityCategory==='all'||state.opportunityCategory===x.category)&&(state.opportunityStatus==='all'||state.opportunityStatus===st.key)&&matches([x.title,x.organizer,x.requirements,x.category].join(' '))}).sort(function(a,b){var aClosed=contestStatus(a,now).key==='closed',bClosed=contestStatus(b,now).key==='closed';return Number(aClosed)-Number(bClosed)||String(a.deadlineDate||'9999').localeCompare(String(b.deadlineDate||'9999'))});
  body='<div class="opportunity-toolbar">'+opportunitySelect([['all','全部类型'],['video','视频'],['image','图像'],['music','音乐']],'opportunityCategory','类型')+opportunitySelect([['all','全部状态'],['window','正在征集'],['unknown','待确认'],['closed','已截止']],'opportunityStatus','状态')+'</div><p class="creator-note">是否截止按公告日期算；官方没写时区的会标「待确认」。投稿前请再看一遍官方规则和地区要求。</p>'+(state.opportunityData.series||[]).map(function(g){var rows=list.filter(function(x){return x.series===g.id&&contestStatus(x,now).key!=='closed'});return rows.length>1?'<article class="practice-card contest-series"><h3>'+esc(g.title)+'</h3><p>'+esc(g.summary)+'</p><p class="creator-note">'+rows.map(function(x){return esc(x.organizer.split('×')[0].trim())}).join('、')+'</p>'+creatorAnchor(g.sourceUrl,'可灵官方公告')+'</article>':''}).join('')+liveContestMarkup(now)+'<div class="creator-list">'+(list.map(function(x){var st=contestStatus(x,now);return '<article class="creator-row"><div class="creator-when"><strong>'+esc(x.deadlineDate||'待确认')+'</strong><span class="creator-status '+st.key+'">'+esc(st.label)+'</span><small>'+esc(x.deadlineAt?'北京时间 '+overviewTime(x.deadlineAt):'原公告日期 · 时区未注明')+'</small></div><div class="creator-main"><div class="overview-row-meta">'+esc([x.organizer,categoryName(x.category),regions[x.region]||x.region].join(' · '))+'</div><h3>'+esc(x.title)+'</h3><p>'+esc(x.requirements)+'</p><p class="creator-note">'+esc(x.reward||'奖励待确认')+' · '+esc(reviewLabels[x.review]||'待复核')+' · '+esc(x.checkedAt)+'</p></div><div class="creator-actions">'+creatorAnchor(x.sourceUrl,'规则 / 公告')+(x.entryUrl!==x.sourceUrl?creatorAnchor(x.entryUrl,'赛事入口'):'')+(x.secondSource&&x.secondSource!==x.entryUrl?creatorAnchor(x.secondSource,'补充来源'):'') +creatorReachability(x.sourceUrl)+progressSelect('contest-'+x.id)+'</div></article>'}).join('')||empty('没有匹配赛事，可调整筛选。'))+'</div><details class="source-health"><summary>我们从哪里找比赛</summary><p>仅展示已读取官方原文的赛事；投稿前仍需核对最新主办方规则、截止时间、费用与授权。</p><div class="practice-links">'+(state.opportunityData.discoverySources||[]).map(function(x){return creatorAnchor(x.url,x.name)}).join('')+'</div></details>';
 }else{
  var rows=programs.filter(function(x){return regionMatch(x.scope)&&(state.programKind==='all'||x.kind===state.programKind)&&matches([x.platform,x.name,x.type,x.note].join(' '))});
  body='<div class="opportunity-toolbar">'+opportunitySelect([['all','全部计划'],['cpp','CPP / 合作伙伴'],['other','其他创作者 / 大使']],'programKind','计划类型')+'</div>'+'<p class="creator-note">官方状态核验有效期 14 天；申请入口与开放状态分开，自动文本信号不升级为正式状态。申请前核对官方条款及地区资格。</p><div class="creator-list">'+(rows.map(function(x){var review=programReview(x,now),r=x.applicationReview||{};return '<article class="creator-row"><div class="creator-when"><strong>'+esc(x.platform)+'</strong><small>'+esc(regions[x.scope])+'</small><span class="creator-status '+review.key+'">'+esc(review.label)+'</span></div><div class="creator-main"><h3>'+esc(x.name)+'</h3><div class="overview-row-meta">'+esc(x.type||'创作者计划')+' · '+esc(x.provenance)+'</div><p>'+esc(x.note||'请查看计划规则。')+'</p><p class="creator-note">登记检查 '+esc(x.checkedAt||'待确认')+'</p>'+(r.checkedAt?'<p class="creator-note">状态核验 '+esc(r.checkedAt)+' · '+esc(r.note||'')+' '+creatorAnchor(r.sourceUrl,'核验依据')+'</p>':'')+'</div><div class="creator-actions">'+creatorAnchor(x.url,'计划 / 申请入口')+(x.sourceUrl&&x.sourceUrl!==x.url?creatorAnchor(x.sourceUrl,'规则来源'):'') +creatorReachability(x.url)+progressSelect(x.id)+'</div></article>'}).join('')||empty('没有匹配计划。'))+'</div>';
 }
 return pageHead('创作机会','能参加的 AI 比赛和创作者计划，可以记自己的进度。',contests.length+' 个比赛 · '+programs.length+' 个创作者计划')+'<details class="opportunity-summary-disclosure"><summary>机会统计</summary>'+snapshot+'</details>'+common+body+'<div class="footer"><span>进度仅保存在当前浏览器，不提交申请；链接能打开不代表还能报名。</span><span>赛事资料整理 '+esc(state.opportunityData.checkedAt||'待确认')+'</span></div>';
}
function practiceLeaf(x){if(x.category==='音乐')return '音乐';if(x.category!=='音频')return x.category;var f=state.models.find(function(m){return m.id===x.modelFamilyId});return f&&audioLeaf(f)==='speech'||/\b(?:speech|tts)\b/i.test(x.model||'')?'语音':'综合音频'}
function practiceMatches(x,c){if(x.alsoAudio&&['综合音频','全部音频'].includes(c))return true;return c==='全部音频'?['音乐','音频'].includes(x.category):c==='语音'||c==='综合音频'?practiceLeaf(x)===c:x.category===c}

// Curated follow list: identity/reference links, not a live Instagram feed.
function creatorLearningMarkup(){
 var data=state.modelPractice.creatorLearning||{},accounts=(data.accounts||[]).filter(function(x){return matches([x.name,x.handle,x.kind,x.focus,x.x].join(' '))}),articles=(data.articles||[]).filter(function(x){return matches([x.title,x.type,x.summary].join(' '))});
 var link=function(url,label){return url&&safeUrl(url)!=='#'?'<a href="'+safeUrl(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':''};
 var card=function(kind,title,summary,links){return '<article class="practice-card"><div class="timeline-meta"><span class="pill blue">'+esc(kind)+'</span></div><h3>'+esc(title)+'</h3><p>'+esc(summary)+'</p><div class="practice-links">'+links+'</div></article>'};
 var renderAccountCards=function(items){return items.map(function(x){return card(x.kind,x.name+(x.handle?' · @'+x.handle:''),x.focus,link(x.url,'Instagram 关注 @'+x.handle)+link(x.x,'X 关注 @'+String(x.x||'').split('/').pop())+link(x.evidence,x.evidenceLabel||'作品与身份来源')+(x.extraLinks||[]).map(function(item){return link(item.url,item.label)}).join(''))}).join('')};
 var motionAccounts=accounts.filter(function(x){return x.group==='motion'}),otherAccounts=accounts.filter(function(x){return x.group!=='motion'});
 var articleCards=articles.map(function(x){return card(x.type,x.title,x.summary,link(x.url,'阅读原文')+link(x.profile,'X 关注主页')+link(x.related,x.relatedLabel||'相关来源')+(x.extraLinks||[]).map(function(item){return link(item.url,item.label)}).join(''))}).join('');
 return '<p class="page-desc">整理日期 '+esc(data.updatedOn||'')+' · 账号入口来自公开职业资料、作品来源或用户提供；Instagram 近期帖子未直接读取，不是实时动态，也不表示已关注。</p>'+
 (motionAccounts.length?'<div class="practice-category">标题 / 品牌动效设计师 <span>'+motionAccounts.length+'</span></div><div class="practice-grid">'+renderAccountCards(motionAccounts)+'</div>':'')+
 (articleCards?'<div class="practice-category">实战教程与标题动画 <span>'+articles.length+'</span></div><div class="practice-grid">'+articleCards+'</div>':'')+
 (otherAccounts.length?'<div class="practice-category">AI 影像创作者 · Instagram / X <span>'+otherAccounts.length+'</span></div><div class="practice-grid">'+renderAccountCards(otherAccounts)+'</div>':'')+
 (!accounts.length&&!articleCards?empty('没有匹配的创作者或实战资料。'):'');
}

// Maintainer-written filmmaking method; links resolve only to tutorials already listed on this site.
function reviewDeskMarkup(x){
 if(!x||!matches([x.name,x.summary,x.tip,x.prompt].concat(x.steps,x.parts.map(function(p){return p.name+' '+p.detail})).join(' ')))return '';
 return '<section class="review-desk"><div class="practice-category">'+esc(x.name)+'</div><p>'+esc(x.summary)+'</p><div class="desk-map" role="list" aria-label="审片台页面布局">'+x.parts.map(function(p){return '<div role="listitem"><strong>'+esc(p.name)+'</strong><span>'+esc(p.detail)+'</span></div>'}).join('')+'</div><h3>怎么用</h3><ol>'+x.steps.map(function(s){return '<li>'+esc(s)+'</li>'}).join('')+'</ol><p class="desk-tip">'+esc(x.tip)+'</p><details><summary>让 AI 帮你做一个：看提示词</summary><div class="prompt-row"><pre data-research-brief>'+esc(x.prompt)+'</pre><button type="button" class="filter-chip" data-copy-research-brief>复制提示词</button></div></details></section>';
}
function filmMethodMarkup(){
 var m=state.modelPractice.filmMethod||{},listed=state.tutorials.concat((state.modelPractice.creatorLearning||{}).articles||[]);
 var steps=(m.steps||[]).map(function(x,i){return Object.assign({no:i+1,links:(x.refs||[]).map(function(url){return listed.find(function(t){return t.url===url})}).filter(Boolean)},x)}).filter(function(x){return matches([x.name,x.do,x.good,x.avoid].concat(x.links.map(function(t){return t.title})).join(' '))});
 var principles=(m.principles||[]).filter(function(x){return matches(x.name+' '+x.detail)}),checks=(m.checklist||[]).filter(function(x){return matches(x.name+' '+x.detail)}),desk=reviewDeskMarkup(m.reviewDesk);
 if(!steps.length&&!principles.length&&!checks.length&&!desk)return empty('没有匹配的做片方法。');
 return '<div class="method-lead"><h2>'+esc(m.title)+'</h2><p>'+esc(m.summary)+'</p></div>'+
 (steps.length?'<ol class="practice-grid method-steps">'+steps.map(function(x){return '<li class="practice-card"><h3><span class="method-no">'+x.no+'</span>'+esc(x.name)+'</h3><p>'+esc(x.do)+'</p><dl><dt>做到这样算好</dt><dd>'+esc(x.good)+'</dd><dt>别这样做</dt><dd>'+esc(x.avoid)+'</dd></dl>'+(x.links.length?'<div class="practice-links method-links">'+x.links.map(function(t){return '<a href="'+safeUrl(t.url)+'" target="_blank" rel="noopener noreferrer">'+esc(t.title)+' ↗</a>'}).join('')+'</div>':'')+'</li>'}).join('')+'</ol>':'')+desk+
 (principles.length?'<div class="practice-category">三条原则</div><div class="practice-grid">'+principles.map(function(x){return '<article class="practice-card"><h3>'+esc(x.name)+'</h3><p>'+esc(x.detail)+'</p></article>'}).join('')+'</div>':'')+
 (checks.length?'<div class="practice-category">出片前检查</div><dl class="method-checks">'+checks.map(function(x){return '<div><dt>'+esc(x.name)+'</dt><dd>'+esc(x.detail)+'</dd></div>'}).join('')+'</dl>':'')+
 '<div class="footer"><span>本站整理的通用做法，不是厂商官方教程；每步链接是可参考的公开案例。</span><span>整理日期 '+esc(m.updatedOn||'')+'</span></div>';
}
function filmMethodEntry(){
 var m=state.modelPractice.filmMethod;if(!m||!matches([m.title,m.summary].concat(m.steps.map(function(x){return x.name})).join(' ')))return '';
 return '<button type="button" class="method-entry" data-practice-type="method"><span><strong>'+esc(m.title)+'</strong><small>'+esc(m.steps.map(function(x){return x.name}).join(' → ')+(m.reviewDesk?'；另附'+m.reviewDesk.name+'的提示词':''))+'</small></span><span class="text-link">看六步做法 →</span></button>';
}

// Animation technique glossary: what it looks like, wording to copy, and where to learn it.
function animationTermsMarkup(){
 var m=state.modelPractice.animationTerms||{},link=function(x){return '<a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.title)+' ↗</a>'};
 var groups=(m.groups||[]).map(function(g){return {name:g.name,terms:g.terms.filter(function(x){return matches([g.name,x.name,x.en,x.looks,x.write,x.avoid].join(' '))})}}).filter(function(g){return g.terms.length});
 var tips=(m.tips||[]).filter(function(x){return matches(x.name+' '+x.detail)}),hits=(m.hits||[]).filter(function(x){return matches([x.title,x.by,x.platform,x.note].join(' '))}),skills=(m.skills||[]).filter(function(x){return matches(['skill',x.name,x.by,x.does,x.use].join(' '))});
 if(!groups.length&&!tips.length&&!hits.length&&!skills.length)return empty('没有匹配的动画手法。');
 return '<div class="method-lead"><h2>'+esc(m.title)+'</h2><p>'+esc(m.summary)+'</p></div>'+
 groups.map(function(g){return '<div class="practice-category">'+esc(g.name)+' <span>'+g.terms.length+'</span></div><div class="practice-grid term-grid">'+g.terms.map(function(x){return '<article class="practice-card"><h3>'+esc(x.name)+' <small>'+esc(x.en)+'</small></h3><p>'+esc(x.looks)+'</p><div class="prompt-row"><pre data-research-brief>'+esc(x.write)+'</pre><button type="button" class="filter-chip" data-copy-research-brief>复制提示词</button></div><p class="term-avoid"><strong>容易出错：</strong>'+esc(x.avoid)+'</p><div class="practice-links method-links">'+x.refs.map(link).join('')+'</div></article>'}).join('')+'</div>'}).join('')+
 (tips.length?'<div class="practice-category">怎么用</div><dl class="method-checks term-tips">'+tips.map(function(x){return '<div><dt>'+esc(x.name)+'</dt><dd>'+esc(x.detail)+((x.refs||[]).length?' '+x.refs.map(link).join(' '):'')+'</dd></div>'}).join('')+'</dl>':'')+
 (skills.length?'<div class="practice-category">可灵 4.5 Skill <span>'+skills.length+'</span></div><p class="page-desc">'+esc(m.skillsNote)+'</p><div class="practice-grid">'+skills.map(function(x){return '<article class="practice-card"><div class="timeline-meta"><span class="pill '+(x.use==='可商用'?'green':'amber')+'">'+esc(x.use)+'</span><span class="pill">'+esc(x.by)+'</span></div><h3>'+esc(x.name)+'</h3><p>'+esc(x.does)+'</p><p class="term-avoid"><strong>许可：</strong>'+esc(x.license)+'</p><div class="practice-links">'+link({title:/github/.test(x.url)?'去 GitHub 拿':'去视频页拿',url:x.url})+(x.videoUrl?link({title:'看作者讲解',url:x.videoUrl}):'')+'</div></article>'}).join('')+'</div>':'')+
 (hits.length?'<div class="practice-category">可灵 4.5 热门视频 <span>'+hits.length+'</span></div><p class="page-desc">'+esc(m.hitsNote)+'</p>'+Array.from(new Set(hits.map(function(x){return x.platform}))).map(function(name){return '<h3 class="term-platform">'+esc(name)+'</h3><dl class="method-checks term-hits">'+hits.filter(function(x){return x.platform===name}).map(function(x){return '<div><dt>'+esc(x.count)+'</dt><dd>'+link(x)+'<br>'+esc(x.by)+(x.note?'<br>'+esc(x.note):'')+'</dd></div>'}).join('')+'</dl>'}).join(''):'')+
 '<div class="footer"><span>提示词由本站按公开教程整理改写，还没有逐条生成验证。</span><span>整理日期 '+esc(m.updatedOn||'')+'</span></div>';
}
function animationTermsEntry(){
 var m=state.modelPractice.animationTerms;if(!m)return '';var names=m.groups.flatMap(function(g){return g.terms.map(function(x){return x.name})});if(!matches([m.title,m.summary].concat(names).join(' ')))return '';
 return '<button type="button" class="method-entry" data-practice-type="terms"><span><strong>'+esc(m.title)+'</strong><small>'+esc(m.groups.map(function(g){return g.name}).join('、'))+'；附提示词、可灵 4.5 Skill 和热门视频</small></span><span class="text-link">看 '+names.length+' 个手法 →</span></button>';
}

// Hand-recorded films first in line, then the ones collected from official channels; one address is one film.
var filmCategories={video:'视频',image:'图片',music:'音乐',audio:'音频',speech:'音频','3d':'3D'};
function launchFilmRows(){
 var own=(state.modelPractice.cases||[]).filter(function(x){return x.launchFilm===true}),seen=new Set(own.map(function(x){return x.url})),names={};
 own.forEach(function(x){if(x.modelVersionId)names[x.modelVersionId]=x.model});
 return own.concat(((state.launchFilms||{}).items||[]).filter(function(x){return !seen.has(x.url)&&!(x.byHand&&own.length)}).map(function(x){return {model:names[x.modelVersionId]||x.modelName,publisher:x.brand,publishedOn:x.day,dateKind:x.kind==='官网视频'?'发现日':'发布日',title:x.title,summary:'',linkKind:x.kind==='官宣帖'?'官方发布帖':x.kind==='官网视频'?'官方产品页':'视频原页',url:x.url,modelFamilyId:x.modelFamilyId,modelVersionId:x.modelVersionId,category:filmCategories[x.category]||'视频',platform:x.platform}}));
}
// One line per model: who published films for it, over the given days.
function launchFilmGroups(days,t){
 var groups=new Map();launchFilmRows().filter(function(x){return withinDays(x.publishedOn,days,t)&&matches([x.model,x.publisher,x.title].join(' '))}).forEach(function(x){if(!groups.has(x.model))groups.set(x.model,[]);groups.get(x.model).push(x)});
 return Array.from(groups).map(function(g){return {model:g[0],rows:g[1].sort(function(a,b){return String(b.publishedOn).localeCompare(String(a.publishedOn))}),brands:Array.from(new Set(g[1].map(function(x){return x.publisher.split(' · ')[0].replace(/-official$/,'')})))}}).sort(function(a,b){return b.rows[0].publishedOn.localeCompare(a.rows[0].publishedOn)||b.brands.length-a.brands.length});
}
function launchFilmMarkup(rows){
 // Newest model first; inside one, films a person described come before collected titles.
 var groups=new Map();rows.slice().sort(function(a,b){return String(b.publishedOn||'').localeCompare(String(a.publishedOn||''))}).forEach(function(x){if(!groups.has(x.model))groups.set(x.model,[]);groups.get(x.model).push(x)});groups.forEach(function(g,k){groups.set(k,g.filter(function(x){return x.summary}).concat(g.filter(function(x){return !x.summary})))});
 var links=function(x){var label=x.linkKind==='视频原页'?'观看官方原片':x.linkKind==='官方发布帖'?'打开官方发布帖':x.linkKind==='官方账号入口'?'打开官方账号':'打开官方产品页';return '<a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>'+(x.breakdownUrl?'<a href="'+safeUrl(x.breakdownUrl)+'" target="_blank" rel="noopener noreferrer">第三方逐镜拆解 ↗</a>':'')+(x.sourceUrl?'<a href="'+safeUrl(x.sourceUrl)+'" target="_blank" rel="noopener noreferrer">官方说明 ↗</a>':'')+(x.modelFamilyId?'<button type="button" class="text-link" data-model-open="'+esc(x.modelFamilyId)+'" data-model-version="'+esc(x.modelVersionId||'')+'">模型卡 →</button>':'')};
 return Array.from(groups).map(function(pair){return '<div class="practice-category">'+esc(pair[0])+' <span>'+pair[1].length+'</span></div>'+filmGrid(pair[1].map(function(x){return '<article class="practice-card launch-film-card"><div class="timeline-meta"><span class="pill blue">'+esc(x.publisher||x.vendor)+'</span><span class="pill">'+esc(x.linkKind)+'</span><span class="timeline-date">'+esc(x.publishedOn||'')+' · '+esc(x.dateKind||'归档日期')+(x.duration?' · '+esc(x.duration):'')+'</span></div><h3>'+esc(x.title)+'</h3>'+(x.summary?'<p>'+esc(x.summary)+'</p>':'')+(x.study?'<p><strong>学习点：</strong>'+esc(x.study)+'</p>':'')+'<div class="practice-links">'+links(x)+'</div></article>'}))}).join('')
}
function filmGrid(cards){return '<div class="practice-grid">'+cards.slice(0,6).join('')+'</div>'+(cards.length>6?'<details class="more"><summary>其余 '+(cards.length-6)+' 条</summary><div class="practice-grid">'+cards.slice(6).join('')+'</div></details>':'')}
function modelPracticePage(){
 var models=practiceModels(),allCases=state.modelPractice.cases||[],tutorialTypes=/教程|指南|skill|工作流|course|academy/i,category=state.practiceCategory||'视频';
 var linkCounts=(state.modelResourceStatus||{}).counts||{},linkStatusText=state.modelResourceStatus.checkedAt?'官方链接检查 '+date(state.modelResourceStatus.checkedAt)+'：'+(linkCounts.available||0)+' 可访问 · '+(linkCounts.restricted||0)+' 受限 · '+((linkCounts.unknown||0)+(linkCounts['server-error']||0))+' 无法确认 · '+(linkCounts.missing||0)+' 失效':'官方链接检查等待每日任务首次运行。';
 if(category==='音频')category='全部音频';var categoryNames=['视频','图片','大语言模型','全部音频'];
 var categoryModels=models.filter(function(x){return practiceMatches(x,category)});
 var categoryModelNames=categoryModels.map(function(x){return x.model});
 var filteredModels=state.modelPracticeType==='demo'||state.modelPracticeType==='tutorial'?[]:categoryModels.filter(function(x){return matches([x.model,x.vendor,x.summary,(x.tags||[]).join(' ')].join(' '))});
 var cases=state.modelPracticeType==='model'||state.modelPracticeType==='tutorial'?[]:allCases.filter(function(x){return !x.launchFilm&&categoryModelNames.indexOf(x.model)>=0&&matches([x.model,x.vendor,x.kind,x.title,x.summary,(x.tags||[]).join(' ')].join(' '))});
 var launchFilms=launchFilmRows().filter(function(x){return x.category===category&&matches([x.model,x.publisher,x.kind,x.title,x.summary,x.study].join(' '))});
 var tutorials=state.modelPracticeType==='model'||state.modelPracticeType==='demo'?[]:state.tutorials.filter(function(x){return x.official===true&&!/接口|模型卡/i.test(x.type||'')&&(x.workflow===true?category==='视频':categoryModelNames.includes(x.model))&&tutorialTypes.test([x.type,x.title].join(' '))&&matches([x.model,x.title,x.type,x.description].join(' '))});
 var modelCards=filteredModels.length?'<div class="practice-category">模型卡片 <span>'+filteredModels.length+'</span></div><div class="practice-grid">'+filteredModels.map(function(x){return '<article class="practice-card"><div class="timeline-meta"><span class="pill">'+esc(x.vendor)+'</span></div><h3>'+esc(x.model)+'</h3><p>'+esc(x.summary)+'</p><div class="practice-tags">'+Array.from(new Set((x.tags||[]).filter(function(tag){return tag!==x.vendor&&tag!==x.model&&tag!==x.kind}))).map(function(tag){return '<span class="pill">'+esc(tag)+'</span>'}).join('')+'</div><div class="practice-links">'+(x.officialUrl?'<a href="'+safeUrl(x.officialUrl)+'" target="_blank" rel="noopener noreferrer">模型说明 ↗</a>':'')+(x.demoUrl?'<a href="'+safeUrl(x.demoUrl)+'" target="_blank" rel="noopener noreferrer">官方演示 ↗</a>':'')+(x.entryUrl?'<a href="'+safeUrl(x.entryUrl)+'" target="_blank" rel="noopener noreferrer">前往体验 ↗</a>':'')+(x.apiUrl?'<a href="'+safeUrl(x.apiUrl)+'" target="_blank" rel="noopener noreferrer">官方接口 ↗</a>':x.apiStatus?'<span class="pill">'+esc(x.apiStatus)+'</span>':'')+(x.modelFamilyId?'<button type="button" class="text-link" data-model-open="'+esc(x.modelFamilyId)+'"'+(x.modelVersionId?' data-model-version="'+esc(x.modelVersionId)+'"':'')+'>模型库详情 →</button>':x.modelLinkStatus==='unresolved'?'<span class="pill">目录版本待核验</span>':'')+'</div></article>'}).join('')+'</div>':'';
 var caseCards=cases.length?'<div class="practice-category">官方演示 / 宣传片 <span>'+cases.length+'</span></div><div class="practice-grid">'+cases.map(function(x){return '<article class="practice-card"><div class="timeline-meta"><span class="pill blue">'+esc(x.kind)+'</span><span class="pill">'+esc(x.model)+'</span></div><h3>'+esc(x.title)+'</h3><p>'+esc(x.summary)+'</p><div class="practice-tags">'+Array.from(new Set((x.tags||[]).filter(function(tag){return tag!==x.vendor&&tag!==x.model&&tag!==x.kind}))).map(function(tag){return '<span class="pill">'+esc(tag)+'</span>'}).join('')+'</div><div class="practice-links"><a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">打开官方演示 ↗</a></div></article>'}).join('')+'</div>':'';
 var tutorialCards=tutorials.length?'<div class="practice-category">官方教程与工作流 <span>'+tutorials.length+'</span></div><div class="practice-grid">'+tutorials.map(function(x){return '<article class="practice-card"><div class="timeline-meta"><span class="pill green">'+esc(x.model)+'</span><span class="pill">'+esc(x.type)+'</span></div><h3>'+esc(x.title)+'</h3><p>'+esc(x.description||'查看厂商官方教程与使用说明。')+'</p><div class="practice-links"><a href="'+safeUrl(x.url)+'" target="_blank" rel="noopener noreferrer">打开教程 ↗</a></div></article>'}).join('')+'</div>':'';
 var practiceAudio=['全部音频','音乐','语音','综合音频'].includes(category),categoryTabs=categoryNames.map(function(x){var active=x==='全部音频'?practiceAudio:category===x;return '<button class="practice-category-tab '+(active?'active':'')+'" aria-pressed="'+active+'" data-practice-category="'+esc(x)+'">'+(x==='全部音频'?'音频':x==='图片'?'图像':x)+'</button>'}).join(''),practiceSub=practiceAudio?'<div class="tabs audio-sub-tabs" role="group" aria-label="音频资料子分类">'+['全部音频','音乐','语音','综合音频'].map(function(x){return '<button class="tab '+(category===x?'active':'')+'" aria-pressed="'+(category===x)+'" data-practice-category="'+x+'">'+(x==='音乐'?'音乐生成':x)+'</button>'}).join('')+'</div>':'';
 var filterTabs=[['all','全部'],['method','做片方法'],['terms','动画手法'],['model','模型卡'],['demo','官方演示'],['launch','新品宣传片'],['tutorial','教程'],['creators','创作者与实战']].filter(function(x){return !['method','terms','creators'].includes(x[0])||category==='视频'}).map(function(x){return '<button class="filter-chip '+(state.modelPracticeType===x[0]?'active':'')+'" aria-pressed="'+(state.modelPracticeType===x[0])+'" data-practice-type="'+x[0]+'">'+x[1]+'</button>'}).join('');
 var emptyMessage=state.modelPracticeType==='all'?'当前分类下没有匹配资料。':'当前'+category+'分类下暂无'+({model:'模型卡',demo:'官方演示',tutorial:'教程'}[state.modelPracticeType]||'资料')+'；可切换“全部”查看其他内容。';
 if(state.modelPracticeType==='launch')return pageHead('教程与案例','按模型对比原厂与平台新品宣传片、发布帖。仅链接公开原始来源，不将宣发样例视作实测。','共 '+launchFilms.length+' 条')+'<div class="practice-category-tabs" role="group" aria-label="模型类型">'+categoryTabs+'</div>'+practiceSub+'<div class="practice-toolbar"><span>资料</span><div class="filter-row">'+filterTabs+'</div></div>'+(launchFilmMarkup(launchFilms)||empty('当前分类没有匹配的官方宣传片。'))+'<div class="footer"><span>日期为发布或标注归档日期，源帖入口与完整视频入口分开。</span></div>';
 if(state.modelPracticeType==='method'&&category==='视频')return pageHead('教程与案例','把一条片子从想法做到成片的六步。','')+'<div class="practice-category-tabs" role="group" aria-label="模型类型">'+categoryTabs+'</div><div class="practice-toolbar"><span>资料</span><div class="filter-row">'+filterTabs+'</div></div>'+filmMethodMarkup();
 if(state.modelPracticeType==='terms'&&category==='视频')return pageHead('教程与案例','动画手法叫什么、长什么样、提示词怎么写。','')+'<div class="practice-category-tabs" role="group" aria-label="模型类型">'+categoryTabs+'</div><div class="practice-toolbar"><span>资料</span><div class="filter-row">'+filterTabs+'</div></div>'+animationTermsMarkup();
 if(state.modelPracticeType==='creators'&&category==='视频')return pageHead('教程与案例','创作者关注清单与实战学习资源。','')+'<div class="practice-category-tabs" role="group" aria-label="模型类型">'+categoryTabs+'</div><div class="practice-toolbar"><span>资料</span><div class="filter-row">'+filterTabs+'</div></div>'+creatorLearningMarkup();
 return pageHead('教程与案例','官方教程与演示。',''+categoryModelNames.length+' 个模型 · '+cases.length+' 个演示 · '+tutorials.length+' 份教程')+'<div class="practice-category-tabs" role="group" aria-label="模型类型">'+categoryTabs+'</div>'+practiceSub+'<div class="practice-toolbar"><span>资料</span><div class="filter-row">'+filterTabs+'</div></div><details class="source-health"><summary>资料来源与链接检查</summary><p>接口见模型卡。'+esc(linkStatusText)+'</p></details>'+(((category==='视频'&&state.modelPracticeType==='all'?filmMethodEntry()+animationTermsEntry():'')+(state.modelPracticeType==='all'&&launchFilms.length?'<button type="button" class="method-entry" data-practice-type="launch"><span><strong>新品宣传片</strong><small>按模型对比各厂商发布片、官方展示与发布帖</small></span><span class="text-link">'+launchFilms.length+' 条 →</span></button>':'')+tutorialCards+caseCards+modelCards)||empty(emptyMessage))+'<div class="footer"><span>按模型类型分开展示 · 来源为厂商官网与官方文档</span><span>内容整理 '+esc(state.modelPractice.updatedAt||'')+'</span></div>'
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
 var cats=[['image','图像','image'],['video','视频','video'],['music','音乐','music'],['text','文字','type'],['aggregate','聚合平台','layers'],['social','社交媒体','megaphone']];
 if(!cats.some(function(x){return x[0]===state.platformCategory}))state.platformCategory='video';
 var visible=visiblePlatformItems(),favorites=platformFavorites(),items=visible.filter(function(p){return (p.categories||[]).indexOf(state.platformCategory)>=0&&matches([p.name,p.type,p.note].join(' '))});items.sort(function(a,b){return Number(favorites.includes(b.id))-Number(favorites.includes(a.id))});
 var tabs=cats.map(function(x){return '<button class="platform-tab '+(state.platformCategory===x[0]?'active':'')+'" aria-pressed="'+(state.platformCategory===x[0])+'" data-platform-cat="'+x[0]+'">'+icon(x[2])+x[1]+'</button>'}).join('');
 var category=cats.find(function(x){return x[0]===state.platformCategory})[1];
 return pageHead('创作工具','已收藏的工具排在前面 · 直达官方平台。',new Set(visible.map(function(p){return p.name})).size+' 个工具 · '+visible.filter(function(p){return favorites.includes(p.id)}).length+' 个已收藏')+'<div class="platform-tabs">'+tabs+'</div><div class="section-head"><div><h2>'+category+'</h2></div><span class="head-meta">'+items.length+' 个平台</span></div><div class="platform-grid">'+(items.length?items.map(platformCard).join(''):empty('这个分类暂时没有官方入口的工具。'))+'</div>'
}

