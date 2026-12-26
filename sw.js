/* Zely Live — Service Worker v222 (v357) : notifications push + revalidation "réseau d'abord" (anti-cache périmé) */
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

// Abonnement expire : on demande a l'app de se reabonner (repris de Fideliz)
self.addEventListener('pushsubscriptionchange',e=>{
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    list.forEach(c=>{ try{ c.postMessage({type:'PUSH_RESUBSCRIBE'}); }catch(_){} });
  }));
});
self.addEventListener('message',e=>{ if(e.data==='SKIP_WAITING'||(e.data&&e.data.type==='skipWaiting')) self.skipWaiting(); });
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  if(e.action==='dismiss') return;
  const url=(e.notification.data&&e.notification.data.url)||'/?view=messages';
  e.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const c of clients){
      if('focus' in c){ await c.focus(); if('navigate' in c){ try{ await c.navigate(url); }catch(err){} } return; }
    }
    await self.clients.openWindow(url);
  })());
});self.addEventListener('push',e=>{
  let data={title:'Zely Live',body:'Nouveau message',url:'/?view=messages'};
  try{
    if(e.data){
      try{ data=Object.assign(data,e.data.json()); }
      catch(err){ const t=e.data.text(); if(t) data.body=t; }
    }
  }catch(err){}
  const iconUrl=new URL(data.icon||'/zely-icon-192.png',self.registration.scope).href;
  const badgeUrl=new URL('/zely-icon-192.png',self.registration.scope).href;
  const targetUrl=new URL(data.url||'/?view=messages',self.registration.scope).href;
  const isMsg=/messages/.test(String(data.url||''));
  const options={
    body:data.body||'',
    icon:iconUrl,
    badge:badgeUrl,
    vibrate:[350,150,350],
    tag:data.tag||('zely-'+Date.now()),
    renotify:true,
    requireInteraction:false,
    silent:false,
    dir:'ltr',
    lang:'fr',
    timestamp:Date.now(),
    data:{url:targetUrl},
    actions:isMsg?[{action:'reply',title:'Répondre'},{action:'dismiss',title:'Fermer'}]:[]
  };
  e.waitUntil((async()=>{
    let cls=[];
    try{ cls=await self.clients.matchAll({type:'window',includeUncontrolled:true}); }catch(_){}
    // Une seule notification : si l'application est ouverte et visible, on affiche seulement la bannière dans l'app
    const visible=cls.some(c=>c.visibilityState==='visible');
    if(!visible){
      try{ await self.registration.showNotification(data.title||'Zely Live',options); }
      catch(err){
        try{ await self.registration.showNotification(data.title||'Zely Live',{body:data.body||'',icon:iconUrl,badge:badgeUrl,tag:options.tag,data:options.data}); }catch(_){}
      }
    }
    cls.forEach(c=>{ try{ c.postMessage({type:'sw-push',title:data.title||'Nouveau message',body:data.body||'',url:targetUrl}); }catch(_){} });
  })());
});
// Abonnement expire : on demande a l'app de se reabonner (repris de Fideliz)
self.addEventListener('pushsubscriptionchange',e=>{
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    list.forEach(c=>{ try{ c.postMessage({type:'PUSH_RESUBSCRIBE'}); }catch(_){} });
  }));
});
self.addEventListener('message',e=>{ if(e.data==='SKIP_WAITING'||(e.data&&e.data.type==='skipWaiting')) self.skipWaiting(); });
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  if(e.action==='dismiss') return;
  const url=(e.notification.data&&e.notification.data.url)||'/?view=messages';
  e.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const c of clients){
      if('focus' in c){ await c.focus(); if('navigate' in c){ try{ await c.navigate(url); }catch(err){} } return; }
    }
    await self.clients.openWindow(url);
  })());
});
