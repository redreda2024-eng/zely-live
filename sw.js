/* Zely Live — Service Worker v192 : notifications push + revalidation "réseau d'abord" (anti-cache périmé) */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  try{ const keys=await caches.keys(); await Promise.all(keys.map(k=>caches.delete(k))); }catch(err){}
  await self.clients.claim();
})()));

/* Le navigateur peut servir un ancien index.html/CSS depuis son cache : on force toujours le réseau. */
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET') return;
  let url;
  try{ url=new URL(req.url); }catch(err){ return; }
  if(url.origin!==self.location.origin) return;
  if(url.pathname.startsWith('/tiles/')||url.pathname.startsWith('/api/')) return;
  if(req.mode==='navigate'){
    e.respondWith(fetch(req,{cache:'reload'}).catch(()=>caches.match('/index.html').then(r=>r||Response.error())));
    return;
  }
  if(/\.(css|js|html|json|png|jpe?g|svg|webmanifest)$/i.test(url.pathname)){
    e.respondWith(fetch(req,{cache:'reload'}).catch(()=>caches.match(req).then(r=>r||Response.error())));
  }
});

self.addEventListener('push',e=>{
  let data={title:'Zely Live',body:'Nouveau message',url:'/?view=messages'};
  try{
    if(e.data){
      try{ data=Object.assign(data,e.data.json()); }
      catch(err){ const t=e.data.text(); if(t) data.body=t; }
    }
  }catch(err){}
  const isSos=/sos/i.test(String(data.title||'')+' '+String(data.url||''));
  const options={
    body:data.body||'',
    icon:'/zely-icon-192.png',
    badge:'/zely-icon-192.png',
    vibrate:[300,120,300],
    tag:data.tag||('zely-'+Date.now()),
    renotify:true,
    requireInteraction:true,
    silent:false,
    dir:'ltr',
    lang:'fr',
    timestamp:Date.now(),
    data:{url:data.url||'/?view=messages'}
  };
  if(isSos){ options.vibrate=[600,200,600,200,600]; options.requireInteraction=true; }
  e.waitUntil((async()=>{
    // Filet de securite : si une option n'est pas supportee par le navigateur, on reessaie en mode minimal
    try{ await self.registration.showNotification(data.title||'Zely Live',options); }
    catch(err){
      try{ await self.registration.showNotification(data.title||'Zely Live',{body:data.body||'',icon:'/zely-icon-192.png',badge:'/zely-icon-192.png',tag:options.tag,vibrate:[300,120,300],data:options.data}); }catch(_){}
    }
  })());
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=(e.notification.data&&e.notification.data.url)||'/?view=messages';
  e.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const c of clients){
      if('focus' in c){ await c.focus(); if('navigate' in c){ try{ await c.navigate(url); }catch(err){} } return; }
    }
    await self.clients.openWindow(url);
  })());
});
