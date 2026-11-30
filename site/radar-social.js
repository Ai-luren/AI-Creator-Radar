// Verified social accounts and follower snapshot presentation.
function publishedSocialAccount(a){return !!a&&a.status==='verified'&&safeUrl(a.url)!=='#'}
function socialAccountState(a){return publishedSocialAccount(a)?'已核验主页':'暂无已核实主页'}
function socialFollowerValue(a){return a&&a.status==='verified'&&typeof a.followers==='number'&&Number.isFinite(a.followers)&&a.followers>=0?a.followers:null}
function socialFollowerTotal(accounts){var seen=new Set(),values=[];accounts.forEach(function(a){var n=socialFollowerValue(a);if(n===null)return;var key=a.platform+'|'+(safeUrl(a.url)==='#'?a.handle:safeUrl(a.url));if(seen.has(key))return;seen.add(key);values.push(n)});return {count:values.length,total:values.reduce(function(a,b){return a+b},0)}}
function socialFollowerFormat(n){return n>=10000?Number((n/10000).toFixed(1)).toLocaleString('zh-CN')+'万':n.toLocaleString('zh-CN')}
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
 var dates=resultAccounts.filter(function(a){return typeof a.followers==='number'}).map(function(a){var m=String(a.snapshotLabel||'').match(/\d{4}-\d{2}-\d{2}/);return m?m[0]:''}).filter(Boolean).sort(),latest=dates[dates.length-1]||'';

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
 body='<div class="social-v3-status"><span>'+rows.length+' 个品牌 · '+snapshots+' 个已知粉丝快照 · 粉丝合计'+(overall.count?'：<strong>约 '+socialFollowerFormat(overall.total)+'</strong>':'：—')+'</span></div>'+(rows.length?'<div class="social-matrix-wrap"><table class="social-matrix"><thead><tr><th scope="col">品牌</th>'+visiblePlatforms.map(function(p){return '<th scope="col">'+esc(p)+'</th>'}).join('')+'<th scope="col">粉丝合计</th></tr></thead><tbody>'+rows.slice(page*size,(page+1)*size).map(brandRow).join('')+'</tbody></table></div><div class="social-matrix-footer"><span>第 '+(page*size+1)+'–'+Math.min(rows.length,(page+1)*size)+' / '+rows.length+' 个品牌</span><span>当前筛选合计：<strong>'+(overall.count?'约 '+socialFollowerFormat(overall.total):'—')+'</strong></span><span><button type="button" data-social-page="-1" '+(page===0?'disabled':'')+'>上一页</button> '+(page+1)+' / '+pages+' <button type="button" data-social-page="1" '+(page===pages-1?'disabled':'')+'>下一页</button></span></div>':empty('当前筛选没有匹配品牌。'));

 }
 return pageHead('官方账号监控','各平台粉丝快照 · 点击数字访问官方主页。',latest?'最近粉丝快照 '+esc(latest):'暂无粉丝快照')+
 '<div class="social-v3-controls"><div class="social-filter-row"><div class="filter-row">'+categoryTabs+'</div><div class="social-filter-selects" role="group" aria-label="平台与排序"><label class="social-platform-filter">平台<select data-social-platform-filter aria-label="按社交平台筛选">'+platformOptions+'</select></label><label class="social-platform-filter">排序<select data-social-sort aria-label="粉丝排序">'+sortOptions+'</select></label></div></div></div>' +body+
 '<details class="source-health"><summary>监控范围与数据口径</summary><p>粉丝数为各平台主页快照，不代表实时值。仅展示已核验主页及有效快照；暂无已核实主页不代表账号不存在。合计仅加总当前筛选范围内已核验、已读取的粉丝/订阅快照；同一主页在合计中去重，但不同平台可能有重复用户，不代表独立受众人数。缺失快照不按零计。</p><p>当前筛选 '+resultAccounts.length+' 个账号位；数据更新 '+esc(state.social.updatedAt||'待确认')+'。</p></details>';
}

