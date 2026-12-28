import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const arenaBoards=JSON.parse(readFileSync(new URL('../site/data/arena-boards.json',import.meta.url),'utf8'));
const names=vm.createContext({});
vm.runInContext(readFileSync(new URL('../site/radar-overview.js',import.meta.url),'utf8').match(/^function arena(?:Name|Spelling).*$/mg).join('\n'),names);
const c={esc:String,creatorOriginalUrl:String,arenaName:names.arenaName,arenaSpelling:names.arenaSpelling,state:{arenaBoards}};
vm.createContext(c);
vm.runInContext(readFileSync(new URL('../site/radar-rankings.js',import.meta.url),'utf8'),c);
const higgsVideo=c.creatorArenaReferences("video","higgsfield");
const libVideo=c.creatorArenaReferences("video","libtv");
const oiiVideo=c.creatorArenaReferences("video","oiioii");
const imageBoard={name:'总榜',url:'https://higgsfield.ai/zh/arena?board=image',date:'2026-12-21',cols:['#','模型','评分','胜率','投票'],rows:[['1','Muse Image 2','1072±23','61.3%','3,693'],['2','Seedream 5.5','1049±16','57.8%','10,893'],['3','Nano Banana 3','1044±14','56.9%','10,758']]};
c.state.arenaBoards=Object.assign({},arenaBoards,{higgsfield_image:[imageBoard]});
const higgsImage=c.creatorArenaReferences("image","higgsfield");
c.state.arenaBoards=Object.assign({},arenaBoards,{higgsfield_image:[]});
assert.match(c.creatorArenaReferences("image","higgsfield"),/暂无可读取的榜单快照.*board=image/);
c.state.arenaBoards=arenaBoards;
assert.match(higgsImage,/Higgsfield Arena · 图片.*2026-12-21 · 总榜 · 3 条.*Muse Image 2.*1072±23.*3,693.*Seedream 5.5/);
assert.doesNotMatch(higgsImage,/Black Swan|分项榜/);
assert.match(higgsVideo,/higgsfield\.ai\/zh\/arena\?board=video/);
assert.match(higgsVideo,/Black Swan 已揭晓.*Muse Video 2/);
assert.match(higgsVideo,/model=muse-video&amp;version=muse-video-2/);
assert.match(libVideo,/文生视频榜.*参考生视频榜.*画质与美感/);
assert.match(oiiVideo,/短漫剧.*动漫.*电商.*品牌广告.*<table/);
for(const [i,board] of arenaBoards.libtv.entries()){
 assert.equal(Object.keys(board.dimensions).length,10);
 for(const [label,table] of Object.entries(board.dimensions)){
  c.state.arenaChoice={libtv:i};c.state.libMetric=label;
  const output=c.creatorArenaReferences('video','libtv');
  assert.ok(output.includes(label+'得分'));
  assert.equal(table.length,board.rows.length+1);
  for(const row of table.slice(1))assert.ok(output.includes(row.map(x=>'<td>'+x+'</td>').join('')));
 }
}
assert.doesNotMatch(higgsImage,/rank-oiioii|LibTV Arena/);
Object.assign(c,{
 safeUrl:String,pageHead:(title,desc)=>'<header><h1>'+title+'</h1><p>'+desc+'</p></header>',
 matches:()=>true,empty:(v)=>'<div>'+v+'</div>',
 RANKING_VIEWS:[['video'],['image'],['coding'],['music']],
 state:{arenaBoards,rankTab:'video',rankVideoTask:'text-to-video-audio',rankSource:'',unifiedRankings:{categories:[
  {id:'video',primaryLeaderboards:{'text-to-video-audio':{rows:[],sourceName:'AA',sourceUrl:'https://example.com',snapshotDate:'2026-11-25'}}},
  {id:'image',primaryLeaderboard:{rows:[]}},{id:'coding',primaryLeaderboard:{rows:[]}},{id:'music',primaryLeaderboard:{rows:[]}}
 ]}}
});
for(const tab of ['video','image']){
 c.state.rankTab=tab;c.state.rankSource='';
 const page=c.rankingsPage();
 const providerNav=page.match(/class="tabs ranking-source-tabs"[^>]*>([\s\S]*?)<\/div>/);
 assert.ok(providerNav);
 const providers=[...providerNav[1].matchAll(/data-rank-source="([^"]+)"/g)].map(x=>x[1]);
 assert.deepEqual(Array.from(providers),['higgsfield','main'].concat(tab==='video'?['libtv','oiioii','tapnow']:[]));
 assert.ok(page.indexOf('data-rank-view="image"')<page.indexOf('data-rank-source="higgsfield"'));
 assert.match(page,/模型榜单/);assert.match(page,/各平台自己的榜单/);
 assert.match(page,/aria-label="切换榜单来源"/);
 assert.match(page,/data-rank-view="image"[^>]*>图片/);
 assert.match(page,/rank-higgsfield/);
 c.state.rankSource='libtv';const lib=c.rankingsPage();
 if(tab==='image'){assert.match(lib,/id="rank-higgsfield"/,'a platform without an image board falls back to the first one');continue}
 assert.match(lib,/aria-pressed="true" data-rank-source="libtv"/);assert.match(lib,/id="rank-libtv"[^]*<table/);
 c.state.rankSource='oiioii';const oii=c.rankingsPage();
 assert.match(oii,/aria-pressed="true" data-rank-source="oiioii"/);
 assert.match(oii,/https:\/\/www\.oiioii\.tv\/arena/);
}
console.log('Model leaderboard provider-first navigation and evidence-safe image states verified');

assert.equal(c.sceneRankBlock(),'','no scene section without leaders');
c.sceneLeaders=()=>[{scene:'广告营销',boards:[{brand:'Higgsfield',board:'商业广告',top:['HappyWan','Seedance 2.5','Muse Video 2']},{brand:'OiiOii',board:'电商',top:['HappyWan','Seedance 2.6']}]}];
assert.match(c.sceneRankBlock(),/按场景看谁最强.*广告营销 <small>第 1 名：HappyWan（2 个榜）<\/small>.*Higgsfield 商业广告<\/td><td>HappyWan<\/td><td>Seedance 2\.5<\/td><td>Muse Video 2<.*OiiOii 电商<\/td><td>HappyWan<\/td><td>Seedance 2\.6<\/td><td>—</);

c.state.rankTab='video';c.state.rankSource='tapnow';
c.state.arenaBoards=Object.assign({},arenaBoards,{tapnow:[{name:'总榜',url:'https://app.tapnow.ai/home/challenge?section=models',date:'2026-12-24',cols:['#','模型','分数','胜率','票数'],rows:[['1','HappyWan','1106','62.3%','13,740']]}]});
assert.match(c.rankingsPage(),/id="rank-tapnow"[^]*TapNow Arena · 视频[^]*HappyWan[^]*1106[^]*13,740/);
c.state.rankTab='image';assert.match(c.rankingsPage(),/id="rank-higgsfield"/,'TapNow has no image board');

// Conclusion and rank changes, on sample boards only.
const sample=(rows,history,extra)=>Object.assign({name:'总榜',url:'https://www.oiioii.tv/arena',date:'2030-01-10',cols:['#','模型','评分'],rows,history},extra);
const show=board=>{c.state.arenaBoards={oiioii:[board]};c.state.arenaChoice={};return c.creatorArenaReferences('video','oiioii')};
const old=[{date:'2029-12-20',ranks:{D:'1',A:'2',B:'3'}},{date:'2030-01-01',ranks:{A:'1',B:'2','C-1':'3',E:'—'}},{date:'2030-01-08',ranks:{B:'1',A:'2'}}];
const moved=show(sample([['1','B','1,200±10'],['2','N','1190±10'],['3','A','1100±10'],['4','C 1','1000±10'],['5','E','900±10'],['—','F','校准中']],old));
assert.match(moved,/<b>B<\/b> 第 1，和第 2 名 N 分不出高下（差 10 分，在误差内）。和 01-03 比：新上榜 N 第 2；刚有名次 E 第 5；B 升 1 名。/);
assert.match(moved,/B <small class="rank-move up">↑1<[^]*N <small class="rank-move up">新上榜<[^]*A <small class="rank-move">↓2<[^]*C 1 <small class="rank-move">↓1<[^]*<td>F<\/td>/);
const same=show(sample([['1','A','1200'],['2','B','1100']],[{date:'2030-01-05',ranks:{A:'1',B:'2'}}]));
assert.match(same,/比第 2 名 B 高 100 分。和 01-05 比：名次没变。/);assert.doesNotMatch(same,/rank-move/);
for(const none of [undefined,[{date:'2030-01-10',ranks:{A:'1',B:'2'}}]])assert.doesNotMatch(show(sample([['1','A','1200'],['2','B','1100']],none)),/ 比：|rank-move/,'nothing earlier to compare with');
c.state.arenaBoards={higgsfield:[sample([['1','Happy X\n仅 T2V','9']])],tapnow:[sample([['1','HappyX','9']])],oiioii:[sample([['1','Z','9']])]};
assert.match(c.rankLeadersLine(),/总榜第 1 名：<b>Happy X<\/b>（Higgsfield、TapNow），<b>Z<\/b>（OiiOii）/);

// Code-to-video board: offered under 大语言模型 only once it has been read.
c.state.rankTab='coding';c.state.rankSource='';c.state.arenaBoards={};
assert.doesNotMatch(c.rankingsPage(),/data-rank-source/);
c.state.arenaBoards={higgsfield_llm:[{name:'总榜',url:'https://higgsfield.ai/zh/arena?board=llm',date:'2026-12-28',cols:['#','模型','评分'],rows:[['1','Model A','1303±32'],['2','Model B','1182±34']]},{name:'代码影片',url:'https://higgsfield.ai/zh/arena?board=llm&case=code+films',date:'2026-12-28',cols:['#','模型','评分'],rows:[['1','Model B','1297±48'],['2','Model A','1170±51']]}]};
assert.match(c.rankingsPage(),/aria-pressed="true" data-rank-source="higgsfield">Higgsfield 代码生视频[^]*代码生视频<\/h2>[^]*data-arena-provider="higgsfield_llm" data-arena-index="1"[^]*<td>Model A/);
c.state.arenaChoice={higgsfield_llm:1};assert.match(c.rankingsPage(),/<td>1<\/td><td>Model B/);
c.state.rankSource='main';assert.doesNotMatch(c.rankingsPage(),/rank-higgsfield/);
assert.equal(c.arenaName('新\nHappy Wan'),'HappyWan');assert.equal(c.arenaName('Magi 2'),'MAGI-2');assert.equal(c.arenaName('MiniMax-H3'),'MiniMax H3');

// Image boards of other platforms appear by themselves once they have been read.
c.state.rankTab='image';c.state.rankSource='libtv';
c.state.arenaBoards={higgsfield_image:[{name:'总榜',url:'https://higgsfield.ai/zh/arena?board=image',date:'2026-12-28',cols:['#','模型','评分'],rows:[['1','Model A','1100'],['2','Model B','1000']]}],libtv_image:[{name:'总榜',url:'https://www.libtv.com/arena',date:'2026-12-28',cols:['#','模型','总分'],rows:[['1','Model C','1100'],['2','Model D','1000']]}]};
{const html=c.rankingsPage();assert.match(html,/aria-pressed="true" data-rank-source="libtv"[^]*LibTV Arena · 图片[^]*<td>Model C/);assert.doesNotMatch(html,/data-rank-source="oiioii"/)}
