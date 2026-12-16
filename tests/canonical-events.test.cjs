const test=require('node:test');
const assert=require('node:assert/strict');
const {canonicalRadarEvents}=require('../site/radar-canonical-events.js');
test('separates verified stages and channels and excludes unverified observations',()=>{
 const base={modelFamilyId:'seed',modelVersionId:'2.6',modelName:'Seedance 2.6',url:'https://seed.bytedance.com/test',verifiedAt:'2026-12-16'};
 const formal={...base,id:'1',evidenceType:'official-release',publishedAt:'2026-12-16'};
 const app={id:'3',featureName:'Seedance 2.6',sourceId:'jimeng',sourceUrl:'https://jimeng.jianying.com/test',publisherCalendarDay:'2026-12-16',updateType:'model-integration',claimType:'first-party-product-changelog'};
 const result=canonicalRadarEvents({items:[formal,{...formal,id:'duplicate'}],verifiedStages:[{...base,id:'2',stage:'preview',stageDate:'2026-12-16'}],pending:[formal]}, {sources:[{id:'jimeng',vendor:'字节',name:'即梦 AI'}],events:[app,{...app,id:'4',sourceUrl:'https://unknown.com',sourceId:'rumor',claimType:'public-product-observation'}]});
 assert.deepEqual(result.map(x=>x.stage).sort(),['platform-integration','preview','release']);
 assert.equal(result.find(x=>x.stage==='platform-integration').modelVersionId,'2.6');
 assert.equal(new Set(result.map(r=>r.id)).size,3);
});
