// The site is public, so our own product is shown as 「自家」 with no logo and no link to its pages.
// Data, filters and search keep the real name; only what is drawn on screen changes.
// 厂商发展史 is the exception: it is a public timeline and keeps the name and links.
var ownNamePattern=/@?renoise(?:\.(?:ai|tv))?(?:-?\w+)*/gi;
function ownText(value){
 return String(value==null?'':value).replace(ownNamePattern,'自家').replace(/([\u4e00-\u9fff]) 自家/g,'$1自家').replace(/自家 ([\u4e00-\u9fff])/g,'自家$1');
}
function ownLink(url){return /^https?:\/\/[^?#]*renoise/i.test(url||'')}
// A label such as 「原文 ↗」 says nothing once its link is gone; a real title stays as plain text.
function ownLinkText(label){
 var text=ownText(label).replace(/\s*[↗→]\s*$/,'').trim();
 return /^(官方|国内产品|查看来源|原始|证据)?\s*(Mac )?(原文|证据|公告|官网|更新入口|入口|记录|目录)$/.test(text)?'':text;
}
function ownNameShown(node){var el=node.nodeType===1?node:node.parentElement;return state.view==='topics'&&!!(el&&el.closest('#content'))}
var ownAttributes=['aria-label','title','placeholder','alt'];
function hideOwnName(root){
 if(ownNameShown(root))return;
 if(root.nodeType===3){var text=ownText(root.data);if(text!==root.data)root.data=text;return}
 if(root.nodeType!==1||/^(SCRIPT|STYLE)$/.test(root.tagName))return;
 var links=Array.from(root.querySelectorAll('a[href*="renoise" i]'));if(root.matches('a[href*="renoise" i]'))links.push(root);
 links.forEach(function(a){
  if(!ownLink(a.getAttribute('href')))return;
  var label=ownLinkText(a.textContent);if(!label){a.remove();return}
  var span=document.createElement('span');if(a.children.length)span.append.apply(span,Array.from(a.childNodes));else span.textContent=label;a.replaceWith(span);
 });
 root.querySelectorAll('img[src*="renoise" i]').forEach(function(img){var box=img.closest('.brand-box'),label=box&&box.querySelector('.brand-fallback');if(label){label.textContent='自家';label.style.visibility='visible'}img.remove()});
 [root].concat(Array.from(root.querySelectorAll('[aria-label],[title],[placeholder],[alt]'))).forEach(function(el){
  ownAttributes.forEach(function(name){var value=el.getAttribute(name);if(value&&/renoise/i.test(value))el.setAttribute(name,ownText(value))});
 });
 var walker=document.createTreeWalker(root,4),node;while(node=walker.nextNode())if(/renoise/i.test(node.data)&&!/^(SCRIPT|STYLE)$/.test(node.parentNode.tagName))node.data=ownText(node.data);
}
// Runs before the browser paints, so the name never flashes on screen.
if(typeof MutationObserver!=='undefined'){
 new MutationObserver(function(changes){changes.forEach(function(c){if(c.type==='childList')c.addedNodes.forEach(hideOwnName);else hideOwnName(c.target)})})
  .observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ownAttributes});
}
