// One read-only public projection for Radar and briefs; collector provenance stays in its original datasets.
function canonicalRadarEvents(releaseDigest,appUpdates){
 var releases=releaseDigest||{},apps=appUpdates||{},result=new Map(),known=new Map();
 var stages=['announcement','preview','api-availability','model-update'];
 function nameKey(x){return String(x||'').normalize('NFKC').toLowerCase().trim().replace(/[\s\u2010-\u2015-]+/g,' ')}
 function put(row){
  if(!row.title||!/^\d{4}-\d{2}-\d{2}$/.test(row.day||'')||!row.sourceUrl||!row.recordId)return;
  var host;try{var url=new URL(row.sourceUrl);if(url.protocol!=='https:')return;host=url.hostname}catch(e){return}
  row.id=[row.modelFamilyId||'',row.modelVersionId||nameKey(row.title),row.stage,row.platform||(row.stage==='api-availability'?host:''),row.day].map(encodeURIComponent).join(':');
  if(!result.has(row.id))result.set(row.id,row);
 }
 function fromRelease(x,stage,day){
  if(!x.verifiedAt||!x.modelFamilyId||!x.modelVersionId)return;
  var row={day:day,stage:stage,modelFamilyId:x.modelFamilyId,modelVersionId:x.modelVersionId,platform:x.service||x.platform||null,category:x.category,title:x.modelName,summary:x.summary||'',access:x.access||'',sourceUrl:x.url,sourceName:x.sourceName||'',recordId:x.id};
  put(row);
  if(!row.id)return;
  var key=nameKey(row.title),candidate=known.get(key);
  if(!known.has(key))known.set(key,row);
  else if(candidate&&(candidate.modelVersionId!==row.modelVersionId||candidate.modelFamilyId!==row.modelFamilyId))known.set(key,null);
 }
 (releases.items||[]).forEach(function(x){if(['official-release','official-model-card'].includes(x.evidenceType))fromRelease(x,'release',x.publishedAt)});
 (releases.verifiedStages||[]).forEach(function(x){if(stages.includes(x.stage))fromRelease(x,x.stage,x.stageDate)});
 var sources=new Map((apps.sources||[]).map(function(s){return [s.id,s]}));
 (apps.events||[]).forEach(function(x){
  var s=sources.get(x.sourceId);
  if(!s||x.updateType!=='model-integration'||!['first-party-product-changelog','first-party-developer-change','first-party-plugin-release'].includes(x.claimType))return;
  var k=known.get(nameKey(x.featureName));
  put({day:x.publisherCalendarDay,stage:'platform-integration',modelFamilyId:x.modelFamilyId||k&&k.modelFamilyId||null,modelVersionId:x.modelVersionId||k&&k.modelVersionId||null,platform:s.vendor==='字节跳动'&&/^jimeng/.test(s.id)?'即梦 AI':s.vendor||s.name||s.id,category:k&&k.category||null,title:x.featureName,summary:x.semanticSummaryZh||'',access:x.access||'',sourceUrl:x.sourceUrl,sourceName:s.name||s.id,recordId:x.id});
 });
 return Array.from(result.values()).sort(function(a,b){return b.day.localeCompare(a.day)||a.id.localeCompare(b.id)});
}
if(typeof module!=='undefined'&&module.exports){
 module.exports={canonicalRadarEvents};
 if(require.main===module){
  var fs=require('node:fs'),path=require('node:path'),base=process.argv[2]||path.join(__dirname,'data');
  var read=function(f){return JSON.parse(fs.readFileSync(path.join(base,f),'utf8'))};
  var release=read('model-releases-30d.json'),apps=read('app-updates.json');
  var end=release.windowEnd,cutoff=new Date(end+'T00:00:00Z');cutoff.setUTCDate(cutoff.getUTCDate()-6);
  var start=cutoff.toISOString().slice(0,10),items=canonicalRadarEvents(release,apps).filter(function(x){return x.day>=start&&x.day<=end});
  process.stdout.write(JSON.stringify({schema:'canonical-radar-events/v1',releaseUpdatedAt:release.updatedAt,platformCheckedAt:apps.checkedAt,windowStart:start,windowEnd:end,items:items})+'\n');
 }
}
