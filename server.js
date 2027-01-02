// Zely Live — serveur statique + API temps réel
// Lancement : node server.js   (PORT=8765 par défaut)
// HTTPS automatique si key.pem + cert.pem présents (requis pour le GPS sur téléphone).
// Données persistées dans zely-data.json (comptes, positions, lieux, messages).
const http=require('http'),https=require('https'),fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),zlib=require('zlib');
let webpush=null; try{ webpush=require('web-push'); }catch(e){ console.log('web-push absent : push désactivé'); }
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.webp':'image/webp'};

/* ---------------- Base de données (fichier JSON) ---------------- */
const DATA_FILE=process.env.ZELY_DATA_FILE?path.resolve(process.env.ZELY_DATA_FILE):path.join(__dirname,'zely-data.json');
let DB={accounts:[],circles:{},invites:[],positions:{},history:{},places:{},messages:[],tokens:{},subs:{},vapid:null,geoState:{},alerts:[],reminderSent:{},events:[],trackers:[]};
const liveSeen={}; // v477 : derniere pulsation reseau en memoire (pas de write disque, remis a zero au redemarrage)
try{ if(fs.existsSync(DATA_FILE)) DB=Object.assign(DB,JSON.parse(fs.readFileSync(DATA_FILE,'utf8'))); }catch(e){ console.error('zely-data.json illisible, base neuve:',e.message); }
DB.reminderSent=DB.reminderSent||{};
DB.events=DB.events||[];
DB.trackers=DB.trackers||[];
function hashTrackerToken(t){ return crypto.createHash('sha256').update(String(t||'')).digest('hex'); }
function publicTracker(tr){
  if(!tr) return null;
  const {tokenHash,...pub}=tr;
  return pub;
}
let saveTimer=null;
function saveDB(){
  if(saveTimer) clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>{
    try{
      const tmp=DATA_FILE+'.tmp';
      fs.writeFileSync(tmp,JSON.stringify(DB));
      if(fs.existsSync(DATA_FILE)){ try{ fs.copyFileSync(DATA_FILE,DATA_FILE+'.backup.json'); }catch(e){} }
      fs.renameSync(tmp,DATA_FILE);
    }catch(e){ console.error('Sauvegarde impossible:',e.message); }
  },150);
}
if(webpush){
  try{
    if(!DB.vapid){ DB.vapid=webpush.generateVAPIDKeys(); saveDB(); }
    webpush.setVapidDetails('mailto:contact@zely.live',DB.vapid.publicKey,DB.vapid.privateKey);
  }catch(e){ console.error('VAPID init:',e.message); webpush=null; }
}
DB.subs=DB.subs||{};
DB.geoState=DB.geoState||{};
DB.shares=DB.shares||{};
/* Migration des jetons : clés brutes (48 hex) -> sha256 (64 hex), jamais stockés en clair au repos */
try{
  let changed=false; const nt={};
  for(const [k,v] of Object.entries(DB.tokens||{})){
    if(/^[a-f0-9]{64}$/.test(k)){ nt[k]=v; }
    else { nt[crypto.createHash('sha256').update(k).digest('hex')]=v; changed=true; }
  }
  DB.tokens=nt;
  if(changed) saveDB();
}catch(e){ console.error('Migration tokens:',e.message); }
const uid=p=>p+'_'+crypto.randomBytes(8).toString('hex');
/* ---------------- Alertes serveur (partagées par la famille) ---------------- */
function pushAlert(circleId, type, title, body, extra){
  DB.alerts=DB.alerts||[];
  const a=Object.assign({ id:uid('al'), circleId, type, title, body, t:Date.now() }, extra||{});
  DB.alerts.push(a);
  if(DB.alerts.length>1500) DB.alerts.splice(0,DB.alerts.length-1500);
  return a;
}
/* Audience des notifications : le Parent (proprietaire du cercle) recoit tout
   (membres + lui-meme, y compris ses propres arrivees/departs de lieu) ; un membre
   ne recoit que les alertes le concernant (accountId === lui-meme), jamais les
   siennes ni celles des autres membres. */
function circleOwnerId(circleId){ const c=DB.circles&&DB.circles[circleId]; return c?c.ownerId:null; }
function alertAudience(circleId, subjectId, actorId){
  const owner=circleOwnerId(circleId);
  return (DB.accounts||[]).filter(x=>x.circleId===circleId&&(x.id===owner||(x.id===subjectId&&!(actorId&&x.id===actorId))));
}
function pushSend(sub,payload){
  // Priorite haute + duree de vie courte (3 min max) : un push en retard n'est jamais livre des heures apres.
  // Horodatage ts : le Service Worker ignore aussi tout push perime recu a l'ouverture de l'app.
  let body=payload;
  try{ const o=JSON.parse(payload); if(o&&typeof o==='object'){ o.ts=Date.now(); body=JSON.stringify(o); } }catch(e){}
  return webpush.sendNotification(sub,body,{TTL:180,urgency:'high',headers:{Urgency:'high',Priority:'10'}});
}
function sendPushToAudience(circleId, subjectId, actorId, payload){
  if(!webpush) return;
  alertAudience(circleId,subjectId,actorId).forEach(x=>{
    (DB.subs[x.id]||[]).forEach(sub=>pushSend(sub,payload).catch(err=>{
      if(err&&err.statusCode&&(err.statusCode===404||err.statusCode===410||err.statusCode===403)){ DB.subs[x.id]=(DB.subs[x.id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); }
    }));
  });
}
function sendPushCircle(circleId, payload){
  if(!webpush) return;
  (DB.accounts||[]).filter(x=>x.circleId===circleId).forEach(x=>{
    (DB.subs[x.id]||[]).forEach(sub=>pushSend(sub,payload).catch(err=>{
      if(err&&err.statusCode&&(err.statusCode===404||err.statusCode===410||err.statusCode===403)){ DB.subs[x.id]=(DB.subs[x.id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); }
    }));
  });
}
/* Heure locale de la famille (Maroc) : fuseau Africa/Casablanca, quel que soit le serveur. */
function zelyNowParts(){
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Casablanca',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  const p={}; fmt.formatToParts(new Date()).forEach(x=>{ if(x.type!=='literal') p[x.type]=x.value; });
  if(p.hour==='24') p.hour='00';
  return {date:`${p.year}-${p.month}-${p.day}`, hm:`${p.hour}:${p.minute}`};
}
function hmMin(hm){ const [h,m]=String(hm||'00:00').split(':').map(Number); return h*60+m; }
function dueWindow(timeStr, hm){ const t=hmMin(timeStr), n=hmMin(hm); return n>=t && n<t+10; } // fenetre 10 min (rattrapage)
/* 🎂 Anniversaires : notification a partir de 10h (heure du Maroc) le jour J,
   avec rattrapage toute la journee (jusqu'a 22h) si le serveur etait arrete a 10h. */
function birthdayReminders(){
  const {date,hm}=zelyNowParts();
  const n=hmMin(hm);
  if(n<hmMin('10:00')||n>=hmMin('22:00')) return;
  let changed=false;
  (DB.accounts||[]).forEach(a=>{
    if(!a.birthday||String(a.birthday).slice(5)!==date.slice(5)) return;
    const key='bday:'+a.id+':'+date;
    if(DB.reminderSent[key]) return;
    DB.reminderSent[key]=Date.now(); changed=true;
    const name=[a.prenom,a.nom].filter(Boolean).join(' ')||'Membre';
    const audience=(DB.accounts||[]).filter(x=>x.circleId===a.circleId).map(x=>x.id);
    // Notif dans l'app (Alertes) pour chaque membre + push a tous les abonnes du cercle.
    audience.forEach(id=>pushAlert(a.circleId,'birthday','🎂 Anniversaire',name+' fête son anniversaire aujourd’hui !',{accountId:id}));
    if(webpush){
      const payload=JSON.stringify({title:'🎂 Anniversaire',body:name+' fête son anniversaire aujourd’hui !',url:'/?view=membres',tag:key});
      audience.forEach(id=>{ (DB.subs[id]||[]).forEach(sub=>pushSend(sub,payload).catch(err=>{
        if(err&&err.statusCode&&(err.statusCode===404||err.statusCode===410||err.statusCode===403)){ DB.subs[id]=(DB.subs[id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); }
      })); });
    }
  });
  const cut=Date.now()-60*864e5;
  Object.keys(DB.reminderSent).forEach(k=>{ if(DB.reminderSent[k]<cut){ delete DB.reminderSent[k]; changed=true; } });
  if(changed) saveDB();
}
/* 📅 Rappels d'evenements d'agenda : a l'heure choisie (0/15min/1h/1jour avant),
   interpretes en heure du Maroc (Africa/Casablanca), avec rattrapage limite. */
function casaEpoch(dateStr,timeStr){
  const [y,mo,d]=String(dateStr).split('-').map(Number);
  const [h,mi]=String(timeStr||'00:00').split(':').map(Number);
  if(!y||!mo||!d) return NaN;
  let t=Date.UTC(y,mo-1,d,h||0,mi||0);
  for(let i=0;i<3;i++){
    const parts={};
    new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Casablanca',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date(t)).forEach(x=>{ if(x.type!=='literal') parts[x.type]=x.value; });
    if(parts.hour==='24') parts.hour='00';
    const wallAsUTC=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute);
    const diff=t-wallAsUTC; // decalage Casablanca par rapport a UTC a cet instant
    const want=Date.UTC(y,mo-1,d,h||0,mi||0);
    const nt=want-diff;
    if(nt===t) break;
    t=nt;
  }
  return t;
}
function eventReminders(){
  if(!DB.events||!DB.events.length) return;
  const now=Date.now();
  let changed=false;
  (DB.events||[]).forEach(ev=>{
    if(ev.reminder==null) return;
    const evEpoch=casaEpoch(ev.date,ev.time);
    if(!Number.isFinite(evEpoch)) return;
    const target=evEpoch-(+ev.reminder)*60000;
    const end=(+ev.reminder>0)?evEpoch+30*60000:evEpoch+60*60000;
    if(now<target||now>=end) return;
    const key='evrem:'+ev.id+':'+ev.date+'T'+ev.time+':'+ev.reminder;
    if(DB.reminderSent[key]) return;
    DB.reminderSent[key]=now; changed=true;
    const members=(DB.accounts||[]).filter(x=>x.circleId===ev.circleId);
    const vis=new Set(ev.visibleTo==='all'?members.map(x=>x.id):(Array.isArray(ev.visibleTo)?ev.visibleTo:[]));
    if(ev.createdBy) vis.add(ev.createdBy);
    const audience=members.filter(x=>vis.has(x.id)).map(x=>x.id);
    const when=(+ev.reminder===0)?'maintenant':(+ev.reminder>=1440?'dans 1 jour':(+ev.reminder>=60?'dans 1 heure':'dans '+ev.reminder+' minutes'));
    const body=ev.title+' — '+when+' ('+String(ev.time).slice(0,5)+')';
    const payload=JSON.stringify({title:'📅 Rappel '+ev.title,body,url:'/?view=agenda',tag:key});
    audience.forEach(id=>{
      pushAlert(ev.circleId,'event','📅 '+ev.title,body,{accountId:id,eventId:ev.id});
      (DB.subs[id]||[]).forEach(sub=>{ if(webpush) pushSend(sub,payload).catch(err=>{
        if(err&&err.statusCode&&(err.statusCode===404||err.statusCode===410||err.statusCode===403)){ DB.subs[id]=(DB.subs[id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); }
      }); });
    });
  });
  if(changed) saveDB();
}
setInterval(birthdayReminders,60*1000);
setInterval(eventReminders,30*1000);
setTimeout(birthdayReminders,5000);
setTimeout(eventReminders,6000);

/* Chien de garde : un membre suivi qui n'émet plus de position (téléphone fermé/veille)
   génère une alerte « Aucun signal » — sinon un départ de la maison passe inaperçu. */
let lastWatchdogAt=0;
function silentWatchdog(){
  // Desactive : plus aucune alerte ni push "Aucun signal"
  return;
  const now=Date.now(); lastWatchdogAt=now;
  const MIN=20*60000;
  let changed=false;
  (DB.accounts||[]).forEach(a=>{
    const pos=DB.positions[a.id]; if(!pos||!pos.t) return;
    if(now-pos.t<MIN){
      // Position revenue : on reautorise une seule alerte pour une future perte de signal
      if(a.lastSilentWarnAt){ a.lastSilentWarnAt=0; changed=true; }
      return;
    }
    // Alerte deja envoyee pour cette periode sans signal : ne jamais repeter
    if(a.lastSilentWarnAt) return;
    a.lastSilentWarnAt=now; changed=true;
    const name=[a.prenom,a.nom].filter(Boolean).join(' ')||'Membre';
    const minsAgo=Math.round((now-pos.t)/60000);
    const body=name+' n\'a pas envoyé de position depuis '+minsAgo+' min. Dernière position : '+pos.lat.toFixed(5)+', '+pos.lng.toFixed(5)+' à '+new Date(pos.t).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+'.';
    pushAlert(a.circleId,'phoneoff','📵 Aucun signal',body,{accountId:a.id});
    if(webpush){
      const payload=JSON.stringify({title:'📵 Aucun signal — '+name,body:body,url:'/?view=alertes',tag:'silent-'+a.id});
      sendPushToAudience(a.circleId,a.id,null,payload);
    }
  });
  if(changed) saveDB();
}
setInterval(silentWatchdog,60000);
function maybeWatchdog(){ if(Date.now()-lastWatchdogAt>50000) silentWatchdog(); }
const digits=s=>String(s||'').replace(/[^\d]/g,'');
// Meme numero accepte sous ses variantes : 212661388002 = 0661388002 (Maroc)
function phoneVariants(p){
  let d=digits(p);
  if(d.startsWith('00')&&d.length>2) d=d.slice(2);
  const out=[d];
  if(d.startsWith('212')&&d.length===12) out.push('0'+d.slice(3));
  if(d.startsWith('0')&&d.length===10) out.push('212'+d.slice(1));
  if(d.length===9&&/^[5-7]/.test(d)){ out.push('0'+d); out.push('212'+d); }
  return [...new Set(out)];
}
function samePhone(a,b){
  const va=new Set(phoneVariants(a));
  return phoneVariants(b).some(x=>va.has(x));
}
function intlPhone(p){ let d=digits(p); if(d.startsWith('00')) d=d.slice(2); if(d.startsWith('0')) d='212'+d.slice(1); return d; }
// pingwa (API officielle Meta, gratuit 30 msg/mois) : l'utilisateur envoie "join" au bot et recoit une cle pw_...
async function sendPingwaWhatsApp(apikey, text){
  try{
    const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(),12000);
    const r=await fetch('https://pingwa.dev/v1/notify',{method:'POST',signal:ctl.signal,headers:{'Authorization':'Bearer '+apikey,'Content-Type':'application/json'},body:JSON.stringify({text})});
    clearTimeout(to);
    const body=(await r.text()).slice(0,300);
    if(!r.ok) return {ok:false,error:'HTTP '+r.status+' '+body};
    return {ok:true};
  }catch(e){ return {ok:false,error:(e&&e.message)||'reseau'}; }
}
// CallMeBot (gratuit) : envoie un vrai message WhatsApp au numero (l'utilisateur active une fois avec sa cle)
async function sendCallMeBotWhatsApp(phone, apikey, text){
  try{
    const url='https://api.callmebot.com/whatsapp.php?phone='+encodeURIComponent(intlPhone(phone))+'&text='+encodeURIComponent(text)+'&apikey='+encodeURIComponent(apikey);
    const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(),10000);
    const r=await fetch(url,{signal:ctl.signal}); clearTimeout(to);
    const body=(await r.text()).slice(0,300);
    if(!r.ok) return {ok:false,error:'HTTP '+r.status};
    if(/invalid|apikey|error/i.test(body) && !/sent|success|ok/i.test(body)) return {ok:false,error:body};
    return {ok:true};
  }catch(e){ return {ok:false,error:(e&&e.message)||'reseau'}; }
}
function haversineSrv(a,b){
  const R=6371000, rad=d=>d*Math.PI/180;
  const dLa=rad(b.lat-a.lat), dLo=rad(b.lng-a.lng);
  return 2*R*Math.asin(Math.sqrt(Math.sin(dLa/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLo/2)**2));
}
/* v478 : depuis quand un membre est sur un lieu enregistre (ex. Maison depuis hier).
   Base sur l'historique serveur (7 jours) et non sur l'historique local du telephone
   qui commence seulement a l'ouverture de l'application. Tolere jusqu'a 3 points GPS
   aberrants consecutifs autour du lieu sans casser la duree. */
function placeDwellInfo(accountId, pos, circleId){
  if(!pos||!Number.isFinite(+pos.lat)||!Number.isFinite(+pos.lng)) return null;
  const pls=DB.places[circleId]||[];
  let best=null, bd=1e9, tol=0;
  for(const p of pls){
    if(!p||!Number.isFinite(+p.lat)||!Number.isFinite(+p.lng)) continue;
    const rv=+p.radius;
    const rad=Number.isFinite(rv)&&rv>0?Math.max(10,Math.min(500,rv)):20;
    const t=Math.max(rad,80)+20; // meme tolerance que le snap client (80 m) + marge de derive GPS
    const d=haversineSrv(pos,p);
    if(d<=t && d<bd){ bd=d; best=p; tol=t; }
  }
  if(!best) return null;
  const hl=DB.history[accountId]||[];
  const now=Date.now(), cutoff=now-7*864e5;
  let since=null, outside=0;
  for(let i=hl.length-1;i>=0;i--){
    const h=hl[i]; if(!h||!Number.isFinite(+h.t)) continue;
    const ht=+h.t; if(ht>now+60000) continue; if(ht<cutoff) break;
    const d=haversineSrv({lat:+h.lat,lng:+h.lng},best);
    if(d<=tol){ outside=0; since=ht; }
    else { outside++; if(outside>3) break; }
  }
  if(since==null) since=(+pos.t||now);
  return { id:best.id||null, name:best.name||'', since };
}
function fmtDistSrv(m){ m=+m||0; return m<1000?Math.round(m)+' m':(m/1000).toFixed(1).replace('.',',')+' km'; }
function fmtRadiusSrv(m){ m=+m||0; return m<1000?Math.round(m)+' m':((m/1000).toFixed(1).replace(/\.0$/,'').replace('.',',')+' km'); }
function parseUA(ua){
  ua=String(ua||''); if(!ua) return null;
  let type='desktop', platform='Inconnu';
  if(/iPad|Tablet/.test(ua)){ type='tablet'; platform='iPad'; }
  else if(/iPhone/.test(ua)){ type='mobile'; platform='iPhone'; }
  else if(/Android/.test(ua)){ type='mobile'; platform='Android'; }
  else if(/Windows/.test(ua)){ platform='Windows'; }
  else if(/Macintosh|Mac OS/.test(ua)){ platform='macOS'; }
  else if(/Linux/.test(ua)){ platform='Linux'; }
  else if(/Mobile/.test(ua)){ type='mobile'; }
  let browser='Navigateur';
  if(/Edg\//.test(ua)) browser='Edge';
  else if(/OPR\/|Opera/.test(ua)) browser='Opera';
  else if(/Firefox\//.test(ua)) browser='Firefox';
  else if(/CriOS|Chrome\//.test(ua)) browser='Chrome';
  else if(/Safari\//.test(ua)) browser='Safari';
  return {type,platform,browser,ua:ua.slice(0,180)};
}
function hashPassword(pw){ const salt=crypto.randomBytes(16).toString('hex'); return salt+':'+crypto.scryptSync(String(pw),salt,64).toString('hex'); }
function checkPassword(pw,stored){ try{ const [salt,hash]=String(stored).split(':'); const h=crypto.scryptSync(String(pw),salt,64); return crypto.timingSafeEqual(Buffer.from(hash,'hex'),h); }catch(e){ return false; } }
const DUMMY_HASH=hashPassword('zely-dummy-timing-equalizer');
/* v596 : e-mail de recuperation (Parent uniquement) + code temporaire via Brevo */
const BREVO_API_KEY=process.env.BREVO_API_KEY||'';
const BREVO_SENDER_EMAIL=process.env.BREVO_SENDER_EMAIL||'';
const BREVO_SENDER_NAME=process.env.BREVO_SENDER_NAME||'Zely Live';
const BREVO_API_URL=process.env.BREVO_API_URL||'https://api.brevo.com/v3/smtp/email';
function normEmail(v){ return String(v||'').trim().toLowerCase(); }
function validEmail(e){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length<=254; }
function makeEmailCode(){ return String(crypto.randomInt(0,1000000)).padStart(6,'0'); }
function hashEmailCode(code){ return crypto.createHash('sha256').update(String(code)).digest('hex'); }
function maskEmail(e){ const [u,d]=String(e||'').split('@'); if(!u||!d) return ''; return u.slice(0,2)+(u.length>2?'***':'')+'@'+d; }
async function sendBrevoEmail(to,subject,text,html){
  if(!BREVO_API_KEY||!BREVO_SENDER_EMAIL) return {ok:false,error:'config'};
  try{
    const ctl=new AbortController(); const timer=setTimeout(()=>ctl.abort(),12000);
    const r=await fetch(BREVO_API_URL,{method:'POST',signal:ctl.signal,headers:{'api-key':BREVO_API_KEY,'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({sender:{email:BREVO_SENDER_EMAIL,name:BREVO_SENDER_NAME},to:[{email:to}],subject,textContent:text,htmlContent:html})});
    clearTimeout(timer);
    if(!r.ok){ const body=(await r.text()).slice(0,300); return {ok:false,error:'HTTP '+r.status+' '+body}; }
    return {ok:true};
  }catch(e){ return {ok:false,error:(e&&e.message)||'reseau'}; }
}
function storeEmailCode(email,purpose,extra){
  DB.emailCodes=DB.emailCodes||[];
  DB.emailCodes.forEach(x=>{ if(x.email===email&&x.purpose===purpose&&!x.usedAt) x.usedAt=Date.now(); });
  const code=makeEmailCode();
  const rec=Object.assign({id:uid('ec'),email,purpose,codeHash:hashEmailCode(code),createdAt:Date.now(),expiresAt:Date.now()+15*60*1000,attempts:0,usedAt:null},extra||{});
  DB.emailCodes.push(rec);
  if(DB.emailCodes.length>500) DB.emailCodes.splice(0,DB.emailCodes.length-500);
  return {rec,code};
}
function consumeEmailCode(email,purpose,code){
  DB.emailCodes=DB.emailCodes||[];
  const rec=DB.emailCodes.filter(x=>x.email===email&&x.purpose===purpose&&!x.usedAt).sort((a,b)=>b.createdAt-a.createdAt)[0];
  if(!rec) return {ok:false,error:'Demandez un code par e-mail.'};
  if(Date.now()>rec.expiresAt) return {ok:false,error:'Code expire. Demandez un nouveau code.'};
  if(rec.attempts>=5) return {ok:false,error:'Trop de tentatives. Demandez un nouveau code.'};
  if(!/^\d{6}$/.test(String(code||''))||rec.codeHash!==hashEmailCode(String(code||''))){ rec.attempts=(rec.attempts||0)+1; saveDB(); return {ok:false,error:'Code incorrect.'}; }
  rec.usedAt=Date.now();
  return {ok:true,rec};
}
function emailCodeMessage(code,title){
  const text=title+'\n\nVotre code Zely Live est : '+code+'\n\nCe code est valable 15 minutes. Si vous n\'etes pas a l\'origine de cette demande, ignorez cet e-mail.\n\nL\'equipe Zely Live';
  const html='<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#111B21"><h2 style="color:#008069;margin:0 0 12px">'+title+'</h2><p>Votre code de verification Zely Live est :</p><p style="font-size:32px;font-weight:800;letter-spacing:6px;color:#008069;margin:16px 0">'+code+'</p><p>Ce code est valable <b>15 minutes</b>.</p><p style="color:#667781;font-size:13px">Si vous n\'etes pas a l\'origine de cette demande, ignorez cet e-mail.</p><p style="color:#667781;font-size:13px">L\'equipe Zely Live</p></div>';
  return {text,html};
}
function genCode(){ const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c=''; for(let i=0;i<6;i++) c+=A[Math.floor(Math.random()*A.length)]; return 'ZL-'+c; }
function publicAccount(a){
  if(!a) return null;
  const {passwordHash,tokens,geoConsent,email,emailVerifiedAt,...pub}=a;
  if(pub.device&&typeof pub.device==='object'){ const {ua,...dv}=pub.device; pub.device=dv; }
  return pub;
}
function accountByPhone(phone){
  return DB.accounts.find(a=>samePhone(a.phone,phone));
}
function makeToken(accountId){
  const t=crypto.randomBytes(24).toString('hex');
  const h=crypto.createHash('sha256').update(t).digest('hex');
  const now=Date.now();
  for(const k of Object.keys(DB.tokens)){ const v=DB.tokens[k]; if(v&&typeof v==='object'&&v.e&&v.e<now) delete DB.tokens[k]; }
  DB.tokens[h]={a:accountId,e:now+30*24*3600*1000};
  saveDB(); return t;
}
function authAccount(req){
  const h=req.headers.authorization||'';
  const token=h.startsWith('Bearer ')?h.slice(7):'';
  if(!token) return null;
  const key=crypto.createHash('sha256').update(token).digest('hex');
  const entry=DB.tokens[key];
  if(!entry) return null;
  if(typeof entry==='object'){
    if(entry.e&&entry.e<Date.now()){ delete DB.tokens[key]; saveDB(); return null; }
    return DB.accounts.find(a=>a.id===entry.a)||null;
  }
  return DB.accounts.find(a=>a.id===entry)||null;
}
/* Limitation des tentatives (par clé, fenêtre glissante simple en mémoire) */
const rateMap=new Map();
function rateLimited(key,limit,windowMs){
  const now=Date.now(); let e=rateMap.get(key);
  if(!e||e.resetAt<now){ e={count:0,resetAt:now+windowMs}; rateMap.set(key,e); }
  e.count++;
  return e.count>limit;
}
function rateReset(key){ rateMap.delete(key); }
function clientIp(req){ return (req.socket&&req.socket.remoteAddress)||'unknown'; }
function circleOf(a){ return a?DB.circles[a.circleId]:null; }
function isCircleOwner(a){ const c=circleOf(a); return !!(c && c.ownerId===a.id); }
function json(res,code,obj){ const body=JSON.stringify(obj); res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}); res.end(body); }
function readBody(req){
  return new Promise((resolve,reject)=>{
    let size=0; const chunks=[];
    req.on('data',ch=>{ size+=ch.length; if(size>5*1024*1024){ req.destroy(); reject(new Error('body too large')); return; } chunks.push(ch); });
    req.on('end',()=>{ try{ resolve(chunks.length?JSON.parse(Buffer.concat(chunks).toString('utf8')):{}); }catch(e){ reject(e); } });
    req.on('error',reject);
  });
}

/* ---------------- API ---------------- */
async function handleApi(req,res,url){
  const route=url.pathname;
  const needAuth=()=>authAccount(req);
  try{
    // Migration one-shot : POST /api/admin/import avec en-tête x-import-token == env ZELY_IMPORT_TOKEN.
    // Remplace la base par le JSON fourni (comptes, photos, messages, positions). Désactivé si le jeton n'est pas défini.
    if(req.method==='POST' && route==='/api/admin/import'){
      const expected=process.env.ZELY_IMPORT_TOKEN||'';
      const got=String(req.headers['x-import-token']||'');
      if(!expected || got.length!==expected.length || !crypto.timingSafeEqual(Buffer.from(got),Buffer.from(expected))) return json(res,401,{error:'Jeton d\'import invalide.'});
      const b=await readBody(req);
      if(!b || !Array.isArray(b.accounts) || !b.accounts.length) return json(res,400,{error:'Base invalide : aucun compte.'});
      const keepVapid=DB.vapid;
      DB=Object.assign({accounts:[],circles:{},invites:[],positions:{},history:{},places:{},messages:[],tokens:{},subs:{},vapid:null,geoState:{},alerts:[]}, b);
      if(!DB.vapid) DB.vapid=keepVapid;
      DB.alerts=DB.alerts||b.alerts||[];
      saveDB();
      return json(res,200,{ok:true,accounts:DB.accounts.length,messages:(DB.messages||[]).length,positions:Object.keys(DB.positions||{}).length});
    }
    // Vérification publique : ce numéro a-t-il une invitation en attente ? Le mot de passe saisi est-il le code provisoire ?
    if(req.method==='POST' && route==='/api/auth/invite-status'){
      const b=await readBody(req); const phone=digits(b.phone); const code=String(b.code||'').toUpperCase().trim();
      if(phone.length<8) return json(res,200,{invited:false});
      const inv=DB.invites.find(i=>samePhone(i.phone,phone) && i.status==='pending');
      if(!inv) return json(res,200,{invited:false});
      const expired=Date.now()>inv.expiresAt;
      return json(res,200,{invited:true, expired, codeMatches:!expired && String(inv.code).toUpperCase()===code});
    }
    if(req.method==='POST' && route==='/api/auth/email-code'){
      const b=await readBody(req);
      const email=normEmail(b.email);
      if(!validEmail(email)) return json(res,400,{error:'Adresse e-mail invalide.'});
      if(String(b.purpose||'signup')!=='signup') return json(res,400,{error:'Type de code invalide.'});
      if(rateLimited('emailcode:'+email,5,10*60*1000)) return json(res,429,{error:'Trop de demandes. Réessayez dans quelques minutes.'});
      if(rateLimited('emailcode-ip:'+clientIp(req),30,10*60*1000)) return json(res,429,{error:'Trop de demandes. Réessayez dans quelques minutes.'});
      const {rec,code}=storeEmailCode(email,'signup');
      const msg=emailCodeMessage(code,'Vérifiez votre e-mail');
      const sent=await sendBrevoEmail(email,'Zely Live - Code de vérification',msg.text,msg.html);
      if(!sent.ok){
        rec.usedAt=Date.now();
        saveDB();
        return json(res,503,{error:'Envoi de l\'e-mail impossible pour le moment. Réessayez plus tard.'});
      }
      saveDB();
      return json(res,200,{ok:true});
    }
    if(req.method==='POST' && route==='/api/auth/signup'){
      const b=await readBody(req);
      const phone=digits(b.phone), password=String(b.password||'');
      if(phone.length<8||phone.length>15) return json(res,400,{error:'Numéro de téléphone invalide (8 à 15 chiffres).'});
      if(password.length<6) return json(res,400,{error:'Mot de passe trop court (6 caractères minimum).'});
      if(b.adult18!==true) return json(res,400,{error:'Confirmation 18 ans ou plus requise pour le Parent responsable.'});
      if(rateLimited('signup:'+clientIp(req),10,3600*1000)) return json(res,429,{error:'Trop de tentatives. Réessayez dans une heure.'});
      if(!String(b.prenom||'').trim()) return json(res,400,{error:'Le prénom est requis.'});
      const email=normEmail(b.email), emailCode=String(b.emailCode||'').trim();
      if(!validEmail(email)) return json(res,400,{error:'Adresse e-mail valide requise pour le compte Parent.'});
      if(!/^\d{6}$/.test(emailCode)) return json(res,400,{error:'Code de vérification e-mail requis (6 chiffres).'});
      if(accountByPhone(phone)) return json(res,409,{error:'Ce numéro a déjà un compte. Connectez-vous.'});
      const ec=consumeEmailCode(email,'signup',emailCode);
      if(!ec.ok) return json(res,400,{error:ec.error});
      const circleId=uid('circle');
      const account={ id:uid('acc'), phone, passwordHash:hashPassword(password), email, emailVerifiedAt:Date.now(),
        prenom:String(b.prenom).trim(), nom:String(b.nom||'').trim(), photo:b.photo||null, device:b.device||parseUA(req.headers['user-agent']),
        address:b.address||null, birthDay:(b.birthDay!=null&&Number.isFinite(+b.birthDay))?Math.max(1,Math.min(31,Math.round(+b.birthDay))):null, birthMonth:(b.birthMonth!=null&&Number.isFinite(+b.birthMonth))?Math.max(1,Math.min(12,Math.round(+b.birthMonth))):null, role:'parent', circleId, relation:'Vous',
        age:b.age!=null?b.age:null, adult18:!!b.adult18, sexe:b.sexe||null, createdAt:Date.now(),
        geoConsent:(b.geoConsent&&typeof b.geoConsent==='object')?{country:String(b.geoConsent.country||'XX').slice(0,4),law:String(b.geoConsent.law||'').slice(0,200),acceptedAt:Date.now(),version:'v1'}:null };
      DB.circles[circleId]={ id:circleId, name:'Famille '+(account.nom||account.prenom), ownerId:account.id };
      DB.accounts.push(account); saveDB();
      return json(res,201,{token:makeToken(account.id),account:publicAccount(account),circle:DB.circles[circleId]});
    }
    if(req.method==='POST' && route==='/api/auth/forgot-password'){
      const b=await readBody(req);
      const phone=digits(b.phone);
      if(phone.length<8) return json(res,400,{error:'Numéro de téléphone invalide.'});
      const rlKey='forgot:'+phone;
      if(rateLimited(rlKey,5,10*60*1000)) return json(res,429,{error:'Trop de demandes. Réessayez dans quelques minutes.'});
      const accounts=(DB.accounts||[]).filter(a=>samePhone(a.phone,phone));
      if(!accounts.length) return json(res,404,{error:'Aucun compte trouvé avec ce numéro.'});
      DB.resetRequests=DB.resetRequests||[];
      // Une seule demande active par numero
      DB.resetRequests.forEach(r=>{ if(samePhone(r.phone,phone)&&r.status==='pending') r.status='expired'; });
      // v596 : Parent proprietaire => code temporaire envoye par e-mail (Brevo). Membre => validation par le Parent.
      const ownerAcct=accounts.find(a=>{ const c=a.circleId&&DB.circles[a.circleId]; return !!(c&&c.ownerId===a.id); });
      if(ownerAcct){
        const email=normEmail(ownerAcct.email);
        if(!validEmail(email)) return json(res,409,{error:'Ce compte Parent n\'a pas d\'e-mail de récupération. Connectez-vous pour en ajouter un dans Réglages.'});
        if(rateLimited('forgot-email:'+email,5,10*60*1000)) return json(res,429,{error:'Trop de demandes. Réessayez dans quelques minutes.'});
        const code=makeEmailCode();
        const rec={id:uid('rr'),channel:'email',phone:ownerAcct.phone,digits:phone,accountIds:[ownerAcct.id],circles:[ownerAcct.circleId],name:[ownerAcct.prenom,ownerAcct.nom].filter(Boolean).join(' ')||'Parent',email,codeHash:hashEmailCode(code),attempts:0,requestedAt:Date.now(),expiresAt:Date.now()+15*60*1000,status:'pending'};
        DB.resetRequests.push(rec);
        if(DB.resetRequests.length>500) DB.resetRequests.splice(0,DB.resetRequests.length-500);
        const msg=emailCodeMessage(code,'Réinitialisation de votre mot de passe');
        const sent=await sendBrevoEmail(email,'Zely Live - Code de réinitialisation',msg.text,msg.html);
        if(!sent.ok){ rec.status='expired'; saveDB(); return json(res,503,{error:'Envoi de l\'e-mail impossible pour le moment. Réessayez plus tard.'}); }
        saveDB();
        return json(res,200,{ok:true,pending:true,requestId:rec.id,emailSent:true,channel:'email',maskedEmail:maskEmail(email)});
      }
      const name=[accounts[0].prenom,accounts[0].nom].filter(Boolean).join(' ')||'Membre';
      const circles=[...new Set(accounts.map(a=>a.circleId).filter(Boolean))];
      const rec={id:uid('rr'),channel:'parent',phone:accounts[0].phone,digits:phone,accountIds:accounts.map(a=>a.id),circles,name,requestedAt:Date.now(),expiresAt:Date.now()+15*60*1000,status:'pending'};
      DB.resetRequests.push(rec);
      if(DB.resetRequests.length>500) DB.resetRequests.splice(0,DB.resetRequests.length-500);
      // Notifie le Parent (cloche + push) : il valide ou refuse dans l'app
      circles.forEach(cid=>{
        const ownerId=circleOwnerId(cid);
        if(!ownerId) return;
        pushAlert(cid,'reset','🔑 Réinitialisation mot de passe',name+' demande à réinitialiser son mot de passe.',{accountId:ownerId,resetReqId:rec.id});
        if(webpush){
          const payload=JSON.stringify({title:'🔑 Réinitialisation mot de passe',body:name+' demande à réinitialiser son mot de passe. Ouvrez Zely Live pour accepter ou refuser.',url:'/?view=alertes',tag:'reset-'+rec.id});
          (DB.subs[ownerId]||[]).forEach(sub=>pushSend(sub,payload).catch(()=>{}));
        }
      });
      saveDB();
      return json(res,200,{ok:true,pending:true,requestId:rec.id});
    }
    if(req.method==='GET' && route==='/api/auth/reset-status'){
      const id=url.searchParams.get('id')||'';
      const r=(DB.resetRequests||[]).find(x=>x.id===id);
      if(!r) return json(res,404,{error:'Demande introuvable.'});
      let status=r.status;
      if((status==='pending'||status==='approved') && Date.now()>r.expiresAt) status='expired';
      return json(res,200,{status,expiresAt:r.expiresAt});
    }
    if(req.method==='POST' && route==='/api/auth/reset-password-request'){
      const b=await readBody(req);
      const id=String(b.id||''), password=String(b.password||'');
      if(password.length<6) return json(res,400,{error:'Le nouveau mot de passe doit contenir au moins 6 caractères.'});
      const r=(DB.resetRequests||[]).find(x=>x.id===id);
      if(!r) return json(res,404,{error:'Demande introuvable.'});
      if(r.channel==='email') return json(res,409,{error:'Utilisez le code envoyé par e-mail.'});
      if(r.status==='refused') return json(res,403,{error:'Demande refusée par le Parent.'});
      if(r.status!=='approved') return json(res,409,{error:'En attente de la validation du Parent.'});
      if(Date.now()>r.expiresAt) return json(res,410,{error:'Demande expirée. Refaites une demande.'});
      const accounts=(DB.accounts||[]).filter(a=>samePhone(a.phone,r.phone));
      if(!accounts.length) return json(res,404,{error:'Aucun compte trouvé avec ce numéro.'});
      accounts.forEach(a=>{ a.passwordHash=hashPassword(password); });
      r.status='done'; r.doneAt=Date.now(); saveDB();
      return json(res,200,{ok:true});
    }
    if(req.method==='POST' && route==='/api/auth/reset-email-password'){
      const b=await readBody(req);
      const id=String(b.id||''), code=String(b.code||'').trim(), password=String(b.password||'');
      if(!/^\d{6}$/.test(code)) return json(res,400,{error:'Code e-mail invalide (6 chiffres).'});
      if(password.length<6) return json(res,400,{error:'Le nouveau mot de passe doit contenir au moins 6 caractères.'});
      const r=(DB.resetRequests||[]).find(x=>x.id===id);
      if(!r||r.channel!=='email') return json(res,404,{error:'Demande introuvable.'});
      if(r.status==='done') return json(res,409,{error:'Cette demande est déjà utilisée.'});
      if(r.status!=='pending') return json(res,410,{error:'Demande expirée. Refaites une demande.'});
      if(Date.now()>r.expiresAt) return json(res,410,{error:'Code expiré. Refaites une demande.'});
      if((r.attempts||0)>=5) return json(res,429,{error:'Trop de tentatives. Refaites une demande.'});
      if(r.codeHash!==hashEmailCode(code)){ r.attempts=(r.attempts||0)+1; saveDB(); return json(res,400,{error:'Code incorrect.'}); }
      const accounts=(DB.accounts||[]).filter(a=>samePhone(a.phone,r.phone)&&(a.circleId&&DB.circles[a.circleId]&&DB.circles[a.circleId].ownerId===a.id||(r.accountIds||[]).includes(a.id)));
      const targets=accounts.length?accounts:(DB.accounts||[]).filter(a=>(r.accountIds||[]).includes(a.id));
      if(!targets.length) return json(res,404,{error:'Aucun compte trouvé avec ce numéro.'});
      targets.forEach(a=>{ a.passwordHash=hashPassword(password); });
      // Securite : les anciennes sessions de ce compte sont revoquees apres reinitialisation.
      const ids=new Set(targets.map(a=>a.id));
      if(DB.tokens) Object.keys(DB.tokens).forEach(k=>{ const e=DB.tokens[k]; const aid=e&&typeof e==='object'?e.a:e; if(aid&&ids.has(aid)) delete DB.tokens[k]; });
      r.status='done'; r.doneAt=Date.now(); r.attempts=r.attempts||0; saveDB();
      return json(res,200,{ok:true});
    }
    if(req.method==='POST' && route==='/api/auth/login'){
      const b=await readBody(req);
      const rlKey='login:'+digits(b.phone);
      if(rateLimited(rlKey,10,5*60*1000)) return json(res,429,{error:'Trop de tentatives de connexion. Réessayez dans quelques minutes.'});
      // Un même numéro peut appartenir à plusieurs familles (admin d'une + membre d'une autre) : on choisit le compte dont le mot de passe correspond.
      const candidates=(DB.accounts||[]).filter(a=>samePhone(a.phone,b.phone)).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0));
      let account=null;
      for(const cand of candidates){ if(checkPassword(b.password||'',cand.passwordHash)){ account=cand; break; } }
      if(!account) checkPassword(b.password||'',DUMMY_HASH); // durée comparable : pas d'énumération par timing
      if(!account) return json(res,401,{error:'Numéro ou mot de passe incorrect.'});
      rateReset(rlKey);
      return json(res,200,{token:makeToken(account.id),account:publicAccount(account),circle:circleOf(account)});
    }
    if(req.method==='POST' && route==='/api/auth/join'){
      const b=await readBody(req);
      const phone=digits(b.phone), code=String(b.code||'').toUpperCase().trim(), password=String(b.password||'');
      if(password.length<6) return json(res,400,{error:'Choisissez un mot de passe (6 caractères minimum).'});
      if(rateLimited('join:'+phone,10,5*60*1000)) return json(res,429,{error:'Trop de tentatives. Réessayez dans quelques minutes.'});
      const inv=DB.invites.find(i=>samePhone(i.phone,phone) && String(i.code).toUpperCase()===code && i.status==='pending');
      if(!inv) return json(res,404,{error:'Code provisoire incorrect pour ce numéro.'});
      if(Date.now()>inv.expiresAt) return json(res,410,{error:'Ce code provisoire est expiré (validité 2 heures). Demandez un nouveau code à votre parent.'});
      const allSamePhone=(DB.accounts||[]).filter(a=>samePhone(a.phone,phone));
      const existingSame=allSamePhone.find(a=>a.circleId===inv.circleId);
      if(existingSame){
        // Compte déjà présent DANS CE CERCLE : vérifier le mot de passe puis le rattacher.
        if(!checkPassword(password,existingSame.passwordHash)) return json(res,401,{error:'Ce numéro a déjà un compte avec un autre mot de passe. Entrez le mot de passe de ce compte pour rejoindre la famille.'});
        if(inv.relation) existingSame.relation=inv.relation;
        if(b.device) existingSame.device=b.device;
        if(inv.birthday && !existingSame.birthday) existingSame.birthday=inv.birthday;
        if(Array.isArray(inv.visHiddenFromNew)){ const hid=new Set(existingSame.hiddenMembers||[]); inv.visHiddenFromNew.forEach(id=>{ if(id!==existingSame.id) hid.add(id); }); existingSame.hiddenMembers=[...hid]; }
        if(Array.isArray(inv.visHiddenFromViewers)&&inv.visHiddenFromViewers.length){
          inv.visHiddenFromViewers.forEach(vid=>{ const v=DB.accounts.find(a=>a.id===vid); if(v&&v.id!==existingSame.id){ const hid=new Set(v.hiddenMembers||[]); hid.add(existingSame.id); v.hiddenMembers=[...hid]; } });
        }
        inv.status='joined'; inv.joinedAt=Date.now(); inv.joinedAccountId=existingSame.id;
        saveDB();
        return json(res,200,{token:makeToken(existingSame.id),account:publicAccount(existingSame),circle:circleOf(existingSame)});
      }
      // Sinon : NOUVEAU compte membre dans ce cercle, même si ce numéro est déjà admin/membre d'une autre famille.
      // Le code provisoire utilisé (donc le cercle invitant) fait la différence ; l'autre compte reste intact.
      const other=allSamePhone[0]||null;
      const account={ id:uid('acc'), phone, passwordHash:hashPassword(password),
        prenom:inv.prenom||(other&&other.prenom)||null, nom:inv.nom||(other&&other.nom)||null, photo:inv.photo||(other&&other.photo)||null, device:b.device||parseUA(req.headers['user-agent']),
        address:inv.address?{text:inv.address,lat:inv.addrLat,lng:inv.addrLng}:(other&&other.address)||null,
        role:'member', circleId:inv.circleId, relation:inv.relation||'Membre',
        age:inv.age!=null?inv.age:null, adult18:!!inv.adult18, sexe:inv.sexe||null, createdAt:Date.now(),
        birthday:inv.birthday||(other&&other.birthday)||null,
        hiddenMembers:Array.isArray(inv.visHiddenFromNew)?inv.visHiddenFromNew.slice():[],
        geoConsent:(b.geoConsent&&typeof b.geoConsent==='object')?{country:String(b.geoConsent.country||'XX').slice(0,4),law:String(b.geoConsent.law||'').slice(0,200),acceptedAt:Date.now(),version:'v1'}:null };
      // Membres qui ne doivent pas voir le nouveau membre (cases decochees a l'invitation)
      if(Array.isArray(inv.visHiddenFromViewers)&&inv.visHiddenFromViewers.length){
        inv.visHiddenFromViewers.forEach(vid=>{ const v=DB.accounts.find(a=>a.id===vid); if(v&&v.id!==account.id){ const hid=new Set(v.hiddenMembers||[]); hid.add(account.id); v.hiddenMembers=[...hid]; } });
      }
      inv.status='joined'; inv.joinedAt=Date.now(); inv.joinedAccountId=account.id;
      DB.accounts.push(account); saveDB();
      return json(res,201,{token:makeToken(account.id),account:publicAccount(account),circle:circleOf(account)});
    }

    if(req.method==='GET' && route==='/api/push/key') return json(res,200,{key:webpush&&DB.vapid?DB.vapid.publicKey:null});

    const shareMatch=route.match(/^\/api\/shares\/([\w-]+)$/);
    if(req.method==='GET' && shareMatch){
      const sh=(DB.shares||{})[shareMatch[1]];
      if(!sh||sh.expiresAt<Date.now()) return json(res,404,{error:'Lien expiré ou révoqué.'});
      const acc=DB.accounts.find(a=>a.id===sh.accountId);
      return json(res,200,{name:acc?([acc.prenom,acc.nom].filter(Boolean).join(' ')||'Membre'):'Membre',position:DB.positions[sh.accountId]||null,expiresAt:sh.expiresAt});
    }

    if(req.method==='POST' && route==='/api/battery'){
      // Appelé par un Raccourci iOS (Shortcuts). Jeton personnel dans l'en-tête Authorization.
      const h=req.headers.authorization||'';
      const tok=h.startsWith('Bearer ')?h.slice(7).trim():'';
      const owner=tok?DB.accounts.find(a=>a.batteryToken&&a.batteryToken===tok):null;
      if(!owner) return json(res,401,{error:'Jeton de batterie invalide.'});
      const b=await readBody(req);
      const lvl=+b.level;
      if(!Number.isFinite(lvl)||lvl<0||lvl>100) return json(res,400,{error:'Niveau de batterie invalide (0 à 100).'});
      owner.battery={ level:Math.round(lvl), t:Date.now(), manual:true, via:'raccourci' }; saveDB();
      return json(res,200,{ok:true,level:owner.battery.level,at:owner.battery.t});
    }

    // Trackers externes (carte Find Hub / Find My via pont/poller) : jeton propre au tracker, aucun compte requis.
    // POST /api/trackers/ingest  Authorization: Bearer zt_...   {lat,lng,accuracy?,battery?,t?}
    if(req.method==='POST' && route==='/api/trackers/ingest'){
      const h=req.headers.authorization||'';
      const tok=(h.startsWith('Bearer ')?h.slice(7).trim():'')||String(req.headers['x-tracker-token']||'');
      if(!tok) return json(res,401,{error:'Jeton tracker manquant.'});
      const th=hashTrackerToken(tok);
      const tr=(DB.trackers||[]).find(x=>x.tokenHash===th);
      if(!tr) return json(res,401,{error:'Jeton tracker invalide.'});
      const b=await readBody(req);
      const lat=+b.lat, lng=+b.lng;
      if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180) return json(res,400,{error:'Coordonnées invalides.'});
      const bt=+b.battery;
      tr.position={ lat, lng,
        accuracy:(b.accuracy!=null&&Number.isFinite(+b.accuracy))?Math.max(1,+b.accuracy):null,
        battery:(b.battery!=null&&Number.isFinite(bt))?Math.max(0,Math.min(100,Math.round(bt))):(tr.position?tr.position.battery:null),
        t:(b.t&&Number.isFinite(+b.t))?+b.t:Date.now() };
      tr.lastIngestAt=Date.now();
      if(b.externalId) tr.externalId=String(b.externalId).slice(0,120);
      saveDB();
      return json(res,200,{ok:true,tracker:publicTracker(tr)});
    }

    const me=needAuth();
    if(route.startsWith('/api/') && !me) return json(res,401,{error:'Non connecté.'});

    // v596 : e-mail de recuperation du Parent (ajout/modification depuis Reglages)
    if(req.method==='POST' && route==='/api/account/email-code'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent propriétaire du cercle.'});
      const b=await readBody(req);
      const email=normEmail(b.email);
      if(!validEmail(email)) return json(res,400,{error:'Adresse e-mail invalide.'});
      if(rateLimited('emailchange:'+me.id,5,10*60*1000)) return json(res,429,{error:'Trop de demandes. Réessayez dans quelques minutes.'});
      const {rec,code}=storeEmailCode(email,'change',{accountId:me.id});
      const msg=emailCodeMessage(code,'Vérifiez votre adresse e-mail');
      const sent=await sendBrevoEmail(email,'Zely Live - Code de vérification',msg.text,msg.html);
      if(!sent.ok){ rec.usedAt=Date.now(); saveDB(); return json(res,503,{error:'Envoi de l\'e-mail impossible pour le moment. Réessayez plus tard.'}); }
      saveDB();
      return json(res,200,{ok:true,maskedEmail:maskEmail(email)});
    }
    if(req.method==='POST' && route==='/api/account/email-verify'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent propriétaire du cercle.'});
      const b=await readBody(req);
      const email=normEmail(b.email), code=String(b.code||'').trim();
      if(!validEmail(email)) return json(res,400,{error:'Adresse e-mail invalide.'});
      const ec=consumeEmailCode(email,'change',code);
      if(!ec.ok) return json(res,400,{error:ec.error});
      me.email=email; me.emailVerifiedAt=Date.now(); saveDB();
      return json(res,200,{ok:true,email});
    }

    // v477 : pulsation de connexion (en ligne = pulsation ou position de moins de 30 s)
    if(req.method==='POST' && route==='/api/heartbeat'){
      liveSeen[me.id]=Date.now();
      return json(res,200,{ok:true,t:liveSeen[me.id]});
    }

    // ---- Trackers / objets du cercle (carte BLE Find Hub / Find My lue par un pont externe) ----
    if(route==='/api/trackers' && req.method==='GET'){
      return json(res,200,{trackers:(DB.trackers||[]).filter(t=>t.circleId===me.circleId).map(publicTracker)});
    }
    if(route==='/api/trackers' && req.method==='POST'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent (propriétaire du cercle).'});
      const b=await readBody(req);
      const name=String(b.name||'').replace(/[<>&"]/g,'').trim().slice(0,60);
      if(!name) return json(res,400,{error:'Nom du tracker requis.'});
      const token='zt_'+crypto.randomBytes(18).toString('hex');
      const tr={ id:uid('trk'), circleId:me.circleId, name,
        icon:String(b.icon||'🎒').slice(0,8),
        kind:String(b.kind||'Carte tracker').slice(0,60),
        provider:['google-findhub','apple-findmy','generic'].includes(b.provider)?b.provider:'google-findhub',
        externalId:b.externalId?String(b.externalId).slice(0,180):null,
        tokenHash:hashTrackerToken(token),
        position:null, createdAt:Date.now(), createdBy:me.id, lastIngestAt:0 };
      DB.trackers.push(tr); saveDB();
      // Le jeton en clair n'est renvoyé qu'à la création (à conserver côté pont/poller).
      return json(res,201,{tracker:publicTracker(tr),token});
    }
    const trMatch=route.match(/^\/api\/trackers\/([\w-]+)$/);
    if(trMatch && req.method==='DELETE'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent (propriétaire du cercle).'});
      const before=(DB.trackers||[]).length;
      DB.trackers=DB.trackers.filter(t=>!(t.id===trMatch[1]&&t.circleId===me.circleId));
      if(DB.trackers.length===before) return json(res,404,{error:'Tracker introuvable.'});
      saveDB();
      return json(res,200,{ok:true});
    }

    if(req.method==='GET' && route==='/api/reset-requests'){
      if(!isCircleOwner(me)) return json(res,200,{requests:[]});
      const list=(DB.resetRequests||[]).filter(r=>r.channel!=='email'&&r.status==='pending'&&Date.now()<=r.expiresAt&&Array.isArray(r.circles)&&r.circles.includes(me.circleId));
      return json(res,200,{requests:list.map(r=>({id:r.id,phone:r.phone,name:r.name||'Membre',requestedAt:r.requestedAt}))});
    }
    const resetRespMatch=route.match(/^\/api\/reset-requests\/([\w-]+)\/respond$/);
    if(resetRespMatch && req.method==='POST'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent.'});
      const r=(DB.resetRequests||[]).find(x=>x.id===resetRespMatch[1]);
      if(!r) return json(res,404,{error:'Demande introuvable.'});
      if(r.channel==='email') return json(res,400,{error:'Cette demande se valide par e-mail.'});
      if(!Array.isArray(r.circles)||!r.circles.includes(me.circleId)) return json(res,403,{error:'Accès refusé.'});
      if(r.status!=='pending') return json(res,409,{error:'Demande déjà traitée.'});
      const b=await readBody(req);
      r.status=b.approve?'approved':'refused'; r.resolvedAt=Date.now(); r.resolvedBy=me.id;
      if(b.approve) r.expiresAt=Date.now()+15*60*1000;
      saveDB();
      return json(res,200,{ok:true,status:r.status});
    }
    if(req.method==='GET' && route==='/api/alerts'){
      // Remplissage initial : reprend les derniers messages du cercle une seule fois
      DB.alertSeeded=DB.alertSeeded||{};
      if(!DB.alertSeeded[me.circleId]){
        DB.alertSeeded[me.circleId]=true;
        DB.messages.filter(m=>m.circleId===me.circleId).slice(-20).forEach(m=>{
          if(/^\s*🚨\s*SOS/i.test(String(m.text||''))) return;
          pushAlert(me.circleId,'msg','💬 '+m.name,m.text,{accountId:m.accountId,messageId:m.id,t:m.t});
        });
        saveDB();
      }
      const after=+url.searchParams.get('after')||0;
      let list=(DB.alerts||[]).filter(a=>a.circleId===me.circleId);
      // Un membre ne voit que ses propres alertes ; le Parent (proprietaire) voit tout le cercle.
      if(!isCircleOwner(me)) list=list.filter(a=>a.accountId===me.id);
      // v580 : l'emetteur d'une reaction ne recoit jamais la notification de sa propre reaction.
      list=list.filter(a=>a.type!=='reaction'||a.reactorId!==me.id);
      list = after? list.filter(a=>a.t>after) : list.slice(-120);
      list.sort((a,b)=>b.t-a.t);
      return json(res,200,{alerts:list});
    }
    if(req.method==='DELETE' && route==='/api/alerts'){
      DB.alerts=(DB.alerts||[]).filter(a=>a.circleId!==me.circleId||(!isCircleOwner(me)&&a.accountId===me.id)); saveDB();
      return json(res,200,{ok:true});
    }
    const alertReactMatch=route.match(/^\/api\/alerts\/([\w-]+)\/react$/);
    if(req.method==='POST' && alertReactMatch){
      const al=(DB.alerts||[]).find(x=>x.id===alertReactMatch[1]&&x.circleId===me.circleId);
      if(!al) return json(res,404,{error:'Alerte introuvable.'});
      const rb=await readBody(req).catch(()=>({}));
      const reaction=String((rb&&rb.reaction)||'❤️').slice(0,8); // eslint-disable-line
      al.reactions=al.reactions||{};
      const adding=al.reactions[me.id]!==reaction;
      if(adding) al.reactions[me.id]=reaction; else delete al.reactions[me.id];
      saveDB();
      if(adding && al.accountId && al.accountId!==me.id){
        const target=DB.accounts.find(a=>a.id===al.accountId && a.circleId===me.circleId);
        if(target){
          const reactorName=([me.prenom,me.nom].filter(Boolean).join(' ')||'Un membre');
          const cleanTitle=String(al.title||'Alerte').replace(/^[^\p{L}\p{N}]+/u,'').slice(0,90);
          const title='Réaction de '+reactorName;
          const body=reactorName+' a réagi à votre alerte : '+cleanTitle;
          pushAlert(me.circleId,'reaction',title,body,{accountId:target.id,reactorId:me.id,alertId:al.id,noReact:true});
          if(webpush){
            const payload=JSON.stringify({title,body,url:'/?view=alertes',tag:'react-'+al.id+'-'+me.id});
            (DB.subs[target.id]||[]).forEach(sub=>pushSend(sub,payload).catch(err=>{
              if(err&&err.statusCode&&(err.statusCode===404||err.statusCode===410||err.statusCode===403)){ DB.subs[target.id]=(DB.subs[target.id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); }
            }));
          }
        }
      }
      return json(res,200,{ok:true,reactions:al.reactions});
    }
    if(req.method==='GET' && route==='/api/me') return json(res,200,{account:publicAccount(me),email:me.email||null,circle:circleOf(me)});
    if(req.method==='POST' && route==='/api/auth/logout'){
      const h=req.headers.authorization||''; const token=h.startsWith('Bearer ')?h.slice(7):'';
      if(token) delete DB.tokens[crypto.createHash('sha256').update(token).digest('hex')];
      // v502 : une deconnexion revoque toutes les sessions du compte (plus aucun onglet ne peut reinscrire le push)
      if(me && DB.tokens){
        Object.keys(DB.tokens).forEach(k=>{ const v=DB.tokens[k]; const aid=(v&&typeof v==='object')?v.a:v; if(aid===me.id) delete DB.tokens[k]; });
      }
      // v497/v498 : plus aucun push apres deconnexion ; l'endpoint de CE navigateur est retire de tous les comptes
      try{
        const b=await readBody(req); const endpoint=String((b&&b.endpoint)||'');
        if(endpoint && DB.subs){
          Object.keys(DB.subs).forEach(k=>{ if(Array.isArray(DB.subs[k])) DB.subs[k]=DB.subs[k].filter(s=>s&&s.endpoint!==endpoint); });
        }
      }catch(e){}
      if(me && DB.subs && Array.isArray(DB.subs[me.id])) DB.subs[me.id]=[];
      saveDB(); return json(res,200,{ok:true});
    }
    if(req.method==='POST' && route==='/api/push/test'){
      if(!webpush) return json(res,500,{error:'Push désactivé sur le serveur.'});
      const list=DB.subs&&DB.subs[me.id]||[];
      if(!list.length) return json(res,400,{error:'Aucun abonnement push sur ce compte. Activez les notifications dans l’app.'});
      const payload=JSON.stringify({title:'Zely Live — Test push',body:'Si vous voyez cette bannière, les notifications push fonctionnent !',url:'/',tag:'zely-test-'+Date.now()});
      const results=[];
      for(const sub of list){
        try{ const r=await pushSend(sub,payload); results.push('ok '+(r&&r.statusCode||200)); }
        catch(e){ const code=e&&e.statusCode; results.push('err '+(code||e.message||'?')); if(code===404||code===410||code===403){ DB.subs[me.id]=(DB.subs[me.id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); } }
      }
      return json(res,200,{sent:list.length,results});
    }
    if(req.method==='POST' && route==='/api/push/subscribe'){
      const b=await readBody(req);
      const sub=b.subscription||b;
      if(!sub||!sub.endpoint||!sub.keys) return json(res,400,{error:'Abonnement push invalide.'});
      DB.subs=DB.subs||{};
      // v498 : le navigateur ne peut etre abonne qu'au compte actuellement connecte
      Object.keys(DB.subs).forEach(k=>{
        if(k!==me.id && Array.isArray(DB.subs[k])) DB.subs[k]=DB.subs[k].filter(s=>s.endpoint!==sub.endpoint);
      });
      const list=(DB.subs[me.id]||[]).filter(s=>s.endpoint!==sub.endpoint);
      list.push({endpoint:sub.endpoint,keys:sub.keys,expirationTime:sub.expirationTime||null});
      DB.subs[me.id]=list.slice(-5); saveDB();
      return json(res,200,{ok:true});
    }
    if(req.method==='POST' && route==='/api/push/unsubscribe'){
      const b=await readBody(req);
      const endpoint=String((b&&b.endpoint)||'');
      if(!endpoint) return json(res,400,{error:'Endpoint manquant.'});
      DB.subs=DB.subs||{};
      let removed=0;
      // v498 : un endpoint = un navigateur : on le retire de tous les comptes (evite les push fantomes d'un autre compte)
      Object.keys(DB.subs).forEach(k=>{
        if(!Array.isArray(DB.subs[k])) return;
        const before=DB.subs[k].length;
        DB.subs[k]=DB.subs[k].filter(s=>s.endpoint!==endpoint);
        removed+=before-DB.subs[k].length;
      });
      saveDB();
      return json(res,200,{ok:true,removed});
    }
    if(req.method==='POST' && route==='/api/shares'){
      const b=await readBody(req);
      const minutes=Math.max(5,Math.min(10080,+b.minutes||240));
      DB.shares=DB.shares||{};
      const id=uid('share');
      DB.shares[id]={id,accountId:me.id,circleId:me.circleId,createdAt:Date.now(),expiresAt:Date.now()+minutes*60000};
      saveDB();
      return json(res,201,{id,expiresAt:DB.shares[id].expiresAt});
    }
    const shareDelMatch=route.match(/^\/api\/shares\/([\w-]+)$/);
    if(req.method==='DELETE' && shareDelMatch){
      const sh=(DB.shares||{})[shareDelMatch[1]];
      if(!sh||sh.accountId!==me.id) return json(res,404,{error:'Lien introuvable.'});
      delete DB.shares[shareDelMatch[1]]; saveDB();
      return json(res,200,{ok:true});
    }
    if(req.method==='GET' && route==='/api/plan'){
      return json(res,200,{plan:'free',status:'inactive',expiresAt:null,paymentsConfigured:!!process.env.STRIPE_SECRET_KEY});
    }
    if(req.method==='POST' && route==='/api/plan/checkout'){
      const b=await readBody(req);
      if(!process.env.STRIPE_SECRET_KEY) return json(res,501,{error:'Paiement non configuré : la souscription Premium sera bientôt disponible. Votre plan reste Gratuit.'});
      return json(res,501,{error:'Intégration Stripe à finaliser : créez la session Checkout côté serveur (clé détectée).'});
    }
    if(req.method==='GET' && route==='/api/battery/token'){
      if(!me.batteryToken){ me.batteryToken='zb_'+crypto.randomBytes(18).toString('hex'); saveDB(); }
      return json(res,200,{token:me.batteryToken,url:'/api/battery',account:me.prenom||me.nom||null});
    }
    if(req.method==='PATCH' && route==='/api/me'){
      const b=await readBody(req);
      for(const k of ['prenom','nom','photo','age','adult18','sexe','address','relation','birthday']) if(k in b) me[k]=b[k];
      if(me.birthday && !/^\d{4}-\d{2}-\d{2}$/.test(String(me.birthday))) me.birthday=null;
      if(b.battery!=null){
        const lvl=+b.battery;
        if(!Number.isFinite(lvl)||lvl<0||lvl>100) return json(res,400,{error:'Niveau de batterie invalide (0 à 100).'});
        me.battery={ level:Math.round(lvl), t:Date.now(), manual:b.manual!==false, source:['gps','manuel','raccourci'].includes(b.source)?b.source:(b.manual===false?'gps':'manuel') };
      }
      saveDB(); return json(res,200,{account:publicAccount(me)});
    }
    if(req.method==='POST' && route==='/api/invite'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent (propriétaire du cercle).'});
      const b=await readBody(req); const phone=digits(b.phone);
      if(phone.length<8) return json(res,400,{error:'Numéro de téléphone invalide.'});
      if(DB.accounts.some(a=>samePhone(a.phone,phone)&&a.circleId===me.circleId)) return json(res,409,{error:'Ce numéro est déjà membre du cercle.'});
      if(DB.invites.some(i=>samePhone(i.phone,phone)&&i.circleId===me.circleId&&i.status==='pending'&&Date.now()<=i.expiresAt))
        return json(res,409,{error:'Une invitation est déjà en cours pour ce numéro.'});      const inv={ id:uid('inv'), circleId:me.circleId, phone, code:genCode(), expiresAt:Date.now()+2*3600*1000, createdAt:Date.now(), status:'pending',
        prenom:b.prenom||null, nom:b.nom||null, relation:b.relation||null, age:b.age!=null?b.age:null, adult18:!!b.adult18,
        sexe:b.sexe||null, photo:b.photo||null, address:b.address||null, addrLat:b.addrLat!=null?b.addrLat:null, addrLng:b.addrLng!=null?b.addrLng:null,
        birthday:(b.birthday&&/^\d{4}-\d{2}-\d{2}$/.test(String(b.birthday)))?b.birthday:null,
        visHiddenFromViewers:Array.isArray(b.visHiddenFromViewers)?b.visHiddenFromViewers.map(String):[],
        visHiddenFromNew:Array.isArray(b.visHiddenFromNew)?b.visHiddenFromNew.map(String):[] };
      DB.invites.push(inv); saveDB();
      return json(res,201,{invite:inv});
    }
    if(req.method==='GET' && route==='/api/invites'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent.'});
      return json(res,200,{invites:DB.invites.filter(i=>i.circleId===me.circleId)});
    }
    const invMatch=route.match(/^\/api\/invites\/([\w-]+)(?:\/(resend))?$/);
    if(invMatch){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent.'});
      const inv=DB.invites.find(i=>i.id===invMatch[1]&&i.circleId===me.circleId);
      if(!inv) return json(res,404,{error:'Invitation introuvable.'});
      if(invMatch[2]==='resend' && req.method==='POST'){
        if(inv.status!=='pending') return json(res,400,{error:'Invitation déjà utilisée.'});
        inv.code=genCode(); inv.expiresAt=Date.now()+2*3600*1000; saveDB();
        return json(res,200,{invite:inv});
      }
      if(req.method==='PATCH'){
        const b=await readBody(req);
        if('phone' in b){
          const d=digits(b.phone);
          const dup=DB.accounts.find(a=>a.circleId===me.circleId&&a.id!==inv.joinedAccountId&&samePhone(a.phone,d));
          const dupInv=DB.invites.find(i=>i.id!==inv.id&&i.circleId===me.circleId&&i.status==='pending'&&samePhone(i.phone,d));
          if(dup||dupInv) return json(res,409,{error:'Ce numéro est déjà utilisé par un autre membre de la famille.'});
          inv.phone=d;
        }
        for(const k of ['prenom','nom','relation','age','adult18','sexe','photo','address','addrLat','addrLng']) if(k in b) inv[k]=b[k];
        saveDB(); return json(res,200,{invite:inv});
      }
      if(req.method==='DELETE'){
        DB.invites=DB.invites.filter(i=>i.id!==inv.id); saveDB();
        return json(res,200,{ok:true});
      }
    }
    if(req.method==='POST' && route==='/api/positions'){
      const b=await readBody(req);
      const lat=+b.lat, lng=+b.lng;
      if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180) return json(res,400,{error:'Coordonnées invalides.'});
      const pos={ lat, lng, accuracy:(b.accuracy!=null&&Number.isFinite(+b.accuracy))?Math.max(1,+b.accuracy):null, speed:b.speed!=null?+b.speed:null,
        battery:(b.battery!=null&&Number.isFinite(+b.battery))?Math.max(0,Math.min(100,Math.round(+b.battery))):null, t:Date.now() };
      if(b.device&&typeof b.device==='object') me.device=b.device;
      else { const d=parseUA(req.headers['user-agent']); if(d) me.device=d; }
      const fullNamePos=[me.prenom,me.nom].filter(Boolean).join(' ')||'Membre';
      // Alerte batterie faible (une fois par 30 min maximum)
      if(pos.battery!=null && pos.battery<=20 && Date.now()-(me.lastBattAlertAt||0)>30*60000){
        me.lastBattAlertAt=Date.now();
        pushAlert(me.circleId,'battery','🔋 Batterie faible',fullNamePos+' est à '+pos.battery+'%.',{accountId:me.id});
      }
      const prevPos=DB.positions[me.id];
      (DB.history[me.id]=DB.history[me.id]||[]).push(pos);
      // Conservation 7 jours (comme l'historique affiche), plafond 20 000 points
      { const hl=DB.history[me.id]; const cutoff7=Date.now()-7*864e5;
        while(hl.length&&(hl[0].t<cutoff7||hl.length>20000)) hl.shift(); }
      // Precision : un fix nettement moins precis n'ecrase pas une position recente bien meilleure
      // (evite les sauts de plusieurs dizaines de metres), sauf si la personne a vraiment bouge.
      const worseThanKept=prevPos&&prevPos.t&&Date.now()-prevPos.t<10*60000&&prevPos.accuracy!=null&&pos.accuracy!=null
        && pos.accuracy>Math.max(30,prevPos.accuracy*2.5) && haversineSrv(pos,prevPos)<150;
      if(worseThanKept){
        saveDB();
        return json(res,200,{ok:true,position:prevPos,keptBetter:true});
      }
      DB.positions[me.id]=pos;
      // Géofencing serveur : entrée/sortie de rayon -> push aux autres membres du cercle (avec distance)
      try{
        DB.geoState=DB.geoState||{};
        const circle=DB.circles[me.circleId];
        const fullName=[me.prenom,me.nom].filter(Boolean).join(' ')||'Membre';
        (DB.places[me.circleId]||[]).filter(p=>p.enabled!==false).forEach(p=>{
          const ids=Array.isArray(p.memberIds)?p.memberIds:[];
          // Cases indépendantes : « par lieu » (lieux choisis) OU « permanent » (rattachement classique du lieu)
          const byPlace=me.controlPlace===true||me.controlMode==='place'||me.controlMode==='both';
          const perm=me.controlPermanent!==false&&me.controlMode!=='place';
          const viaPlace=byPlace&&(Array.isArray(me.controlPlaceIds)&&me.controlPlaceIds.includes(p.id));
          const viaPerm=perm&&(ids.includes(me.id)||ids.includes('m_'+me.id)||(ids.includes('vous')&&circle&&circle.ownerId===me.id));
          const concerned=viaPlace||viaPerm;
          if(!concerned) return;
          const radius=(p.radius==null||!Number.isFinite(+p.radius))?300:+p.radius;
          if(pos.accuracy!=null&&+pos.accuracy>radius) return; // position trop imprécise : pas d'alerte
          const dist=haversineSrv(pos,p);
          const key=me.id+':'+p.id;
          const was=DB.geoState[key];
          if(was===undefined){ DB.geoState[key]=dist<=radius; return; }
          const inside=was? dist<=radius*1.15 : dist<=radius*0.85; // hystérésis anti-clignotement aux bordures
          if(inside===was) return;
          DB.geoState[key]=inside;
          // Mémoire des passages : horodatés entrée/sortie, conservés côté serveur (Parent uniquement)
          DB.placeLog=DB.placeLog||[];
          DB.placeLog.push({id:uid('pl'),circleId:me.circleId,accountId:me.id,placeId:p.id,placeName:p.name,event:inside?'arrive':'leave',t:Date.now(),dist:Math.round(dist)});
          if(DB.placeLog.length>5000) DB.placeLog.splice(0,DB.placeLog.length-5000);
          saveDB();
          if(inside&&p.arrive===false) return;
          if(!inside&&p.leave===false) return;
          const geoTitle=inside?fullName+' est arrivé à '+p.name:fullName+' a quitté '+p.name;
          const geoBody=(inside?'Entrée dans le rayon':'Sortie du rayon')+' · à '+fmtDistSrv(dist)+' du lieu · rayon '+fmtRadiusSrv(radius)+' · '+(inside?'arrivé':'quitté')+' à '+new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
          pushAlert(me.circleId, inside?'place':'leave', (inside?'📍 ':'🚪 ')+geoTitle, geoBody, {accountId:me.id,placeId:p.id});
          if(webpush){
            const payload=JSON.stringify({
              title:(inside?'📍 ':'🚪 ')+geoTitle,
              body:geoBody,
              url:'/?view=alertes', tag:'geo-'+p.id+'-'+me.id
            });
            sendPushToAudience(me.circleId,me.id,me.id,payload);
          }
        });
      }catch(e){ console.error('geofence:',e.message); }
      saveDB();
      return json(res,200,{ok:true,position:pos});
    }
    if(req.method==='GET' && route==='/api/family'){
      maybeWatchdog();
      // Visibilité définie par le Parent : me.hiddenMembers = membres totalement invisibles pour moi ;
      // me.hidePhotosOf = membres dont je vois l'emoji à la place de la photo.
      const hidden=new Set(Array.isArray(me.hiddenMembers)?me.hiddenMembers:[]);
      const hidePhotos=new Set(Array.isArray(me.hidePhotosOf)?me.hidePhotosOf:[]);
      const members=DB.accounts.filter(a=>a.circleId===me.circleId&&(a.id===me.id||!hidden.has(a.id)||isCircleOwner(me))).map(a=>{
        const isHidden=a.id!==me.id&&hidden.has(a.id);
        const rawPos=isHidden?null:(DB.positions[a.id]||null);
        // Contrôle par lieu seul (sans permanent) : la position n'est visible que dans les lieux choisis.
        // Hors de ces lieux, le serveur ne transmet pas la position -> pas de marqueur sur la carte.
        const byPlace=a.controlPlace===true||a.controlMode==='place'||a.controlMode==='both';
        const perm=a.controlPermanent!==false&&a.controlMode!=='place';
        const placeOnly=byPlace&&!perm;
        let pos=rawPos, controlHidden=false;
        if(placeOnly&&rawPos){
          const sel=new Set(Array.isArray(a.controlPlaceIds)?a.controlPlaceIds:[]);
          const atPlace=(DB.places[a.circleId]||[]).some(p=>sel.has(p.id)&&p.enabled!==false&&haversineSrv(rawPos,p)<=((p.radius==null||!Number.isFinite(+p.radius))?300:+p.radius)*1.15);
          if(!atPlace){ pos=null; controlHidden=true; }
        }
        const fromPos=(pos&&pos.battery!=null)?{level:pos.battery,t:pos.t,source:'gps'}:null;
        const man=(a.battery&&a.battery.level!=null&&Date.now()-a.battery.t<48*3600*1000)
          ?{level:a.battery.level,t:a.battery.t,source:(a.battery.via==='raccourci'?'raccourci':'manuel')}:null;
        let battery=fromPos;
        if(man&&(!battery||man.t>battery.t)) battery=man;
        const dwell=(!isHidden&&pos)?placeDwellInfo(a.id,pos,a.circleId):null; // v478 : duree sur le lieu depuis l'historique serveur
        return { ...publicAccount(a), photo:(a.id!==me.id&&hidePhotos.has(a.id))?null:a.photo, birthday:isHidden?null:a.birthday, position:pos, battery:isHidden?null:battery, batterySource:isHidden?null:(battery?battery.source:null), hiddenFromMe:isHidden, controlHidden,
          batteryAt:isHidden?null:(battery?battery.t:null), online:(()=>{ const seen=Math.max(pos&&pos.t?pos.t:0,liveSeen[a.id]||0); return seen>0&&Date.now()-seen<30*1000; })(),
          lastSeen:isHidden?null:(Math.max(pos&&pos.t?pos.t:0,liveSeen[a.id]||0)||null),
          placeSince:dwell?dwell.since:null, placeName:dwell?dwell.name:null }; // v477 : en ligne < 30 s ; v478 : sur place depuis...
      });
      const trackers=(DB.trackers||[]).filter(t=>t.circleId===me.circleId).map(publicTracker);
      return json(res,200,{circle:circleOf(me),members,trackers,serverTime:Date.now()});
    }
    if(req.method==='PATCH' && route==='/api/circle'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent (propriétaire du cercle).'});
      const b=await readBody(req);
      const name=String(b.name||'').replace(/[\u0000-\u001f]/g,'').trim().slice(0,60);
      if(!name) return json(res,400,{error:'Le nom du réseau est obligatoire.'});
      const c=DB.circles[me.circleId];
      if(!c) return json(res,404,{error:'Cercle introuvable.'});
      c.name=name; c.nameUpdatedAt=Date.now(); c.nameUpdatedBy=me.id; saveDB();
      return json(res,200,{circle:circleOf(me)});
    }
    const histMatch=route.match(/^\/api\/history\/([\w-]+)$/);
    if(req.method==='GET' && histMatch){
      const target=DB.accounts.find(a=>a.id===histMatch[1]&&a.circleId===me.circleId);
      if(!target) return json(res,404,{error:'Membre introuvable.'});
      // Historique verrouille : un membre ne consulte que le sien ; le Parent voit tout le cercle.
      if(!isCircleOwner(me)&&target.id!==me.id) return json(res,403,{error:'Historique réservé au Parent ou au membre concerné.'});
      return json(res,200,{history:(DB.history[target.id]||[]).filter(x=>x.t>=Date.now()-7*864e5).slice(-20000)});
    }
    const posReqMatch=route.match(/^\/api\/members\/([\w-]+)\/request-position$/);
    if(posReqMatch && req.method==='POST'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent.'});
      const target=DB.accounts.find(a=>a.id===posReqMatch[1]&&a.circleId===me.circleId);
      if(!target) return json(res,404,{error:'Membre introuvable.'});
      target.posRequestAt=Date.now(); saveDB();
      if(webpush){
        const payload=JSON.stringify({title:'📍 Position demandée',body:'La famille demande votre position actuelle. Ouvrez Zely Live : elle sera envoyée tout de suite.',url:'/',tag:'posreq-'+target.id});
        (DB.subs[target.id]||[]).forEach(sub=>{ pushSend(sub,payload).catch(()=>{}); });
      }
      return json(res,200,{ok:true,posRequestAt:target.posRequestAt});
    }
    const memMatch=route.match(/^\/api\/members\/([\w-]+)$/);
    if(memMatch){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent.'});
      const target=DB.accounts.find(a=>a.id===memMatch[1]&&a.circleId===me.circleId);
      if(!target) return json(res,404,{error:'Membre introuvable.'});
      if(req.method==='PATCH'){
        const b=await readBody(req);
        if('phone' in b){
          const d=digits(b.phone);
          const dup=DB.accounts.find(a=>a.circleId===me.circleId&&a.id!==target.id&&samePhone(a.phone,d));
          if(dup) return json(res,409,{error:'Ce numéro est déjà utilisé par un autre membre de la famille.'});
          target.phone=d;
        }
        for(const k of ['prenom','nom','photo','age','adult18','sexe','relation','address','birthday']) if(k in b) target[k]=b[k];
        if(target.birthday && !/^\d{4}-\d{2}-\d{2}$/.test(String(target.birthday))) target.birthday=null;
        // Visibilité (Parent uniquement) : listes d'ids du même cercle, hors soi-même
        const cleanIds=(v)=>Array.isArray(v)?[...new Set(v.map(String).filter(id=>id!==target.id&&DB.accounts.some(a=>a.id===id&&a.circleId===me.circleId)))].slice(0,50):null;
        const hList=cleanIds(b.hiddenMembers); if(hList) target.hiddenMembers=hList;
        const pList=cleanIds(b.hidePhotosOf); if(pList) target.hidePhotosOf=pList;
        // Modes de contrôle indépendants : permanent et/ou par lieu (+ lieux choisis, validés contre les lieux du cercle)
        if(typeof b.controlPermanent==='boolean') target.controlPermanent=b.controlPermanent;
        if(typeof b.controlPlace==='boolean') target.controlPlace=b.controlPlace;
        if(['permanent','place','both','none'].includes(b.controlMode)) target.controlMode=b.controlMode;
        else if(typeof b.controlPermanent==='boolean'||typeof b.controlPlace==='boolean')
          target.controlMode=target.controlPlace?(target.controlPermanent===false?'place':'both'):(target.controlPermanent===false?'none':'permanent');
        if(Array.isArray(b.controlPlaceIds)){
          const valid=new Set((DB.places[target.circleId]||[]).map(p=>p.id));
          target.controlPlaceIds=[...new Set(b.controlPlaceIds.map(String).filter(id=>valid.has(id)))].slice(0,100);
        }
        saveDB(); return json(res,200,{account:publicAccount(target)});
      }
      if(req.method==='DELETE'){
        if(target.id===me.id) return json(res,400,{error:'Impossible de supprimer votre propre compte ici.'});
        DB.accounts=DB.accounts.filter(a=>a.id!==target.id);
        delete DB.positions[target.id]; delete DB.history[target.id];
        // On efface aussi l'invitation liée : le numéro redevient disponible pour une nouvelle invitation
        DB.invites=DB.invites.filter(i=>i.joinedAccountId!==target.id);
        saveDB(); return json(res,200,{ok:true});
      }
    }
    if(req.method==='GET' && route==='/api/places') return json(res,200,{places:DB.places[me.circleId]||[]});
    // Journal des passages par lieu (arrivées/départs horodatés) — Parent ou membre concerné
    if(req.method==='GET' && route==='/api/place-log'){
      const wantAcc=new URL(req.url,'http://x').searchParams.get('accountId');
      if(!isCircleOwner(me)&&wantAcc&&wantAcc!==me.id) return json(res,403,{error:'Journal réservé au Parent ou au membre concerné.'});
      const log=(DB.placeLog||[]).filter(e=>e.circleId===me.circleId&&(!wantAcc||e.accountId===wantAcc)).slice(-200).reverse();
      return json(res,200,{log});
    }
    if(req.method==='POST' && route==='/api/places'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent (propriétaire du cercle).'});
      const b=await readBody(req);
      if(!Array.isArray(b.places)) return json(res,400,{error:'Liste de lieux invalide.'});
      const clean=b.places.slice(0,100).map(p=>{
        if(!p||typeof p!=='object') return null;
        const lat=+p.lat, lng=+p.lng;
        if(!Number.isFinite(lat)||!Number.isFinite(lng)) return null;
        return { id:String(p.id||uid('p')).slice(0,64), name:String(p.name||'Lieu').slice(0,100),
          icon:typeof p.icon==='string'?p.icon.slice(0,8):'◎',
          lat:Math.max(-90,Math.min(90,lat)), lng:Math.max(-180,Math.min(180,lng)),
          radius:Number.isFinite(+p.radius)?Math.max(0,Math.min(10000,+p.radius)):300,
          enabled:p.enabled!==false, arrive:p.arrive!==false, leave:p.leave!==false, noshow:!!p.noshow,
          address:typeof p.address==='string'?p.address.slice(0,300):null,
          memberIds:Array.isArray(p.memberIds)?p.memberIds.filter(x=>typeof x==='string').slice(0,50):[] };
      }).filter(Boolean);
      // Anti-doublon serveur (v422) : meme nom OU meme endroit (<= 60 m) = un seul lieu garde.
      // On garde celui avec l'icone maison, le plus de membres, le plus grand rayon ; on fusionne les membres.
      const normName=s=>String(s||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
      const scorePlace=p=>((Array.isArray(p.memberIds)?p.memberIds.length:0)*10)+((p.icon==='\u2302'||p.icon==='\uD83C\uDFE0')?1000:0)+(p.enabled!==false?1:0)+(Number.isFinite(+p.radius)?Math.min(100,+p.radius)/1000:0);
      const bestByName=new Map();
      clean.forEach(p=>{ const k=normName(p.name); if(!k) return; const b=bestByName.get(k); if(!b||scorePlace(p)>scorePlace(b)) bestByName.set(k,p); });
      const byName=clean.filter(p=>{ const k=normName(p.name); return !k||bestByName.get(k)===p; });
      const clusters=[];
      byName.forEach(p=>{
        const near=clusters.find(cl=>haversineSrv(cl.keep,p)<=60);
        if(!near){ clusters.push({keep:p,members:new Set(Array.isArray(p.memberIds)?p.memberIds:[])}); return; }
        (Array.isArray(p.memberIds)?p.memberIds:[]).forEach(id=>near.members.add(id));
        if(scorePlace(p)>scorePlace(near.keep)){ (Array.isArray(near.keep.memberIds)?near.keep.memberIds:[]).forEach(id=>near.members.add(id)); near.keep=p; }
      });
      const deduped=clusters.map(cl=>{ const p=cl.keep; if(Array.isArray(p.memberIds)&&cl.members.size){ p.memberIds=[...new Set([...p.memberIds,...cl.members])]; } return p; });
DB.places[me.circleId]=deduped; saveDB();
      return json(res,200,{ok:true,places:deduped});
    }
    /* Agenda familial : evenements par cercle, visibles par tous ou par membres choisis. */
    if(req.method==='GET' && route==='/api/events'){
      const nameOf=id=>{ const a=(DB.accounts||[]).find(x=>x.id===id); if(a) return [a.prenom,a.nom].filter(Boolean).join(' ')||'Membre'; const m=(DB.messages||[]).find(x=>x.accountId===id&&x.name); return m?m.name:'Membre'; }; // v423 : createur retrouve via ses messages si compte supprime
      const list=(DB.events||[]).filter(e=>e.circleId===me.circleId &&
        (e.visibleTo==='all' || e.createdBy===me.id || (Array.isArray(e.visibleTo)&&e.visibleTo.includes(me.id))))
        .map(e=>({...e, createdByName:(e.createdByName||nameOf(e.createdBy))}));
      list.sort((a,b)=>String(a.date+a.time).localeCompare(String(b.date+b.time)));
      return json(res,200,{events:list});
    }
    if(req.method==='POST' && route==='/api/events'){
      const b=await readBody(req);
      const date=String(b.date||'');
      const time=String(b.time||'');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json(res,400,{error:'Date invalide (AAAA-MM-JJ).'});
      const todayMa=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Casablanca'}).format(new Date());
      if(date<todayMa) return json(res,400,{error:'Impossible de créer un événement à une date passée.'}); // v429 : pas de creation dans le passe
      if(!/^\d{2}:\d{2}$/.test(time)) return json(res,400,{error:'Heure invalide (HH:MM).'});
      const title=String(b.title||'').trim().slice(0,200);
      if(!title) return json(res,400,{error:'Le titre de l’événement est obligatoire.'});
      const ids=new Set((DB.accounts||[]).filter(a=>a.circleId===me.circleId).map(a=>a.id));
      let visibleTo=b.visibleTo==='all'?'all':(Array.isArray(b.visibleTo)?b.visibleTo.filter(x=>ids.has(x)).slice(0,100):[me.id]);
      if(!visibleTo.length) visibleTo=[me.id];
      if(visibleTo!=='all' && visibleTo.length>=ids.size) visibleTo='all';
      const color=/^#[0-9a-fA-F]{6}$/.test(String(b.color||''))?String(b.color):'#1668f2';
      const reminder=[0,15,60,1440].includes(+b.reminder)?+b.reminder:null;
      const createdByName=([me.prenom,me.nom].filter(Boolean).join(' ')||'Membre');
      const ev={id:uid('ev'),circleId:me.circleId,date,time,title,visibleTo,color,reminder,createdBy:me.id,createdByName,createdAt:Date.now()};
      DB.events.push(ev); if(DB.events.length>5000) DB.events.splice(0,DB.events.length-5000);
      saveDB();
      return json(res,201,{event:ev});
    }
    if(req.method==='DELETE' && route.startsWith('/api/events/')){
      const id=decodeURIComponent(route.slice('/api/events/'.length));
      const ev=(DB.events||[]).find(e=>e.id===id&&e.circleId===me.circleId);
      if(!ev) return json(res,404,{error:'Événement introuvable.'});
      if(ev.createdBy!==me.id) return json(res,403,{error:'Seul le créateur de l’événement peut le modifier ou le supprimer.'});
      DB.events=DB.events.filter(e=>e.id!==id); saveDB();
      return json(res,200,{ok:true});
    }
    if(req.method==='POST' && route==='/api/messages'){
      const b=await readBody(req);
      const text=String(b.text||'').trim(); if(!text) return json(res,400,{error:'Message vide.'});
      const msg={ id:uid('msg'), circleId:me.circleId, accountId:me.id,
        name:[me.prenom,me.nom].filter(Boolean).join(' ')||'Membre', text:text.slice(0,1000),
        to:b.to||'all', t:Date.now(), reactors:{}, readBy:[] };
      if(b.reply&&typeof b.reply==='object'){
        const rw=String(b.reply.who||'').slice(0,80);
        const rt=String(b.reply.text||'').slice(0,300);
        if(rt) msg.reply={who:rw,text:rt};
      }
      if(typeof b.clientId==='string' && /^[A-Za-z0-9_-]{6,64}$/.test(b.clientId)) msg.clientId=b.clientId;
      DB.messages.push(msg); if(DB.messages.length>2000) DB.messages.splice(0,DB.messages.length-2000);
      pushAlert(me.circleId,'msg','💬 '+msg.name,msg.text,{accountId:me.id,messageId:msg.id});
      saveDB();
      if(webpush){
        const payload=JSON.stringify({title:'💬 '+msg.name,body:msg.text,url:'/?view=messages&from='+encodeURIComponent(me.id)+'&to='+encodeURIComponent(msg.to||'all'),tag:'zely-'+msg.id});
        // Push aux DESTINATAIRES uniquement : jamais a l'expediteur.
        (DB.accounts||[]).filter(a=>a.circleId===me.circleId&&a.id!==me.id&&(msg.to==='all'||msg.to===a.id)).forEach(a=>{
          (DB.subs[a.id]||[]).forEach(sub=>pushSend(sub,payload).catch(err=>{
            if(err&&err.statusCode&&(err.statusCode===404||err.statusCode===410||err.statusCode===403)){ DB.subs[a.id]=(DB.subs[a.id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); }
          }));
        });
      }
      return json(res,201,{message:msg});
    }
    if(req.method==='GET' && route==='/api/messages'){
      const after=+url.searchParams.get('after')||0;
      const afterUpd=+url.searchParams.get('afterUpdate')||0;
      let list=DB.messages.filter(m=>m.circleId===me.circleId && (m.to==='all'||!m.to||m.accountId===me.id||m.to===me.id));
      // Deux fils distincts : nouveaux messages (t) et messages modifies (updatedAt).
      // (sinon un accuse de lecture fait sauter les messages suivants sur le telephone)
      list = (after||afterUpd) ? list.filter(m=>m.t>after||((m.updatedAt||0)>afterUpd)) : list.slice(-100);
      return json(res,200,{messages:list});
    }
    const readMatch=route.match(/^\/api\/messages\/([\w-]+)\/read$/);
    if(readMatch && req.method==='POST'){
      const msg=DB.messages.find(m=>m.id===readMatch[1]&&m.circleId===me.circleId);
      if(msg && msg.accountId!==me.id && (msg.to==='all'||!msg.to||msg.to===me.id)){
        if(!Array.isArray(msg.readBy)) msg.readBy=[];
        if(!msg.readBy.includes(me.id)){ msg.readBy.push(me.id); msg.updatedAt=Date.now(); saveDB(); }
      }
      return json(res,200,{ok:true});
    }
    const reactMatch=route.match(/^\/api\/messages\/([\w-]+)$/);
    if(req.method==='PATCH' && reactMatch){
      const msg=DB.messages.find(m=>m.id===reactMatch[1]&&m.circleId===me.circleId);
      if(!msg) return json(res,404,{error:'Message introuvable.'});
      if(msg.to&&msg.to!=='all'&&msg.accountId!==me.id&&msg.to!==me.id) return json(res,403,{error:'Accès refusé.'});
      const b=await readBody(req);
      if(!msg.reactors) msg.reactors={};
      if(b.react==null) delete msg.reactors[me.id];
      else{
        const e=String(b.react||'').slice(0,8);
        if(!e) return json(res,400,{error:'Réaction invalide.'});
        msg.reactors[me.id]=e;
      }
      msg.updatedAt=Date.now(); saveDB();
      return json(res,200,{ok:true,reactors:msg.reactors,updatedAt:msg.updatedAt});
    }
    return json(res,404,{error:'Route API inconnue.'});
  }catch(e){
    console.error('API error',route,e);
    return json(res,500,{error:'Erreur serveur.'});
  }
}

/* ---------------- Serveur statique + HTTPS ---------------- */
function isSensitiveFile(file){
  const base=path.basename(file);
  const seg=file.split(/[\\/]/);
  if(seg.includes('.git')) return true;
  if(base.startsWith('zely-data')||base.startsWith('test-data')) return true;
  if(base.endsWith('.pem')) return true;
  return false;
}
function sharePageHtml(id){
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zely Live — position partagée</title><style>body{font-family:Nunito,system-ui,sans-serif;margin:0;background:#f2f7f4;color:#123;display:grid;place-items:center;min-height:100dvh;padding:20px}.card{background:#fff;border-radius:22px;box-shadow:0 16px 44px rgba(0,0,0,.14);padding:26px;max-width:480px;width:100%;text-align:center}h1{font-size:20px;margin:8px 0 4px}.muted{color:#64748b;font-size:13px}img.logo{height:52px}.coords{font-size:17px;font-weight:800;margin:14px 0 4px}button{background:#0aa877;color:#fff;border:none;border-radius:99px;padding:12px 20px;font-weight:800;cursor:pointer;margin-top:12px}</style></head><body><div class="card"><img class="logo" src="/logo.png?v=192" alt="Zely Live"><h1 id="t">Position partagée</h1><p class="muted" id="s">Chargement…</p><p class="coords" id="c"></p><p class="muted" id="e"></p><button id="b" style="display:none" onclick="window.open(mapsUrl())">Ouvrir dans Google Maps</button></div><script>var cur=null;function mapsUrl(){return cur?("https://maps.google.com/?q="+cur.lat+","+cur.lng):"#";}async function tick(){try{var r=await fetch("/api/shares/'+id+'");if(!r.ok){document.getElementById("s").textContent="Lien expiré ou révoqué.";return;}var j=await r.json();document.getElementById("t").textContent=j.name+" — position partagée";if(j.position){cur=j.position;document.getElementById("s").textContent="Dernière position reçue";document.getElementById("c").textContent=j.position.lat.toFixed(5)+", "+j.position.lng.toFixed(5);document.getElementById("b").style.display="inline-block";}else{document.getElementById("s").textContent="En attente de la première position…";}document.getElementById("e").textContent="Expire le "+new Date(j.expiresAt).toLocaleString("fr-FR");}catch(e){document.getElementById("s").textContent="Connexion impossible…";}}tick();setInterval(tick,10000);<\/script></body></html>';
}
/* ---------------- Proxy de tuiles OpenStreetMap avec cache disque ----------------
   Objectif : afficher les tuiles OSM d'origine (comme au début) sans jamais tomber sur
   le blocage « Access blocked » que certains navigateurs/FAI subissent, tout en restant
   sobre pour les serveurs d'OpenStreetMap : cache local 30 jours, User-Agent identifiant
   l'application, cache borné et purge automatique, requêtes limitées en parallèle. */
const TILE_CACHE=path.join(__dirname,'tile-cache-claire'); // v385 : cache separe (nouvelle route /tiles-claire/, aucun melange avec CARTO)
const TILE_MAX_AGE=30*24*3600*1000;
const TILE_CACHE_MAX=200*1024*1024;
const TILE_UA='ZelyLive/1.0 (application familiale de localisation)';
let tileActive=0; const tileQueue=[];
function tileSources(z,x,y){
  return [
    `https://${'abc'[(z+x+y)%3]}.tile.openstreetmap.org/${z}/${x}/${y}.png`,
    `https://tile.openstreetmap.de/${z}/${x}/${y}.png`,
    `https://tile.openstreetmap.bzh/br/${z}/${x}/${y}.png`
  ];
}
async function fetchTileOsm(url){
  const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(),9000);
  try{
    const r=await fetch(url,{signal:ctl.signal,redirect:'follow',
      headers:{'User-Agent':TILE_UA,'Referer':'https://zely.live/','Accept':'image/png,image/*;q=0.8'}});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const ct=String(r.headers.get('content-type')||'');
    if(!ct.startsWith('image/')) throw new Error('type '+ct);
    const buf=Buffer.from(await r.arrayBuffer());
    if(!buf.length) throw new Error('tuile vide');
    if(buf.length>900000) throw new Error('tuile trop volumineuse');
    return buf;
  } finally { clearTimeout(to); }
}
function runTileJob(job){
  if(tileActive<5){ tileActive++; Promise.resolve().then(job).catch(()=>{}).finally(()=>{ tileActive--; const n=tileQueue.shift(); if(n) runTileJob(n); }); }
  else if(tileQueue.length<400) tileQueue.push(job);
}
/* Dernier recours : Esri (mêmes routes OSM, jamais bloqué) pour qu'aucune tuile ne manque. */
async function fetchTileFallback(z,x,y){
  const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(),9000);
  try{
    const r=await fetch(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`,{signal:ctl.signal});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return Buffer.from(await r.arrayBuffer());
  } finally { clearTimeout(to); }
}
function pruneTileCache(){
  let total=0; const files=[];
  (function walk(dir){
    let list=[]; try{ list=fs.readdirSync(dir,{withFileTypes:true}); }catch(e){ return; }
    for(const it of list){ const fp=path.join(dir,it.name);
      if(it.isDirectory()) walk(fp);
      else if(it.name.endsWith('.png')){ try{ const st=fs.statSync(fp); total+=st.size; files.push({fp,m:st.mtimeMs,size:st.size}); }catch(e){} }
    }
  })(TILE_CACHE);
  if(total<=TILE_CACHE_MAX) return;
  files.sort((a,b)=>a.m-b.m);
  for(const f of files){ if(total<=TILE_CACHE_MAX*0.75) break; try{ fs.unlinkSync(f.fp); total-=f.size; }catch(e){} }
}
function serveTile(req,res,z,x,y){
  const file=path.join(TILE_CACHE,String(z),String(x),y+'.png');
  const etag='"osm-'+z+'x'+x+'y'+y+'"';
  if(req.headers['if-none-match']===etag){ res.writeHead(304,{'ETag':etag,'Cache-Control':'public, max-age=2592000'}); return res.end(); }
  function sendFile(){
    fs.readFile(file,(err,data)=>{
      if(err){ res.writeHead(502,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}); return res.end('Tuile indisponible'); }
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=2592000, immutable','ETag':etag,
        'Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff'});
      res.end(data);
    });
  }
  fs.stat(file,(err,st)=>{
    if(!err&&st.size>50&&Date.now()-st.mtimeMs<TILE_MAX_AGE) return sendFile();
    runTileJob(async()=>{
      let buf=null, fromFallback=false;
      for(const u of tileSources(z,x,y)){ try{ buf=await fetchTileOsm(u); break; }catch(e){} }
      if(!buf&&(!err&&st.size>50)) return sendFile(); // cache expiré mais utilisable si OSM ne répond pas
      if(!buf){
        try{ buf=await fetchTileFallback(z,x,y); fromFallback=true; }catch(e){}
      }
      if(!buf){ res.writeHead(502,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}); return res.end('Tuile indisponible'); }
      if(fromFallback){
        res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=600','X-Content-Type-Options':'nosniff'});
        return res.end(buf);
      }
      fs.mkdir(path.dirname(file),{recursive:true},()=>{
        const tmp=file+'.tmp';
        fs.writeFile(tmp,buf,()=>fs.rename(tmp,file,()=>sendFile()));
      });
    });
  });
}
try{ fs.mkdirSync(TILE_CACHE,{recursive:true}); }catch(e){}
setTimeout(()=>{ try{ pruneTileCache(); }catch(e){} },20000).unref?.();
setInterval(()=>{ try{ pruneTileCache(); }catch(e){} },6*3600*1000).unref?.();

function handler(req,res){
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){ handleApi(req,res,url); return; }
  if(url.pathname.startsWith('/tiles/')||url.pathname.startsWith('/tiles-claire/')){
    const m=url.pathname.match(/^\/tiles(?:-claire)?\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.png$/);
    if(!m){ res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}); return res.end('Tuile invalide'); }
    const z=+m[1], x=+m[2], y=+m[3];
    if(z>19||x>=(1<<z)||y>=(1<<z)){ res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}); return res.end('Tuile invalide'); }
    return serveTile(req,res,z,x,y);
  }
  if(url.pathname.startsWith('/s/')){
    const id=url.pathname.slice(3);
    if(!/^[\w-]+$/.test(id)){ res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}); return res.end('Lien invalide'); }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
    return res.end(sharePageHtml(id));
  }
  let p=decodeURIComponent(url.pathname); if(p==='/') p='/index.html';
  const file=path.join(__dirname,p);
  const resolved=path.resolve(file);
  if(resolved!==__dirname&&!resolved.startsWith(__dirname+path.sep)){ res.writeHead(403); return res.end('Forbidden'); }
  if(isSensitiveFile(resolved)){ res.writeHead(404); return res.end('Not found'); }
  const ext=path.extname(resolved);
  fs.readFile(resolved,(e,data)=>{ if(e){ res.writeHead(404); return res.end('Not found'); }
    // v371 demarrage rapide : ETag (304 si inchange), gzip pour les textes, cache long UNIQUEMENT pour les fichiers versionnes (?v=NNN)
    const etag='"'+crypto.createHash('md5').update(data).digest('hex')+'"';
    const versioned=/[?&]v=\d+/.test(url.search||'')&&/\.(js|css|png|jpe?g|svg|webp|webmanifest)$/i.test(resolved);
    const cc=(p==='/sw.js')?'no-cache':(versioned?'public, max-age=31536000, immutable':'no-cache'); // v416 : sw.js toujours revalide
    if(req.headers['if-none-match']===etag){ res.writeHead(304,{'ETag':etag,'Cache-Control':cc}); return res.end(); }
    const compressible=/\.(html|css|js|json|svg|webmanifest|xml|txt)$/i.test(resolved);
    const acceptsGzip=/\bgzip\b/.test(String(req.headers['accept-encoding']||''));
    const headers={'Content-Type':types[ext]||'application/octet-stream','Cache-Control':cc,'ETag':etag,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin'};
    if(compressible&&acceptsGzip&&data.length>1024){
      zlib.gzip(data,(ge,gz)=>{ if(ge){ res.writeHead(200,headers); return res.end(data); }
        headers['Content-Encoding']='gzip'; headers['Content-Length']=gz.length; headers['Vary']='Accept-Encoding';
        res.writeHead(200,headers); res.end(gz); });
      return;
    }
    headers['Content-Length']=data.length;
    res.writeHead(200,headers); res.end(data); });
}
const PORT=process.env.PORT||8765;
const keyPath=path.join(__dirname,'key.pem'), certPath=path.join(__dirname,'cert.pem');
const useHttps=fs.existsSync(keyPath)&&fs.existsSync(certPath);
const server=useHttps
  ? https.createServer({key:fs.readFileSync(keyPath),cert:fs.readFileSync(certPath)},handler)
  : http.createServer(handler);
server.listen(PORT,'0.0.0.0',()=>{
  const proto=useHttps?'https':'http';
  console.log(`Zely Live sur ${proto}://localhost:${PORT}`);
  const ips=[];
  for(const list of Object.values(os.networkInterfaces())) for(const ni of list||[]) if(ni.family==='IPv4'&&!ni.internal) ips.push(ni.address);
  ips.forEach(ip=>console.log(`  Téléphone (même Wi-Fi) : ${proto}://${ip}:${PORT}`));
  if(!useHttps) console.log('⚠  HTTPS absent : le GPS du téléphone sera bloqué (localhost excepté). Voir README → Déploiement / GPS.');
});
