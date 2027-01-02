/* Zely Live — app familiale temps réel (démo fonctionnelle)
   Carte temps réel, alertes d’arrivée et de départ, trajets,
   conduite, Bulle, partage temporaire, batterie faible. */
'use strict';
/* Version chargée de l'application : sert à détecter automatiquement une mise à jour
   publiée sur le serveur et à recharger la page (évite les onglets figés sur une
   ancienne version en cache). */
const APP_VERSION = (document.currentScript && (String(document.currentScript.src).match(/[?&]v=(\d+)/) || [])[1]) || null;
document.addEventListener('DOMContentLoaded',()=>{ const el=document.getElementById('mpVersion'); if(el&&APP_VERSION) el.textContent='Zely Live v'+APP_VERSION; const bv=document.getElementById('brandVersion'); if(bv&&APP_VERSION) bv.textContent='v'+APP_VERSION; const av=document.getElementById('alwaysVersion'); if(av&&APP_VERSION) av.textContent='v'+APP_VERSION; });
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
/* v435 : icones fines uniques (sprite SVG inline) et reactions sans emoji visible */
function uiIcon(name, cls){ return '<svg class="ui-ic'+(cls?' '+cls:'')+'" aria-hidden="true" focusable="false"><use href="#zi-'+name+'"></use></svg>'; }
const REACTION_ICONS = { '\u2764\uFE0F':'heart', '\uD83D\uDC4D':'thumbs-up', '\uD83D\uDE02':'laugh', '\uD83D\uDE2E':'surprised', '\uD83D\uDE22':'sad', '\uD83D\uDE4F':'hands' };
function reactionIcon(v){ v=String(v||''); const k=Object.keys(REACTION_ICONS).find(x=>v===x||v===x.replace('\uFE0F','')); return uiIcon(k?REACTION_ICONS[k]:'heart'); }
function cleanUiText(s){ return String(s==null?'':s).replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu,'').replace(/\s{2,}/g,' ').trim(); }
const ACCEL = 12; // simulation accélérée : 1 s réelle = 12 s simulées

/* Mise à jour automatique : à CHAQUE démarrage, puis toutes les 2 min et au retour dans l'app.
   - On recharge seulement si le serveur publie une version PLUS RÉCENTE (jamais de retour arrière).
   - Une seule tentative par version et par session : pas de boucle si un cache ressert l'ancien fichier.
   - On n'interrompt pas un trajet en cours : la mise à jour s'applique dès qu'il s'arrête. */
let _zelyUpdBusy=false, _zelyUpdAt=0, _zelyUpdPending=false;
function zelyVersionFromHtml(html){ const m=String(html||'').match(/js\/app\.js\?v=(\d+)/); return m?+m[1]:0; }
function zelyNavActive(){ try{ return typeof navState!=='undefined' && !!navState; }catch(e){ return false; } }
function zelyReloadForUpdate(nv){
  try{
    // v412 : anti-boucle limitee a 60 s — un telephone reste sur l'ancienne version en cache peut toujours retenter plus tard
    const prev=String(sessionStorage.getItem('zely_reload_v')||'');
    const prevT=parseInt(prev.split('@')[1]||'0',10)||0;
    if(prev.split('@')[0]===String(nv) && (Date.now()-prevT)<60000) return false;
    sessionStorage.setItem('zely_reload_v',String(nv)+'@'+Date.now());
  }catch(e){}
  try{ toast('Mise à jour','Nouvelle version, chargement…'); }catch(e){}
  try{
    const url=new URL(location.href);
    url.searchParams.set('_u',String(nv)); // navigation fraîche : index.html + fichiers ?v=… neufs
    setTimeout(()=>{ location.replace(url.href); },650);
    return true;
  }catch(e){ try{ location.reload(); }catch(e2){} return true; }
}
async function zelyCheckUpdate(){
  if(!APP_VERSION || _zelyUpdBusy) return false;
  if(Date.now()-_zelyUpdAt<15000) return false; // pas de rafale d'appels réseau
  _zelyUpdBusy=true; _zelyUpdAt=Date.now();
  try{
    const r=await fetch('/index.html?update-check='+Date.now(),{cache:'no-store'});
    if(!r.ok) return false;
    const nv=zelyVersionFromHtml(await r.text());
    if(!nv || nv<=+APP_VERSION) return false;
    if(zelyNavActive()){ _zelyUpdPending=true; return false; }
    _zelyUpdPending=false;
    return zelyReloadForUpdate(nv);
  }catch(e){ return false; }
  finally{ _zelyUpdBusy=false; }
}
window.zelyCheckUpdate=zelyCheckUpdate;
/* v416 : fermeture des fenetres garantie (capture, avant tout autre code) : croix, toucher a cote, touche Echap */
(function(){
  function hideModalEl(el){ if(!el) return; try{ if(el.id==='sosModal'&&typeof cancelSos==='function'){ cancelSos(); return; } el.classList.add('hidden'); }catch(e){} }
  document.addEventListener('click',function(e){
    var t=e.target; if(!t||!t.closest) return;
    var c=t.closest('[data-close]');
    if(c){ var id=c.getAttribute('data-close'); var m=id?document.getElementById(id):c.closest('.modal'); hideModalEl(m); return; }
    if(t.classList&&t.classList.contains('modal')) hideModalEl(t);
  },true);
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'){ try{ document.querySelectorAll('.modal:not(.hidden)').forEach(function(m){ hideModalEl(m); }); }catch(err){} }
  },true);
})();
/* Service Worker enregistré et mis à jour à CHAQUE démarrage, même sans notifications activées. */
async function zelyUpdateServiceWorker(){
  if(!('serviceWorker' in navigator)) return null;
  try{
    const reg=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}); // v416 : URL fixe, jamais figee en cache
    try{ await reg.update(); }catch(e){}
    try{ const nw=reg.installing||reg.waiting; if(nw) nw.postMessage({type:'skipWaiting'}); }catch(e){}
    return reg;
  }catch(e){ return null; }
}
window.zelyUpdateServiceWorker=zelyUpdateServiceWorker;
/* URL nettoyée après un rechargement de mise à jour (retire le paramètre technique _u). */
try{ const _u=new URL(location.href); if(_u.searchParams.has('_u')){ _u.searchParams.delete('_u'); history.replaceState(null,'',_u.pathname+_u.search+_u.hash); } }catch(e){}
/* 1) Vérification immédiate au démarrage (avant même la connexion). */
zelyCheckUpdate();
zelyUpdateServiceWorker();
/* 2) Toutes les 2 minutes, au retour dans l'application et au retour du réseau. */
setInterval(zelyCheckUpdate, 60*1000); // v415 : verification chaque minute
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) zelyCheckUpdate(); });
window.addEventListener('pageshow',e=>{ if(e&&e.persisted) zelyCheckUpdate(); });
window.addEventListener('online',()=>{ zelyCheckUpdate(); try{ sendHeartbeat(); }catch(e){} });
window.addEventListener('focus',()=>{ zelyCheckUpdate(); }); // v415
/* 3) Mise à jour laissée en attente pendant un trajet : appliquée dès que le trajet s'arrête. */
setInterval(()=>{ if(_zelyUpdPending && !zelyNavActive()) zelyCheckUpdate(); }, 5000);

/* ---------------- Données ---------------- */
const POIS = {
  maison: { name:'Maison', icon:'home', lat:33.5731, lng:-7.5898, addr:'12 Rue des Lilas, Casablanca' },
  ecole:  { name:'École',  icon:'school', lat:33.5656, lng:-7.5800, addr:'8 Avenue des Écoles, Casablanca' },
  travail:{ name:'Bureau', icon:'work', lat:33.5920, lng:-7.6200, addr:'24 Boulevard Zerktouni, Casablanca' },
  parc:   { name:'Parc',   icon:'flag', lat:33.5895, lng:-7.6200, addr:'Parc de la Ligue Arabe, Casablanca' },
  gare:   { name:'Gare',   icon:'pin', lat:33.6035, lng:-7.5916, addr:'Gare Casa-Voyageurs, Casablanca' },
  mamie:  { name:'Chez Mamie', icon:'heart', lat:33.5880, lng:-7.6700, addr:'Boulevard de la Corniche, Aïn Diab, Casablanca' },
};
function route(...keys){ return keys.map(k => POIS[k]); }

const MEMBERS = [
  { id:'vous',   name:'Vous',        fn:'Vous',   rel:'Vous',    color:'#2563eb', battery:82, circle:['famille','travail'],
    itinerary: route('maison','maison'), speedKmh:55, startKey:'maison', chargingAtHome:true,
    addr:'Casablanca, Maroc', history:[], pos:{lat:POIS.maison.lat,lng:POIS.maison.lng}, paused:true, speed:0, mode:'arrêté' },
];
const OBJECTS = [];

/* ---------------- État ---------------- */
const state = {
  circle:'famille', selected:null, histMode:false, histPlaying:false, histIdx:100, histDay:null, histHour:24, histHourStart:0, histPlaceId:null,
  bubble:null, // {radiusKm, expiresAt}
  alerts:[], unread:0, unreadMsg:0, chat:[], chatTo:'all', reply:null, settings:{sound:true,battery:true,driving:true,arriveAlerts:true,leaveAlerts:true,perimeterAlerts:true,perimeterKm:2,phoneOffAlerts:true},
  pickingPlace:false, placePos:null, placeGeo:null, trail:null, accountAddr:null, pickingAddr:false,
  agEvents:[], agMode:'month', agCursor:null, agColor:'#008069', agEditingId:null,
  lastView:null,
};
let places = JSON.parse(localStorage.getItem('zely_places') || 'null') || [];
const insidePlace = {}; // `${memberId}:${placeId}` -> bool
const lowBattSent = {};
const APP_BOOT_AT = Date.now(); // au demarrage : on ne renotifie pas une batterie deja faible (ancienne alerte)
const driverStats = {}; // id -> {dist, top, brakes, accel, phone}
MEMBERS.filter(m=>m.driver||['sophie','karim'].includes(m.id)).forEach(m=>{
  driverStats[m.id] = { dist: Math.round(120+Math.random()*400), top: 50+Math.round(Math.random()*40),
    brakes: Math.round(Math.random()*3), accel: Math.round(Math.random()*3), phone: Math.round(Math.random()*2) };
});

/* ---------------- Outils géo ---------------- */
const R = 6371000;
const rad = d => d*Math.PI/180;
function haversine(a,b){ const dLa=rad(b.lat-a.lat), dLo=rad(b.lng-a.lng);
  const h=Math.sin(dLa/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLo/2)**2;
  return 2*R*Math.asin(Math.sqrt(h)); }
function fmtDist(m){ return m<1000 ? Math.round(m)+' m' : (m/1000).toFixed(1).replace('.',',')+' km'; }
function fmtRadius(m){ return m<1000 ? Math.round(m)+' m' : ((m/1000).toFixed(1).replace(/\.0$/,'').replace('.',',')+' km'); }
function adultLabel(o){ if(!o) return null; if(o.adult18) return '18+ ans'; if(o.age!=null) return o.age+' ans'; return null; }
function saveSettings(){ try{ localStorage.setItem('zely_settings_v1',JSON.stringify(state.settings)); }catch(e){} }
function loadSettings(){ try{ Object.assign(state.settings, JSON.parse(localStorage.getItem('zely_settings_v1')||'{}')); }catch(e){} }
loadSettings();
const LS_BIGTEXT='zely_big_text';
function applyBigText(on){
  on=!!on;
  document.documentElement.classList.toggle('big-text',on);
  if(document.body) document.body.classList.toggle('big-text',on);
  const cb=document.getElementById('setBigText'); if(cb) cb.checked=on;
}
function initBigText(){
  let on=false; try{ on=localStorage.getItem(LS_BIGTEXT)==='1'; }catch(e){}
  applyBigText(on);
  const cb=document.getElementById('setBigText');
  if(cb && !cb._bound){ cb._bound=true; cb.addEventListener('change',()=>{ const v=cb.checked; try{ localStorage.setItem(LS_BIGTEXT, v?'1':'0'); }catch(e){} applyBigText(v); }); }
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',initBigText); else initBigText();
function fmtTime(d=new Date()){ return d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}); }
function nowLabel(){ return fmtTime(new Date()); }
function interpolate(a,b,t){ return { lat:a.lat+(b.lat-a.lat)*t, lng:a.lng+(b.lng-a.lng)*t }; }
function addrFor(lat,lng){
  let best=null,bd=1e9;
  for(const p of Object.values(POIS)){ const d=haversine({lat,lng},p); if(d<bd){bd=d;best=p;} }
  if(bd<350) return best.addr;
  return 'Casablanca · en déplacement';
}
function nearestPlaceName(lat,lng){
  // v471 : les lieux enregistres par la famille passent avant les anciens POIS fixes
  let best=null,bd=1e9;
  if(Array.isArray(places)) for(const p of places){
    if(!p||!Number.isFinite(+p.lat)||!Number.isFinite(+p.lng)) continue;
    const d=haversine({lat,lng},{lat:+p.lat,lng:+p.lng});
    if(d<=Math.max(placeRadiusMeters(p),80) && d<bd){ bd=d; best={name:p.name,lat:+p.lat,lng:+p.lng,id:p.id,icon:p.icon}; }
  }
  if(best) return best;
  for(const p of Object.values(POIS)){ const d=haversine({lat,lng},p); if(d<bd){bd=d;best=p;} }
  return bd<400 ? best : null;
}
/* v471 : deux membres dans le meme lieu enregistre (ex. la meme maison) sont affiches au meme endroit.
   Le GPS de chaque telephone derive de quelques metres : on rattache l'affichage au lieu enregistre
   (rayon du lieu, au moins 60 m pour absorber cette derive) sans modifier les positions reelles/historique. */
function memberSnapPlace(m){
  if(!m||!m.pos||m.posUnknown||!Array.isArray(places)||!places.length) return null;
  let best=null,bd=1e9;
  for(const p of places){
    if(!p||!Number.isFinite(+p.lat)||!Number.isFinite(+p.lng)) continue;
    const d=haversine(m.pos,{lat:+p.lat,lng:+p.lng});
    const r=Math.max(placeRadiusMeters(p),80);
    if(d<=r && d<bd){ bd=d; best=p; }
  }
  return best;
}
function displayPos(m){
  if(!m||!m.pos) return null;
  const p=memberSnapPlace(m);
  if(p) return {lat:+p.lat,lng:+p.lng,place:p};
  return {lat:m.pos.lat,lng:m.pos.lng,place:null};
}
let selfNetDown=false, selfLoggedOut=false;
let serverClockOffset=0; // v477 : ecart d'horloge serveur/client (evite les faux hors-ligne)
const ONLINE_WINDOW_MS=30000; // v477 : hors ligne apres 30 s sans position (perte reseau, deconnexion, telephone eteint)
try{ selfLoggedOut=/[?&]deconnecte=/.test(location.search); }catch(e){}
function memberIsOnline(m){
  if(!m||m.hiddenFromMe) return false;
  if(m.id==='vous'){
    // v476 : moi = en ligne tant que l'application est connectee et que je ne me suis pas deconnecte
    if(selfLoggedOut) return false;
    if(typeof navigator!=='undefined' && navigator.onLine===false) return false;
    if(selfNetDown) return false;
    return true;
  }
  const seen=+m.lastSeen||0;
  if(seen>0) return ((Date.now()+serverClockOffset)-seen)<=ONLINE_WINDOW_MS;
  if(m.posUnknown||!m.pos||m.offline) return false;
  const t=+m.updatedAt||0;
  if(!t) return false;
  return ((Date.now()+serverClockOffset)-t)<=ONLINE_WINDOW_MS;
}
function displayDist(a,b){
  const pa=displayPos(a), pb=displayPos(b);
  if(!pa||!pb) return null;
  return haversine(pa,pb);
}
function placeAFrame(name){
  const n=String(name||'').toLowerCase();
  if(n==='maison') return 'À la Maison';
  if(n.startsWith('écol')||n.startsWith('ecol')) return 'À l’École';
  if(n==='travail') return 'Au Travail';
  return 'À '+name;
}
// Adresse courte pour l'affichage : quartier + ville seulement (pas de rue, code postal ni pays)
function shortArea(s){
  const raw=String(s||'').trim();
  if(!raw) return '';
  const parts=raw.split(',').map(x=>x.trim()).filter(Boolean);
  if(parts.length<2) return raw;
  const streetRe=/^(?:\d+\s*(?:bis|ter)?\s+)?(?:rue|avenue|av\.?|boulevard|bd|route|place|chemin|allée|allee|impasse|quai|cours|square|lotissement|résidence|residence)\b/i;
  let i=streetRe.test(parts[0])?1:0;
  const junk=/^\d{4,6}$|^(?:maroc|france|belgique|espagne|suisse|canada|algérie|tunisie)$/i;
  const picked=[];
  for(let k=i;k<parts.length&&picked.length<2;k++){ if(!junk.test(parts[k])) picked.push(parts[k]); }
  if(picked.length){
    // v410 : quartier + ville seulement — un premier element compose (ex. « Vieux Marocain-Cité Andalouse ») est reduit a sa premiere partie
    if(picked[0].includes('-')){
      const head=picked[0].split('-')[0].trim();
      if(head.length>=4) picked[0]=head;
    }
    return picked.join(', ');
  }
  return parts[0];
}
let audioCtxShared=null;
function unlockAudio(){
  try{
    if(!audioCtxShared) audioCtxShared=new (window.AudioContext||window.webkitAudioContext)();
    if(audioCtxShared.state==='suspended') audioCtxShared.resume();
  }catch(e){}
}
document.addEventListener('pointerdown',unlockAudio);
document.addEventListener('keydown',unlockAudio);
function tone(freq,delay,dur){
  try{
    if(!audioCtxShared) unlockAudio();
    if(!audioCtxShared) return;
    if(audioCtxShared.state==='suspended') audioCtxShared.resume();
    const t0=audioCtxShared.currentTime+(delay||0);
    const o=audioCtxShared.createOscillator(), g=audioCtxShared.createGain();
    o.frequency.value=freq; o.type='sine';
    g.gain.setValueAtTime(.0001,t0);
    g.gain.exponentialRampToValueAtTime(.18,t0+.02);
    g.gain.exponentialRampToValueAtTime(.001,t0+dur);
    o.connect(g).connect(audioCtxShared.destination);
    o.start(t0); o.stop(t0+dur+.05);
  }catch(e){}
}
/* v513 : aucune alerte ni bip (deplacement, zone, batterie, message, SOS) sans session connectee */
function alertsAllowed(){
  try{
    if(!authToken || selfLoggedOut) return false;
    const gate=document.getElementById('authGate');
    if(gate && !gate.classList.contains('hidden')) return false;
    return true;
  }catch(e){ return false; }
}
function stopAudioNow(){
  try{ if(typeof audioCtxShared!=='undefined' && audioCtxShared){ try{ audioCtxShared.close(); }catch(_){} audioCtxShared=null; } }catch(e){}
}
function beep(freq=880, force=false){
  if(!alertsAllowed()) return;
  if(!state.settings.sound && !force) return;
  tone(freq,0,.35);
}
function messageBeep(){
  if(!alertsAllowed()) return;
  if(!state.settings.sound) return;
  tone(880,0,.18); tone(1318,.22,.28);
}

/* ---------------- Carte ---------------- */
/* rotation douce (leaflet-rotate) : boussole maison, pas de gestes de rotation accidentels */
const map = L.map('map',{zoomControl:false,zoomSnap:0.1,rotate:true,rotateControl:false,shiftKeyRotate:false,pitchDrag:false,touchRotate:false,touchPitch:false,compassBearing:false}).setView([POIS.maison.lat,POIS.maison.lng],13);
try{ map.createPane('histTrailPane'); const _htp=map.getPane('histTrailPane'); if(_htp){ _htp.style.zIndex='660'; _htp.style.pointerEvents='none'; } }catch(e){}
/* v420 : la carte reste sur la position choisie par l'utilisateur jusqu'a un nouvel ordre (bouton Ma position, membre, lieu, navigation) */
const ZELY_MAP_VIEW_KEY='zely_map_view';
function zelyHasSavedMapView(){ try{ const v=JSON.parse(localStorage.getItem(ZELY_MAP_VIEW_KEY)||'null'); return !!(v&&Number.isFinite(v.lat)&&Number.isFinite(v.lng)&&Number.isFinite(v.z)); }catch(e){ return false; } }
try{ const _sv=JSON.parse(localStorage.getItem(ZELY_MAP_VIEW_KEY)||'null'); if(_sv&&Number.isFinite(_sv.lat)&&Number.isFinite(_sv.lng)&&Number.isFinite(_sv.z)) map.setView([_sv.lat,_sv.lng], _sv.z, {animate:false}); }catch(e){}
map.on('moveend',()=>{ try{ const c=map.getCenter(); localStorage.setItem(ZELY_MAP_VIEW_KEY, JSON.stringify({lat:+c.lat.toFixed(6),lng:+c.lng.toFixed(6),z:+map.getZoom().toFixed(2)})); }catch(e){} });
L.control.zoom({position:'bottomright'}).addTo(map);
/* Tuiles cartographiques : OSM servi par notre propre serveur (/tiles-claire/…) avec cache disque,
   éclaircies par CSS (v385) pour une carte claire et lumineuse. Repli Esri si le proxy échoue. */
let tileErrCount=0;
const tileLayers=[
  {url:'/tiles-claire/{z}/{x}/{y}.png',opts:{attribution:'© OpenStreetMap contributors',maxZoom:19,minZoom:1}},
  {url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',opts:{attribution:'Tiles © Esri — Source: Esri, OpenStreetMap contributors',maxZoom:19}}
];
let curTileLayer=null;
function addTileLayer(stage){
  curTileLayer=L.tileLayer(tileLayers[stage].url,tileLayers[stage].opts).addTo(map);
  curTileLayer.on('tileerror',()=>{
    tileErrCount++;
    if(tileErrCount>4&&stage<tileLayers.length-1){
      tileErrCount=0;
      try{ map.removeLayer(curTileLayer); addTileLayer(stage+1); }catch(e){}
    }
  });
}
addTileLayer(0);

const markers = {}, placeLayers = {}, objMarkers = {}, placeMarkers = {}, accCircles = {};
let trailLine = null, bubbleCircle = null, pickMarker = null, routeLine = null, histHoverLine = null, histHitLine = null;

/* v368 — NETTOYAGE DÉFINITIF des cercles en double.
   Un seul endroit dessine les cercles : lieux (placeLayers), personnes (accCircles),
   bulle de confidentialité (bubbleCircle), périmètre sans lieu Maison (perimeterCircle).
   Tout autre cercle présent sur la carte (ancien code, GPS direct, doublon…) est retiré à chaque dessin. */
function cleanupDuplicateCircles(){
  try{
    if(typeof geoCircle!=='undefined'&&geoCircle){ map.removeLayer(geoCircle); geoCircle=null; }
  }catch(e){}
  try{
    const keep=new Set();
    Object.values(accCircles).forEach(c=>{ if(c) keep.add(c); });
    Object.values(placeLayers).forEach(g=>{ if(g&&typeof g.eachLayer==='function') g.eachLayer(l=>{ if(l instanceof L.Circle) keep.add(l); }); });
    if(bubbleCircle) keep.add(bubbleCircle);
    // jamais de cercle perimetre en plus du cercle du lieu Maison
    if(typeof perimeterCircle!=='undefined'&&perimeterCircle){
      if(places.find(isHomePlace)){ try{ map.removeLayer(perimeterCircle); }catch(e){} perimeterCircle=null; }
      else keep.add(perimeterCircle);
    }
    const stray=[];
    map.eachLayer(l=>{ if(l instanceof L.Circle&&!keep.has(l)) stray.push(l); });
    stray.forEach(l=>{ try{ map.removeLayer(l); }catch(e){} });
    // v368 : meme nettoyage pour les MARQUEURS de lieux orphelins (anciennes versions qui ne les retiraient jamais)
    const keepMk=new Set();
    Object.values(placeMarkers).forEach(m=>{ if(m) keepMk.add(m); });
    Object.values(markers).forEach(m=>{ if(m) keepMk.add(m); });
    Object.values(objMarkers).forEach(m=>{ if(m) keepMk.add(m); });
    const strayMk=[];
    map.eachLayer(l=>{
      if(l instanceof L.Marker&&!keepMk.has(l)){
        try{ const ic=l.getIcon&&l.getIcon(); const html=ic&&ic.options&&ic.options.html;
          if(typeof html==='string'&&html.includes('place-wrap')) strayMk.push(l); }catch(e){}
      }
    });
    strayMk.forEach(l=>{ try{ map.removeLayer(l); }catch(e){} });
  }catch(e){}
}

function avatarInner(m, forPin){
  // Photo réelle du membre quand elle existe (aussi sur la carte) ; sinon emoji-visage coloré (comme la capture fournie).
  const oe=forPin?' onerror="this.remove()"':'';
  if(m && m.photo) return `<img class="avatar-photo" src="${m.photo}" alt=""${oe}>`;
  const e=emojiAvatarFor(m);
  return `<span class="initials-avatar" style="background:${e.bg};color:${e.fg}" aria-hidden="true">${e.initials}</span>`;
}
function emojiAvatarFor(m){
  // Avatar par defaut facon ChatGPT : initiales sobres sur fond doux (pas d'emoji).
  const key=String((m&&(m.serverId||m.id||m.fn||m.name))||'');
  let h=0; for(let i=0;i<key.length;i++) h=(h*31+key.charCodeAt(i))>>>0;
  const full=String((m&&(m.fn||m.name))||'?').trim();
  const words=full.split(/\s+/).filter(Boolean);
  let initials='?';
  if(words.length===1) initials=words[0].slice(0,2).toUpperCase();
  else if(words.length>1) initials=(words[0][0]+words[words.length-1][0]).toUpperCase();
  const pairs=[{bg:'#e0e7ff',fg:'#3730a3'},{bg:'#dcfce7',fg:'#166534'},{bg:'#fef3c7',fg:'#92400e'},{bg:'#ffe4e6',fg:'#9f1239'},{bg:'#ede9fe',fg:'#5b21b6'},{bg:'#e0f2fe',fg:'#075985'},{bg:'#f3f4f6',fg:'#374151'},{bg:'#ffedd5',fg:'#9a3412'}];
  const p=pairs[h%pairs.length];
  return { initials, bg:p.bg, fg:p.fg };
}
function fallbackPhoto(m){
  const key=String((m&&(m.serverId||m.id||m.fn||m.name))||'');
  let h=0; for(let i=0;i<key.length;i++) h=(h*31+key.charCodeAt(i))>>>0;
  const sex=(m&&m.sexe)||''; const age=(m&&m.age!=null)?+m.age:null;
  let list;
  if(/femme/i.test(sex)) list=(age!=null&&age>=55)?['woman4']:(age!=null&&age<25)?['woman3']:['woman1','woman2'];
  else if(/homme/i.test(sex)) list=(age!=null&&age>=55)?['man4']:(age!=null&&age<25)?['man3']:['man1','man2'];
  else list=['man1','man2','woman1','woman2','man3','woman3','man4','woman4'];
  const f=list[h%list.length];
  return '/avatars/'+f+'.jpg?v=52';
}
/* Avatar du groupe : mosaïque des vraies photos de la famille */
function groupAvatarInner(){
  let photos=[];
  try{ photos=MEMBERS.filter(m=>m.photo&&inCircle(m)).slice(0,4); }catch(e){}
  if(photos.length===1) return `<img src="${photos[0].photo}" alt="">`;
  if(photos.length>=2){
    return `<span class="grp-avatar">${photos.map(m=>`<img src="${m.photo}" alt="">`).join('')}</span>`;
  }
  return `<img src="/family-avatar.png?v=52" alt="">`;
}
function pinIcon(m, opts={}){
  const initial = (m.fn||m.name||'?').trim()[0].toUpperCase();
  const bub = opts.bubble ? ' bubble' : '';
  const age = m.real ? Math.round((Date.now()-(m.updatedAt||0))/60000) : 0;
  const stale = m.real && age>15;
  const label = m.offline ? 'éteint'
    : stale ? (age<60 ? 'il y a '+age+' min' : 'il y a '+(Math.round(age/6)/10)+' h')
    : initial; // v363 : plus de batterie sur la photo de la carte (le niveau reste dans Famille)
  const online = memberIsOnline(m);
  return L.divIcon({ className:'', iconSize:[42,48], iconAnchor:[21+(+opts.dx||0),48],
    html:`<div class="pin"><div class="pin-avatar${m.id==='vous'?' me':''}${bub}${m.offline?' offline':''}${stale?' stale':''}${online?' is-online':''}" style="--c:${m.color}" title="${stale?'Dernière position connue':''}"><span class="pin-init">${initial}</span>${avatarInner(m,true)}</div>${online?'<span class="pin-online-dot online-dot"></span>':''}<div class="pin-label${stale?' stale-label':''}">${label}</div></div>` });
}
function objIcon(o){ return L.divIcon({ className:'', iconSize:[34,34], iconAnchor:[17,17],
  html:`<div class="pin-obj" title="${o.name}">${uiIcon('tag')}</div>` }); }
/* Trackers cartes BLE (Find Hub / Find My) : alimentés par le pont externe (voir TRACKERS.md).
   OBJECTS est le tableau déjà rendu sur la carte (syncMarkers) et dans la liste d'objets. */
function syncServerTrackers(list){
  const seen=new Set();
  (list||[]).forEach(t=>{
    seen.add(t.id);
    const pos=t.position?{lat:t.position.lat,lng:t.position.lng}:null;
    let o=OBJECTS.find(x=>x.id===t.id);
    if(!o){
      o={ id:t.id, serverTracker:true, name:t.name, icon:t.icon||'tag', kind:t.kind||'Carte tracker',
        provider:t.provider||'google-findhub', color:'#7c3aed', battery:t.position?t.position.battery:null,
        pos:pos||{lat:POIS.maison.lat,lng:POIS.maison.lng}, hasPos:!!pos, paused:true, itinerary:route('maison','maison'), startKey:'maison', history:[] };
      OBJECTS.push(o);
    }
    Object.assign(o,{ name:t.name, icon:t.icon||o.icon, kind:t.kind||o.kind, battery:t.position?t.position.battery:null,
      hasPos:!!pos, updatedAt:t.position?t.position.t:0, accuracy:(t.position&&t.position.accuracy!=null&&Number.isFinite(+t.position.accuracy))?Math.max(1,+t.position.accuracy):null });
    if(pos) o.pos=pos;
  });
  for(let i=OBJECTS.length-1;i>=0;i--){
    if(OBJECTS[i].serverTracker && !seen.has(OBJECTS[i].id)){
      if(objMarkers[OBJECTS[i].id]){ map.removeLayer(objMarkers[OBJECTS[i].id]); delete objMarkers[OBJECTS[i].id]; }
      OBJECTS.splice(i,1);
    }
  }
}

/* ---------------- Moteur de simulation ---------------- */
function initAgent(a, itineraryKeyStart){
  const startPoi = POIS[itineraryKeyStart] || a.itinerary[0];
  a.pos = { lat:startPoi.lat, lng:startPoi.lng };
  a.legIdx = a.itinerary.findIndex(p => p.lat===startPoi.lat && p.lng===startPoi.lng);
  if(a.legIdx<0) a.legIdx = 0;
  a.legT = 0; a.paused = true; a.pauseLeft = 60 + Math.random()*500; a.speed = 0; a.mode = 'arrêté';
  a.history = []; a.updatedAt = Date.now(); a.trailToday = [];
  a.legDistTotal = 0;
  return a;
}
try{ const delIds=JSON.parse(localStorage.getItem('zely_deleted_members')||'[]');
  for(let i=MEMBERS.length-1;i>=0;i--) if(delIds.includes(MEMBERS[i].id)) MEMBERS.splice(i,1); }catch(e){}
MEMBERS.forEach(m => initAgent(m, m.startKey));
OBJECTS.forEach(o => initAgent(o, o.startKey));

function stepAgent(a, dtSimSec){
  if(a.paused){
    a.pauseLeft -= dtSimSec; a.speed = 0; a.mode = 'arrêté';
    if(a.pauseLeft<=0) a.paused=false;
    return;
  }
  const from = a.itinerary[a.legIdx % a.itinerary.length];
  const to = a.itinerary[(a.legIdx+1) % a.itinerary.length];
  const legLen = haversine(from,to) || 1;
  const speedMs = ((a.speedKmh||40)/3.6);
  const stepM = speedMs * dtSimSec;
  a.legT += stepM/legLen; a.legDistTotal += stepM; a.speed = a.speedKmh||40;
  a.mode = a.speedKmh>=45 ? 'conduit' : (a.speedKmh>=28 ? 'en route' : 'se déplace');
  if(a.legT>=1){
    a.pos = { lat:to.lat, lng:to.lng }; a.legIdx++; a.legT=0;
    a.paused=true; a.pauseLeft = 25 + Math.random()*70; // pause au lieu (secondes simulées)
    a.speed = 0;
  } else {
    a.pos = interpolate(from,to,a.legT);
  }
  // jitter léger façon GPS réel
  a.pos.lat += (Math.random()-.5)*0.00004; a.pos.lng += (Math.random()-.5)*0.00004;
}

/* Trajets généré pour la journée (pour la relecture) */
function backfillHistory(){
  const h = 96; // 96 points = toutes les 15 min sur 24 h
  MEMBERS.forEach(m=>{
    let idx = m.itinerary.findIndex(p=>p.lat===POIS[m.startKey].lat);
    if(idx<0) idx=0; let t=Math.random()*.8;
    for(let i=0;i<h;i++){
      const from=m.itinerary[idx%m.itinerary.length], to=m.itinerary[(idx+1)%m.itinerary.length];
      t += .03+Math.random()*.04;
      if(t>=1){ t=0; idx++; }
      const cur = interpolate(from,to,Math.min(t,1));
      m.history.push({ lat:cur.lat, lng:cur.lng, t:new Date(Date.now()-(h-i)*15*60*1000) });
    }
  });
}
backfillHistory();

/* ---------------- Alertes & toasts ---------------- */
/* v443 : les bulles se collent juste au-dessus de la fiche membre quand elle est ouverte */
function positionToasts(){
  const box=$('#toasts'); if(!box) return;
  const sheet=$('#memberSheet');
  const open=!!(sheet && !sheet.classList.contains('hidden') && !document.querySelector('.modal:not(.hidden)'));
  if(open){
    const r=sheet.getBoundingClientRect();
    box.classList.add('above-sheet');
    box.style.setProperty('left', Math.round(r.left+r.width/2)+'px', 'important');
    box.style.setProperty('top', 'auto', 'important');
    box.style.setProperty('bottom', Math.max(8, Math.round(window.innerHeight-r.top+10))+'px', 'important');
    box.style.setProperty('width', Math.min(430, Math.max(260, Math.round(r.width)-8))+'px', 'important');
  } else {
    box.classList.remove('above-sheet');
    ['left','top','bottom','width'].forEach(p=>box.style.removeProperty(p));
  }
}
function toast(title, body='', cls=''){
  const el=document.createElement('div'); el.className='toast '+cls;
  el.innerHTML=`<button class="toast-close" aria-label="Fermer"></button><b>${title}</b>${body?`<span>${body}</span>`:''}<i class="toast-bar"></i>`;
  const box=$('#toasts');
  // v528 : jamais deux fois le meme message (ex. un seul « Bon retour »)
  [...box.children].forEach(c=>{
    const b=c.querySelector('b'), sp=c.querySelector('span');
    if(b && b.textContent===title && (sp?sp.textContent:'')===body) c.remove();
  });
  while(box.children.length>=3) box.firstChild.remove();
  box.appendChild(el);
  try{ positionToasts(); }catch(e){}
  const dismiss=()=>{ el.style.transition='opacity .3s, transform .3s'; el.style.opacity='0'; el.style.transform='translateY(-8px)'; setTimeout(()=>el.remove(),300); };
  el.querySelector('.toast-close').onclick=e=>{ e.stopPropagation(); dismiss(); };
  el.onclick=()=>{ dismiss(); if(typeof switchView==='function') switchView('alertes'); };
  setTimeout(dismiss, 5200);
}
window.addEventListener('resize',()=>{ try{ positionToasts(); }catch(e){} });
function addAlert(type, title, body){
  if(!alertsAllowed()) return;
  state.alerts.unshift({ type, title, body, time:new Date(), reacted:false });
  state.unread++; updateBadge(); renderAlerts();
  if(!(window._pushSubscribed&&(type==='place'||type==='leave'))) showSysNotif(title, body);
}
function updateBadge(){
  const total=(state.unread||0)+(state.unreadMsg||0);
  ['#alertBadge','#mapAlertBadge','#headerAlertBadge'].forEach(s=>{ const b=$(s); if(b){ b.textContent=total; b.classList.toggle('hidden', total===0); } });
  const msgUnread=(state.unreadMsg||0);
  const mb=$('#msgBubbleBadge'); if(mb){ mb.textContent=msgUnread; mb.classList.toggle('hidden', msgUnread===0); }
  const mbtn=$('#msgBubbleBtn'); if(mbtn){ mbtn.classList.toggle('has-unread', msgUnread>0); mbtn.title=msgUnread>0?(msgUnread+' message'+(msgUnread>1?'s':'')+' reçu'+(msgUnread>1?'s':'')):'Messages'; }
}
/* Notifications système du téléphone (en haut de l'écran, app en arrière-plan) */
function updateSysNotifStatus(){
  const el=$('#sysNotifStatus'); if(!el) return;
  if(!('Notification' in window)){ el.textContent='Notifications système non prises en charge par ce navigateur.'; return; }
  el.textContent = Notification.permission==='granted'
    ? 'Notifications du téléphone activées — les alertes importantes apparaîtront en haut de l’écran, même en arrière-plan.'
    : Notification.permission==='denied'
      ? 'Notifications refusées — autorisez-les dans les réglages du navigateur pour recevoir les alertes hors app.'
      : 'Non activées — touchez le bouton ci-dessus pour autoriser.';
  // Etat reel de l'abonnement push (affichage diagnostic)
  if('serviceWorker' in navigator && navigator.serviceWorker.ready){
    navigator.serviceWorker.ready.then(async reg=>{
      try{
        const sub=await reg.pushManager.getSubscription();
        const base=el.textContent.replace(/ · Push.*$/,'');
        el.textContent=base+' · Push : '+(sub?'abonné ':'non abonné ');
      }catch(e){}
    }).catch(()=>{});
  }
}
async function setLoggedOutPushFlag(on){
  try{
    const c=await caches.open('zely-session');
    const key=new URL('/__zely_logged_out__', location.origin).href;
    if(on) await c.put(key, new Response('1'));
    else await c.delete(key);
  }catch(e){}
}
let _msgBannerTimer=null, _msgBannerData=null;
function showMsgBanner(name,text,key){
  const el=$('#msgBanner'); if(!el) return;
  _msgBannerData={name:name||'Message',text:String(text||''),key:key||'all'};
  const t=$('#msgBannerTitle'), b=$('#msgBannerText');
  if(t) t.textContent=''+(name||'Message');
  if(b) b.textContent=String(text||'');
  el.classList.remove('hidden');
  if(_msgBannerTimer) clearTimeout(_msgBannerTimer);
  // Toujours masquee apres 12 s (meme si l'app etait en arriere-plan) : pas d'ancienne bannière au retour.
  _msgBannerTimer=setTimeout(()=>el.classList.add('hidden'),12000);
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){
    try{ updateNotifPrompt(); }catch(e){}
    // On ne reaffiche plus une ancienne banniere de message a l'ouverture : seuls les nouveaux messages notifient.
  }
});
document.addEventListener('DOMContentLoaded',()=>{
  const el=$('#msgBanner'); const cl=$('#msgBannerClose');
  const openMsgFromBanner=()=>{
    if(!el) return; el.classList.add('hidden');
    const k=(_msgBannerData&&_msgBannerData.key)||'all';
    switchView('messages');
    setTimeout(()=>{ try{ openChatWith(k||'all'); }catch(e){} },150);
  };
  if(el) el.addEventListener('click',e=>{ if(e.target===cl) return; openMsgFromBanner(); });
  if(cl) cl.addEventListener('click',e=>{ e.stopPropagation(); el.classList.add('hidden'); });
});
// Le push recu par le Service Worker est aussi relaye a l'app : banniere immediate en mode normal
if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message',e=>{
    const d=e.data;
    if(d&&d.type==='PUSH_RESUBSCRIBE'){ try{ subscribePush(); }catch(_){} return; }
    if(!d||d.type!=='sw-push') return;
    if(!alertsAllowed()) return; // v513 : deconnecte = aucune banniere/toast/son ni bip
    if(d.ts && (Date.now()-Number(d.ts))>5*60*1000) return; // push ancien recu en retard : ignore
    if(d.ts && Number(d.ts)<APP_BOOT_AT) return; // v387 definitif : tout push envoye AVANT l'ouverture de cette page est ignore (pas de rejeu a chaque ouverture)
    try{ loadMessagesServer(lastMsgT||0,lastMsgUpd||0); }catch(e){} // v494 : toujours charger le message recu
    window._lastPushAt=Date.now();
    try{ refreshPushDiagStatus(); }catch(e){}
    const title=String(d.title||'Nouveau message').replace(/^\s*[^A-Za-zÀ-ÿ0-9]*\s*/,'')||'Message';
    let key='all';
    try{
      const u=new URL(d.url||'',location.origin); const from=u.searchParams.get('from'), to=u.searchParams.get('to');
      if(from && (!to || to==='all' || to===state.myAccountId)){ const mm=MEMBERS.find(x=>x.serverId===from); if(mm&&mm.id!=='vous') key=(to&&to!=='all')?mm.id:'all'; }
    }catch(e){}
    window._lastPushBanner={sig:(title+'|'+(d.body||'')).toLowerCase(),t:Date.now()};
    messageBeep();
    showMsgBanner(title,d.body||'',key);
    toast(''+title, String(d.body||'').slice(0,90));
  });
}
const _recentSysNotifs={};
function showSysNotif(title, body, tag, url){
  try{
    if(!alertsAllowed()) return; // v513 : aucune notification hors session connectee
    if(document.visibilityState==='visible') return; // v391 : app affichee (carte visible) = aucune notification systeme/push
    if(!('Notification' in window) || Notification.permission!=='granted') return;
    const key=String(tag||(title+'|'+body));
    const now=Date.now();
    if(_recentSysNotifs[key] && now-_recentSysNotifs[key]<20000) return;
    _recentSysNotifs[key]=now;
    // v387 definitif : anti-doublon PERSISTANT (survit aux redemarrages, 10 min par cle)
    try{
      const seen=JSON.parse(localStorage.getItem('zely_sysnotif_seen')||'{}');
      if(seen[key] && now-seen[key]<600000) return;
      seen[key]=now;
      const ks=Object.keys(seen); if(ks.length>200) ks.slice(0,ks.length-200).forEach(k=>delete seen[k]);
      localStorage.setItem('zely_sysnotif_seen',JSON.stringify(seen));
    }catch(e){}
    const absIcon=new URL('/zely-icon-192.png',location.origin).href;
    const n=new Notification(title,{ body:body||'', tag:tag||('zely-'+Math.abs(key.split('').reduce((x,c)=>((x<<5)-x+c.charCodeAt(0))|0,0))), icon:absIcon, badge:absIcon, silent:false, vibrate:[200,100,200], data:{url:url||'/?view=alertes'} });
    n.onclick=()=>{ window.focus(); if(url&&url.includes('view=messages')){ switchView('messages'); } else if(typeof switchView==='function') switchView('alertes'); n.close(); };
  }catch(e){}
}
/* v394 definitif : l'icone circulaire bleue est une vraie image dans chaque bouton fermer (aucun CSS concurrent ne peut la masquer) */
function initCloseIcons(){
  document.querySelectorAll('.q-close,.sheet-close,.me-close,.zset-close,.geo-modal-x,.welcome-x,#btnCloseWindow,button.icon-btn[data-close]').forEach(b=>{
    b.innerHTML='<img class="close-blue-img" src="/close-blue.png?v=596" alt="" width="48" height="48">';
  });
}
try{ initCloseIcons(); }catch(e){}
document.addEventListener('DOMContentLoaded',()=>{ try{ initCloseIcons(); }catch(e){} });
async function enablePushFromGesture(){
  const btn=$('#btnSysNotif'), oldTxt=btn?btn.innerHTML:'';
  const setBtn=t=>{ if(btn){ btn.disabled=true; btn.textContent=t; } };
  const restore=()=>{ if(btn){ btn.disabled=false; btn.innerHTML=oldTxt; } };
  if(!('Notification' in window)){ updateSysNotifStatus(); toast('Notifications indisponibles','Ce navigateur ne prend pas en charge les notifications système.'); return false; }
  let p=Notification.permission;
  if(p==='default'){
    setBtn('⏳ Demande d’autorisation…');
    try{ p=await Notification.requestPermission(); }catch(e){ toast('Demande impossible', e.message||'Autorisez les notifications dans le navigateur.'); }
  }
  updateSysNotifStatus(); updateNotifPrompt();
  if(p!=='granted'){
    restore();
    const st=$('#sysNotifStatus'); if(st) st.textContent='Notifications bloquées — dans Chrome : icône cadenas à gauche de l’adresse → Autorisations → Notifications → Autoriser.';
    toast('Notifications bloquées', p==='denied'?'Ouvrez les paramètres du site (cadenas dans la barre d’adresse) → Notifications → Autoriser.':'Autorisation non accordée. Réessayez et choisissez « Autoriser ».');
    return false;
  }
  setBtn('⏳ Abonnement push…');
  const res=await subscribePush();
  if(!res||!res.ok){
    restore();
    toast('Abonnement push impossible', (res&&res.error&&res.error!=='permission')?res.error:'Vérifiez la connexion Internet puis réessayez.');
    return false;
  }
  setBtn('⏳ Notification de test…');
  try{
    const reg=await navigator.serviceWorker.ready;
    await reg.showNotification('Zely Live — notifications activées',{body:'Vous recevrez ici les messages et alertes de votre famille.',icon:'/zely-icon-192.png',badge:'/zely-icon-192.png',tag:'zely-test-'+Date.now(),vibrate:[250,120,250],renotify:true,silent:false,data:{url:'/'}});
  }catch(e){ toast('Affichage test impossible', e.message||'Notification refusée par le système.'); }
  try{ localStorage.removeItem('zely_notif_dismiss'); }catch(e){}
  restore();
  const st=$('#sysNotifStatus'); if(st) st.textContent='Notifications activées · Push : abonné — vous recevrez les messages et alertes.';
  toast('Notifications activées','Vous recevrez les messages et alertes sur ce téléphone.');
  return true;
}
function updateNotifPrompt(){
  const el=$('#notifPrompt'); if(!el) return;
  let dismissed=false; try{ dismissed=localStorage.getItem('zely_notif_dismiss')==='1'; }catch(e){}
  const need=('Notification' in window) && Notification.permission!=='granted' && !!authToken && !dismissed;
  el.classList.toggle('hidden',!need);
}
window._lastPushAt=0;
async function pushDiag(){
  const out={permission:('Notification' in window)?Notification.permission:'unsupported',sw:false,sub:false,controller:false,lastPush:window._lastPushAt||0};
  try{ out.controller=!!(navigator.serviceWorker&&navigator.serviceWorker.controller); }catch(e){}
  try{
    if('serviceWorker' in navigator){
      const regs=await navigator.serviceWorker.getRegistrations();
      out.sw=regs.length>0;
      if(regs.length){ const sub=await regs[0].pushManager.getSubscription(); out.sub=!!sub; }
    }
  }catch(e){}
  return out;
}
async function refreshPushDiagStatus(){
  const el=$('#sysNotifStatus'); if(!el) return;
  const d=await pushDiag();
  const st=$('#pushDiagStatus');
  if(st) st.textContent='Diagnostic : permission='+d.permission+' · Service Worker='+(d.sw?'oui':'non')+' · contrôleur='+(d.controller?'oui':'non')+' · abonnement push='+(d.sub?'oui':'NON')+' · dernier push reçu='+(d.lastPush?new Date(d.lastPush).toLocaleTimeString('fr-FR'):'jamais');
}
setInterval(()=>{ try{ updateNotifPrompt(); }catch(e){} },15000);
document.addEventListener('DOMContentLoaded',()=>{
  const el=$('#notifPrompt'), cl=$('#notifPromptClose');
  if(el) el.addEventListener('click',e=>{ if(e.target===cl) return; el.classList.add('hidden'); enablePushFromGesture(); });
  if(cl) cl.addEventListener('click',e=>{ e.stopPropagation(); el.classList.add('hidden'); try{ localStorage.setItem('zely_notif_dismiss','1'); }catch(_){} });
});
$('#btnSysNotif').onclick=()=>enablePushFromGesture();
$('#btnPushTest').onclick=async()=>{
  await enablePushFromGesture();
  showMsgBanner('Test bannière','Ceci est une bannière de test Zely Live');
  try{
    const r=await apiFetch('/api/push/test','POST',{});
    toast('Test push', 'Envoyé à '+r.sent+' appareil(s) · '+(r.results||[]).join(', '));
  }catch(e){ toast('Test push', e.message||'Échec de l’envoi push.'); }
};
// Android : demande l'autorisation au premier toucher dans l'app (geste utilisateur obligatoire)
let _notifFirstTouch=false;
document.addEventListener('pointerdown',()=>{
  if(_notifFirstTouch) return;
  if(!authToken) return;
  if(!('Notification' in window)) return;
  _notifFirstTouch=true;
  if(Notification.permission==='default'){ enablePushFromGesture(); }
},{capture:true,passive:true});
function checkPlaces(){
  MEMBERS.forEach(m=>{
    if(m.offline) return;
    places.filter(p=>p.enabled).forEach(p=>{
      const key=`${m.id}:${p.id}`;
      const dist=haversine(m.pos,p);
      if(m.geoAccuracy!=null&&m.geoAccuracy>p.radius) return; // trop imprécis : pas d'alerte
      const insideRaw = dist <= p.radius;
      { // Cases indépendantes : lieu choisi (par lieu) OU rattachement classique (permanent)
        const byPlace=m.controlPlace===true||m.controlMode==='place'||m.controlMode==='both';
        const perm=m.controlPermanent!==false&&m.controlMode!=='place';
        const viaPlace=byPlace&&(m.controlPlaceIds||[]).includes(p.id);
        const viaPerm=perm&&!(p.memberIds&&!p.memberIds.includes(m.id));
        if(!viaPlace&&!viaPerm){ insidePlace[key]=insideRaw; return; }
      }
      const was = insidePlace[key];
      if(was===undefined){ insidePlace[key]=insideRaw; return; }
      const inside = was ? dist<=p.radius*1.15 : dist<=p.radius*0.85; // hystérésis anti-clignotement
      if(inside && !was){
        insidePlace[key]=true;
        const label = m.id==='vous' ? 'Vous êtes arrivé' : `${m.fn} est arrivé`;
        if(p.arrive && state.settings.arriveAlerts){ addAlert('place', `${label} à ${p.name}`, `${m.fn} · à ${fmtDist(dist)} du lieu · ${addrFor(m.pos.lat,m.pos.lng)} · ${nowLabel()}`); toast(`${label} à ${p.name}`, `${p.name} · à ${fmtDist(dist)} du lieu`,'place'); beep(990); }
      } else if(!inside && was){
        insidePlace[key]=false;
        const label = m.id==='vous' ? 'Vous avez quitté' : `${m.fn} a quitté`;
        if(p.leave && state.settings.leaveAlerts){ addAlert('leave', `${label} ${p.name}`, `${m.fn} · quitté à ${nowLabel()} · à ${fmtDist(dist)} du lieu (rayon ${fmtRadius(p.radius)})`); toast(`${label} ${p.name}`, `${p.name} · quitté à ${nowLabel()} · à ${fmtDist(dist)} du lieu`,'place'); beep(740); }
      }
    });
  });
}
function checkBattery(){
  if(!state.settings.battery) return;
  MEMBERS.forEach(m=>{
    if(m.battery!=null && m.battery<=20 && !lowBattSent[m.id]){
      lowBattSent[m.id]=true;
      // Pendant les 30 premieres secondes, une batterie deja faible vient d'une ancienne alerte :
      // on la marque comme traitee sans renvoyer de notification a chaque ouverture.
      if(Date.now()-APP_BOOT_AT>30000){
        addAlert('battery', `Batterie faible : ${m.fn} (${m.battery}%)`, `Pensez à prévenir ${m.fn} avant qu’il ne s’éteigne.`);
        toast(`Batterie faible`, `${m.fn} est à ${m.battery}%`);
      }
    }
    if(m.battery!=null && m.battery>25) lowBattSent[m.id]=false;
  });
}
/* Téléphone éteint / hors ligne : position figée, alertes suspendues pour ce membre */
function setOffline(m, off, reason){
  if(!!m.offline === !!off) return;
  m.offline=off;
  if(off){
    m.speed=0; m.offlineSec=0; m.offlineSince=Date.now();
    const who = m.id==='vous' ? 'Votre téléphone est éteint' : `Téléphone éteint : ${m.fn}`;
    if(state.settings.phoneOffAlerts){
      addAlert('phoneoff', who, `Dernière position connue : ${addrFor(m.pos.lat,m.pos.lng)} · ${nowLabel()}${reason?' · '+reason:''}. Aucune position reçue tant qu'il est éteint.`);
      toast('Téléphone éteint', `${m.fn} ne transmet plus sa position`, 'sos');
      beep(520);
    }
  } else {
    m.offlineSec=0; m.updatedAt=Date.now();
    if(m.battery<15) m.battery=15;
    if(state.settings.phoneOffAlerts){
      addAlert('phoneon', `${m.fn} est de nouveau joignable`, `Téléphone rallumé · ${addrFor(m.pos.lat,m.pos.lng)} · ${nowLabel()}`);
      toast('Téléphone rallumé', `${m.fn} transmet à nouveau sa position`, 'place');
      beep(1180);
    }
  }
  if(markers[m.id]) markers[m.id].setIcon(pinIcon(m));
  renderMembers(); renderRail();
  if(state.selected===m.id) updateSheet();
}
// Lieu « Maison » : comparaison insensible a la casse/espaces (ex. « maison »)
const PLACE_RADIUS_DEFAULT=20, PLACE_RADIUS_MIN=10, PLACE_RADIUS_MAX=500;
function isHomePlace(p){ return !!p && normalizePlaceName(p.name)==='maison'; }
function placeRadiusMeters(p){
  const v = p && p.radius!=null ? +p.radius : NaN;
  if(!Number.isFinite(v) || v<=0) return PLACE_RADIUS_DEFAULT;
  return Math.max(PLACE_RADIUS_MIN,Math.min(PLACE_RADIUS_MAX,v));
}
// Les anciens lieux (1000 m, 200 m, 0 m...) sont reduits une fois a 20 m (petit cercle autour du lieu)
function normalizePlaceName(n){ return String(n||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,''); }
// Supprime les doublons de lieux portant le meme nom (ex. « Maison » et « maison »)
function dedupePlaces(){
  const score=p=>(p&&(p.icon==='\u2302'||p.icon==='home'||p.icon==='\uD83C\uDFE0'?1000:0))+((p&&Array.isArray(p.memberIds)?p.memberIds.length:0)*10)+(p&&p.enabled!==false?1:0)+(p&&Number.isFinite(+p.radius)?Math.min(100,+p.radius)/1000:0);
  const best=new Map();
  places.forEach(p=>{ const k=normalizePlaceName(p&&p.name); if(!k) return; const b=best.get(k); if(!b||score(p)>score(b)||(score(p)===score(b)&&String(p.id)>String(b.id))) best.set(k,p); });
  const out=[]; const used=new Set();
  places.forEach(p=>{ const k=normalizePlaceName(p&&p.name); if(!k){ out.push(p); return; } if(best.get(k)===p&&!used.has(k)){ used.add(k); out.push(p); } });
  let changed=out.length!==places.length;
  // v422 : un seul lieu par endroit — deux lieux a moins de 60 m (ex. « Maison » et « lwalida ») fusionnent en un seul.
  const clusters=[];
  out.forEach(p=>{
    const ok=p&&Number.isFinite(+p.lat)&&Number.isFinite(+p.lng);
    if(!ok){ clusters.push({keep:p,members:new Set((p&&Array.isArray(p.memberIds))?p.memberIds:[])}); return; }
    const near=clusters.find(cl=>cl.keep&&Number.isFinite(+cl.keep.lat)&&Number.isFinite(+cl.keep.lng)&&haversine({lat:+p.lat,lng:+p.lng},{lat:+cl.keep.lat,lng:+cl.keep.lng})<=60);
    if(!near){ clusters.push({keep:p,members:new Set(Array.isArray(p.memberIds)?p.memberIds:[])}); return; }
    changed=true;
    (Array.isArray(p.memberIds)?p.memberIds:[]).forEach(id=>near.members.add(id));
    if(score(p)>score(near.keep)){
      if(near.keep&&Array.isArray(near.keep.memberIds)) near.keep.memberIds.forEach(id=>near.members.add(id));
      near.keep=p;
    }
  });
  if(clusters.length!==out.length){
    places=clusters.map(cl=>{
      const p=cl.keep;
      if(p&&Array.isArray(p.memberIds)&&cl.members.size) p.memberIds=[...new Set([...p.memberIds,...cl.members])];
      return p;
    });
    changed=true;
  }
  return changed;
}
function shrinkPlaceRadii(){
  let changed=false;
  places.forEach(p=>{ if(p && p.radius!=null){ const r=+p.radius; if(!Number.isFinite(r) || r<=0){ p.radius=PLACE_RADIUS_DEFAULT; changed=true; } } }); // rayon valide choisi (ex. 50 m) jamais ecrase
  return changed;
}
{ let fixed=dedupePlaces(); if(shrinkPlaceRadii()) fixed=true; if(fixed){ try{ localStorage.setItem('zely_places',JSON.stringify(places)); }catch(e){} } }
function homeCenter(){
  const p=places.find(isHomePlace);
  return p?{lat:p.lat,lng:p.lng,name:p.name}:{lat:POIS.maison.lat,lng:POIS.maison.lng,name:'Maison'};
}
// Famille visuel d'une personne (soi ou membre) : 30 m par defaut, reglable par l'utilisateur (Reqlages, 10 a 100 m, memorise sur SON telephone).
const LS_PERSON_CIRCLE='zely_person_circle_m';
function personCircleRadiusM(){
  let v=30; try{ const n=parseInt(localStorage.getItem(LS_PERSON_CIRCLE)||'',10); if(Number.isFinite(n)) v=n; }catch(e){}
  return Math.max(10,Math.min(100,v));
}
function initPersonCircleSetting(){
  const rg=document.getElementById('personCircleRange'); const vl=document.getElementById('personCircleVal');
  if(!rg) return;
  const cur=personCircleRadiusM(); rg.value=cur; if(vl) vl.textContent=cur+' m';
  if(!rg._bound){ rg._bound=true;
    rg.addEventListener('input',()=>{
      const v=Math.max(10,Math.min(100,Math.round(+rg.value||30)));
      try{ localStorage.setItem(LS_PERSON_CIRCLE,String(v)); }catch(e){}
      if(vl) vl.textContent=v+' m';
      try{ syncMarkers(); }catch(e){}
      try{ if(typeof geoCircle!=='undefined'&&geoCircle){ map.removeLayer(geoCircle); geoCircle=null; } }catch(e){}
    });
  }
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',initPersonCircleSetting); else initPersonCircleSetting();
let perimeterCircle=null; const perimeterInside={};
function perimeterLim(){
  const hp=places.find(isHomePlace);
  return hp?placeRadiusMeters(hp):state.settings.perimeterKm*1000;
}
function drawPerimeter(){
  if(perimeterCircle){ map.removeLayer(perimeterCircle); perimeterCircle=null; }
  // Maison : un seul famille (celui du lieu, au rayon choisi) — pas de second famille par-dessus
  if(places.find(isHomePlace)) return;
  if(!state.settings.perimeterAlerts) return;
  const c=homeCenter(), lim=state.settings.perimeterKm*1000;
  perimeterCircle=L.circle([c.lat,c.lng],{radius:lim,color:'#f59e0b',weight:1,dashArray:'5 7',fillColor:'#f59e0b',fillOpacity:.03})
    .addTo(map).bindPopup(`<b>Alerte de départ · ${c.name}</b><br>${fmtDist(lim)} maximum<br>Alerte si un proche sort de cette zone`);
}
function checkPerimeter(){
  if(!state.settings.perimeterAlerts) return;
  const c=homeCenter(), lim=perimeterLim();
  MEMBERS.forEach(m=>{
    if(m.offline) return;
    const hp=places.find(isHomePlace);
    if(hp && hp.memberIds && !hp.memberIds.includes(m.id)){ perimeterInside[m.id]=haversine(m.pos,c)<=lim; return; }
    const d=haversine(m.pos,c), inside=d<=lim, was=perimeterInside[m.id];
    if(was===undefined){ perimeterInside[m.id]=inside; return; }
    if(inside===was) return;
    perimeterInside[m.id]=inside;
    if(!inside){
      addAlert('perimeter', `${m.fn} est sorti de la zone d’alerte`, `À ${fmtDist(d)} de ${c.name} — limite choisie : ${fmtDist(lim)} · ${nowLabel()}`);
      toast('Alerte de départ', `${m.fn} · ${fmtDist(d)} de ${c.name}`, 'sos'); beep(620);
    } else {
      addAlert('perimeter', `${m.fn} est de retour dans la zone`, `${c.name} · ${fmtDist(d)} de ${c.name} (limite ${fmtDist(lim)}) · ${nowLabel()}`);
      toast('De retour dans la zone', `${m.fn} · ${c.name}`, 'place'); beep(990);
    }
  });
}
function checkDrivingEvents(m){
  if(!m||m.offline||m.posUnknown||!m.pos||!state.settings.driving) return;
  if(!driverStats[m.id]){
    if((m.speed||0)<20) return;
    driverStats[m.id]={dist:0,top:0,brakes:0,accel:0,phone:0};
  }
  const st=driverStats[m.id];
  if(st.phone==null) st.phone=0;
  const now=Date.now();
  if(st._prevPos) st.dist=(st.dist||0)+haversine(st._prevPos,m.pos)/1000;
  const spd=m.speed||0;
  st.top=Math.max(st.top||0,Math.round(spd));
  const prevSpeed=st._prevSpeed;
  if(prevSpeed!=null&&!m.paused){
    if(prevSpeed-spd>=30&&spd>=10&&!(st._cdBrake&&now-st._cdBrake<60000)){
      st.brakes=(st.brakes||0)+1; st._cdBrake=now;
      addAlert('drive', `Freinage brusque de ${m.fn}`, `Vitesse avant freinage : ~${Math.round(prevSpeed)} km/h · ${nowLabel()}`);
      toast('Freinage brusque', `${m.fn} · route détectée`);
    }
    if(spd-prevSpeed>=30&&!(st._cdAccel&&now-st._cdAccel<60000)){
      st.accel=(st.accel||0)+1; st._cdAccel=now;
      addAlert('drive', `Accélération rapide de ${m.fn}`, `Vitesse atteinte : ~${Math.round(spd)} km/h · ${nowLabel()}`);
    }
  }
  st._prevSpeed=spd; st._prevPos={lat:m.pos.lat,lng:m.pos.lng};
}

/* ---------------- Rendu : membres ---------------- */
function addrOf(m){
  if(m.posUnknown) return 'Position inconnue';
  if(m.real){
    if(m.realAddr) return m.realAddr;
    // Pas d'adresse connue : nom du lieu le plus proche plutot que des coordonnees brutes.
    const near=m.pos?nearestPlaceName(m.pos.lat,m.pos.lng):null;
    return near?('Près de '+near.name):'Localisation indisponible';
  }
  return addrFor(m.pos.lat,m.pos.lng);
}
function posAgeMin(m){ return (m&&m.updatedAt)?Math.max(0,(Date.now()-m.updatedAt)/60000):null; }
function posAgeText(m){
  if(!m||m.posUnknown) return 'position inconnue';
  if(!m.real) return 'position déclarée (sans GPS)';
  const age=posAgeMin(m);
  if(age==null||age<2) return 'Sur place : à l’instant';
  if(age<60) return 'Sur place : '+Math.round(age)+' min';
  const h=Math.round(age/60*10)/10;
  return 'Sur place : '+String(h).replace('.',',')+' h';
}
function areaText(m){
  if(!m) return '';
  if(m.hiddenFromMe) return 'Masqué sur la carte';
  if(m.posUnknown||!m.pos) return 'Position inconnue';
  if(m.real && m.realAddr) return shortArea(m.realAddr);
  const near=nearestPlaceName(m.pos.lat,m.pos.lng);
  if(near) return near.name;
  return shortArea(addrOf(m)) || 'Position indisponible';
}
function statusText(m){ return areaText(m); }
function battTxt(m){ return (m.battery==null||m.battery===undefined)?'n.d.':(m.battery+'%'); }
function battBarHtml(m){
  if(m.battery==null||m.battery===undefined) return '<span class="batt-bar unknown"><i style="width:100%"></i></span>';
  return `<span class="batt-bar"><i class="${battClass(m.battery)}" style="width:${m.battery}%"></i></span>`;
}
function battClass(b){ return b<=20?'low':(b<=45?'mid':''); }
function inCircle(m){ return m.circle.includes(state.circle); }

function renderMembers(){
  const q = (($('#searchInput')||{}).value||'').toLowerCase().trim();
  const list = $('#memberList'); list.innerHTML='';
  let visible=0;
  MEMBERS.forEach(m=>{
    if(!inCircle(m)) return;
    visible++;
    const isDriving = !m.paused && m.speed>=40;
    const dotCls = m.offline ? 'off' : (m.paused ? 'still' : (isDriving?'driving':''));
    const btn=document.createElement('button');
    btn.className='member-card'+(state.selected===m.id?' selected':'')+((q && !m.name.toLowerCase().includes(q))?' filtered-out':'');
    btn.innerHTML=`
      <div class="m-avatar" style="--c:${m.color}">${avatarInner(m)}<span class="dot ${dotCls}"></span></div>
      <div class="m-main">
        <div class="m-name">${m.name} <span class="m-rel">${m.rel}</span></div>
        <div class="m-status ${isDriving?'driving':''} ${m.offline?'offline':''}">${statusText(m)}</div>
      </div>
      <div class="m-meta">
        <span>${m.posUnknown||!m.pos?'position inconnue':fmtDist(displayDist(m,MEMBERS[0])||0)+' de vous'}</span>
        <span>${battTxt(m)}</span>
        ${battBarHtml(m)}
      </div>`;
    btn.onclick=()=>selectMember(m.id,true);
    list.appendChild(btn);
  });
  $('#memberCount').textContent=visible;
  // objets
  const ol=$('#objectList'); ol.innerHTML='';
  OBJECTS.forEach(o=>{
    const d=document.createElement('button'); d.className='member-card';
    const batt=(o.battery==null||o.battery===undefined)?null:o.battery;
    const ageTxt=o.updatedAt?(' · il y a '+Math.max(0,Math.round((Date.now()-o.updatedAt)/60000))+' min'):'';
    d.innerHTML=`<div class="m-avatar" style="--c:${o.color};font-size:22px">${uiIcon('tag')}</div>
      <div class="m-main"><div class="m-name">${escHtml(o.name)}</div><div class="m-status">${escHtml(o.kind)} · ${o.serverTracker?(o.hasPos?('vu '+addrFor(o.pos.lat,o.pos.lng)+ageTxt):'aucune position pour le moment'):addrFor(o.pos.lat,o.pos.lng)}</div></div>
      <div class="m-meta">${batt==null?'<span>batterie n.d.</span>':`<span class="batt-bar"><i class="${battClass(batt)}" style="width:${batt}%"></i></span><span>${batt}%</span>`}</div>`;
    d.onclick=()=>{ if(!o.hasPos && o.serverTracker){ toast(o.name,'Aucune position reçue pour le moment.'); return; } map.flyTo([o.pos.lat,o.pos.lng],15); toast(o.name, addrFor(o.pos.lat,o.pos.lng)+(batt==null?'':' · batterie '+batt+'%')); };
    ol.appendChild(d);
  });
  const ob=$('#objectsBlock'); if(ob) ob.classList.toggle('hidden', !OBJECTS.length && !isParentLike());
  const addTrk=$('#btnAddTracker'); if(addTrk) addTrk.classList.toggle('hidden', !isParentLike());
}
function renderRail(){
  const rail=$('#avatarRail');
  const keepLoc=document.getElementById('btnLocateMe');
  if(keepLoc && keepLoc.parentElement===rail) rail.removeChild(keepLoc);
  rail.innerHTML='';
  MEMBERS.filter(m=>inCircle(m)&&!m.hiddenFromMe).forEach(m=>{
    const b=document.createElement('button'); const _on=memberIsOnline(m); b.className='rail-btn'+(m.posUnknown?' unknown':'')+(_on?' is-online':''); b.style.setProperty('--c',m.color);
    const _bat=(m.battery==null||m.battery===undefined||isNaN(parseFloat(m.battery)))?null:Math.max(0,Math.min(100,parseFloat(m.battery)));
    const _batHtml=_bat==null?'':`<span class="rb-batt${_bat<=20?' low':''}">${Math.round(_bat)}%</span>`; // v451 : batterie (%xx) seulement sur la colonne d'avatars laterale
    b.title=m.name+(m.posUnknown?' · position inconnue':''); b.innerHTML=avatarInner(m)+_batHtml;
    if(_on){ const _dot=document.createElement('span'); _dot.className='online-dot'; _dot.setAttribute('aria-hidden','true'); b.appendChild(_dot); }
    b.onclick=()=>railSelectMember(m.id); rail.appendChild(b);
  });
  // Bouton « Ma position » : cercle bleu dans la même colonne que les photos de la famille
  if(keepLoc){ keepLoc.classList.add('rail-locate'); rail.appendChild(keepLoc); }
}
function escHtml(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
/* Icônes minimalistes des lieux (maison / éducation / business), style « Menu de navigation minimaliste » */
const PLACE_ICON_NAMES={
  home:'home', school:'school', work:'work', flag:'flag', pin:'pin', heart:'heart',
  maison:'home', ecole:'school', travail:'work', parc:'flag', gare:'pin', mamie:'heart', autre:'pin',
  '\u2302':'home', '\u25CE':'pin', '\u2661':'heart',
  '\uD83C\uDFE0':'home', '\uD83C\uDFEB':'school', '\uD83D\uDCBC':'work', '\uD83D\uDCCD':'pin',
  '\uD83C\uDF33':'flag', '\uD83D\uDE89':'pin'
};
function placeIconName(icon){ return PLACE_ICON_NAMES[icon]||'pin'; }
function placeIconSvg(icon){ return uiIcon(placeIconName(icon)); }
function renderPlaces(){
  const wrap=$('#placeList'); wrap.innerHTML='';
  const parent=isParentLike();
  const addPlaceBtn=$('#btnAddPlace'); if(addPlaceBtn) addPlaceBtn.classList.toggle('hidden',!parent);
  places.forEach(p=>{
    const card=document.createElement('div'); card.className='place-card';
    card.innerHTML=`
      <div class="place-card-head" style="display:flex;align-items:center;gap:10px">
        <span class="place-ic">${placeIconSvg(p.icon)}</span>
        <span class="place-sep"></span>
        <h4 style="flex:1;margin:0" title="${escHtml(p.name)}">${p.name}</h4>
        ${parent?`<button class="icon-btn place-edit" data-act="edit" title="Modifier le lieu" aria-label="Modifier le lieu">${uiIcon('edit')}</button>
        <label class="switch" title="Activer les alertes"><input type="checkbox" ${p.enabled?'checked':''}><span class="track"></span></label>`:''}
      </div>
      <div class="place-card-actions">
        <button type="button" class="place-nav-btn" data-act="nav" title="Naviguer vers ce lieu" aria-label="Naviguer vers ce lieu">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.7 2.3a1 1 0 0 0-1.05-.22l-18 7a1 1 0 0 0 .04 1.88l7.1 2.25 2.25 7.1a1 1 0 0 0 1.88.04l7-18a1 1 0 0 0-.22-1.05ZM10.2 11.8 5.6 10.34 17.7 5.6 12.96 17.7Z" fill="currentColor"/></svg>
          <span>Naviguer</span>
        </button>
      </div>`;
    const swInp=card.querySelector('.switch input');
    if(swInp) swInp.onchange=e=>{ p.enabled=e.target.checked; savePlaces(); toast(p.name, p.enabled?'Alertes activées':'Alertes désactivées'); };
    const editBtn=card.querySelector('[data-act=edit]');
    if(editBtn) editBtn.onclick=e=>{ e.stopPropagation(); openPlaceMembersModal(p); };
    const navBtn=card.querySelector('[data-act=nav]');
    if(navBtn) navBtn.onclick=e=>{ e.stopPropagation(); showRouteToPlace(p); };
    // Bande cliquable : un toucher centre la carte sur le lieu
    card.style.cursor='pointer'; card.title='Toucher pour voir ce lieu sur la carte';
    card.onclick=e=>{
      if(e.target.closest('button,input,label')) return;
      map.flyTo([p.lat,p.lng],15);
      setTimeout(()=>{ openPlaceBubble(p); },700);
    };
    wrap.appendChild(card);
  });
}
function savePlaces(){ try{ localStorage.setItem('zely_places', JSON.stringify(places)); }catch(e){} if(authToken) apiFetch('/api/places','POST',{places}).catch(()=>{}); }
function drawPlaces(){
  dedupePlaces(); // v368 : jamais deux lieux du même nom à l'écran, même si la liste locale est ancienne
  Object.values(placeLayers).forEach(l=>map.removeLayer(l)); for(const k in placeLayers) delete placeLayers[k];
  for(const k in placeMarkers) delete placeMarkers[k];
  places.forEach(p=>{
    // Le famille reflete exactement la valeur du curseur (0 m = aucun famille visible)
    const rad=placeRadiusMeters(p);
    const layers=[];
    if(rad>0){
      const c=L.circle([p.lat,p.lng],{radius:rad,color:'#0aa877',weight:1,fillColor:'#2ee6a8',fillOpacity:.035,interactive:false});
      layers.push(c);
    }
    const mk=L.marker([p.lat,p.lng],{icon:L.divIcon({className:'',iconSize:[34,34],iconAnchor:[17,17],
      html:`<div class="place-wrap"><div class="place-marker"><i>${placeIconSvg(p.icon)}</i></div><div class="place-label">${escHtml(p.name)}</div></div>`})});
    mk.on('click',()=>{ if(state.histMode){ histTogglePlaceFilter(p); } else { openPlaceBubble(p); } });
    layers.push(mk);
    // v368 racine du bug : le GROUPE est ajoute a la carte (pas chaque calque) — retirer le groupe retire vraiment tout.
    placeLayers[p.id]=L.layerGroup(layers).addTo(map); placeMarkers[p.id]=mk;
  });
  cleanupDuplicateCircles(); // v368
}
function openAlert(a){
  if(!a) return;
  const member=a.accountId?MEMBERS.find(m=>m.serverId===a.accountId):null;
  if(a.type==='msg'){
    switchView('messages');
    if(member&&member.id!=='vous') openChatWith(member.id); else openChatWith('all');
    return;
  }
  switchView('accueil');
  if(member){ selectMember(member.id,true); }
}
async function reactToAlert(a, btn){
  if(!a) return;
  const next=!a.reacted;
  a.reacted=next;
  const paint=()=>{ if(!btn) return; btn.classList.toggle('on',!!a.reacted); const sp=btn.querySelector('span'); if(sp) sp.textContent=a.reacted?'Réagi':'Réagir'; };
  paint();
  try{
    if(a._sid && authToken){
      const r=await apiFetch('/api/alerts/'+encodeURIComponent(a._sid)+'/react','POST',{reaction:'\u2764\uFE0F'});
      if(r&&r.reactions){ a.reactions=r.reactions; a.reacted=!!r.reactions[state.myAccountId||'']; paint(); }
    }
  }catch(err){
    a.reacted=!next; paint();
    try{ toast('Réaction non envoyée', (err&&err.message)||'Vérifiez la connexion.'); }catch(_){}
  }
}
function renderAlerts(){
  const wrap=$('#alertList');
  try{ renderToday(); }catch(e){}
  const visibleAlerts=state.alerts.filter(a=>a.type!=='sos');
  if(!visibleAlerts.length){ wrap.innerHTML='<p class="hint">Aucune alerte pour le moment. Les arrivées, départs, batteries faibles et événements de conduite apparaîtront ici.</p>'; return; }
  wrap.innerHTML='';
  visibleAlerts.slice(0,40).forEach((a,i)=>{
    const ic = a.type==='msg'?'chat':a.type==='battery'?'battery':a.type==='drive'?'car':a.type==='perimeter'?'warning':a.type==='phoneoff'?'phone-off':a.type==='phoneon'?'signal':a.type==='leave'?'logout':'pin';
    const d=document.createElement('div'); d.className='alert-item alert-open '+(a.type==='battery'?'battery':a.type==='drive'?'drive':a.type==='perimeter'?'perimeter':a.type==='phoneoff'?'phoneoff':a.type==='phoneon'?'phoneon':'');
    d.setAttribute('role','button'); d.setAttribute('tabindex','0');
    d.title='Ouvrir';
    const when=(a.time instanceof Date)?a.time:new Date(a.time||Date.now());
    d.innerHTML=`<div class="alert-ic">${uiIcon(ic)}</div><div style="flex:1"><strong>${escHtml(cleanUiText(a.title))}</strong><p>${escHtml(cleanUiText(a.body))}</p><time>${when.toLocaleString('fr-FR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</time>
      <br><button class="react-btn ${a.reacted?'on':''}">${uiIcon('heart')}<span>${a.reacted?'Réagi':'Réagir'}</span></button></div>`;
    const rb=d.querySelector('.react-btn');
    if(rb){
      if(a.type==='reaction'){ rb.remove(); }
      else rb.onclick=e=>{ e.stopPropagation(); reactToAlert(a,rb); };
    }
    d.onclick=()=>openAlert(a);
    d.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openAlert(a); } };
    wrap.appendChild(d);
  });
}
function scoreOf(st){ return Math.max(28, Math.min(100, 100 - st.brakes*6 - st.accel*5 - st.phone*9 - Math.max(0,st.top-90)*0.4)); }
function renderDrivers(){
  const wrap=$('#driverList'); if(!wrap) return; wrap.innerHTML='';
  const ids = Object.keys(driverStats).filter(id=>MEMBERS.find(m=>m.id===id && inCircle(m)));
  if(!ids.length){ wrap.innerHTML='<p class="hint">Aucun conducteur dans votre famille.</p>'; return; }
  ids.forEach(id=>{
    const m=MEMBERS.find(x=>x.id===id), st=driverStats[id], sc=Math.round(scoreOf(st));
    const color = sc>=85?'#16a34a':sc>=65?'#f59e0b':'#dc2626';
    const d=document.createElement('div'); d.className='driver-card';
    d.innerHTML=`
      <div class="driver-head">
        <div class="m-avatar" style="--c:${m.color}">${avatarInner(m)}</div>
        <div style="flex:1"><strong>${m.name}</strong><div class="m-status">${m.paused?'À l’arrêt':('En conduite · '+Math.round(m.speed)+' km/h')}</div></div>
        <div class="score-ring" style="--p:${sc};--sc:${color}"><span>${sc}</span></div>
      </div>
      <div class="driver-stats">
        <div><b>${Math.round(st.dist)} km</b><span>parcourus</span></div>
        <div><b>${st.top} km/h</b><span>vitesse max</span></div>
        <div><b>${st.brakes}</b><span>freinages brusques</span></div>
        <div><b>${st.phone}</b><span>téléphone au volant</span></div>
      </div>`;
    wrap.appendChild(d);
  });
}

/* ---------------- Fiche membre ---------------- */
function memberTodaySteps(m){
  if(!m||!m.pos) return null;
  const dayKey=histDayKey(new Date());
  const hist=Array.isArray(m.history)?m.history:[];
  const seen=new Set();
  const pts=hist.filter(h=>{
    const d=new Date(h.t); if(histDayKey(d)!==dayKey) return false;
    const t=d.getTime(); if(seen.has(t)) return false; seen.add(t); return true;
  }).sort((a,b)=>new Date(a.t).getTime()-new Date(b.t).getTime());
  let walk=0;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1], b=pts[i];
    const d=haversine(a,b);
    const dt=(new Date(b.t).getTime()-new Date(a.t).getTime())/1000;
    if(dt<=0) continue;
    if(d>300 && d/dt>70) continue;
    if(d>=200) continue;
    const v=d/dt;
    if(v>=0.3 && v<=3) walk+=d;
  }
  const stride=(m.age!=null&&m.age<12)?0.5:0.75;
  return Math.round(walk/stride);
}
let sheetAutoTimer=null;
function selectMember(id, fly=false, autoHideMs=0){
  state.selected=id; state.focusId=id;
  const m=MEMBERS.find(x=>x.id===id); if(!m) return;
  if(fly){
    // Clic sur la photo/ligne d'un membre : fermer le panneau (carte plein ecran) et afficher la fiche centrée sur lui
    try{ switchView('accueil',{clean:true}); }catch(e){}
    try{ hideQuickMember(); }catch(e){}
    setTimeout(()=>{ try{ map.invalidateSize(); }catch(e){} },80);
  }
  renderMembers();
  const sheet=$('#memberSheet'); sheet.classList.remove('hidden');
  if(sheetAutoTimer){ clearTimeout(sheetAutoTimer); sheetAutoTimer=null; }
  if(autoHideMs>0){
    sheetAutoTimer=setTimeout(()=>{
      const sh=$('#memberSheet');
      if(sh && state.selected===id){ sh.classList.add('hidden'); try{ renderMembers(); }catch(e){} }
      sheetAutoTimer=null;
    }, autoHideMs);
  }
  $('#sheetAvatar').innerHTML=avatarInner(m); $('#sheetAvatar').style.setProperty('--c',m.color);
  // v442 : la fiche affiche seulement le nom du membre (le lien de parente reste dans Modifier un membre)
  $('#sheetName').textContent=(m.name||m.fn||'Membre');
  updateSheet();
  if(fly && m.pos){
    const zoom=Math.max(map.getZoom(),14);
    if(window.innerWidth<900){
      // Telephone : la fiche est posee en bas ; on remonte le membre dans la partie visible de la carte
      const size=map.getSize(), mr=map.getContainer().getBoundingClientRect(), sr=sheet.getBoundingClientRect();
      const desiredY=Math.max(72, Math.min(size.y-80, sr.top-mr.top-86));
      const sy=size.y/2-desiredY;
      const pt=map.project([m.pos.lat,m.pos.lng], zoom);
      map.flyTo(map.unproject(pt.add([0,sy]), zoom), zoom, {duration:.55});
    } else {
      map.flyTo([m.pos.lat,m.pos.lng], zoom, {duration:.8});
    }
  }
  if(routeLine){ map.removeLayer(routeLine); routeLine=null; }
}
function fmtDwellMins(mins){
  if(mins<1) return "à l'instant";
  if(mins<60) return mins+'min';
  const h=Math.floor(mins/60), r=mins%60;
  if(h<24) return h+'h '+String(r).padStart(2,'0')+'min';
  const d=Math.floor(h/24), rh=h%24;
  return d+' j '+rh+'h'+(r?' '+String(r).padStart(2,'0')+'min':'');
}
function sheetStillText(m){
  if(!m||m.posUnknown||!m.pos) return '-';
  const now=Date.now();
  const spd=+m.speed||0;
  const hist=Array.isArray(m.history)?m.history:[];
  if(spd>=5) return 'En déplacement';
  // v478/v480 : sur un lieu enregistre, la duree vient de l'historique serveur (7 jours) :
  // elle reste juste meme si l'application vient d'etre ouverte (ex. Maison depuis hier).
  // Le serveur ne renseigne placeSince que si la position actuelle est bien sur le lieu.
  const psince=+m.placeSince;
  if(Number.isFinite(psince) && psince>0 && psince<=now+60000){
    return fmtDwellMins(Math.max(0,Math.floor((now-psince)/60000)));
  }
  for(let i=hist.length-1;i>=0;i--){
    const h=hist[i]; if(!h||h.lat==null) continue;
    const t=new Date(h.t).getTime();
    if(!Number.isFinite(t)) continue;
    if(now-t>180000) break;
    if(haversine(h,m.pos)>150) return 'En déplacement';
  }
  let since=null;
  const TH=100;
  for(let i=hist.length-1;i>=0;i--){
    const h=hist[i]; if(!h||h.lat==null) continue;
    const t=new Date(h.t).getTime();
    if(!Number.isFinite(t)||t>now+60000) continue;
    if(haversine(h,m.pos)<=TH){ since=t; }
    else break;
  }
  if(since==null){
    const u=+m.updatedAt||0;
    since=(u>0&&u<=now+60000)?u:now;
  }
  return fmtDwellMins(Math.max(0,Math.floor((now-since)/60000)));
}
function sheetStillLabel(m){
  if(!m||m.posUnknown||!m.pos) return '-';
  const st=sheetStillText(m);
  if(st==='-'||st==='En déplacement') return st;
  return 'Sur place : '+st;
}
function updateSheet(){
  const m=MEMBERS.find(x=>x.id===state.selected); if(!m) return;
  $('#sheetStatus').textContent=areaText(m);
  const _tmpEl=$('#sheetTemp');
  if(_tmpEl){
    _tmpEl.classList.add('hidden'); _tmpEl.textContent='';
    if(m.pos && !m.posUnknown && !m.offline){
      const _mid=m.id;
      weatherFor(m).then(w=>{
        if(w && state.selected===_mid){ _tmpEl.textContent=Math.round(w.t)+'°C'; _tmpEl.classList.remove('hidden'); }
      });
    }
  }
  const _sheetAv=$('#sheetAvatar'); const _sheetOn=memberIsOnline(m);
  if(_sheetAv) _sheetAv.classList.toggle('is-online',_sheetOn);
  const _sheetDot=$('#sheetAvDot'); if(_sheetDot) _sheetDot.classList.toggle('hidden',!_sheetOn);
  const avBatt=$('#sheetAvBatt');
  if(avBatt){
    const na=(m.battery==null||m.battery===undefined);
    avBatt.textContent=na?'n.d.':m.battery+'%';
    avBatt.classList.toggle('low', !na && m.battery<=20);
    avBatt.title=na?'Niveau de batterie inconnu':('Batterie : '+m.battery+'%'+(m.batteryAt?' · mise à jour '+new Date(m.batteryAt).toLocaleString('fr-FR'):''));
  }
  const you=MEMBERS[0];
  const stepsEl=$('#sheetSteps');
  if(m.posUnknown||!m.pos){ $('#sheetDist').textContent='-'; $('#sheetEta').textContent='-'; if(stepsEl) stepsEl.textContent='-'; }
  else{
    const d=displayDist(m,you);
    $('#sheetDist').textContent=d==null?'-':fmtDist(d);
    $('#sheetEta').textContent=sheetStillText(m);
    if(stepsEl){ const st=memberTodaySteps(m); stepsEl.textContent=(st==null?'-':st.toLocaleString('fr-FR')+' pas'); }
  }
}

/* ---------------- Fiche rapide : tap sur une photo/marqueur ---------------- */
let quickTimer=null;
function hideQuickMember(){
  if(quickTimer){ clearTimeout(quickTimer); quickTimer=null; }
  const q=$('#quickMember'); if(q) q.classList.add('hidden');
}
function quickSelectMember(id){
  const m=MEMBERS.find(x=>x.id===id); if(!m) return;
  try{ closeMapBubble(); }catch(e){}
  state.selected=id; state.focusId=id;
  renderMembers();
  fillQuickMember(m);
  const q=$('#quickMember'); if(!q) return;
  q.classList.remove('hidden');
  const bar=q.querySelector('.q-timer');
  if(bar){ bar.style.animation='none'; void bar.offsetWidth; bar.style.animation=''; }
  if(quickTimer) clearTimeout(quickTimer);
  quickTimer=setTimeout(hideQuickMember,5000);
  if(!m.pos){ toast('Position inconnue', m.fn+' n’a encore envoyé aucune position.'); return; }
  // v438 : la carte est affichee a droite (ou en bas sur telephone) sans recouvrir le membre
  try{
    const zoom=Math.max(map.getZoom(),15);
    const size=map.getSize();
    const mr=map.getContainer().getBoundingClientRect();
    const cr=q.getBoundingClientRect();
    const dockRight=(window.innerWidth>=900 && cr.width<=345);
    let dx, dy;
    if(dockRight){
      const cardLeft=cr.left-mr.left;
      dx=Math.max(80, Math.min(size.x-100, cardLeft-120));
      dy=Math.max(90, Math.min(size.y-90, size.y*0.48));
    } else {
      const cardTop=cr.top-mr.top;
      dx=size.x/2;
      dy=Math.max(80, Math.min(size.y-80, cardTop-80));
    }
    const sx=size.x/2-dx, sy=size.y/2-dy;
    const _sp=displayPos(m)||m.pos;
    const pt=map.project([_sp.lat,_sp.lng], zoom);
    const target=map.unproject(pt.add([sx,sy]), zoom);
    map.flyTo(target, zoom, {duration:.7});
  }catch(e){ const _sp2=displayPos(m)||m.pos; if(_sp2) map.flyTo([_sp2.lat,_sp2.lng], Math.max(map.getZoom(),15), {duration:.7}); }
}
function fillQuickMember(m){
  if(!m) m=MEMBERS.find(x=>x.id===state.selected); if(!m) return;
  const av=$('#quickAvatar'); if(av){ av.innerHTML=avatarInner(m); av.style.setProperty('--c',m.color); }
  $('#quickName').textContent=m.fn||m.name;
  $('#quickStatus').textContent=areaText(m);
  const battAge=m.batteryAt?Math.max(0,Math.round((Date.now()-m.batteryAt)/60000)):null;
  const battSrc=m.batterySource==='raccourci'?'raccourci':(m.batterySource==='manuel'?'manuel':(m.batterySource==='gps'?'GPS':''));
  const qBatt=$('#quickBattery');
  if(qBatt){
    if(m.battery==null){ qBatt.textContent=''; qBatt.classList.add('hidden'); }
    else { qBatt.classList.remove('hidden'); const low=m.battery<=20; qBatt.classList.toggle('low',low); qBatt.textContent=low?('Batterie faible · '+m.battery+' %'):('Batterie '+m.battery+' %'); }
    qBatt.title=(m.battery==null)?'':('Dernière mise à jour : '+(m.batteryAt?new Date(m.batteryAt).toLocaleString('fr-FR'):'inconnue'));
  }
  const you=MEMBERS[0];
  $('#quickDist').textContent=(m.posUnknown||!m.pos||!you.pos)?'Distance -':fmtDist(displayDist(m,you)||0);
  $('#quickUpdated').textContent=m.offline?('hors ligne depuis ~'+Math.max(1,Math.round((m.offlineSec||0)/60))+' min'):sheetStillLabel(m); // v478 : duree reelle sur le lieu
  // Meteo seulement : le quartier et la ville sont deja dans le statut, sans details techniques.
  const qAddrEl=$('#quickAddr');
  qAddrEl.innerHTML='<span class="q-weather" id="qWeather" hidden></span>';
  qAddrEl.classList.toggle('hidden', !m.pos);
  if(m.pos) weatherFor(m).then(w=>{ const el=$('#qWeather'); if(w&&el&&state.selected===m.id){ el.innerHTML=uiIcon(w.ic)+'<span>'+w.t+'°</span>'; el.hidden=false; } });
}

/* Contrôle par lieu seul : le membre n'est affiché sur la carte que dans les lieux choisis */
function memberIsPlaceOnly(m){
  const byPlace=m.controlPlace===true||m.controlMode==='place'||m.controlMode==='both';
  const perm=m.controlPermanent!==false&&m.controlMode!=='place';
  return byPlace&&!perm;
}
function memberOutsideControlledPlaces(m){
  if(!memberIsPlaceOnly(m)||!m.pos) return false;
  const sel=m.controlPlaceIds||[];
  return !(places||[]).some(p=>p.enabled!==false&&sel.includes(p.id)&&haversine(m.pos,p)<=(p.radius==null?300:+p.radius));
}
/* ---------------- Marqueurs ---------------- */
function syncMarkers(){
  // v471 : regrouper les membres rattaches au meme lieu (positions GPS derivees)
  const snapGroups={};
  MEMBERS.forEach(m=>{ if(!inCircle(m)||m.hiddenFromMe||m.posUnknown||!m.pos||memberOutsideControlledPlaces(m)) return; const sp=displayPos(m); if(sp&&sp.place){ const k=String(sp.place.id||sp.place.name); (snapGroups[k]=snapGroups[k]||[]).push(m.id); } });
  MEMBERS.forEach(m=>{
    if(!inCircle(m)||m.hiddenFromMe||m.posUnknown||!m.pos||memberOutsideControlledPlaces(m)){ if(markers[m.id]){ map.removeLayer(markers[m.id]); delete markers[m.id]; } if(accCircles[m.id]){ map.removeLayer(accCircles[m.id]); delete accCircles[m.id]; } return; }
    const bubbled = m.id==='vous' && state.bubble;
    const sp=displayPos(m);
    let dx=0;
    if(sp&&sp.place){ const k=String(sp.place.id||sp.place.name); const grp=snapGroups[k]||[m.id]; const i=Math.max(0,grp.indexOf(m.id)); dx=(i-(grp.length-1)/2)*44; }
    const mpos=[sp?sp.lat:m.pos.lat, sp?sp.lng:m.pos.lng];
    if(!markers[m.id]){
      markers[m.id]=L.marker(mpos,{icon:pinIcon(m,{dx})}).addTo(map);
      markers[m.id].on('click',()=>{ if(state.histMode){ histSelectMemberFilter(m.id); } else { closeMapBubble(); hideQuickMember(); selectMember(m.id,true,5000); } });
    } else {
      markers[m.id].setLatLng(mpos);
      markers[m.id].setIcon(pinIcon(m,{bubble:bubbled,dx}));
    }
    // Famille de position d'une personne : rayon choisi par l'utilisateur (defaut 30 m) ; la precision GPS reelle reste inchangee dans les donnees
    if(m.real && m.geoAccuracy!=null && +m.geoAccuracy>0){
      const r=personCircleRadiusM();
      if(!accCircles[m.id]){ accCircles[m.id]=L.circle(mpos,{radius:r,color:m.color||'#0aa877',weight:1.5,fillColor:m.color||'#0aa877',fillOpacity:.10}).addTo(map); }
      else { accCircles[m.id].setLatLng(mpos); accCircles[m.id].setRadius(r); }
    } else if(accCircles[m.id]){ map.removeLayer(accCircles[m.id]); delete accCircles[m.id]; }
  });
  OBJECTS.forEach(o=>{
    if(o.serverTracker && !o.hasPos){ if(objMarkers[o.id]){ map.removeLayer(objMarkers[o.id]); delete objMarkers[o.id]; } return; }
    const ageTxt=o.updatedAt?(' · il y a '+Math.max(0,Math.round((Date.now()-o.updatedAt)/60000))+' min'):'';
    const battTxt=(o.battery==null||o.battery===undefined)?'batterie inconnue':'batterie '+o.battery+'%';
    if(!objMarkers[o.id]) objMarkers[o.id]=L.marker([o.pos.lat,o.pos.lng],{icon:objIcon(o)}).addTo(map).bindPopup(`<b>${escHtml(o.name)}</b><br>${escHtml(o.kind)} · ${battTxt}${ageTxt}`);
    else { objMarkers[o.id].setLatLng([o.pos.lat,o.pos.lng]); objMarkers[o.id].setPopupContent(`<b>${escHtml(o.name)}</b><br>${escHtml(o.kind)} · ${battTxt}${ageTxt}`); }
  });
  // bulle autour de vous
  if(state.bubble){
    const you=MEMBERS[0];
    if(!bubbleCircle) bubbleCircle=L.circle([you.pos.lat,you.pos.lng],{radius:state.bubble.radiusKm*1000,color:'#6366f1',weight:2,fillColor:'#818cf8',fillOpacity:.13}).addTo(map);
    else { bubbleCircle.setLatLng([you.pos.lat,you.pos.lng]); bubbleCircle.setRadius(state.bubble.radiusKm*1000); }
  } else if(bubbleCircle){ map.removeLayer(bubbleCircle); bubbleCircle=null; }
  cleanupDuplicateCircles(); // v368 : aucun cercle orphelin/doublon ne survit au redessin
}

/* ---------------- Trajets ---------------- */
const histSel=$('#histMember');
/* v470 : bulle d'information sur la carte (membre : 5 s, lieu : bouton Naviguer vers) */
let mapBubble=null, memberBubbleTimer=null, mapBubbleKind=null, mapBubbleKey=null, lastClosedBubble=null;
function closeMapBubble(){
  if(memberBubbleTimer){ clearTimeout(memberBubbleTimer); memberBubbleTimer=null; }
  if(mapBubble){ try{ map.closePopup(mapBubble); }catch(e){} mapBubble=null; }
  mapBubbleKind=null; mapBubbleKey=null;
}
map.on('popupclose',e=>{ if(mapBubble && e.popup===mapBubble){ lastClosedBubble={kind:mapBubbleKind,key:mapBubbleKey,at:Date.now()}; mapBubble=null; mapBubbleKind=null; mapBubbleKey=null; if(memberBubbleTimer){ clearTimeout(memberBubbleTimer); memberBubbleTimer=null; } } });
function openPlaceBubble(p){
  if(!p) return;
  if(mapBubble && mapBubbleKind==='place' && mapBubbleKey===p.id){ closeMapBubble(); return; }
  // v472 : sur un vrai clic (tactile/souris), Leaflet ferme la bulle via closeOnClick juste avant le clic du marqueur : ne pas la rouvrir
  if(lastClosedBubble && lastClosedBubble.kind==='place' && lastClosedBubble.key===p.id && Date.now()-lastClosedBubble.at<400){ lastClosedBubble=null; return; }
  hideQuickMember(); closeMapBubble();
  const html='<div class="zmb zmb-place"><div class="zmb-title"><strong>'+escHtml(p.name)+'</strong><span class="zmb-meteo" id="zmbMeteo" hidden><span class="zmb-weather" id="zmbWeather"></span><span class="zmb-localtime" id="zmbTime"></span></span></div><span>'+escHtml(p.address||addrFor(p.lat,p.lng))+'</span><button type="button" class="zmb-btn" id="zmbNav">Naviguer vers</button></div>';
  const pb=L.popup({className:'zely-map-bubble place-bubble',closeButton:true,autoClose:true,closeOnClick:true,offset:[0,-16],maxWidth:280})
    .setLatLng([p.lat,p.lng]).setContent(html).openOn(map);
  mapBubble=pb; mapBubbleKind='place'; mapBubbleKey=p.id;
  setTimeout(()=>{ const btn=document.getElementById('zmbNav'); if(btn) btn.onclick=e=>{ if(e){ e.preventDefault(); e.stopPropagation(); } closeMapBubble(); try{ showRouteToPlace(p); }catch(err){} };
    const wx=document.getElementById('zmbWeather'), wt=document.getElementById('zmbTime'), mb=document.getElementById('zmbMeteo');
    weatherFor({pos:{lat:+p.lat,lng:+p.lng}}).then(w=>{
      if(!w) return;
      if(wx&&wx.isConnected) wx.textContent=w.t+'°C';
      if(wt&&wt.isConnected){
        const _lat=+p.lat,_lng=+p.lng, _addr=String(p.address||'');
        const inMorocco=((_lat>=20.5&&_lat<=36.2&&_lng>=-17.5&&_lng<=-0.8)||/maroc|morocco|المغرب/i.test(_addr));
        if(!inMorocco){
          let hhmm='';
          try{
            if(w.tz) hhmm=new Intl.DateTimeFormat('fr-FR',{timeZone:w.tz,hour:'2-digit',minute:'2-digit'}).format(new Date());
            else if(w.offset!=null){ const d=new Date(Date.now()+w.offset*1000); hhmm=String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0'); }
          }catch(e){}
          if(hhmm) wt.textContent=hhmm;
        }
      }
      if(mb&&mb.isConnected) mb.hidden=false;
    });
  },0);
}
function railSelectMember(id){
  const m=MEMBERS.find(x=>x.id===id); if(!m) return;
  if(mapBubble && mapBubbleKind==='member' && mapBubbleKey===id){ closeMapBubble(); selectMember(id,true,5000); return; } // v580 : 2e photo = fiche membre (auto 5 s)
  hideQuickMember(); closeMapBubble();
  state.selected=id; state.focusId=id; renderMembers();
  try{
    Object.keys(markers).forEach(k=>{ if(markers[k]&&markers[k].setZIndexOffset) markers[k].setZIndexOffset(k===id?1000:0); });
    if(markers[id]) markers[id].setZIndexOffset(1000);
  }catch(e){}
  if(m.posUnknown||!m.pos){ toast('Position inconnue', (m.fn||m.name)+' n\'a encore envoyé aucune position.'); return; }
  const _sp=displayPos(m)||m.pos;
  const zoom=Math.max(map.getZoom(),15);
  try{ map.flyTo([_sp.lat,_sp.lng],zoom,{duration:.45}); }catch(e){ try{ map.setView([_sp.lat,_sp.lng],zoom); }catch(_){} }
  const you=MEMBERS[0]; const dm=(m.id==='vous')?0:displayDist(m,you); const distTxt=(dm==null)?'-':fmtDist(dm);
  const html='<div class="zmb zmb-member"><span>'+escHtml(areaText(m))+'</span><em>'+escHtml(sheetStillLabel(m))+'</em><span class="zmb-batt">Batterie : '+escHtml(battTxt(m))+' <span class="zmb-dist">· Distance : '+escHtml(distTxt)+'</span></span></div>';
  const pb=L.popup({className:'zely-map-bubble member-bubble',closeButton:false,autoClose:true,closeOnClick:true,offset:[0,-50],maxWidth:260})
    .setLatLng([_sp.lat,_sp.lng]).setContent(html).openOn(map);
  mapBubble=pb; mapBubbleKind='member'; mapBubbleKey=id;
  setTimeout(()=>{ try{ const el=pb.getElement(); if(el){ el.style.cursor='pointer'; el.addEventListener('click',ev=>{ ev.stopPropagation(); closeMapBubble(); selectMember(id,true,5000); }); } }catch(e){} },0);
  if(memberBubbleTimer) clearTimeout(memberBubbleTimer);
  memberBubbleTimer=setTimeout(()=>{ if(mapBubble===pb){ try{ map.closePopup(pb); }catch(e){} mapBubble=null; mapBubbleKind=null; mapBubbleKey=null; } memberBubbleTimer=null; },5000);
}
function histSelectMemberFilter(id){
  const m=MEMBERS.find(x=>x.id===id); if(!m||!histSel) return;
  state.histPlaceId=null;
  if(![...histSel.options].some(o=>o.value===id)) fillHistMembers();
  histSel.value=id;
  state.histDay=histDayKey(new Date()); histResetHours();
  renderHistDays(); renderHistOverlays();
  try{ loadHistoryForSelected().catch(()=>{}); }catch(e){}
  try{ toast('Historique', (m.fn||m.name)+' seulement'); }catch(e){}
}
function histTogglePlaceFilter(p){
  if(!p) return;
  state.histPlaceId = (state.histPlaceId===p.id) ? null : p.id;
  renderHistDays(); renderHistOverlays();
  try{ toast('Historique', state.histPlaceId ? ('Lieu : '+p.name) : 'Tous les lieux'); }catch(e){}
}
function histDayKey(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function updateHistDualFill(){
  const hr=histHourRange();
  const fill=$('#histDualFill');
  if(fill){ fill.style.left=(hr.start/24*100)+'%'; fill.style.width=Math.max(0,(hr.end-hr.start)/24*100)+'%'; }
  const sv=$('#histHourStartVal'); if(sv) sv.textContent=hr.start+' h';
  const hv=$('#histHourVal'); if(hv) hv.textContent=hr.end+' h';
  const sum=$('#histHourSummary'); if(sum) sum.textContent=hr.start+' h → '+hr.end+' h';
  const rs=$('#histRangeStart'); if(rs&&+rs.value!==hr.start) rs.value=hr.start;
  const r=$('#histRange'); if(r&&+r.value!==hr.end) r.value=hr.end;
}
function histResetHours(){
  state.histHourStart=0; state.histHour=24; state.histIdx=100;
  const rs=$('#histRangeStart'); if(rs) rs.value=0;
  const r=$('#histRange'); if(r) r.value=24;
  updateHistDualFill();
}
function histHourRange(){
  let a=+((state.histHourStart!=null)?state.histHourStart:0);
  let b=+((state.histHour!=null)?state.histHour:24);
  if(!(a>=0)) a=0; if(!(b>=0)) b=24;
  if(a>b){ const t=a; a=b; b=t; }
  return {start:a, end:b, startMin:a*60, endMin:b*60};
}
function renderHistDays(){
  const wrap=$('#histDays'); if(!wrap) return;
  if(!state.histDay) state.histDay=histDayKey(new Date());
  const m=MEMBERS.find(x=>x.id===(histSel&&histSel.value))||null;
  const withData=new Set((m&&m.history||[]).map(h=>histDayKey(new Date(h.t))));
  const chips=[];
  for(let i=6;i>=0;i--){
    const d=new Date(); d.setDate(d.getDate()-i);
    const key=histDayKey(d);
    const lab=d.toLocaleDateString('fr-FR',{weekday:'short'});
    const dm=d.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'});
    const has=withData.has(key);
    chips.push(`<button type="button" class="hist-day${key===state.histDay?' active':''}${has?'':' empty'}" data-day="${key}" title="${has?'Positions enregistrées':'Aucune position ce jour'}"><span>${lab}</span><b>${dm}</b></button>`);
  }
  wrap.innerHTML=chips.join('');
  wrap.querySelectorAll('[data-day]').forEach(b=>b.onclick=e=>{
    e.stopPropagation();
    state.histDay=b.dataset.day; histResetHours();
    renderHistDays(); renderHistOverlays();
  });
}
function histRunSearch(){
  const box=$('#histRangeResult');
  const m=MEMBERS.find(x=>x.id===(histSel&&histSel.value))||MEMBERS[0];
  if(!m) return;
  const dayKey=state.histDay||histDayKey(new Date());
  const hr=histHourRange();
  const pts=(m.history||[]).filter(h=>{ const d=new Date(h.t); const mins=d.getHours()*60+d.getMinutes(); return histDayKey(d)===dayKey && mins>=hr.startMin && mins<=hr.endMin; })
    .sort((a,b)=>new Date(a.t)-new Date(b.t));
  renderHistOverlays();
  if(!box) return;
  if(!pts.length){
    box.classList.remove('hidden');
    box.innerHTML='<button type="button" class="hist-res-btn empty" id="hrEmptyBtn">Aucune position entre '+hr.start+' h et '+hr.end+' h</button>';
    const eb=$('#hrEmptyBtn'); if(eb) eb.onclick=()=>toast('Recherche','Aucune position enregistrée sur cette plage horaire.');
    return;
  }
  const isJump=(a,b)=>{ const dt=(new Date(b.t).getTime()-new Date(a.t).getTime())/1000; const d=haversine(a,b); return dt>0&&d>300&&d/dt>70; };
  let dist=0;
  for(let i=1;i<pts.length;i++){ if(!isJump(pts[i-1],pts[i])) dist+=haversine(pts[i-1],pts[i]); }
  const first=pts[0], last=pts[pts.length-1];
  const durMs=new Date(last.t).getTime()-new Date(first.t).getTime();
  const mn=Math.round(durMs/60000);
  const durTxt=mn<60?mn+' min':Math.floor(mn/60)+' h'+(mn%60?' '+(mn%60)+' min':'');
  const placesHit=[];
  (places||[]).forEach(pl=>{ if(haversine(first,pl)<=pl.radius||pts.some(p=>haversine(p,pl)<=pl.radius)) placesHit.push(pl.name); });
  box.classList.remove('hidden');
  box.innerHTML=
    '<button type="button" class="hist-res-btn" data-res="pos">'+pts.length+' positions</button>'+
    '<button type="button" class="hist-res-btn" data-res="dist">'+fmtDist(dist)+'</button>'+
    '<button type="button" class="hist-res-btn" data-res="dur">⏱ '+durTxt+'</button>'+
    '<button type="button" class="hist-res-btn" data-res="places">'+placesHit.length+' lieu'+(placesHit.length>1?'x':'')+'</button>';
  box.querySelectorAll('.hist-res-btn').forEach(b=>{
    b.onclick=()=>{
      const k=b.dataset.res;
      if(k==='pos'){ toast('Positions', pts.length+' positions de '+fmtTime(first.t)+' à '+fmtTime(last.t)+' · '+fmtDist(dist)); }
      else if(k==='dist'){ toast('Distance', fmtDist(dist)+' parcourus entre '+hr.start+' h et '+hr.end+' h'); }
      else if(k==='dur'){ toast('⏱ Durée', 'De '+fmtTime(first.t)+' à '+fmtTime(last.t)+' ('+durTxt+')'); }
      else if(k==='places'){ toast('Lieux', placesHit.length?placesHit.slice(0,6).join(', '):'Aucun lieu déclaré traversé sur cette plage.'); }
    };
  });
}
document.addEventListener('DOMContentLoaded',()=>{
  const ok=$('#histRangeOk'); if(ok) ok.onclick=()=>histRunSearch();
});
function fillHistMembers(){
  const cur=histSel.value;
  histSel.innerHTML=MEMBERS.filter(m=>inCircle(m)&&!m.hiddenFromMe&&(isParentLike()||m.id==='vous')).map(m=>`<option value="${m.id}">${m.name}</option>`).join('');
  if(cur && MEMBERS.some(m=>m.id===cur&&inCircle(m))) histSel.value=cur;
  renderHistDays();
}
function histPosFor(m, idx){
  const h=m.history; if(!h.length) return m.pos;
  return h[Math.max(0,Math.min(h.length-1, idx))];
}
function renderHistOverlays(){
  if(!state.histMode) return;
  const m=MEMBERS.find(x=>x.id===histSel.value)||MEMBERS[0];
  const dayKey=state.histDay||histDayKey(new Date());
  const hr=histHourRange();
  const placeFilter = state.histPlaceId ? (places||[]).find(x=>x.id===state.histPlaceId) : null;
  const allRaw=m.history.filter(h=>{
    const d=new Date(h.t);
    if(histDayKey(d)!==dayKey) return false;
    const mins=d.getHours()*60+d.getMinutes();
    return mins>=hr.startMin && mins<=hr.endMin;
  });
  // Points du jour : dedupliques (meme instant) et tries chronologiquement (affichage stable)
  const seenT=new Set();
  const allDayPts=allRaw.filter(h=>{ const t=new Date(h.t).getTime(); if(seenT.has(t)) return false; seenT.add(t); return true; })
    .sort((a,b)=>new Date(a.t).getTime()-new Date(b.t).getTime());
  // v468 : si un lieu est touche en mode Trajets, n'afficher que l'historique de ce lieu
  const pts=placeFilter ? allDayPts.filter(h=>haversine(h,placeFilter)<=placeFilter.radius) : allDayPts;
  // Saut GPS impossible (ex. telephone rallume ailleurs) : a exclure des distances/vitesses
  const isJump=(a,b)=>{ const dt=(new Date(b.t).getTime()-new Date(a.t).getTime())/1000; const d=haversine(a,b); return dt>0 && d>300 && d/dt>70; };
  const idx=Math.round(state.histIdx/100*Math.max(0,pts.length-1));
  const p=pts.length?pts[Math.max(0,Math.min(pts.length-1,idx))]:m.pos;
  const past=pts.slice(0,idx+1).map(x=>[x.lat,x.lng]);
  if(trailLine){ map.removeLayer(trailLine); trailLine=null; }
  if(past.length>1){
    const _case=L.polyline(past,{pane:'histTrailPane',color:'#FFFFFF',weight:9,opacity:.95});
    const _line=L.polyline(past,{pane:'histTrailPane',color:'#008069',weight:5,opacity:.98});
    trailLine=L.layerGroup([_case,_line]).addTo(map);
    try{ _case.bringToFront(); _line.bringToFront(); }catch(e){}
  }
  // Zone tactile invisible sur le trajet : doigt/curseur dessus -> heure (+ lieu si sur place)
  if(histHitLine){ map.removeLayer(histHitLine); histHitLine=null; }
  if(past.length>1){
    histHitLine=L.polyline(past,{color:'#008069',weight:22,opacity:0,interactive:true}).addTo(map);
    const histTipAt=(latlng,ev)=>{
      if(!pts.length) return;
      let bi=0,bd=1e18;
      for(let i=0;i<pts.length;i++){ const dd=haversine(pts[i],latlng); if(dd<bd){bd=dd;bi=i;} }
      const p=pts[bi];
      const tip=$('#histMapTip'); if(!tip) return;
      let html='<b>'+fmtTime(p.t)+'</b>';
      const pl=(places||[]).find(pl=>haversine(p,pl)<=pl.radius);
      if(pl){
        let a=bi,b=bi;
        while(a>0 && haversine(pts[a-1],pl)<=pl.radius) a--;
        while(b<pts.length-1 && haversine(pts[b+1],pl)<=pl.radius) b++;
        const arr=pts[a].t, dep=pts[b].t;
        const durMs=new Date(dep).getTime()-new Date(arr).getTime();
        const mn=Math.round(durMs/60000);
        const durTxt=mn<60?mn+' min':Math.floor(mn/60)+' h '+(mn%60?String(mn%60).padStart(2,'0')+' min':'').trim();
        html='<b>'+escHtml(pl.name)+'</b><br>Arrivée '+fmtTime(arr)+' · Départ '+fmtTime(dep)+'<br>Temps resté : '+durTxt;
      } else {
        const pa=pts[Math.max(0,bi-1)], pb=pts[Math.min(pts.length-1,bi+1)];
        const dt=(new Date(pb.t).getTime()-new Date(pa.t).getTime())/1000;
        if(dt>=3){ const v=Math.round(haversine(pa,pb)/dt*3.6); if(v>0&&v<220) html+=' · ~'+v+' km/h'; }
      }
      tip.innerHTML=html;
      tip.classList.remove('hidden');
      if(ev&&ev.originalEvent){
        // Info juste au-dessus du doigt/curseur, bien visible (jamais dessous le doigt)
        const box=map.getSize();
        const w=tip.offsetWidth||200, h=tip.offsetHeight||40;
        let lx=Math.max(6,Math.min(box.x-w-6,ev.originalEvent.offsetX-w/2));
        let ty=ev.originalEvent.offsetY-h-20;
        if(ty<6) ty=ev.originalEvent.offsetY+20;
        tip.style.left=lx+'px'; tip.style.top=ty+'px';
      }
      state._histTipAt=Date.now();
    };
    histHitLine.on('mousemove',e=>histTipAt(e.latlng,e));
    histHitLine.on('click',e=>{ if(e.originalEvent) e.originalEvent.stopPropagation(); histTipAt(e.latlng,e); });
    histHitLine.on('mouseout',()=>{ const tip=$('#histMapTip'); if(tip) tip.classList.add('hidden'); });
  }
  const cur=markers[m.id]; if(cur) cur.setLatLng([p.lat,p.lng]);
  const dayLabel=new Date(dayKey+'T00:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
  $('#histTime').textContent = !pts.length
    ? dayLabel+' · aucune position enregistrée'
    : (p&&p.t
      ? p.t.toLocaleString('fr-FR',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
      : dayLabel+' · '+hr.start+' h – '+hr.end+' h');
  const todayPts=pts;
  let dist=0, walkDist=0, speedDist=0, speedTime=0, vmax=0;
  for(let i=1;i<todayPts.length;i++){
    const dSeg=haversine(todayPts[i-1],todayPts[i]);
    const t0=new Date(todayPts[i-1].t).getTime(), t1=new Date(todayPts[i].t).getTime();
    const dt=(t1-t0)/1000;
    if(isJump(todayPts[i-1],todayPts[i])) continue; // saut ignore : distance et pas stables
    dist+=dSeg;
    if(dt>0 && dSeg<200){
      const v=dSeg/dt;
      if(v>=0.3&&v<=3) walkDist+=dSeg;
      if(v>=0.3 && v*3.6<220){ speedDist+=dSeg; speedTime+=dt; if(v*3.6>vmax) vmax=v*3.6; }
    }
  }
  const stride=(m.age!=null&&m.age<12)?0.5:0.75;
  const steps=Math.round(walkDist/stride);
  const kcal=Math.round((walkDist/1000)*68);
  const vavg=speedTime>0?(speedDist/speedTime*3.6):0;
  $('#histStats').innerHTML=`<div><b>${fmtDist(dist)}</b><span>${dayKey===histDayKey(new Date())?'aujourd’hui':dayLabel.toLowerCase()}</span></div><div><b>${steps.toLocaleString('fr-FR')} pas</b><span>~${kcal} kcal estimées</span></div><div><b>${vavg?Math.round(vavg)+' km/h':'—'}</b><span>${vmax?'vitesse · max '+Math.round(vmax)+' km/h':'vitesse'}</span></div><div><b>${battTxt(m)}</b><span>batterie</span></div>`;
  // Trajets de la journee, limites au jour choisi et aux heures selectionnees
  const tl=$('#histTimeline');
  const hourShown=hr.end;
  const hourStartShown=hr.start;
  // v468 : lieu touche en mode Trajets -> n'afficher que les passages / l'historique de ce lieu
  if(placeFilter){
    tl.innerHTML=`<h3 class="section-title">Historique de ${escHtml(placeFilter.name)}<small class="tl-range"> · ${dayLabel} · ${hourStartShown} h - ${hourShown} h</small></h3>`;
    const visits=[]; let cur=null;
    allDayPts.forEach(pt=>{
      if(haversine(pt,placeFilter)<=placeFilter.radius){ if(!cur){ cur={a:pt,b:pt}; visits.push(cur); } else { cur.b=pt; } }
      else { cur=null; }
    });
    if(!visits.length){
      const empty=document.createElement('div'); empty.className='tl-empty';
      empty.textContent='Aucun passage enregistré à '+placeFilter.name+' sur cette plage horaire.';
      tl.appendChild(empty); return;
    }
    visits.forEach(v=>{
      const dur=Math.max(0,new Date(v.b.t).getTime()-new Date(v.a.t).getTime());
      const mn=Math.round(dur/60000);
      const durTxt=mn<60?mn+' min':Math.floor(mn/60)+' h'+(mn%60?' '+String(mn%60).padStart(2,'0')+' min':'');
      const d=document.createElement('div'); d.className='tl-item tl-trip';
      d.innerHTML=`<time>${fmtTime(v.a.t)}</time><span class="tl-main"><b>${escHtml(placeFilter.name)}</b><small>arrivée ${fmtTime(v.a.t)} · départ ${fmtTime(v.b.t)} · temps resté ${durTxt}</small></span>`;
      tl.appendChild(d);
    });
    return;
  }
  tl.innerHTML=`<h3 class="section-title">Trajets du ${dayLabel}<small class="tl-range"> · ${hourStartShown} h - ${hourShown} h</small></h3>`;
  if(!pts.length){
    const empty=document.createElement('div'); empty.className='tl-empty';
    empty.textContent='Aucune position enregistrée sur ce jour / cette plage horaire.';
    tl.appendChild(empty);
    return;
  }
  const placeAt=pt=>{
    for(const pl of places){ if(haversine(pt,pl)<=pl.radius) return pl; }
    return null;
  };
  const trips=[];
  const p0=pts[0];
  let statePl=placeAt(p0);
  let inTransit=false, trip=null, tripDist=0;
  if(!statePl){ inTransit=true; trip={from:'En déplacement',t0:p0.t,t1:null,dist:0,i0:0,i1:0}; }
  for(let i=1;i<pts.length;i++){
    const prev=pts[i-1], hp=pts[i];
    const segRaw=haversine(prev,hp);
    const seg=isJump(prev,hp)?0:segRaw; // saut GPS ignore dans la distance du trajet
    const newPl=placeAt(hp);
    if(inTransit){
      tripDist+=seg;
      trip.dist=tripDist; trip.i1=i;
      if(newPl){ trip.to=newPl.name; trip.t1=hp.t; trips.push(trip); inTransit=false; statePl=newPl; trip=null; tripDist=0; }
    } else if(statePl && !newPl){
      inTransit=true; tripDist=seg; trip={from:statePl.name,t0:prev.t,t1:null,dist:tripDist,i0:i-1,i1:i}; statePl=null;
    } else if(statePl && newPl && newPl.id!==statePl.id){
      trips.push({from:statePl.name,to:newPl.name,t0:prev.t,t1:hp.t,dist:seg,i0:i-1,i1:i}); statePl=newPl;
    } else if(!statePl && newPl){
      statePl=newPl;
    }
  }
  if(inTransit && trip){
    trip.to='En déplacement'; trip.t1=pts[pts.length-1].t; trip.dist=tripDist; trip.i1=pts.length-1;
    if(trip.dist>=20 || trip.from!=='En déplacement') trips.push(trip);
  }
  // Vitesses moyenne et max de chaque trajet (calculees sur les points GPS)
  trips.forEach(tr=>{
    let vmax=0;
    const a=tr.i0||0, b=tr.i1||a;
    for(let i=Math.max(1,a);i<=b;i++){
      const dt=(new Date(pts[i].t).getTime()-new Date(pts[i-1].t).getTime())/1000;
      if(dt>=3 && !isJump(pts[i-1],pts[i])){ const v=haversine(pts[i-1],pts[i])/dt*3.6; if(v>vmax && v<220) vmax=v; }
    }
    const durS=Math.max(1,(new Date(tr.t1).getTime()-new Date(tr.t0).getTime())/1000);
    tr.vavg=tr.dist/durS*3.6; tr.vmax=vmax;
  });
  const shown=trips.filter(t=>t.dist>=20 || (t.from!=='En déplacement' && t.to!=='En déplacement')).slice(-12);
  if(!shown.length){
    const pA=pts[0], pB=pts[pts.length-1];
    const plStay=placeAt(pA);
    const durStay=Math.max(0,new Date(pB.t).getTime()-new Date(pA.t).getTime());
    const mnStay=Math.round(durStay/60000);
    const durStayTxt=mnStay<60?mnStay+' min':Math.floor(mnStay/60)+' h'+(mnStay%60?' '+String(mnStay%60).padStart(2,'0')+' min':'');
    const stay=document.createElement('div'); stay.className='tl-item tl-trip tl-stay';
    stay.innerHTML='<time>'+fmtTime(pA.t)+'</time><span class="tl-main"><b>Sur place'+(plStay?' à '+escHtml(plStay.name):' (déplacement faible)')+'</b><small>de '+fmtTime(pA.t)+' à '+fmtTime(pB.t)+' · temps resté '+durStayTxt+' · '+pts.length+' position'+(pts.length>1?'s':'')+'</small></span>';
    tl.appendChild(stay);
    return;
  }
  const fmtDurMs=ms=>{ const mn=Math.round(ms/60000); if(mn<1) return '<1 min'; if(mn<60) return mn+' min'; const h=Math.floor(mn/60), r=mn%60; return h+' h'+(r?' '+String(r).padStart(2,'0')+' min':''); };
  const fmtKmh=v=>v?Math.round(v)+' km/h':'—';
  const clearHoverLine=()=>{ if(histHoverLine){ map.removeLayer(histHoverLine); histHoverLine=null; } };
  const detailEl=$('#histTripDetail');
  const showTripDetail=(tr,stayedMs)=>{
    if(!detailEl) return;
    detailEl.classList.remove('hidden');
    detailEl.innerHTML=
      '<button type="button" class="htd-close" id="htdClose" aria-label="Fermer"></button>'+
      '<h4 class="htd-title">'+escHtml(tr.from)+' → '+escHtml(tr.to)+'</h4>'+
      '<div class="htd-row"><span>Départ</span><b>'+fmtTime(tr.t0)+' · '+escHtml(tr.from)+'</b></div>'+
      '<div class="htd-row"><span>Arrivée</span><b>'+fmtTime(tr.t1)+' · '+escHtml(tr.to)+'</b></div>'+
      '<div class="htd-row"><span><svg class="ui-ic" aria-hidden="true" focusable="false"><use href="#zi-clock"></use></svg>Trajet</span><b>'+fmtDurMs(new Date(tr.t1).getTime()-new Date(tr.t0).getTime())+' · '+fmtDist(tr.dist)+'</b></div>'+
      '<div class="htd-row"><span>Vitesse</span><b>moy. '+fmtKmh(tr.vavg)+' · max '+fmtKmh(tr.vmax)+'</b></div>'+
      (stayedMs!=null?'<div class="htd-row"><span><svg class="ui-ic" aria-hidden="true" focusable="false"><use href="#zi-clock"></use></svg>Temps resté à '+escHtml(tr.to)+'</span><b>'+fmtDurMs(stayedMs)+'</b></div>':'');
    const xc=$('#htdClose'); if(xc) xc.onclick=()=>hideTripDetail();
    clearHoverLine();
    const segPts=pts.slice(tr.i0||0,(tr.i1||0)+1).map(p=>[p.lat,p.lng]);
    if(segPts.length>1) histHoverLine=L.polyline(segPts,{color:'#008069',weight:6,opacity:.85}).addTo(map);
  };
  const hideTripDetail=()=>{ if(detailEl) detailEl.classList.add('hidden'); clearHoverLine(); $$('.tl-trip').forEach(x=>x.classList.remove('active')); };
  shown.forEach((tr,idx)=>{
    const durMin=Math.max(1,Math.round((new Date(tr.t1).getTime()-new Date(tr.t0).getTime())/60000));
    const durH=durMin>=60?Math.floor(durMin/60)+' h '+(durMin%60?durMin%60+' min':'').trim():durMin+' min';
    // Temps reste a l'arrivee : jusqu'au prochain depart (ou la derniere position du jour)
    let stayedMs=null;
    const nxt=shown[idx+1];
    if(nxt && nxt.from===tr.to) stayedMs=Math.max(0,new Date(nxt.t0).getTime()-new Date(tr.t1).getTime());
    else if(idx===shown.length-1 && pts.length) stayedMs=Math.max(0,new Date(pts[pts.length-1].t).getTime()-new Date(tr.t1).getTime());
    const d=document.createElement('div'); d.className='tl-item tl-trip';
    d.innerHTML=`<time>${fmtTime(tr.t0)}</time><span class="tl-main"><b>${escHtml(tr.from)} → ${escHtml(tr.to)}</b><small>arrivée ${fmtTime(tr.t1)} · ${durH} · ${fmtDist(tr.dist)}</small></span>`;
    const activate=()=>{ $$('.tl-trip').forEach(x=>x.classList.toggle('active',x===d)); showTripDetail(tr,stayedMs); };
    d.onclick=e=>{ e.stopPropagation(); activate(); };
    tl.appendChild(d);
  });
}
function clearHistTripHover(){
  const el=$('#histTripDetail'); if(el){ el.classList.add('hidden'); el.innerHTML=''; }
  if(histHoverLine){ map.removeLayer(histHoverLine); histHoverLine=null; }
}
function exitHist(){
  state.histMode=false; state.histPlaying=false; state.histPlaceId=null;
  document.body.classList.remove('hist-zen'); const _hzExit=$('#histZenExit'); if(_hzExit) _hzExit.classList.add('hidden');
  clearHistTripHover();
  if(histHitLine){ map.removeLayer(histHitLine); histHitLine=null; }
  const ht=$('#histMapTip'); if(ht) ht.classList.add('hidden');
  if(trailLine){ map.removeLayer(trailLine); trailLine=null; }
  $('#btnPlayHist').textContent='Afficher sur carte';
  MEMBERS.forEach(m=>{ if(markers[m.id]) markers[m.id].setLatLng([m.pos.lat,m.pos.lng]); });
  renderMembers();
}

/* ---------------- Chat famille : groupe + messages directs, persistés ---------------- */
const LS_CHAT='zely_chat_v1', LS_READ='zely_read_sids';
let readSids=new Set(); try{ readSids=new Set(JSON.parse(localStorage.getItem(LS_READ)||'[]')); }catch(e){}
function saveReadSids(){ try{ localStorage.setItem(LS_READ, JSON.stringify([...readSids].slice(-800))); }catch(e){} }
function markEntryRead(c){ if(!c||c._read) return false; c._read=true; if(c._sid) readSids.add(c._sid); return true; }
function saveChat(){ try{ localStorage.setItem(LS_CHAT, JSON.stringify(state.chat.slice(-80))); }catch(e){} }
function pushChat(who, text, me=false, color=null, to='all', fromId=null){
  state.chat.push({who,text,me,color,to:to||'all',fromId:fromId||(me?'vous':null),time:new Date(),_read:!!me});
  saveChat(); renderChat();
}
// Envoi serveur avec identifiant client : le poll ne créera pas de doublon quand l'écho arrive avant la réponse POST.
function postMessageToServer(text,toServer,localMsg,extra){
  if(!localMsg) return;
  if(!authToken){ localMsg._status='sent'; return; }
  const cid=localMsg._cid||('c'+Date.now().toString(36)+Math.random().toString(36).slice(2,10));
  localMsg._cid=cid; localMsg._status='sending'; saveChat(); renderChat();
  apiFetch('/api/messages','POST',Object.assign({text,to:toServer,clientId:cid},extra||{})).then(r=>{
    const c=state.chat.find(x=>x._cid===cid)||localMsg;
    if(r.message&&r.message.id){ c._sid=r.message.id; c._readBy=r.message.readBy||[]; c._status='sent'; saveChat(); renderChat(); renderConvList(); }
    else { c._status='failed'; c._cid=null; saveChat(); renderChat(); renderConvList(); }
  }).catch(()=>{
    const c=state.chat.find(x=>x._cid===cid)||localMsg;
    c._status='failed'; c._cid=null; saveChat(); renderChat(); renderConvList();
    toast('Message non envoyé','Touchez « Non envoyé, réessayer » sous le message.');
  });
}
function retryMessage(c){
  if(!c||!c.me||c._status!=='failed') return;
  let toServer='all';
  const to=c.to||'all';
  if(to!=='all'){ const mm=MEMBERS.find(x=>x.id===to); toServer=mm&&mm.serverId?mm.serverId:'all'; }
  postMessageToServer(c.text,toServer,c,c.reply?{reply:c.reply}:undefined);
}
MEMBERS.forEach(m=>{ if(m.id!=='vous') m._replies=['D’accord','Parfait, je te tiens au courant !','Je pars dans 5 minutes.','Bien reçu, merci !','Je suis en route']; });
function renderChat(){
  const box=$('#chatBox'); if(!box) return;
  box.innerHTML='';
  const to=state.chatTo||'all';
  const msgs=state.chat.filter(c=>(c.to||'all')===to && !isSosText(c.text));
  if(!msgs.length){
    box.innerHTML='<p class="hint">Aucun message dans cette conversation pour le moment. Écrivez le premier message ci-dessous.</p>';
    return;
  }
  msgs.slice(-30).forEach(c=>{
    const d=document.createElement('div'); d.className='msg '+(c.me?'me':'other');
    const t=c.time instanceof Date?c.time:new Date(c.time);
    const q=c.reply?`<span class="quote"><b>${escHtml(c.reply.who||'')}</b>${escHtml(c.reply.text||'')}</span>`:'';
    const myE=(c.reactors||{})[state.myAccountId||'vous'];
    const counts={}; Object.values(c.reactors||{}).forEach(e=>{ if(e) counts[e]=(counts[e]||0)+1; });
    const reacts=Object.keys(counts).length
      ? `<span class="reacts">${Object.entries(counts).map(([e,n])=>`<span class="react-chip${myE===e?' mine':''}">${reactionIcon(e)}${n>1?'<b>'+n+'</b>':''}</span>`).join('')}</span>`:'';
    let statusHtml='';
    if(c.me){
      const rb=Array.isArray(c._readBy)?c._readBy:[];
      if(c._status==='failed') statusHtml=' <button type="button" class="msg-status failed msg-retry">Non envoyé, réessayer</button>';
      else if(c._status==='sending'&&authToken) statusHtml=' <span class="msg-status sending">Envoi…</span>';
      else if(rb.length) statusHtml=' <span class="msg-status read">Lu ✓✓</span>';
      else statusHtml=' <span class="msg-status sent">Envoyé ✓</span>';
    }
    d.innerHTML=`${c.me?'':`<span class="who" style="color:${c.color||'#0b3d2e'}">${escHtml(c.who)}</span>`}${q}${escHtml(c.text)}${reacts}<time>${fmtTime(t)}${statusHtml}</time>`;
    const retryEl=d.querySelector('.msg-retry');
    if(retryEl) retryEl.onclick=e=>{ e.stopPropagation(); retryMessage(c); };
    const tools=document.createElement('button');
    tools.type='button'; tools.className='msg-tools'; tools.textContent='⌄'; tools.title='Options du message';
    tools.onclick=e=>{ e.stopPropagation(); openMsgMenu(c); };
    d.appendChild(tools);
    d.addEventListener('contextmenu',e=>{ e.preventDefault(); openMsgMenu(c); });
    let press=null;
    d.addEventListener('touchstart',()=>{ press=setTimeout(()=>{ press=null; openMsgMenu(c); }, 480); }, {passive:true});
    ['touchend','touchcancel','touchmove'].forEach(ev=>d.addEventListener(ev,()=>{ if(press){ clearTimeout(press); press=null; } }, {passive:true}));
    box.appendChild(d);
  });
  const viewOpen=!document.querySelector('#chatView')?.classList.contains('hidden');
  if(viewOpen){
    let changed=false; msgs.forEach(c=>{ if(markEntryRead(c)) changed=true; });
    // Accuse de lecture serveur : l'expediteur voit "lu " jaune
    msgs.forEach(c=>{
      if(c.me||!c._sid||!authToken) return;
      if(!window._readSent) window._readSent=new Set();
      if(window._readSent.has(c._sid)) return;
      window._readSent.add(c._sid);
      apiFetch('/api/messages/'+encodeURIComponent(c._sid)+'/read','POST',{}).catch(()=>{ window._readSent.delete(c._sid); });
    });
    if(changed){
      saveChat(); saveReadSids();
      if(state.unreadMsg){ state.unreadMsg=0; updateBadge(); }
      renderConvList();
    }
  }
  box.scrollTop=box.scrollHeight;
}
function isSosText(t){ return /^\s*(?:\u{1F6A8}\s*)?SOS/iu.test(String(t||'')); }

/* ---------------- Options de message (style WhatsApp) ---------------- */
let msgMenuTarget=null, pendingForward=null;
function openMsgMenu(c){
  msgMenuTarget=c;
  const em=$('#msgMenuEmoji');
  if(em){
    const cur=(c.reactors||{})[state.myAccountId||'vous'];
    em.querySelectorAll('[data-emoji]').forEach(b=>b.classList.toggle('active', b.dataset.emoji===cur));
  }
  $('#msgMenu').classList.remove('hidden');
}
function closeMsgMenu(){ $('#msgMenu').classList.add('hidden'); msgMenuTarget=null; }
function toggleReaction(c, emoji){
  if(!c) return;
  if(!c.reactors) c.reactors={};
  const me=state.myAccountId||'vous';
  const cur=c.reactors[me];
  if(cur===emoji) delete c.reactors[me]; else c.reactors[me]=emoji;
  saveChat(); renderChat();
  if(c._sid&&authToken) apiFetch('/api/messages/'+c._sid,'PATCH',{react:cur===emoji?null:emoji}).catch(()=>{});
}
function startReply(c){
  if(!c) return;
  state.reply={ who:c.me?'Vous':(c.who||'Membre'), text:c.text };
  $('#chatReplyWho').textContent='Réponse à '+state.reply.who;
  $('#chatReplyText').textContent=state.reply.text;
  $('#chatReplyBar').classList.remove('hidden');
  const inp=$('#chatInput'); if(inp){ inp.focus(); }
}
function cancelReply(){
  state.reply=null;
  const b=$('#chatReplyBar'); if(b) b.classList.add('hidden');
}
function deleteLocalMessage(c){
  const i=state.chat.indexOf(c);
  if(i<0) return;
  if(!confirm('Supprimer ce message pour vous ? Il restera visible pour les autres membres.')) return;
  state.chat.splice(i,1); saveChat(); renderChat(); renderConvList();
  toast('Message supprimé','Supprimé uniquement de votre appareil.');
}
function openForward(c){
  if(!c) return;
  pendingForward=c.text;
  renderForwardList();
  openModal('forwardModal');
}
function renderForwardList(){
  const wrap=$('#forwardList'); if(!wrap) return; wrap.innerHTML='';
  let grpName='Toute la famille';
  try{ if(typeof circleNames!=='undefined'&&circleNames[state.circle]) grpName=circleNames[state.circle]; }catch(e){}
  const rows=[{key:'all',name:grpName,photo:'/family-avatar.png?v=52',color:'#0aa877'}];
  MEMBERS.filter(m=>m.id!=='vous'&&inCircle(m)).forEach(m=>rows.push({key:m.id,name:m.name,html:avatarInner(m),color:m.color}));
  rows.forEach(r=>{
    const b=document.createElement('button'); b.className='conv-row';
    b.innerHTML=`<span class="m-avatar" style="--c:${r.color};width:46px;height:46px;flex:0 0 auto">${r.key==='all'?groupAvatarInner():r.html}</span>
      <span class="conv-main"><span class="conv-name">${escHtml(r.name)}</span><span class="conv-preview">Transférer ici</span></span>
      <span class="conv-meta">${uiIcon('arrow-right')}</span>`;
    b.onclick=()=>{
      const txt=pendingForward; if(!txt) return;
      closeModal('forwardModal');
      const mm=r.key!=='all'?MEMBERS.find(x=>x.id===r.key):null;
      pushChat('Vous',txt,true,null,r.key,'vous');
      postMessageToServer(txt,mm&&mm.serverId?mm.serverId:'all',state.chat[state.chat.length-1]);
      toast('Transféré','Message envoyé à '+r.name+'.');
      pendingForward=null;
    };
    wrap.appendChild(b);
  });
}
$('#msgMenu').addEventListener('click',e=>{ if(e.target.id==='msgMenu') closeMsgMenu(); });
$('#msgMenuEmoji').querySelectorAll('[data-emoji]').forEach(b=>b.onclick=()=>{
  toggleReaction(msgMenuTarget,b.dataset.emoji); closeMsgMenu();
});
$('#msgMenu').querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{
  const c=msgMenuTarget; const act=b.dataset.act; closeMsgMenu();
  if(!c) return;
  if(act==='reply') startReply(c);
  else if(act==='copy'){
    navigator.clipboard.writeText(c.text).then(()=>toast('Copié','Le message est dans le presse-papiers.')).catch(()=>toast('Copie impossible','Sélectionnez le texte à la main.'));
  }
  else if(act==='forward') openForward(c);
  else if(act==='info'){
    const t=c.time instanceof Date?c.time:new Date(c.time);
    toast('Détails', 'De '+escHtml(c.who)+(c.me?' (vous)':'')+' · '+t.toLocaleString('fr-FR')+(c._sid?' · reçu par le serveur':' · local'));
  }
  else if(act==='delete') deleteLocalMessage(c);
});
$('#chatReplyCancel').onclick=cancelReply;
document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeMsgMenu(); });
function convEntries(key){ return state.chat.filter(c=>(c.to||'all')===key && !isSosText(c.text)); }
function convUnread(key){ return convEntries(key).filter(c=>!c.me&&!c._read).length; }
function renderConvList(){
  const wrap=$('#chatConvList'); if(!wrap) return;
  let grpName='Toute la famille';
  try{ if(typeof circleNames!=='undefined'&&circleNames[state.circle]) grpName=circleNames[state.circle]; }catch(e){}
  const items=[{key:'all',name:grpName,color:'#0aa877',icon:'',photo:'/family-avatar.png?v=52'}];
  MEMBERS.filter(m=>m.id!=='vous'&&inCircle(m)).forEach(m=>items.push({key:m.id,name:m.name,fn:m.fn,photo:m.photo,html:avatarInner(m),color:m.color}));
  wrap.innerHTML='';
  // Tri : conversations avec nouveaux messages non lus en premier, puis message le plus recent en haut
  const ranked=items.map(f=>{
    const entries=convEntries(f.key);
    const last=entries[entries.length-1]||null;
    let lastT=0;
    entries.forEach(c=>{ const t=(c.time instanceof Date?c.time:new Date(c.time)).getTime(); if(t>lastT) lastT=t; });
    if(last){ const lt=(last.time instanceof Date?last.time:new Date(last.time)).getTime(); if(lt>lastT) lastT=lt; }
    return {f,last,unread:convUnread(f.key),lastT};
  }).sort((a,b)=>(b.unread>0)-(a.unread>0) || (b.lastT-a.lastT));
  ranked.forEach(({f,last,unread})=>{
    const row=document.createElement('button'); row.className='conv-row'+(unread?' has-unread':''); row.dataset.conv=f.key;
    row.innerHTML=`<span class="m-avatar" style="--c:${f.color};width:46px;height:46px;flex:0 0 auto">${f.key==='all'?groupAvatarInner():(f.html||escHtml((f.fn||f.name||'?')[0].toUpperCase()))}</span>
      <span class="conv-main"><span class="conv-name">${escHtml(f.name)}</span><span class="conv-preview">${last?escHtml((last.me?'Vous : ':'')+last.text):'Aucun message'}</span></span>
      <span class="conv-meta">${last?fmtTime(last.time instanceof Date?last.time:new Date(last.time)):''}${unread?`<b class="conv-badge">${unread}</b>`:''}<span class="conv-chev">›</span></span>`;
    row.onclick=()=>openChatWith(f.key);
    wrap.appendChild(row);
  });
  const on=$('#chatOnline'); if(on){ const n=MEMBERS.filter(m=>!m.offline).length; on.textContent=n+' en ligne'; }
}
function fillChatRecipients(){ renderConvList(); }
function renderNewChatList(){
  const wrap=$('#newChatList'); if(!wrap) return; wrap.innerHTML='';
  let grpName='Toute la famille';
  try{ if(typeof circleNames!=='undefined'&&circleNames[state.circle]) grpName=circleNames[state.circle]; }catch(e){}
  const rows=[{key:'all',name:grpName,photo:'/family-avatar.png?v=52',color:'#0aa877'}];
  MEMBERS.filter(m=>m.id!=='vous'&&inCircle(m)).forEach(m=>rows.push({key:m.id,name:m.name,html:avatarInner(m),color:m.color}));
  rows.forEach(r=>{
    const b=document.createElement('button'); b.className='conv-row';
    const has=convEntries(r.key).length>0;
    b.innerHTML=`<span class="m-avatar" style="--c:${r.color};width:46px;height:46px;flex:0 0 auto">${r.key==='all'?groupAvatarInner():r.html}</span>
      <span class="conv-main"><span class="conv-name">${escHtml(r.name)}</span><span class="conv-preview">${has?'Conversation existante':'Nouvelle conversation'}</span></span>
      <span class="conv-meta">＋</span>`;
    b.onclick=()=>{ closeModal('newChatModal'); openChatWith(r.key); };
    wrap.appendChild(b);
  });
  if(rows.length<=1) wrap.insertAdjacentHTML('beforeend','<p class="hint">Aucun autre proche dans votre famille pour le moment.</p>');
}
$('#btnNewChat').onclick=()=>{ renderNewChatList(); openModal('newChatModal'); };
function openChatWith(key){
  state.chatTo=key||'all';
  cancelReply();
  const m=key==='all'?null:MEMBERS.find(x=>x.id===key);
  $('#chatListView').classList.add('hidden');
  $('#chatView').classList.remove('hidden');
  const av=$('#chatHeadAvatar');
  if(m){ av.style.setProperty('--c',m.color); av.innerHTML=avatarInner(m); }
  else { av.style.setProperty('--c','#0aa877'); av.innerHTML=groupAvatarInner(); }
  $('#chatHeadName').textContent=m?m.name:(circleNames[state.circle]||'Toute la famille');
  $('#chatHeadHint').textContent=m?'Discussion privée':'Discussion de groupe';
  const inp=$('#chatInput');
  if(inp){ inp.placeholder=m?('Message à '+m.fn+'…'):'Message au famille…'; }
  renderChat();
}
function closeChatToList(){
  cancelReply();
  state.chat.forEach(c=>{ if((c.to||'all')===state.chatTo) markEntryRead(c); });
  saveChat(); saveReadSids();
  if(state.unreadMsg){ state.unreadMsg=0; updateBadge(); }
  const cv=$('#chatView'); if(cv) cv.classList.add('hidden');
  const lv=$('#chatListView'); if(lv) lv.classList.remove('hidden');
  renderConvList();
}
$('#btnChatBack').onclick=closeChatToList;
$('#btnChatClose').onclick=()=>{ closeChatToList(); switchView('accueil'); };
function updateChatHint(){ /* remplacé par l'en-tête de conversation */ }
(function initChat(){
  let stored=null;
  try{ stored=JSON.parse(localStorage.getItem(LS_CHAT)||'null'); }catch(e){}
  if(Array.isArray(stored)&&stored.length){
    state.chat=stored.map(c=>({...c,time:new Date(c.time)}));
  }
})();

/* ---------------- Barre latérale / navigation ---------------- */
/* v398 : memoire des ecrans precedents pour la fleche retour (revenir au menu precedent, pas quitter) */
let _viewHistory=[], _viewFromPlus=false;
function currentViewName(){ const v=document.querySelector('#panel .view.active'); return (v&&v.dataset.view)||'accueil'; }
function goBackToPreviousMenu(){
  const cur=currentViewName();
  const phone=!!(window.matchMedia&&window.matchMedia('(max-width:899px)').matches);
  if(_viewFromPlus){ _viewFromPlus=false; switchView('accueil',{skipHistory:true,clean:true}); openModal('moreSheet'); return; } // v409 : retour au menu Plus sur carte plein ecran par defaut
  while(_viewHistory.length){ const prev=_viewHistory.pop(); if(prev&&prev!==cur){ switchView(prev,{skipHistory:true,clean: prev==='accueil'}); return; } }
  switchView('accueil',{skipHistory:true,clean:true});
}
function switchView(name, opts){
  document.body.classList.toggle('map-clean', !!(opts&&opts.clean&&name==='accueil')); // v404 : bouton Carte = panneau masque, carte plein ecran (visages a droite conserves)
  const _cur=currentViewName();
  if(!opts||!opts.skipHistory){
    if(_cur&&name&&_cur!==name){ _viewHistory.push(_cur); if(_viewHistory.length>12) _viewHistory.shift(); }
    _viewFromPlus=!!(opts&&opts.fromPlus);
  }
  if(name && !['accueil','menu','alertes'].includes(name)) state.lastView=name;
  $$('.view').forEach(v=>v.classList.toggle('active', v.dataset.view===name));
  if(name!=='historique'){ document.body.classList.remove('hist-zen'); const _hzBtn=$('#histZenExit'); if(_hzBtn) _hzBtn.classList.add('hidden'); }
  $$('#bottomNav button,#mapNav button').forEach(b=>b.classList.toggle('active', b.dataset.nav===name));
  $('#app').classList.add('map-full'); // la carte reste toujours en plein écran ; les autres vues s'ouvrent en fenêtre centrée
  const mp=$('#mapPlusMenu'); if(mp&&name==='accueil') mp.classList.remove('open');
  const bp=$('#btnMapPlus'); if(bp) bp.classList.toggle('active', name!=='accueil');
  // v420 : ne plus recentrer automatiquement sur soi en revenant a la carte (on garde la position choisie)
  if(name==='historique'){ state.histMode=true; fillHistMembers(); renderHistOverlays(); loadHistoryForSelected().catch(()=>{}); setTimeout(()=>map.invalidateSize(),80); }
  else if(state.histMode && name!=='historique' && !state._keepHist){ exitHist(); }
  if(name==='agenda'){ renderAgenda(); loadAgendaEvents(); }
  if(name==='alertes'){ state.unread=0; state.unreadMsg=0; updateBadge(); loadAlertsServer(); }
  if(name==='messages'){ state.unreadMsg=0; updateBadge(); closeChatToList(); }
  if(name==='membres'){ renderMembersView(); }
  setTimeout(()=>map.invalidateSize(),80);
}
function _navCarteDepuisTrajets(target){
  // v462 : dans Trajets, toucher Carte ne ferme plus la page ; seule la fleche retour la quitte.
  return (target==='accueil' && currentViewName()==='historique');
}
function _navBottomClick(b){
  // v595 : chaque bouton ferme l'autre fenetre ouverte puis affiche son propre contenu
  const ms=$('#moreSheet');
  const plusOpen=!!(ms&&!ms.classList.contains('hidden'));
  if(plusOpen) closeModal('moreSheet');
  if(_navCarteDepuisTrajets(b.dataset.nav)) return;
  if(b.dataset.nav==='membres'){
    if(!plusOpen && currentViewName()==='membres'){ switchView('accueil',{clean:true}); return; }
    switchView('membres'); return;
  }
  switchView(b.dataset.nav, b.dataset.nav==='accueil'?{clean:true}:undefined);
}
$$('#bottomNav button[data-nav]').forEach(b=>b.onclick=()=>_navBottomClick(b)); // v404 : Carte masque le panneau-liste ; v593 : Famille affiche/masque ; v595 : un seul menu a la fois
$$('#mapNav button[data-nav]').forEach(b=>b.onclick=()=>_navBottomClick(b));
$$('.menu-card[data-nav]').forEach(b=>b.onclick=()=>switchView(b.dataset.nav));
const _btnMapPlus=$('#btnMapPlus'); if(_btnMapPlus) _btnMapPlus.onclick=e=>{ e.stopPropagation(); $('#mapPlusMenu').classList.remove('open'); switchView(state.lastView||'membres'); };
const _msgBubble=$('#msgBubbleBtn'); if(_msgBubble) _msgBubble.onclick=e=>{ e.stopPropagation(); switchView('messages'); };
const _locBtn=$('#btnLocateMe'); if(_locBtn) _locBtn.onclick=()=>{
  const you=MEMBERS[0];
  state.focusId='vous';
  if(you&&you.pos) map.flyTo([you.pos.lat,you.pos.lng],16,{duration:.7});
  locateRealNow(false);
};
$('#menuSettings').onclick=()=>{ applyCircleNames(); openModal('settingsModal'); loadBatteryShortcut(); };
$('#mpClose').onclick=e=>{ e.stopPropagation(); $('#mapPlusMenu').classList.remove('open'); };
document.addEventListener('click',e=>{ const m=$('#mapPlusMenu'); if(m&&m.classList.contains('open')&&!e.target.closest('#mapNav')) m.classList.remove('open'); });
$('#btnCloseWindow').onclick=()=>switchView('accueil');
const _btnTopMore=$('#btnTopMore');
if(_btnTopMore) _btnTopMore.onclick=e=>{ if(e) e.stopPropagation(); toggleMoreSheet(); };
const _btnNavPlus=$('#btnNavPlus');
if(_btnNavPlus) _btnNavPlus.onclick=e=>{ if(e) e.stopPropagation(); toggleMoreSheet(); };
function toggleMoreSheet(){
  // v594 : le bouton Plus affiche la fenetre au premier appui et la masque au second
  // v595 : ouvrir Plus ferme la page Famille (ou toute autre page) pour n'avoir qu'un menu
  const m=$('#moreSheet'); if(!m) return;
  if(m.classList.contains('hidden')){
    if(currentViewName()!=='accueil' || !document.body.classList.contains('map-clean')) switchView('accueil',{clean:true});
    openModal('moreSheet');
  } else closeModal('moreSheet');
}
$$('#moreSheet [data-more-nav]').forEach(b=>b.onclick=()=>{ closeModal('moreSheet'); switchView(b.dataset.moreNav,{fromPlus:true}); }); // v398 : la fleche retour rouvrira ce menu Plus
const _moreSettings=$('#moreSettings');
if(_moreSettings) _moreSettings.onclick=()=>{ closeModal('moreSheet'); applyCircleNames(); openModal('settingsModal'); loadBatteryShortcut(); };
const _moreClose=$('#moreSheet [data-close]');
// Fermer la fenetre ouverte en touchant/cliquant a l'exterieur
let _downInsideWindow=false;
document.addEventListener('pointerdown',e=>{
  _downInsideWindow=!!(e.target&&e.target.closest&&(e.target.closest('#panel')||e.target.closest('.modal')||e.target.closest('#quickMember')||e.target.closest('#memberSheet')||e.target.closest('#msgMenu')||e.target.closest('#mapPlusMenu')||e.target.closest('#toasts')||e.target.closest('#splash')||e.target.closest('#mapNav')||e.target.closest('#btnHeaderBell')));
},true);
document.addEventListener('click',e=>{
  if(_downInsideWindow) return;
  if(e.target&&e.target.closest&&e.target.closest('#btnHeaderBell')) return;
  const app=$('#app'); if(!app||!app.classList.contains('map-full')) return;
  const active=document.querySelector('.view.active');
  if(!active||active.dataset.view==='accueil') return;
  if(active.dataset.view==='historique') return; // v463 : toucher la carte garde la page Trajets ouverte
  if(document.querySelector('.modal:not(.hidden)')) return;
  if(e.target.closest('#panel')||e.target.closest('.modal')||e.target.closest('#quickMember')||e.target.closest('#memberSheet')||e.target.closest('#msgMenu')||e.target.closest('#mapPlusMenu')||e.target.closest('#toasts')||e.target.closest('#splash')) return;
  switchView('accueil');
});
$('#circleSelect').addEventListener('change', e=>{
  state.circle=e.target.value;
  Object.keys(markers).forEach(k=>{ map.removeLayer(markers[k]); delete markers[k]; });
  $('#memberSheet').classList.add('hidden'); state.selected=null;
  fillHistMembers(); renderMembers(); renderRail(); renderDrivers(); syncMarkers(); fitFamily(); applyCircleNames();
  toast('Famille : '+e.target.selectedOptions[0].textContent.replace(/^[^\w]+/,''));
});
$('#btnClearAlerts').onclick=()=>{ state.alerts=[]; state.unread=0; updateBadge(); renderAlerts(); if(authToken) apiFetch('/api/alerts','DELETE').catch(()=>{}); };

/* ---------------- Modals ---------------- */
function openModal(id){ $('#'+id).classList.remove('hidden'); }
function closeModal(id){ $('#'+id).classList.add('hidden'); }
$$('[data-close]').forEach(b=>b.onclick=()=>{ if(b.dataset.close==='sosModal') cancelSos(); else if(b.dataset.close==='navConfirmModal') cancelNavConfirm(); else if(b.dataset.close==='shareConsentModal') resolveShareConsent(false); else closeModal(b.dataset.close); });
$$('.modal').forEach(m=>m.addEventListener('click',e=>{ if(e.target===m){ if(m.id==='sosModal') cancelSos(); else { if(m.id==='navConfirmModal') _pendingNav=null; m.classList.add('hidden'); } } }));
(()=>{ const ok=$('#navConfirmOk'); if(ok) ok.onclick=confirmNavConfirm; })();
(()=>{ const st=$('#navPreviewStart'); if(st) st.onclick=confirmNavConfirm; const cn=$('#navPreviewCancel'); if(cn) cn.onclick=cancelNavConfirm; })();
$('#btnHeaderBell').onclick=()=>switchView('alertes');
$('#btnHeaderSettings').onclick=()=>{ try{ if(typeof currentViewName==='function' && currentViewName()==='messages'){ switchView('accueil',{skipHistory:true,clean:true}); return; } }catch(e){} goBackToPreviousMenu(); }; // v579 : X de la page Messages = fermer vers la carte
$('#btnFamilleClose').onclick=()=>{ switchView('accueil',{clean:true}); }; // v418 : croix de fermeture de la page Famille
$('#btnSettingsMenu').onclick=()=>{ $('#mapPlusMenu').classList.remove('open'); applyCircleNames(); openModal('settingsModal'); loadBatteryShortcut(); };
async function loadBatteryShortcut(){
  const box=$('#batteryShortcutBox'); if(!box) return;
  if(!authToken){ box.classList.add('hidden'); return; }
  try{
    const r=await apiFetch('/api/battery/token');
    $('#batteryShortcutUrl').value=location.origin+'/api/battery';
    $('#batteryShortcutToken').value=r.token||'';
    box.classList.remove('hidden');
  }catch(e){ box.classList.add('hidden'); }
}
$('#btnCopyBatteryShortcut').onclick=async()=>{
  const txt='Adresse : '+$('#batteryShortcutUrl').value+'\nJeton : '+$('#batteryShortcutToken').value;
  try{ await navigator.clipboard.writeText(txt); toast('Copié','Adresse et jeton copiés pour le Raccourci iOS.'); }
  catch(e){ toast('Copie impossible','Sélectionnez les champs et copiez manuellement.'); }
};
/* Bouton "Ajouter un membre" et formulaire : voir le module Auth / Invitations ci-dessous. */
function syncSettingsUI(){
  $('#setSound').checked=state.settings.sound; $('#setBatteryAlerts').checked=state.settings.battery;
  $('#setDriving').checked=state.settings.driving; $('#setArrive').checked=state.settings.arriveAlerts;
  $('#setLeave').checked=state.settings.leaveAlerts; $('#setPerimeter').checked=state.settings.perimeterAlerts;
  $('#setPhoneOff').checked=state.settings.phoneOffAlerts;
  const pr0=$('#perimeterRange'); if(pr0) pr0.value=Math.max(20,Math.min(2000,Math.round((state.settings.perimeterKm||2)*1000)));
  const rc=$('#btnRenameCircle'); if(rc) rc.classList.toggle('hidden',!isParentLike());
  syncPerimeterPills();
  updateBellState();
}
function syncPerimeterPills(){
  const rg=$('#perimeterRange'), vl=$('#perimeterVal'); if(!rg) return;
  const m=Math.max(20,Math.min(2000,Math.round(+rg.value||2000)));
  if(+rg.value!==m) rg.value=m;
  if(vl) vl.textContent=fmtDist(m);
}
(function initSettingsMock(){
  const rg0=$('#perimeterRange');
  if(rg0) rg0.addEventListener('input',syncPerimeterPills);
  $$('.set-side-btn').forEach(btn=>btn.onclick=()=>{
    $$('.set-side-btn').forEach(x=>x.classList.toggle('active',x===btn));
    const t=document.getElementById(btn.dataset.setscroll);
    if(t) t.scrollIntoView({behavior:'smooth',block:'start'});
  });
  const adv=$('#setAdvBody');
  if(adv){ ['#batteryShortcutBox','#pushDiagStatus'].forEach(sel=>{ const el=$(sel); if(el) adv.appendChild(el); }); }
  syncPerimeterPills();
})();
$('#btnSaveSettings').onclick=()=>{
  state.settings.sound=$('#setSound').checked; state.settings.battery=$('#setBatteryAlerts').checked; state.settings.driving=$('#setDriving').checked;
  state.settings.arriveAlerts=$('#setArrive').checked; state.settings.leaveAlerts=$('#setLeave').checked;
  state.settings.perimeterAlerts=$('#setPerimeter').checked; state.settings.perimeterKm=(Math.max(20,Math.min(2000,Math.round(+($('#perimeterRange')?.value||2000)))))/1000;
  state.settings.phoneOffAlerts=$('#setPhoneOff').checked;
  saveSettings(); updateBellState();
  for(const k in perimeterInside) delete perimeterInside[k];
  drawPerimeter();
  closeModal('settingsModal');
  toast('Réglages enregistrés', state.settings.perimeterAlerts?`Alerte de départ autour de la maison : ${fmtDist(state.settings.perimeterKm*1000)}`:'Vos préférences sont enregistrées.');
};

/* Cloche de la carte : arrêter / réactiver les bips (même réglage que Réglages) */
function updateBellState(){
  const b=$('#btnMapBell'); if(!b) return;
  const muted=!state.settings.sound;
  b.classList.toggle('muted', muted);
  b.title=muted?'Bips arrêtés — touchez pour réactiver le son':'Son activé — touchez pour arrêter les bips';
  const ic=$('#bellIcon'); if(ic) ic.innerHTML=uiIcon(muted?'bell-off':'bell');
}
$('#btnMapBell').onclick=()=>{
  state.settings.sound=!state.settings.sound;
  saveSettings(); updateBellState();
  const chk=$('#setSound'); if(chk) chk.checked=state.settings.sound;
  toast(state.settings.sound?'Bips activés':'Bips arrêtés', state.settings.sound?'Les alertes sonneront à nouveau.':'Plus aucun bip lors des alertes.');
  if(state.settings.sound) beep(1180);
};

/* Lieux */
let pmPlaceId=null;
// Badge fixe a 1000 m ; le curseur et le champ modifient et enregistrent le rayon
(function(){
  const num=$('#pmRadius'), rg=$('#pmRadiusRange'), vl=$('#pmRadiusVal');
  if(!num||!rg) return;
  const clamp=v=>{ const n=Math.round(+v); if(!Number.isFinite(n)) return PLACE_RADIUS_DEFAULT; return Math.max(PLACE_RADIUS_MIN,Math.min(PLACE_RADIUS_MAX,n)); };
  const sync=(v,src)=>{ const r=clamp(+v); if(src!==num) num.value=r; if(src!==rg) rg.value=r; if(vl) vl.textContent=fmtRadius(r); };
  sync(num.value,null);
  rg.addEventListener('input',e=>sync(e.target.value,rg));
  num.addEventListener('input',e=>sync(e.target.value,num));
  num.addEventListener('change',e=>sync(e.target.value,null));
})();
function openPlaceMembersModal(p){
  if(authToken&&!isParentLike()){ toast('Réservé au Parent','Seul le parent peut modifier un lieu.'); return; }
  state.placeManualPin=false;
  pmPlaceId=p.id;
  const pmNameEl=$('#pmPlaceName'); if(pmNameEl) pmNameEl.textContent=p.name;
  $('#pmName').value=p.name;
  $('#pmAddress').value=p.address||addrFor(p.lat,p.lng);
  const pmR=$('#pmRadius'); if(pmR){ const _rr=+p.radius; const rv=Number.isFinite(_rr)&&_rr>0?Math.max(PLACE_RADIUS_MIN,Math.min(PLACE_RADIUS_MAX,Math.round(_rr))):PLACE_RADIUS_DEFAULT; pmR.value=rv; pmR.disabled=false; pmR.readOnly=false; const rg=$('#pmRadiusRange'); if(rg){ rg.value=rv; rg.disabled=false; } const vl=$('#pmRadiusVal'); if(vl) vl.textContent=fmtRadius(rv); }
  $('#pmAddrStatus').textContent=`Position actuelle du lieu : ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} · rayon ${fmtRadius(placeRadiusMeters(p))}. Vous êtes à ${fmtDist(haversine(MEMBERS[0].pos,p))} du lieu.`;  const wrap=$('#pmList'); wrap.innerHTML='';
  MEMBERS.filter(inCircle).forEach(m=>{
    const concerned=!p.memberIds||p.memberIds.includes(m.id);
    const lab=document.createElement('label'); lab.className='member-check'; lab.dataset.mid=m.id;
    lab.innerHTML=`<input type="checkbox" ${concerned?'checked':''}><span class="pm-av mini" style="--c:${m.color}">${avatarInner(m)}</span><span class="pm-mname">${escHtml(m.fn)}</span><span class="pm-check">✓</span>`;
    const inp=lab.querySelector('input');
    inp.onchange=()=>{
      if(!p.memberIds) p.memberIds=MEMBERS.map(x=>x.id);
      if(inp.checked){ if(!p.memberIds.includes(m.id)) p.memberIds.push(m.id); }
      else p.memberIds=p.memberIds.filter(x=>x!==m.id);
      insidePlace[`${m.id}:${p.id}`]=haversine(m.pos,p)<=placeRadiusMeters(p);
      savePlaces(); renderPlaces();
    };
    wrap.appendChild(lab);
  });
  openModal('placeMembersModal');
}
function resetPlaceAlertState(p){
  Object.keys(insidePlace).forEach(k=>{ if(k.endsWith(':'+p.id)) delete insidePlace[k]; });
  if(isHomePlace(p)){ for(const k in perimeterInside) delete perimeterInside[k]; drawPerimeter(); }
}
$('#btnSavePlaceAddr').onclick=async()=>{
  const p=places.find(x=>x.id===pmPlaceId); if(!p) return;
  const addr=$('#pmAddress').value.trim();
  const newName=$('#pmName').value.trim();
  if(!newName){ const msg='Le nom du lieu est requis.'; $('#pmAddrStatus').textContent=msg; try{ toast('Nom du lieu requis','Écrivez un nom avant d’enregistrer.'); }catch(e){} return; }
  if(!addr){ const msg='Écrivez une adresse avant d’enregistrer.'; $('#pmAddrStatus').textContent=msg; try{ toast('Adresse requise','Écrivez une adresse avant d’enregistrer.'); }catch(e){} return; }
  const newRadius=parseInt(($('#pmRadius')?.value||''),10);
  if(isNaN(newRadius)||newRadius<PLACE_RADIUS_MIN||newRadius>PLACE_RADIUS_MAX){ const msg='Rayon de détection invalide : entrez une valeur de 10 m à 500 m.'; $('#pmAddrStatus').textContent=msg; try{ toast('Rayon invalide','Entrez une valeur entre 10 m et 500 m.'); }catch(e){} const pr=$('#pmRadius'); if(pr){ pr.focus(); pr.select(); } return; }
  const btn=$('#btnSavePlaceAddr'); const oldHtml=btn.innerHTML;
  const manualPin=!!state.placeManualPin;
  btn.disabled=true; btn.textContent=manualPin?'Enregistrement…':'Recherche de l’adresse…';
  try{
    const wasMaison=isHomePlace({name:newName})||isHomePlace(p);
    p.name=newName; p.address=addr; p.radius=newRadius;
    p.memberIds=[...document.querySelectorAll('#pmList input:checked')].map(i=>i.closest('label')?.dataset.mid).filter(Boolean);
    resetPlaceAlertState(p); if(wasMaison) drawPerimeter();
    if(!manualPin){
      // Position saisie par adresse : on la géocode (recadrée autour de la position réelle).
      const g=await geocodeAddressSmart(addr);
      if(g){ p.lat=g.lat; p.lng=g.lng; resetPlaceAlertState(p); if(wasMaison) drawPerimeter(); }
    }
    // La position choisie a la main fait foi : coordonnees conservees au metre pres.
    state.placeManualPin=false;
    savePlaces(); drawPlaces(); renderPlaces();
    closeModal('placeMembersModal');
    toast('Lieu modifié', `${p.name} · ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} · ${p.memberIds.length} membre(s) concerné(s)`);
  } finally { btn.disabled=false; btn.innerHTML=oldHtml; }
};
const _btnDeletePlace=$('#btnDeletePlace');
if(_btnDeletePlace) _btnDeletePlace.onclick=()=>{
  if(!isParentLike()){ toast('Réservé au parent','Seul le parent peut supprimer un lieu.'); return; }
  const p=places.find(x=>x.id===pmPlaceId); if(!p) return;
  if(!confirm('Supprimer le lieu « '+p.name+' » ?')) return;
  places=places.filter(x=>x.id!==p.id);
  savePlaces(); drawPlaces(); renderPlaces();
  closeModal('placeMembersModal');
  toast('Lieu supprimé', p.name+' a été retiré de vos lieux.');
};
$('#btnPickPlaceLoc').onclick=()=>{
  const p=places.find(x=>x.id===pmPlaceId); if(!p) return;
  // Effacer l'ancien famille + marqueur avant de choisir la nouvelle position
  if(placeLayers[p.id]){ map.removeLayer(placeLayers[p.id]); delete placeLayers[p.id]; }
  if(placeMarkers[p.id]){ map.removeLayer(placeMarkers[p.id]); delete placeMarkers[p.id]; }
  showOnlyMap();
  state.pickingPlace=true;
  toast('Nouvelle localisation',`Touchez la carte pour placer « ${p.name} » ici.`);
  map.once('click', async e=>{
    state.pickingPlace=false;
    p.lat=e.latlng.lat; p.lng=e.latlng.lng;
    // Position choisie a la main : elle fait foi (pas de re-geocodage a l'enregistrement).
    state.placeManualPin=true;
    const text=await reverseGeocode(p.lat,p.lng);
    p.address=text;
    resetPlaceAlertState(p);
    savePlaces(); drawPlaces(); renderPlaces();
    toast('Localisation mise à jour', text.slice(0,70));
    openPlaceMembersModal(p);
    state.placeManualPin=true; // la position touchee fait foi a l'enregistrement
    const st=$('#pmAddrStatus'); if(st) st.textContent=`Position choisie sur la carte : ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} (conservée telle quelle).`;
  });
};
function fillPlaceMemberChecks(){
  const wrap=$('#placeMembers'); if(!wrap) return;
  wrap.innerHTML='';
  MEMBERS.filter(inCircle).forEach(m=>{
    const lab=document.createElement('label'); lab.className='member-check';
    lab.innerHTML=`<input type="checkbox" value="${m.id}" checked><span class="mini" style="--c:${m.color}">${avatarInner(m)}</span>${m.fn}`;
    wrap.appendChild(lab);
  });
}
$('#btnAddPlace').onclick=()=>{ state.placePos=null; state.placeGeo=null; fillPlaceMemberChecks(); const n=$('#placeName'); if(n) n.value=''; const ad=$('#placeAddress'); if(ad) ad.value=''; const ph=$('#placePosHint'); if(ph) ph.textContent='Choisissez où se trouve ce lieu : « Je suis ici » ou « Choisir sur la carte ».'; openModal('placeModal'); };
(function initPlaceSimple(){
  const labels={maison:'Maison',ecole:'École',travail:'Travail',autre:''};
  const icons={maison:'home',ecole:'school',travail:'work',autre:'pin'};
  let ptype='maison';
  window._getPlaceType=()=>({type:ptype,label:labels[ptype],icon:icons[ptype]});
  const btns=$$('#placeModal .place-type');
  btns.forEach(b=>b.onclick=()=>{
    btns.forEach(x=>x.classList.toggle('active',x===b));
    ptype=b.dataset.ptype;
    const inp=$('#placeName');
    if(inp){ const cur=inp.value.trim(); if(!cur || Object.values(labels).includes(cur)) inp.value=labels[ptype]||''; if(ptype==='autre') inp.focus(); }
  });
  const more=$('#btnPlaceMore'), box=$('#placeMoreOptions');
  if(more&&box) more.onclick=()=>{
    const open=!box.classList.toggle('hidden');
    more.setAttribute('aria-expanded',open?'true':'false');
    more.textContent=open?'Masquer les réglages':'Plus de réglages (adresse, rayon, alertes, proches)';
  };
  const here=$('#btnPlaceHere');
  if(here) here.onclick=async()=>{
    const you=MEMBERS[0];
    if(!you||!you.pos){ toast('Ma position','Activez d’abord « Ma position » sur la carte.'); return; }
    state.placePos={lat:you.pos.lat,lng:you.pos.lng}; state.placeGeo=null;
    const ph=$('#placePosHint'); if(ph) ph.textContent='Position : ma position actuelle.';
    const st=$('#placeAddrStatus'); if(st) st.textContent='Position prise depuis « Ma position ».';
    try{ const text=await reverseGeocode(you.pos.lat,you.pos.lng); if(text){ const ad=$('#placeAddress'); if(ad) ad.value=text; state.placeGeo={text,lat:you.pos.lat,lng:you.pos.lng}; } }catch(e){}
    toast('Je suis ici','Ce lieu sera placé à votre position.');
  };
})();
// Badge dynamique (m / km) ; le curseur et le champ enregistrent le rayon
$('#placeRadius').oninput=e=>{ const v=+e.target.value; $('#placeRadiusVal').textContent=fmtRadius(v); const n=$('#placeRadiusNum'); if(n) n.value=e.target.value; };
const placeRadiusNumEl=$('#placeRadiusNum');
if(placeRadiusNumEl){
  const applyRadiusNum=()=>{
    let v=parseInt(placeRadiusNumEl.value,10);
    if(isNaN(v)){ v=PLACE_RADIUS_DEFAULT; }
    v=Math.max(PLACE_RADIUS_MIN,Math.min(PLACE_RADIUS_MAX,v));
    placeRadiusNumEl.value=v;
    $('#placeRadius').value=v;
    $('#placeRadiusVal').textContent=fmtRadius(v);
  };
  placeRadiusNumEl.addEventListener('input',applyRadiusNum);
  placeRadiusNumEl.addEventListener('change',applyRadiusNum);
}
async function geocodeAddress(text){
  try{
    const r=await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr&q=${encodeURIComponent(text)}`);
    const j=await r.json();
    if(Array.isArray(j)&&j.length) return { lat:+j[0].lat, lng:+j[0].lon, text:j[0].display_name };
  }catch(e){}
  return null;
}
/* Géocodage mondial : la recherche privilégie d'abord la zone où se trouve
   réellement l'utilisateur (GPS), sinon le Maroc par défaut, puis bascule
   sur une recherche mondiale sans restriction si aucun résultat. */
function geoBiasBox(){
  const you=MEMBERS[0];
  if(you && you.real && Number.isFinite(you.pos?.lat) && Number.isFinite(you.pos?.lng)){
    const d=2.5; // ~275 km autour de la position réelle
    return `${(you.pos.lng-d).toFixed(3)},${(you.pos.lat+d).toFixed(3)},${(you.pos.lng+d).toFixed(3)},${(you.pos.lat-d).toFixed(3)}`;
  }
  return '-17.5,36.5,-0.5,20.5'; // Maroc par défaut (Casablanca)
}
async function geocodeAddressSmart(text){
  const base='https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr';
  try{
    const r=await fetch(`${base}&viewbox=${geoBiasBox()}&bounded=0&q=${encodeURIComponent(text)}`);
    const j=await r.json();
    if(Array.isArray(j)&&j.length) return { lat:+j[0].lat, lng:+j[0].lon, text:j[0].display_name };
  }catch(e){}
  return geocodeAddress(text);
}
$('#btnDetectPlaceAddr').onclick=()=>{
  const st=$('#placeAddrStatus');
  if(!navigator.geolocation){ st.textContent='Géolocalisation non disponible sur cet appareil. Écrivez l’adresse ou placez le lieu sur la carte.'; return; }
  st.textContent='Détection de votre position en cours…';
  navigator.geolocation.getCurrentPosition(async p=>{
    const lat=p.coords.latitude, lng=p.coords.longitude;
    const text=await reverseGeocode(lat,lng);
    state.placePos={lat,lng}; state.placeGeo={text,lat,lng};
    $('#placeAddress').value=text;
    if(pickMarker) map.removeLayer(pickMarker);
    pickMarker=L.marker([lat,lng]).addTo(map).bindPopup('<b>'+text+'</b>');
    $('#placePosHint').textContent='Position détectée : '+text;
    st.textContent='Position détectée — adresse remplie automatiquement.';
  },()=>{ st.textContent='Localisation refusée. Autorisez-la dans le navigateur, ou écrivez l’adresse / placez le lieu sur la carte.'; },{enableHighAccuracy:true,timeout:10000});
};
function showOnlyMap(){
  try{ switchView('accueil'); }catch(e){}
  ['placeModal','placeMembersModal','placeSearchModal','memberSheet'].forEach(id=>{ const el=document.getElementById(id); if(el&&id!=='memberSheet') el.classList.add('hidden'); });
  const ms=$('#memberSheet'); if(ms) ms.classList.add('hidden');
  hideQuickMember();
  setTimeout(()=>{ try{ map.invalidateSize(); }catch(e){} },80);
}
function startPickPlace(){
  if(pickMarker){ map.removeLayer(pickMarker); pickMarker=null; }
  showOnlyMap(); state.pickingPlace=true;
  toast('Localiser dans la carte','Touchez l’emplacement du lieu sur la carte.');
  map.once('click', async e=>{
    state.placePos={lat:e.latlng.lat,lng:e.latlng.lng}; state.pickingPlace=false;
    if(pickMarker) map.removeLayer(pickMarker);
    pickMarker=L.marker([e.latlng.lat,e.latlng.lng]).addTo(map);
    const text=await reverseGeocode(e.latlng.lat,e.latlng.lng);
    state.placeGeo={text,lat:e.latlng.lat,lng:e.latlng.lng};
    $('#placeAddress').value=text;
    pickMarker.bindPopup('<b>'+escHtml(text)+'</b>').openPopup();
    $('#placePosHint').textContent='Position choisie : '+text;
    $('#placeAddrStatus').textContent='Adresse remplie depuis la carte — modifiable si besoin.';
    openModal('placeModal');
  });
}
$('#btnPickPlace').onclick=startPickPlace;
$('#btnLocatePlaceMap').onclick=startPickPlace;
async function searchPlaceAddress(){
  const q=($('#psQuery')&&$('#psQuery').value.trim())||($('#placeAddress').value||'').trim();
  if(!q){ toast('Recherche','Écrivez un nom, une adresse ou des coordonnées GPS.'); return; }
  const res=$('#psResults');
  if(res) res.innerHTML='<p class="hint">Recherche en cours…</p>';
  // 1) Coordonnées GPS directes (33.5731,-7.5898)
  const cm=q.match(/(-?\d{1,2}(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)/);
  if(cm){
    const lat=parseFloat(cm[1].replace(',','.'));
    const lng=parseFloat(cm[2].replace(',','.'));
    if(Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180){
      const text=await reverseGeocode(lat,lng);
      applyPlaceSearchResult({lat,lng,text:text||q});
      return;
    }
  }
  // 2) Nom / adresse via OpenStreetMap (Nominatim), 5 résultats
  try{
    const r=await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=fr&viewbox=${geoBiasBox()}&bounded=0&q=${encodeURIComponent(q)}`);
    const j=await r.json();
    if(!Array.isArray(j)||!j.length) throw new Error('none');
    if(res){
      res.innerHTML='';
      j.forEach(item=>{
        const b=document.createElement('button');
        b.className='conv-row'; b.style.width='100%'; b.style.textAlign='left';
        b.innerHTML=`<span class="conv-main"><span class="conv-name">${escHtml(item.display_name.split(',').slice(0,2).join(','))}</span><span class="conv-preview">${escHtml(item.display_name.split(',').slice(2).join(',').slice(0,70))}</span></span>`;
        b.onclick=()=>applyPlaceSearchResult({lat:+item.lat,lng:+item.lon,text:item.display_name});
        res.appendChild(b);
      });
    }
  }catch(e){
    if(res) res.innerHTML='<p class="hint">Aucun résultat. Vérifiez l’orthographe, ou saisissez des coordonnées GPS (ex. 33.5731,-7.5898).</p>';
  }
}
function applyPlaceSearchResult(r){
  state.placePos={lat:r.lat,lng:r.lng}; state.placeGeo={text:r.text,lat:r.lat,lng:r.lng};
  if(pickMarker) map.removeLayer(pickMarker);
  pickMarker=L.marker([r.lat,r.lng]).addTo(map).bindPopup('<b>'+escHtml(r.text)+'</b>').openPopup();
  map.flyTo([r.lat,r.lng],16,{duration:1.1});
  const addr=$('#placeAddress'); if(addr) addr.value=r.text;
  const hint=$('#placePosHint'); if(hint) hint.textContent='Position trouvée : '+r.text;
  const st=$('#placeAddrStatus'); if(st) st.textContent='Emplacement trouvé — vérifiez sur la carte, puis enregistrez.';
  closeModal('placeSearchModal');
  openModal('placeModal');
  toast('Emplacement trouvé', String(r.text).slice(0,70));
}
$('#btnSearchPlaceAddr').onclick=()=>{
  const q=$('#placeAddress').value.trim();
  $('#psQuery').value=q;
  $('#psResults').innerHTML='';
  openModal('placeSearchModal');
  setTimeout(()=>{ const i=$('#psQuery'); if(i){ i.focus(); i.select(); } },120);
};
$('#psRun').onclick=searchPlaceAddress;
$('#psQuery').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); searchPlaceAddress(); } });
$('#placeAddress').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); $('#btnSearchPlaceAddr').click(); } });
$('#btnSavePlace').onclick=async()=>{
  const btn=$('#btnSavePlace'); const oldLabel=btn.textContent;
  btn.disabled=true; btn.textContent='Enregistrement…';
  try{
    const _pt=(typeof window._getPlaceType==='function')?window._getPlaceType():{label:'',icon:'pin'};
    const name=$('#placeName').value.trim()||_pt.label||'Nouveau lieu';
    if(places.some(p=>normalizePlaceName(p&&p.name)===normalizePlaceName(name))){ toast('Lieu déjà existant','Un lieu nommé « '+name+' » existe déjà. Modifiez-le depuis la liste des lieux.'); return; }
    let pos=state.placePos||{lat:map.getCenter().lat,lng:map.getCenter().lng};
    let address=$('#placeAddress').value.trim()||null;
    const fromPick=state.placeGeo && state.placePos && Math.abs(state.placeGeo.lat-pos.lat)<1e-9 && Math.abs(state.placeGeo.lng-pos.lng)<1e-9;
    if(address && !fromPick){
      const g=await geocodeAddress(address);
      if(g) pos={lat:g.lat,lng:g.lng};
    } else if(fromPick){
      address=address||state.placeGeo.text;
    }
    const memberIds=[...document.querySelectorAll('#placeMembers input:checked')].map(i=>i.value);
    places.push({ id:'p'+Date.now(), name, icon:_pt.icon||'pin', lat:pos.lat, lng:pos.lng, address,
      radius:+$('#placeRadius').value, arrive:$('#placeArrive').checked, leave:$('#placeLeave').checked,
      noshow:$('#placeNoShow').checked, enabled:true, memberIds: memberIds.length?memberIds:MEMBERS.map(m=>m.id) });
    savePlaces(); drawPlaces(); renderPlaces(); closeModal('placeModal');
    if(pickMarker){ map.removeLayer(pickMarker); pickMarker=null; }
    state.placePos=null; state.placeGeo=null; $('#placeName').value=''; $('#placeAddress').value='';
    const _po=$('#placeMoreOptions'); if(_po) _po.classList.add('hidden');
    $('#placeAddrStatus').textContent='Si vous écrivez une adresse, le lieu sera placé dessus automatiquement à l’enregistrement. Sinon, utilisez « Placer sur la carte ».';
    toast('Lieu créé',`« ${name} »${address?' · '+address.slice(0,60):''} · alertes activées.`);
    for(const k in insidePlace) delete insidePlace[k];
  } finally { btn.disabled=false; btn.textContent=oldLabel; }
};

/* Bulle */
$('#qaBubble').onclick=()=>openModal('bubbleModal');
$('#bubbleRadius').oninput=e=>{ $('#bubbleRadiusVal').textContent=e.target.value+' km'; const n=$('#bubbleRadiusNum'); if(n) n.value=e.target.value; };
const bubbleRadiusNumEl=$('#bubbleRadiusNum');
if(bubbleRadiusNumEl){
  const applyBubbleNum=()=>{
    let v=parseInt(bubbleRadiusNumEl.value,10);
    if(isNaN(v)) return;
    v=Math.max(1,Math.min(25,v));
    bubbleRadiusNumEl.value=v;
    $('#bubbleRadius').value=v;
    $('#bubbleRadiusVal').textContent=v+' km';
  };
  bubbleRadiusNumEl.addEventListener('input',applyBubbleNum);
  bubbleRadiusNumEl.addEventListener('change',applyBubbleNum);
}
$('#btnActivateBubble').onclick=()=>{
  const mins=+$('#bubbleDuration').value;
  state.bubble={ radiusKm:+$('#bubbleRadius').value, expiresAt:Date.now()+mins*60000 };
  $('#bubbleInfo').textContent=`Position approximative · ${state.bubble.radiusKm} km · expire dans ${mins>=60?(mins/60)+' h':mins+' min'}`;
  $('#bubbleBanner').classList.remove('hidden'); closeModal('bubbleModal');
  addAlert('place','Mode Bulle activé',`Zone approximative de ${state.bubble.radiusKm} km pendant ${mins} min.`);
  toast('Mode Bulle activé','Votre position précise est masquée pour votre famille.');
};
$('#btnStopBubble').onclick=()=>{ state.bubble=null; $('#bubbleBanner').classList.add('hidden'); toast('Mode Bulle désactivé','Position précise visible à nouveau.'); };

/* Partage temporaire */
$('#qaShare').onclick=()=>{ if(state._shareId){ $('#shareLink').textContent=location.origin+'/s/'+state._shareId; const rv=$('#btnRevokeShare'); if(rv) rv.classList.remove('hidden'); } openModal('shareModal'); };
$('#btnGenShare').onclick=async()=>{
  const txt=$('#shareDuration').value||'';
  const minutes=txt.includes('24')?1440:(txt.includes('4')?240:60);
  try{
    const r=await apiFetch('/api/shares','POST',{minutes});
    state._shareId=r.id;
    $('#shareLink').textContent=location.origin+'/s/'+r.id;
    const rv=$('#btnRevokeShare'); if(rv) rv.classList.remove('hidden');
    toast('Lien de partage créé','Expire le '+new Date(r.expiresAt).toLocaleString('fr-FR'));
  }catch(e){ toast('Erreur', e.message||'Création du lien impossible.'); }
};
$('#btnRevokeShare').onclick=async()=>{
  if(!state._shareId) return;
  try{ await apiFetch('/api/shares/'+state._shareId,'DELETE'); state._shareId=null; $('#shareLink').textContent='…'; $('#btnRevokeShare').classList.add('hidden'); toast('Lien révoqué','Le partage est arrêté immédiatement.'); }
  catch(e){ toast('Erreur',e.message); }
};
$('#btnCopyShare').onclick=async()=>{ const t=$('#shareLink').textContent; try{ await navigator.clipboard.writeText(t.startsWith('http')?t:'https://'+t);}catch(e){} toast('Lien copié','Partage de position temporaire prêt à envoyer.'); };

/* Repli SMS : fonctionne sans Internet (réseau GSM uniquement) */
function mapsLinkOf(lat,lng){ return 'https://maps.google.com/?q='+lat.toFixed(6)+','+lng.toFixed(6); }
function smsPositionText(kind){
  const you=MEMBERS[0];
  const coords=you.pos.lat.toFixed(6)+', '+you.pos.lng.toFixed(6);
  const head=kind==='sos'?'SOS Zely Live — j’ai besoin d’aide.':'Zely Live — voici ma position.';
  return head+' '+coords+' - '+mapsLinkOf(you.pos.lat,you.pos.lng)+' - '+nowLabel();
}
function setSmsHref(sel,kind){ const a=$(sel); if(a) a.href='sms:?&body='+encodeURIComponent(smsPositionText(kind)); }

/* SOS */
let sosTimer=null;
function cancelSos(){
  if(sosTimer){ clearInterval(sosTimer); sosTimer=null; }
  const m=$('#sosModal'); if(m) m.classList.add('hidden');
  const c=$('#sosCountdown'); if(c) c.textContent='3';
}
function startSos(){
  setSmsHref('#smsFallbackLink','sos');
  openModal('sosModal'); let n=3; $('#sosCountdown').textContent=n;
  clearInterval(sosTimer);
  sosTimer=setInterval(()=>{ n--; if(n<=0){ clearInterval(sosTimer); fireSos(); } else { $('#sosCountdown').textContent=n; beep(1200); } },900);
}
function fireSos(){
  closeModal('sosModal'); beep(1600, true);
  const you=MEMBERS[0];
  const online=navigator.onLine;
  const coords=you.pos.lat.toFixed(6)+', '+you.pos.lng.toFixed(6);
  addAlert('sos','SOS envoyé par Vous', (online?'Position précise envoyée au famille et aux contacts d’urgence · ':'Hors ligne — position enregistrée ; prévenez aussi par SMS · ')+coords);
  if(online) toast('SOS ENVOYÉ','Emplacement précis transmis à votre famille et à vos contacts d’urgence.','sos');
  else { queueFix(you.pos.lat,you.pos.lng,you.geoAccuracy); updateNetUI(); toast('SOS hors ligne','Position enregistrée. Utilisez « Envoyer ma position par SMS » pour alerter sans Internet.','sos'); }
  switchView('alertes');
}

/* Chat */
$('#chatForm').onsubmit=e=>{
  e.preventDefault(); const inp=$('#chatInput'); const txt=inp.value.trim(); if(!txt) return;
  const to=state.chatTo||'all';
  let toServer='all';
  if(to!=='all'){ const mm=MEMBERS.find(x=>x.id===to); toServer=mm&&mm.serverId?mm.serverId:'all'; }
  const rep=state.reply;
  cancelReply();
  pushChat('Vous',txt,true,null,to,'vous'); inp.value='';
  const last=state.chat[state.chat.length-1];
  if(last&&rep){ last.reply={who:rep.who,text:rep.text}; saveChat(); renderChat(); }
  postMessageToServer(txt,toServer,last,rep?{reply:{who:rep.who,text:rep.text}}:undefined);
};
$$('#chatQuickReplies [data-quick]').forEach(b=>b.onclick=()=>{
  const inp=$('#chatInput'); if(!inp) return;
  inp.value=b.dataset.quick;
  const f=$('#chatForm');
  if(f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
});
$$('.reactions-row [data-react]').forEach(b=>b.onclick=()=>{
  const inp=$('#chatInput'); if(!inp) return;
  inp.value=(inp.value||'')+b.dataset.react;
  inp.focus();
  try{ inp.setSelectionRange(inp.value.length,inp.value.length); }catch(e){}
});

/* ---------------- Aujourd'hui : evenements reels de la journee ---------------- */
function memberFromAlert(al){
  if(!al) return null;
  if(al.accountId){ const m=MEMBERS.find(x=>x.serverId===al.accountId); if(m) return m; }
  const txt=String(al.title||'')+' '+String(al.body||'');
  return MEMBERS.find(x=>x.id!=='vous'&&txt.includes(x.fn||x.name))||null;
}
function renderToday(){
  const list=$('#todayList'), batt=$('#todayBattery'), empty=$('#todayEmpty'); if(!list) return;
  const now=new Date(); const start=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  const todays=state.alerts.filter(al=>al.type!=='sos'&&new Date(al.time).getTime()>=start).sort((x,y)=>new Date(x.time)-new Date(y.time));
  const lowAlerts=todays.filter(al=>al.type==='battery'||/batterie faible/i.test(String(al.title||'')));
  let lowM=null, lowVal=null;
  if(lowAlerts.length){ const al=lowAlerts[lowAlerts.length-1]; lowM=memberFromAlert(al); const mm=String(al.body||'').match(/(\d{1,3})\s*%/); lowVal=mm?+mm[1]:(lowM&&lowM.battery!=null?lowM.battery:null); }
  if(!lowM){ lowM=MEMBERS.find(m=>m.battery!=null&&m.battery<=20); if(lowM) lowVal=lowM.battery; }
  if(batt){
    if(lowM){
      batt.innerHTML='<div class="today-batt"><div><strong>Batterie faible</strong><span>'+escHtml(lowM.fn||lowM.name)+(lowVal!=null?' · '+lowVal+' %':'')+'</span></div><button type="button" class="today-call" id="todayCall">Appeler</button></div>';
      const b=$('#todayCall'); if(b) b.onclick=()=>callMemberPhone(lowM);
    } else batt.innerHTML='';
  }
  const items=todays.filter(al=>['place','leave','battery','drive','perimeter','phoneoff','phoneon','event'].includes(al.type));
  list.innerHTML=items.map(al=>{
    const t=new Date(al.time);
    let title=String(al.title||'').replace(/^[^\p{L}\p{N}]+/u,'').trim();
    if(al.type==='battery'&&al.body) title+=' — '+String(al.body).split(' · ')[0];
    else if(al.type==='event'&&al.body) title+=' — '+String(al.body).split(' · ')[0];
    return '<div class="today-item"><time>'+fmtTime(t)+'</time><span>'+escHtml(title)+'</span></div>';
  }).join('');
  if(empty) empty.classList.toggle('hidden', items.length>0);
}
const _btnToday=$('#btnToday');
if(_btnToday) _btnToday.onclick=()=>{ renderToday(); openModal('todayModal'); };

/* ---------------- Premiere utilisation : 3 etapes ---------------- */
(function initOnboarding(){
  const LS_ONB='zely_onboarded_v1';
  let step=1;
  const modal=$('#onboardModal'); if(!modal) return;
  const showStep=n=>{ step=n; $$('#onboardModal .onboard-step').forEach(el=>el.classList.toggle('hidden', +el.dataset.step!==n)); };
  const finish=()=>{ try{ localStorage.setItem(LS_ONB,'1'); }catch(e){} modal.classList.add('hidden'); };
  const open=()=>{ showStep(1); modal.classList.remove('hidden'); };
  window._showOnboard=open;
  const closeBtn=$('#onboardClose'); if(closeBtn) closeBtn.onclick=finish;
  $$('#onboardModal [data-onboard-skip]').forEach(b=>b.onclick=()=>{ if(step>=3) finish(); else showStep(step+1); });
  const geo=$('#onboardGeo'); if(geo) geo.onclick=()=>{ try{ if(typeof locateRealNow==='function') locateRealNow(false); }catch(e){} showStep(2); };
  const add=$('#onboardAdd'); if(add) add.onclick=()=>{ finish(); try{ switchView('membres'); if(typeof resetAddMemberForm==='function') resetAddMemberForm(); openModal('addMemberModal'); }catch(e){} };
  const home=$('#onboardHome'); if(home) home.onclick=()=>{ finish(); try{ const mb=$('#placeModal .place-type[data-ptype="maison"]'); if(mb) mb.click(); const n=$('#placeName'); if(n&&!n.value) n.value='Maison'; switchView('lieux'); openModal('placeModal'); }catch(e){} };
  const alreadyGranted=()=>new Promise(res=>{
    try{
      if(!navigator.permissions||!navigator.permissions.query) return res(false);
      navigator.permissions.query({name:'geolocation'}).then(p=>res(p&&p.state==='granted')).catch(()=>res(false));
    }catch(e){ res(false); }
  });
  setTimeout(()=>{
    try{
      if(localStorage.getItem(LS_ONB)) return;
      if(!authToken) return;
      if(document.querySelector('.modal:not(.hidden)')) return;
      const gate=$('#authGate'); if(gate && getComputedStyle(gate).display!=='none' && !gate.classList.contains('hidden')) return;
      alreadyGranted().then(granted=>{
        if(granted){ try{ localStorage.setItem(LS_ONB,'1'); }catch(e){} return; }
        if(document.querySelector('.modal:not(.hidden)')) return;
        open();
      });
    }catch(e){}
  },2400);
})();

/* Fiche membre actions */
function callMemberPhone(m){
  if(!m) return;
  if(m.id==='vous'){ toast('Appeler','Choisissez une autre personne de votre famille.'); return; }
  const num=String(m.phone||'').replace(/[^\d+]/g,'');
  if(!num){
    toast('Appeler','Aucun numéro enregistré pour '+escHtml(m.fn||m.name)+'. Ajoutez son numéro dans sa fiche.');
    return;
  }
  try{
    const link=document.createElement('a'); link.href='tel:'+num; link.style.display='none'; link.rel='noopener';
    document.body.appendChild(link); link.click(); setTimeout(()=>{ try{ link.remove(); }catch(e){} },600);
  }catch(e){ window.location.href='tel:'+num; }
}
const _quickCallBtn=$('#quickCall');
if(_quickCallBtn) _quickCallBtn.onclick=e=>{ if(e) e.stopPropagation(); const m=MEMBERS.find(x=>x.id===state.selected); callMemberPhone(m); };
$('#sheetClose').onclick=e=>{ if(e) e.stopPropagation(); if(sheetAutoTimer){ clearTimeout(sheetAutoTimer); sheetAutoTimer=null; } $('#memberSheet').classList.add('hidden'); state.selected=null; renderMembers(); };
const _quickCloseBtn=$('#quickClose');
if(_quickCloseBtn) _quickCloseBtn.addEventListener('click',e=>{ if(e){ e.stopPropagation(); e.preventDefault(); } hideQuickMember(); }); // v369 : le clic ne doit jamais traverser vers la carte/marqueur derriere
$('#quickDetails').onclick=()=>{
  const id=state.selected; hideQuickMember();
  if(id) selectMember(id,false);
};
$('#quickMsg').onclick=e=>{
  if(e) e.stopPropagation();
  const m=MEMBERS.find(x=>x.id===state.selected); hideQuickMember();
  switchView('messages');
  if(m && m.id!=='vous') openChatWith(m.id); else openChatWith('all');
  $('#chatInput').focus();
};
$('#quickPos').onclick=e=>{ // v370 : « Itinéraire » remplace « Position fraîche » sur la fiche rapide
  if(e) e.stopPropagation();
  const m=MEMBERS.find(x=>x.id===state.selected);
  if(!m){ toast('Personne introuvable','Touchez d’abord une personne sur la carte.'); return; }
  if(m.id==='vous'){ toast('Votre position','C’est votre position actuelle : touchez une autre personne pour voir l’itinéraire.'); return; }
  hideQuickMember();
  showRouteTo(m); // affiche le trajet sur la carte et demarre la navigation (virage par virage + voix)
};
/* ---------------- Itinéraire + navigation simple (virage par virage, voix du téléphone) ---------------- */
let navState=null, navVoice=null, navVoicesBound=false, arrivalMarker=null, arrivalPopup=null, navCameraGroup=null, navCameraAbort=null;
let compassLocked=true; // boussole active : carte figee vers le nord (nord en haut) ; desactivee : rotation libre
function navPickFrenchVoice(){
  try{
    if(!('speechSynthesis' in window)) return null;
    const vs=speechSynthesis.getVoices()||[];
    const fr=vs.filter(v=>/^fr/i.test(v.lang||''));
    if(!fr.length) return null;
    const female=/amelie|amélie|audrey|denise|celine|céline|marie|julie|hortense|virginie|charlotte|claire|isabelle|sandrine|corinne|sophie|aurelie|aurélie|lea|léa|google français|google francais|samantha/i;
    const male=/thomas|paul|guillaume|henri|nicolas|yann|claude|daniel|male|homme/i;
    return fr.find(v=>female.test(v.name||'')&&!male.test(v.name||'')) || fr.find(v=>!male.test(v.name||'')) || fr[0];
  }catch(e){ return null; }
}
function navBindVoices(){
  if(navVoicesBound) return; navVoicesBound=true;
  try{ if('speechSynthesis' in window){ navVoice=navPickFrenchVoice(); speechSynthesis.onvoiceschanged=()=>{ navVoice=navPickFrenchVoice(); }; } }catch(e){}
}
function navSpeak(text, force){
  if(!navState || (!navState.voiceOn && !force)) return;
  if(!('speechSynthesis' in window)) return;
  try{
    navBindVoices();
    const u=new SpeechSynthesisUtterance(text);
    if(!navVoice) navVoice=navPickFrenchVoice();
    if(navVoice) u.voice=navVoice;
    u.lang=(navVoice&&navVoice.lang)||'fr-FR'; u.rate=1.0; u.pitch=1.05; u.volume=1;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }catch(e){}
}
function navArrowFor(st){
  const t=st.type, md=st.modifier||'';
  if(t==='arrive') return '';
  if(t==='roundabout'||t==='rotary'||t==='roundabout turn') return '↻';
  if(md==='uturn') return '↩';
  if(md==='left'||md==='sharp left') return '↰';
  if(md==='slight left') return '↖';
  if(md==='right'||md==='sharp right') return '↱';
  if(md==='slight right') return '↗';
  return '↑';
}
function navArrowIcon(ch){
  const c=ch||'↑';
  const S='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
  const icons={
    '↑':'<path d="M12 20V5"/><path d="M6 11l6-6 6 6"/>',
    '↰':'<path d="M19 20v-7a5 5 0 0 0-5-5H5"/><path d="M10 3 5 8l5 5"/>',
    '↱':'<path d="M5 20v-7a5 5 0 0 1 5-5h9"/><path d="M14 3l5 5-5 5"/>',
    '↖':'<path d="M19 19 6 6"/><path d="M6 14V6h8"/>',
    '↗':'<path d="M5 19 18 6"/><path d="M10 6h8v8"/>',
    '↩':'<path d="M7 20V10a5 5 0 0 1 10 0v10"/><path d="M12 15l5 5 5-5"/>',
    '↻':'<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v5h-5"/>',
    '⚑':'<path d="M6 21V4"/><path d="M6 5h11l-3 4 3 4H6"/>'
  };
  return S+(icons[c]||icons['↑'])+'</svg>';
}
function navInstructionFor(st){
  const t=st.type||'', md=st.modifier||'', name=st.name||'';
  const on=name?(' sur '+name):'';
  if(t==='depart') return 'Partez'+(name?' sur '+name:'');
  if(t==='arrive') return 'Vous êtes arrivé à destination';
  if(t==='roundabout'||t==='rotary'||t==='roundabout turn'){ const ex=st.exit?(' la '+(st.exit)+'e sortie'):' la sortie'; return 'Au rond-point, prenez'+ex+(name?' vers '+name:''); }
  if(md==='uturn') return 'Faites demi-tour'+(name?(' et prenez'+on):'');
  const dir = md==='left'?'à gauche':md==='right'?'à droite':md==='sharp left'?'fortement à gauche':md==='sharp right'?'fortement à droite':md==='slight left'?'légèrement à gauche':md==='slight right'?'légèrement à droite':md==='straight'?'tout droit':'';
  if(t==='turn'||t==='end of road'||t==='fork'||t==='merge'||t==='ramp'||t==='on ramp'||t==='off ramp'){
    if(t==='fork'||t==='merge'||t==='on ramp'||t==='off ramp') return 'Restez '+(md==='left'||md==='slight left'?'à gauche':md==='right'||md==='slight right'?'à droite':dir||'sur la voie')+on;
    return (dir?('Tournez '+dir):'Continuez')+on;
  }
  if(t==='new name'||t==='continue'||t==='notification') return 'Continuez'+on;
  return (dir?('Tournez '+dir):'Continuez')+on;
}
function navComputeCum(coords){
  const cum=[0];
  for(let i=1;i<coords.length;i++) cum.push(cum[i-1]+haversine({lat:coords[i-1][0],lng:coords[i-1][1]},{lat:coords[i][0],lng:coords[i][1]}));
  return cum;
}
function navProject(pos){
  const ns=navState; if(!ns||!ns.coords||ns.coords.length<2) return null;
  const R=6371000, lat0=pos.lat*Math.PI/180, kx=Math.cos(lat0)*Math.PI/180*R, ky=Math.PI/180*R;
  const px=pos.lng*kx, py=pos.lat*ky;
  let best={d2:Infinity, seg:0, t:0, traveled:0};
  for(let i=0;i<ns.coords.length-1;i++){
    const A=ns.coords[i], B=ns.coords[i+1];
    const ax=A[1]*kx, ay=A[0]*ky, bx=B[1]*kx, by=B[0]*ky;
    const dx=bx-ax, dy=by-ay, len2=dx*dx+dy*dy||1;
    let t=((px-ax)*dx+(py-ay)*dy)/len2; t=Math.max(0,Math.min(1,t));
    const cx=ax+dx*t, cy=ay+dy*t; const d2=(px-cx)*(px-cx)+(py-cy)*(py-cy);
    if(d2<best.d2){ best={d2, seg:i, t, traveled:ns.cum[i]+t*(ns.cum[i+1]-ns.cum[i])}; }
  }
  return {offDist:Math.sqrt(best.d2), traveled:best.traveled};
}
function navClearArrival(){
  if(arrivalPopup){ try{ map.closePopup(arrivalPopup); }catch(e){} arrivalPopup=null; }
  if(arrivalMarker){ try{ map.removeLayer(arrivalMarker); }catch(e){} arrivalMarker=null; }
}
function navShowArrivalFlag(ns){
  if(!ns||!ns.dest) return;
  navClearArrival();
  const html='<div class="arrival-flag"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4c4-2 6 2 10 0v9c-4 2-6-2-10 0"/></svg></div>';
  const icon=L.divIcon({className:'arrival-flag-wrap', html:html, iconSize:[48,54], iconAnchor:[24,50], popupAnchor:[0,-46]});
  arrivalMarker=L.marker([ns.dest.lat,ns.dest.lng],{icon:icon, zIndexOffset:1400, bubblingMouseEvents:false}).addTo(map);
  const content='<div class="zmb zmb-arrival"><strong>Arrivée</strong><span>'+escHtml(ns.destName||'Destination')+'</span><span>Vous êtes arrivé à destination.</span></div>';
  arrivalMarker.on('click',e=>{
    if(e&&e.originalEvent){ try{ e.originalEvent.stopPropagation(); }catch(_){} }
    if(arrivalPopup){ try{ map.closePopup(arrivalPopup); }catch(_){} arrivalPopup=null; return; }
    const pb=L.popup({className:'zely-map-bubble arrival-bubble', closeButton:true, autoClose:false, closeOnClick:false, offset:[0,-44], maxWidth:240})
      .setLatLng([ns.dest.lat,ns.dest.lng]).setContent(content);
    arrivalPopup=pb;
    pb.on('remove',()=>{ if(arrivalPopup===pb) arrivalPopup=null; });
    pb.openOn(map);
  });
}
function navClearCameras(){
  if(navCameraAbort){ try{ navCameraAbort.abort(); }catch(e){} navCameraAbort=null; }
  if(navCameraGroup){ try{ map.removeLayer(navCameraGroup); }catch(e){} navCameraGroup=null; }
}
function navProjectOnRoute(coords,cum,lat,lng){
  if(!coords||coords.length<2) return null;
  const R=6371000, lat0=lat*Math.PI/180, kx=Math.cos(lat0)*Math.PI/180*R, ky=Math.PI/180*R;
  const px=lng*kx, py=lat*ky;
  let best={d2:Infinity,traveled:0};
  for(let i=0;i<coords.length-1;i++){
    const A=coords[i], B=coords[i+1];
    const ax=A[1]*kx, ay=A[0]*ky, bx=B[1]*kx, by=B[0]*ky;
    const dx=bx-ax, dy=by-ay, len2=dx*dx+dy*dy||1;
    let t=((px-ax)*dx+(py-ay)*dy)/len2; t=Math.max(0,Math.min(1,t));
    const cx=ax+dx*t, cy=ay+dy*t, d2=(px-cx)*(px-cx)+(py-cy)*(py-cy);
    if(d2<best.d2){ best={d2, traveled:cum[i]+t*(cum[i+1]-cum[i])}; }
  }
  return {offDist:Math.sqrt(best.d2), traveled:best.traveled};
}
async function navLoadSpeedCameras(ns){
  navClearCameras();
  if(!ns||!ns.coords||ns.coords.length<2||!navigator.onLine) return;
  const coords=ns.coords;
  let s=Infinity,n=-Infinity,w=Infinity,e=-Infinity;
  coords.forEach(c=>{ if(c[0]<s)s=c[0]; if(c[0]>n)n=c[0]; if(c[1]<w)w=c[1]; if(c[1]>e)e=c[1]; });
  const pad=0.012; s-=pad; n+=pad; w-=pad; e+=pad;
  const area=s+','+w+','+n+','+e;
  const q='[out:json][timeout:15];(node["highway"="speed_camera"]('+area+');node["enforcement"="speed_camera"]('+area+');node["man_made"="surveillance"]["surveillance:type"~"camera|radar|speed"]('+area+'););out body;';
  let ctrl=null;
  try{
    ctrl=new AbortController(); navCameraAbort=ctrl;
    const timer=setTimeout(()=>{ try{ ctrl.abort(); }catch(e){} },16000);
    let j=null;
    try{
      const r=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'},signal:ctrl.signal});
      if(r.ok) j=await r.json();
    }finally{ clearTimeout(timer); }
    if(!navState||navState!==ns||!j) return;
    const seen=new Set(), found=[];
    (j.elements||[]).forEach(el=>{
      if(el.type!=='node'||!Number.isFinite(el.lat)||!Number.isFinite(el.lon)||seen.has(el.id)) return;
      seen.add(el.id);
      const pr=navProjectOnRoute(coords,ns.cum,el.lat,el.lon);
      if(pr && pr.offDist<=45) found.push({id:el.id,lat:el.lat,lng:el.lon,traveled:pr.traveled,offDist:pr.offDist,warnFar:false,warnNear:false});
    });
    found.sort((a,b)=>a.traveled-b.traveled);
    ns.cameras=found;
    if(!found.length) return;
    navCameraGroup=L.layerGroup();
    const camIcon=L.divIcon({className:'speed-cam-wrap', html:'<div class="speed-cam-marker"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/></svg></div>', iconSize:[34,34], iconAnchor:[17,17]});
    found.forEach(c=>{ L.marker([c.lat,c.lng],{icon:camIcon,interactive:false,zIndexOffset:550}).addTo(navCameraGroup); });
    navCameraGroup.addTo(map);
  }catch(e){}
  finally{ if(navCameraAbort===ctrl) navCameraAbort=null; }
}
function navCheckSpeedCameras(ns){
  if(!ns||ns.arrived||!ns.cameras||!ns.cameras.length) return;
  const t=ns.traveled||0;
  ns.cameras.forEach(c=>{
    const d=c.traveled-t;
    if(d < -25) return;
    if(!c.warnFar && d<=320 && d>=120){
      c.warnFar=true;
      const dd=Math.max(10,Math.round(d/10)*10);
      navSpeak('Radar dans '+dd+' mètres.', false);
      toast('Radar','Radar signalé dans '+fmtDist(d));
    } else if(!c.warnNear && d<=110 && d>=0){
      c.warnNear=true;
      navSpeak('Radar devant vous.', false);
      toast('Radar','Radar devant vous');
    }
  });
}
function navSetPanel(d){
  const ns=navState; if(!ns) return;
  const set=(id,txt)=>{ const e=$(id); if(e) e.textContent=txt; };
  set('#navDest','Vers '+ns.destName);
  const totalSteps=(ns.steps&&ns.steps.length)||1;
  set('#navStepBadge', ns.arrived?('Arrivé'):(((ns.showStep||0)+1)+' / '+totalSteps));
  const arrEl=document.getElementById('navArrow'); if(arrEl) arrEl.innerHTML=navArrowIcon(ns.arrow);
  set('#navInstruction', ns.instruction||'');
  set('#navDistance', ns.distanceTxt||'');
  set('#navRemain', ns.remainTxt||'');
  set('#navEta', ns.etaTxt||'');
  const nb=$('#navBottom'); if(nb) nb.classList.toggle('hidden', !ns.active);
  set('#navBottomTime', ns.arrived?'Arrivé':((ns.remMin!=null)?(ns.remMin+' min'):'—'));
  set('#navBottomDist', ns.arrived?'Trajet terminé':(ns.remainTxt||''));
  set('#navBottomEta', ns.arrived?'Vous êtes arrivé':(ns.etaTxt||''));
  const ma=document.getElementById('navMiniArrow'), mt=document.getElementById('navMiniText');
  if(ma) ma.innerHTML=navArrowIcon(ns.arrow);
  if(mt) mt.textContent=ns.arrived?'Arrivé · détail':(ns.distanceTxt?('Guidage · '+ns.distanceTxt):'Guidage');
}
function navUpdateInstruction(forceSpeak){
  const ns=navState; if(!ns||!ns.steps.length) return;
  const travelled=ns.traveled||0, total=ns.total||0, remain=Math.max(0,total-travelled);
  // Etape en cours = premiere etape dont la fin n'est pas depassee
  let idx=ns.steps.length-1;
  for(let i=0;i<ns.steps.length;i++){ if(travelled < ns.stepEnd[i]-1){ idx=i; break; } }
  const nextIdx=Math.min(idx+1, ns.steps.length-1);
  const nextStep=ns.steps[nextIdx];
  const distToManeuver=Math.max(0, (idx<ns.steps.length-1?ns.stepEnd[idx]:total)-travelled);
  ns.showStep=idx;
  if(ns.arrived){
    ns.arrow='⚑'; ns.instruction='Vous êtes arrivé à destination'; ns.distanceTxt=''; ns.remainTxt='Trajet terminé'; ns.etaTxt='';
    if(!arrivalMarker) navShowArrivalFlag(ns);
    navSetPanel(); return;
  }
  if(remain<18 || (nextStep&&nextStep.type==='arrive'&&distToManeuver<25)){
    ns.arrived=true; ns.arrow='⚑'; ns.instruction='Vous êtes arrivé à destination'; ns.distanceTxt='';
    ns.remainTxt='Trajet terminé'; ns.etaTxt=''; ns.remMin=null;
    navShowArrivalFlag(ns);
    navSetPanel();
    navSpeak('Vous êtes arrivé à destination.', true);
    try{ if(ns.watchId!=null) navigator.geolocation.clearWatch(ns.watchId); }catch(e){}
    ns.watchId=null;
    try{ if(ns.wake&&ns.wake.release) ns.wake.release(); }catch(e){}
    ns.wake=null;
    return;
  }
  ns.arrow=navArrowFor(nextStep);
  ns.instruction=navInstructionFor(nextStep);
  ns.distanceTxt=distToManeuver<25?'Maintenant':'Dans '+fmtDist(distToManeuver);
  ns.remainTxt='Reste '+fmtDist(remain);
  const mins=Math.max(1,Math.round((ns.duration||0)*(remain/(total||1))/60));
  ns.remMin=mins;
  const eta=new Date(Date.now()+mins*60000); ns.etaTxt='Arrivée ~'+fmtTime(eta)+' ('+mins+' min)';
  navSetPanel();
  // Annonces vocales : une fois a l'entree de l'etape, puis "Maintenant" a l'approche
  if(ns.lastSpokeIdx!==nextIdx && distToManeuver>40){
    ns.lastSpokeIdx=nextIdx;
    const prefix = nextStep.type==='arrive' ? ('Dans '+fmtDist(distToManeuver)+', vous arriverez à destination.') : ('Dans '+fmtDist(distToManeuver)+', '+ns.instruction.charAt(0).toLowerCase()+ns.instruction.slice(1)+'.');
    navSpeak(prefix, forceSpeak);
  } else if(ns.spokeNowIdx!==nextIdx && distToManeuver<=40){
    ns.spokeNowIdx=nextIdx;
    navSpeak(ns.instruction+'.', forceSpeak);
  }
}
async function navFetchRoute(from, to){
  const url='https://router.project-osrm.org/route/v1/driving/'+from.lng+','+from.lat+';'+to.lng+','+to.lat+'?overview=full&geometries=geojson&steps=true';
  const r=await fetch(url,{headers:{'Accept':'application/json'}});
  if(!r.ok) throw new Error('route');
  const j=await r.json(); const rt=j&&j.routes&&j.routes[0];
  if(!rt||!rt.geometry||!Array.isArray(rt.geometry.coordinates)||rt.geometry.coordinates.length<2) throw new Error('route');
  const coords=rt.geometry.coordinates.map(c=>[c[1],c[0]]);
  const stepsRaw=(rt.legs&&rt.legs[0]&&rt.legs[0].steps)||[];
  const steps=stepsRaw.map(st=>({ type:st.maneuver&&st.maneuver.type, modifier:st.maneuver&&st.maneuver.modifier, exit:st.maneuver&&st.maneuver.exit, name:st.name||'', distance:st.distance||0, duration:st.duration||0 }));
  if(!steps.length){ steps.push({type:'depart',name:'',distance:rt.distance||0,duration:rt.duration||0}); steps.push({type:'arrive',name:'',distance:0,duration:0}); }
  return { coords, steps, distance:rt.distance||0, duration:rt.duration||0 };
}
function navDrawRoute(coords){
  if(routeLine){ map.removeLayer(routeLine); routeLine=null; }
  const ns=navState;
  const cum=(ns&&ns.cum&&ns.cum.length===coords.length)?ns.cum:navComputeCum(coords);
  if(ns) ns.cum=cum;
  const trav=ns?Math.max(0,ns.traveled||0):0;
  let cut=coords.length-1;
  for(let i=1;i<coords.length;i++){ if(cum[i]>=trav){ cut=i; break; } }
  const done=coords.slice(0,cut+1); // deja parcouru : efface (gris tres clair fin)
  const rest=coords.slice(Math.max(0,cut-1)); // a venir : bleu vif
  const layers=[];
  if(done.length>1) layers.push(L.polyline(done,{color:'#DCE5FF',weight:5,opacity:.75,interactive:false}));
  layers.push(L.polyline(rest,{color:'#FFFFFF',weight:9,opacity:.92,interactive:false}));
  layers.push(L.polyline(rest,{color:'#008069',weight:6,opacity:.96}));
  routeLine=L.layerGroup(layers).addTo(map);
  if(ns) ns._eraseAt=trav;
}
/* v386 : au fil de l'avancement, le trajet deja parcouru s'efface (redessin au plus tous les 20 m) */
function navEraseTraveled(pr){
  const ns=navState; if(!ns||!ns.coords||!pr) return;
  if(ns._eraseAt!=null && pr.traveled-ns._eraseAt<20) return;
  navDrawRoute(ns.coords);
}
async function navAcquireWake(){
  try{
    if('wakeLock' in navigator && navigator.wakeLock && navigator.wakeLock.request){
      if(navState && (!navState.wake || navState.wake.released)){ navState.wake=await navigator.wakeLock.request('screen'); }
    } else if(navState && !navState.warnedWake){ navState.warnedWake=true; toast('Navigation','Gardez l’écran allumé : votre téléphone ne permet pas de le bloquer automatiquement.'); }
  }catch(e){}
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible' && navState && navState.active && !navState.arrived){ navAcquireWake(); } });

/* ---------- v357 : bande de navigation qui s'efface (5 s) + bouton en haut + boussole ---------- */
const NAV_PANEL_AUTO_MS=5000;
let navPanelTimer=null;
function navClearPanelTimer(){ if(navPanelTimer){ clearTimeout(navPanelTimer); navPanelTimer=null; } }
function navPanelOpen(){ const p=document.getElementById('navPanel'); return !!p&&!p.classList.contains('hidden'); }
function navSafePads(ns){
  const sz=(map&&map.getSize)?map.getSize():{x:390,y:844}; const H=sz.y||844;
  let top=ns&&ns._safeTop;
  if(!top){
    const pnl=document.getElementById('navPanel');
    let pb=0;
    try{ if(pnl){ const r=pnl.getBoundingClientRect(); if(r.height>0) pb=r.bottom; } }catch(e){}
    top=Math.max(252,Math.round(pb+92));
    if(ns) ns._safeTop=top;
  }
  return { l:24, r:52, t:Math.min(top,Math.round(H*0.56)), b:72 };
}
/* Cadre le trajet entier (position + destination) sous la bande : la destination reste visible,
   meme quand la bande est ouverte, et le bouton du haut ne la recouvre jamais. */
function navFitOverview(){
  const ns=navState; if(!ns||!ns.dest) return;
  try{
    const sz=map.getSize(); if(!sz||!sz.x||!sz.y) return;
    const pts=(ns.coords||[]).slice();
    if(ns.lastPos) pts.push([ns.lastPos.lat,ns.lastPos.lng]);
    pts.push([ns.dest.lat,ns.dest.lng]);
    const bounds=L.latLngBounds(pts);
    const pads=navSafePads(ns);
    const zoom=map.getBoundsZoom(bounds,false,L.point(pads.l+pads.r,pads.t+pads.b));
    map.setView(bounds.getCenter(),zoom,{animate:false});
    const dx=(pads.l-pads.r)/2, dy=(pads.t-pads.b)/2;
    const target=map.containerPointToLatLng([sz.x/2-dx,sz.y/2-dy]);
    map.setView(target,zoom,{animate:false});
  }catch(e){}
}
/* v386 : pendant la navigation, la carte reste ZOOMÉE sur la position (jamais dézoomée sur tout le trajet).
   Le centre est la borne entre la position et un point ~150 m devant sur l'itinéraire, zoom 17 minimum. */
const NAV_FOLLOW_ZOOM=17;
function navCancelFlight(){
  try{ map.stop(); }catch(e){}
  try{ if(map._flyToFrame) cancelAnimationFrame(map._flyToFrame); map._flyToFrame=null; }catch(e){}
  try{ map._moving=false; map._animatingZoom=false; }catch(e){} // arrete aussi la boucle interne du flyTo
}
function navFollow(pos){
  const ns=navState; if(!ns||!pos||!Number.isFinite(pos.lat)||!Number.isFinite(pos.lng)) return;
  try{
    let aheadLat=pos.lat, aheadLng=pos.lng;
    if(ns.coords&&ns.cum&&ns.coords.length>1){
      const target=(ns.traveled||0)+150;
      for(let i=1;i<ns.coords.length;i++){
        aheadLat=ns.coords[i][0]; aheadLng=ns.coords[i][1];
        if(ns.cum[i]>=target) break;
      }
    }
    if(!Number.isFinite(aheadLat)||!Number.isFinite(aheadLng)) return;
    const center={lat:(pos.lat+aheadLat)/2, lng:(pos.lng+aheadLng)/2};
    const zoom=Math.max(NAV_FOLLOW_ZOOM, map.getZoom()||0);
    map.setView(center, zoom, {animate:false});
  }catch(e){}
}
function navPointInSafe(pad, latlng){
  try{
    const sz=map.getSize(), q=map.latLngToContainerPoint(latlng);
    return q.x>=pad.l-2 && q.x<=sz.x-pad.r+2 && q.y>=pad.t-2 && q.y<=sz.y-pad.b+2;
  }catch(e){ return true; }
}
function navEnsureVisible(pos){
  const ns=navState; if(!ns||!ns.active||!ns.dest) return;
  const pads=navSafePads(ns);
  if(pos&&!navPointInSafe(pads,pos)) navFollow(pos); // v386 : on recadre zoomé sur la position, pas sur tout le trajet
}
function navBearingDeg(a,b){
  const lat1=a.lat*Math.PI/180, lat2=b.lat*Math.PI/180, dl=(b.lng-a.lng)*Math.PI/180;
  const y=Math.sin(dl)*Math.cos(lat2);
  const x=Math.cos(lat1)*Math.sin(lat2)-Math.sin(lat1)*Math.cos(lat2)*Math.cos(dl);
  return (Math.atan2(y,x)*180/Math.PI+360)%360;
}
function navHeadingAt(pos, traveled){
  const ns=navState; if(!ns) return null;
  if(ns.coords && ns.cum && ns.coords.length>1){
    const target=(traveled||0)+15;
    let i=1;
    while(i<ns.coords.length-1 && ns.cum[i]<target) i++;
    const b=ns.coords[i];
    const from=(pos&&Number.isFinite(pos.lat))?pos:{lat:ns.coords[0][0],lng:ns.coords[0][1]};
    const to={lat:b[0],lng:b[1]};
    if(haversine(from,to)>2) return navBearingDeg(from,to);
    const a=ns.coords[Math.max(0,i-1)];
    return navBearingDeg({lat:a[0],lng:a[1]},to);
  }
  if(pos&&ns.dest) return navBearingDeg(pos,ns.dest);
  return null;
}
function navApplyRotation(pos, animate){
  const ns=navState; if(!ns) return;
  if(!compassLocked){ navUpdateCompass(); return; }
  // v494 : navigation « cap en haut » comme Google Maps / Waze : la carte pivote avec le sens de circulation.
  if(typeof map.setBearing==='function'){
    const p=pos||ns.lastPos||(MEMBERS[0]&&MEMBERS[0].pos);
    const heading=navHeadingAt(p, ns.traveled||0);
    if(heading!=null && Number.isFinite(heading)){
      const target=((360-heading)%360+360)%360;
      const cur=map.getBearing()||0;
      const diff=((target-cur+540)%360)-180;
      if(ns._forceBearing||ns._bearingApplied==null||Math.abs(diff)>=0.6){
        ns._bearingApplied=target; ns._forceBearing=false;
        try{ map.setBearing(target); }catch(e){}
      }
    }
  }
  navUpdateCompass();
}
function navUpdateCompass(){
  const needle=document.getElementById('compassNeedle');
  let b=0; try{ if(map&&typeof map.getBearing==='function') b=map.getBearing()||0; }catch(e){}
  if(needle) needle.setAttribute('transform','rotate('+(Math.round(b*10)/10)+' 20 20)');
  const btn=document.getElementById('mapCompass');
  if(btn){
    const locked=typeof compassLocked!=='undefined'&&compassLocked;
    btn.classList.toggle('compass-on',locked);
    btn.classList.toggle('dest-up',locked);
    btn.classList.toggle('compass-free',!locked);
    const navigating=!!(typeof navState!=='undefined'&&navState&&navState.active);
    const txt=locked
      ? (navigating?'Navigation : cap en haut - touchez pour tourner la carte librement':'Boussole activée : nord en haut - touchez pour tourner la carte librement')
      : 'Boussole désactivée : rotation libre - touchez pour remettre le cap en haut';
    btn.setAttribute('aria-label',txt); btn.title=txt;
  }
}
function navShowPanel(ms){
  const pnl=document.getElementById('navPanel'), mini=document.getElementById('navMini');
  if(!pnl) return;
  navClearPanelTimer();
  pnl.classList.remove('hidden');
  if(mini) mini.classList.add('hidden');
  document.body.classList.add('nav-panel-open');
  if(ms&&ms>0){ navPanelTimer=setTimeout(()=>{ navPanelTimer=null; navHidePanel(); },ms); }
}
function navHidePanel(){
  const pnl=document.getElementById('navPanel'), mini=document.getElementById('navMini');
  navClearPanelTimer();
  if(pnl) pnl.classList.add('hidden');
  document.body.classList.remove('nav-panel-open');
  if(mini&&typeof navState!=='undefined'&&navState&&navState.active) mini.classList.remove('hidden');
}
function navMiniTap(){
  if(!navState||!navState.active) return;
  if(navPanelOpen()) navHidePanel(); else navShowPanel(NAV_PANEL_AUTO_MS);
}
function navApplyRoute(res, speakIntro, rerouted){
  const ns=navState; if(!ns) return;
  ns.coords=res.coords; ns.steps=res.steps; ns.total=res.distance||navComputeCum(res.coords).slice(-1)[0]; ns.duration=res.duration||0;
  ns.cum=navComputeCum(res.coords);
  ns.stepEnd=[]; let acc=0;
  ns.steps.forEach(st=>{ acc+=(st.distance||0); ns.stepEnd.push(acc); });
  // Le dernier pas OSRM (arrive) est de distance nulle : on aligne la fin sur le total
  if(ns.stepEnd.length) ns.stepEnd[ns.stepEnd.length-1]=ns.total;
  ns.lastSpokeIdx=-1; ns.spokeNowIdx=-1; ns.showStep=0; ns.arrived=false; ns.offCount=0;
  ns.traveled=0; ns.cameras=[]; navClearCameras();
  navDrawRoute(ns.coords);
  if(rerouted) navShowPanel(NAV_PANEL_AUTO_MS);
  ns._forceBearing=true;
  navApplyRotation(ns.lastPos,false);
  ns.traveled=0;
  navUpdateInstruction(false);
  ns._safeTop=0;
  try{ navLoadSpeedCameras(ns); }catch(e){}
  navCancelFlight(); // v387 : aucun vol residuel ne doit finir sur la destination
  navFollow(ns.lastPos); // demarre directement en vue zoomée sur NOTRE position
  [350,900,1600].forEach(ms=>setTimeout(()=>{ if(navState===ns&&ns.active) navFollow(ns.lastPos); },ms)); // v388 : recentre apres la fin du vol residuel eventuel
  if(rerouted) navSpeak('Recalcul de l’itinéraire. '+(ns.instruction?ns.instruction+'.':''), true);
  else if(speakIntro){
    const first=ns.steps[1]||ns.steps[0];
    const d=ns.steps[0]?ns.steps[0].distance:0;
    setTimeout(()=>{ if(!navState||navState!==ns) return; navSpeak('Itinéraire vers '+ns.destName+'. '+navInstructionFor(ns.steps[0])+'.'+(first?(' Puis, dans '+fmtDist(d)+', '+navInstructionFor(first).charAt(0).toLowerCase()+navInstructionFor(first).slice(1)+'.'):''), true); },350);
  }
}
function navOnPosition(p){
  const ns=navState; if(!ns||!ns.active||ns.arrived) return;
  const pos={lat:p.coords.latitude,lng:p.coords.longitude};
  ns.lastPos=pos;
  if(ns.rerouting) return;
  const pr=navProject(pos);
  if(!pr) return;
  ns.traveled=pr.traveled;
  navCheckSpeedCameras(ns);
  navEraseTraveled(pr); // v386 : efface le troncon deja parcouru
  navApplyRotation(pos,false);
  navEnsureVisible(pos);
  if(pr.offDist>65){ ns.offCount=(ns.offCount||0)+1; } else { ns.offCount=0; }
  if(ns.offCount>=3 && Date.now()-(ns.lastReroute||0)>10000){
    ns.rerouting=true; ns.lastReroute=Date.now(); ns.offCount=0;
    navFetchRoute(pos, ns.dest).then(res=>{ if(!navState||navState!==ns) return; ns.rerouting=false; navApplyRoute(res,false,true); }).catch(()=>{ ns.rerouting=false; });
    return;
  }
  navUpdateInstruction(false);
}
/* v445 : navigation en carte plein ecran ; un simple clic (ou double clic) sur la carte redonne l'affichage normal */
function enterNavZen(){
  document.body.classList.add('nav-zen');
  try{ if(map&&map.doubleClickZoom) map.doubleClickZoom.disable(); }catch(e){}
  setTimeout(()=>{ try{ map.invalidateSize(); }catch(e){} },80);
}
function exitNavZen(){
  if(!document.body.classList.contains('nav-zen')) return;
  document.body.classList.remove('nav-zen');
  try{ if(map&&map.doubleClickZoom) map.doubleClickZoom.enable(); }catch(e){}
  setTimeout(()=>{ try{ map.invalidateSize(); }catch(e){} },60);
}
try{
  map.on('click', exitNavZen);
  map.on('dblclick', exitNavZen);
}catch(e){}
async function startRouteTo(to, destName, nearLabel, prefetchedRes){
  const you=MEMBERS[0];
  if(!you||!you.pos||!to){ toast('Position indisponible','Autorisez votre position pour lancer l’itinéraire.'); return; }
  clearRoute();
  $('#memberSheet').classList.add('hidden'); state.selected=null; hideQuickMember();
  const from={lat:you.pos.lat,lng:you.pos.lng};
  const d0=haversine(from,to);
  if(d0<25){ toast(''+nearLabel+' est déjà tout près', 'Environ '+fmtDist(d0)+' de vous.'); return; }
  // v387 definitif : annuler tout vol de carte en cours (ex zoom sur la destination) et centrer sur NOUS
  navCancelFlight();
  try{ map.setView(from,17,{animate:false}); }catch(e){}
  navBindVoices();
  const ns={ active:true, dest:to, destName, voiceOn:true, lastPos:from, traveled:0, startedAt:Date.now(), rotateMode:'heading', _bearingApplied:null, _forceBearing:true };
  navState=ns;
  compassLocked=true; updateCompassLock(false);
  try{ if(typeof map.setBearing==='function') map.setBearing(0); }catch(e){}
  document.body.classList.add('nav-on');
  enterNavZen();
  navShowPanel(NAV_PANEL_AUTO_MS);
  const rb=$('#routeBanner'); if(rb) rb.classList.add('hidden');
  $('#navInstruction').textContent='Recherche de l’itinéraire…'; $('#navDistance').textContent='';
  $('#navDest').textContent='Vers '+destName; const arr0=document.getElementById('navArrow'); if(arr0) arr0.innerHTML=navArrowIcon('↑');
  const voiceBtn=$('#navVoiceBtn'); if(voiceBtn){ voiceBtn.innerHTML=uiIcon('volume')+'<span>Voix</span>'; voiceBtn.classList.remove('off'); }
  let res=prefetchedRes||null;
  if(!res){ try{ res=await navFetchRoute(from,to); }catch(e){} }
  if(!navState||navState!==ns) return;
  if(!res){
    // Pas de calcul routier : ligne directe, pas de guidage virage par virage
    routeLine=L.polyline([[from.lat,from.lng],[to.lat,to.lng]],{color:'#008069',weight:4,dashArray:'8 8'}).addTo(map);
    navApplyRotation(from,false);
    navFollow(from); // v386 : vue zoomée aussi en ligne directe
    navShowPanel(NAV_PANEL_AUTO_MS);
    $('#navInstruction').textContent='Chemin routier indisponible';
    $('#navDistance').textContent='Ligne directe · '+fmtDist(d0);
    $('#navStepBadge').textContent='—';
    navSpeak('Chemin routier indisponible.', true);
    return;
  }
  navShowPanel(NAV_PANEL_AUTO_MS);
  navApplyRoute(res, true, false);
  toast('Navigation vers '+destName, fmtDist(res.distance)+' · '+Math.max(1,Math.round(res.duration/60))+' min · écran allumé');
  navAcquireWake();
  if(navigator.geolocation){
    try{
      ns.watchId=navigator.geolocation.watchPosition(p=>navOnPosition(p), err=>{
        if(ns.errShown) return; ns.errShown=true;
        toast('Position indisponible', 'Autorisez la position pour le suivi automatique. Les instructions restent affichées.');
      }, {enableHighAccuracy:true, maximumAge:1500, timeout:15000});
    }catch(e){}
  }
}
let _pendingNav=null;
function clearNavPreviewRoute(){
  if(routeLine){ try{ map.removeLayer(routeLine); }catch(e){} routeLine=null; }
  const pv=$('#navPreview'); if(pv) pv.classList.add('hidden');
  document.body.classList.remove('nav-preview');
}
async function askNavConfirm(to, destName, nearLabel){
  const you=MEMBERS[0];
  if(!you||!you.pos||!to){ toast('Position indisponible','Autorisez votre position pour lancer l’itinéraire.'); return; }
  const from={lat:you.pos.lat,lng:you.pos.lng};
  const d0=haversine(from,to);
  if(d0<25){ toast(''+nearLabel+' est déjà tout près', 'Environ '+fmtDist(d0)+' de vous.'); return; }
  clearRoute();
  try{ closeModal('placeMembersModal'); }catch(e){}
  const _ms=$('#memberSheet'); if(_ms) _ms.classList.add('hidden');
  state.selected=null; try{ hideQuickMember(); }catch(e){}
  try{ switchView('accueil',{clean:true}); }catch(e){ setTimeout(()=>{ try{ map.invalidateSize(); }catch(_){} },80); }
  document.body.classList.add('nav-preview');
  _pendingNav={to,destName,nearLabel,from,res:null};
  const pv=$('#navPreview'); if(pv) pv.classList.remove('hidden');
  const dEl=$('#navPreviewDest'), mEl=$('#navPreviewMeta');
  if(dEl) dEl.textContent=destName;
  if(mEl) mEl.textContent='Calcul du trajet…';
  try{ if(typeof map.setBearing==='function') map.setBearing(0); }catch(e){}
  let res=null; try{ res=await navFetchRoute(from,to); }catch(e){}
  if(!_pendingNav || _pendingNav.to!==to) return;
  _pendingNav.res=res||null;
  let coords;
  if(res && Array.isArray(res.coords) && res.coords.length>1){
    coords=res.coords;
    if(mEl) mEl.textContent=fmtDist(res.distance)+' · '+Math.max(1,Math.round(res.duration/60))+' min';
  } else {
    coords=[[from.lat,from.lng],[to.lat,to.lng]];
    if(mEl) mEl.textContent=fmtDist(d0)+' · aperçu';
  }
  try{ clearNavPreviewRoute(); const pv2=$('#navPreview'); if(pv2) pv2.classList.remove('hidden'); document.body.classList.add('nav-preview'); }catch(e){}
  const layers=[
    L.polyline(coords,{color:'#FFFFFF',weight:9,opacity:.95,interactive:false}),
    L.polyline(coords,{color:'#008069',weight:6,opacity:.96,interactive:false})
  ];
  routeLine=L.layerGroup(layers).addTo(map);
  try{ map.fitBounds(L.latLngBounds(coords),{paddingTopLeft:[30,70],paddingBottomRight:[30,155],animate:false}); }catch(e){}
  try{ setTimeout(()=>{ map.invalidateSize(); try{ map.fitBounds(L.latLngBounds(coords),{paddingTopLeft:[30,70],paddingBottomRight:[30,155],animate:false}); }catch(_){} },120); }catch(e){}
}
function cancelNavConfirm(){
  _pendingNav=null;
  clearNavPreviewRoute();
  try{ closeModal('navConfirmModal'); }catch(e){}
  try{ if(typeof map.setBearing==='function') map.setBearing(0); }catch(e){}
}
function confirmNavConfirm(){
  const p=_pendingNav; _pendingNav=null;
  clearNavPreviewRoute();
  try{ closeModal('navConfirmModal'); }catch(e){}
  if(p) startRouteTo(p.to,p.destName,p.nearLabel,p.res);
}
async function showRouteTo(m){
  const you=MEMBERS[0];
  if(!m||!you||!you.pos) return;
  if(m.posUnknown||!m.pos){ toast('Position inconnue', m.fn+' n’a encore envoyé aucune position.'); return; }
  const name=m.fn||m.name||'destination';
  askNavConfirm({lat:m.pos.lat,lng:m.pos.lng}, name, name);
}
async function showRouteToPlace(p){
  if(!p||typeof p.lat!=='number'||typeof p.lng!=='number'){ toast('Lieu introuvable','Ce lieu n’a pas de position enregistrée.'); return; }
  try{ closeModal('placeMembersModal'); }catch(e){}
  showOnlyMap();
  const name=p.name||'ce lieu';
  askNavConfirm({lat:p.lat,lng:p.lng}, name, name);
}
function stopNavigation(){
  const ns=navState; navState=null;
  navClearArrival();
  navClearCameras();
  const nbStop=$('#navBottom'); if(nbStop) nbStop.classList.add('hidden');
  if(ns){
    try{ if(ns.watchId!=null) navigator.geolocation.clearWatch(ns.watchId); }catch(e){}
    try{ if(ns.wake&&ns.wake.release) ns.wake.release(); }catch(e){}
  }
  try{ if('speechSynthesis' in window) speechSynthesis.cancel(); }catch(e){}
  try{ stopAudioNow(); }catch(e){}
  navClearPanelTimer();
  document.body.classList.remove('nav-on','nav-panel-open','nav-zen');
  try{ if(map&&map.doubleClickZoom) map.doubleClickZoom.enable(); }catch(e){}
  const pnl=$('#navPanel'); if(pnl) pnl.classList.add('hidden');
  const mini=$('#navMini'); if(mini) mini.classList.add('hidden');
  if(compassLocked){ try{ if(typeof map.setBearing==='function') map.setBearing(0); }catch(e){} }
  navUpdateCompass();
}
function clearRoute(){
  stopNavigation();
  if(routeLine){ map.removeLayer(routeLine); routeLine=null; }
  const bn=$('#routeBanner'); if(bn) bn.classList.add('hidden');
}
const _routeStop=$('#routeStop'); if(_routeStop) _routeStop.onclick=clearRoute;
const _navStop=$('#navStop'); if(_navStop) _navStop.onclick=clearRoute;
const _navVoiceBtn=$('#navVoiceBtn');
if(_navVoiceBtn) _navVoiceBtn.onclick=()=>{
  if(!navState) return;
  navState.voiceOn=!navState.voiceOn;
  _navVoiceBtn.innerHTML=navState.voiceOn?(uiIcon('volume')+'<span>Voix</span>'):(uiIcon('volume-off')+'<span>Muet</span>');
  _navVoiceBtn.classList.toggle('off',!navState.voiceOn);
  if(navState.voiceOn) navSpeak('Voix activée.', true);
  else { try{ speechSynthesis.cancel(); }catch(e){} }
};
const _navMiniBtn=document.getElementById('navMini');
if(_navMiniBtn) _navMiniBtn.onclick=navMiniTap;
function updateCompassLock(showHint){
  const locked=!!compassLocked;
  try{
    if(typeof map!=='undefined'&&map){
      if(map.touchRotate){ if(locked) map.touchRotate.disable(); else map.touchRotate.enable(); }
    }
  }catch(e){}
  const mapEl=document.getElementById('map'); if(mapEl) mapEl.classList.toggle('free-rotate',!locked);
  const rot=document.getElementById('mapRotate'); if(rot) rot.classList.toggle('hidden',locked);
  navUpdateCompass();
  if(showHint===false) return;
  toast('Boussole', locked?(navState&&navState.active?'Activée · cap en haut':'Activée · nord en haut'):'Désactivée · tournez la carte librement');
}
function compassSetLocked(on){
  const want=!!on;
  if(want===compassLocked){ updateCompassLock(false); return; }
  compassLocked=want;
  updateCompassLock(true);
  if(compassLocked){
    // Activation : on remet immediatement la carte vers le nord (par defaut).
    try{ if(typeof map.setBearing==='function') map.setBearing(0); }catch(e){}
    if(navState&&navState.active){
      navState.rotateMode='heading';
      navState._bearingApplied=0;
      navState._forceBearing=true;
      navApplyRotation(navState.lastPos,false);
      try{ navFollow(navState.lastPos); }catch(e){} // v386 : garder le zoom navigation
    }
    navUpdateCompass();
  }
}
(function initMapCompass(){
  const btn=document.getElementById('mapCompass'); if(!btn) return;
  btn.onclick=(e)=>{
    if(e){ e.preventDefault(); e.stopPropagation(); }
    compassSetLocked(!compassLocked);
  };
  try{ map.on('rotate', navUpdateCompass); }catch(err){}
  // Rotation tactile garantie sur telephone : boutons Gauche / Droite quand la boussole est desactivee.
  const rotateBy=(deg)=>{ if(compassLocked) return; try{ if(typeof map.setBearing==='function') map.setBearing((map.getBearing()||0)+deg); }catch(err){} navUpdateCompass(); };
  const rl=document.getElementById('rotateLeft'), rr=document.getElementById('rotateRight');
  if(rl) rl.onclick=e=>{ if(e){ e.preventDefault(); e.stopPropagation(); } rotateBy(-15); };
  if(rr) rr.onclick=e=>{ if(e){ e.preventDefault(); e.stopPropagation(); } rotateBy(15); };
  // Rotation libre a la souris (Maj + molette) quand la boussole est desactivee.
  try{
    const mapEl=document.getElementById('map');
    if(mapEl) mapEl.addEventListener('wheel',e=>{
      if(compassLocked||!e.shiftKey) return;
      if(typeof map.setBearing!=='function') return;
      e.preventDefault(); e.stopImmediatePropagation();
      map.setBearing((map.getBearing()||0)+Math.sign(e.deltaY)*5);
    },{passive:false,capture:true});
  }catch(err){}
  updateCompassLock(false);
})();
$('#sheetDir').onclick=()=>{
  const m=MEMBERS.find(x=>x.id===state.selected); if(!m) return;
  showRouteTo(m);
};
$('#sheetMsg').onclick=()=>{
  const m=MEMBERS.find(x=>x.id===state.selected);
  switchView('messages');
  if(m && m.id!=='vous') openChatWith(m.id);
  else openChatWith('all');
  $('#chatInput').focus();
};
$('#sheetCall').onclick=()=>{ const m=MEMBERS.find(x=>x.id===state.selected); callMemberPhone(m); };

/* Trajets contrôles */
histSel.onchange=()=>{ state.histPlaceId=null; state.histDay=histDayKey(new Date()); histResetHours(); renderHistDays(); renderHistOverlays(); loadHistoryForSelected().catch(()=>{}); };
async function loadHistoryForSelected(){
  const m=MEMBERS.find(x=>x.id===(histSel&&histSel.value))||null;
  if(!m||!m.serverId||!authToken) return;
  try{
    const {history}=await apiFetch('/api/history/'+m.serverId);
    // Valeurs réelles uniquement : on remplace l'historique local (qui peut contenir des points de démo)
    m.history=(history||[]).map(h=>({lat:h.lat,lng:h.lng,t:new Date(h.t)})).sort((a,b)=>new Date(a.t)-new Date(b.t));
    fillHistMembers(); renderHistOverlays();
  }catch(e){}
}$('#histRangeStart').oninput=e=>{
  let v=+e.target.value;
  const end=+((state.histHour!=null)?state.histHour:24);
  if(v>end){ v=end; e.target.value=end; }
  state.histHourStart=v; state.histIdx=100;
  updateHistDualFill();
  renderHistOverlays();
};
$('#histRange').oninput=e=>{
  let v=+e.target.value;
  const start=+((state.histHourStart!=null)?state.histHourStart:0);
  if(v<start){ v=start; e.target.value=start; }
  state.histHour=v; state.histIdx=100;
  updateHistDualFill();
  renderHistOverlays();
};
$('#btnPlayHist').onclick=()=>{
  // Pas de Pause : (re)joue le trajet en ~2 secondes, puis le trajet reste affiche.
  const m=MEMBERS.find(x=>x.id===(histSel&&histSel.value))||MEMBERS[0];
  state.histIdx=0;
  state.histPlaying=true;
  $('#btnPlayHist').textContent='Afficher sur carte';
  state._keepHist=true;
  if(m) state.focusId=m.id; // ne pas recentrer sur soi au retour carte (surtout sur telephone)
  // v464 : garder exactement le meme affichage (la fenetre Trajets reste visible, on ne revient plus a l'accueil)
  state.histMode=true;
  renderHistOverlays();
  state._keepHist=false;
  // v465 : sur telephone uniquement, Afficher sur carte = trajets en plein ecran sur la carte + bouton X pour quitter
  if(window.matchMedia && window.matchMedia('(max-width:899px)').matches){
    document.body.classList.add('hist-zen');
    const hz=$('#histZenExit'); if(hz) hz.classList.remove('hidden');
  }
  setTimeout(()=>{ try{ map.invalidateSize(); }catch(e){} },80);
  // Cadrer la carte sur le trajet du jour pour qu'il soit toujours visible (telephone et PC)
  setTimeout(()=>{
    renderHistOverlays();
    if(!m) return;
    const dayKey=state.histDay||histDayKey(new Date());
    const hr=histHourRange();
    const pts=(m.history||[]).filter(h=>{ const d=new Date(h.t); const mins=d.getHours()*60+d.getMinutes(); return histDayKey(d)===dayKey && mins>=hr.startMin && mins<=hr.endMin; });
    if(pts.length>1){
      try{ map.fitBounds(L.latLngBounds(pts.map(p=>[p.lat,p.lng])),{padding:[50,50],animate:false}); }catch(e){}
    } else if(pts.length===1){
      try{ map.setView([pts[0].lat,pts[0].lng],15,{animate:false}); }catch(e){}
    }
  },150);
  setTimeout(()=>{ try{ map.invalidateSize(); }catch(e){} },320);
};
// v465 : quitter le mode trajets plein ecran (telephone) et revenir a la fenetre Trajets
const exitHistZen=()=>{
  document.body.classList.remove('hist-zen');
  const hz=$('#histZenExit'); if(hz) hz.classList.add('hidden');
  setTimeout(()=>{ try{ map.invalidateSize(); renderHistOverlays(); }catch(e){} },80);
};
const _histZenExit=$('#histZenExit'); if(_histZenExit) _histZenExit.onclick=exitHistZen;
// Appui sur la carte (hors lecture) ou sur l'onglet Carte : efface les trajets affiches
map.on('click',()=>{
  if(Date.now()-(state._histTipAt||0)<700) return; // consultation d'un point du trajet : ne pas quitter ni recentrer
  if(currentViewName()==='historique') return; // v463 : toucher la carte ne ferme plus Trajets (seule la fleche retour le fait)
  if(state.histMode && !state.histPlaying && !state.pickingPlace && !state.pickingAddr){ exitHist(); }
});
$('#qaHistory').onclick=()=>switchView('historique');

/* Carte boutons */
function fitFamily(){
  if(zelyHasSavedMapView()) return; // v420 : ne pas ecraser la position choisie par l'utilisateur
  const pts=MEMBERS.filter(inCircle).filter(m=>!m.posUnknown&&m.pos).map(m=>[m.pos.lat,m.pos.lng]);
  if(pts.length) map.fitBounds(L.latLngBounds(pts),{padding:[60,60],animate:false});
}

/* ---------------- GPS RÉEL (PC / téléphone) ---------------- */
let geoWatchId=null, geoCircle=null, geoFirstFix=true, geoLastAddr=null, geoLastAddrAt=0;
const LS_GEO_QUEUE='zely_geo_queue';
let geoQueue=loadJSON(LS_GEO_QUEUE,[])||[];
let netHideTimer=null;

/* -------- Mode hors ligne : les positions sont stockées puis envoyées -------- */
function saveGeoQueue(){ try{ saveJSON(LS_GEO_QUEUE, geoQueue.slice(-500)); }catch(e){} }
function queueFix(lat,lng,acc){
  const last=geoQueue[geoQueue.length-1];
  if(last && haversine({lat,lng},last)<8 && Date.now()-last.t<20000) return; // doublon proche
  geoQueue.push({lat:+lat.toFixed(6),lng:+lng.toFixed(6),acc:Math.round(acc||30),t:Date.now()});
  if(geoQueue.length>500) geoQueue.splice(0,geoQueue.length-500);
  saveGeoQueue();
}
function flushGeoQueue(){
  if(!navigator.onLine || !geoQueue.length) return 0;
  const n=geoQueue.length; geoQueue=[]; saveGeoQueue(); updateNetUI();
  toast('Connexion retrouvée', n+' position'+(n>1?'s':'')+' envoyée'+(n>1?'s':'')+'.');
  return n;
}
function updateNetUI(){
  // v482 : plus de bulle technique « En ligne · position synchronisée » sur la carte.
  // Le mode hors ligne reste signale par un message simple au moment ou le reseau tombe.
  const b=$('#netBadge');
  if(b){ b.classList.add('hidden'); b.classList.remove('offline'); }
  if(netHideTimer){ clearTimeout(netHideTimer); netHideTimer=null; }
}
window.addEventListener('offline',()=>{
  updateNetUI();
  toast('Mode hors ligne','Vos positions sont enregistrées sur le téléphone et seront envoyées dès le retour du réseau.');
  if(state.selected==='vous') updateSheet();
});
window.addEventListener('online',()=>{
  const you=MEMBERS[0];
  flushGeoQueue(); updateNetUI();
  if(you.real) maybeGeoAddress(you.pos.lat,you.pos.lng);
  if(state.selected==='vous') updateSheet();
  renderMembers();
});

function geoSupported(){ return typeof navigator!=='undefined' && !!navigator.geolocation; }
function geoInsecure(){ return !window.isSecureContext && !['localhost','127.0.0.1'].includes(location.hostname); }
function geoError(err){
  const msgs={1:'Localisation en attente : touchez « Réessayer » pour l’autoriser.',2:'Position indisponible — vérifiez le GPS et la connexion.',3:'Délai dépassé — nouvelle tentative en cours.'};
  const msg=(msgs[err&&err.code]||'Localisation indisponible.')+(geoInsecure()?' (HTTPS ou localhost requis.)':'');
  geoState.error=msg; geoState.active=false;
  geoState.lastErrCode=(err&&err.code)||0; geoState.tries=(geoState.tries||0)+1; geoState.lastTryAt=Date.now();
  updateGpsBanner();
  // Aucune notification d'erreur GPS à l'écran : le suivi se relance en silence.
  geoState.lastErrAt=Date.now();
  // Correctif : une erreur du watchPosition (timeout iOS/Opera) ne doit jamais tuer le suivi définitivement.
  if(err&&err.code!==1 && authToken && navigator.geolocation){
    clearTimeout(geoRestartTimer);
    geoRestartTimer=setTimeout(()=>{
      try{ if(geoWatchId!=null) navigator.geolocation.clearWatch(geoWatchId); }catch(e){}
      geoWatchId=null;
      startRealGeo();
    },5000);
  }
}
let geoRestartTimer=null;
function updateGpsBanner(){
  const b=$('#gpsBanner'); if(!b) return;
  const you=MEMBERS[0];
  const show=!geoState.active && !you.real;
  b.classList.toggle('hidden', !show);
  if(show){
    // v482 : message simple pour l'utilisateur, sans details techniques (code / numero d'essai)
    const t=$('#gpsBannerText');
    const err=geoState.error||'Votre position n’est pas envoyée';
    if(t) t.textContent=err;
  }
}
/* Demande de permission de localisation : déclenchée par un geste utilisateur
   (obligatoire sur iOS Safari : sinon le navigateur la bloque silencieusement). */
function askLocationPermission(timeout){
  return new Promise(resolve=>{
    if(!geoSupported()){ resolve(null); return; }
    if(geoInsecure()){ geoState.error='HTTPS requis pour la localisation'; updateGpsBanner(); resolve(null); return; }
    let done=false;
    const finish=p=>{ if(done) return; done=true; resolve(p); };
    navigator.geolocation.getCurrentPosition(p=>{
      try{ applyRealFix(p); }catch(e){}
      finish(p);
    }, err=>{
      geoError(err); finish(null);
    }, {enableHighAccuracy:true, maximumAge:0, timeout:timeout||15000});
  });
}
// iPhone/iPad : Safari refuse geolocation sans geste utilisateur. À chaque toucher, tant qu'aucune
// position n'est obtenue, on (re)demande la permission — sans jamais désarmer l'écouteur trop tôt.
let geoGestureBusy=false;
function onGeoGesture(){
  if(!authToken || !navigator.geolocation || geoInsecure() || geoGestureBusy) return;
  const you=MEMBERS[0];
  if(you && you.real) return;
  geoGestureBusy=true;
  askLocationPermission(15000).then(p=>{
    geoGestureBusy=false;
    if(p){ if(geoWatchId==null) startRealGeo(); }
  }).catch(()=>{ geoGestureBusy=false; });
}
document.addEventListener('pointerdown',onGeoGesture,{passive:true});
document.addEventListener('click',onGeoGesture,{passive:true});
document.addEventListener('touchend',onGeoGesture,{passive:true});
// Réessayer : geste explicite → demande la permission puis redémarre le suivi
$('#btnGpsRetry').onclick=()=>{ geoState.error=null; geoState.tries=(geoState.tries||0)+1; updateGpsBanner(); askLocationPermission(15000).then(()=>startRealGeo()); };
async function maybeGeoAddress(lat,lng){
  if(!navigator.onLine) return; // pas de géocodage hors ligne
  const now=Date.now();
  if(geoLastAddr && now-geoLastAddrAt<45000 && haversine({lat,lng},geoLastAddr)<120) return;
  geoLastAddrAt=now; geoLastAddr={lat,lng};
  const text=await reverseGeocode(lat,lng);
  const you=MEMBERS[0]; if(!you.real) return;
  you.realAddr=text; you.addr=text;
  const el=$('#meSub'); if(el) el.textContent=text+' · '+nowLabel();
  if(state.selected==='vous') updateSheet();
}
function applyRealFix(pos){
  if(!alertsAllowed()) return; // v513 : position ignoree tant que l'utilisateur n'est pas connecte
  if(geoUserOff()) return; // v374 : localisation coupée par l'utilisateur
  const rawLat=pos.coords.latitude, rawLng=pos.coords.longitude;
  // Minimum reel : 1 m (la precision GPS physique ne descend jamais sous ~1 m)
  const acc=Math.max(1,Math.round(pos.coords.accuracy||1));
  const you=MEMBERS[0];
  // Lissage par ponderation d'incertitude : un fix precis ne saute pas, un fix imprecis
  // ne deplace pas brutalement le marqueur. En mouvement rapide, on fait confiance au nouveau fix.
  let lat=rawLat, lng=rawLng;
  const spd=pos.coords.speed!=null?Math.abs(pos.coords.speed)*3.6:0;
  const prev=you._lastFix;
  if(prev&&you.real&&Date.now()-prev.t<120000){
    const dPrev=haversine({lat:rawLat,lng:rawLng},prev);
    const dt=Math.max(1,(Date.now()-prev.t)/1000);
    const vImp=dPrev/dt; // vitesse implicite (m/s) : evite un retard quand la personne marche/roule
    if(dPrev<400&&spd<25&&vImp<2.5){
      const pv=prev.acc*prev.acc, nv=acc*acc;
      let w=pv/(pv+nv); w=Math.max(0.15,Math.min(0.9,w));
      if(acc<=prev.acc) w=Math.max(w,0.75); // fix meilleur : on le suit davantage
      if(vImp>0.6) w=Math.max(w,0.8);        // deplacement reel : pas de retard
      lat=rawLat*w+prev.lat*(1-w); lng=rawLng*w+prev.lng*(1-w);
    }
  }
  you._lastFix={lat,lng,acc,t:Date.now()};
  // 1) ENVOI AU SERVEUR EN PREMIER : aucune autre logique ne peut l'empêcher.
  try{ sendPositionToServer(lat,lng,acc,you.speed||0); }catch(e){}
  try{
    you.real=true; you.geoAccuracy=acc;
    you.pos={lat,lng};
    you.speed=pos.coords.speed!=null?Math.max(0,Math.round(pos.coords.speed*3.6)):0;
    you.paused=you.speed<2; you.mode='GPS réel'; you.updatedAt=Date.now();
    you.history.push({lat,lng,t:new Date()});
    if(you.history.length>600) you.history.splice(0,50);
    lastSelfFixAt=Date.now();
    geoState.active=true; geoState.error=null; updateGpsBanner();
    updateGpsChip();
    checkDrivingEvents(you);
    if(devBattery!=null) you.battery=devBattery;
    // v367 : plus de second cercle GPS en doublon — syncMarkers() dessine deja le cercle personne (accCircles) pour « vous ».
    if(geoCircle){ try{ map.removeLayer(geoCircle); }catch(e){} geoCircle=null; }
    if(geoFirstFix){
      geoFirstFix=false;
      map.setView([lat,lng],16); // placement direct, sans voyage animé sur la carte
      _familyCentered=true;
      delete perimeterInside['vous']; // première vraie position : réamorcer le périmètre en silence
    }
    syncMarkers(); renderMembers(); renderRail();
    if(navigator.onLine){ flushGeoQueue(); maybeGeoAddress(lat,lng); }
    else { queueFix(lat,lng,acc); updateNetUI(); if(state.selected==='vous') updateSheet(); }
  }catch(e){ try{ console.error('applyRealFix:',e); }catch(_){} }
}
function updateGpsChip(){
  const c=$('#gpsChip'); if(c) c.classList.add('hidden');
}
/* v374 : interrupteurs marche/arrêt directs dans Réglages (Localisation + Notifications), respectés partout */
function geoUserOff(){ try{ return localStorage.getItem('zely_geo_off')==='1'; }catch(e){ return false; } }
function pushUserOff(){ try{ return localStorage.getItem('zely_push_off')==='1'; }catch(e){ return false; } }
function stopRealGeoWatch(){
  try{ if(geoWatchId!=null) navigator.geolocation.clearWatch(geoWatchId); }catch(e){}
  geoWatchId=null; geoState.active=false;
  const you=MEMBERS[0];
  if(you){ you.real=false; you.offline=true; you.paused=true; you.speed=0; you.mode='Localisation désactivée'; }
  try{ syncMarkers(); renderMembers(); renderRail(); }catch(e){}
}
function startRealGeo(){
  if(geoUserOff()) return; // localisation désactivée par l'utilisateur : aucun redémarrage automatique
  if(!geoSupported()){ toast('⌖ GPS indisponible','Ce navigateur ne propose pas la géolocalisation.'); return; }
  if(geoInsecure()){ toast('HTTPS requis','Le GPS du téléphone nécessite une page en HTTPS (ou localhost).'); return; }
  if(geoWatchId!=null){ locateRealNow(true); return; }
  geoWatchId=navigator.geolocation.watchPosition(applyRealFix, geoError, {enableHighAccuracy:true, maximumAge:4000, timeout:20000});
}
// Sécurité iOS/Opera : le watchPosition peut mourir silencieusement (mise en veille, onglet suspendu).
// Toutes les 45 s (app visible) + au retour au premier plan : un fix frais est forcé et envoyé au serveur.
setInterval(()=>{ if(authToken && document.visibilityState==='visible' && navigator.geolocation && !geoInsecure()) locateRealNow(true); },20000);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible' && authToken && navigator.geolocation && !geoInsecure()){
    try{ sendHeartbeat(); }catch(e){}
    if(geoWatchId==null) startRealGeo(); else locateRealNow(true);
  }
});
function locateRealNow(silent){
  if(geoUserOff()) return;
  if(!geoSupported()){ toast('⌖ GPS indisponible','Ce navigateur ne propose pas la géolocalisation.'); return; }
  if(geoInsecure()){ toast('HTTPS requis','Le GPS du téléphone nécessite une page en HTTPS (ou localhost).'); return; }
  if(!silent) toast('⌖ Localisation…','Demande de votre position réelle au GPS.');
  navigator.geolocation.getCurrentPosition(p=>{
    applyRealFix(p);
    // v420 : un fix GPS silencieux met a jour le marqueur SANS deplacer la carte ; seul le bouton "Ma position" (non silencieux) recentre.
    if(!silent) state.focusId='vous';
    if(!silent && !(typeof navState!=='undefined'&&navState&&navState.active)) map.flyTo([p.coords.latitude,p.coords.longitude],16,{duration:.8}); // v386 : pendant une navigation, la caméra zoomée navFollow commande la carte
  }, geoError, {enableHighAccuracy:true, maximumAge:0, timeout:15000});
}
map.on('click',()=>{ if(state.pickingPlace) return; });

/* ---------------- Boucle temps réel ---------------- */
let lastMeCardMinute=-1;
function tick(){
  if(!alertsAllowed()) return; // v513 : aucun deplacement simule, aucune alerte ni bip sur l'ecran de connexion
  const dt=ACCEL; // secondes simulées par tick (1/s réelle)
  MEMBERS.forEach(m=>{
    if(m.real){ return; } // position GPS réelle : l'heure vient du serveur, jamais de la simulation
    if(m.offline){ m.speed=0; m.offlineSec=(m.offlineSec||0)+dt; return; }
    stepAgent(m,dt); checkDrivingEvents(m);
    // batterie
    if(m.chargingAtHome && m.paused && isHomePlace(nearestPlaceName(m.pos.lat,m.pos.lng))) m.battery=Math.min(100,m.battery+ (Math.random()<.3?1:0));
    else if(Math.random()<0.02) m.battery=Math.max(0,m.battery-1);
    if(m.battery<=0){ setOffline(m,true,'batterie vide (0%)'); return; }
    m.updatedAt=Date.now();
    m.history.push({lat:m.pos.lat,lng:m.pos.lng,t:new Date()});
    if(m.history.length>600) m.history.splice(0,50);
  });
  OBJECTS.forEach(o=>{ if(!o.serverTracker) stepAgent(o,dt*0.7); }); // trackers réels : jamais simulés
  checkPlaces(); checkPerimeter(); checkBattery(); updatePendingCountdowns();
  if(!state.histMode) syncMarkers(); else { syncMarkers(); renderHistOverlays(); }
  renderMembers(); renderRail(); renderMembersView();
  if(state.selected) updateSheet();
  const you=MEMBERS[0];
  const np=nearestPlaceName(you.pos.lat,you.pos.lng);
  const key=dur=>dur;
  if(new Date().getMinutes()!==lastMeCardMinute){
    lastMeCardMinute=new Date().getMinutes();
    // vérifie le rendu conducteur à la minute
    renderDrivers();
  }
  $('#meBattery').textContent='▰ '+battTxt(you);
  const meStrong=$('#meCard strong');
  if(meStrong) meStrong.textContent = you.real ? 'Votre position' : (np?`Vous êtes à ${np.name}`:'Vous êtes en déplacement');
  const meSub=$('#meSub'); if(meSub) meSub.textContent=addrOf(you)+' · '+nowLabel();
  // expiration bulle
  if(state.bubble && Date.now()>state.bubble.expiresAt){ state.bubble=null; $('#bubbleBanner').classList.add('hidden'); toast('Mode Bulle expiré','Position précise visible à nouveau.'); }
  updateGpsChip();
  // lecture historique
  if(state.histPlaying && state.histMode){
    state.histIdx=Math.min(100,state.histIdx+50);
    if(state.histIdx>=100){ state.histPlaying=false; $('#btnPlayHist').textContent='Afficher sur carte'; }
  }
}

/* ============================================================
   AUTH & INVITATIONS
   Parent : inscription/connexion par téléphone + OTP (SMS simulé en démo).
   Parent ajoute un membre (formulaire, téléphone obligatoire) ->
   code provisoire valable 2 h. Le membre télécharge l'app, choisit
   "Membre", entre son numéro + ce code -> il rejoint la famille.
   Stockage local (démo sans backend) : zely_accounts, zely_session,
   zely_pending_otp, zely_invitations. En production : backend + SMS réel.
   ============================================================ */
const LS_ACCOUNTS='zely_accounts', LS_SESSION='zely_session', LS_OTP='zely_pending_otp', LS_INV='zely_invitations', LS_ACCOUNT_DRAFT='zely_account_draft';
const OTP_TTL_MS = 5*60*1000, PROV_TTL_MS = 2*60*60*1000;
function loadJSON(k,def){ try{ const v=JSON.parse(localStorage.getItem(k)); return v==null?def:v; }catch(e){ return def; } }
function saveJSON(k,v){ localStorage.setItem(k,JSON.stringify(v)); }
function phoneDigits(p){ return String(p||'').replace(/\D/g,''); }
function phoneCanon(p){ let d=phoneDigits(p); if(d.startsWith('00')&&d.length>2) d=d.slice(2); if(d.startsWith('212')&&d.length===12) d='0'+d.slice(3); if(d.length===9&&/^[5-7]/.test(d)) d='0'+d; return d; }
function phoneValid(p){ const d=phoneDigits(p); return d.length>=8 && d.length<=15; }
function phoneMatch(a,b){
  const da=phoneDigits(a), db=phoneDigits(b); if(!da||!db) return false;
  if(da===db) return true;
  const ca=phoneCanon(a), cb=phoneCanon(b);
  return !!ca && !!cb && (ca===cb || ca.endsWith(cb) || cb.endsWith(ca));
}
function genOTP(){ return String(Math.floor(100000+Math.random()*900000)); }
function genProvCode(){ const chars='ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s=''; for(let i=0;i<6;i++) s+=chars[Math.floor(Math.random()*chars.length)]; return 'ZL-'+s; }
function fmtRemaining(ms){
  if(ms<=0) return 'expiré';
  const m=Math.floor(ms/60000), h=Math.floor(m/60);
  return h>=1 ? `${h} h ${String(m%60).padStart(2,'0')}` : `${m} min`;
}
function fmtClock(ts){ return new Date(ts).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}); }

/* ---------------- API serveur (mode réel) ---------------- */
const LS_TOKEN='zely_token';
let authToken=null; try{ authToken=localStorage.getItem(LS_TOKEN); }catch(e){}
try{ if(authToken&&window.ZelyNative) ZelyNative.setToken(authToken); }catch(e){} // APK : réactive les push natifs à l'ouverture
let realTimers=[], lastMsgT=0, lastMsgUpd=0, lastPosSentAt=0, lastPosSent=null, lastPosSentAcc=null, lastSelfFixAt=0, devBattery=null, _familyCentered=false, _msgBaselineDone=false;
const geoState={active:false,error:null,lastFixAt:0};
if(navigator.getBattery) navigator.getBattery().then(b=>{
  const upd=()=>{ devBattery=Math.round(b.level*100); MEMBERS[0].battery=devBattery; MEMBERS[0].batterySource='gps'; MEMBERS[0].batteryAt=Date.now(); if(authToken) publishBatteryAuto(devBattery); };
  upd();
  b.addEventListener('levelchange',upd); b.addEventListener('chargingchange',upd);
}).catch(()=>{});
try{ const mb=parseInt(localStorage.getItem('zely_manual_battery')||'',10); if(!isNaN(mb)) devBattery=Math.max(0,Math.min(100,mb)); }catch(e){}
const myBattEl=$('#myBatteryInput');
let battPubTimer=null;
async function publishBattery(level, source){
  if(!authToken||level==null) return;
  const src=source||'manuel';
  try{
    await apiFetch('/api/me','PATCH',{battery:level,manual:src!=='gps',source:src});
    MEMBERS[0].battery=level; MEMBERS[0].batterySource=src==='gps'?'gps':'manuel'; MEMBERS[0].batteryAt=Date.now();
    renderMembers(); renderRail(); if(state.selected==='vous') updateSheet();
    const st=$('#myBatteryStatus'); if(st) st.textContent='Batterie '+level+'% partagée avec la famille à '+new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+'.';
  }catch(e){
    const st=$('#myBatteryStatus'); if(st) st.textContent='Batterie '+level+'% enregistrée sur cet appareil — elle sera transmise dès que le serveur répond.';
  }
}
let _autoBattTimer=null;
function publishBatteryAuto(level){
  clearTimeout(_autoBattTimer);
  _autoBattTimer=setTimeout(()=>publishBattery(level,'gps'),800);
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&authToken&&devBattery!=null&&!('getBattery' in navigator)===false) publishBatteryAuto(devBattery); });
setInterval(()=>{ if(authToken&&devBattery!=null&&'getBattery' in navigator) publishBatteryAuto(devBattery); },300000);
if(myBattEl){
  try{ const mb=localStorage.getItem('zely_manual_battery'); if(mb!=null) myBattEl.value=mb; }catch(e){}
  myBattEl.addEventListener('input',()=>{
    const v=parseInt(myBattEl.value,10);
    if(isNaN(v)){ devBattery='getBattery'in navigator?devBattery:null; try{localStorage.removeItem('zely_manual_battery');}catch(e){} }
    else{ devBattery=Math.max(0,Math.min(100,v)); try{localStorage.setItem('zely_manual_battery',String(devBattery));}catch(e){} }
    MEMBERS[0].battery=devBattery;
    if(devBattery!=null){ clearTimeout(battPubTimer); battPubTimer=setTimeout(()=>publishBattery(devBattery),700); }
    if(MEMBERS[0].pos&&MEMBERS[0].pos.lat!=null){ lastPosSentAt=0; sendPositionToServer(MEMBERS[0].pos.lat,MEMBERS[0].pos.lng,MEMBERS[0].geoAccuracy||1,MEMBERS[0].speed||0); }
    const st=$('#myBatteryStatus'); if(st&&devBattery!=null) st.textContent='Batterie réglée : '+devBattery+'% — envoyée à la famille avec vos positions.';
  });
  // iPhone (Safari, Opera, Chrome iOS) : WebKit ne fournit jamais le niveau de batterie.
  if(!('getBattery' in navigator)){
    const st=$('#myBatteryStatus');
    if(st) st.textContent='iPhone / iPad (Safari, Opera, Chrome) : le niveau de batterie ne peut pas être lu automatiquement par le navigateur. Saisissez le pourcentage affiché dans iOS : votre famille le verra, avec l’heure de mise à jour.';
  }
}
function deviceInfo(){
  const ua=navigator.userAgent||'';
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
function deviceIconName(d){ return !d ? 'smartphone' : (d.type==='mobile' ? 'smartphone' : (d.type==='tablet' ? 'tablet' : 'monitor')); }
function deviceLabel(d){
  if(!d) return 'Appareil inconnu';
  return (d.platform||'Appareil')+(d.browser?' · '+d.browser:'');
}
function getToken(){ return authToken; }
function setToken(t){ authToken=t; if(t) selfLoggedOut=false; try{ if(t) localStorage.setItem(LS_TOKEN,t); else localStorage.removeItem(LS_TOKEN); }catch(e){} try{ if(window.ZelyNative) ZelyNative.setToken(t||''); }catch(e){} }
async function apiFetch(path,method,body){
  const r=await fetch(path,{method:method||'GET',headers:{'Content-Type':'application/json',...(authToken?{Authorization:'Bearer '+authToken}:{})},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){ const err=new Error(j.error||('Erreur serveur '+r.status)); err.status=r.status; throw err; }
  return j;
}
function stopRealSync(){ realTimers.forEach(clearInterval); realTimers=[]; }
function pushHist(m,pos){
  const t=pos.t?new Date(pos.t):new Date();
  const last=m.history[m.history.length-1];
  if(last && Math.abs(new Date(last.t)-t)<2000) return;
  m.history.push({lat:pos.lat,lng:pos.lng,t});
  if(m.history.length>600) m.history.splice(0,50);
}
function lastUserName(){ try{ return (localStorage.getItem('zely_last_name')||'').trim(); }catch(e){ return ''; } }
function rememberUserName(a){
  try{ const nm=a?String(a.prenom||a.nom||'').trim():''; if(nm) localStorage.setItem('zely_last_name',nm); }catch(e){}
}
function bonRetourMsg(a){
  const nm=a?String(a.prenom||a.nom||'').trim():lastUserName();
  return nm?('Bon retour '+nm+' !'):'Bon retour !';
}
function applyServerAccountToYou(a){
  if(!a) return;
  rememberUserName(a);
  state.myAccountId=a.id;
  Object.assign(MEMBERS[0],{ serverId:a.id, fn:a.prenom||a.nom||'Vous', name:'Vous', rel:'Vous',
    photo:a.photo||null, phone:a.phone, age:a.age, adult18:!!a.adult18, sexe:a.sexe, device:a.device||MEMBERS[0].device||null });
  if(a.address&&a.address.text) MEMBERS[0].addr=a.address.text;
  updateMeIdentity();
}
async function loadFamily(){
  if(!authToken) return;
  try{
    const {members,circle,trackers,serverTime}=await apiFetch('/api/family');
    if(Number.isFinite(+serverTime)) serverClockOffset=+serverTime-Date.now(); // v477 : age calcule sur l'heure serveur
    selfNetDown=false;
    syncServerTrackers(trackers||[]);
    if(circle&&circle.name){ circleNames.famille=circle.name; try{ saveJSON('zely_circle_names',circleNames); }catch(e){} }
    const self=members.find(a=>a.id===state.myAccountId)||members.find(a=>phoneDigits(a.phone)===phoneDigits(state.session&&state.session.phone));
    const you=MEMBERS[0];
    // Demande de position fraîche du Parent : envoyer un fix GPS immédiat (une fois par demande)
    if(self&&self.posRequestAt){
      let handled=0; try{ handled=+localStorage.getItem('zely_posreq_handled')||0; }catch(e){}
      if(+self.posRequestAt>handled){
        try{ localStorage.setItem('zely_posreq_handled',String(self.posRequestAt)); }catch(e){}
        toast('⌖ Position demandée','Envoi de votre position actuelle à la famille…');
        locateRealNow(true);
      }
    }
    if(self){
      state.myAccountId=self.id;
      // Role synchronise depuis le serveur (proprietaire de la famille = Parent, sinon Membre) :
      // corrige les sessions restees sur l'ancien role stocke localement.
      if(circle&&state.session){
        const serverRole=circle.ownerId===self.id?'parent':'member';
        if(state.session.role!==serverRole){ state.session.role=serverRole; saveJSON(LS_SESSION,state.session); }
      }
      Object.assign(you,{serverId:self.id, fn:self.prenom||self.nom||you.fn, name:'Vous', rel:'Vous',
        photo:self.photo||null, phone:self.phone, age:self.age, adult18:!!self.adult18, sexe:self.sexe, birthday:self.birthday||null, device:self.device||you.device||null});
      if(self.address&&self.address.text) you.addr=self.address.text;
      if(self.battery&&self.battery.level!=null){ you.battery=self.battery.level; you.batterySource=self.battery.source; you.batteryAt=self.battery.t; }
      if(self.position&&self.position.battery!=null){ you.battery=self.position.battery; you.batterySource='gps'; you.batteryAt=self.position.t; }
      if(self.position && Date.now()-lastSelfFixAt>10000){
        const selfWasReal=you.real;
        you.pos={lat:self.position.lat,lng:self.position.lng}; you.real=true;
        if(!selfWasReal) delete perimeterInside['vous']; // première position réelle : pas de fausse alerte périmètre
        you.geoAccuracy=self.position.accuracy!=null&&Number.isFinite(+self.position.accuracy)?Math.max(1,+self.position.accuracy):null;
        if(self.position.battery!=null) you.battery=self.position.battery;
        pushHist(you,self.position);
      } else if(!you.real && self.address && self.address.lat!=null){
        you.pos={lat:self.address.lat,lng:self.address.lng}; you._addrCentered=true;
      }
      you.placeSince=(self.placeSince!=null&&Number.isFinite(+self.placeSince))?+self.placeSince:null; // v478 : duree sur le lieu (serveur)
    }
    const keep=new Set();
    members.forEach(a=>{
      if(self&&a.id===self.id) return; keep.add(a.id);
      const fullName=[a.prenom,a.nom].filter(Boolean).join(' ')||'Membre';
      const addrPos=(!a.hiddenFromMe&&a.address&&a.address.lat!=null)?{lat:a.address.lat,lng:a.address.lng}:null;
      const pos=(a.hiddenFromMe||a.controlHidden)?null:(a.position?{lat:a.position.lat,lng:a.position.lng}:addrPos);
      const unknown=!pos;
      let m=MEMBERS.find(x=>x.serverId===a.id);
      if(!m){
        const idx=Math.abs([...a.id].reduce((s,c)=>s+c.charCodeAt(0),0));
        m={ id:'m_'+a.id, serverId:a.id, name:fullName, fn:a.prenom||a.nom||'Membre',
          rel:a.relation||(a.role==='parent'?'Parent':'Membre'),
          color:DYN_COLORS[idx%DYN_COLORS.length],
          battery:(a.battery&&a.battery.level!=null)?a.battery.level:((a.position&&a.position.battery!=null)?a.position.battery:null),
          batterySource:a.batterySource||null, batteryAt:a.batteryAt||null,
          circle:['famille'], itinerary:route('maison','maison'), speedKmh:40, startKey:'maison',
          addr:(a.address&&a.address.text)||'', phone:a.phone, age:a.age, adult18:!!a.adult18, sexe:a.sexe, birthday:a.birthday||null,
          photo:a.photo||null, hiddenMembers:a.hiddenMembers||[], hidePhotosOf:a.hidePhotosOf||[], hiddenFromMe:!!a.hiddenFromMe, controlMode:a.controlMode||'permanent', controlPermanent:a.controlPermanent, controlPlace:a.controlPlace, controlPlaceIds:a.controlPlaceIds||[], controlHidden:!!a.controlHidden, device:a.device||null, driver:!!a.adult18, history:[], real:!!a.position, pos:pos, posUnknown:unknown, paused:true, speed:0, mode:'arrêté' };
        MEMBERS.push(m); initAgent(m,'maison'); m.pos=pos; m.real=!!a.position; m.posUnknown=unknown;
        if(a.position) pushHist(m,a.position);
      } else {
        const wasRealM=m.real;
        Object.assign(m,{name:fullName, fn:a.prenom||a.nom||m.fn, rel:a.relation||m.rel,
          photo:a.photo||null, hiddenMembers:a.hiddenMembers||[], hidePhotosOf:a.hidePhotosOf||[], hiddenFromMe:!!a.hiddenFromMe, controlMode:a.controlMode||'permanent', controlPermanent:a.controlPermanent, controlPlace:a.controlPlace, controlPlaceIds:a.controlPlaceIds||[], controlHidden:!!a.controlHidden, phone:a.phone, age:a.age, adult18:!!a.adult18, sexe:a.sexe, birthday:a.birthday||null, driver:!!a.adult18, device:a.device||m.device||null});
        m.pos=pos; m.real=!!a.position; m.posUnknown=unknown;
        if(!wasRealM&&m.real) delete perimeterInside[m.id];
        if(a.position){ m.geoAccuracy=a.position.accuracy!=null&&Number.isFinite(+a.position.accuracy)?Math.max(1,+a.position.accuracy):null; m.speed=a.position.speed||0;
          if(a.position.battery!=null) m.battery=a.position.battery; pushHist(m,a.position); }
        if(a.battery&&a.battery.level!=null&&(!a.position||a.battery.t>a.position.t)){
          m.battery=a.battery.level; m.batterySource=a.battery.source; m.batteryAt=a.battery.t;
        } else if(a.battery&&a.battery.level!=null){ m.batterySource=a.battery.source; m.batteryAt=a.battery.t; }
        if(a.position) checkDrivingEvents(m);
      }
      m.offline=!a.position; m.updatedAt=a.position?a.position.t:Date.now();
      m.lastSeen=(a.lastSeen!=null&&Number.isFinite(+a.lastSeen))?+a.lastSeen:null; // v477 : pulsation reseau serveur
      m.placeSince=(a.placeSince!=null&&Number.isFinite(+a.placeSince))?+a.placeSince:null; // v478 : sur ce lieu depuis (historique serveur)
      if(!driverStats[m.id]&&m.driver) driverStats[m.id]={dist:0,top:0,brakes:0,accel:0,phone:0};
    });
    // Purge : en mode connecté, MEMBERS = exactement la famille renvoyée par le serveur
    // (supprime les membres démo/simulés résiduels et les doublons éventuels).
    const seenSid=new Set();
    for(let i=MEMBERS.length-1;i>=1;i--){
      const m=MEMBERS[i];
      const isDup=m.serverId&&seenSid.has(m.serverId);
      if(m.serverId) seenSid.add(m.serverId);
      if((m.serverId&&!keep.has(m.serverId))||!m.serverId||isDup){
        if(markers[m.id]){ map.removeLayer(markers[m.id]); delete markers[m.id]; }
        if(accCircles[m.id]){ map.removeLayer(accCircles[m.id]); delete accCircles[m.id]; }
        if(state.selected===m.id){ state.selected=null; $('#memberSheet').classList.add('hidden'); }
        MEMBERS.splice(i,1);
      }
    }
    applyCircleNames(); syncMarkers(); renderMembers(); renderRail(); renderMembersView(); fillHistMembers(); fillChatRecipients();
    if(document.querySelector('.view.active[data-view="agenda"]')) renderAgenda();
    if(state.selected) updateSheet();
    if(!_familyCentered){
      _familyCentered=true;
      if(!zelyHasSavedMapView()){ if(you.real||you._addrCentered) map.setView([you.pos.lat,you.pos.lng],15); else fitFamily(); }
    }
  }catch(e){
    if(e&&e.status===401&&!window.__zelyAuthOut){ window.__zelyAuthOut=true; try{ toast('Session expirée','Reconnectez-vous pour recharger la famille.'); }catch(_){} logout(); }
    else if(!selfLoggedOut){ selfNetDown=true; }
    /* sinon serveur injoignable : on garde l'état actuel et on s'affiche hors ligne */
  }
}
async function loadPlacesServer(){
  if(!authToken) return;
  try{
    const {places:pl}=await apiFetch('/api/places');
    // Le serveur fait foi : on remplace entierement la liste (aucun ancien marqueur conserve).
    places=Array.isArray(pl)?pl:[];
    let changed=dedupePlaces();
    if(shrinkPlaceRadii()) changed=true;
    try{ localStorage.setItem('zely_places',JSON.stringify(places)); }catch(e){}
    drawPlaces(); drawPerimeter(); renderPlaces();
    if(changed) savePlaces();
  }catch(e){}
}
/* ---------------- Meteo de la ville de chaque membre ---------------- */
const _weatherCache={};
const WMO_IC={0:'sun',1:'cloud-sun',2:'cloud-sun',3:'cloud',45:'fog',48:'fog',51:'rain',53:'rain',55:'rain',56:'rain',57:'rain',61:'rain',63:'rain',65:'rain',66:'rain',67:'rain',71:'snow',73:'snow',75:'snow',77:'snow',80:'rain',81:'rain',82:'rain',85:'snow',86:'snow',95:'storm',96:'storm',99:'storm'};
async function weatherFor(m){
  if(!m||!m.pos) return null;
  const key=(Math.round(m.pos.lat*100)/100)+','+(Math.round(m.pos.lng*100)/100);
  const c=_weatherCache[key]; if(c&&Date.now()-c.t<30*60000) return c.w;
  try{
    const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${m.pos.lat}&longitude=${m.pos.lng}&current=temperature_2m,weather_code&timezone=auto`);
    if(!r.ok) return null;
    const j=await r.json(); const cur=j.current||{};
    if(cur.temperature_2m==null) return null;
    const w={t:Math.round(cur.temperature_2m),ic:WMO_IC[cur.weather_code]||'thermometer',tz:j.timezone||null,offset:(j.utc_offset_seconds!=null?+j.utc_offset_seconds:null)};
    _weatherCache[key]={t:Date.now(),w};
    return w;
  }catch(e){ return null; }
}
async function updateWeatherChips(){
  const els=$$('[data-weather]'); if(!els.length) return;
  for(const el of els){
    const m=MEMBERS.find(x=>x.id===el.dataset.weather); if(!m||!m.pos) continue;
    const w=await weatherFor(m);
    if(w&&el.isConnected) el.innerHTML=uiIcon(w.ic)+'<span>'+w.t+'°</span>';
  }
}
async function loadInvitesServer(){
  if(!authToken||!isParentLike()) return;
  try{
    const {invites}=await apiFetch('/api/invites');
    invitations=invites; saveJSON(LS_INV,invitations); renderPending();
  }catch(e){}
}
let lastAlertT=0;
async function loadAlertsServer(){
  if(!authToken) return;
  try{
    const firstLoad=!lastAlertT;
    const {alerts}=await apiFetch('/api/alerts?after='+(lastAlertT||0));
    if(!Array.isArray(alerts)||!alerts.length) return;
    let added=0;
    alerts.forEach(a=>{
      lastAlertT=Math.max(lastAlertT,a.t||0);
      if(a.type==='msg') return;
      const _existingAlert=state.alerts.find(x=>x._sid===a.id);
      if(_existingAlert){
        if(a.reactions){ _existingAlert.reactions=a.reactions; _existingAlert.reacted=!!a.reactions[state.myAccountId||'']; }
        return;
      }
      state.alerts.push({ type:a.type, title:a.title, body:a.body, time:new Date(a.t), reacted:!!(a.reactions&&a.reactions[state.myAccountId||'']), reactions:a.reactions||{}, _sid:a.id, accountId:a.accountId||null, messageId:a.messageId||null });
      added++;
    });
    if(added){
      state.alerts.sort((x,y)=>new Date(y.time)-new Date(x.time));
      if(state.alerts.length>200) state.alerts.length=200;
      if(!firstLoad){ state.unread+=added; }
      updateBadge(); renderAlerts();
    }
  }catch(e){}
}
async function loadMessagesServer(after, afterUpd){  if(!authToken) return;
  try{
    const {messages}=await apiFetch('/api/messages?after='+(after||0)+'&afterUpdate='+(afterUpd||0));
    const baseline=!(after||afterUpd); // premier chargement : l'historique n'est pas "nouveau"
    let incoming=0,lastIncoming=null,updated=false;
    messages.forEach(msg=>{
      lastMsgT=Math.max(lastMsgT,msg.t||0);
      lastMsgUpd=Math.max(lastMsgUpd,msg.updatedAt||0);
      const ex=state.chat.find(c=>c._sid===msg.id || (msg.clientId && c._cid===msg.clientId));
      if(ex){
        if(msg.clientId && !ex._sid) ex._sid=msg.id;
        if(msg.reactors && JSON.stringify(msg.reactors)!==JSON.stringify(ex.reactors||{})){ ex.reactors=msg.reactors; updated=true; }
        if(msg.reply && JSON.stringify(msg.reply)!==JSON.stringify(ex.reply||null)){ ex.reply=msg.reply; updated=true; }
        if(Array.isArray(msg.readBy) && JSON.stringify(msg.readBy)!==JSON.stringify(ex._readBy||[])){ ex._readBy=msg.readBy; updated=true; }
        return;
      }
      const mine=msg.accountId===state.myAccountId;
      let to='all';
      if(msg.to&&msg.to!=='all') to=mine?('m_'+msg.to):('m_'+msg.accountId);
      pushChat(msg.name,msg.text,mine,null,to,mine?'vous':('m_'+msg.accountId));
      const c=state.chat[state.chat.length-1];
      if(c){ c._sid=msg.id; if(msg.clientId) c._cid=msg.clientId; if(mine||readSids.has(msg.id)) c._read=true; if(msg.reactors) c.reactors=msg.reactors; if(msg.reply) c.reply=msg.reply; if(Array.isArray(msg.readBy)) c._readBy=msg.readBy; if(baseline&&!mine){ c._read=true; if(msg.id) readSids.add(msg.id); } }
      if(!mine && !(c&&c._read)){ incoming++; lastIncoming=msg; }
    });
    if(baseline){ saveReadSids(); state.unreadMsg=0; updateBadge(); }
    saveChat();
    if(incoming>0) renderAlerts();
    if(incoming>0) renderConvList();
    if(updated) renderConvList();
    if((incoming>0||updated) && document.querySelector('#chatView') && !document.querySelector('#chatView').classList.contains('hidden')) renderChat();
    if(incoming>0){
      const mv=document.querySelector('[data-view=messages]');
      const inMessages=!!(mv&&mv.classList.contains('active'));
      if(!inMessages){
        state.unreadMsg=(state.unreadMsg||0)+incoming; updateBadge();
        if(_msgBaselineDone){
          const sig=(String(lastIncoming.name||'')+'|'+String(lastIncoming.text||'')).toLowerCase();
          const alreadyPushed=window._lastPushBanner && window._lastPushBanner.sig===sig && (Date.now()-window._lastPushBanner.t)<8000;
          if(!alreadyPushed){ // v494 : afficher banniere + toast + son + notification meme sur la carte
            const chatKey=(lastIncoming.to&&lastIncoming.to!=='all')?('m_'+lastIncoming.accountId):'all';
            messageBeep();
            showMsgBanner(lastIncoming.name, lastIncoming.text, chatKey);
            if(document.hidden) showSysNotif('Message de '+lastIncoming.name, lastIncoming.text, 'msg-'+lastIncoming.id, '/?view=messages&from='+encodeURIComponent(lastIncoming.accountId||'')+'&to='+encodeURIComponent(lastIncoming.to||'all'));
            toast('Nouveau message', lastIncoming.name+' : '+String(lastIncoming.text).slice(0,80)+(incoming>1?(' (+'+(incoming-1)+' autres)'):''));
            const tel=document.querySelector('#toasts .toast:last-child');
            if(tel) tel.onclick=()=>{ tel.remove(); switchView('messages'); setTimeout(()=>{ try{ openChatWith(chatKey); }catch(e){} },150); };
          }
        }
      }
    }
    _msgBaselineDone=true;
  }catch(e){}
}
function sendHeartbeat(){
  if(!authToken) return;
  if(typeof navigator!=='undefined' && navigator.onLine===false) return;
  try{ apiFetch('/api/heartbeat','POST',{}).catch(()=>{}); }catch(e){}
}
function startRealSync(){
  stopRealSync();
  state.chat=[]; lastMsgT=0; lastMsgUpd=0; lastAlertT=0; saveChat();
  // v371 : la carte demarre tout de suite (loadFamily(); loadPlacesServer(); // v371) ; v481 : on renvoie la promesse du premier chargement pour la barre de progression
  const firstLoad=Promise.allSettled([loadFamily(), loadPlacesServer()]);
  setTimeout(()=>{ try{ loadInvitesServer(); }catch(e){} try{ loadMessagesServer(0,0); }catch(e){} try{ loadAlertsServer(); }catch(e){} try{ loadAgendaEvents(); }catch(e){} },900);
  sendHeartbeat(); realTimers.push(setInterval(sendHeartbeat,10000)); // v477 : pulsation toutes les 10 s (en ligne < 30 s)
  realTimers.push(setInterval(loadFamily,5000));
  realTimers.push(setInterval(loadPlacesServer,60000)); // v368 : lieux re-verifies chaque minute (le serveur fait foi)
  realTimers.push(setInterval(()=>loadMessagesServer(lastMsgT,lastMsgUpd),5000));
  realTimers.push(setInterval(loadAlertsServer,5000));
  realTimers.push(setInterval(loadInvitesServer,30000));
  realTimers.push(setInterval(loadAgendaEvents,30000));
  realTimers.push(setInterval(()=>{ try{ loadResetRequests(); }catch(e){} },5000));
  setTimeout(()=>{ try{ loadResetRequests(); }catch(e){} },1500);
  return firstLoad;
}
function urlBase64ToUint8Array(base64String){
  const padding='='.repeat((4-base64String.length%4)%4);
  const base64=(base64String+padding).replace(/-/g,'+').replace(/_/g,'/');
  const raw=window.atob(base64); const out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++) out[i]=raw.charCodeAt(i);
  return out;
}
async function checkAppUpdate(){ return zelyCheckUpdate(); }
async function subscribePush(){
  if(pushUserOff()) return {ok:false,error:'off'}; // v374 : notifications coupées par l'utilisateur
  if(!authToken) return {ok:false,error:'Non connecté.'};
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)) return {ok:false,error:'Push non pris en charge par ce navigateur.'};
  try{
    const reg=await zelyUpdateServiceWorker();
    if(!reg) return {ok:false,error:'Mise à jour du service indisponible.'};
    if(Notification.permission!=='granted') return {ok:false,error:'permission'};
    const {key}=await apiFetch('/api/push/key');
    if(!key) return {ok:false,error:'Clé push serveur absente.'};
    let sub=await reg.pushManager.getSubscription();
    if(!sub) sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(key)});
    window._pushSubscribed=true;
    await apiFetch('/api/push/subscribe','POST',sub.toJSON());
    return {ok:true,sub};
  }catch(e){ return {ok:false,error:(e&&e.message)||String(e)}; }
}
async function unsubscribePush(){ // v374 : arrêt réel des notifications (local + serveur)
  try{
    const reg=await navigator.serviceWorker.ready;
    const sub=reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    if(sub){
      try{ await apiFetch('/api/push/unsubscribe','POST',{endpoint:sub.endpoint}); }catch(e){}
      try{ await sub.unsubscribe(); }catch(e){}
    }
  }catch(e){}
  window._pushSubscribed=false;
}
// Comme Fideliz : re-abonner au retour au premier plan (l'abonnement peut expirer / changer)
let _lastPushResub=0;
function resubPushIfNeeded(){
  if(pushUserOff()||!authToken||!('Notification' in window)||Notification.permission!=='granted') return;
  if(Date.now()-_lastPushResub<60000) return;
  _lastPushResub=Date.now();
  subscribePush();
}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) resubPushIfNeeded(); });
window.addEventListener('focus',resubPushIfNeeded);
function enterRealApp(message){
  setLoggedOutPushFlag(false);
  $('#authGate').classList.add('hidden');
  updateAccountInfo(); updateMeIdentity();
  startRealSync();
  subscribePush();
  setTimeout(()=>{ try{ updateNotifPrompt(); }catch(e){} },700);
  setTimeout(()=>hideSplash(),600);
  try{
    const sp=new URLSearchParams(location.search); const v=sp.get('view');
    if(v&&['membres','lieux','messages','historique','agenda','menu','alertes','accueil'].includes(v)) setTimeout(()=>switchView(v),1200);
    const from=sp.get('from'), to=sp.get('to');
    if(v==='messages' && (from||to)){
      setTimeout(()=>{
        try{
          let key='all';
          if(to&&to!=='all'&&to===state.myAccountId){ const mm=MEMBERS.find(x=>x.serverId===from); if(mm&&mm.id!=='vous') key=mm.id; }
          openChatWith(key);
        }catch(e){}
      },1700);
    }
  }catch(e){}
  setTimeout(()=>{ map.invalidateSize(); },80);
  setTimeout(()=>{ const y=MEMBERS[0]; if(!(y.real||y._addrCentered)) fitFamily(); },900);
  setTimeout(()=>startRealGeo(),500);
  setTimeout(()=>locateRealNow(true),1600); // un fix immédiat, même si watchPosition tarde sur iOS
  if(message) setTimeout(()=>toast(message[0],message[1]||''),350);
}
async function sendPositionToServer(lat,lng,acc,speed){
  if(!authToken) return;
  const now=Date.now();
  // Un fix netrement moins precis n'ecrase pas un envoi recent bien meilleur (evite les sauts),
  // sauf si le membre a vraiment bouge (> 120 m).
  if(lastPosSent&&now-lastPosSentAt<8000&&haversine({lat,lng},lastPosSent)<25) return;
  if(lastPosSent&&lastPosSentAcc!=null&&acc>Math.max(30,lastPosSentAcc*2.5)&&now-lastPosSentAt<30000&&haversine({lat,lng},lastPosSent)<120) return;
  lastPosSentAt=now; lastPosSent={lat,lng}; lastPosSentAcc=acc;
  try{ await apiFetch('/api/positions','POST',{lat,lng,accuracy:acc,speed,battery:devBattery,device:deviceInfo()}); }catch(e){}
}

state.session = loadJSON(LS_SESSION, null);          // {role:'parent'|'member', phone}
let pendingOtp = loadJSON(LS_OTP, null);             // {phone, code, expiresAt, attempts, lastSentAt}
let invitations = loadJSON(LS_INV, []);              // membres ajoutés par le parent
const DEFAULT_YOU = { fn:'Alex', name:'Vous', rel:'Vous', photo:null, phone:null };
let amPhotoData = null;

function showAuthStep(name){
  ['ParentPhone','ParentOtp','Member'].forEach(s=>$('#authStep'+s).classList.toggle('hidden', s.toLowerCase()!==name.toLowerCase() && s!==name));
  const mapStep={parentPhone:'authStepParentPhone',parentOtp:'authStepParentOtp',member:'authStepMember'};
  Object.values(mapStep).forEach(id=>$('#'+id).classList.add('hidden'));
  $('#'+mapStep[name]).classList.remove('hidden');
  // Page de connexion en premier : jamais de bouton Retour dessus
  try{ const bb=$('#parentBackBtn'); if(bb&&typeof parentAuthMode!=='undefined') bb.style.display=(name==='parentPhone'&&parentAuthMode==='login')?'none':''; }catch(e){}
}
/* v481 : barre de progression determinee (etat reel du chargement, 0 a 100 %). */
function setSplashProgress(p){
  p=Math.max(0,Math.min(100,Math.round(+p||0)));
  const bar=$('#splashBar');
  if(bar){
    bar.setAttribute('aria-valuemin','0');
    bar.setAttribute('aria-valuemax','100');
    bar.setAttribute('aria-valuenow',String(p));
    const fill=bar.querySelector('i');
    if(fill) fill.style.setProperty('--splash-progress',p+'%');
  }
  return p;
}
let _splashHiding=false;
function hideSplash(){
  const sp=$('#splash'); if(!sp||sp.classList.contains('hide')||_splashHiding) return;
  _splashHiding=true;
  setSplashProgress(100);
  setTimeout(()=>{
    sp.classList.add('hide');
    setTimeout(()=>{ if(sp&&sp.parentNode) sp.parentNode.removeChild(sp); },520);
  },180);
}
let _logoutPushClean=false;
async function clearPushWhenLoggedOut(){
  if(authToken) return;
  await setLoggedOutPushFlag(true);
  try{
    if('serviceWorker' in navigator){
      const reg=await navigator.serviceWorker.ready;
      try{ const sub=await reg.pushManager.getSubscription(); if(sub){ try{ await sub.unsubscribe(); }catch(e){} } }catch(e){}
      try{ const list=await reg.getNotifications(); (list||[]).forEach(n=>{ try{ n.close(); }catch(e){} }); }catch(e){}
      try{ reg.active&&reg.active.postMessage({type:'LOGGED_OUT'}); }catch(e){}
    }
  }catch(e){}
  window._pushSubscribed=false;
}
function routeToLogin(){
  hideSplash();
  const ag=$('#authGate'); if(ag) ag.classList.remove('restoring');
  // Toujours la page de connexion en premier (le serveur reconnaît Parent ou Membre au numéro + mot de passe).
  clearPushWhenLoggedOut();
  showAuthStep('parentPhone'); if(typeof setParentAuthMode==='function') setParentAuthMode('login');
  authError('#parentError','');
}
function authError(id,msg){ const el=$(id); if(!msg){ el.classList.add('hidden'); return; } el.textContent=msg; el.classList.remove('hidden'); }
function updateAccountInfo(){
  const s=state.session, el=$('#accountInfo'); if(!el) return;
  if(!s){ el.textContent='Non connecté'; return; }
  if(s.role==='parent'){ const a=parentAccountOf(s.phone); const nm=a?[a.prenom,a.nom].filter(Boolean).join(' '):''; el.textContent=`Connecté comme Parent · ${nm?nm+' · ':''}${s.phone||''}`; }
  else if(s.role==='member') el.textContent=`Connecté comme Membre · ${s.phone||''} (rejoint avec un code provisoire)`;
  else el.textContent='Mode démo (sans compte)';
}
function enterApp(message){
  $('#authGate').classList.add('hidden');
  updateAccountInfo(); updateMeIdentity();
  if(authToken) startRealSync();
  setTimeout(()=>{ map.invalidateSize(); fitFamily(); },80);
  setTimeout(()=>{ try{ map.invalidateSize(); }catch(e){} },600);
  setTimeout(()=>startRealGeo(),500); // active le GPS réel (PC / téléphone)
  setTimeout(()=>{ if(!geoState.active&&!MEMBERS[0].real) locateRealNow(false); },1800); // relance la demande de permission
  updateGpsBanner();
  if(message) toast(message[0], message[1]||'');
}
async function logout(){
  selfLoggedOut=true; selfNetDown=false;
  try{ stopAudioNow(); }catch(e){}
  try{ if(typeof sosTimer!=='undefined' && sosTimer){ clearInterval(sosTimer); sosTimer=null; } }catch(e){}
  const oldToken=authToken;
  const waitMax=(p,ms)=>Promise.race([p, new Promise(r=>setTimeout(r,ms))]);
  try{ await waitMax(setLoggedOutPushFlag(true), 400); }catch(e){}
  try{ stopRealSync(); }catch(e){}
  try{ if(typeof clearRoute==='function') clearRoute(); }catch(e){}
  // v497 : couper les notifications push tout de suite (serveur + navigateur + notifications affichees)
  let oldEndpoint='';
  try{
    if('serviceWorker' in navigator){
      const reg0=await waitMax(navigator.serviceWorker.ready, 800);
      if(reg0){ try{ const sub0=await waitMax(reg0.pushManager.getSubscription(), 500); if(sub0){ oldEndpoint=sub0.endpoint||''; } }catch(e){} }
    }
  }catch(e){}
  try{ await waitMax(unsubscribePush(), 1200); }catch(e){}
  try{
    if('serviceWorker' in navigator){
      const reg=await waitMax(navigator.serviceWorker.ready, 800);
      if(reg){
        try{ const sub=await waitMax(reg.pushManager.getSubscription(), 500); if(sub) sub.unsubscribe().catch(()=>{}); }catch(e){}
        try{ const list=await waitMax(reg.getNotifications(), 500); (list||[]).forEach(n=>{ try{ n.close(); }catch(_){} }); }catch(e){}
      }
    }
  }catch(e){}
  try{ if('speechSynthesis' in window) speechSynthesis.cancel(); }catch(e){}
  try{ stopAudioNow(); }catch(e){}
  try{
    if(oldToken){
      await waitMax(fetch('/api/auth/logout',{method:'POST',headers:{'Authorization':'Bearer '+oldToken,'Content-Type':'application/json'},body:JSON.stringify({endpoint:oldEndpoint||''}),keepalive:true}).catch(()=>{}), 1000);
    }
  }catch(e){}
  window._pushSubscribed=false;
  setToken(null);
  state.session=null;
  try{
    localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_SESSION); localStorage.removeItem(LS_CHAT);
    localStorage.removeItem('zely_notif_dismiss');
    localStorage.removeItem('zely_places'); // pas d'ancien lieu conserve d'un compte a l'autre
  }catch(e){}
  try{ document.body.classList.remove('nav-on'); }catch(e){}
  try{ history.replaceState(null,'',location.pathname); }catch(e){}
  try{ location.replace(location.pathname+'?deconnecte='+Date.now()); }catch(e){ location.href=location.pathname+'?deconnecte='+Date.now(); }
}
function applyDefaultYou(){
  Object.assign(MEMBERS[0], { fn:DEFAULT_YOU.fn, name:DEFAULT_YOU.name, rel:DEFAULT_YOU.rel, photo:null, phone:null, age:null, sexe:null });
}
function applyParentProfile(acct){
  if(!acct){ applyDefaultYou(); return; }
  Object.assign(MEMBERS[0], { fn:acct.prenom||'Alex', name:'Vous', rel:'Vous', photo:acct.photo||null, phone:acct.phone||null, age:acct.age!=null?acct.age:null, adult18:!!acct.confirmed18, sexe:null });
}
function parentAccountOf(phone){
  return loadJSON(LS_ACCOUNTS,[]).find(a=>phoneMatch(a.phone,phone))||null;
}
function applyMemberIdentity(inv){
  const fn = inv.prenom || inv.nom || 'Membre';
  Object.assign(MEMBERS[0], { fn, name:[inv.prenom,inv.nom].filter(Boolean).join(' ')||'Vous (membre)', rel:'Vous',
    photo:inv.photo||null, phone:inv.phone, age:inv.age, adult18:!!inv.adult18, sexe:inv.sexe });
}
function updateMeIdentity(){
  const you=MEMBERS[0];
  const av=$('#meCard .me-avatar');
  if(av){ av.innerHTML=avatarInner(you); av.style.setProperty('--c',you.color); }
}

/* ----- Parent : OTP ----- */
let acctPhotoData=null, acctAddrMarker=null;
function acctAddrMode(){ const r=document.querySelector('input[name="acctAddrMode"]:checked'); return r?r.value:'manuelle'; }
function resolvedAccountAddress(){
  const mode=acctAddrMode();
  if(mode==='manuelle'){ const t=$('#acctAddressText').value.trim(); return t?{text:t,source:'manuelle'}:null; }
  return state.accountAddr;
}
function updateAcctAddrSelected(){
  const el=$('#acctAddrSelected');
  if(state.accountAddr){ el.textContent='Adresse choisie : '+state.accountAddr.text; el.classList.remove('hidden'); }
  else el.classList.add('hidden');
}
async function reverseGeocode(lat,lng){
  try{
    const r=await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=fr`);
    const j=await r.json();
    if(j && j.display_name) return j.display_name;
  }catch(e){}
  const nearCasa = lat>33.2 && lat<33.9 && lng>-8.0 && lng<-7.2;
  return nearCasa ? addrFor(lat,lng) : `Coordonnées ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}
$$('input[name="acctAddrMode"]').forEach(r=>r.addEventListener('change',()=>{
  const m=acctAddrMode();
  $('#acctAddrManualWrap').classList.toggle('hidden', m!=='manuelle');
  $('#acctAddrGpsWrap').classList.toggle('hidden', m!=='gps');
  $('#acctAddrMapWrap').classList.toggle('hidden', m!=='carte');
  updateAcctAddrSelected();
}));
$('#acctPhoto').addEventListener('change',async e=>{
  const f=e.target.files[0]; if(!f) return;
  try{ acctPhotoData=await fileToSmallDataURL(f);
    $('#acctPhotoPreview').innerHTML=`<img src="${acctPhotoData}" alt="">`;
    $('#acctPhotoName').textContent='Photo : '+f.name;
  }catch(err){ authError('#parentError','Photo illisible, réessayez avec une autre image.'); }
});
$('#btnDetectAddr').onclick=()=>{
  const st=$('#acctAddrStatus');
  if(!navigator.geolocation){ st.textContent='Géolocalisation non disponible sur cet appareil. Choisissez la saisie manuelle ou la carte.'; return; }
  st.textContent='Détection de votre position en cours…';
  navigator.geolocation.getCurrentPosition(async p=>{
    const lat=p.coords.latitude, lng=p.coords.longitude;
    const text=await reverseGeocode(lat,lng);
    state.accountAddr={text,lat,lng,source:'gps'};
    st.textContent='Position détectée '; updateAcctAddrSelected();
  },()=>{ st.textContent='Localisation refusée. Autorisez-la dans le navigateur, ou choisissez la carte / la saisie manuelle.'; },{enableHighAccuracy:true,timeout:10000});
};
$('#btnPickAddrMap').onclick=()=>{
  state.pickingAddr=true;
  $('#authGate').classList.add('hidden');
  setTimeout(()=>map.invalidateSize(),60);
  toast('Choisissez votre adresse','Touchez l’emplacement de votre domicile sur la carte.');
  map.once('click', async e=>{
    state.pickingAddr=false;
    const text=await reverseGeocode(e.latlng.lat,e.latlng.lng);
    state.accountAddr={text,lat:e.latlng.lat,lng:e.latlng.lng,source:'carte'};
    if(acctAddrMarker) map.removeLayer(acctAddrMarker);
    acctAddrMarker=L.marker([e.latlng.lat,e.latlng.lng]).addTo(map).bindPopup('<b>Mon adresse</b><br>'+text).openPopup();
    updateAcctAddrSelected();
    $('#authGate').classList.remove('hidden');
    showAuthStep('parentPhone');
    setTimeout(()=>map.invalidateSize(),60);
    toast('Adresse choisie sur la carte', text.slice(0,80));
  });
};
/* ---------- Consentement geolocalisation selon le pays du telephone ---------- */
const GEO_LAWS={
  MA:{name:'Maroc',law:'Loi n° 09-08 relative à la protection des personnes physiques à l’égard du traitement des données à caractère personnel',auth:'CNDP (Commission Nationale de Contrôle de la Protection des Données Personnelles)'},
  FR:{name:'France',law:'Règlement (UE) 2016/679 (RGPD), article 6 — licéité du traitement fondé sur le consentement',auth:'CNIL'},
  BE:{name:'Belgique',law:'Règlement (UE) 2016/679 (RGPD), article 6 — consentement',auth:'Autorité de protection des données (GBA/APD)'},
  LU:{name:'Luxembourg',law:'Règlement (UE) 2016/679 (RGPD), article 6 — consentement',auth:'CNPD'},
  CH:{name:'Suisse',law:'Loi fédérale sur la protection des données (nLPD)',auth:'Préposé fédéral à la protection des données (PFPDT)'},
  DE:{name:'Allemagne',law:'Règlement (UE) 2016/679 (RGPD) et BDSG',auth:'BfDI'},
  ES:{name:'Espagne',law:'Règlement (UE) 2016/679 (RGPD) et LOPDGDD',auth:'AEPD'},
  IT:{name:'Italie',law:'Règlement (UE) 2016/679 (RGPD)',auth:'Garante per la protezione dei dati personali'},
  NL:{name:'Pays-Bas',law:'Règlement (UE) 2016/679 (RGPD) et UAVG',auth:'Autoriteit Persoonsgegevens'},
  GB:{name:'Royaume-Uni',law:'UK GDPR et Data Protection Act 2018',auth:'Information Commissioner’s Office (ICO)'},
  US:{name:'États-Unis',law:'lois applicables sur la protection de la vie privée de votre État (ex. CCPA/CPRA en Californie) et politique de confidentialité de Zely Live',auth:'autorités de votre État'},
  DZ:{name:'Algérie',law:'Loi n° 18-07 relative à la protection des personnes physiques dans le traitement des données à caractère personnel',auth:'ANPDP'},
  TN:{name:'Tunisie',law:'Loi organique n° 2004-63 relative à la protection des données personnelles',auth:'INPDP'},
  MR:{name:'Mauritanie',law:'loi n° 2017-020 relative à la protection des données personnelles',auth:'autorité de protection des données'},
  SN:{name:'Sénégal',law:'Loi n° 2008-12 sur la protection des données personnelles',auth:'Commission de protection des données personnelles (CDP)'},
  CI:{name:'Côte d’Ivoire',law:'Loi n° 2013-450 relative à la protection des données personnelles',auth:'ANSUT / autorité compétente'},
  XX:{name:'votre pays',law:'la loi applicable dans le pays où votre téléphone se trouve',auth:'l’autorité locale de protection des données'}
};
const GEO_PREFIXES=[['212','MA'],['213','DZ'],['216','TN'],['222','MR'],['221','SN'],['225','CI'],['352','LU'],['33','FR'],['32','BE'],['41','CH'],['44','GB'],['49','DE'],['34','ES'],['39','IT'],['31','NL'],['1','US']];
const GEO_TZ={'Africa/Casablanca':'MA','Africa/Algiers':'DZ','Africa/Tunis':'TN','Africa/Nouakchott':'MR','Africa/Dakar':'SN','Africa/Abidjan':'CI','Europe/Paris':'FR','Europe/Brussels':'BE','Europe/Zurich':'CH','Europe/Luxembourg':'LU','Europe/London':'GB','Europe/Berlin':'DE','Europe/Madrid':'ES','Europe/Rome':'IT','Europe/Amsterdam':'NL'};
function geoCountryFromPhone(phone){
  const d=String(phone||'').replace(/\D/g,'');
  if(!d||d[0]==='0') return null;
  for(const [p,c] of GEO_PREFIXES){ if(d.startsWith(p)) return c; }
  return null;
}
function geoCountryFromTimezone(){
  try{
    const tz=(Intl.DateTimeFormat().resolvedOptions().timeZone)||'';
    if(GEO_TZ[tz]) return GEO_TZ[tz];
    if(tz.indexOf('America/')===0||tz.indexOf('US/')===0) return 'US';
    if(tz.indexOf('Europe/')===0) return 'FR';
    if(tz.indexOf('Africa/')===0) return 'MA';
  }catch(e){}
  return null;
}
let geoCountryIpCache=null;
async function geoCountryFromIp(){
  if(geoCountryIpCache!==null) return geoCountryIpCache;
  try{
    const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(),3000);
    const r=await fetch('https://ipapi.co/country/',{signal:ctl.signal});
    clearTimeout(to);
    const cc=(await r.text()).trim().toUpperCase();
    geoCountryIpCache=(cc&&GEO_LAWS[cc])?cc:null;
  }catch(e){ geoCountryIpCache=null; }
  return geoCountryIpCache;
}
function detectGeoCountrySync(phone){
  return geoCountryFromTimezone()||geoCountryFromPhone(phone)||geoCountryIpCache||'XX';
}
function geoConsentText(cc){
  const L=GEO_LAWS[cc]||GEO_LAWS.XX;
  return 'Pays détecté : '+L.name+'. Conformément à '+L.law+', Zely Live ne partage votre géolocalisation (position GPS et heure d’enregistrement) qu’avec votre consentement exprès, uniquement avec les membres de votre famille familial, pour la sécurité de la famille. Zely Live ne localise pas les personnes : elle affiche uniquement la position du téléphone utilisé par la personne. Aucune vente ni publicité ciblée. Vous pouvez retirer ce consentement à tout moment en désactivant la localisation ou en supprimant votre compte ; vos droits d’accès, de rectification et d’effacement s’exercent via '+L.auth+'.';
}
function renderGeoConsent(prefix,phone){
  const cc=detectGeoCountrySync(phone);
  const L=GEO_LAWS[cc]||GEO_LAWS.XX;
  const cEl=document.getElementById(prefix+'GeoCountry'); if(cEl) cEl.textContent=L.name;
  const tEl=document.getElementById(prefix+'GeoText'); if(tEl) tEl.textContent=geoConsentText(cc);
  return cc;
}
function currentGeoConsentPayload(prefix,phone){
  const cc=renderGeoConsent(prefix,phone);
  const L=GEO_LAWS[cc]||GEO_LAWS.XX;
  return {country:cc,countryName:L.name,law:L.law,acceptedAt:Date.now(),version:'v1'};
}
function initGeoConsent(){
  const updAcct=()=>renderGeoConsent('acct',($('#parentPhone')||{}).value);
  const updMember=()=>renderGeoConsent('member',($('#memberPhone')||{}).value);
  updAcct(); updMember();
  const pp=$('#parentPhone'); if(pp) pp.addEventListener('input',updAcct);
  const mp=$('#memberPhone'); if(mp) mp.addEventListener('input',updMember);
  if(!geoCountryFromTimezone()){
    geoCountryFromIp().then(cc=>{ if(cc){ updAcct(); updMember(); } });
  }
}
document.addEventListener('DOMContentLoaded',initGeoConsent);

/* Ecran « Partager ma position ? » : ce qui sera partage, acceptation explicite avant le consentement legal */
let _shareResolve=null;
function askShareConsent(){
  return new Promise(resolve=>{
    _shareResolve=resolve;
    openModal('shareConsentModal');
  });
}
function resolveShareConsent(ok){
  closeModal('shareConsentModal');
  const r=_shareResolve; _shareResolve=null;
  if(r) r(!!ok);
}
document.addEventListener('DOMContentLoaded',()=>{
  const a=$('#shareAccept'); if(a) a.onclick=()=>resolveShareConsent(true);
  const r=$('#shareRefuse'); if(r) r.onclick=()=>resolveShareConsent(false);
  const cm=$('#shareConsentModal'); if(cm) cm.addEventListener('click',e=>{ if(e.target===cm) resolveShareConsent(false); });
});
/* Fenetre de consentement au premier plan apres saisie du mot de passe */
let _geoConsentResolve=null;
function askGeoConsent(prefix,phone){
  return new Promise(resolve=>{
    _geoConsentResolve=resolve;
    const cc=detectGeoCountrySync(phone);
    const L=GEO_LAWS[cc]||GEO_LAWS.XX;
    const cEl=$('#gcCountry'); if(cEl) cEl.textContent=L.name;
    const lEl=$('#gcLaw'); if(lEl) lEl.textContent='Conformément à '+L.law+'.';
    const tEl=$('#gcText'); if(tEl) tEl.textContent=geoConsentText(cc);
    const chk=$('#gcCheck'); if(chk) chk.checked=false;
    const acc=$('#gcAccept'); if(acc) acc.disabled=true;
    authError('#gcError','');
    openModal('geoConsentModal');
  });
}
function resolveGeoConsent(ok){
  closeModal('geoConsentModal');
  const r=_geoConsentResolve; _geoConsentResolve=null;
  if(r) r(!!ok);
}
document.addEventListener('DOMContentLoaded',()=>{
  const chk=$('#gcCheck'), acc=$('#gcAccept');
  if(chk&&acc) chk.addEventListener('change',()=>{ acc.disabled=!chk.checked; });
  const accBtn=$('#gcAccept'); if(accBtn) accBtn.onclick=()=>{ if($('#gcCheck')&&$('#gcCheck').checked) resolveGeoConsent(true); };
  const refBtn=$('#gcRefuse'); if(refBtn) refBtn.onclick=()=>resolveGeoConsent(false);
  const clBtn=$('#gcClose'); if(clBtn) clBtn.onclick=()=>resolveGeoConsent(false);
  const gm=$('#geoConsentModal'); if(gm) gm.addEventListener('click',e=>{ if(e.target===gm) resolveGeoConsent(false); });
  let _welcomeResolve=null;
  window._showWelcome=(name)=>new Promise(resolve=>{
    _welcomeResolve=resolve;
    let nm=String(name||'').trim();
    if(!nm){ try{ nm=String(lastUserName()||'').trim(); }catch(e){} }
    const wt=$('#welcomeTitle'); if(wt) wt.textContent=nm?('Bonjour '+nm+', bienvenue !'):'Bienvenue !';
    const wx=$('#welcomeText'); if(wx) wx.textContent=nm?('Bienvenue dans votre famille Zely Live, '+nm+'. Partagez votre position et retrouvez vos proches sur la carte.'):'Bienvenue dans votre famille Zely Live. Partagez votre position et retrouvez vos proches sur la carte.';
    const wm=$('#welcomeModal'); if(wm){ wm.style.display='grid'; wm.classList.remove('hidden'); }
    const ok=$('#welcomeOk'); if(ok) ok.focus();
  });
  window._resolveWelcome=()=>{ const wm=$('#welcomeModal'); if(wm){ wm.classList.add('hidden'); wm.style.display='none'; } const r=_welcomeResolve; _welcomeResolve=null; if(r) r(true); };
  const wOk=$('#welcomeOk'), wX=$('#welcomeClose'), wm=$('#welcomeModal');
  if(wOk) wOk.onclick=()=>window._resolveWelcome();
  if(wX) wX.onclick=()=>window._resolveWelcome();
  if(wm) wm.addEventListener('click',e=>{ if(e.target===wm) window._resolveWelcome(); });
});
async function showWelcome(name){ if(typeof window._showWelcome==='function') return window._showWelcome(name); }

let parentAuthMode='signup';
let signupStep=1, signupLang='fr';
const SIGNUP_I18N={
  fr:{s1:'Votre compte Parent',h1:'Commençons par votre identité.',s2:'Sécurisez votre compte',h2:'Un mot de passe et votre date d’anniversaire.',s3:'Confirmation',h3:'Vérifiez vos informations puis créez votre compte.',steps:'Étape X sur 3',next:'Continuer',create:'Créer mon compte',pwd:'✓ 6 caractères minimum',req:'Les champs sans « facultatif » sont obligatoires.'},
  en:{s1:'Your Parent account',h1:'Let’s start with your identity.',s2:'Secure your account',h2:'A password and your birthday.',s3:'Confirmation',h3:'Check your information and create your account.',steps:'Step X of 3',next:'Continue',create:'Create my account',pwd:'✓ 6 characters minimum',req:'Fields without “optional” are required.'},
  ar:{s1:'حسابك كولي',h1:'لنبدأ بهويتك.',s2:'أمّن حسابك',h2:'كلمة مرور وتاريخ ميلادك.',s3:'التأكيد',h3:'تحقق من معلوماتك ثم أنشئ حسابك.',steps:'الخطوة X من 3',next:'متابعة',create:'إنشاء حسابي',pwd:'✓ 6 أحرف على الأقل',req:'الحقول بدون «اختياري» إلزامية.'}
};
function phoneWithDial(dialId, inputId){
  const dial=($('#'+dialId)||{}).value||'212';
  let n=String(($('#'+inputId)||{}).value||'').replace(/\D/g,'');
  if(n.startsWith('00')) n=n.slice(2);
  if(n.startsWith(dial)&&n.length>dial.length+5) n=n.slice(dial.length);
  if(n.startsWith('0')) n=n.slice(1);
  return dial+n;
}
function signupPhone(){ return phoneWithDial('acctDial','parentPhone'); }
function loginPhone(){ return phoneWithDial('loginDial','parentPhone'); }
function normEmailClient(v){ return String(v||'').trim().toLowerCase(); }
function validEmailClient(v){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v||'')) && String(v||'').length<=254; }
let _signupEmailLastSent=0, _signupEmailAddr='';
async function sendSignupEmailCode(){
  const email=normEmailClient($('#acctEmail')?.value||'');
  const hint=$('#signupEmailHint'), btn=$('#btnSignupEmailCode');
  authError('#parentError','');
  if(!validEmailClient(email)){ authError('#parentError','Adresse e-mail invalide.'); $('#acctEmail')?.focus(); return; }
  const cool=Math.ceil((_signupEmailLastSent+30000-Date.now())/1000);
  if(cool>0){ if(hint) hint.textContent='Patientez '+cool+' s avant de redemander un code.'; return; }
  if(btn){ btn.disabled=true; btn.textContent='Envoi...'; }
  try{
    await apiFetch('/api/auth/email-code','POST',{email,purpose:'signup'});
    _signupEmailLastSent=Date.now(); _signupEmailAddr=email;
    if(hint) hint.textContent='Code envoyé à '+email+'. Vérifiez aussi les courriers indésirables.';
    if(btn) btn.textContent='Renvoyer le code';
    const ci=$('#acctEmailCode'); if(ci) ci.focus();
  }catch(e){ authError('#parentError', e.message||'Envoi de l\'e-mail impossible.'); if(btn) btn.textContent='Recevoir le code'; }
  finally{ if(btn) btn.disabled=false; }
}
function showSignupStep(n){
  signupStep=Math.max(1,Math.min(3,+n||1));
  const L=SIGNUP_I18N[signupLang]||SIGNUP_I18N.fr;
  [1,2,3].forEach(i=>{ const el=$('#signupStep'+i); if(el) el.classList.toggle('hidden', i!==signupStep); });
  const segs=document.querySelectorAll('#authStepParentPhone .signup-progress span');
  segs.forEach((s,i)=>s.classList.toggle('on', i<signupStep));
  const lab=$('#signupStepLabel'); if(lab) lab.textContent=L.steps.replace('X', signupStep);
  const t=$('#parentFormTitle');
  if(t){ const title=signupStep===1?L.s1:(signupStep===2?L.s2:L.s3); t.textContent=title; }
  const hint=$('#parentFormHint'); if(hint) hint.textContent=signupStep===1?L.h1:(signupStep===2?L.h2:L.h3);
  const n1=$('#signupNext1'), n2=$('#signupNext2');
  if(n1) n1.textContent=L.next; if(n2) n2.textContent=L.next;
  const ph=$('#signupPwdHint'); if(ph) ph.textContent=L.pwd;
  const rn=$('#signupRequiredNote'); if(rn) rn.textContent=L.req;
  const bb=$('#parentBackBtn'); if(bb) bb.style.display=parentAuthMode==='login'?'none':'inline-flex';
  if(signupStep===3){ fillSignupSummary(); }
}
function fillSignupSummary(){
  try{
    const prenom=($('#acctPrenom')?.value||'').trim(), nom=($('#acctNom')?.value||'').trim();
    const sn=$('#signupSumName'); if(sn) sn.textContent=[prenom,nom].filter(Boolean).join(' ')||'—';
    const dial=($('#acctDial')?.value||'212'); const num=($('#parentPhone')?.value||'').replace(/\D/g,'').replace(/^0/,'');
    const sp=$('#signupSumPhone'); if(sp) sp.textContent=num?('+'+dial+' '+num):'—';
    const se=$('#signupSumEmail'); if(se) se.textContent=normEmailClient($('#acctEmail')?.value||'')||'—';
    const d=($('#acctBirthDay')?.value||''), ms=$('#acctBirthMonth'); const m=ms?ms.value:'';
    const mName=(ms&&ms.selectedOptions&&ms.selectedOptions[0])?ms.selectedOptions[0].textContent:'';
    const sb=$('#signupSumBirth'); if(sb) sb.textContent=(d&&m)?(d+' '+mName):'—';
  }catch(e){}
}
const SIGNUP_LANGS=['fr','en','ar'];
function markSignupLangUI(){
  const lc=$('#signupLangCode'); if(lc) lc.textContent=signupLang.toUpperCase();
  const lb=$('#signupLangBtn'); if(lb) lb.setAttribute('aria-label','Choisir la langue ('+signupLang.toUpperCase()+')');
  $$('.signup-lang-opt').forEach(o=>{ const on=o.dataset.lang===signupLang; o.classList.toggle('active',on); o.setAttribute('aria-selected',on?'true':'false'); });
  const idx=Math.max(0,SIGNUP_LANGS.indexOf(signupLang));
  $$('#signupLangDots i').forEach((d,i)=>d.classList.toggle('on',i===idx));
}
function applySignupLang(lang,refresh=true){
  signupLang=SIGNUP_LANGS.includes(lang)?lang:'fr';
  markSignupLangUI();
  if(refresh) showSignupStep(signupStep);
}
function langOptionEl(lang){ const t=$('#signupLangTrack'); return t?t.querySelector('.signup-lang-opt[data-lang="'+lang+'"]'):null; }
function scrollLangTo(lang,smooth){
  const t=$('#signupLangTrack'), o=langOptionEl(lang);
  if(!t||!o) return;
  const top=o.offsetTop - (t.offsetTop||0) - Math.max(0,(t.clientHeight-o.offsetHeight)/2);
  try{ t.scrollTo({top:Math.max(0,top),behavior:smooth?'smooth':'auto'}); }catch(e){ t.scrollTop=Math.max(0,top); }
}
function centeredLangIndex(){
  const t=$('#signupLangTrack'); if(!t) return 0;
  const tr=t.getBoundingClientRect(), mid=tr.top+tr.height/2;
  let best=0, bd=Infinity;
  [...t.querySelectorAll('.signup-lang-opt')].forEach((o,i)=>{ const r=o.getBoundingClientRect(); const d=Math.abs((r.top+r.height/2)-mid); if(d<bd){ bd=d; best=i; } });
  return best;
}
function openSignupLangMenu(open){
  const m=$('#signupLangMenu'); if(!m) return;
  const show=(open==null)?m.hasAttribute('hidden'):!!open;
  if(show) m.removeAttribute('hidden'); else m.setAttribute('hidden','');
  const lb=$('#signupLangBtn'); if(lb) lb.setAttribute('aria-expanded',show?'true':'false');
  const t=$('#signupLangTrack');
  if(show&&t){ requestAnimationFrame(()=>{ scrollLangTo(signupLang,false); }); }
}
function initSignupLangMenu(){
  const m=$('#signupLangMenu'), t=$('#signupLangTrack'), lb=$('#signupLangBtn');
  if(!m||!t) return;
  markSignupLangUI();
  $$('.signup-lang-opt').forEach(o=>o.onclick=()=>{ applySignupLang(o.dataset.lang); openSignupLangMenu(false); });
  $$('#signupLangDots i').forEach((d,i)=>d.onclick=()=>{ applySignupLang(SIGNUP_LANGS[i]); scrollLangTo(SIGNUP_LANGS[i],true); });
  let _langT=null;
  t.addEventListener('scroll',()=>{ clearTimeout(_langT); _langT=setTimeout(()=>{ const idx=centeredLangIndex(); applySignupLang(SIGNUP_LANGS[idx]); },160); });
  // Glisser verticalement a la souris sur ordinateur (le tactile utilise le defilement vertical natif)
  let _pd=null;
  t.addEventListener('pointerdown',e=>{ if(e.pointerType==='touch') return; _pd={y:e.clientY,top:t.scrollTop,moved:false,pid:e.pointerId}; });
  t.addEventListener('pointermove',e=>{ if(!_pd) return; const dy=e.clientY-_pd.y; if(Math.abs(dy)>4){ if(!_pd.moved){ _pd.moved=true; t.classList.add('dragging'); try{ t.setPointerCapture(_pd.pid); }catch(_){} } t.scrollTop=_pd.top-dy; } });
  const endDrag=e=>{ if(!_pd) return; const moved=_pd.moved; _pd=null; t.classList.remove('dragging'); try{ t.releasePointerCapture(e.pointerId); }catch(_){} if(moved){ const idx=centeredLangIndex(); applySignupLang(SIGNUP_LANGS[idx]); scrollLangTo(SIGNUP_LANGS[idx],true); } };
  t.addEventListener('pointerup',endDrag);
  t.addEventListener('pointercancel',()=>{ _pd=null; t.classList.remove('dragging'); });
  document.addEventListener('pointerdown',e=>{ if(!m.hasAttribute('hidden')&&!m.contains(e.target)&&!(lb&&lb.contains(e.target))) openSignupLangMenu(false); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') openSignupLangMenu(false); });
}
function signupValidateStep(){
  if(signupStep===1){
    const prenom=$('#acctPrenom').value.trim();
    if(!prenom){ authError('#parentError','Le prénom est requis.'); $('#acctPrenom').focus(); return false; }
    if(!phoneValid(signupPhone())){ authError('#parentError','Numéro de téléphone invalide (8 à 15 chiffres).'); $('#parentPhone').focus(); return false; }
    return true;
  }
  if(signupStep===2){
    const em=normEmailClient($('#acctEmail')?.value||'');
    if(!validEmailClient(em)){ authError('#parentError','Adresse e-mail valide requise pour le compte Parent.'); $('#acctEmail')?.focus(); return false; }
    const emc=String($('#acctEmailCode')?.value||'').trim();
    if(!/^\d{6}$/.test(emc)){ authError('#parentError','Entrez le code de vérification reçu par e-mail (6 chiffres).'); $('#acctEmailCode')?.focus(); return false; }
    if(_signupEmailAddr && _signupEmailAddr!==em){ authError('#parentError','L\'adresse e-mail a changé : recevez un nouveau code.'); $('#acctEmailCode')?.focus(); return false; }
    if($('#acctPassword').value.length<6){ authError('#parentError','Mot de passe trop court (6 caractères minimum).'); $('#acctPassword').focus(); return false; }
    const bd=$('#acctBirthDay').value, bm=$('#acctBirthMonth').value;
    if(!bd){ authError('#parentError','Choisissez le jour de naissance.'); $('#acctBirthDay').focus(); return false; }
    if(!bm){ authError('#parentError','Choisissez le mois de naissance.'); $('#acctBirthMonth').focus(); return false; }
    return true;
  }
  return true;
}
function setParentAuthMode(mode){
  parentAuthMode=mode;
  const login=mode==='login';
  const ag=$('#authGate'); if(ag) ag.classList.toggle('signup-mode',!login);
  ['acctPhotoRow','acctNameRow','acctBirthRow','acctAddrBox','acct18Row','acctGeoConsentRow','signupEmailBox'].forEach(id=>{ const el=$('#'+id); if(el) el.classList.toggle('hidden',login); });
  const btn=$('#btnParentSendOtp');
  if(btn) btn.innerHTML=login
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg><span>Se connecter</span>'
    : '<span>Créer mon compte</span>';
  const sep=$('#authSep'); if(sep) sep.style.display=login?'flex':'none';
  const tog=$('#toggleParentLogin');
  if(tog) tog.innerHTML=login?'Pas encore de compte ? <b>Créer un compte</b>':'J’ai déjà un compte — <b>Se connecter</b>';
  const h=$('#parentFormHint'); if(h) h.textContent=login?'Connectez-vous pour retrouver vos proches.':'Remplissez votre profil et choisissez un mot de passe.';
  const t=$('#parentFormTitle'); if(t){ const nm=lastUserName(); t.innerHTML=login?(nm?'Bon retour '+escHtml(nm)+' !':'Bon retour !'):'Créer mon compte <span class="auth-title-green">Parent</span>'; }
  const fp=$('#btnForgotPwd'); if(fp) fp.style.display=login?'':'none';
  const pp=$('#parentPhone'); if(pp) pp.placeholder=login?'Ex. 06 12 34 56 78':'06 XX XX XX XX';
  // v514 : en connexion, tous les blocs sont visibles sur une seule page (telephone + mot de passe + Se connecter)
  if(login){ [1,2,3].forEach(i=>{ const el=$('#signupStep'+i); if(el) el.classList.remove('hidden'); }); }
  else showSignupStep(1);
  const pw=$('#acctPassword'); if(pw) pw.placeholder=login?'6 caractères minimum':'••••••••';
  const pr=$('#acctPrenom'); if(pr) pr.placeholder='Votre prénom';
  const nm=$('#acctNom'); if(nm) nm.placeholder='Votre nom';
  const bb=$('#parentBackBtn'); if(bb){ bb.classList.toggle('hidden',login); bb.style.display=login?'none':''; } // pas de « Retour » sur la page de connexion (1re page)
}
/* Mot de passe oublie : code provisoire partage via WhatsApp de l'utilisateur (wa.me, gratuit) */
/* Mot de passe oublie : demande envoyee au Parent qui valide dans l'app (gratuit, sans WhatsApp) */
let _forgotReqId=null, _forgotPoll=null;
function forgotErr(sel,msg){ const el=$(sel); if(!el) return; if(!msg){ el.classList.add('hidden'); el.textContent=''; return; } el.textContent=msg; el.classList.remove('hidden'); }
function forgotStep(n){
  const s1=$('#forgotStep1'), s2=$('#forgotStep2'), s3=$('#forgotStep3'), se=$('#forgotStepEmail');
  if(s1) s1.classList.toggle('hidden',n!==1);
  if(s2) s2.classList.toggle('hidden',n!==2);
  if(s3) s3.classList.toggle('hidden',n!==3);
  if(se) se.classList.toggle('hidden',n!==4);
  forgotErr('#forgotError',''); forgotErr('#forgotError2',''); forgotErr('#forgotError3',''); forgotErr('#forgotEmailError','');
}
function stopForgotPoll(){ if(_forgotPoll){ clearInterval(_forgotPoll); _forgotPoll=null; } }
$('#btnForgotPwd').onclick=()=>{
  const cur=($('#parentPhone')||{}).value||'';
  const fp=$('#forgotPhone'); if(fp) fp.value=cur;
  const np=$('#forgotNewPwd'), np2=$('#forgotNewPwd2');
  if(np) np.value=''; if(np2) np2.value='';
  const ep=$('#forgotEmailCode'), en=$('#forgotEmailNewPwd'), en2=$('#forgotEmailNewPwd2');
  if(ep) ep.value=''; if(en) en.value=''; if(en2) en2.value='';
  stopForgotPoll(); _forgotReqId=null;
  forgotStep(1);
  openModal('forgotModal');
  setTimeout(()=>{ if(fp) fp.focus(); },80);
};
$('#forgotClose').onclick=()=>{ stopForgotPoll(); closeModal('forgotModal'); };
$('#btnForgotBack').onclick=()=>{ stopForgotPoll(); forgotStep(1); };
$('#btnForgotEmailBack').onclick=()=>{ stopForgotPoll(); _forgotReqId=null; forgotStep(1); };
$('#forgotEmailCode')?.addEventListener('input',e=>{ e.target.value=e.target.value.replace(/\D/g,'').slice(0,6); });
$('#btnForgotSend').onclick=async()=>{
  const phone=($('#forgotPhone').value||'').trim();
  forgotErr('#forgotError','');
  if(!phoneValid(phone)){ forgotErr('#forgotError','Numero de telephone invalide.'); return; }
  const btn=$('#btnForgotSend'); if(btn){ btn.disabled=true; btn.textContent='Envoi de la demande...'; }
  try{
    const r=await apiFetch('/api/auth/forgot-password','POST',{phone});
    _forgotReqId=r.requestId;
    if(r.emailSent){
      // Parent proprietaire : code temporaire envoye par e-mail (Brevo)
      const fm=$('#forgotEmailMask'); if(fm) fm.textContent=r.maskedEmail||'votre e-mail';
      forgotStep(4);
      setTimeout(()=>{ const ec=$('#forgotEmailCode'); if(ec) ec.focus(); },80);
      return;
    }
    forgotStep(2);
    stopForgotPoll();
    const check=async()=>{
      if(!_forgotReqId) return;
      try{
        const st=await apiFetch('/api/auth/reset-status?id='+encodeURIComponent(_forgotReqId));
        if(st.status==='approved'){ stopForgotPoll(); forgotStep(3); setTimeout(()=>{ const np=$('#forgotNewPwd'); if(np) np.focus(); },80); }
        else if(st.status==='refused'){ stopForgotPoll(); forgotErr('#forgotError2','Le Parent a refuse la demande. Contactez-le ou reessayez.'); }
        else if(st.status==='expired'){ stopForgotPoll(); forgotErr('#forgotError2','Demande expiree. Reessayez.'); }
      }catch(e){}
    };
    _forgotPoll=setInterval(check,2500);
    setTimeout(check,1500);
  }catch(e){ forgotErr('#forgotError', e.message||'Envoi impossible.'); }
  finally{ if(btn){ btn.disabled=false; btn.textContent='Envoyer la demande'; } }
};
$('#btnForgotEmailReset').onclick=async()=>{
  const code=String($('#forgotEmailCode').value||'').trim();
  const p1=$('#forgotEmailNewPwd').value||'', p2=$('#forgotEmailNewPwd2').value||'';
  forgotErr('#forgotEmailError','');
  if(!/^\d{6}$/.test(code)){ forgotErr('#forgotEmailError','Entrez le code reçu par e-mail (6 chiffres).'); return; }
  if(p1.length<6){ forgotErr('#forgotEmailError','Le nouveau mot de passe doit contenir au moins 6 caracteres.'); return; }
  if(p1!==p2){ forgotErr('#forgotEmailError','Les deux mots de passe ne sont pas identiques.'); return; }
  const btn=$('#btnForgotEmailReset'); if(btn){ btn.disabled=true; btn.textContent='Reinitialisation...'; }
  try{
    await apiFetch('/api/auth/reset-email-password','POST',{id:_forgotReqId,code,password:p1});
    closeModal('forgotModal');
    const pp=$('#parentPhone'); if(pp) pp.value=($('#forgotPhone').value||'').trim();
    const ap=$('#acctPassword'); if(ap){ ap.value=''; ap.focus(); }
    toast('Mot de passe modifié','Connectez-vous avec votre nouveau mot de passe.');
  }catch(e){ forgotErr('#forgotEmailError', e.message||'Reinitialisation impossible.'); }
  finally{ if(btn){ btn.disabled=false; btn.textContent='Réinitialiser le mot de passe'; } }
};
$('#btnForgotReset').onclick=async()=>{
  const p1=$('#forgotNewPwd').value||'', p2=$('#forgotNewPwd2').value||'';
  forgotErr('#forgotError3','');
  if(p1.length<6){ forgotErr('#forgotError3','Le nouveau mot de passe doit contenir au moins 6 caracteres.'); return; }
  if(p1!==p2){ forgotErr('#forgotError3','Les deux mots de passe ne sont pas identiques.'); return; }
  const btn=$('#btnForgotReset'); if(btn){ btn.disabled=true; btn.textContent='Reinitialisation...'; }
  try{
    await apiFetch('/api/auth/reset-password-request','POST',{id:_forgotReqId,password:p1});
    stopForgotPoll();
    closeModal('forgotModal');
    const pp=$('#parentPhone'); if(pp) pp.value=($('#forgotPhone').value||'').trim();
    const ap=$('#acctPassword'); if(ap){ ap.value=''; ap.focus(); }
    toast('Mot de passe modifie','Connectez-vous avec votre nouveau mot de passe.');
  }catch(e){ forgotErr('#forgotError3', e.message||'Reinitialisation impossible.'); }
  finally{ if(btn){ btn.disabled=false; btn.textContent='Reinitialiser le mot de passe'; } }
};
/* Cote Parent : demandes de reinitialisation a valider (Oui / Non) */
let _shownResetReq=null;
async function loadResetRequests(){
  if(!authToken||typeof isParentLike!=='function'||!isParentLike()) return;
  if(document.querySelector('.modal:not(.hidden)')) return;
  try{
    const r=await apiFetch('/api/reset-requests');
    const list=r.requests||[];
    if(!list.length) return;
    const req=list[0];
    if(_shownResetReq===req.id) return;
    _shownResetReq=req.id; window._pendingResetReq=req;
    const t=$('#resetApproveText');
    if(t) t.innerHTML='<b>'+escHtml(req.name||'Un membre')+'</b>'+(req.phone?' ('+escHtml(req.phone)+')':'')+' demande a reinitialiser son mot de passe.<br>Autoriser cette reinitialisation ?';
    openModal('resetApproveModal');
  }catch(e){}
}
async function respondResetRequest(approve){
  const req=window._pendingResetReq; if(!req){ closeModal('resetApproveModal'); return; }
  try{
    await apiFetch('/api/reset-requests/'+encodeURIComponent(req.id)+'/respond','POST',{approve:!!approve});
    toast(approve?'Reinitialisation autorisee':'Demande refusee', req.name||'');
  }catch(e){ toast('Erreur', e.message||''); }
  window._pendingResetReq=null; _shownResetReq=null; closeModal('resetApproveModal');
}
$('#btnResetApprove').onclick=()=>respondResetRequest(true);
$('#btnResetRefuse').onclick=()=>respondResetRequest(false);
$('#resetApproveClose').onclick=()=>respondResetRequest(false);
async function submitParentAuth(){
  if(window._parentAuthSubmitting) return;
  const phone=parentAuthMode==='login'?loginPhone():signupPhone();
  const password=$('#acctPassword').value;
  const btn=$('#btnParentSendOtp');
  authError('#parentError','');
  if(!phoneValid(phone)){ authError('#parentError','Numéro de téléphone invalide (8 à 15 chiffres).'); $('#parentPhone').focus(); return; }
  if(password.length<6){ authError('#parentError','Mot de passe trop court (6 caractères minimum).'); $('#acctPassword').focus(); return; }
  if(parentAuthMode!=='login'){
    const prenomV=$('#acctPrenom').value.trim();
    if(!prenomV){ authError('#parentError','Le prénom est requis.'); $('#acctPrenom').focus(); return; }
    const bdVal=$('#acctBirthDay')?$('#acctBirthDay').value.trim():'', bmVal=$('#acctBirthMonth')?$('#acctBirthMonth').value.trim():'';
    if(!/^\d{1,2}$/.test(bdVal)||+bdVal<1||+bdVal>31){ authError('#parentError','Jour de naissance invalide (1 à 31).'); const el=$('#acctBirthDay'); if(el) el.focus(); return; }
    if(!/^\d{1,2}$/.test(bmVal)||+bmVal<1||+bmVal>12){ authError('#parentError','Mois de naissance invalide (1 à 12).'); const el=$('#acctBirthMonth'); if(el) el.focus(); return; }
    const signupEmail=normEmailClient($('#acctEmail')?.value||'');
    const signupEmailCode=String($('#acctEmailCode')?.value||'').trim();
    if(!validEmailClient(signupEmail)){ authError('#parentError','Adresse e-mail valide requise pour le compte Parent.'); $('#acctEmail')?.focus(); return; }
    if(!/^\d{6}$/.test(signupEmailCode)){ authError('#parentError','Entrez le code de vérification reçu par e-mail (6 chiffres).'); $('#acctEmailCode')?.focus(); return; }
    if(_signupEmailAddr && _signupEmailAddr!==signupEmail){ authError('#parentError','L\'adresse e-mail a changé : recevez un nouveau code.'); $('#acctEmailCode')?.focus(); return; }
    if(!$('#acct18').checked){ authError('#parentError','Vous devez confirmer avoir 18 ans ou plus pour créer un compte Parent.'); return; }
    // Fenetre de consentement au premier plan apres saisie du mot de passe
    const okConsent=await askGeoConsent('acct',phone);
    if(!okConsent){ authError('#parentError','Consentement de géolocalisation requis pour créer votre compte.'); return; }
    await showWelcome($('#acctPrenom')?.value||'');
  }
  // 1) Demande de localisation (geste utilisateur) AVANT l'inscription
  if(window._parentAuthSubmitting) return;
  window._parentAuthSubmitting=true;
  const oldTxt=btn.innerHTML; btn.disabled=true; btn.textContent='Localisation en cours…';
  try{
  let fix=null;
  try{ fix=await askLocationPermission(12000); }catch(e){}
  btn.innerHTML=oldTxt;
  try{
    let r;
    if(parentAuthMode==='login'){
      try{
        r=await apiFetch('/api/auth/login','POST',{phone,password});
      }catch(loginErr){
        // Numéro invité (membre) + code provisoire saisi comme mot de passe → écran Connexion Membre
        let st=null;
        try{ st=await apiFetch('/api/auth/invite-status','POST',{phone,code:password}); }catch(e){}
        if(st&&st.invited){
          setMemberAuthMode('join');
          $('#memberPhone').value=phone;
          $('#memberCode').value=st.codeMatches?password.toUpperCase():'';
          $('#memberPassword').value='';
          showAuthStep('member');
          authError('#memberError', st.expired?'Code provisoire expiré : demandez un nouveau code à votre parent.'
            : st.codeMatches?'Code provisoire reconnu — choisissez maintenant votre mot de passe (6 caractères minimum).'
            : 'Entrez le code provisoire donné par votre parent, puis choisissez votre mot de passe.');
          $('#memberPassword').focus();
          return;
        }
        throw loginErr;
      }
    } else {
      const prenom=$('#acctPrenom').value.trim(), nom=$('#acctNom').value.trim();
      if(!prenom){ authError('#parentError','Le prénom est requis.'); $('#acctPrenom').focus(); return; }
      // Nom facultatif : s'il est vide, il sera enregistré sans nom de famille.
      let address=resolvedAccountAddress();
      if(fix && (acctAddrMode()==='gps'||!address)){
        const txt=await reverseGeocode(fix.coords.latitude,fix.coords.longitude);
        state.accountAddr={text:txt,lat:fix.coords.latitude,lng:fix.coords.longitude,source:'gps'};
        const ai=$('#acctAddressText'); if(ai) ai.value=txt;
        updateAcctAddrSelected();
        address=resolvedAccountAddress();
      }
      if(!$('#acct18').checked){ authError('#parentError','Vous devez confirmer avoir 18 ans ou plus pour créer un compte Parent.'); return; }
      let addrObj=null;
      if(address){
        addrObj={text:address.text,lat:address.lat!=null?address.lat:null,lng:address.lng!=null?address.lng:null};
        if(addrObj.lat==null&&address.text){ const g=await geocodeAddressSmart(address.text); if(g){ addrObj.lat=g.lat; addrObj.lng=g.lng; } }
      }
      const birthDay=+$('#acctBirthDay').value, birthMonth=+$('#acctBirthMonth').value;
      r=await apiFetch('/api/auth/signup','POST',{phone,password,prenom,nom,email:signupEmail,emailCode:signupEmailCode,photo:acctPhotoData,address:addrObj,birthDay,birthMonth,adult18:true,geoConsent:currentGeoConsentPayload('acct',phone),device:deviceInfo()});
      try{ localStorage.removeItem(LS_ACCOUNT_DRAFT); }catch(e){}
      try{ localStorage.removeItem(LS_OTP); }catch(e){}
      _signupEmailLastSent=0; _signupEmailAddr='';
    }
    setToken(r.token);
    const loggedRole=(r.account&&r.account.role==='parent')?'parent':'member';
    try{ localStorage.setItem('zely_last_phone',phone); localStorage.setItem('zely_last_role',loggedRole); }catch(e){}
    state.session={ role:loggedRole, phone }; saveJSON(LS_SESSION,state.session);
    applyServerAccountToYou(r.account);
    if(parentAuthMode!=='login'){
      // Première inscription : fenêtre de choix du nom de la famille avant d'entrer dans l'app
      if(r.circle&&r.circle.name){ circleNames[state.circle]=r.circle.name; try{ saveJSON('zely_circle_names',circleNames); }catch(e){} }
      openFamilyNamePrompt();
      return;
    }
    enterRealApp([bonRetourMsg(r.account)]);
  }catch(e){ authError('#parentError', e.message||'Connexion au serveur impossible. Vérifiez que le serveur Zely Live est démarré.'); }
  }finally{
    window._parentAuthSubmitting=false;
    btn.disabled=false; btn.innerHTML=oldTxt;
  }
}
let pendingFirstEnter=false;
function openFamilyNamePrompt(){
  pendingFirstEnter=true;
  const ag=$('#authGate'); if(ag) ag.classList.add('hidden');
  const inp=$('#familyNameInput');
  if(inp) inp.value=circleNames[state.circle]||'';
  authError('#familyNameError','');
  openModal('familyNameModal');
  setTimeout(()=>{ if(inp){ inp.focus(); inp.select(); } },80);
}
async function finishFirstSignup(saveName){
  if(!pendingFirstEnter) return;
  pendingFirstEnter=false;
  const name=($('#familyNameInput')?.value||'').trim();
  if(saveName){
    if(!name){ authError('#familyNameError','Le nom de la famille est obligatoire — ou touchez « Plus tard ».'); return; }
    try{ await apiFetch('/api/circle','PATCH',{name}); circleNames[state.circle]=name; saveJSON('zely_circle_names',circleNames); applyCircleNames(); }
    catch(e){ authError('#familyNameError', e.message||'Enregistrement impossible.'); pendingFirstEnter=true; return; }
  }
  closeModal('familyNameModal');
  enterRealApp(['Compte Parent créé','Votre famille est prête : ajoutez vos proches dans l’onglet Famille.']);
}
$('#btnSaveFamilyName').onclick=()=>{ void finishFirstSignup(true); };
$('#btnSkipFamilyName').onclick=()=>{ void finishFirstSignup(false); };
$('#familyNameInput').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); void finishFirstSignup(true); } });
function sendParentOtp(){ return submitParentAuth(); }
function verifyParentOtp(){ return submitParentAuth(); } // l'étape OTP n'est plus utilisée (mot de passe)
function updateOtpCountdowns(){
  const btn=$('#btnResendOtp'); if(!btn) return;
  if(!pendingOtp){ $('#otpCountdown').textContent='—'; return; }
  const left=pendingOtp.expiresAt-Date.now();
  const s=Math.max(0,Math.ceil(left/1000));
  $('#otpCountdown').textContent = left<=0 ? 'expiré' : `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  const cool=Math.max(0,Math.ceil((pendingOtp.lastSentAt+30000-Date.now())/1000));
  btn.disabled = cool>0; btn.textContent = cool>0 ? `Renvoyer le code (${cool} s)` : 'Renvoyer le code';
}
$('#parentBackBtn').onclick=()=>{
  if(parentAuthMode!=='login' && signupStep>1){ showSignupStep(signupStep-1); return; }
  setParentAuthMode('login'); showAuthStep('parentPhone');
};
(()=>{ const b1=$('#signupNext1'); if(b1) b1.onclick=()=>{ if(signupValidateStep()) showSignupStep(2); };
  const b2=$('#signupNext2'); if(b2) b2.onclick=()=>{ if(signupValidateStep()) showSignupStep(3); };
  const bk2=$('#signupBack2'); if(bk2) bk2.onclick=()=>showSignupStep(1);
  const bk3=$('#signupBack3'); if(bk3) bk3.onclick=()=>showSignupStep(2);
  $$('.signup-edit').forEach(b=>b.onclick=()=>showSignupStep(+b.dataset.editStep||1));
  const lb=$('#signupLangBtn'); if(lb) lb.onclick=e=>{ e.stopPropagation(); openSignupLangMenu(); };
  initSignupLangMenu();
})();
$$('[data-auth-back]').forEach(b=>b.onclick=()=>{
  const dest=b.dataset.authBack;
  if(dest==='login'||dest==='role'){ setParentAuthMode('login'); showAuthStep('parentPhone'); return; }
  showAuthStep(dest);
});
$('#btnParentSendOtp').onclick=sendParentOtp;
$('#btnSignupEmailCode')?.addEventListener('click',()=>{ void sendSignupEmailCode(); });
$('#acctEmailCode')?.addEventListener('input',e=>{ e.target.value=e.target.value.replace(/\D/g,'').slice(0,6); });
$('#btnVerifyOtp').onclick=verifyParentOtp;
$('#otpInput').addEventListener('input',e=>{ e.target.value=e.target.value.replace(/\D/g,'').slice(0,6); });
$('#otpInput').addEventListener('keydown',e=>{ if(e.key==='Enter') verifyParentOtp(); });
$('#btnResendOtp').onclick=()=>submitParentAuth();
$('#toggleParentLogin').onclick=()=>{
  // Depuis la page de connexion : « Créer un compte » affiche directement le formulaire Parent.
  if(parentAuthMode==='login'){ setParentAuthMode('signup'); showAuthStep('parentPhone'); authError('#parentError',''); }
  else { setParentAuthMode('login'); authError('#parentError',''); }
};
const EYE_OPEN_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12A3 3 0 1 1 9.88 9.88"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
$$('[data-pwd-eye]').forEach(btn=>btn.onclick=e=>{
  e.preventDefault();
  const inp=document.getElementById(btn.dataset.pwdEye); if(!inp) return;
  const show=inp.type==='password';
  inp.type=show?'text':'password';
  if(show) inp.dataset.manualShow='1'; else delete inp.dataset.manualShow;
  if(inp._peekTimer){ clearTimeout(inp._peekTimer); inp._peekTimer=null; }
  if(show&&inp._hidePeek) inp._hidePeek();
  const _pt=btn.querySelector('.pwd-eye-txt');
  if(_pt) _pt.textContent=show?'Masquer':'Afficher';
  else btn.textContent=show?'Masquer':'Afficher';
  btn.setAttribute('aria-label', show?'Masquer le mot de passe':'Afficher le mot de passe');
  inp.focus();
});
/* Frappe du mot de passe : apercu 1 seconde en surcouche (le champ reste type=password,
   donc ni perte de saisie ni fermeture du clavier mobile), puis remasque. */
$$('input[type=password]').forEach(inp=>{
  const wrap=inp.closest('.pwd-wrap');
  const peek=wrap?wrap.querySelector('.pwd-peek'):null;
  const hidePeek=()=>{ if(peek) peek.hidden=true; if(wrap) wrap.classList.remove('peeking'); };
  inp._hidePeek=hidePeek;
  const showPeek=()=>{
    if(!peek||inp.dataset.manualShow||!inp.value) { hidePeek(); return; }
    // Principe iPhone : seul le dernier caractere tape s'affiche, les autres restent masques.
    peek.textContent='•'.repeat(Math.max(0,inp.value.length-1))+inp.value.slice(-1);
    const cs=getComputedStyle(inp);
    const ch=Math.max(20, inp.clientHeight||inp.offsetHeight||38);
    peek.style.font=cs.font;
    peek.style.left=(inp.offsetLeft+parseFloat(cs.paddingLeft||'12')+1)+'px';
    peek.style.top=(inp.offsetTop+(inp.clientTop||0))+'px';
    peek.style.height=ch+'px';
    peek.style.lineHeight=ch+'px';
    peek.style.whiteSpace='nowrap';
    peek.hidden=false;
    wrap.classList.add('peeking');
  };
  inp.addEventListener('input',()=>{
    if(inp.dataset.manualShow) return;
    const grew=inp.value.length>(inp._prevLen||0);
    inp._prevLen=inp.value.length;
    if(grew){
      showPeek();
      if(inp._peekTimer) clearTimeout(inp._peekTimer);
      inp._peekTimer=setTimeout(hidePeek,1000);
    } else hidePeek();
  });
  inp.addEventListener('blur',()=>{ hidePeek(); inp._prevLen=inp.value.length; });
});
$('#btnLogout').onclick=logout;
$('#btnSettingsGeo').onclick=()=>{ closeModal('settingsModal'); locateRealNow(false); };

/* ----- Membre : numéro + code provisoire (2 h) ----- */
let memberAuthMode='join';
function setMemberAuthMode(mode){
  memberAuthMode='join';
  const row=$('#memberCodeRow'); if(row) row.classList.remove('hidden');
  $('#btnMemberJoin').textContent='Rejoindre ma famille';
}
async function joinAsMember(){
  const phone=$('#memberPhone').value.trim();
  const password=$('#memberPassword').value;
  const btn=$('#btnMemberJoin');
  authError('#memberError','');
  if(!phoneValid(phone)){ authError('#memberError','Numéro de téléphone invalide. Entrez le numéro que votre parent a inscrit pour vous.'); return; }
  if(password.length<6){ authError('#memberError','Mot de passe trop court (6 caractères minimum). Choisissez-en un pour protéger votre compte.'); return; }
  const code=$('#memberCode').value.trim().toUpperCase();
  if(memberAuthMode!=='login'&&!code){ authError('#memberError','Entrez le code provisoire donné par votre parent.'); return; }
  if(memberAuthMode!=='login'){
    // v510 : ecran « Partager ma position ? » avant le consentement legal (ce qui sera partage, arret possible dans Reglages)
    const okShare=await askShareConsent();
    if(!okShare){ authError('#memberError','Partage de position refusé : vous ne pouvez pas rejoindre la famille sans partager votre position.'); return; }
    // Fenetre de consentement legal au premier plan apres saisie du mot de passe
    const okConsent=await askGeoConsent('member',phone);
    if(!okConsent){ authError('#memberError','Consentement de géolocalisation requis pour rejoindre la famille.'); return; }
  }
  // Demande de localisation (geste utilisateur) AVANT la connexion — obligatoire sur iOS Safari
  const oldTxt=btn.innerHTML; btn.disabled=true; btn.textContent='Localisation en cours…';
  try{ await askLocationPermission(12000); }catch(e){}
  btn.disabled=false; btn.innerHTML=oldTxt;
  try{
    if(memberAuthMode==='login'){
      const r=await apiFetch('/api/auth/login','POST',{phone,password});
      setToken(r.token);
      try{ localStorage.setItem('zely_last_phone',phone); localStorage.setItem('zely_last_role',r.account.role||'member'); }catch(e){}
      state.session={ role:r.account.role||'member', phone }; saveJSON(LS_SESSION,state.session);
      applyServerAccountToYou(r.account);
      enterRealApp([bonRetourMsg(r.account),'Votre famille Zely Live est à jour.']);
      return;
    }
    const r=await apiFetch('/api/auth/join','POST',{phone,code,password,geoConsent:currentGeoConsentPayload('member',phone),device:deviceInfo()});
    setToken(r.token);
    try{ localStorage.setItem('zely_last_phone',phone); localStorage.setItem('zely_last_role','member'); }catch(e){}
    state.session={ role:'member', phone }; saveJSON(LS_SESSION,state.session);
    applyServerAccountToYou(r.account);
    await showWelcome(r.account&&(r.account.prenom||r.account.nom)||'');
    enterRealApp(['Bienvenue dans ta famille !','Ta position réelle apparaîtra sur la carte de tes proches.']);
  }catch(e){ authError('#memberError', e.message||'Connexion au serveur impossible.'); }
}
$('#btnMemberJoin').onclick=joinAsMember;

/* ----- Parent : ajouter un membre -> code provisoire 2 h ----- */
const DYN_PRESETS=[
  { itinerary:route('maison','ecole','parc','maison'), startKey:'maison', speedKmh:34 },
  { itinerary:route('maison','parc','ecole','maison'), startKey:'parc', speedKmh:42 },
  { itinerary:route('maison','travail','parc','maison'), startKey:'maison', speedKmh:50 },
  { itinerary:route('maison','ecole','maison'), startKey:'ecole', speedKmh:28 },
];
const DYN_COLORS=['#0891b2','#65a30d','#c026d3','#0284c7','#db2777','#059669'];
function inviteDisplayName(inv){ return [inv.prenom,inv.nom].filter(Boolean).join(' ') || 'Membre'; }
function inviteToMember(inv){
  const idx=Math.abs([...inv.id].reduce((a,c)=>a+c.charCodeAt(0),0))%DYN_PRESETS.length;
  const preset=DYN_PRESETS[idx];
  const isAdult = !!inv.adult18 || (inv.age!=null && inv.age>=18);
  return { id:'dyn_'+inv.id, dyn:true, inviteId:inv.id,
    name:inviteDisplayName(inv), fn:inv.prenom||inv.nom||'Membre', rel:inv.relation||'Membre',
    color:DYN_COLORS[idx%DYN_COLORS.length], battery:60+Math.round(Math.random()*35),
    circle:['famille'], itinerary:preset.itinerary, speedKmh:preset.speedKmh, startKey:preset.startKey,
    addr:'12 Rue des Lilas, Casablanca', phone:inv.phone, age:inv.age, adult18:!!inv.adult18, sexe:inv.sexe, photo:inv.photo||null,
    driver:isAdult, _replies:['D’accord','Bien reçu !','Je suis en route','Parfait, merci !'] };
}
function backfillFor(m){
  let idx=m.itinerary.findIndex(p=>p.lat===POIS[m.startKey].lat); if(idx<0) idx=0;
  let t=Math.random()*.8; const h=96;
  for(let i=0;i<h;i++){
    const from=m.itinerary[idx%m.itinerary.length], to=m.itinerary[(idx+1)%m.itinerary.length];
    t+=.03+Math.random()*.04; if(t>=1){ t=0; idx++; }
    const cur=interpolate(from,to,Math.min(t,1));
    m.history.push({lat:cur.lat,lng:cur.lng,t:new Date(Date.now()-(h-i)*15*60*1000)});
  }
}
function rebuildDynamics(){
  if(authToken) return; // mode réel : la famille vient du serveur (loadFamily)
  for(let i=MEMBERS.length-1;i>=0;i--){
    if(MEMBERS[i].dyn){ const id=MEMBERS[i].id; if(markers[id]){ map.removeLayer(markers[id]); delete markers[id]; } MEMBERS.splice(i,1); }
  }
  invitations.filter(inv=>inv.status==='joined').forEach(inv=>{
    if(state.session && state.session.role==='member' && state.session.inviteId===inv.id) return; // c'est "Vous"
    const m=inviteToMember(inv); MEMBERS.push(m); initAgent(m,m.startKey); backfillFor(m);
    if(m.driver) driverStats[m.id]={ dist:Math.round(80+Math.random()*300), top:55+Math.round(Math.random()*35), brakes:Math.round(Math.random()*3), accel:Math.round(Math.random()*2), phone:Math.round(Math.random()*2) };
  });
  applyMemberLabels();
  fillHistMembers(); fillChatRecipients();
}
function showProvCode(inv){
  $('#amStepForm').classList.add('hidden'); $('#amStepCode').classList.remove('hidden');
  $('#provCodeValue').textContent=inv.code;
  $('#provCodeMeta').textContent=`Pour ${inviteDisplayName(inv)} · ${inv.phone} · valide jusqu’à ${fmtClock(inv.expiresAt)} (2 h)`;
  state._lastProvInv=inv;
}
function syncAmButtons(){
  const inp=$('#amPhone'); const ok=inp&&phoneValid(inp.value);
  ['btnCreateMember','btnGenProv'].forEach(id=>{ const b=$('#'+id); if(b){ b.disabled=!ok; b.classList.toggle('am-disabled',!ok); } });
}
function initAmBirthday(){
  const days=['amBirthDay','meBirthDay'], months=['amBirthMonth','meBirthMonth'];
  const ms=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  days.forEach(id=>{ const d=$('#'+id); if(!d||d.options.length>1) return; let h='<option value="">Jour</option>'; for(let i=1;i<=31;i++) h+=`<option value="${i}">${i}</option>`; d.innerHTML=h; });
  months.forEach(id=>{ const m=$('#'+id); if(!m||m.options.length>1) return; let h='<option value="">Mois</option>'; ms.forEach((n,i)=>{ h+=`<option value="${String(i+1).padStart(2,'0')}">${n}</option>`; }); m.innerHTML=h; });
}
initAmBirthday();
function renderAmVisibility(){
  const who=$('#amVisWho'), sees=$('#amVisSees'); if(!who||!sees) return;
  const list=MEMBERS.filter(x=>inCircle(x)&&x.serverId&&!x.dyn);
  const mk=()=>list.map(x=>`<label class="am-vis-item"><input type="checkbox" data-sid="${x.serverId}" checked><span class="pm-av mini" style="--c:${x.color}">${avatarInner(x)}</span><span class="am-vis-name">${escHtml(x.id==='vous'?'Vous (Parent)':x.name)}</span></label>`).join('');
  who.innerHTML=mk(); sees.innerHTML=mk();
}
function resetAddMemberForm(){
  ['amPrenom','amNom','amAge','amPhone'].forEach(id=>$('#'+id).value='');
  const bd=$('#amBirthDay'), bm=$('#amBirthMonth'); if(bd) bd.value=''; if(bm) bm.value='';
  renderAmVisibility();
  $('#am18').checked=true;
  const sr=document.querySelector('input[name="amSexeR"][value=""]'); if(sr) sr.checked=true;
  $('#amRelation').value='Membre';
  const as=$('#amAgeSel'); if(as){ as.value=''; $('#amAge').value=''; $('#am18').checked=true; }
  amPhotoData=null; $('#amPhoto').value='';
  $('#memberPhotoPreview').textContent='?'; $('#memberPhotoPreview').innerHTML='?';
  $('#amPhotoName').textContent='Aucune photo — initiale affichée sur la carte.';
  authError('#amError','');
  $('#amStepForm').classList.remove('hidden'); $('#amStepCode').classList.add('hidden');
  syncAmButtons();
}
function syncAdultFromAge(ageEl, chkEl){
  if(!ageEl||!chkEl) return;
  ageEl.addEventListener('input',()=>{ const v=parseInt(ageEl.value,10); if(!isNaN(v)) chkEl.checked=v>=18; });
}
syncAdultFromAge($('#amAge'), $('#am18'));
syncAdultFromAge($('#meAge'), $('#me18'));
$('#amAgeSel').addEventListener('change',e=>{
  const v=e.target.value;
  if(v===''){ $('#amAge').value=''; $('#am18').checked=true; }
  else if(v==='none'){ $('#amAge').value=''; $('#am18').checked=false; }
  else { $('#amAge').value=v; $('#am18').checked=false; }
});
$('#btnGenProv').onclick=()=>{ const b=$('#btnCreateMember'); if(b&&!b.disabled) b.click(); };
$('#amPhone').addEventListener('input',syncAmButtons);
(function initAmMore(){
  const b=$('#btnAmMore'), box=$('#amMoreOptions'); if(!b||!box) return;
  b.onclick=()=>{ const open=box.classList.toggle('hidden')===false; b.setAttribute('aria-expanded',open?'true':'false'); b.textContent=open?'Masquer les options':'Plus d’options (photo, nom, anniversaire, visibilité)'; };
})();
(function initContactPicker(){
  const b=$('#btnPickContact'); if(!b) return;
  const ok=('contacts' in navigator)&&navigator.contacts&&typeof navigator.contacts.select==='function';
  if(!ok){ b.classList.add('hidden'); return; }
  b.classList.remove('hidden');
  b.onclick=async()=>{
    try{
      const sel=await navigator.contacts.select(['name','tel'],{multiple:false});
      if(!sel||!sel.length) return;
      const c=sel[0];
      const nm=(c.name&&c.name[0])||''; const tel=(c.tel&&c.tel[0])||'';
      if(nm&&!$('#amPrenom').value.trim()) $('#amPrenom').value=nm.split(' ')[0];
      if(tel) $('#amPhone').value=tel;
      syncAmButtons();
    }catch(e){ toast('Contacts','Impossible de choisir un contact sur cet appareil.'); }
  };
})();
/* « + Ajouter un membre » : affiché uniquement dans la vue Membres (#btnAddMemberFromView) */
$('#amPhoto').addEventListener('change',async e=>{
  const f=e.target.files[0]; if(!f) return;
  try{ amPhotoData=await fileToSmallDataURL(f);
    $('#memberPhotoPreview').innerHTML=`<img src="${amPhotoData}" alt="">`;
    $('#amPhotoName').textContent='Photo : '+f.name;
  }catch(err){ authError('#amError','Photo illisible, réessayez avec une autre image.'); }
});
function fileToSmallDataURL(file){
  return new Promise((res,rej)=>{
    const img=new Image(), url=URL.createObjectURL(file);
    img.onload=()=>{ const c=document.createElement('canvas'); const s=Math.min(1,200/Math.max(img.width,img.height)||1);
      c.width=Math.max(1,Math.round(img.width*s)); c.height=Math.max(1,Math.round(img.height*s));
      c.getContext('2d').drawImage(img,0,0,c.width,c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg',.82)); };
    img.onerror=rej; img.src=url;
  });
}
$('#btnCreateMember').onclick=async()=>{
  let phone=$('#amPhone').value.trim();
  const rawPhone=phone;
  const pd=phone.replace(/\D/g,'');
  const cc=($('#amCountry')?.value||'212').replace(/\D/g,'')||'212';
  if(rawPhone.trim().startsWith('+')) phone=pd;
  else if(pd.startsWith(cc)) phone=pd;
  else if(pd.startsWith('0')) phone=cc+pd.slice(1);
  else if(pd) phone=cc+pd;
  if(!phone){ authError('#amError','Le numéro de téléphone est obligatoire (seul champ requis).'); $('#amPhone').focus(); return; }
  if(!phoneValid(phone)){ authError('#amError','Numéro invalide (8 à 15 chiffres).'); return; }
  const ageRaw=$('#amAge').value.trim();
  const age=ageRaw===''?null:+ageRaw;
  if(age!=null && (isNaN(age)||age<0||age>120)){ authError('#amError','Âge invalide (0 à 120 ans).'); return; }
  const adult18=$('#am18').checked || (age!=null&&age>=18);
  const bDay=$('#amBirthDay')?$('#amBirthDay').value:'', bMon=$('#amBirthMonth')?$('#amBirthMonth').value:'';
  if((bDay&&!bMon)||(!bDay&&bMon)){ authError('#amError','Date de naissance : choisissez le jour ET le mois (ou laissez vide).'); return; }
  const birthday=bDay&&bMon?('0000-'+bMon+'-'+String(bDay).padStart(2,'0')):null;
  const visHiddenFromViewers=$$('#amVisWho input[type=checkbox]').filter(c=>!c.checked).map(c=>c.dataset.sid);
  const visHiddenFromNew=$$('#amVisSees input[type=checkbox]').filter(c=>!c.checked).map(c=>c.dataset.sid);
  if(MEMBERS.some(m=>m.serverId&&phoneMatch(m.phone,phone))){ authError('#amError','Ce numéro est déjà membre de la famille.'); return; }
  if(invitations.some(i=>phoneMatch(i.phone,phone)&&i.status==='pending'&&Date.now()<=i.expiresAt)){ authError('#amError','Une invitation est déjà en cours pour ce numéro. Voir « En attente de connexion » ci-dessous (vous pouvez y renvoyer un code).'); return; }
  try{
    const r=await apiFetch('/api/invite','POST',{phone, prenom:$('#amPrenom').value.trim()||null, nom:$('#amNom').value.trim()||null,
      age, adult18, sexe:(document.querySelector('input[name="amSexeR"]:checked')||{}).value||null, relation:$('#amRelation').value||null, photo:amPhotoData,
      birthday, visHiddenFromViewers, visHiddenFromNew});
    invitations.push(r.invite); saveJSON(LS_INV,invitations);
    showProvCode(r.invite); renderPending(); renderMembersView();
    addAlert('place',`Invitation créée pour ${inviteDisplayName(r.invite)}`,`Code provisoire valable 2 h · ${phone}`);
    toast('Code provisoire créé',`À donner au membre · expire à ${fmtClock(r.invite.expiresAt)}`);
  }catch(e){ authError('#amError', e.message||'Création impossible (serveur injoignable).'); }
};
$('#btnCopyProvCode').onclick=async()=>{ const inv=state._lastProvInv; if(!inv) return; try{ await navigator.clipboard.writeText(inv.code);}catch(e){} toast('Code copié',inv.code); };
$('#btnCopyProvBoth').onclick=async()=>{ const inv=state._lastProvInv; if(!inv) return; const txt='Téléphone : '+inv.phone+'\nCode : '+inv.code; try{ await navigator.clipboard.writeText(txt); }catch(e){} toast('Téléphone et code copiés',inv.phone+' · '+inv.code); };

/* ----- Parent : nommer son réseau / sa famille, renommer un membre ----- */
const LS_CIRCLES='zely_circle_names', LS_LABELS='zely_member_labels';
let circleNames = loadJSON(LS_CIRCLES, { famille:'Famille Moreau', amis:'Amis proches', travail:'Travail' });
let memberLabels = loadJSON(LS_LABELS, {});
const CIRCLE_ICONS = { famille:'', amis:'', travail:'' };
function isParentLike(){ return !state.session || state.session.role==='parent'; }
function applyCircleNames(){
  const sel=$('#circleSelect'); if(!sel) return;
  [...sel.options].forEach(o=>{ o.textContent=(CIRCLE_ICONS[o.value]||'')+(circleNames[o.value]||o.value); });
  if(circleNames[state.circle]) sel.value=state.circle;
  const cur=circleNames[state.circle]||sel.value;
  const h=$('#chatFamilyName'); if(h) h.textContent=cur;
  const mh=$('#membersNetworkName'); if(mh) mh.textContent=cur;
  document.title=cur+' · Zely Live';
}
function applyMemberLabels(){
  if(authToken) return; // mode réel : identités gérées par le serveur
  if(typeof memberLabels==='undefined') return;
  MEMBERS.forEach(m=>{ const lab=memberLabels[m.id]; if(!lab) return;
    if(m.id==='vous' && state.session && state.session.role!=='demo') return; // Parent/Membre : identité = compte/invitation
    Object.assign(m, lab); });
  updateMeIdentity();
}
$('#btnRenameCircle').onclick=()=>{
  if(!isParentLike()){ toast('Réservé au Parent',`Seul le parent peut renommer la famille « ${circleNames[state.circle]||''} ».`); return; }
  $('#renameCircleFor').textContent=circleNames[state.circle]||'';
  $('#renameCircleInput').value=circleNames[state.circle]||'';
  authError('#renameCircleError','');
  openModal('renameModal');
  setTimeout(()=>{ $('#renameCircleInput').focus(); $('#renameCircleInput').select(); },60);
};
$('#btnSaveCircleName').onclick=async()=>{
  const name=$('#renameCircleInput').value.trim();
  if(!name){ authError('#renameCircleError','Le nom de la famille est obligatoire.'); return; }
  const btn=$('#btnSaveCircleName');
  if(authToken){
    btn.disabled=true;
    try{ await apiFetch('/api/circle','PATCH',{name}); }
    catch(e){ btn.disabled=false; authError('#renameCircleError', e.message||'Enregistrement impossible sur le serveur.'); return; }
    btn.disabled=false;
  }
  circleNames[state.circle]=name; saveJSON(LS_CIRCLES,circleNames);
  applyCircleNames(); closeModal('renameModal');
  addAlert('place',`Famille renommée : ${name}`,`Renommée par le Parent`);
  toast('Famille renommée',`« ${name} » est enregistré pour toute la famille.`);
};
let renamingMemberId=null;
$('#sheetInfo').onclick=()=>{
  const m=MEMBERS.find(x=>x.id===state.selected); if(!m) return;
  const d=m.device;
  if(!d){ toast('Appareil de '+m.fn,'Aucune information reçue pour le moment (position jamais envoyée depuis cet appareil).'); return; }
  const kind=d.type==='mobile'?'Téléphone':(d.type==='tablet'?'Tablette':'Ordinateur');
  toast(kind+' · '+d.platform, 'Navigateur : '+(d.browser||'Inconnu')+' · utilisé par '+(m.fn||m.name));
};
$('#btnSaveMemberName').onclick=()=>{
  const m=MEMBERS.find(x=>x.id===renamingMemberId); if(!m) return;
  const prenom=$('#rmPrenom').value.trim(), nom=$('#rmNom').value.trim();
  const fn=prenom||nom||m.fn, name=[prenom,nom].filter(Boolean).join(' ')||fn;
  memberLabels[m.id]={ fn, name }; saveJSON(LS_LABELS,memberLabels);
  Object.assign(m,{fn,name});
  closeModal('renameMemberModal'); renderMembers(); renderRail(); fillHistMembers(); selectMember(m.id,false);
  toast('Membre renommé',`${name} sur la carte et dans la liste.`);
};

/* ----- Membres en attente (vue Parent) ----- */
function renderPending(){
  const sec=$('#pendingSection'), list=$('#pendingList'); if(!sec) return;
  const pend=invitations.filter(i=>i.status==='pending');
  sec.classList.toggle('hidden', pend.length===0);
  $('#pendingCount').textContent=pend.length;
  list.innerHTML='';
  pend.forEach(inv=>{
    const name=inviteDisplayName(inv);
    const d=document.createElement('div'); d.className='pending-card';
    d.innerHTML=`
      <div class="m-avatar" style="--c:#b45309">${inv.photo?`<img src="${inv.photo}" alt="">`:(inv.prenom||inv.nom||'?')[0].toUpperCase()}</div>
      <div class="m-main"><div class="m-name" style="font-size:15px">${name}</div>
        <div class="m-status">${inv.phone} · ${inv.relation||'Membre'}${adultLabel(inv)?' · '+adultLabel(inv):''}</div>
        <div class="m-status">Code <span class="pending-code">${inv.code}</span> · <span data-pending-exp="${inv.expiresAt}"></span></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">
        <button class="icon-btn member-edit-pen" data-act="edit" title="Modifier" aria-label="Modifier">${uiIcon('edit')}<span>Modifier</span></button>
      </div>`;
    d.querySelector('[data-act=edit]').onclick=()=>openMemberEditForInvite(inv);
    list.appendChild(d);
  });
  updatePendingCountdowns();
}
function resetAddMemberFormKeepCode(inv){ /* le formulaire sera rouvert vierge à la prochaine ouverture */ }
function updatePendingCountdowns(){
  $$('[data-pending-exp]').forEach(el=>{
    const left=+el.dataset.pendingExp-Date.now();
    el.textContent = left<=0 ? 'expiré — cliquez « Nouveau code »' : `expire dans ${fmtRemaining(left)} (à ${fmtClock(+el.dataset.pendingExp)})`;
  });
}

/* ----- Onglet Membres : voir, modifier, supprimer (Parent) ----- */
const LS_DELETED='zely_deleted_members';
let editingTarget=null, editPhotoData=null, editAddr=null, editInitialBirthday=null;
function ensureRelationOption(sel, val){
  if(!val) return;
  if(![...sel.options].some(o=>o.value===val)){ const o=document.createElement('option'); o.textContent=val; o.value=val; sel.appendChild(o); }
  sel.value=val;
}
let _mvSig='';
function renderMembersView(){
  const wrap=$('#membersViewList'); if(!wrap) return;
  const q=(($('#searchInput')||{}).value||'').toLowerCase().trim();
  const parent=isParentLike();
  const addBtn=$('#btnAddMemberFromView'); if(addBtn) addBtn.classList.toggle('hidden',!parent);
  const _youDp=displayPos(MEMBERS[0]);
  const youPos=_youDp?{lat:_youDp.lat,lng:_youDp.lng}:(MEMBERS[0]&&MEMBERS[0].pos);
  // Ne pas reconstruire la liste (et faire bouger l'affichage) si rien n'a change.
  const sig=JSON.stringify([q,parent,state.selected,MEMBERS.filter(inCircle).map(m=>[
    m.id,m.name,m.fn,m.rel,m.hiddenFromMe,m.offline,m.paused,m.speed>=40,m.posUnknown,
    m.pos?Math.round(m.pos.lat*1e5)+':'+Math.round(m.pos.lng*1e5):null,
    m.addr||'',m.realAddr||'',m.battery,m.batterySource,typeof m.photo==='string'?m.photo.length:0,
    m.birthday||'',m.phone||'',m.age,m.sexe||'',m.adult18,!!m.real,m.updatedAt||0
  ])]);
  if(sig===_mvSig){ updateWeatherChips(); return; }
  _mvSig=sig;
  wrap.innerHTML='';
  let visible=0;
  MEMBERS.filter(inCircle).forEach(m=>{
    if(q && !m.name.toLowerCase().includes(q)) return;
    visible++;
    const isYou = m.id==='vous';
    const _batt=m.hiddenFromMe?null:m.battery;
    const battLow=_batt!=null&&_batt<=20;
    const battLabel=m.hiddenFromMe?'n.d.':battTxt(m);
    const battPct=(m.hiddenFromMe||_batt==null)?0:Math.max(0,Math.min(100,+_batt));
    const _dp=displayPos(m);
    const distTxt=m.hiddenFromMe?'position masquée':(isYou?'0 m de vous':((m.posUnknown||!m.pos||!youPos)?'position inconnue':(_dp?fmtDist(haversine({lat:_dp.lat,lng:_dp.lng},youPos))+' de vous':fmtDist(haversine(m.pos,youPos))+' de vous')));
    const subTxt=areaText(m);
    const row=document.createElement('div');
    row.className='fam-row'+(state.selected===m.id?' selected':'')+(battLow?' low-batt':'');
    row.dataset.memberId=m.id;
    const canEditRow=parent||isYou;
    row.innerHTML=`
      <div class="fam-av m-avatar" style="--c:${m.color}">${avatarInner(m)}</div>
      <div class="fam-main">
        <div class="fam-name">${escHtml(isYou ? 'Vous' : (m.fn||m.name))}</div>
        <div class="fam-sub">${escHtml(subTxt)}</div>
      </div>
      ${canEditRow?`<button type="button" class="fam-edit" data-act="edit" title="Modifier ce membre" aria-label="Modifier ce membre">${uiIcon('edit')}<span>Modifier</span></button>`:''}`;
    row.onclick=e=>{ if(e.target.closest('.fam-edit')) return; if(m.hiddenFromMe){ if(parent) openMemberEditForMember(m); return; } selectMember(m.id,true); };
    const famEd=row.querySelector('.fam-edit'); if(famEd) famEd.onclick=e=>{ e.stopPropagation(); openMemberEditForMember(m); };
    if(parent||isYou){
      let _lp=null;
      const start=()=>{ _lp=setTimeout(()=>{ _lp=null; openMemberEditForMember(m); },650); };
      const cancel=()=>{ if(_lp){ clearTimeout(_lp); _lp=null; } };
      row.addEventListener('pointerdown',start); row.addEventListener('pointerup',cancel); row.addEventListener('pointercancel',cancel); row.addEventListener('pointerleave',cancel);
    }
    wrap.appendChild(row);
  });
  $('#membersViewCount').textContent=visible;
  renderBirthdays();
  updateWeatherChips();
  renderMembersPending();
}
function daysToBirthday(bd){
  const [,mo,da]=String(bd).split('-').map(Number);
  const now=new Date(); now.setHours(0,0,0,0);
  let d=new Date(now.getFullYear(),mo-1,da);
  if(d<now) d=new Date(now.getFullYear()+1,mo-1,da);
  return Math.round((d-now)/864e5);
}
function ageTurning(bd){
  const y=+String(bd).slice(0,4);
  if(!y||y<1900) return null; // date de naissance jour/mois sans annee
  const d=new Date(); d.setDate(d.getDate()+daysToBirthday(bd));
  return d.getFullYear()-y;
}
function renderBirthdays(){
  const wrap=$('#birthdaySection'); if(!wrap) return;
  const list=MEMBERS.filter(m=>m.birthday).map(m=>({m,days:daysToBirthday(m.birthday)})).sort((a,b)=>a.days-b.days);
  if(!list.length){ wrap.innerHTML=''; return; }
  wrap.innerHTML='<div class="bd-banner-wrap"><img class="bd-banner" src="birthday-banner.png?v=193" alt="Anniversaire"></div><div class="bd-list">'+list.map(({m,days})=>{
    const dt=new Date(); dt.setDate(dt.getDate()+days);
    const lab=days===0?'Aujourd’hui !':(days===1?'Demain':'dans '+days+' j');
    return `<div class="bd-item"><span class="bd-av m-avatar" style="--c:${m.color}">${avatarInner(m)}</span>
      <div class="bd-main"><strong>${escHtml(m.fn||m.name)}</strong><span>${dt.toLocaleDateString('fr-FR',{day:'numeric',month:'long'})} · ${lab}</span></div></div>`;
  }).join('')+'</div>';
}
function renderMembersPending(){
  const sec=$('#membersPendingSection'), list=$('#membersPendingList'); if(!sec) return;
  const pend=invitations.filter(i=>i.status==='pending');
  sec.classList.toggle('hidden', pend.length===0);
  $('#membersPendingCount').textContent=pend.length;
  list.innerHTML='';
  pend.forEach(inv=>{
    const name=inviteDisplayName(inv);
    const d=document.createElement('div'); d.className='pending-card';
    d.innerHTML=`
      <div class="m-avatar" style="--c:#b45309">${inv.photo?`<img src="${inv.photo}" alt="">`:(inv.prenom||inv.nom||'?')[0].toUpperCase()}</div>
      <div class="m-main"><div class="m-name" style="font-size:15px">${name}</div>
        <div class="m-status">${inv.phone} · ${inv.relation||'Membre'}${adultLabel(inv)?' · '+adultLabel(inv):''}</div>
        <div class="m-status">Code <span class="pending-code">${inv.code}</span> · <span data-pending-exp="${inv.expiresAt}"></span></div>
      </div>
      <div class="row-actions">
        <button class="icon-btn member-edit-pen" data-act="edit" title="Modifier" aria-label="Modifier">${uiIcon('edit')}<span>Modifier</span></button>
      </div>`;
    d.querySelector('[data-act=edit]').onclick=()=>openMemberEditForInvite(inv);
    list.appendChild(d);
  });
  updatePendingCountdowns();
}
function setEditPhotoUI(photo){
  editPhotoData=photo||null;
  const prev=$('#mePhotoPreview');
  prev.innerHTML = photo ? `<img src="${photo}" alt="">` : uiIcon('contact');
}
function updateMeTitlePhone(v){ const el=$('#meTitlePhone'); if(!el) return; const t=String(v||'').trim(); el.textContent=t?('\u00b7 '+t):''; }
function fillEditForm(f){
  $('#meTitleFor').textContent=f.title;
  updateMeTitlePhone(f.phone);
  setEditPhotoUI(f.photo);
  $('#mePrenom').value=f.prenom||''; $('#meNom').value=f.nom||'';
  const bdStr=String(f.birthday||'');
  const bdM=bdStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const bdDayEl=$('#meBirthDay'), bdMonEl=$('#meBirthMonth');
  if(bdDayEl) bdDayEl.value=bdM?String(+bdM[3]):'';
  if(bdMonEl) bdMonEl.value=bdM?bdM[2]:'';
  editInitialBirthday=bdM?bdStr:null;
  const bbEl=$('#meBirthdayBlock'); if(bbEl) bbEl.classList.toggle('hidden', !!(editingTarget&&editingTarget.kind==='invite'));
  const sexeRadio=document.querySelector(`input[name="meSexeR"][value="${CSS.escape(f.sexe||'')}"]`)||document.querySelector('input[name="meSexeR"][value=""]'); if(sexeRadio) sexeRadio.checked=true;
  syncSexeBtn(); const sl0=$('#meSexeList'); if(sl0) sl0.classList.add('hidden'); const sb0=$('#meSexeBtn'); if(sb0) sb0.textContent=sb0.textContent.replace(/[▴▾]\s*$/,'').trim()+' ▾';
  ensureRelationOption($('#meRelation'), f.relation||'Membre');
  $('#mePhone').value=f.phone||'';
  { const mp=$('#mePhone'); if(mp&&!mp._zelyPhoneBound){ mp._zelyPhoneBound=true; mp.addEventListener('input',()=>updateMeTitlePhone(mp.value)); } }
  $('#meAddress').value=f.address||'';
  // Telephone/Adresse retires de l'edition d'un compte membre (le Parent les renseigne a l'invitation)
  const hideBottom=!!(editingTarget&&editingTarget.kind==='member');
  const bgEl=$('#meBottomGrid'); if(bgEl) bgEl.classList.toggle('hidden',hideBottom);
  const modEl=document.getElementById('memberEditModal'); if(modEl) modEl.classList.toggle('me-hide-bottom',hideBottom);
  const sxEl=document.getElementById('meSexeBlock'); if(sxEl) sxEl.classList.toggle('hidden',hideBottom);
  const lnEl=document.getElementById('meLienBlock'); if(lnEl) lnEl.classList.toggle('hidden',hideBottom);
  const asEl=$('#meAddrStatus'); if(asEl) asEl.classList.toggle('hidden',hideBottom);
  $('#meAgeBlock').classList.add('hidden'); // Âge et 18+ retirés de la fiche membre
  editAddr=(f.addressLat!=null)?{text:f.address||'',lat:f.addressLat,lng:f.addressLng}:null;
  $('#meAddrStatus').textContent='Saisissez une adresse (monde entier) ou choisissez sur la carte — Maroc par défaut.';
  authError('#meError','');
  const delBtn=$('#btnDeleteMemberEdit');
  if(delBtn){
    const isInvite=editingTarget&&editingTarget.kind==='invite';
    const canDel=isParentLike()&&!(editingTarget&&editingTarget.kind==='member'&&editingTarget.id==='vous');
    delBtn.classList.toggle('hidden',!canDel);
    delBtn.innerHTML=uiIcon('trash')+'<span>Supprimer</span>';
  }
  const resendBtn=$('#btnResendCodeEdit');
  if(resendBtn) resendBtn.classList.toggle('hidden', !(editingTarget&&editingTarget.kind==='invite'));
  // Visibilité (Parent uniquement, membre réel du serveur)
  const vb=$('#meVisibilityBlock'), vl=$('#meVisibilityList');
  if(vb&&vl){
    const tgt=MEMBERS.find(x=>editingTarget&&editingTarget.kind==='member'&&x.id===editingTarget.id);
    const showVis=!!(tgt&&tgt.id!=='vous'&&!tgt.dyn&&tgt.serverId&&typeof isParentLike==='function'&&isParentLike());
    vb.classList.toggle('hidden',!showVis);
    if(showVis){
      const vt=$('#meVisTitle');
      if(vt) vt.innerHTML=uiIcon('eye')+'<span>Qui peut voir '+escHtml(tgt.fn||tgt.name||'ce membre')+'</span>';
      vl.innerHTML='';
      MEMBERS.filter(x=>inCircle(x)&&x.id!==tgt.id&&x.serverId).forEach(x=>{
        const hid=new Set((x.hiddenMembers||[]).map(String));
        const hph=new Set((x.hidePhotosOf||[]).map(String));
        const isHidden=hid.has(tgt.serverId), isPhoto=hph.has(tgt.serverId);
        const row=document.createElement('label'); row.className='member-check vis-card'; row.dataset.mid=x.id;
        row.innerHTML=`<input type="checkbox" data-vis="see" data-sid="${x.serverId}" ${(!isHidden&&!isPhoto)?'checked':''}><span class="pm-av mini" style="--c:${x.color}">${avatarInner(x)}</span><span class="pm-mname">${escHtml(x.id==='vous'?'Vous (Parent)':x.name)}</span><span class="pm-check">✓</span>`;
        vl.appendChild(row);
      });
    }
  }
  // Vue directe (« X peut voir … ») : les membres que la cible peut voir
  const sb=$('#meSeesBlock'), sl=$('#meSeesList');
  if(sb&&sl){
    const tgt=MEMBERS.find(x=>editingTarget&&editingTarget.kind==='member'&&x.id===editingTarget.id);
    const showSees=!!(tgt&&tgt.id!=='vous'&&!tgt.dyn&&tgt.serverId&&typeof isParentLike==='function'&&isParentLike());
    sb.classList.toggle('hidden',!showSees);
    const tabs=$('#meVisTabs'); if(tabs) tabs.classList.toggle('hidden',!showSees);
    if(showSees){
      const st=$('#meSeesTitle');
      if(st) st.innerHTML=uiIcon('eye')+'<span>'+escHtml(tgt.fn||tgt.name||'Ce membre')+' peut voir</span>';
      sl.innerHTML='';
      const tHidden=new Set((tgt.hiddenMembers||[]).map(String));
      const tPhoto=new Set((tgt.hidePhotosOf||[]).map(String));
      MEMBERS.filter(x=>inCircle(x)&&x.id!==tgt.id&&x.serverId).forEach(x=>{
        const canSee=!tHidden.has(x.serverId)&&!tPhoto.has(x.serverId);
        const row=document.createElement('label'); row.className='member-check vis-card'; row.dataset.mid=x.id;
        row.innerHTML=`<input type="checkbox" data-sees="1" data-sid="${x.serverId}" ${canSee?'checked':''}><span class="pm-av mini" style="--c:${x.color}">${avatarInner(x)}</span><span class="pm-mname">${escHtml(x.id==='vous'?'Vous (Parent)':x.name)}</span><span class="pm-check">✓</span>`;
        sl.appendChild(row);
      });
      const whoLab=$('#meVisWhoLabel'), seesLab=$('#meVisSeesLabel'), nm=tgt.fn||tgt.name||'Ce membre';
      if(whoLab) whoLab.textContent='Qui peut voir '+nm;
      if(seesLab) seesLab.textContent=nm+' peut voir';
      setVisTab(true);
    }
  }
  renderControlBlock();
}
// Mode de contrôle permanent / par lieu — cases indépendantes (Parent, membre réel)
function renderControlBlock(){
  const cb=$('#meControlBlock');
  if(cb){
    const tgt=MEMBERS.find(x=>editingTarget&&editingTarget.kind==='member'&&x.id===editingTarget.id);
    const showCtrl=!!(tgt&&tgt.id!=='vous'&&!tgt.dyn&&tgt.serverId&&typeof isParentLike==='function'&&isParentLike());
    cb.classList.toggle('hidden',!showCtrl);
    if(showCtrl){
      const permCb=$('#meCtrlPermanent'), placeCb=$('#meCtrlPlace');
      if(permCb) permCb.checked=tgt.controlPermanent!==false&&tgt.controlMode!=='place';
      if(placeCb) placeCb.checked=tgt.controlPlace===true||tgt.controlMode==='place';
      const sel=new Set((tgt.controlPlaceIds||[]).map(String));
      const list=$('#meControlPlacesList'); if(list){
        list.innerHTML='';
        (places||[]).filter(p=>p.enabled!==false).forEach(p=>{
          const row=document.createElement('label'); row.className='member-check vis-card';
          row.innerHTML=`<input type="checkbox" data-ctrlplace="${p.id}" ${sel.has(p.id)?'checked':''}><span class="pm-mname">${uiIcon(placeIconName(p.icon))} ${escHtml(p.name)}</span><span class="pm-check">✓</span>`;
          list.appendChild(row);
        });
      }
      const empty=$('#meControlPlacesEmpty'); if(empty) empty.classList.toggle('hidden',!!(places&&places.filter(p=>p.enabled!==false).length));
      syncControlPlacesVisibility();
      // Derniers passages en mémoire
      const logEl=$('#meControlLog');
      if(logEl){
        logEl.textContent='Chargement…';
        apiFetch('/api/place-log?accountId='+encodeURIComponent(tgt.serverId)).then(r=>{
          const entries=(r&&r.log)||[];
          logEl.innerHTML=entries.length?entries.slice(0,10).map(e=>`${e.event==='arrive'?uiIcon('pin')+' Arrivé':uiIcon('logout')+' Parti'} à <strong>${escHtml(e.placeName)}</strong> — ${new Date(e.t).toLocaleString('fr-FR')}`).join('<br>'):'Aucun passage enregistré pour le moment.';
        }).catch(()=>{ logEl.textContent='Journal indisponible hors ligne.'; });
      }
    }
  }
}
function syncControlPlacesVisibility(){
  const isPlace=$('#meCtrlPlace')?.checked===true;
  const w=$('#meControlPlaces'); if(w) w.classList.toggle('hidden',!isPlace);
}
$('#meCtrlPlace')?.addEventListener('change',syncControlPlacesVisibility);
function collectControl(){
  const permanent=$('#meCtrlPermanent')?.checked===true;
  const byPlace=$('#meCtrlPlace')?.checked===true;
  const ids=$$('#meControlPlacesList input[type=checkbox][data-ctrlplace]:checked').map(cb=>cb.dataset.ctrlplace);
  return {controlPermanent:permanent,controlPlace:byPlace,controlPlaceIds:ids,controlMode:permanent&&byPlace?'both':(byPlace?'place':(permanent?'permanent':'none'))};
}
function setVisTab(who){
  // Les deux blocs sont affiches cote a cote (tout l'espace disponible)
  const vb=$('#meVisibilityBlock'), sb=$('#meSeesBlock'), bw=$('#btnVisWho'), bs=$('#btnVisSees');
  if(vb) vb.classList.remove('hidden');
  if(sb) sb.classList.remove('hidden');
  const tabs=$('#meVisTabs'); if(tabs) tabs.classList.add('hidden');
  if(bw) bw.classList.toggle('active',!!who);
  if(bs) bs.classList.toggle('active',!who);
}
function initVisTabs(){
  const bw=$('#btnVisWho'), bs=$('#btnVisSees');
  if(bw) bw.onclick=()=>setVisTab(true);
  if(bs) bs.onclick=()=>setVisTab(false);
}
initVisTabs();
function syncSexeBtn(){
  const btn=$('#meSexeBtn'); if(!btn) return;
  const cur=document.querySelector('input[name="meSexeR"]:checked');
  const lab=cur?(cur.closest('label')?.querySelector('span')?.textContent||'').trim():'Non précisé';
  btn.textContent=lab+' ▾';
}
function initSexeDropdown(){
  const btn=$('#meSexeBtn'), list=$('#meSexeList'); if(!btn||!list) return;
  btn.onclick=()=>{
    const open=list.classList.toggle('hidden')===false;
    btn.textContent=btn.textContent.replace(/[▴▾]\s*$/,'').trim()+(open?' ▴':' ▾');
  };
  $$('input[name="meSexeR"]').forEach(r=>r.addEventListener('change',()=>{
    syncSexeBtn(); list.classList.add('hidden');
    btn.textContent=btn.textContent.replace(/[▴▾]\s*$/,'').trim()+' ▾';
  }));
  syncSexeBtn();
}
initSexeDropdown();
function collectVisibility(){
  // Vue inversée (« Qui peut voir X ») : pour chaque autre membre, mode see | photo | hide vis-à-vis de la cible.
  const rowsBySid={};
  $$('#meVisibilityList input[type=checkbox]').forEach(cb=>{
    const sid=cb.dataset.sid;
    if(!rowsBySid[sid]) rowsBySid[sid]={sid,mode:'hide'};
    if(cb.dataset.vis==='see'&&cb.checked) rowsBySid[sid].mode='see';
  });
  return Object.values(rowsBySid);
}
async function applyVisibilityToViewers(targetServerId){
  const rows=collectVisibility();
  for(const r of rows){
    const vm=MEMBERS.find(x=>x.serverId===r.sid); if(!vm) continue;
    let hid=(vm.hiddenMembers||[]).filter(id=>id!==targetServerId);
    let ph=(vm.hidePhotosOf||[]).filter(id=>id!==targetServerId);
    if(r.mode==='photo') ph.push(targetServerId);
    else if(r.mode==='hide') hid.push(targetServerId);
    await apiFetch('/api/members/'+r.sid,'PATCH',{hiddenMembers:hid,hidePhotosOf:ph});
    vm.hiddenMembers=hid; vm.hidePhotosOf=ph;
  }
}
async function applySeesVisibility(tgt){
  // « X peut voir … » : ecrit hiddenMembers/hidePhotosOf sur le compte de la cible.
  if(!tgt||!tgt.serverId||!$('#meSeesList')) return;
  const hidden=[], seen=new Set();
  $$('#meSeesList input[type=checkbox]').forEach(cb=>{
    seen.add(cb.dataset.sid);
    if(!cb.checked) hidden.push(cb.dataset.sid);
  });
  const ph=(tgt.hidePhotosOf||[]).filter(id=>hidden.includes(id));
  await apiFetch('/api/members/'+tgt.serverId,'PATCH',{hiddenMembers:hidden,hidePhotosOf:ph});
  tgt.hiddenMembers=hidden; tgt.hidePhotosOf=ph;
}
function openMemberEditForMember(m){
  if(!isParentLike() && m.id!=='vous'){ toast('Réservé au Parent','Seul le parent peut modifier un membre (vous pouvez modifier votre propre profil).'); return; }
  editingTarget={kind:'member', id:m.id};
  if(m.dyn){
    const inv=invitations.find(i=>i.id===m.inviteId);
    if(inv){ fillEditForm({title:inviteDisplayName(inv), prenom:inv.prenom, nom:inv.nom, age:inv.age, adult18:inv.adult18, sexe:inv.sexe, relation:inv.relation, phone:inv.phone, photo:inv.photo, address:inv.address, addressLat:inv.addrLat, addressLng:inv.addrLng}); openModal('memberEditModal'); return; }
  }
  if(m.id==='vous'){
    const acct=(state.session&&state.session.role==='parent')?parentAccountOf(state.session.phone):null;
    const invOwn=(state.session&&state.session.role==='member')?invitations.find(i=>i.id===state.session.inviteId):null;
    const lab=memberLabels['vous']||{};
    const addrObj=(acct&&acct.address)?acct.address:(invOwn?{text:invOwn.address,lat:invOwn.addrLat,lng:invOwn.addrLng}:(lab.address?{text:lab.address,lat:lab.addrLat,lng:lab.addrLng}:null));
    fillEditForm({ title:'Vous', prenom:(acct&&acct.prenom)||lab.prenom||m.fn, nom:(acct&&acct.nom)||lab.nom||'',
      age:m.age, adult18:m.adult18, sexe:m.sexe, relation:'Vous', phone:m.phone||(acct&&acct.phone)||'', photo:acct?acct.photo:(m.photo||lab.photo), birthday:(acct&&acct.birthday)||m.birthday||null,
      address:addrObj?addrObj.text:'', addressLat:addrObj?addrObj.lat:null, addressLng:addrObj?addrObj.lng:null });
    $('#meAgeBlock').classList.add('hidden');
    openModal('memberEditModal'); return;
  }
  const lab=memberLabels[m.id]||{};
  const parts=String(m.name).trim().split(/\s+/);
  fillEditForm({ title:m.name, prenom:lab.prenom||m.fn||parts[0], nom:lab.nom||(parts.length>1?parts.slice(1).join(' '):''),
    age:m.age, adult18:m.adult18, sexe:m.sexe, relation:m.rel, phone:m.phone, photo:m.photo, birthday:m.birthday||null,
    hiddenMembers:m.hiddenMembers||[], hidePhotosOf:m.hidePhotosOf||[],
    address:lab.address||m.address||'', addressLat:(lab.addrLat!=null?lab.addrLat:m.addrLat), addressLng:(lab.addrLng!=null?lab.addrLng:m.addrLng) });
  openModal('memberEditModal');
}
function openMemberEditForInvite(inv){
  if(!isParentLike()){ toast('Réservé au Parent','Seul le parent peut modifier un membre.'); return; }
  editingTarget={kind:'invite', id:inv.id};
  fillEditForm({ title:inviteDisplayName(inv), prenom:inv.prenom, nom:inv.nom, age:inv.age, adult18:inv.adult18, sexe:inv.sexe, relation:inv.relation, phone:inv.phone, photo:inv.photo, address:inv.address, addressLat:inv.addrLat, addressLng:inv.addrLng });
  openModal('memberEditModal');
}
$('#mePhoto').addEventListener('change',async e=>{
  const f=e.target.files[0]; if(!f) return;
  try{ setEditPhotoUI(await fileToSmallDataURL(f)); }catch(err){ authError('#meError','Photo illisible, réessayez avec une autre image.'); }
});
$('#meRemovePhoto').onclick=()=>setEditPhotoUI(null);
$('#btnResendCodeEdit').onclick=async()=>{
  if(!editingTarget||editingTarget.kind!=='invite') return;
  const inv=invitations.find(i=>i.id===editingTarget.id); if(!inv) return;
  if(authToken){ try{ const r=await apiFetch('/api/invites/'+inv.id+'/resend','POST',{}); Object.assign(inv,r.invite); }catch(e){ toast('Erreur',e.message); return; } }
  else { inv.code=genProvCode(); inv.expiresAt=Date.now()+PROV_TTL_MS; }
  saveJSON(LS_INV,invitations);
  const nm=$('#newCodePhone'), nc=$('#newCodeValue'), ne=$('#newCodeExpiry');
  if(nm) nm.textContent=inv.phone||'—';
  if(nc) nc.textContent=inv.code||'—';
  if(ne) ne.textContent='Valable jusqu’à '+fmtClock(inv.expiresAt);
  openModal('newCodeModal');
  renderPending(); renderMembersView();
};
$('#btnCopyNewCode').onclick=async()=>{
  const txt='Numéro : '+($('#newCodePhone')?.textContent||'')+'\nCode provisoire : '+($('#newCodeValue')?.textContent||'')+' ('+($('#newCodeExpiry')?.textContent||'')+')';
  try{ await navigator.clipboard.writeText(txt); toast('Copié','Numéro et code copiés.'); }
  catch(e){ toast('Copie impossible','Copiez le numéro et le code manuellement.'); }
};
let _pendingDeleteTarget=null;
$('#btnDeleteMemberEdit').onclick=()=>{
  if(!editingTarget) return;
  const t=editingTarget, isInv=t.kind==='invite';
  let nm='ce proche';
  if(isInv){ const inv=invitations.find(i=>i.id===t.id); nm=inv?inviteDisplayName(inv):'ce proche'; }
  else { const mm=MEMBERS.find(x=>x.id===t.id); nm=(mm&&(mm.fn||mm.name))||t.title||'ce membre'; }
  _pendingDeleteTarget=t;
  const txt=$('#confirmDeleteText'), nel=$('#confirmDeleteName');
  if(txt) txt.textContent=isInv?'Cette invitation sera supprimée définitivement.':'Ce membre sera retiré de votre famille. Sa position et ses données ne seront plus visibles.';
  if(nel) nel.textContent=nm;
  openModal('confirmDeleteMemberModal');
};
$('#confirmDeleteCancel').onclick=()=>{ _pendingDeleteTarget=null; closeModal('confirmDeleteMemberModal'); };
$('#confirmDeleteMemberOk').onclick=async()=>{
  const t=_pendingDeleteTarget; _pendingDeleteTarget=null;
  closeModal('confirmDeleteMemberModal');
  if(!t) return;
  editingTarget=t;
  await deleteEditingMember();
};
async function deleteEditingMember(){
  if(!editingTarget) return;
  if(authToken){
    try{
      if(editingTarget.kind==='invite'){ await apiFetch('/api/invites/'+editingTarget.id,'DELETE'); }
      else { const mm=MEMBERS.find(x=>x.id===editingTarget.id); if(mm&&mm.serverId) await apiFetch('/api/members/'+mm.serverId,'DELETE'); }
      closeModal('memberEditModal');
      await loadFamily(); await loadInvitesServer();
      toast('Membre supprimé','La liste de la famille est à jour.');
      return;
    }catch(e){ toast('Erreur',e.message); return; }
  }
  if(editingTarget.kind==='invite'){
    const inv=invitations.find(i=>i.id===editingTarget.id);
    const name=inv?inviteDisplayName(inv):'Membre';
    invitations=invitations.filter(i=>i.id!==editingTarget.id); saveJSON(LS_INV,invitations);
    closeModal('memberEditModal'); renderPending(); renderMembersView();
    toast('Invitation supprimée', name+' a été retirée.');
    return;
  }
  const id=editingTarget.id;
  closeModal('memberEditModal');
  deleteMemberById(id);
};
const MOROCCO_DEFAULT=[33.5731,-7.5898]; // Casablanca, Maroc (par défaut)
$('#btnMePickAddr2').onclick=()=>{
  closeModal('memberEditModal');
  switchView('accueil');
  setTimeout(()=>map.invalidateSize(),80);
  const you=MEMBERS[0];
  if(you.real) map.flyTo([you.pos.lat,you.pos.lng],14);
  else if(Number.isFinite(editAddr?.lat)) map.flyTo([editAddr.lat,editAddr.lng],14);
  else map.flyTo(MOROCCO_DEFAULT,12);
  toast('Adresse du membre','Touchez la carte pour choisir l’emplacement (monde entier).');
  map.once('click', async e=>{
    const lat=e.latlng.lat, lng=e.latlng.lng;
    const text=await reverseGeocode(lat,lng);
    editAddr={text,lat,lng};
    openModal('memberEditModal');
    $('#meAddress').value=text;
    $('#meAddrStatus').textContent='Adresse choisie sur la carte — '+text.slice(0,90);
    toast('Adresse choisie', text.slice(0,80));
  });
};
$('#btnSaveMemberEdit').onclick=async()=>{
  if(!editingTarget) return;
  const prenom=$('#mePrenom').value.trim()||null, nom=$('#meNom').value.trim()||null;
  const ageRaw=$('#meAge').value.trim(), age=ageRaw===''?null:+ageRaw;
  if(age!=null && (isNaN(age)||age<0||age>120)){ authError('#meError','Âge invalide (0 à 120 ans).'); return; }
  const adult18=$('#me18').checked || (age!=null&&age>=18);
  const sexeRadioEl=document.querySelector('input[name="meSexeR"]:checked');
  const sexeCourant=editingTarget.kind==='invite'?(invitations.find(i=>i.id===editingTarget.id)||{}).sexe:(MEMBERS.find(x=>x.id===editingTarget.id)||{}).sexe;
  const sexe=sexeRadioEl?(sexeRadioEl.value||null):(sexeCourant||null), relation=$('#meRelation').value||null;
  const phone=$('#mePhone').value.trim();
  const isInvite = editingTarget.kind==='invite';
  if(isInvite && !phone){ authError('#meError','Le numéro de téléphone est obligatoire pour un membre invité.'); return; }
  if(phone && !phoneValid(phone)){ authError('#meError','Numéro invalide (8 à 15 chiffres).'); return; }
  if(phone){
    const others=MEMBERS.filter(x=>x.id!==editingTarget.id);
    const dupMember=others.find(x=>x.serverId&&x.phone&&phoneMatch(x.phone,phone));
    const dupInv=invitations.find(i=>{
      if(editingTarget.kind==='invite'&&i.id===editingTarget.id) return false;
      if(editingTarget.kind==='member'){
        const mm=MEMBERS.find(x=>x.id===editingTarget.id);
        if(mm&&mm.serverId&&i.joinedAccountId===mm.serverId) return false; // invitation d'origine du membre
      }
      return phoneMatch(i.phone,phone) && !others.some(x=>x.phone&&phoneMatch(x.phone,i.phone));
    });
    if(dupMember||dupInv){ authError('#meError','Ce numéro est déjà utilisé par un autre membre de la famille.'); return; }
  }
  // Adresse : Maroc par défaut (géocodage limité au Maroc si saisie à la main)
  const address=$('#meAddress').value.trim()||null;
  let addrLat=(editAddr&&editAddr.text===address)?editAddr.lat:null;
  let addrLng=(editAddr&&editAddr.text===address)?editAddr.lng:null;
  if(address && addrLat==null){
    const g=await geocodeAddressSmart(address);
    if(g){ addrLat=g.lat; addrLng=g.lng; }
  }
  const fn=prenom||nom||'Membre', name=[prenom,nom].filter(Boolean).join(' ')||fn;
  if(authToken){
    try{
      const bdD=$('#meBirthDay')?$('#meBirthDay').value:'', bdMo=$('#meBirthMonth')?$('#meBirthMonth').value:'';
      if((bdD&&!bdMo)||(!bdD&&bdMo)){ authError('#meError','Date de naissance : choisissez le jour ET le mois (ou laissez vide).'); return; }
      let bdNow=null;
      if(bdD&&bdMo){
        const prevY=(editInitialBirthday&&/^\d{4}/.test(editInitialBirthday))?editInitialBirthday.slice(0,4):'0000';
        const yr=(prevY&&prevY!=='0000')?prevY:'0000';
        bdNow=yr+'-'+bdMo+'-'+String(bdD).padStart(2,'0');
      }
      const payload={prenom,nom,age,adult18,sexe,photo:editPhotoData,address:address?{text:address,lat:addrLat,lng:addrLng}:null};
      // N'envoyer la date de naissance que si elle a ete modifiee (evite qu'une fiche restee ouverte ecrase la valeur serveur)
      if(bdNow!==editInitialBirthday) payload.birthday=bdNow;
      if(editingTarget.kind==='invite'){ await apiFetch('/api/invites/'+editingTarget.id,'PATCH',{...payload,relation,phone}); }
      else if(editingTarget.id==='vous'){ await apiFetch('/api/me','PATCH',payload); }
      else { const mm=MEMBERS.find(x=>x.id===editingTarget.id); if(mm&&mm.serverId){
        const ctrl=collectControl();
        if(ctrl.controlPlace&&!ctrl.controlPlaceIds.length){ authError('#meError','Contrôle par lieu : choisissez au moins un lieu.'); return; }
        await apiFetch('/api/members/'+mm.serverId,'PATCH',{...payload,relation,...ctrl});
        mm.controlMode=ctrl.controlMode; mm.controlPermanent=ctrl.controlPermanent; mm.controlPlace=ctrl.controlPlace; mm.controlPlaceIds=ctrl.controlPlaceIds;
        await applyVisibilityToViewers(mm.serverId); await applySeesVisibility(mm); } }
      closeModal('memberEditModal');
      await loadFamily(); await loadInvitesServer();
      renderMembers(); renderRail(); renderMembersView(); renderPending(); fillHistMembers();
      if(state.selected) selectMember(state.selected,false);
      toast('Modifications enregistrées', name);
      return;
    }catch(e){ authError('#meError', e.message||'Enregistrement impossible.'); return; }
  }
  if(editingTarget.kind==='invite'){
    const inv=invitations.find(i=>i.id===editingTarget.id); if(!inv) return;
    Object.assign(inv,{prenom,nom,age,adult18,sexe,relation,phone,photo:editPhotoData,address,addrLat,addrLng});
    saveJSON(LS_INV,invitations);
    toast('Membre modifié',`${inviteDisplayName(inv)} · ${phone}`);
  } else {
    const m=MEMBERS.find(x=>x.id===editingTarget.id); if(!m) return;
    if(m.id==='vous'){
      Object.assign(m,{fn,name,age,adult18,sexe,rel:'Vous',phone:phone||m.phone,photo:editPhotoData,address});
      if(state.session && state.session.role==='parent'){
        const accts=loadJSON(LS_ACCOUNTS,[]); const acct=accts.find(a=>phoneMatch(a.phone,state.session.phone));
        if(acct){ Object.assign(acct,{prenom,nom,photo:editPhotoData,confirmed18:adult18,age}); if(phone) acct.phone=phone; if(address) acct.address={text:address,lat:addrLat,lng:addrLng,source:'manuelle'}; saveJSON(LS_ACCOUNTS,accts);
          if(phone){ state.session.phone=phone; saveJSON(LS_SESSION,state.session); } }
      } else if(state.session && state.session.role==='member'){
        const inv=invitations.find(i=>i.id===state.session.inviteId);
        if(inv){ Object.assign(inv,{prenom,nom,age,adult18,sexe,photo:editPhotoData,address,addrLat,addrLng}); if(phone){ inv.phone=phone; state.session.phone=phone; saveJSON(LS_SESSION,state.session); } saveJSON(LS_INV,invitations); }
      } else {
        memberLabels['vous']={fn,name,prenom,nom,age,adult18,sexe,rel:'Vous',phone:phone||null,photo:editPhotoData,address,addrLat,addrLng}; saveJSON(LS_LABELS,memberLabels);
      }
      toast('Votre profil modifié', name);
      if(markers[m.id]) markers[m.id].setIcon(pinIcon(m));
    } else if(m.dyn){
      const inv=invitations.find(i=>i.id===m.inviteId);
      if(inv){ Object.assign(inv,{prenom,nom,age,adult18,sexe,relation,phone:phone||inv.phone,photo:editPhotoData,address,addrLat,addrLng}); saveJSON(LS_INV,invitations); }
      delete memberLabels[m.id]; saveJSON(LS_LABELS,memberLabels);
      rebuildDynamics();
      toast('Membre modifié',name);
    } else {
      const fields={fn,name,age,adult18,sexe,rel:relation,phone:phone||null,photo:editPhotoData,address,addrLat,addrLng};
      Object.assign(m,fields);
      memberLabels[m.id]=Object.assign({},fields,{prenom,nom}); saveJSON(LS_LABELS,memberLabels);
      toast('Membre modifié',name);
    }
    if(markers[m.id]) markers[m.id].setIcon(pinIcon(m));
  }
  closeModal('memberEditModal');
  renderMembers(); renderRail(); renderMembersView(); renderPending(); fillHistMembers();
  if(state.selected) selectMember(state.selected,false);
};
function deleteMemberById(id){
  if(authToken){ const mm=MEMBERS.find(x=>x.id===id); if(mm&&mm.serverId){ apiFetch('/api/members/'+mm.serverId,'DELETE').then(()=>loadFamily()).catch(e=>toast('Erreur',e.message)); return; } }
  if(!isParentLike()){ toast('Réservé au Parent','Seul le parent peut supprimer un membre.'); return; }
  const idx=MEMBERS.findIndex(m=>m.id===id); if(idx<0) return;
  const m=MEMBERS[idx], display=m.name;
  if(markers[id]){ map.removeLayer(markers[id]); delete markers[id]; }
  MEMBERS.splice(idx,1);
  delete driverStats[id]; delete lowBattSent[id]; delete memberLabels[id]; saveJSON(LS_LABELS,memberLabels);
  Object.keys(insidePlace).forEach(k=>{ if(k.startsWith(id+':')) delete insidePlace[k]; });
  Object.keys(perimeterInside).forEach(k=>{ if(k===id) delete perimeterInside[k]; });
  if(m.dyn){
    invitations=invitations.filter(inv=>inv.id!==m.inviteId); saveJSON(LS_INV,invitations);
  } else if(id!=='vous'){
    const del=loadJSON(LS_DELETED,[]); if(!del.includes(id)) del.push(id); saveJSON(LS_DELETED,del);
  }
  if(state.selected===id){ state.selected=null; $('#memberSheet').classList.add('hidden'); }
  if(routeLine){ map.removeLayer(routeLine); routeLine=null; }
  renderMembers(); renderRail(); renderMembersView(); renderDrivers(); fillHistMembers(); syncMarkers();
  addAlert('place',`Proche supprimé : ${display}`,'Retiré de la famille par le Parent');
  toast('Proche supprimé',`${display} a été retiré de la famille.`);
}
$('#btnAddMemberFromView').onclick=()=>{ resetAddMemberForm(); openModal('addMemberModal'); };
const btnAddTracker=$('#btnAddTracker');
if(btnAddTracker) btnAddTracker.onclick=async()=>{
  const name=prompt('Nom de la carte tracker (ex. Sac, Portefeuille…) :'); if(!name||!name.trim()) return;
  const provider=confirm('Service utilisé par la carte :\nOK = Google Find Hub (Android)\nAnnuler = Apple Find My (iOS)')?'google-findhub':'apple-findmy';
  const externalId=prompt('Identifiant externe de la carte dans Find Hub / Find My (device_id Google ou nom du tag Apple) :\nLaissez vide si inconnu, vous pourrez le renseigner plus tard côté pont.')||null;
  try{
    const {tracker,token}=await apiFetch('/api/trackers','POST',{name:name.trim(),provider,externalId:externalId?externalId.trim():null});
    syncServerTrackers([tracker]); syncMarkers(); renderMembers();
    prompt('Carte « '+tracker.name+' » créée.\n\nJETON DU PONT (à conserver côté pont/poller, affiché une seule fois) :', token);
    toast('Tracker créé','Copiez le jeton dans la configuration du pont (voir TRACKERS.md).');
  }catch(e){ toast('Tracker non créé', (e&&e.body&&e.body.error)||'Erreur serveur.'); }
};

/* ---------------- Agenda familial ---------------- */
const LS_AGENDA='zely_agenda_events_v1';
try{ const rawAg=JSON.parse(localStorage.getItem(LS_AGENDA)||'null'); if(Array.isArray(rawAg)) state.agEvents=rawAg; }catch(e){}
state.agCursor=new Date();
function agendaSaveLocal(){ try{ localStorage.setItem(LS_AGENDA, JSON.stringify((state.agEvents||[]).slice(-500))); }catch(e){} }
function agKey(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function agTodayKey(){ return agKey(new Date()); }
function agParseKey(k){ const [y,m,d]=String(k).split('-').map(Number); return new Date(y||new Date().getFullYear(),(m||1)-1,d||1); }
function agWeekStart(d){ const x=new Date(d.getFullYear(),d.getMonth(),d.getDate()); const off=(x.getDay()+6)%7; x.setDate(x.getDate()-off); return x; }
function agMemberAcct(m){ return m.serverId || (m.id==='vous' ? (state.myAccountId || (MEMBERS[0]&&MEMBERS[0].serverId) || 'vous') : m.id); }
function agVisibleMembers(){ return MEMBERS.filter(m=>inCircle(m) && !m.hiddenFromMe); }
function agEventVisible(ev){
  if(!authToken) return true;
  const me=state.myAccountId||MEMBERS[0].serverId;
  if(ev.visibleTo==='all') return true;
  if(Array.isArray(ev.visibleTo)) return ev.createdBy===me || ev.visibleTo.includes(me) || ev.visibleTo.includes(agMemberAcct(MEMBERS[0]));
  return true;
}
function agEventCreatorName(ev){
  if(!ev) return '';
  if(ev.createdByName) return ev.createdByName;
  const m=MEMBERS.find(x=>x.serverId&&x.serverId===ev.createdBy);
  if(m) return m.name||m.fn||'Membre';
  if(ev.createdBy && (ev.createdBy===state.myAccountId || (MEMBERS[0]&&MEMBERS[0].serverId===ev.createdBy))) return MEMBERS[0].name||MEMBERS[0].fn||'Vous';
  return 'Membre';
}
// v423 : infos du createur (nom, avatar, couleur) pour la mise en valeur
function agCreatorInfo(ev){
  const name=agEventCreatorName(ev)||'Membre';
  let m=null;
  if(ev&&ev.createdBy){
    m=MEMBERS.find(x=>x.serverId&&x.serverId===ev.createdBy)||null;
    if(!m && (ev.createdBy===state.myAccountId || (MEMBERS[0]&&MEMBERS[0].serverId===ev.createdBy))) m=MEMBERS[0];
  }
  return { name, photo:(m&&m.photo)||null, color:(m&&m.color)||'#0E7C66', initial:String(name).trim().charAt(0).toUpperCase()||'M' };
}
// v425 : date et heure de creation de l'evenement (format court fr)
function agEventCreatedLabel(ev){
  const t=ev&&(+ev.createdAt||0);
  if(!t) return '';
  try{
    const d=new Date(t);
    if(isNaN(d.getTime())) return '';
    const dd=String(d.getDate()).padStart(2,'0'), mm=String(d.getMonth()+1).padStart(2,'0'), yy=d.getFullYear();
    const hh=String(d.getHours()).padStart(2,'0'), mi=String(d.getMinutes()).padStart(2,'0');
    return dd+'/'+mm+'/'+yy+' à '+hh+':'+mi;
  }catch(e){ return ''; }
}
function agCanEditEvent(ev){
  if(!authToken) return true;
  if(!ev) return true;
  const me=state.myAccountId||(MEMBERS[0]&&MEMBERS[0].serverId)||'';
  return !!ev.createdBy && ev.createdBy===me;
}
// v429 : anniversaires virtuels d'une journee (reutilises dans la fenetre d'information des dates passees)
function agBirthdaysOn(key){
  return MEMBERS.filter(m=>m.birthday && /^\d{4}-\d{2}-\d{2}$/.test(String(m.birthday)) && String(m.birthday).slice(5)===String(key).slice(5)).map(m=>({
    id:'bday:'+m.id+':'+key, date:key, time:'', title:'Anniversaire '+(m.fn||m.name||'Membre'),
    color:'#008069', virtual:true, memberId:m.id, birthday:m.birthday
  }));
}
async function loadAgendaEvents(){
  if(!authToken) return;
  try{
    const r=await apiFetch('/api/events');
    if(Array.isArray(r.events)){
      state.agEvents=r.events; agendaSaveLocal();
      if(document.querySelector('.view.active[data-view="agenda"]')) renderAgenda();
    }
  }catch(e){}
}
function renderAgenda(){
  const grid=$('#agGrid'); if(!grid) return;
  if(!(state.agCursor instanceof Date)) state.agCursor=new Date();
  const cur=state.agCursor;
  const mode=state.agMode||'month';
  $$('.ag-mode').forEach(b=>b.classList.toggle('active',b.dataset.agmode===mode));
  const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
  let label=cap(cur.toLocaleDateString('fr-FR',{month:'long',year:'numeric'}));
  if(mode==='week'){
    const mon=agWeekStart(cur); const sun=new Date(mon); sun.setDate(mon.getDate()+6);
    label=cap(mon.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})+' – '+sun.toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}));
  } else if(mode==='day'){
    label=cap(cur.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}));
  }
  const lbl=$('#agMonthLabel'); if(lbl) lbl.textContent=label;
  const wd=document.querySelector('.ag-weekdays'); if(wd) wd.style.display=(mode==='day')?'none':'';
  const events=(state.agEvents||[]).filter(agEventVisible);
  const birthdayOn=key=>MEMBERS.filter(m=>m.birthday && String(m.birthday).slice(5)===key.slice(5)).map(m=>({
    id:'bday:'+m.id+':'+key, date:key, time:'', title:'Anniversaire '+(m.fn||m.name||'Membre'),
    color:'#008069', virtual:true, memberId:m.id, birthday:m.birthday
  }));
  const birthdaysYear=y=>{
    const out=[];
    MEMBERS.forEach(m=>{
      if(!m.birthday||!/^\d{4}-\d{2}-\d{2}$/.test(String(m.birthday))) return;
      const dk=y+'-'+String(m.birthday).slice(5);
      out.push({ id:'bday:'+m.id+':'+dk, date:dk, time:'', title:'Anniversaire '+(m.fn||m.name||'Membre'), color:'#008069', virtual:true, memberId:m.id, birthday:m.birthday });
    });
    return out;
  };
  const allVisual=[...events, ...birthdaysYear(cur.getFullYear()), ...birthdaysYear(cur.getFullYear()+1)];
  const byDay=s=>[...events.filter(e=>e.date===s), ...birthdayOn(s)].sort((a,b)=>String(a.time).localeCompare(String(b.time)));
  const today=agTodayKey();
  let days=[];
  if(mode==='month'){
    const first=new Date(cur.getFullYear(),cur.getMonth(),1);
    const startOff=(first.getDay()+6)%7;
    const dim=new Date(cur.getFullYear(),cur.getMonth()+1,0).getDate();
    const total=Math.ceil((startOff+dim)/7)*7;
    for(let i=0;i<total;i++) days.push(new Date(cur.getFullYear(),cur.getMonth(),1-startOff+i));
  } else if(mode==='week'){
    const mon=agWeekStart(cur);
    for(let i=0;i<7;i++){ const d=new Date(mon); d.setDate(mon.getDate()+i); days.push(d); }
  } else {
    days=[new Date(cur.getFullYear(),cur.getMonth(),cur.getDate())];
  }
  grid.className='ag-grid mode-'+mode;
  grid.innerHTML=days.map(d=>{
    const key=agKey(d); const evs=byDay(key);
    const other=mode==='month' && d.getMonth()!==cur.getMonth();
    const past=key<today;
    const chips=evs.slice(0,3).map(ev=>{
      const creator=ev.virtual?'':agEventCreatorName(ev);
      const ci=ev.virtual?null:agCreatorInfo(ev);
      const init=ev.virtual?'★':((ci&&ci.initial)||'?');
      const dotTitle=ev.virtual?'Anniversaire':'Créé par '+creator;
      const timeTxt=ev.time?`<span class="ag-chip-time">${escHtml(ev.time)}</span>`:'';
      return `<span class="ag-chip${ev.virtual?' bday':''}" data-ev="${escHtml(ev.id)}" style="--ec:${escHtml(ev.color||'#008069')}" title="${escHtml(ev.title)}${ev.virtual?'':' — Créé par '+escHtml(creator)}${ev.time?' — '+escHtml(ev.time):''}"><button type="button" class="ag-chip-dot" tabindex="-1" aria-label="${escHtml(dotTitle)}" title="${escHtml(dotTitle)}">${escHtml(init)}</button><span class="ag-chip-title">${escHtml(ev.title)}</span>${timeTxt}</span>`;
    }).join('')+(evs.length>3?`<span class="ag-more">+${evs.length-3}</span>`:'');
    const cellHint=(past?'Voir les informations du ':'Ajouter un événement le ')+d.toLocaleDateString('fr-FR');
    return `<div class="ag-cell${other?' other':''}${key===today?' today':''}${past?' past':''}" data-date="${key}" role="button" tabindex="0" title="${cellHint}"><span class="ag-daynum">${d.getDate()}</span><div class="ag-events">${chips}</div></div>`;
  }).join('');
  grid.querySelectorAll('.ag-chip').forEach(ch=>ch.onclick=e=>{
    e.stopPropagation(); const ev=allVisual.find(x=>x.id===ch.dataset.ev)||events.find(x=>x.id===ch.dataset.ev);
    if(!ev) return;
    if(ev.virtual){
      const m=MEMBERS.find(x=>x.id===ev.memberId);
      const dt=agParseKey(ev.date);
      toast('Anniversaire', (m?(m.fn||m.name):'Membre')+' · '+dt.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}));
      return;
    }
    state.agCursor=agParseKey(ev.date); openAgendaEventModal(ev.date,ev,{readOnly:ev.date<agTodayKey()});
  });
  grid.querySelectorAll('.ag-cell').forEach(c=>{
    const openCell=()=>{
      if(c.dataset.date<agTodayKey()) openAgendaDayInfo(c.dataset.date);
      else openAgendaEventModal(c.dataset.date,null);
    };
    c.onclick=openCell;
    c.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openCell(); } };
  });
  const up=$('#agUpcoming');
  if(up){
    const upBdays=[];
    const nowY=new Date().getFullYear();
    MEMBERS.forEach(m=>{
      if(!m.birthday||!/^\d{4}-\d{2}-\d{2}$/.test(String(m.birthday))) return;
      let dk=nowY+'-'+String(m.birthday).slice(5);
      if(dk<today) dk=(nowY+1)+'-'+String(m.birthday).slice(5);
      upBdays.push({ id:'bday:'+m.id+':'+dk, date:dk, time:'', title:'Anniversaire '+(m.fn||m.name||'Membre'), color:'#008069', virtual:true, memberId:m.id, birthday:m.birthday });
    });
    const upcoming=[...events, ...upBdays]
      .filter(e=>e.date>=today)
      .sort((a,b)=>String(a.date+a.time).localeCompare(String(b.date+b.time))).slice(0,10);
    if(!upcoming.length){
      up.innerHTML='<p class="ag-empty">Aucun événement à venir.<br>Touchez une date du calendrier pour en ajouter un.</p>';
    } else {
      up.innerHTML=upcoming.map(ev=>{
        const d=agParseKey(ev.date);
        const day=d.toLocaleDateString('fr-FR',{day:'2-digit'});
        const mon=d.toLocaleDateString('fr-FR',{month:'short'});
        const byTxt=ev.virtual?'':(' · Créé par '+escHtml(agEventCreatorName(ev)));
        return `<button type="button" class="ag-up-item${ev.virtual?' bday':''}" data-ev="${escHtml(ev.id)}" style="--ec:${escHtml(ev.color||'#008069')}"><span class="ag-up-date"><b>${day}</b><small>${mon}</small></span><span class="ag-up-main"><strong>${escHtml(ev.title)}</strong><small>${ev.virtual?'Toute la journée':escHtml(ev.time)}${byTxt}</small></span><span class="ag-up-chev">›</span></button>`;
      }).join('');
      up.querySelectorAll('.ag-up-item').forEach(b=>b.onclick=()=>{
        const ev=upcoming.find(x=>x.id===b.dataset.ev);
        if(!ev) return;
        if(ev.virtual){
          const m=MEMBERS.find(x=>x.id===ev.memberId);
          const dt=agParseKey(ev.date);
          toast('Anniversaire', (m?(m.fn||m.name):'Membre')+' · '+dt.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}));
          return;
        }
        state.agCursor=agParseKey(ev.date); openAgendaEventModal(ev.date,ev);
      });
    }
  }
}
function openAgendaDayInfo(dateKey){
  const d=agParseKey(dateKey);
  const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
  const label=cap(d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}));
  const tEl=$('#agDayInfoTitle'); if(tEl) tEl.textContent=label;
  const sEl=$('#agDayInfoSub'); if(sEl) sEl.textContent='Jour passé · consultation seulement';
  const list=$('#agDayInfoList'); if(!list) return;
  const evs=[...(state.agEvents||[]).filter(e=>e.date===dateKey&&agEventVisible(e)), ...agBirthdaysOn(dateKey)].sort((a,b)=>String(a.time).localeCompare(String(b.time)));
  if(!evs.length){
    list.innerHTML='<div class="ag-dayinfo-empty"><span class="ag-dayinfo-empty-ic">' + uiIcon('calendar') + '</span><strong>Aucun événement ce jour-là.</strong><small>Les dates passées permettent seulement de consulter les événements déjà enregistrés. Pour créer un événement, choisissez aujourd\'hui ou une date à venir.</small></div>';
  } else {
    list.innerHTML=evs.map(ev=>{
      const ci=ev.virtual?null:agCreatorInfo(ev);
      const init=ev.virtual?'★':((ci&&ci.initial)||'?');
      const sub=ev.virtual?'Anniversaire · toute la journée':((ev.time?escHtml(ev.time)+' · ':'')+(ci?'Créé par '+escHtml(ci.name):''));
      return `<button type="button" class="ag-dayinfo-item${ev.virtual?' bday':''}" data-ev="${escHtml(ev.id)}" style="--ec:${escHtml(ev.color||'#008069')}"><span class="ag-dayinfo-dot">${escHtml(init)}</span><span class="ag-dayinfo-main"><strong>${escHtml(ev.title)}</strong><small>${sub}</small></span><span class="ag-dayinfo-chev">›</span></button>`;
    }).join('');
    list.querySelectorAll('.ag-dayinfo-item').forEach(b=>b.onclick=()=>{
      const ev=evs.find(x=>x.id===b.dataset.ev); if(!ev) return;
      if(ev.virtual){
        const m=MEMBERS.find(x=>x.id===ev.memberId);
        toast('Anniversaire',(m?(m.fn||m.name):'Membre')+' · '+agParseKey(ev.date).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}));
        return;
      }
      closeModal('agDayInfoModal');
      openAgendaEventModal(ev.date,ev,{readOnly:true});
    });
  }
  openModal('agDayInfoModal');
}
function agTitleSuggestions(){
  const input=$('#agEventTitle'); const q=(input&&input.value||'').trim().toLowerCase();
  const defaults=['Rendez-vous médical','École','Dîner de famille','Sport','Travail'];
  const counts=new Map();
  (state.agEvents||[]).forEach(ev=>{ if(!ev||ev.virtual||!ev.title) return; const t=String(ev.title).trim(); if(!t) return; counts.set(t,(counts.get(t)||0)+1); });
  const existing=[...counts.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
  const all=[]; existing.concat(defaults).forEach(t=>{ if(!all.some(x=>x.toLowerCase()===t.toLowerCase())) all.push(t); });
  const list=q?all.filter(t=>t.toLowerCase().includes(q)&&t.toLowerCase()!==q):all;
  return list.slice(0,3);
}
function renderAgendaSuggestions(canEdit){
  const box=$('#agEventSuggest'); if(!box) return;
  if(!canEdit){ box.classList.add('hidden'); box.innerHTML=''; return; }
  const list=agTitleSuggestions();
  if(!list.length){ box.classList.add('hidden'); box.innerHTML=''; return; }
  box.classList.remove('hidden');
  box.innerHTML='<span class="ag-suggest-lbl">Suggestions</span>'+list.map(t=>'<button type="button" class="ag-suggest-chip" data-title="'+escHtml(t)+'">'+escHtml(t)+'</button>').join('');
  box.querySelectorAll('.ag-suggest-chip').forEach(b=>b.onclick=()=>{ const inp=$('#agEventTitle'); if(inp){ inp.value=b.dataset.title||''; inp.focus(); renderAgendaSuggestions(true); } });
}
function openAgendaEventModal(dateKey, ev, opts){
  const pastEvent=!!ev && String(ev.date||'')<agTodayKey();
  const forceReadOnly=!!(opts&&opts.readOnly) || pastEvent;
  const canEdit=!ev || (agCanEditEvent(ev) && !forceReadOnly);
  state.agReadOnly=!!ev && !canEdit;
  state.agEditingId=ev?ev.id:null;
  $('#agEventModalTitle').textContent=ev ? (canEdit?'Modifier l’événement':(pastEvent?'Événement passé':'Événement')) : 'Ajouter un événement';
  const cEl=$('#agEventCreator');
  if(cEl){ cEl.classList.add('hidden'); cEl.textContent=''; }
  const chEl=$('#agEventCreatorHead');
  if(chEl){
    if(ev){ const ci=agCreatorInfo(ev); const _cd=agEventCreatedLabel(ev); chEl.innerHTML='<span class="ag-creator-av" style="--c:'+escHtml(ci.color)+'">'+(ci.photo?'<img src="'+escHtml(ci.photo)+'" alt="">':escHtml(ci.initial))+'</span><span class="ag-creator-txt">Créé par <strong>'+escHtml(ci.name)+'</strong>'+(_cd?'<span class="ag-creator-date"> · le '+escHtml(_cd)+'</span>':'')+'</span>'; chEl.classList.remove('hidden'); }
    else { chEl.classList.add('hidden'); chEl.textContent=''; }
  }
  const err=$('#agEventError'); if(err){ err.textContent=''; err.style.display='none'; }
  const dateEl=$('#agEventDate');
  if(dateEl){
    dateEl.value=(ev&&ev.date)||dateKey||agTodayKey();
    if(!ev) dateEl.min=agTodayKey(); else dateEl.removeAttribute('min');
  }
  $('#agEventTime').value=(ev&&ev.time)||'09:00';
  $('#agEventTitle').value=ev?ev.title:'';
  $('#agEventReminder').value=(ev&&ev.reminder!=null)?String(ev.reminder):'';
  state.agColor=(ev&&ev.color)||'#008069';
  $$('.ag-color').forEach(b=>b.classList.toggle('active',String(b.dataset.color).toLowerCase()===state.agColor.toLowerCase()));
  const del=$('#btnAgendaDelete'); if(del) del.classList.toggle('hidden',!ev || !canEdit);
  const save=$('#btnAgendaSave'); if(save) save.classList.toggle('hidden',!canEdit);
  const cancel=$('#agEventModalCancel');
  if(cancel) cancel.textContent=canEdit?'✕ Annuler':'✕ Fermer';
  ['#agEventDate','#agEventTime','#agEventTitle','#agEventReminder'].forEach(sel=>{ const el=$(sel); if(el) el.disabled=!canEdit; });
  const memWrap=$('#agEventMembers');
  const mems=agVisibleMembers();
  // Nouvel evenement : aucun membre coche par defaut -> il faut choisir explicitement qui voit l'evenement
  const all=!!ev && ev.visibleTo==='all';
  const visSet=ev&&Array.isArray(ev.visibleTo)?new Set(ev.visibleTo):null;
  if(memWrap){
    memWrap.innerHTML=mems.map(m=>{
      const aid=agMemberAcct(m);
      const checked=all || (visSet?visSet.has(aid):false);
      return `<label class="ag-vis-member"><input type="checkbox" class="ag-vis-check" data-account="${escHtml(aid)}"${checked?' checked':''}${canEdit?'':' disabled'}><span class="ag-vis-av m-avatar" style="--c:${m.color||'#2563eb'}">${avatarInner(m)}</span><span class="ag-vis-name">${escHtml(m.fn||m.name||'Membre')}</span></label>`;
    }).join('');
  }
  const allChk=$('#agEventAll'); if(allChk){ allChk.checked=all; allChk.disabled=!canEdit; }
  $$('.ag-color').forEach(b=>b.disabled=!canEdit);
  const modalCard=document.querySelector('#agendaEventModal .ag-modal-card'); if(modalCard) modalCard.classList.toggle('ag-readonly',!canEdit);
  renderAgendaSuggestions(canEdit);
  openModal('agendaEventModal');
  if(canEdit) setTimeout(()=>{ const t=$('#agEventTitle'); if(t) t.focus(); },80);
}
async function saveAgendaEvent(){
  if(state.agReadOnly){ return; }
  if(state.agEditingId){
    const cur=state.agEvents.find(e=>e.id===state.agEditingId);
    if(cur && !agCanEditEvent(cur)){ const el=$('#agEventError'); if(el){ el.textContent='Seul le créateur peut modifier cet événement.'; el.style.display='block'; } return; }
  }
  const date=$('#agEventDate').value, time=$('#agEventTime').value, title=$('#agEventTitle').value.trim();
  const errEl=$('#agEventError');
  const showErr=m=>{ if(errEl){ errEl.textContent=m; errEl.style.display='block'; } };
  if(errEl){ errEl.textContent=''; errEl.style.display='none'; }
  if(!date) return showErr('Choisissez une date.');
  if(!state.agEditingId && date<agTodayKey()) return showErr('Impossible de créer un événement à une date passée. Choisissez aujourd’hui ou une date à venir.');
  if(!time) return showErr('Choisissez une heure.');
  if(!title) return showErr('Écrivez le nom de l’événement.');
  const checks=$$('.ag-vis-check');
  const chosen=checks.filter(c=>c.checked).map(c=>c.dataset.account);
  const allChk=$('#agEventAll').checked;
  if(!allChk && !chosen.length) return showErr('Cochez « Toute la famille » ou choisissez au moins un proche.');
  const visibleTo=(allChk||(checks.length&&chosen.length>=checks.length))?'all':chosen;
  const remVal=$('#agEventReminder').value;
  const payload={date,time,title,visibleTo,color:state.agColor||'#008069',reminder:remVal===''?null:+remVal};
  const btn=$('#btnAgendaSave'); if(btn) btn.disabled=true;
  try{
    const oldId=state.agEditingId;
    let ev;
    if(authToken){
      try{ const r=await apiFetch('/api/events','POST',payload); ev=r.event; }
      catch(e){ if(btn) btn.disabled=false; return showErr(e.message||'Enregistrement impossible.'); }
    } else {
      ev={...payload,id:'ev_local_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),createdBy:agMemberAcct(MEMBERS[0]),createdAt:Date.now()};
    }
    if(oldId){
      const old=state.agEvents.find(e=>e.id===oldId);
      state.agEvents=state.agEvents.filter(e=>e.id!==oldId);
      if(old && authToken && !/^ev_local_/.test(oldId)){
        try{ await apiFetch('/api/events/'+encodeURIComponent(oldId),'DELETE'); }catch(e){}
      }
    }
    state.agEvents.push(ev); agendaSaveLocal();
    state.agCursor=agParseKey(ev.date);
    closeModal('agendaEventModal');
    renderAgenda();
    toast('Événement enregistré', title+' · '+time);
  } finally { if(btn) btn.disabled=false; }
}
async function deleteAgendaEvent(){
  const id=state.agEditingId; if(!id) return;
  const ev=state.agEvents.find(e=>e.id===id);
  if(authToken && ev && !/^ev_local_/.test(id)){
    try{ await apiFetch('/api/events/'+encodeURIComponent(id),'DELETE'); }
    catch(e){ const el=$('#agEventError'); if(el){ el.textContent=e.message||'Suppression impossible.'; el.style.display='block'; } return; }
  }
  state.agEvents=state.agEvents.filter(e=>e.id!==id);
  agendaSaveLocal(); closeModal('agendaEventModal'); renderAgenda();
  toast('Événement supprimé','');
}
(function initAgenda(){
  const add=$('#btnAgendaAdd'); if(add) add.onclick=()=>openAgendaEventModal(agTodayKey(),null);
  $$('.ag-mode').forEach(b=>b.onclick=()=>{ state.agMode=b.dataset.agmode||'month'; renderAgenda(); });
  const prev=$('#agPrev'), next=$('#agNext');
  const shift=dir=>{
    if(!(state.agCursor instanceof Date)) state.agCursor=new Date();
    const cur=state.agCursor;
    if(state.agMode==='month') state.agCursor=new Date(cur.getFullYear(),cur.getMonth()+dir,1);
    else if(state.agMode==='week') state.agCursor=new Date(cur.getFullYear(),cur.getMonth(),cur.getDate()+7*dir);
    else state.agCursor=new Date(cur.getFullYear(),cur.getMonth(),cur.getDate()+dir);
    renderAgenda();
  };
  if(prev) prev.onclick=()=>shift(-1);
  if(next) next.onclick=()=>shift(1);
  const titleInp=$('#agEventTitle'); if(titleInp) titleInp.addEventListener('input',()=>renderAgendaSuggestions(true));
  const saveBtn=$('#btnAgendaSave'); if(saveBtn) saveBtn.onclick=saveAgendaEvent;
  const delBtn=$('#btnAgendaDelete'); if(delBtn) delBtn.onclick=deleteAgendaEvent;
  $$('.ag-color').forEach(b=>b.onclick=()=>{ state.agColor=b.dataset.color||'#008069'; $$('.ag-color').forEach(x=>x.classList.toggle('active',x===b)); });
  document.addEventListener('change',e=>{
    if(e.target&&e.target.classList){
      if(e.target.id==='agEventAll'){ $$('.ag-vis-check').forEach(c=>c.checked=e.target.checked); }
      else if(e.target.classList.contains('ag-vis-check')){
        const all=$$('.ag-vis-check'); const chk=$('#agEventAll'); if(chk) chk.checked=all.length>0&&all.every(c=>c.checked);
      }
    }
  });
})();

/* ---------------- Démarrage ---------------- */
drawPlaces(); drawPerimeter(); syncSettingsUI(); updateSysNotifStatus(); renderPlaces(); renderDrivers(); renderAlerts(); renderPending(); updateNetUI();
if(navigator.onLine && geoQueue.length){ setTimeout(()=>flushGeoQueue(),1200); }
// Session serveur : restaurer l'identité si un jeton valide existe
// v481 : promesse conservée pour que la barre de progression suive ce vrai chargement
let bootMePromise=null;
if(authToken){
  bootMePromise=apiFetch('/api/me').then(r=>{
    state.myAccountId=r.account.id;
    state.session={ role:r.account.role, phone:r.account.phone }; saveJSON(LS_SESSION,state.session);
    if(r.circle&&r.circle.name) circleNames.famille=r.circle.name;
    applyServerAccountToYou(r.account);
    return r;
  }).catch(err=>{
    const serverAuthErr=err&&/Non connect|incorrect|introuvable|invalide/i.test(err.message||'');
    if(serverAuthErr){ setToken(null); state.session=null; saveJSON(LS_SESSION,null); }
    /* Erreur réseau passagère (serveur en redémarrage…) : on garde la session, la synchro réessaiera toute seule. */
    return null;
  });
}
// Brouillon de création de compte (après rechargement pendant l'OTP)
(function(){
  const d=loadJSON(LS_ACCOUNT_DRAFT,null); if(!d) return;
  $('#acctPrenom').value=d.prenom||''; $('#acctNom').value=d.nom||''; $('#parentPhone').value=d.phone||'';
  if(d.photo){ acctPhotoData=d.photo; $('#acctPhotoPreview').innerHTML=`<img src="${d.photo}" alt="">`; $('#acctPhotoName').textContent='Photo enregistrée'; }
  if(d.address && d.address.source==='manuelle'){ $('#acctAddressText').value=d.address.text||''; }
  else if(d.address){ state.accountAddr=d.address; const r=document.querySelector(`input[name="acctAddrMode"][value="${d.address.source}"]`); if(r){ r.checked=true; r.dispatchEvent(new Event('change')); } updateAcctAddrSelected(); }
  $('#acct18').checked=!!d.confirmed18;
})();
try{ const lp=localStorage.getItem('zely_last_phone'); if(lp){ const pp=$('#parentPhone'); if(pp&&!pp.value) pp.value=lp; const mp=$('#memberPhone'); if(mp&&!mp.value) mp.value=lp; } }catch(e){}
rebuildDynamics();
applyCircleNames(); applyMemberLabels();
renderMembers(); renderRail(); renderMembersView(); fillHistMembers(); fillChatRecipients();
syncMarkers(); fitFamily(); updateAccountInfo(); updateMeIdentity();
if(!authToken){ state.session=null; saveJSON(LS_SESSION,null); }
else {
  $('#authGate').classList.add('hidden');
  setTimeout(()=>startRealGeo(),700);
  setTimeout(()=>locateRealNow(true),2000);
  setTimeout(()=>{ try{ map.invalidateSize(); }catch(e){} },120);
  setTimeout(()=>{ try{ map.invalidateSize(); fitFamily(); }catch(e){} },800);
  /* iPhone/iPad : pas de bandeau batterie (retire - la saisie manuelle reste dans Parametres). */
  setTimeout(checkAppUpdate,4000);
}
/* v481 : barre de progression determinee — chaque etape correspond a un vrai chargement.
   Quand elle atteint 100 %, l'application (ou l'ecran de connexion) demarre et le splash disparait. */
const _bootWait=ms=>new Promise(r=>setTimeout(r,ms));
const _bootPaint=()=>new Promise(r=>{ const f=()=>requestAnimationFrame(()=>requestAnimationFrame(r)); if(document.visibilityState==='hidden') setTimeout(r,30); else f(); });
async function bootWithProgress(){
  const t0=Date.now(), MIN_TOTAL=1100, MIN_BEFORE_END=300;
  if(!$('#splashBar')) return;
  setSplashProgress(8);
  await _bootPaint();
  if(!authToken){
    setSplashProgress(35); await _bootWait(170);
    setSplashProgress(72); await _bootWait(150);
    setSplashProgress(100);
    await _bootWait(Math.max(MIN_BEFORE_END, MIN_TOTAL-(Date.now()-t0)));
    const ag=$('#authGate'); if(ag) ag.classList.remove('hidden');
    routeToLogin();
    return;
  }
  setSplashProgress(20);
  if(bootMePromise) await Promise.race([bootMePromise, _bootWait(2800)]);
  if(!authToken){
    // Jeton invalide / compte supprime : retour a l'ecran de connexion
    setSplashProgress(100);
    await _bootWait(Math.max(MIN_BEFORE_END, MIN_TOTAL-(Date.now()-t0)));
    const ag=$('#authGate'); if(ag) ag.classList.remove('hidden');
    routeToLogin();
    return;
  }
  setSplashProgress(50); await _bootWait(120);
  setSplashProgress(68);
  try{ await Promise.race([startRealSync()||Promise.resolve(), _bootWait(4200)]); }catch(e){}
  setSplashProgress(87); await _bootWait(130);
  setSplashProgress(96);
  await _bootWait(Math.max(MIN_BEFORE_END, MIN_TOTAL-(Date.now()-t0)));
  setSplashProgress(100);
  await _bootWait(120);
  hideSplash();
}
bootWithProgress();
setTimeout(()=>hideSplash(),7000); // sécurité : le splash ne reste jamais bloqué
setInterval(tick,1000);
setInterval(updateOtpCountdowns,500);
window.addEventListener('resize',()=>setTimeout(()=>map.invalidateSize(),60));

/* Splash : rotation fluide et continue, variation douce +/-15% (lignes/courbes) */
(function initSplashOrbitSpeed(){
  const el=document.querySelector('.splash-orbit-ring i'); if(!el) return;
  const wrap=document.querySelector('.splash-logo-wrap');
  const logoImg=wrap?wrap.querySelector('#splashLogo'):null;
  el.style.animation='none';
  const baseDur=7.19;            // secondes par tour (vitesse moyenne)
  const omega=360/baseDur;       // degres par seconde
  let angle=0, last=performance.now();
  function frame(now){
    const dt=Math.min(0.05,(now-last)/1000); last=now;
    const rad=angle*Math.PI/180;
    // Facteur doux et continu : +15% au milieu des lignes, -15% dans les virages
    const factor=1+0.15*Math.cos(4*rad);
    angle=(angle + omega*factor*dt) % 360;
    el.style.transform='translate(-50%,-50%) rotate('+angle+'deg)';
    if(wrap) wrap.style.transform='rotateY('+angle+'deg)';
    if(logoImg){
      const back=Math.cos(angle*Math.PI/180)<0;
      logoImg.style.transform=back?'scaleX(-1)':'none';
    }
    const sp=document.getElementById('splash');
    if(sp && sp.classList.contains('hide')) return;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
/* ---------------- v350 : menu Réglages comme la photo (cartes + pages internes) ---------------- */
(function initZiliSettings(){
  const modal=$('#settingsModal'); if(!modal) return;
  const showPage=name=>{
    $$('#settingsModal .zset-page').forEach(p=>p.classList.toggle('hidden', p.dataset.page!==name));
    const sc=$('#setMainScroll'); if(sc) sc.scrollTop=0;
  };
  window._showSetPage=showPage;
  const refresh=()=>{
    const s=state.settings||{};
    const master=$('#zMasterAlerts'); if(master) master.checked=!!(s.arriveAlerts||s.battery||s.leaveAlerts||s.perimeterAlerts||s.phoneOffAlerts||s.driving);
    const notif=$('#zNotifToggle'); if(notif) notif.checked=('Notification' in window)&&Notification.permission==='granted'&&!pushUserOff();
    const geo=$('#zGeoToggle'); if(geo) geo.checked=!geoUserOff()&&!!(geoState.active||MEMBERS[0].real);
    const names=$('#zFamilyNames'); if(names){ let list=MEMBERS.filter(m=>inCircle(m)&&m.id!=='vous').map(m=>m.fn||m.name).filter(Boolean); if(!list.length) list=MEMBERS.filter(m=>inCircle(m)).map(m=>m.fn||m.name).filter(Boolean); names.textContent=list.length?list.slice(0,2).join(', '):'Ma famille'; }
    const ai=($('#accountInfo')&&$('#accountInfo').textContent)||'Non connecté'; const ai2=$('#accountInfo2'); if(ai2) ai2.textContent=ai;
    const bsub=$('#zBatterySub'); if(bsub){ let b=null; try{ if(typeof devBattery!=='undefined'&&devBattery!=null) b=devBattery; }catch(e){} if(b==null) b=MEMBERS[0].battery; bsub.textContent=(b!=null?b+'%':'Batterie inconnue')+' · Partagée à '+fmtTime(new Date()); }
  };
  const loadAccountEmail=async()=>{
    const card=$('#setEmailCard'); if(!card) return;
    const isParent=!!(state.session&&state.session.role==='parent');
    card.classList.toggle('hidden',!isParent);
    if(!isParent) return;
    try{
      const r=await apiFetch('/api/me');
      const em=normEmailClient(r.email||'');
      const cur=$('#setEmailCurrent');
      if(cur) cur.textContent=em?('E-mail enregistré : '+em):'Aucun e-mail enregistré. Ajoutez-en un pour récupérer votre mot de passe.';
      const inp=$('#setEmailInput'); if(inp&&!inp.value&&em) inp.value=em;
    }catch(e){}
  };
  window._loadAccountEmail=loadAccountEmail;
  const bSendEmail=$('#btnSendSetEmailCode');
  if(bSendEmail) bSendEmail.onclick=async()=>{
    const email=normEmailClient($('#setEmailInput')?.value||'');
    const st=$('#setEmailStatus');
    if(!validEmailClient(email)){ if(st) st.textContent='Adresse e-mail invalide.'; $('#setEmailInput')?.focus(); return; }
    bSendEmail.disabled=true; bSendEmail.textContent='Envoi...';
    try{
      await apiFetch('/api/account/email-code','POST',{email});
      const row=$('#setEmailCodeRow'); if(row) row.classList.remove('hidden');
      if(st) st.textContent='Code envoyé à '+email+'. Vérifiez aussi les courriers indésirables.';
      bSendEmail.textContent='Renvoyer le code';
      $('#setEmailCode')?.focus();
    }catch(e){ if(st) st.textContent=e.message||'Envoi impossible.'; }
    finally{ bSendEmail.disabled=false; }
  };
  const bVerifyEmail=$('#btnVerifySetEmail');
  if(bVerifyEmail) bVerifyEmail.onclick=async()=>{
    const email=normEmailClient($('#setEmailInput')?.value||'');
    const code=String($('#setEmailCode')?.value||'').trim();
    const st=$('#setEmailStatus');
    if(!validEmailClient(email)){ if(st) st.textContent='Adresse e-mail invalide.'; return; }
    if(!/^\d{6}$/.test(code)){ if(st) st.textContent='Entrez le code reçu par e-mail (6 chiffres).'; return; }
    bVerifyEmail.disabled=true; bVerifyEmail.textContent='Enregistrement...';
    try{
      await apiFetch('/api/account/email-verify','POST',{email,code});
      const cur=$('#setEmailCurrent'); if(cur) cur.textContent='E-mail enregistré : '+email;
      const row=$('#setEmailCodeRow'); if(row) row.classList.add('hidden');
      const ci=$('#setEmailCode'); if(ci) ci.value='';
      if(st) st.textContent='E-mail enregistré. Il servira à récupérer votre mot de passe.';
      toast('E-mail enregistré','Vous pouvez récupérer votre mot de passe par e-mail.');
    }catch(e){ if(st) st.textContent=e.message||'Code incorrect.'; }
    finally{ bVerifyEmail.disabled=false; bVerifyEmail.textContent="Enregistrer l'e-mail"; }
  };
  $('#setEmailCode')?.addEventListener('input',e=>{ e.target.value=e.target.value.replace(/\D/g,'').slice(0,6); });
  modal.addEventListener('click',e=>{
    const btn=e.target.closest('[data-setpage]'); if(!btn) return;
    const page=btn.dataset.setpage; showPage(page);
    if(page==='family'){ try{ applyCircleNames(); }catch(err){} }
    if(page==='advanced'){ try{ loadBatteryShortcut(); }catch(err){} }
    if(page==='account'){ try{ loadAccountEmail(); }catch(err){} }
    refresh();
  });
  const master=$('#zMasterAlerts');
  if(master) master.onchange=()=>{
    const v=master.checked;
    ['setSound','setArrive','setBatteryAlerts','setLeave','setDriving','setPerimeter','setPhoneOff'].forEach(id=>{ const el=$('#'+id); if(el) el.checked=v; });
    state.settings.sound=v; state.settings.battery=v; state.settings.driving=v; state.settings.arriveAlerts=v; state.settings.leaveAlerts=v; state.settings.perimeterAlerts=v; state.settings.phoneOffAlerts=v;
    saveSettings(); try{ updateBellState(); }catch(e){}
    toast('Alertes '+(v?'activées':'désactivées'), v?'Toutes les alertes sont activées.':'Toutes les alertes sont désactivées.');
  };
  const notif=$('#zNotifToggle');
  if(notif) notif.onchange=async()=>{
    if(notif.checked){
      try{ localStorage.removeItem('zely_push_off'); }catch(e){}
      try{ await enablePushFromGesture(); }catch(e){}
      setTimeout(refresh,700);
      if(('Notification' in window)&&Notification.permission!=='granted'){ notif.checked=false; }
      else toast('Notifications activées','Vous recevrez les alertes sur ce téléphone.');
    } else {
      try{ localStorage.setItem('zely_push_off','1'); }catch(e){}
      try{ await unsubscribePush(); }catch(e){}
      toast('Notifications désactivées','Vous ne recevrez plus les alertes sur ce téléphone. Réactivez les notifications dans les réglages du navigateur si besoin.');
    }
  };
  const geo=$('#zGeoToggle');
  if(geo) geo.onchange=()=>{
    if(geo.checked){
      try{ localStorage.removeItem('zely_geo_off'); }catch(e){}
      try{ MEMBERS[0].offline=false; }catch(e){}
      try{ locateRealNow(false); startRealGeo(); }catch(e){}
      toast('Localisation activée','Votre position GPS est partagée avec votre famille.');
    } else {
      try{ localStorage.setItem('zely_geo_off','1'); }catch(e){}
      try{ stopRealGeoWatch(); }catch(e){}
      toast('Localisation désactivée','Votre position n’est plus partagée depuis ce téléphone.');
    }
  };
  const l2=$('#btnLogout2'); if(l2) l2.onclick=()=>{ try{ logout(); }catch(e){} };
  const nh=$('#zNavHome'); if(nh) nh.onclick=()=>{ closeModal('settingsModal'); switchView('accueil'); };
  const na=$('#zNavAgenda'); if(na) na.onclick=()=>{ closeModal('settingsModal'); switchView('agenda'); };
  const nm=$('#zNavMembres'); if(nm) nm.onclick=()=>{ closeModal('settingsModal'); switchView('membres'); };
  const nr=$('#zNavReglages'); if(nr) nr.onclick=()=>showPage('home');
  const zb=$('#zBackBtn'); if(zb) zb.onclick=()=>{ const ap=modal.querySelector('.zset-page:not(.hidden)'); const cur=(ap&&ap.dataset.page)||'home'; if(cur!=='home'){ showPage('home'); refresh(); return; } closeModal('settingsModal'); openModal('moreSheet'); }; // v544 : un seul bouton Retour, contextuel
  try{ const mo=new MutationObserver(()=>{ if(!modal.classList.contains('hidden')){ refresh(); showPage('home'); try{ loadAccountEmail(); }catch(err){} } }); mo.observe(modal,{attributes:true,attributeFilter:['class']}); }catch(e){}
  refresh();
})();

/* v541 : separe le bouton Ma position du zoom de 1,5 mm exactement, quelle que soit la taille d'ecran */
function positionLocateAboveZoom(){
  try{
    const loc=document.getElementById('btnLocateMe');
    const zoom=document.querySelector('#mapwrap .leaflet-control-zoom');
    if(!loc) return;
    if(!zoom){ loc.style.removeProperty('bottom'); return; }
    const cs=getComputedStyle(zoom);
    const r=zoom.getBoundingClientRect();
    if(!r.height || cs.display==='none' || cs.visibility==='hidden'){ loc.style.removeProperty('bottom'); return; }
    const gap=1.5*96/25.4; // 1,5 mm en pixels CSS
    const bottom=Math.max(8, Math.max(0, window.innerHeight - r.top) + gap);
    loc.style.setProperty('bottom', bottom.toFixed(2)+'px', 'important');
  }catch(e){}
}
window.addEventListener('resize',()=>setTimeout(positionLocateAboveZoom,80));
window.addEventListener('orientationchange',()=>setTimeout(positionLocateAboveZoom,250));
setTimeout(positionLocateAboveZoom,300);
setInterval(positionLocateAboveZoom,1200);
