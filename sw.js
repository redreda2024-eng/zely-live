/* Zely Live — Service Worker : notifications push (messages, alertes) */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{
  let data={title:'Zely Live',body:'Nouveau message',url:'/?view=messages'};
  try{ if(e.data) data=Object.assign(data,e.data.json()); }catch(err){}
  e.waitUntil(self.registration.showNotification(data.title,{
    body:data.body||'',
    icon:'/logo.png',
    badge:'/logo.png',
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
