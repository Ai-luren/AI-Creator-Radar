import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const c={esc:String};
vm.createContext(c);
vm.runInContext(readFileSync(new URL('../site/radar-rankings.js',import.meta.url),'utf8'),c);
const html=c.creatorArenaReferences("video","higgsfield");
const lib=c.creatorArenaReferences("video","libtv");
const oii=c.creatorArenaReferences("video","oiioii");
const image=c.creatorArenaReferences("image");
assert.match(image,/Higgsfield Arena.*43,413.*#1.*Seedream 5.5.*1055±15.*#2.*Nano Banana 3.*1051±18/);
assert.doesNotMatch(image,/LibTV Arena|rank-oiioii/);
assert.doesNotMatch(image,/Happy Wan|54,562/);
assert.match(html,/https:\/\/higgsfield\.ai\/arena/);
assert.match(lib,/https:\/\/www\.libtv\.com\/arena/);
assert.match(html,/2026-12-18/);
assert.match(html,/#1.*Happy Wan.*1156±7.*60,070/);
assert.match(html,/#2.*Muse Video 2.*1122±13.*15,002/);
assert.match(html,/Kling 4\.5 Preview.*仅文生视频/);
assert.match(lib,/LibTV.*3,956.*#1.*HappyWan.*1119.5±29.*#3.*MAGI-2/);
assert.match(html,/一致性.*参考保持.*运镜/);
assert.match(html,/不合成总分/);
assert.doesNotMatch(html,/<details|尚无公开名次|厂商与 API 未公布/);
assert.match(html,/Black Swan 已揭晓.*Muse Video 2/);
assert.match(html,/model=muse-video&amp;version=muse-video-2/);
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
 c.state.rankSource='main';
 const page=c.rankingsPage();
 const targets=[...page.matchAll(/data-rank-source="([^"]+)"/g)].map(x=>x[1]);
 assert.deepEqual(Array.from(targets),tab==='video'?['main','higgsfield','libtv','oiioii']:['main','higgsfield']);
 assert.ok(page.indexOf('aria-label="切换榜单来源"') < page.indexOf('id="rank-main-source"'));
 assert.doesNotMatch(page,/Black Swan|id="rank-higgsfield"/);
 c.state.rankSource='higgsfield';
 const selected=c.rankingsPage();
 assert.match(selected,/id="rank-higgsfield"/);assert.doesNotMatch(selected,/id="rank-main-source"|<details/);
 assert.equal(selected.includes('Black Swan'),tab==='video');
}
console.log('Arena tabs display one source without disclosure controls');
