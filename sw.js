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
  try{ if(e.data) data=Object.assign(data,e.data.json()); }catch(err){}
  e.waitUntil(self.registration.showNotification(data.title,{
    body:data.body||'',
    icon:'/zely-icon-192.png',
    badge:'/zely-icon-192.png',
    tag:data.tag||'zely-msg',
    data:{url:data.url||'/?view=messages'}
  }));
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
