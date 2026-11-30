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
// Research hypotheses are curated separately from API metadata. A public repo
// or SPDX identifier is not a production adoption decision.
function repositoryRadarPage(tabs){
 var data=state.repoRadar||{},discovery=data.researchDiscovery||{},categories={image:'图像',video:'视频',audio:'音频',workflow:'工作流 / Skills',component:'工程组件',prompt:'提示词',music:'音乐',tts:'语音',skills:'Skills',commercial:'广告', 'image-video':'图像 / 视频'};
 function valid(x){try{var u=new URL(x.url);return u.protocol==='https:'&&u.hostname==='github.com'&&!u.username&&!u.password&&u.pathname.replace(/\/$/,'').toLowerCase()===('/'+x.repo).toLowerCase()&&!x.archived}catch(e){return false}}
 function matched(x){return matches([x.name,x.repo,x.description,x.researchCategory,x.category,x.research&&x.research.idea].join(' '))}
 function license(x){return x.license&&x.license!=='NOASSERTION'?'仓库许可证 '+x.license:'许可证待核验'}
 function row(x,curated){
  var r=x.research||{},delta=x.observedStarChange,change=delta&&Number.isInteger(delta.delta)?' · 观测增量 '+(delta.delta>0?'+':'')+delta.delta+'（'+String(delta.from).slice(0,10)+' 至 '+String(delta.to).slice(0,10)+'）':'';
  return '<article class="creator-row"><div class="creator-when"><strong>'+esc(categories[x.researchCategory||x.category]||'创作参考')+'</strong><small>'+esc(x.pushedAt?'推送 '+String(x.pushedAt).slice(0,10):'推送日期未知')+'</small></div><div class="creator-main"><h3>'+esc(x.name||x.repo)+'</h3><div class="overview-row-meta">'+esc(x.repo+' · '+license(x)+(Number.isInteger(x.stars)?' · '+x.stars.toLocaleString('zh-CN')+' Stars':'')+change)+'</div><p>'+esc(x.description||'')+'</p>'+(r.idea?'<p><strong>产品构想：</strong>'+esc(r.idea)+'</p><small>'+esc(r.caution||'')+'</small>':'')+'<div class="practice-tags"><span class="pill">'+esc(curated?(r.review==='readme-reviewed'?'README 已阅读':r.review==='metadata-reviewed'?'元数据已核对':'既有精选'):'候选 · '+x.provider)+'</span><span class="pill">'+esc(x.metadataStatus==='cached'?'保留缓存 · 未刷新':curated&&x.metadataStatus!=='ok'?'元数据待更新':'不代表可商用集成')+'</span></div></div><div class="creator-actions">'+creatorLink(x.url,'GitHub')+(r.evidenceUrl?creatorLink(r.evidenceUrl,'研究依据'):'')+(x.liveUrl?creatorLink(x.liveUrl,'体验入口'):'')+'</div></article>';
 }
 var curated=(data.items||[]).filter(x=>valid(x)&&matched(x)),focused=curated.filter(x=>x.research),other=curated.filter(x=>!x.research);
 var candidates=(discovery.items||[]).filter(x=>valid(x)&&matched(x)).sort((a,b)=>String(b.metadataCheckedAt||'').localeCompare(String(a.metadataCheckedAt||'')));
 return pageHead('创作工具','开源创新雷达 · 从可用技术到产品功能','研究参考，不是集成结论')+'<div class="platform-tabs">'+tabs+'</div><section class="launch-section"><div class="section-head"><div><h2>产品创新精选</h2><p>按实际创作任务整理的项目、可借鉴方向与采用限制。</p></div><span class="head-meta">'+focused.length+' 项</span></div><div class="creator-list">'+(focused.map(x=>row(x,true)).join('')||empty('研究精选待资源采集上线。'))+'</div></section><section class="launch-section"><div class="section-head"><div><h2>近期发现 · 创作相关 GitHub 项目</h2><p>优先复用 AIHOT / AIPick 已精选的原始链接，否则定向搜索近期有推送的相关仓库。仅元数据发现，非 GitHub 热榜，不自动运行代码。</p></div><span class="head-meta">'+esc(discovery.lastSuccessAt?overviewTime(discovery.lastSuccessAt):'首次发现待运行')+'</span></div>'+(discovery.error?'<p class="creator-note">发现暂不可用，保留旧记录：'+esc(discovery.error)+'</p>':'')+'<div class="creator-list">'+(candidates.map(x=>row(x,false)).join('')||empty('当前没有已获取元数据的匹配候选；不表示没有相关项目。'))+'</div></section><details class="source-health"><summary>既有提示词与创作索引 · '+other.length+' 项</summary><div class="creator-list">'+other.map(x=>row(x,true)).join('')+'</div></details>';
}

