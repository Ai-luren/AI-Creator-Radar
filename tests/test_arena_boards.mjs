import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const c={esc:String};
vm.createContext(c);
vm.runInContext(readFileSync(new URL('../site/radar-rankings.js',import.meta.url),'utf8'),c);
const html=c.creatorArenaReferences();
const image=c.creatorArenaReferences("image");
assert.match(image,/Higgsfield Arena.*43,413.*#1.*Seedream 5.5.*1055±15.*#2.*Nano Banana 3.*1051±18/);
assert.match(image,/LibTV Arena.*仅确认视频榜/);
assert.doesNotMatch(image,/Happy Wan|54,562/);
assert.match(html,/https:\/\/higgsfield\.ai\/arena/);
assert.match(html,/https:\/\/www\.libtv\.com\/arena/);
assert.match(html,/2026-12-16/);
assert.match(html,/#1.*Happy Wan.*1176±7.*54,562/);
assert.match(html,/Kling 4\.5 Preview.*仅文生视频/);
assert.match(html,/LibTV.*3,956.*#1.*HappyWan.*1119.5±29.*#3.*MAGI-2/);
assert.match(html,/一致性.*参考保持.*运镜/);
assert.match(html,/不合成总分/);
const oii=html.slice(html.indexOf('id="rank-oiioii"'));
assert.match(oii,/https:\/\/www\.oiioii\.tv\/arena/);
assert.doesNotMatch(oii,/<table/);
assert.doesNotMatch(image,/rank-oiioii/);
console.log('Arena source references verified');

Object.assign(c,{safeUrl:String,pageHead:()=>'',matches:()=>true,empty:String,RANKING_VIEWS:[['video'],['image']],state:{
 rankTab:'video',rankVideoTask:'text-to-video-audio',unifiedRankings:{categories:[
 {id:'video',primaryLeaderboards:{'text-to-video-audio':{rows:[],sourceName:'AA',sourceUrl:'https://example.com',snapshotDate:'2026-11-25T10:00Z'}}},
 {id:'image',primaryLeaderboard:{rows:[]}}
 ]}}});
for(const tab of ['video','image']){
 c.state.rankTab=tab;
 const page=c.rankingsPage();
 const targets=[...page.matchAll(/href="#([^"]+)"/g)].map(x=>x[1]);
 assert.deepEqual(Array.from(targets),tab==='video'?['rank-blind','rank-higgsfield','rank-libtv','rank-oiioii','rank-main-source']:['rank-higgsfield','rank-main-source']);
 for(const target of targets) assert.equal(page.split('id="'+target+'" tabindex="-1"').length,2);
 assert.ok(page.indexOf('aria-label="跳转到榜单来源"') < page.indexOf('id="rank-main-source"'));
 assert.equal(page.includes('Black Swan'),tab==='video');
 if(tab==='video'){assert.match(page,/Black Swan · 官方视频盲测/);assert.match(page,/2026-11-25/);assert.doesNotMatch(page,/2026-11-25T/);}
}
console.log('Arena source jumps and unranked tests verified');
