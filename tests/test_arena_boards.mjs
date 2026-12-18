import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const c={esc:String};
vm.createContext(c);
vm.runInContext(readFileSync(new URL('../site/radar-rankings.js',import.meta.url),'utf8'),c);
const higgsVideo=c.creatorArenaReferences("video","higgsfield");
const libVideo=c.creatorArenaReferences("video","libtv");
const oiiVideo=c.creatorArenaReferences("video","oiioii");
const higgsImage=c.creatorArenaReferences("image","higgsfield");
const libImage=c.creatorArenaReferences("image","libtv");
const oiiImage=c.creatorArenaReferences("image","oiioii");
assert.match(higgsImage,/Higgsfield Arena.*43,413.*#1.*Seedream 5.5.*1055±15.*#2.*Nano Banana 3.*1051±18/);
assert.match(higgsImage,/2026-12-16/);
assert.doesNotMatch(libImage,/<table/);
assert.doesNotMatch(oiiImage,/<table/);
assert.match(libImage,/未找到可核实的官方图片榜快照.*https:\/\/www\.libtv\.com\/arena/);
assert.match(oiiImage,/未找到可核实的官方图片榜快照.*https:\/\/www\.oiioii\.tv\/arena/);
assert.match(higgsVideo,/https:\/\/higgsfield\.ai\/arena/);
assert.match(higgsVideo,/2026-12-18/);
assert.match(higgsVideo,/#1.*Happy Wan.*1156±7.*60,070/);
assert.match(higgsVideo,/#2.*Muse Video 2.*1122±13.*15,002/);
assert.match(higgsVideo,/Black Swan 已揭晓.*Muse Video 2/);
assert.match(higgsVideo,/model=muse-video&amp;version=muse-video-2/);
assert.match(libVideo,/LibTV.*3,956.*#1.*HappyWan.*1119.5±29.*#3.*MAGI-2/);
assert.match(oiiVideo,/https:\/\/www\.oiioii\.tv\/arena/);
assert.doesNotMatch(oiiVideo,/<table/);
assert.doesNotMatch(higgsImage,/rank-oiioii|LibTV Arena/);
Object.assign(c,{
 safeUrl:String,pageHead:(title,desc)=>'<header><h1>'+title+'</h1><p>'+desc+'</p></header>',
 matches:()=>true,empty:(v)=>'<div>'+v+'</div>',
 RANKING_VIEWS:[['video'],['image'],['coding'],['music']],
 state:{rankTab:'video',rankVideoTask:'text-to-video-audio',rankSource:'',unifiedRankings:{categories:[
  {id:'video',primaryLeaderboards:{'text-to-video-audio':{rows:[],sourceName:'AA',sourceUrl:'https://example.com',snapshotDate:'2026-11-25'}}},
  {id:'image',primaryLeaderboard:{rows:[]}},{id:'coding',primaryLeaderboard:{rows:[]}},{id:'music',primaryLeaderboard:{rows:[]}}
 ]}}
});
for(const tab of ['video','image']){
 c.state.rankTab=tab;c.state.rankSource='';
 const page=c.rankingsPage();
 const providerNav=page.match(/class="tabs ranking-source-tabs"[^>]*>([\\s\\S]*?)<\\/div>/);
 assert.ok(providerNav);
 const providers=[...providerNav[1].matchAll(/data-rank-source="([^"]+)"/g)].map(x=>x[1]);
 assert.deepEqual(Array.from(providers),['higgsfield','libtv','oiioii']);
 assert.match(page,/data-rank-source="main"/);
 assert.ok(page.indexOf('data-rank-source="higgsfield"')<page.indexOf('data-rank-view="image"'));
 assert.match(page,/模型榜单/);assert.match(page,/各家竞技场原榜/);
 assert.match(page,/aria-label="切换榜单来源"/);
 assert.match(page,/data-rank-view="image"[^>]*>图片/);
 assert.match(page,/rank-higgsfield/);
 c.state.rankSource='libtv';const lib=c.rankingsPage();
 assert.match(lib,/aria-pressed="true" data-rank-source="libtv"/);
 if(tab==='video')assert.match(lib,/id="rank-libtv"[^]*<table/);else assert.doesNotMatch(lib,/<table/);
 c.state.rankSource='oiioii';const oii=c.rankingsPage();
 assert.match(oii,/aria-pressed="true" data-rank-source="oiioii"/);
 assert.match(oii,/https:\/\/www\.oiioii\.tv\/arena/);
 if(tab==='image')assert.doesNotMatch(oii,/<table/);
}
console.log('Model leaderboard provider-first navigation and evidence-safe image states verified');
