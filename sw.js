/* Zely Live — Service Worker v435 (v570) : demarrage rapide.
   - Fichiers versionnes (?v=NNN) : cache d'abord (immuables, jamais re-tous les jours telecharges).
   - Page (index) : reseau prioritaire (mise a jour immediate), cache en secours si reseau lent ou absent.
   - verification de mise a jour (/index.html?update-check=) : toujours le reseau frais, jamais le cache.
   - La detection de nouvelle version reste faite par l'app (zelyCheckUpdate), qui force alors le rechargement. */
const ZELY_CACHE='zely-cache-v570';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  try{ const keys=await caches.keys(); await Promise.all(keys.filter(k=>k!==ZELY_CACHE).map(k=>caches.delete(k))); }catch(err){}
  await self.clients.claim();
})()));

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET') return;
  let url;
  try{ url=new URL(req.url); }catch(err){ return; }
  if(url.origin!==self.location.origin) return;
  if(url.pathname.startsWith('/tiles/')||url.pathname.startsWith('/tiles-claire/')||url.pathname.startsWith('/api/')) return;
  const isAsset=/\.(css|js|html|json|png|jpe?g|svg|webp|webmanifest)$/i.test(url.pathname);
  if(!isAsset&&req.mode!=='navigate') return;
  // Verification de version par l'app : reseau frais obligatoire (sinon la mise a jour auto ne verrait jamais la nouveaute)
  if(url.search.includes('update-check=')) return;
  const versioned=/[?&]v=\d+/.test(url.search);
  e.respondWith((async()=>{
    const cache=await caches.open(ZELY_CACHE);
    if(req.mode==='navigate'||/\.html$/i.test(url.pathname)){
      const cached=await caches.match('/index.html');
      const net=fetch(req,{cache:'reload'}).then(async r=>{
        if(r&&r.ok){ try{ await cache.put('/index.html',r.clone()); }catch(err){} }
        return r;
      }).catch(()=>null);
      if(url.search.includes('_u=')){ const freshNow=await net; if(freshNow) return freshNow; } // v381 : rechargement de mise a jour force le reseau frais immediatement
      // v415 : le reseau est prioritaire pour la page (nouvelle version des l'ouverture) ; le cache ne sert qu'en secours si le reseau tarde (>1,2 s) ou echoue
      const freshNow=await Promise.race([net,new Promise(res=>setTimeout(()=>res(null),1200))]);
      if(freshNow) return freshNow;
      if(cached){ net.catch(()=>{}); return cached; }
      const fresh=await net;
      if(fresh) return fresh;
      return Response.error();
    }
    if(versioned){
      const hit=await caches.match(req);
      if(hit) return hit;
      const r=await fetch(req);
      if(r&&r.ok){ try{ await cache.put(req,r.clone()); }catch(err){} }
      return r;
    }
    try{
      const r=await fetch(req,{cache:'reload'});
      if(r&&r.ok){ try{ await cache.put(req,r.clone()); }catch(err){} }
      return r;
    }catch(err){
      const hit=await caches.match(req);
      return hit||Response.error();
    }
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
    // v499 : si l'utilisateur est deconnecte sur ce navigateur, aucun push ne doit s'afficher
    try{
      const _sc=await caches.open('zely-session');
      if(await _sc.match(new URL('/__zely_logged_out__', self.location.origin).href)) return;
    }catch(_){}
    // Push perime (recu en retard a l'ouverture de l'app) : on l'ignore completement.
    if(data.ts && (Date.now()-Number(data.ts))>5*60*1000) return;
    // v387 : anti-rejeu — le meme tag dans la meme minute n'est traite qu'une seule fois
    const _rtag=String(data.tag||((data.title||'')+'|'+(data.body||'')));
    const _now=Date.now();
    if(globalThis._zelyRecentTags && globalThis._zelyRecentTags.has(_rtag) && (_now-globalThis._zelyRecentTags.get(_rtag))<60000) return;
    if(!globalThis._zelyRecentTags) globalThis._zelyRecentTags=new Map();
    globalThis._zelyRecentTags.set(_rtag,_now);
    if(globalThis._zelyRecentTags.size>120) globalThis._zelyRecentTags.clear();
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
    cls.forEach(c=>{ try{ c.postMessage({type:'sw-push',title:data.title||'Nouveau message',body:data.body||'',url:targetUrl,ts:data.ts||0}); }catch(_){} });
  })());
});
