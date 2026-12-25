// Shared presentation helpers: icons, escaped links, brand marks, display categories, and dates.
// Loaded after radar-core.js; retain the classic-script API during staged migration.
const ICONS={
 dashboard:'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
 radio:'<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5"/>',
 newspaper:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
 history:'<path d="M3 12a9 9 0 1 1 2.7 6.4M3 5v7h7M12 7v5l3 2"/>',
 trophy:'<path d="M8 21h8M12 17v4M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4M17 5h4v2a4 4 0 0 1-4 4"/>',
 clapper:'<rect x="3" y="9" width="18" height="12" rx="2"/><path d="m3 9-1-4 17-4 2 4-18 4M7 4l3 4M14 2l3 4"/>',
 panel:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
 chevron:'<path d="m9 18 6-6-6-6"/>',
 external:'<path d="M7 17 17 7M7 7h10v10"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 spark:'<path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7z"/><path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
 chart:'<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/>',
 book:'<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v18H7.5A2.5 2.5 0 0 0 5 22z"/><path d="M5 4.5V22M9 7h7M9 11h7"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 wand:'<path d="m15 4 5 5M4 20 17 7M6 4v3M4.5 5.5h3M19 15v4M17 17h4"/>',
 video:'<rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>',
 image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
 music:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
 code:'<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 4l-4 16"/>',
 terminal:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>',
 brain:'<path d="M9 4a3 3 0 0 0-5 2 3.5 3.5 0 0 0 0 6 3.5 3.5 0 0 0 2 6 3 3 0 0 0 5 2V4z"/><path d="M15 4a3 3 0 0 1 5 2 3.5 3.5 0 0 1 0 6 3.5 3.5 0 0 1-2 6 3 3 0 0 1-5 2V4z"/><path d="M9 8h2M13 8h2M8 14h3M13 14h3"/>',
 type:'<path d="M4 5h16M12 5v14M8 19h8"/>',
 megaphone:'<path d="m3 11 18-5v12L3 13z"/><path d="M11 14.5 13 21h-3l-2-7"/><path d="M21 9v6"/>'
};
// Locally vendored Lucide paths; see assets/licenses/lucide.txt.
Object.assign(ICONS,{"dashboard":"<rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\" /><rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\" /><rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\" /><rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\" />","radio":"<path d=\"M16.247 7.761a6 6 0 0 1 0 8.478\" /><path d=\"M19.075 4.933a10 10 0 0 1 0 14.134\" /><path d=\"M4.925 19.067a10 10 0 0 1 0-14.134\" /><path d=\"M7.753 16.239a6 6 0 0 1 0-8.478\" /><circle cx=\"12\" cy=\"12\" r=\"2\" />","newspaper":"<path d=\"M15 18h-5\" /><path d=\"M18 14h-8\" /><path d=\"M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2\" /><rect width=\"8\" height=\"4\" x=\"10\" y=\"6\" rx=\"1\" />","megaphone":"<path d=\"M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z\" /><path d=\"M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14\" /><path d=\"M8 6v8\" />","layers":"<path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\" /><path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\" /><path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\" />","chart":"<path d=\"M12 16v5\" /><path d=\"M16 14.639V21\" /><path d=\"M20 10.656V21\" /><path d=\"m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15\" /><path d=\"M4 18.463V21\" /><path d=\"M8 14.656V21\" />","history":"<circle cx=\"12\" cy=\"12\" r=\"10\" /><path d=\"M12 6v6l4 2\" />","clapper":"<path d=\"m12.296 3.464 3.02 3.956\" /><path d=\"M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z\" /><path d=\"M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" /><path d=\"m6.18 5.276 3.1 3.899\" />","trophy":"<path d=\"M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2\" /><path d=\"M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2\" /><path d=\"M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3\" /><path d=\"M4 22h16\" /><path d=\"M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z\" /><path d=\"M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3\" />","wand":"<path d=\"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72\" /><path d=\"m14 7 3 3\" /><path d=\"M5 6v4\" /><path d=\"M19 14v4\" /><path d=\"M10 2v2\" /><path d=\"M7 8H3\" /><path d=\"M21 16h-4\" /><path d=\"M11 3H9\" />","panel":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" /><path d=\"M9 3v18\" />","chevron":"<path d=\"m9 18 6-6-6-6\" />","external":"<path d=\"M7 7h10v10\" /><path d=\"M7 17 17 7\" />","menu":"<path d=\"M4 5h16\" /><path d=\"M4 12h16\" /><path d=\"M4 19h16\" />","close":"<path d=\"M18 6 6 18\" /><path d=\"m6 6 12 12\" />","down":"<path d=\"m6 9 6 6 6-6\" />","search":"<path d=\"m21 21-4.34-4.34\" /><circle cx=\"11\" cy=\"11\" r=\"8\" />"});
function icon(name){return '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICONS[name]||ICONS.spark)+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(function(x){x.innerHTML=icon(x.dataset.icon)});
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function safeUrl(v){try{var u=new URL(v);return u.protocol==='https:'?u.href:'#'}catch(e){return '#'}}
function hostOf(v){try{return new URL(v).hostname.replace(/^www\./,'')}catch(e){return ''}}
function favicon(v){var h=hostOf(v);return h?'https://www.google.com/s2/favicons?domain='+encodeURIComponent(h)+'&sz=64':''}
var localLogos={'openai':'openai.svg','chatgpt':'chatgpt.png','anthropic':'anthropic.svg','claude':'claude.png','qwen':'qwen.svg','alibabacloud':'alibabacloud.svg','google':'google.svg','gemini':'gemini.png','deepseek':'deepseek.svg','bytedance':'bytedance.svg','bytedance-brand-color':'bytedance.svg','doubao':'doubao.png','seedream':'seedream.png','dreamina':'dreamina.ico','flow':'flow.png','wan':'wan.png','pixverse':'pixverse.svg','kling':'kling.ico','vidu':'vidu.svg','youchuan':'youchuan.png','tencent':'tencent.ico','xiaohongshu':'xiaohongshu.svg','weibo':'weibo.svg','tapnow':'tapnow.ico','suno':'suno.svg','meta':'meta.svg','minimax':'minimax.svg','minimax-audio':'minimax-audio.png','fish-audio':'fish-audio.png','stepfun':'stepfun.svg','huggingface':'huggingface.svg','happyhorse':'happyhorse.jpg','seko':'seko.png'};
function logoSource(name,url,logoKey){var key=String(logoKey||'').toLowerCase();if(!key){var n=String(name||'').toLowerCase();key=Object.keys(localLogos).find(function(k){return n===k||n.indexOf(k)>=0})||''}var file=localLogos[key];if(!file){var host=hostOf(url);if(/xiaohongshu|xhslink/.test(host))file='xiaohongshu.svg';else if(/weibo\.com/.test(host))file='weibo.svg';else if(/tapnow\.ai/.test(host))file='tapnow.ico';else if(/qwen\.ai/.test(host))file='qwen.svg';else if(/chatgpt\.com|openai\.com/.test(host))file='openai.svg';else if(/claude\.ai|anthropic\.com/.test(host))file='anthropic.svg'}return file?'./assets/logos/'+file+'?v=6':favicon(url)}
function modelLogoKey(m){var id=String(m&&m.id||'').toLowerCase(),vendor=String(m&&m.vendor||'');if(/^qwen(?:-|$)/.test(id)||/通义千问|qwen/i.test(vendor))return 'qwen';if(id.indexOf('fish-audio')===0||/fish audio/i.test(vendor))return 'fish-audio';if(id.indexOf('step')===0||/阶跃星辰|stepfun/i.test(vendor))return 'stepfun';if(id==='wan'||id.indexOf('wan-')===0||/通义万相|阿里巴巴通义万相/i.test(vendor))return 'wan';return m&&(m.logo||m.logoKey)||''}
function initials(v){return String(v||'?').replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g,'').slice(0,2)||'?'}
function brandBox(name,url,logoKey){var src=logoSource(name,url,logoKey);return '<span class="brand-box brand-loading">'+(src?'<img src="'+esc(src)+'" alt="" loading="lazy" decoding="async" style="visibility:hidden" onload="this.style.visibility=\'visible\';this.nextElementSibling.style.visibility=\'hidden\'" onerror="this.style.display=\'none\'">':'')+'<span class="brand-fallback" style="display:grid">'+esc(initials(name))+'</span></span>'}
var dateFormatter=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
function date(v){if(!v)return '日期待确认';var d=new Date(v);if(isNaN(d))return '日期待确认';return dateFormatter.format(d)}
// Display taxonomy only: underlying catalog and evidence categories remain unchanged.
var MODEL_TABS=[['video','视频'],['image','图像'],['llm','大语言模型'],['audio','音频']],AUDIO_TABS=[['audio','全部音频'],['music','音乐生成'],['speech','语音'],['audio-other','综合音频']];
var MODEL_READING_TABS=MODEL_TABS.concat([['3d','3D'],['world','世界模型']]);
function audioLeaf(x){if(!x)return '';if(x.category==='music')return 'music';if(x.category==='tts')return 'speech';if(x.category!=='audio')return '';return /语音识别|语音合成|声音克隆|\bASR\b|\bTTS\b/i.test(x.audioSubtype||'')||x.modelFamilyId==='eleven-scribe'||x.id==='eleven-scribe'?'speech':'audio-other'}
function modelEditorialCategory(x){return (x.modelFamilyId||x.id)==='happyoyster'?'world':x.category}
function categoryFilter(x,c){if(c==='all')return true;if(c==='tts')return x.category==='tts';if(c==='audio')return !!audioLeaf(x);if(c==='music'||c==='speech'||c==='audio-other')return audioLeaf(x)===c;return modelEditorialCategory(x)===c}
function categoryParent(c){return ['audio','music','tts','speech','audio-other'].includes(c)?'audio':c}
function modelCategoryControls(c,attr,withAll){var primary=(withAll?[['all','全部']]:[]).concat(MODEL_READING_TABS);return primary.map(function(t){return '<button class="tab '+(categoryParent(c)===t[0]?'active':'')+'" aria-pressed="'+(categoryParent(c)===t[0])+'" '+attr+'="'+t[0]+'">'+t[1]+'</button>'}).join('')}
function audioCategoryControls(c,attr){return categoryParent(c)==='audio'?'<div class="tabs audio-sub-tabs" role="group" aria-label="音频子分类">'+AUDIO_TABS.map(function(t){var active=(c==='tts'?'speech':c)===t[0];return '<button class="tab '+(active?'active':'')+'" aria-pressed="'+active+'" '+attr+'="'+t[0]+'">'+t[1]+'</button>'}).join('')+'</div>':''}
function categoryName(v){return {video:'视频',image:'图像',llm:'大语言模型',music:'音乐生成',audio:'音频',tts:'语音合成',speech:'语音','audio-other':'综合音频',agent:'智能体工具','3d':'3D',world:'世界模型'}[v]||'其他'}
function matches(v){var q=state.query.trim().toLowerCase();return !q||String(v||'').toLowerCase().indexOf(q)>=0}
function pageHead(title,desc,meta){return '<div class="page-head"><div><h1 class="page-title">'+title+'</h1><p class="page-desc">'+desc+'</p></div><div class="head-meta">'+(meta||'')+'</div></div>'}
function modelMentionLinks(record){var refs=(record&&record.modelMentions||[]).concat((record&&record.modelFamilyMentions||[]).map(function(ref){return Object.assign({familyOnly:true},ref)}));var seen={},specific={};refs.forEach(function(ref){if(ref.modelVersionId)specific[ref.modelFamilyId]=true});return refs.filter(function(ref){if(ref.familyOnly&&specific[ref.modelFamilyId])return false;var family=state.models.find(function(x){return x.id===ref.modelFamilyId});var version=family&&(family.versions||[]).find(function(x){return x.id===ref.modelVersionId});if(dataSettled.models&&(!family||!ref.familyOnly&&!version))return false;if(!routeId(ref.modelFamilyId)||ref.modelVersionId&&!routeId(ref.modelVersionId))return false;var key=ref.modelFamilyId+'/'+(ref.modelVersionId||'family');if(seen[key])return false;seen[key]=true;return true}).map(function(ref){return '<button type="button" class="text-link model-mention-link" data-model-open="'+esc(ref.modelFamilyId)+'"'+(ref.modelVersionId?' data-model-version="'+esc(ref.modelVersionId)+'"':'')+'>查看 '+esc(ref.matchedName||'模型系列')+' 详情 ↗</button>'}).join('')}
function empty(t){return '<div class="empty">'+esc(t)+'</div>'}

var chinaDayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
var chinaDays={};
function chinaDay(value){
 if(typeof value==='string')return Object.hasOwn(chinaDays,value)?chinaDays[value]:chinaDays[value]=chinaDayOf(value);
 return chinaDayOf(value);
}
function chinaDayOf(value){
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return isNaN(Date.parse(value))?'':value;
 var d=new Date(value);if(!value||isNaN(d))return '';
 var parts=chinaDayFormatter.formatToParts(d),out={};parts.forEach(function(p){out[p.type]=p.value});return out.year+'-'+out.month+'-'+out.day;
}
function calendarAge(value,now){var day=chinaDay(value),current=chinaDay(now||new Date());return day&&current?(Date.parse(current)-Date.parse(day))/86400000:Infinity}
function withinDays(value,days,now){var age=calendarAge(value,now);return age>=0&&age<days}
function overviewDateLabel(value){return chinaDay(value)||'日期待确认'}
function overviewTime(value){if(!value||isNaN(Date.parse(value)))return '未记录';return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))}
