// Verified social accounts and follower snapshot presentation.
function publishedSocialAccount(a){return !!a&&a.status==='verified'&&safeUrl(a.url)!=='#'}
// Cloud-read YouTube counts sit in their own file; the newer of the two snapshots wins.
function youtubeFollowers(){var y=state.youtube||{};((state.social||{}).brands||[]).forEach(function(b){(b.accounts||[]).forEach(function(a){var n=a.platform==='YouTube'&&a.status==='verified'&&y[a.url];if(n&&n.day>=String(a.snapshotLabel||'').slice(0,10))Object.assign(a,{followers:n.followers,followersDisplay:n.followersDisplay,snapshotLabel:n.day+' · YouTube 公开主页快照'})})})}
function socialSnapshotDates(accounts){function last(yt){return accounts.filter(function(a){return typeof a.followers==='number'&&(a.platform==='YouTube')===yt}).map(function(a){return (String(a.snapshotLabel||'').match(/\d{4}-\d{2}-\d{2}/)||[''])[0]}).sort().pop()||''}
 var y=last(true),o=last(false);return !y&&!o?'暂无粉丝数':'粉丝数更新于 '+(y&&o&&y!==o?'YouTube '+y+' · 其他平台 '+o:y||o)}
function socialAccountState(a){return publishedSocialAccount(a)?'已核验主页':'暂无已核实主页'}
function socialFollowerValue(a){return a&&a.status==='verified'&&typeof a.followers==='number'&&Number.isFinite(a.followers)&&a.followers>=0?a.followers:null}
function socialFollowerTotal(accounts){var seen=new Set(),values=[];accounts.forEach(function(a){var n=socialFollowerValue(a);if(n===null)return;var key=a.platform+'|'+(safeUrl(a.url)==='#'?a.handle:safeUrl(a.url));if(seen.has(key))return;seen.add(key);values.push(n)});return {count:values.length,total:values.reduce(function(a,b){return a+b},0)}}
function socialFollowerFormat(n){return n>=10000?Number((n/10000).toFixed(1)).toLocaleString('zh-CN')+'万':n.toLocaleString('zh-CN')}
// Direct content permalinks only; never treat an account or search page as a post.
function socialContentPlatform(value){
 var safe=creatorOriginalUrl(value);if(!safe)return '';
 var u=new URL(safe),h=u.hostname.toLowerCase().replace(/^www\./,''),p=u.pathname;
 if(['x.com','twitter.com'].includes(h)&&/^\/[a-z0-9_]{1,15}\/status\/\d+\/?$/i.test(p))return 'X';
 if(h==='bilibili.com'&&/^\/video\/(?:BV[a-z0-9]+|av\d+)\/?$/i.test(p))return 'B站';
 if(h==='douyin.com'&&/^\/video\/\d+\/?$/.test(p))return '抖音';
 if(h==='xiaohongshu.com'&&/^\/(?:explore|discovery\/item)\/[a-f0-9]+\/?$/i.test(p))return '小红书';
 if(h==='mp.weixin.qq.com'&&(/^\/s\/[a-z0-9_-]+\/?$/i.test(p)||(p==='/s'&&u.searchParams.get('__biz')&&u.searchParams.get('mid'))))return '微信公众号';
 if((h==='youtube.com'&&p==='/watch'&&/^[a-z0-9_-]{11}$/i.test(u.searchParams.get('v')||''))||(h==='youtu.be'&&/^\/[a-z0-9_-]{11}\/?$/i.test(p)))return 'YouTube';
 if(h==='instagram.com'&&/^\/(?:p|reel)\/[a-z0-9_-]+\/?$/i.test(p))return 'Instagram';
 if(h==='tiktok.com'&&/^\/@[^/]+\/video\/\d+\/?$/.test(p))return 'TikTok';
 return '';
}
function publishedSocialPost(p){
 if(!p||p.verificationStatus!=='verified-direct-link'||!/^\d{4}-\d{2}-\d{2}$/.test(p.publishedLabel||'')||!socialContentPlatform(p.url))return false;
 return !!p.sourceUrl&&newsUrlKey(p.sourceUrl)===newsUrlKey(p.url);
}
function socialContentRows(social,batches,now){
 var rows=[],seen=new Map(),brands=social.brands||[];
 function add(row){
  var platform=socialContentPlatform(row.url);
  if(!platform||!withinDays(row.day,7,new Date(now))||!row.title)return;
  var k=[row.brand,newsUrlKey(row.url)].join('|'),old=seen.get(k);
  if(old&&old.rank<=row.rank)return;
  var item=Object.assign({},row,{platform:platform});
  if(old)rows[rows.indexOf(old)]=item;else rows.push(item);
  seen.set(k,item);
 }
 (social.posts||[]).forEach(function(p){
  var brand=brands.find(function(b){return b.id===p.brandId});
  if(!brand||!publishedSocialPost(p))return;
  add({brand:brand.name,day:p.publishedLabel,title:p.title,url:p.url,summary:p.note||'',proof:'已核验原帖快照',rank:0,category:brand.category||'模型厂商'});
 });
 // Reuse competitor classifiers; an aggregate original link is a reading
 // lead even when the publisher account matches the verified directory.
 (batches||[]).forEach(function(batch){
  (batch.items||[]).forEach(function(x){
   if(!x||!x.publishedAt||!Number.isFinite(Date.parse(x.publishedAt))||Date.parse(x.publishedAt)>now||!withinDays(x.publishedAt,7,new Date(now))||!socialContentPlatform((x.links||{}).original)||(x.links||{}).story)return;
   var official=competitorOfficialXLead(x,social);
   var reports=[{item:x,story:false,providers:[batch.provider]}];
   competitorBriefRows({},reports,{brands:brands,posts:[]},now).forEach(function(r){
    var brand=brands.find(function(b){return String(b.name||'').replace(/\s+AI$/i,'').toLowerCase()===r.brand.toLowerCase()});
    var kind=competitorEventType(r.title);
    if(!brand||(!official&&!['模型接入','产品 / 功能','宣发 / 演示','下架 / 停服通知'].includes(kind)))return;
    add({brand:brand.name,day:r.day,title:r.title,url:r.url,summary:typeof x.summary==='string'?x.summary.slice(0,280):'',proof:official&&official.brand===r.brand?'官方账号链接匹配 · 聚合线索':'相关社媒报道 · 非官方确认',provider:batch.provider,rank:official&&official.brand===r.brand?1:2,category:brand.category||'模型厂商'});
   });
  });
 });
 return rows.sort(function(a,b){return b.day.localeCompare(a.day)||a.rank-b.rank||a.brand.localeCompare(b.brand,'zh-CN')});
}
function socialContentMarkup(rows,platforms,category,region){
 var allowed=platforms.concat(region==='all'||region==='domestic'?['微信公众号']:[]);
 var visible=rows.filter(function(r){return allowed.includes(r.platform)&&(category==='all'||r.category===category)&&matches([r.title,r.brand,r.summary].join(' '))});
 var official=visible.filter(function(r){return r.rank===0});
 function cards(items){return items.slice(0,12).map(function(r){return '<article class="briefing-card"><div class="briefing-headline-copy"><span class="overview-row-meta">'+esc([r.day,r.brand,r.platform,r.proof,r.provider].filter(Boolean).join(' · '))+'</span><strong>'+esc(r.title)+'</strong>'+(r.summary?'<p>'+esc(r.summary)+'</p>':'')+'<div class="briefing-original-links">'+creatorLink(r.url,'查看原文')+'</div></div></article>'}).join('')}
 if(!official.length)return '<p class="page-desc">各家最近发了什么，看 <button type="button" class="text-link" data-view="follow">竞品功能 →</button></p>';
 return '<section class="briefing-digest-section"><div class="section-head"><div><h2>近期官方内容与产品动态</h2><p>近 7 天的新品、功能和演示，只放官方原帖。</p></div><span class="head-meta">'+official.length+' 条官方原帖</span></div><div class="briefing-list">'+cards(official)+'</div>'+'</section>';
}
function socialPage(){
 var brands=state.social.brands||[],platforms=state.social.trackedPlatforms||['抖音','B站','小红书','X','Instagram','TikTok','YouTube','Facebook'],domestic=['抖音','B站','小红书'],foreign=['X','Instagram','TikTok','YouTube','Facebook'];
 var categories=[['all','全部品牌'],['模型厂商','模型厂商'],['模型聚合平台','模型聚合平台']],view='brands';state.socialView=view;
 var visiblePlatforms=state.socialRegion==='domestic'?domestic:state.socialRegion==='international'?foreign:state.socialRegion.indexOf('platform:')===0?[state.socialRegion.slice(9)]:platforms;
 visiblePlatforms=visiblePlatforms.filter(function(p){return platforms.includes(p)});
 var categoryBrands=brands.filter(function(b){return state.socialCategory==='all'||(b.category||'模型厂商')===state.socialCategory});
 var rows=categoryBrands.map(function(b){
  var accounts=(b.accounts||[]).filter(function(a){return visiblePlatforms.includes(a.platform)&&(matches([b.name,b.company,b.focus].join(' '))||(publishedSocialAccount(a)&&matches([a.platform,a.handle,a.verification].join(' '))))});
  return {brand:b,accounts:accounts}
 }).filter(function(x){return x.accounts.length>0});
 var sortKey=state.socialSort||'total';if(sortKey!=='total'&&sortKey!=='priority'&&!visiblePlatforms.includes(sortKey))sortKey='total';
 function rowValue(x){var sum=socialFollowerTotal(sortKey==='total'?x.accounts:x.accounts.filter(function(a){return a.platform===sortKey}));return sum.count?sum.total:-1}
 rows.sort(function(a,b){return (sortKey==='priority'?0:rowValue(b)-rowValue(a))||releasePriority(a.brand.company||a.brand.name)-releasePriority(b.brand.company||b.brand.name)||a.brand.name.localeCompare(b.brand.name,'zh-CN')});
 var resultAccounts=rows.flatMap(function(x){return x.accounts}),snapshots=resultAccounts.filter(function(a){return a.status==='verified'&&typeof a.followers==='number'}).length;

 var categoryTabs=categories.map(function(x){return '<button class="filter-chip '+(state.socialCategory===x[0]?'active':'')+'" aria-pressed="'+(state.socialCategory===x[0])+'" data-social-category="'+x[0]+'">'+x[1]+'</button>'}).join('');
 var platformOptions=[['all','全部平台'],['domestic','国内平台'],['international','海外平台']].concat(platforms.map(function(p){return ['platform:'+p,p]})).map(function(x){return '<option value="'+esc(x[0])+'" '+(state.socialRegion===x[0]?'selected':'')+'>'+esc(x[1])+'</option>'}).join('');
 function link(url,label){return safeUrl(url)!=='#'?'<a href="'+safeUrl(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':''}
 function accountDetails(a){
  var related=(a.relatedPages||[]).map(function(p){return '<p>'+esc(p.handle||'关联主页')+' · '+esc(p.followersDisplay||'未读取')+' '+link(p.url,'主页')+'</p>'}).join('');
  return '<div class="social-account-line"><div><strong>'+esc(a.platform)+'</strong><small>'+esc(a.handle||'—')+'</small></div><div><strong>'+esc(a.status==='none'?'—':a.status==='verified'&&typeof a.followers==='number'?a.followersDisplay||a.followers:'未读取')+'</strong><small>'+esc(socialAccountState(a))+'</small></div><div class="social-account-line-actions">'+link(a.url,a.status==='verified-search'?'搜索入口':a.status==='review'?'候选主页':'账号主页')+'</div><details class="social-line-evidence"><summary>快照与核验依据</summary><p>'+esc(a.snapshotLabel||'暂无快照')+'</p><p>'+esc(a.verification||'暂无核验说明')+'</p>'+(a.activityLabel?'<p>近期作品：'+esc(a.activityLabel)+'</p>':'')+(a.extraMetric?'<p>'+esc(a.extraMetric)+'</p>':'')+(a.note?'<p>'+esc(a.note)+'</p>':'')+link(a.sourceUrl,'核验来源')+related+'</details></div>'
 }
 function brandRow(x,i){
 var b=x.brand,total=socialFollowerTotal(x.accounts),detailId='social-detail-'+i;
 var cells=visiblePlatforms.map(function(p){var a=x.accounts.find(function(y){return y.platform===p}),v=socialFollowerValue(a),label=v!==null?socialFollowerFormat(v):a&&a.status==='verified'?'未采集':'—';var title=publishedSocialAccount(a)?[a.handle,socialAccountState(a),a.snapshotLabel].filter(Boolean).join(' · '):'暂无已核实主页';return '<td data-platform="'+esc(p)+'" title="'+esc(title)+'">'+(publishedSocialAccount(a)?'<a href="'+safeUrl(a.url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(b.name+' '+p+' '+label)+'">'+esc(label)+'</a>':'<span class="social-missing">'+esc(label)+'</span>')+'</td>'}).join('');
 return '<tr class="social-brand-record"><td><button type="button" class="social-brand-button" data-social-detail="'+detailId+'" aria-expanded="false" aria-controls="'+detailId+'"><span class="social-record-brand">'+brandBox(b.name,b.officialSite,b.logoKey)+'<span><strong>'+esc(b.name)+'</strong></span></span><span class="social-record-arrow" aria-hidden="true">'+icon('chevron')+'</span></button></td>'+cells+'<td class="social-total" title="'+esc(total.count?'已知快照合计 '+total.total.toLocaleString('zh-CN')+'':'暂无已知粉丝数据')+'">'+(total.count?'约 '+socialFollowerFormat(total.total):'—')+'<small>'+total.count+'/'+visiblePlatforms.length+' 平台</small></td></tr><tr class="social-matrix-detail" id="'+detailId+'" hidden><td colspan="'+(visiblePlatforms.length+2)+'"><div class="social-record-detail"><p class="page-desc">'+esc(b.focus||'')+' '+link(b.officialSite,'官方网站')+'</p>' +x.accounts.filter(publishedSocialAccount).map(accountDetails).join('')+'</div></td></tr>'
 }
 var body='';
 if(view==='brands'){
  var size=12,pages=Math.max(1,Math.ceil(rows.length/size)),page=Math.max(0,Math.min(state.socialPageIndex||0,pages-1));state.socialPageIndex=page;
 var overall=socialFollowerTotal(resultAccounts);
 var sortOptions=[['total','粉丝合计'],['priority','关注优先']].concat(visiblePlatforms.map(function(p){return [p,p+' 粉丝']})).map(function(o){return '<option value="'+esc(o[0])+'" '+(sortKey===o[0]?'selected':'')+'>'+esc(o[1])+'</option>'}).join('');
 body='<div class="social-v3-status"><span>'+rows.length+' 个品牌 · '+snapshots+' 个有粉丝数的账号 · 粉丝合计'+(overall.count?'：<strong>约 '+socialFollowerFormat(overall.total)+'</strong>':'：—')+'</span></div>'+(rows.length?'<div class="social-matrix-wrap"><table class="social-matrix"><thead><tr><th scope="col">品牌</th>'+visiblePlatforms.map(function(p){return '<th scope="col">'+esc(p)+'</th>'}).join('')+'<th scope="col">粉丝合计</th></tr></thead><tbody>'+rows.slice(page*size,(page+1)*size).map(brandRow).join('')+'</tbody></table></div><div class="social-matrix-footer"><span>第 '+(page*size+1)+'–'+Math.min(rows.length,(page+1)*size)+' / '+rows.length+' 个品牌</span><span>当前筛选合计：<strong>'+(overall.count?'约 '+socialFollowerFormat(overall.total):'—')+'</strong></span><span><button type="button" data-social-page="-1" '+(page===0?'disabled':'')+'>上一页</button> '+(page+1)+' / '+pages+' <button type="button" data-social-page="1" '+(page===pages-1?'disabled':'')+'>下一页</button></span></div>':empty('当前筛选没有匹配品牌。'));

 }
 return pageHead('官方账号监控','各家官方账号在每个平台有多少粉丝。',esc(socialSnapshotDates(resultAccounts)))+
 '<div class="social-v3-controls"><div class="social-filter-row"><div class="filter-row">'+categoryTabs+'</div><div class="social-filter-selects" role="group" aria-label="平台与排序"><label class="social-platform-filter">平台<select data-social-platform-filter aria-label="按社交平台筛选">'+platformOptions+'</select></label><label class="social-platform-filter">排序<select data-social-sort aria-label="粉丝排序">'+sortOptions+'</select></label></div></div></div>' +socialContentMarkup(socialContentRows(state.social,[{provider:'AIHOT',items:(state.aihot||{}).items},{provider:'AIPick',items:(state.aipick||{}).items}],Date.now()),visiblePlatforms,state.socialCategory,state.socialRegion)+body+followedBlock(Date.now())+
 '<details class="source-health"><summary>粉丝数怎么来的</summary><p>粉丝数为各平台主页快照，不代表实时值。仅展示已核验主页及有效快照；暂无已核实主页不代表账号不存在。合计仅加总当前筛选范围内已核验、已读取的粉丝/订阅快照；同一主页在合计中去重，但不同平台可能有重复用户，不代表独立受众人数。缺失快照不按零计。</p><p>当前筛选 '+resultAccounts.length+' 个账号位；数据更新 '+esc(state.social.updatedAt||'待确认')+'。</p></details>';
}

