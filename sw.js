/* Zely Live — Service Worker v197 (v331) : notifications push + revalidation "réseau d'abord" (anti-cache périmé) */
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
  // URLs ABSOLUES (comme Fideliz) : les notifications systeme Android n'acceptent pas toujours les chemins relatifs
  const iconUrl=new URL(data.icon||'/zely-icon-192.png',self.registration.scope).href;
  const badgeUrl=new URL('/zely-icon-192.png',self.registration.scope).href;
  const targetUrl=new URL(data.url||'/?view=messages',self.registration.scope).href;
  const options={
    body:data.body||'',
    icon:iconUrl,
    badge:badgeUrl,
    vibrate:isSos?[600,200,600,200,600]:[350,150,350],
    tag:data.tag||('zely-'+Date.now()),
    renotify:true,
    requireInteraction:false, // comme Fideliz : la notification disparait d'elle-meme (banniere OK sur Android)
    silent:false,
    dir:'ltr',
    lang:'fr',
    timestamp:Date.now(),
    data:{url:targetUrl}
  };
  e.waitUntil((async()=>{
    // Filet de securite : si une option est refusee, repli minimal (comme Fideliz)
    try{ await self.registration.showNotification(data.title||'Zely Live',options); }
    catch(err){
      try{ await self.registration.showNotification(data.title||'Zely Live',{body:data.body||'',icon:iconUrl,badge:badgeUrl,tag:options.tag,data:options.data}); }catch(_){}
    }
    // Relaie le push aux fenetres ouvertes : banniere immediate dans l'app (mode normal)
    try{
      const cls=await self.clients.matchAll({type:'window',includeUncontrolled:true});
      cls.forEach(c=>{ try{ c.postMessage({type:'sw-push',title:data.title||'Nouveau message',body:data.body||'',url:targetUrl}); }catch(_){} });
    }catch(_){}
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
  const url=(e.notification.data&&e.notification.data.url)||'/?view=messages';
  e.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const c of clients){
      if('focus' in c){ await c.focus(); if('navigate' in c){ try{ await c.navigate(url); }catch(err){} } return; }
    }
    await self.clients.openWindow(url);
  })());
});
