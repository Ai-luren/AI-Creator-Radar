// Single production startup entry. Load after all workbench scripts.
loadData().catch(function(e){if(location.protocol==='file:'){var localUrl='http://127.0.0.1:8080/';content.innerHTML='<section class="local-load-error"><h2>正在连接本机预览</h2><p>若本机预览服务已启动，页面会自动跳转；否则请双击项目根目录的启动命令打开完整页面。</p><a href="'+localUrl+'">重试打开 ↗</a></section>';fetch(localUrl,{mode:'no-cors',cache:'no-store'}).then(function(){location.replace(localUrl)}).catch(function(){}) ;return}content.innerHTML='<div class="empty">数据加载失败：'+esc(e.message)+'。请确认网络连接后刷新页面。</div>'});

if(location.protocol!=='file:'){
 document.addEventListener('visibilitychange',function(){if(!document.hidden)refreshLiveViewData()});
 window.addEventListener('pageshow',function(event){if(event.persisted)refreshLiveViewData()});
 window.setInterval(refreshLiveViewData,liveInterval);
}
