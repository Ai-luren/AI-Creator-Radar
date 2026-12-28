// Creative cases, campaign calendar and repository research.
// Creative-demand signals are separate from product release facts and upstream hot ranks.
function creativeOriginalPlatform(url){
 try{var u=new URL(creatorOriginalUrl(url)),h=u.hostname.toLowerCase().replace(/^www\./,'');
  if(['x.com','twitter.com'].includes(h)&&/^\/(?:[A-Za-z0-9_]+\/status|i\/web\/status)\/\d+\/?$/.test(u.pathname))return 'X';
  if(h==='instagram.com'&&/^\/(?:reel|reels|p|tv)\/[A-Za-z0-9_-]+\/?$/.test(u.pathname))return 'Instagram';
  if(h==='youtube.com'&&((u.pathname==='/watch'&&/^[A-Za-z0-9_-]{11}$/.test(u.searchParams.get('v')||''))||/^\/shorts\/[A-Za-z0-9_-]{11}\/?$/.test(u.pathname))||h==='youtu.be'&&/^\/[A-Za-z0-9_-]{11}\/?$/.test(u.pathname))return 'YouTube';
  if(h==='tiktok.com'&&/^\/@[^/]+\/(?:video|photo)\/\d+\/?$/.test(u.pathname))return 'TikTok';
  if(h==='douyin.com'&&/^\/video\/\d+\/?$/.test(u.pathname))return '抖音';
  if(h==='xiaohongshu.com'&&/^\/(?:explore|discovery\/item)\/[a-f0-9]+\/?$/i.test(u.pathname))return '小红书';
  if(h==='bilibili.com'&&/^\/video\/(?:BV[A-Za-z0-9]+|av\d+)\/?$/.test(u.pathname))return 'B站';
 }catch(e){}
 return '';
}
// Calendar context alone is not a viral signal. Keep explicit creative artifacts
// while rejecting the software subscription/deal advertisements on the same dates.
function seasonalCreativeCase(item){
 var title=String(item&&item.title||'');
 if(!/黑五|黑色星期五|感恩节|圣诞|万圣节|春节|元旦|跨年|情人节|开斋节|斋月|black friday|cyber monday|thanksgiving|christmas|halloween|lunar new year|new year|valentine|ramadan|eid al-fitr/i.test(title))return false;
 if(/折扣|优惠|优惠券|套餐|积分|充值|限时免费|限免|赠送|抽奖|会员|discount|coupon|subscription|credits?|pricing|giveaway|\d+\s*%\s*off|\b(?:sale|deal)\b/i.test(title))return false;
 return /品牌短片|广告片|创意广告|节日广告|商业广告|商品广告|广告视频|视觉特效|创意视频|短片|动画|漫剧|镜头拆解|分镜|模板制作|brand film|short film|creative ad|holiday ad|product commercial|product reveal|ad creative|commercial video|animation|VFX|visual effects|motion graphics/i.test(title);
}
function creativeDemandRows(batches,now){
 var rows=creatorRows(batches,now),out=[];
 rows.forEach(function(r){
  var x=r.item||{},title=String(x.title||''),url=creatorOriginalUrl((x.links||{}).original),platform=creativeOriginalPlatform(url),published=Date.parse(x.publishedAt||'');
  if(r.story||x.selected!==true||!platform||!Number.isFinite(published)||published>now||!withinDays(x.publishedAt,7,new Date(now))||/折扣|优惠券|限时促销|积分充值|会员套餐|discount|coupon|giveaway|subscription|pricing|\d+\s*%\s*off/i.test(title))return;
  var demand=/爆款|爆火|走红|刷屏|病毒式|热播|热门视频|viral|went viral|trending video|\d[\d.,]*\s*(?:万|亿|million|billion|[mk])?\s*(?:播放|观看|views)/i.test(title);
  var craft=/复刻|模仿|还原|风格|变身|视觉特效|创意视频|短片|动画|漫剧|镜头|分镜|提示词|remake|recreat|style|transformation|VFX|short film|animation|cinematic|prompt/i.test(title);
  var media=/AI|视频|电影|影视|游戏|角色|动画|影像|video|film|game|character|animation|VFX/i.test(title);
  var seasonal=seasonalCreativeCase(x);
  if(!seasonal&&(!media||!(demand&&craft||craft&&(innovationCreativeCase(x)||/(?:照片|图片|图像|photo|image).{0,36}(?:风格|style)|(?:风格|style).{0,36}(?:照片|图片|图像|photo|image)/i.test(title))&&/复刻|模仿|还原|风格|变身|VFX|remake|recreat|style|transformation/i.test(title))))return;
  out.push({title:title,url:url,platform:platform,day:chinaDay(x.publishedAt),time:published,providers:r.providers,reportedTrend:demand,seasonal:seasonal});
 });
 return out.sort(function(a,b){var overseas=function(r){return ['X','Instagram','YouTube','TikTok'].includes(r.platform)};return Number(overseas(b))-Number(overseas(a))||Number(now-b.time<=72*3600000)-Number(now-a.time<=72*3600000)||Number(b.reportedTrend)-Number(a.reportedTrend)||b.time-a.time}).slice(0,12);
}
function creativeCaseResearchHandoff(r,now){
 if(!r||typeof r.title!=='string'||!r.title.trim()||!creatorOriginalUrl(r.url)||creativeOriginalPlatform(r.url)!==r.platform||!Number.isFinite(r.time)||r.time>now||chinaDay(new Date(r.time).toISOString())!==r.day||!withinDays(r.day,7,new Date(now)))return '';
 if(/折扣|优惠券|限时促销|积分充值|会员套餐|discount|coupon|giveaway|subscription|pricing/i.test(r.title))return '';
 var directions=[
  {match:/变身|转场|transformation|transition|VFX|视觉特效/i,axis:'视觉变化与转场',check:'变化前后主体一致性、动作衔接、转场可控性与画面瑕疵。',proposal:'验证可参数化的起止状态、动作与转场模板。'},
  {match:/动画|短片|漫剧|分镜|镜头|animation|short film|storyboard|cinematic/i,axis:'镜头叙事与连续性',check:'人物、场景、道具一致性，叙事可读性与镜头连续性。',proposal:'验证分镜规划、角色参考资产和局部镜头返修。'},
  {match:/广告|商品|product|commercial|brand film/i,axis:'品牌表达与产品保真',check:'产品外形、卖点、文案和落版准确性。',proposal:'验证品牌资产约束和可编辑广告模板。'},
  {match:/风格|style|画风/i,axis:'视觉风格复用',check:'风格一致性、主体保真、可控变化和构图质量。',proposal:'验证风格参考与可复用参数配置。'}
 ];
 var d=directions.find(function(x){return x.match.test(r.title)})||{axis:'创意手法复现',check:'视觉吸引力、叙事表达、可控性、画面瑕疵与可交付比例。',proposal:'验证能否封装为可编辑模板、Skill 或 Agent 工作流。'};
 return ['# 创作案例研究｜'+r.title,'状态：候选实验，非已立项；未实测。','原帖：'+r.url,'报道日期：'+r.day+'｜平台：'+r.platform,'传播证据：'+(r.reportedTrend?'标题含传播线索，播放量未核实。':'创作参考，不是爆款认证。'),'先核对：原帖发布时间、公开指标与素材权利；记录核对时点，无法取得则标为未知。','候选研究方向（仅依据标题，先看片）：'+d.axis,'拆解：记录前3秒钩子、镜头结构、视觉变化、声音和叙事；只描述实际观看到的内容。','固定输入：原创或授权素材、相同创作目标、时长和画幅。','对照：手动创作基线 vs 候选可复用工作流，保持输入与质量标准一致。','质量验收：'+d.check,'效率验收：记录完成耗时、人工干预、重试和可用交付，禁止填写未测量数值。','产品构想：'+d.proposal+' 不假定 Renoise 已具备此功能。','交付：对照样片、真实指标、失败样本、可复用工作流和是否产品化的建议。'].join('\n');
}
function creativeDemandMarkup(batches,now){
 var rows=creativeDemandRows(batches,now).filter(function(r){return matches([r.title,r.platform].join(' '))});
 return '<section class="briefing-digest-section"><div class="section-head"><h2>海外爆款与复刻线索</h2><span class="head-meta">近7天 · '+rows.length+' 条原帖入口</span></div><p class="page-desc">海外平台优先，最近72小时优先，7天内补充；同一时效层优先展示传播线索。国内创意补充。来自已有精选原帖，不是社媒实时播放量榜。标题中的走红或播放量说法仅为报道线索；当前快照没有可核实播放量，不以精选分数代替。热门 IP、人物和音乐优先提炼可授权或原创的风格、镜头、创意与工作流。</p><div class="briefing-list">'+(rows.map(function(r){return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc(r.day+' · '+r.platform+' · '+(now-r.time<=72*3600000?'72小时内':'7天补充')+' · '+(r.reportedTrend?'传播线索 · 播放量待核实':r.seasonal?'节日创意参考 · 非爆款认证':'创作玩法参考 · 非爆款认证'))+'</span><strong>'+esc(r.title)+'</strong></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded"><p><strong>快速研究：</strong>打开原帖核对发布时间与公开播放量；拆解开头、视觉钩子、叙事、镜头和声音；用自有或授权素材复现关键手法；验证是否可封装模板、Skill 或 Agent 工作流。</p><p><strong>活动判断：</strong>核实需求、品牌适配及权利限制，再决定是否制作演示或发起创作者活动。</p>'+creatorLink(r.url,'原帖 / 核对指标')+researchHandoffMarkup(creativeCaseResearchHandoff(r,now))+'</div></details></article>'}).join('')||empty('当前快照暂无匹配创作爆点；未测量 Instagram / X 实际传播，不代表没有热点。'))+'</div><div class="briefing-original-links">'+creatorLink('https://www.revid.ai/search','Revid · 原站爆款搜索')+creatorLink('https://www.instagram.com/explore/','Instagram 探索')+creatorLink('https://x.com/search?q=AI%20video%20viral&src=typed_query&f=live','X 创作热点搜索')+'</div></section>';
}
// A deterministic planning calendar, not a claim that a company has scheduled a campaign.
// Date offsets are planning deadlines, not evidence of completion.
function campaignMilestones(day,days){
 var start=Date.parse(day+'T00:00:00Z');
 if(!Number.isFinite(start)||!Number.isInteger(days))return [];
 return [
  {offset:-30,title:'机会与能力研究',owner:'产品研究',deliverable:'目标市场、用户创作场景、竞品功能、候选模型及工作流、素材授权边界'},
  {offset:-14,title:'产品与工作流准备',owner:'产品 / Agent 工程',deliverable:'可复用模板或 Skill、模型与工具契约、同素材基线及候选方案、异常恢复'},
  {offset:-7,title:'成片与功能验收',owner:'创作 / 工程',deliverable:'示范作品、生成质量及耗时对照、失败样本、局部修改和操作验证'},
  {offset:-3,title:'上线与传播准备',owner:'产品 / 创作者运营',deliverable:'已验证入口、发布素材、官方演示与候选 KOL；地区、授权和时间确认'},
  {offset:0,title:'发布与观察',owner:'产品 / 运营',deliverable:'实际发布状态、用户反馈、有效交付及异常记录；未授权不自动执行活动'},
  {offset:7,title:'复盘与沉淀',owner:'产品 / Agent 工程',deliverable:'经授权的使用数据、成片质量与返工记录、可复用资产/Skills、下一轮修正'}
 ].map(function(m){var until=days+m.offset;return Object.assign({},m,{day:new Date(start+m.offset*86400000).toISOString().slice(0,10),status:until<0?'计划日已过 · 完成未知':until===0?'今日计划 · 待确认':'计划节点'})});
}
function campaignPreparationStage(days){
 if(days<0)return 'D+'+(-days)+' · 复盘与沉淀';
 if(days===0)return 'D-Day · 发布与观察';
 if(days<=3)return 'D-3 · 上线与传播准备';
 if(days<=7)return 'D-7 · 成片与功能验收';
 if(days<=14)return 'D-14 · 产品与工作流准备';
 if(days<=30)return 'D-30 · 机会与能力研究';
 return '提前规划';
}
function campaignResearchHandoff(r){
 return ['# 营销创作研究任务｜'+r.title,'状态：策划候选，非已立项或发布。','日期：'+(r.approx?'预计 ':'')+r.day+'｜市场：'+r.market,'创作机会：'+r.idea,'研究重点：候选模型优势、竞品同类入口、可复用 Agent 工具/Skill、原创或授权素材及创作需求。','当前计划阶段：'+r.stage,'计划节点（日期不表示完成）：'].concat(r.milestones.map(function(m){return '- '+m.day+'｜'+m.title+'｜'+m.owner+'（建议协作）｜'+m.deliverable+'｜'+m.status}),['验收：同素材对照，记录作品质量、可用交付、操作与返工成本；只有取得经授权的实际使用数据才判断用户增长和留存。',r.days<0?'复盘：先确认是否实际开展及取得授权的记录；未开展则只做同类案例研究，不虚构活动或用户数据。':'逾期：先核对已完成事项与可交付范围；时间不足时使用已验证能力或暂缓，不强行上线。',r.approx?'预计日期须按当地公告重算。':'日期和市场活动须按当地公告复核。']).join('\n');
}
function creativeCampaignCalendar(now){
 var today=chinaDay(new Date(now).toISOString()),start=Date.parse(today+'T00:00:00Z'),year=Number(today.slice(0,4)),rows=[];
 function add(day,title,market,idea,source,priority,approx){
  var left=Math.round((Date.parse(day+'T00:00:00Z')-start)/86400000);if(!Number.isInteger(left)||left<-7||left>90)return;
  rows.push({day:day,title:title,market:market,idea:idea,source:source||'',priority:priority||(/中国电商|^中国$|^国内及适用市场$/.test(market)?'domestic':'global'),approx:!!approx,days:left,stage:campaignPreparationStage(left),milestones:campaignMilestones(day,left)});
 }
 for(var y=year-1;y<=year+1;y++){
  [['01-01','元旦 / New Year','国内外','跨年与新年主题宣传、年度回顾'],
   ['02-14','情人节','国内外','情感故事、礼品广告及个性化祝福'],
   ['03-17','St. Patrick’s Day','爱尔兰及相关海外市场','绿色主题、原创节庆视觉'],
   ['07-04','Independence Day','美国','美国市场夏季主题及品牌活动'],
   ['05-01','劳动节','国内及适用市场','职业人物与品牌故事'],
   ['06-18','618 营销节点','中国电商','商品广告、批量短视频、促销创意素材'],
   ['10-01','国庆节','中国','旅行、品牌及节日主题内容'],
   ['10-31','Halloween','适用海外市场','奇幻角色、变装、氛围特效模板'],
   ['11-11','双11营销节点','中国电商','商品卖点短片、批量创意广告'],
   ['12-25','Christmas','适用国内外市场','节日广告、礼品故事、冬季风格模板']].forEach(function(e){add(y+'-'+e[0],e[1],e[2],e[3])});
  var first=new Date(Date.UTC(y,10,1)),thanks=1+((4-first.getUTCDay()+7)%7)+21;
  var friday=new Date(Date.UTC(y,10,thanks+1)).toISOString().slice(0,10),monday=new Date(Date.UTC(y,10,thanks+4)).toISOString().slice(0,10);
  add(new Date(Date.UTC(y,10,thanks)).toISOString().slice(0,10),'Thanksgiving','美国','感恩节品牌故事、家庭主题及假日广告');
  var mayFirst=new Date(Date.UTC(y,4,1)),juneFirst=new Date(Date.UTC(y,5,1));
  add(new Date(Date.UTC(y,4,1+(7-mayFirst.getUTCDay())%7+7)).toISOString().slice(0,10),'Mother’s Day','美国及采用同日的市场','礼品、家庭与情感故事');
  add(new Date(Date.UTC(y,5,1+(7-juneFirst.getUTCDay())%7+14)).toISOString().slice(0,10),'Father’s Day','美国及采用同日的市场','家庭故事、礼品及品牌创意');
  add(friday,'Black Friday 营销节点','适用海外市场','商品广告、品牌活动视频及创作者演示');
  add(monday,'Cyber Monday 营销节点','适用海外市场','数码产品宣传、网页与交互动效素材');
 }
 var lunarSource='https://www.info.gov.hk/gia/general/202605/15/P2026051400300p.htm';
 [['2027-02-06','春节 / Lunar New Year','春节祝福、国风角色、品牌团圆故事'],['2027-04-05','清明','尊重文化语境的春季创作'],['2027-06-09','端午节','传统文化、节令产品与视觉风格'],['2027-09-15','中秋节','团圆、礼品广告、月夜主题']].forEach(function(e){add(e[0],e[1],'中国及适用市场',e[2],lunarSource)});
 add('2027-02-08','Ramadan 预计开始','中东及全球穆斯林社群','尊重文化习俗的家庭、餐饮和节期内容；当地日期待确认','https://www.islamic-relief.org.uk/giving/islamic-giving/ramadan/ramadan-timetable/','global',true);
 add('2027-03-10','Eid al-Fitr 预计日期','中东及全球穆斯林社群','尊重文化习俗的祝福、家庭及节日视觉；当地日期待确认','https://www.islamic-relief.org.uk/giving/islamic-giving/ramadan/ramadan-timetable/','global',true);
 add('2027-03-28','Easter Sunday','采用西方教会历法的市场','春季主题、节日创意与品牌故事','https://www.info.gov.hk/gia/general/202605/15/P2026051400300p.htm','global');
 return rows.sort(function(a,b){return Number(a.days<0)-Number(b.days<0)||Number(a.priority==='domestic')-Number(b.priority==='domestic')||(a.days<0&&b.days<0?b.day.localeCompare(a.day):a.day.localeCompare(b.day))||a.title.localeCompare(b.title)});
}
function creativeCampaignMarkup(now){
 var rows=creativeCampaignCalendar(now).filter(function(r){return matches([r.title,r.market,r.idea].join(' '))});
 if(!rows.length)return '';
 var upcoming=rows.filter(function(r){return r.days>=0}),recent=rows.filter(function(r){return r.days<0});
 function cards(items){
  return '<div class="briefing-list">'+items.map(function(r){return '<article class="briefing-card"><details><summary class="briefing-headline"><span class="briefing-headline-copy"><span class="overview-row-meta">'+esc((r.priority==='domestic'?'国内补充':'海外 / 跨市场')+' · '+(r.approx?'预计 ':'')+r.day+' · '+(r.days===0?'今天':r.days<0?'节点已过 '+(-r.days)+' 天':'还有 '+r.days+' 天')+' · '+r.stage+' · '+r.market)+'</span><strong>'+esc(r.title)+'</strong><span>'+esc(r.idea)+'</span></span><span class="briefing-disclosure">'+icon('chevron')+'</span></summary><div class="briefing-expanded">'+(r.days<0?'<p><strong>复盘候选：</strong>先核实是否实际开展；记录可访问的公开案例、有效手法与经授权的实际反馈。无活动记录时只做创作案例研究，不虚构业绩。</p>':'<p><strong>候选准备：</strong>确定主题与授权素材，制作 Agent 可复用模板、同素材测试、示范视频和活动创意；核对上线资源、用户交付与传播时间。不是已立项活动。</p>')+(r.source?creatorLink(r.source,r.approx?'预计日期参考':'已核对日期依据'):'')+researchHandoffMarkup(campaignResearchHandoff(r))+'</div></details></article>'}).join('')+'</div>';
 }
 return '<section class="briefing-digest-section"><div class="section-head"><h2>节日与营销创作机会</h2><span class="head-meta">海外优先 · 未来90天 + 近7天复盘</span></div><p class="page-desc">海外及跨市场节点优先，国内电商与本地节日补充。日历不代表已安排活动；各地区庆祝日期与文化语境须核对，预计日期以当地公告为准。</p>'+(upcoming.length?cards(upcoming):'')+(recent.length?'<details class="source-health"><summary>最近7天 · 复盘候选 '+recent.length+' 个节点</summary>'+cards(recent)+'</details>':'')+'</section>';
}
// AIHOT's prompt collection: names, our own one-line notes and links. Its full texts need AIHOT's
// written permission before they can be shown on a public site (aihot.news/terms, section 4).
var aihotPrompts=[["学习",[["blind-spots","打破认知盲区","按你现在的水平，每天补一个新知识点"],["explain-twice","双层解释法","同一个概念，通俗版和专业版各讲一次"],["reverse-engineer","反向拆解","分析一个好作品为什么好，适合拆竞品片子"],["deep-research","横纵分析法","快速摸清一家公司、一个行业或一项技术"]]],["想清楚问题",[["socratic-questions","苏格拉底式提问","靠几轮追问找出你真正要解决的问题"],["steelman","双向钢人论证","为正反两方各写出最有力的理由"],["first-principles","第一性原理","从基本事实重新推导做法"],["expert-panel","专家会诊","几位不同专业的「专家」互相找漏洞"],["borrow-solutions","跨领域借解","借用其他行业已有的解法"],["smallest-experiment","用最小实验替代空想","用一周内的小实验代替反复讨论"],["debate","和 AI 辩论","让 AI 当反方，检验你的观点"],["premortem","预演失败","先设想项目失败，再倒推原因"]]],["认识自己",[["hidden-talents","挖掘隐藏天赋","通过对话整理出你的长处"],["life-design","人生设计术","对比几种不同的五年规划"],["meaning-of-life","设计人生的意义","从近期日常里找出重要的事"]]],["写代码",[["fix-the-root-cause","找到根因再修","先定位根本原因，再改代码"],["three-versions","先对齐喜好，再出三版","先问清偏好，再给三个方案，做设计稿也能用"],["question-my-question","别默认我的问题是对的","动手前先检查问题本身有没有问错"],["second-order","推演二阶、三阶影响","改动前先推演连带影响"],["other-fields","去别的领域找最优解","参考其他领域的同类方案"],["assume-its-wrong","先假设方案是错的","先找理由推翻自己的方案"],["legacy-baggage","清掉历史包袱","查历史记录，找出可以删掉的旧设计"],["next-engineer","假设明天有人接手","从新人角度找出难懂的代码"],["slowest-prs","找出最慢的 PR","从近期改动里找出拖慢速度的地方"],["same-mistake-once","同样的坑不踩第二遍","把近期返工的原因写成规则"],["complexity-is-ours","复杂留给系统，别留给用户","按体验原则检查整个产品"],["apple-smooth-motion","动效做到苹果那种丝滑","逐个检查并改进界面动效"],["100x","把一切优化 100 倍","跳出现有做法，重新想怎么提速"]]]];
function promptsPage(){
 var own=(state.promptTemplates.items||[]).filter(function(x){return matches([x.title,x.category,x.body].join(' '))});
 var groups=aihotPrompts.map(function(g){return [g[0],g[1].filter(function(x){return matches([g[0],x[1],x[2]].join(' '))})]}).filter(function(g){return g[1].length});
 return pageHead('提示词','做片子的模板可以直接复制；通用的点开原页复制')+
  (own.length?'<section class="topic-section"><h2>做图、做视频、做音乐 <small>'+own.length+' 条</small></h2>'+own.map(function(x){return '<details class="source-health"><summary>'+esc(x.title)+' · '+esc(x.category)+'</summary><div class="prompt-row"><pre>'+esc(x.body)+'</pre><button type="button" class="filter-chip" data-copy-template="'+esc(x.id)+'">复制</button></div></details>'}).join('')+'</section>':'')+
  (groups.length?'<section class="topic-section"><h2>通用提示词 <small>来自 AIHOT「<a class="text-link" href="https://aihot.news/prompts" target="_blank" rel="noopener noreferrer">Prompt 合集 ↗</a>」，作者卡兹克</small></h2>'+groups.map(function(g){return '<h3 class="practice-category">'+esc(g[0])+' <small>'+g[1].length+' 条</small></h3><div class="practice-grid">'+g[1].map(function(x){return '<article class="practice-card"><h3>'+esc(x[1])+'</h3><p>'+esc(x[2])+'</p><a class="text-link" href="https://aihot.news/prompts/'+esc(x[0])+'" target="_blank" rel="noopener noreferrer">看全文并复制 ↗</a></article>'}).join('')+'</div>'}).join('')+'</section>':'')+
  (own.length||groups.length?'':empty('没有匹配的提示词'));
}
