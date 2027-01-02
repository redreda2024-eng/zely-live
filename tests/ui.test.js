'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

test('accueil : barre du bas limitee a Carte, Famille, Plus', () => {
  const html = read('index.html');
  const nav = html.match(/<nav id="bottomNav"[\s\S]*?<\/nav>/)[0];
  const labels = [...nav.matchAll(/<\/span>([^<]+)<\/button>/g)].map(m => m[1].trim());
  assert.deepStrictEqual(labels, ['Carte', 'Famille', 'Plus']);
  assert.ok(nav.includes('id="btnNavPlus"'));
  assert.ok(read('js/app.js').includes("_btnNavPlus.onclick"));
});

test('bouton Plus : ouvre Lieux, Agenda, Trajets, Messages, Reglages', () => {
  const html = read('index.html');
  assert.match(html, /id="moreSheet"/);
  const sheet = html.match(/<div class="modal hidden" id="moreSheet">[\s\S]*?<div class="modal hidden" id="placeMembersModal">/)[0];
  for (const label of ['Lieux', 'Agenda', 'Trajets', 'Messages', 'Réglages']) {
    assert.ok(sheet.includes('>' + label + '<'), 'section ' + label + ' presente dans Plus');
  }
});

test('style simple : fond blanc, bleu Majorelle, feuille chargee apres luxe.css', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('css/simple.css') > html.indexOf('css/luxe.css'), 'simple.css charge apres luxe.css');
  const css = read('css/simple.css');
  assert.ok(css.includes('#2448D8'));
  assert.ok(css.includes('background:#FFFFFF!important'));
});

test('fiche personne et famille : Appeler ouvre le telephone, Ecrire est present', () => {
  const js = read('js/app.js');
  assert.ok(js.includes("window.location.href='tel:'+num"), 'appel via tel:');
  const html = read('index.html');
  assert.ok(html.includes('id="quickCall"'));
  assert.ok(html.includes('id="quickMsg"'));
  assert.ok(js.includes('callMemberPhone(m)'), 'bouton Appeler branche sur la fiche');
  assert.ok(js.includes('openChatWith('), 'bouton Ecrire branche sur la messagerie');
});

test('aucun doublon d identifiant dans index.html', () => {
  const html = read('index.html');
  const seen = new Map();
  for (const m of html.matchAll(/id="([^"]+)"/g)) seen.set(m[1], (seen.get(m[1]) || 0) + 1);
  const dup = [...seen.entries()].filter(([, n]) => n > 1);
  assert.deepStrictEqual(dup, []);
});

test('messages : reponses pretes et statuts clairs', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const bar = html.match(/<div id="chatQuickReplies"[\s\S]*?<\/div>/)[0];
  for (const t of ['Oui, j’arrive', 'Je serai en retard', 'Appelle-moi', 'Tout va bien']) assert.ok(bar.includes(t), t);
  assert.ok(html.includes('id="chatForm"'));
  assert.ok(js.includes('Non envoyé, réessayer'));
  assert.ok(js.includes('Envoyé ✓'));
  assert.ok(js.includes('function retryMessage'));
  assert.ok(js.includes("toast('Message non envoyé'"));
});

test('ajout d un proche : formulaire simple + contacts conditionnels', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(html.includes('Qui voulez-vous ajouter ?'));
  assert.ok(html.includes('Envoyer l’invitation'));
  assert.ok(html.includes('value="212" selected'));
  assert.ok(html.includes('id="amAgeSel"'));
  assert.ok(js.includes("navigator.contacts.select"));
  assert.ok(js.includes("b.classList.add('hidden')"), 'bouton contacts masque si non disponible');
  assert.ok(html.includes('Choisir dans mes contacts'));
});

test('lieux : Je suis ici / Choisir sur la carte, types simples, Plus de reglages', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  for (const t of ['Maison', 'École', 'Travail', 'Autre']) assert.ok(html.includes(t + '</button>'), t);
  assert.ok(html.includes('id="btnPlaceHere"'));
  assert.ok(html.includes('Je suis ici'));
  assert.ok(html.includes('Choisir sur la carte'));
  assert.ok(html.includes('id="btnPlaceMore"'));
  assert.ok(html.includes('id="placeMoreOptions"'));
  assert.ok(js.includes('_getPlaceType'));
  assert.ok(js.includes('reverseGeocode(you.pos.lat,you.pos.lng)'));
});

test('Aujourd hui : bouton retire d Alertes, fenetre et logique conservees', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(!html.includes('id="btnToday"'));
  assert.ok(html.includes('id="todayModal"'));
  assert.ok(html.includes('id="todayBattery"'));
  assert.ok(js.includes('function renderToday'));
  assert.ok(js.includes('today-call'));
  assert.ok(js.includes('callMemberPhone(lowM)'));
  assert.ok(js.includes('.sort((x,y)=>new Date(x.time)-new Date(y.time))'));
});

test('Grand texte retire des Reglages, logique memoire conservee', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const css = read('css/simple.css');
  assert.ok(!html.includes('id="setBigText"'));
  assert.ok(!html.includes('set-bigtext'));
  assert.ok(js.includes("LS_BIGTEXT='zely_big_text'"));
  assert.ok(js.includes('applyBigText'));
  assert.ok(css.includes('.big-text'));
});

test('Premiere utilisation : 3 etapes avec Passer', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(html.includes('id="onboardModal"'));
  assert.ok(html.includes('Étape 1 sur 3'));
  assert.ok(html.includes('Étape 2 sur 3'));
  assert.ok(html.includes('Étape 3 sur 3'));
  assert.ok(html.includes('data-onboard-skip'));
  assert.ok(html.includes('Passer'));
  assert.ok(js.includes("zely_onboarded_v1"));
  assert.ok(js.includes('onboardGeo'));
  assert.ok(js.includes('onboardAdd'));
  assert.ok(js.includes('onboardHome'));
});

test('itineraire : masque la fiche et suit les routes (OSRM), pas une ligne directe', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(html.includes('id="routeBanner"'));
  assert.ok(js.includes('router.project-osrm.org/route/v1/driving'));
  assert.ok(js.includes('function showRouteTo'));
  assert.ok(js.includes("$('#memberSheet').classList.add('hidden')"));
  assert.ok(js.includes('clearRoute'));
});

test('navigation simple : virage par virage, voix francaise feminine du telephone, recalcul, ecran allume', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const css = read('css/simple.css');
  assert.ok(html.includes('id="navPanel"'));
  assert.ok(html.includes('id="navInstruction"'));
  assert.ok(html.includes('id="navArrow"'));
  assert.ok(html.includes('id="navVoiceBtn"'));
  assert.ok(html.includes('id="navStop"'));
  assert.ok(js.includes('speechSynthesis.speak'));
  assert.ok(js.includes('function navPickFrenchVoice'));
  assert.ok(js.includes('navFetchRoute'));
  assert.ok(js.includes('steps=true'));
  assert.ok(js.includes('Recalcul de l’itinéraire'));
  assert.ok(js.includes('navigator.wakeLock.request'));
  assert.ok(js.includes('watchPosition'));
  assert.ok(css.includes('.nav-on'));
});

test('deconnexion : ecran de connexion au premier plan, token et push coupes', () => {
  const js = read('js/app.js');
  const css = read('css/simple.css');
  assert.ok(css.includes('#authGate:not(.hidden)'));
  assert.ok(css.includes('html body:has(#authGate:not(.hidden)) #app{visibility:hidden!important; pointer-events:none!important}'));
  assert.ok(js.includes("location.replace(location.pathname+'?deconnecte='"));
  assert.ok(js.includes('sub.unsubscribe()'));
  assert.ok(js.includes('localStorage.removeItem(LS_TOKEN)'));
});

test('notifications : pas de doublon push + page, messages hors alertes', () => {
  const js = read('js/app.js');
  const sw = read('sw.js');
  const srv = read('server.js');
  assert.ok(js.includes('_recentSysNotifs'));
  assert.ok(js.includes("if(a.type==='msg') return;"));
  assert.ok(js.includes('_lastPushBanner'));
  assert.ok(sw.includes("c.visibilityState==='visible'"));
  assert.ok(sw.includes('if(!visible)'));
  assert.ok(srv.includes('&from='));
});

test('pas d anciennes notifications a chaque ouverture (v360)', () => {
  const js = read('js/app.js');
  const sw = read('sw.js');
  const srv = read('server.js');
  // Push : duree de vie courte + horodatage, le SW ignore les pushes perimes
  assert.ok(srv.includes('TTL:180'));
  assert.ok(srv.includes('o.ts=Date.now()'));
  assert.ok(sw.includes('data.ts && (Date.now()-Number(data.ts))>5*60*1000'));
  assert.ok(js.includes('d.ts && (Date.now()-Number(d.ts))>5*60*1000'));
  // Un seul gestionnaire de clic / message dans le Service Worker (plus de doublons)
  assert.equal((sw.match(/addEventListener\('notificationclick'/g) || []).length, 1);
  assert.equal((sw.match(/addEventListener\('message'/g) || []).length, 1);
  assert.equal((sw.match(/addEventListener\('push'/g) || []).length, 1);
  // Batterie deja faible au demarrage : pas de nouvelle alerte a chaque ouverture
  assert.ok(js.includes('APP_BOOT_AT'));
  assert.ok(js.includes('Date.now()-APP_BOOT_AT>30000'));
  // Plus de re-affichage d une ancienne banniere de message au retour dans l'app
  assert.ok(!js.includes('state.unreadMsg||0)>0 && _msgBannerData'));
  assert.ok(sw.includes('v461 (v596)'));
});

test('appel telephone : lien tel: fiable', () => {
  const js = read('js/app.js');
  assert.ok(js.includes("link.href='tel:'+num"));
});

test('rayon des lieux : 20 m par defaut (10 a 500 m), rayon valide (50 m) jamais ecrase (v365)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(js.includes('PLACE_RADIUS_DEFAULT=20'));
  assert.ok(js.includes('PLACE_RADIUS_MIN=10'));
  assert.ok(!js.includes('PLACE_RADIUS_CAP'));
  assert.ok(!js.includes('r>PLACE_RADIUS_CAP'));
  assert.ok(js.includes('rayon valide choisi (ex. 50 m) jamais ecrase'));
  assert.ok(html.includes('id="pmRadius" class="field" type="number" min="10" max="500" step="5" value="20"'));
  assert.ok(html.includes('id="placeRadius" min="10" max="500" step="5" value="20"'));
  assert.ok(js.includes("fmtRadius(r)"));
});

test('pas de doublon de lieux (Maison / maison)', () => {
  const js = read('js/app.js');
  assert.ok(js.includes('function normalizePlaceName'));
  assert.ok(js.includes('function dedupePlaces'));
  assert.ok(js.includes('Lieu déjà existant'));
  assert.ok(js.includes('let changed=dedupePlaces();'));
});

test('menu Reglages comme la photo : cartes, cases a bascule, pages internes et 4 onglets', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const css = read('css/simple.css');
  assert.ok(!html.includes('btnHomeSettings'));
  for (const id of ['zMasterAlerts', 'zNotifToggle', 'zGeoToggle', 'btnLogout', 'zNavHome', 'zNavAgenda', 'zNavMembres', 'zNavReglages', 'setPageFamily', 'setPageAlerts', 'setPageAdvanced']) {
    assert.ok(html.includes('id="' + id + '"') || html.includes('data-page="' + id.replace('setPage', '').toLowerCase() + '"'), id);
  }
  assert.ok(html.includes('Ma famille'));
  assert.ok(html.includes('Configurer alertes'));
  assert.ok(html.includes('Notifications du téléphone'));
  assert.ok(html.includes('Batterie de mon téléphone'));
  assert.ok(html.includes('Confidentialité'));
  assert.ok(js.includes('initZiliSettings'));
  assert.ok(css.includes('.zset-nav'));
});

test('section Avance et retraits SOS / Premium / Life360', () => {
  const html = read('index.html');
  assert.ok(html.includes('id="setPageAdvanced"'));
  assert.ok(html.includes('id="setAdvBody"'));
  assert.ok(!/id="(qaSos|menuSos|btnNavSos|btnMenuSos|sosModal|premiumModal)"/.test(html));
  assert.ok(!/Life360/.test(html));
  assert.ok(!/SOS/.test(html));
});

test('boussole cliquable, destination en haut et bande de navigation auto-masquee (v357)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const css = read('css/simple.css');
  const sw = read('sw.js');
  assert.ok(/js\/leaflet-rotate\.js\?v=\d+/.test(html));
  assert.ok(html.search(/js\/leaflet-rotate\.js\?v=\d+/) < html.search(/js\/app\.js\?v=\d+/));
  for (const id of ['navMini', 'navMiniArrow', 'navMiniText', 'mapCompass', 'compassNeedle', 'navPanel']) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.ok(js.includes('const NAV_PANEL_AUTO_MS=5000'));
  assert.ok(js.includes("rotateMode:'heading'"));
  assert.ok(js.includes('function navApplyRotation'));
  assert.ok(js.includes('function navUpdateCompass'));
  assert.ok(js.includes('function navBearingDeg'));
  assert.ok(js.includes('function navFitOverview'));
  assert.ok(js.includes('function navEnsureVisible'));
  assert.ok(js.includes('function navShowPanel'));
  assert.ok(js.includes('function navHidePanel'));
  assert.ok(js.includes('function navMiniTap'));
  assert.ok(js.includes('navShowPanel(NAV_PANEL_AUTO_MS)'));
  assert.ok(js.includes('function compassSetLocked'));
  assert.ok(js.includes("toast('Boussole'"));
  assert.ok(js.includes('map.setBearing'));
  assert.ok(js.includes('zoomSnap:0.1'));
  assert.ok(css.includes('html body #mapCompass{'));
  assert.ok(css.includes('html body #navMini{'));
  assert.ok(css.includes('html body.nav-on.nav-panel-open #mapCompass'));
  assert.ok(/v\d+ \(v\d+\)/.test(sw));
});

test('lieux : bouton Naviguer dans la liste et Supprimer dans Modifier le lieu (v358-v359)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const css = read('css/simple.css');
  const sw = read('sw.js');
  const modal = html.match(/id="placeMembersModal"[\s\S]*?id="placeModal"/)[0];
  assert.ok(modal.includes('id="btnDeletePlace"'));
  assert.ok(modal.includes('Supprimer le lieu'));
  assert.ok(html.includes('js/leaflet-rotate.js?v=596'));
  assert.ok(html.includes('js/app.js?v=596'));
  assert.ok(js.includes('class="place-nav-btn"'));
  assert.ok(!js.includes('data-act="del"'));
  assert.ok(!js.includes('place-del'));
  assert.ok(js.includes('function showRouteToPlace'));
  assert.ok(js.includes('function startRouteTo'));
  assert.ok(js.includes('btnDeletePlace'));
  assert.ok(js.includes('places=places.filter(x=>x.id!==p.id)'));
  assert.ok(css.includes('.place-nav-btn'));
  assert.ok(css.includes('#placeMembersModal .pm-delete'));
  assert.ok(js.includes('places=Array.isArray(pl)?pl:[];'));
  assert.ok(js.includes("localStorage.removeItem('zely_places')"));
  assert.ok(sw.includes('v461 (v596)'));
});

test('boussole activable/desactivable avec ou sans navigation, rotation libre quand desactivee (v358)', () => {
  const js = read('js/app.js');
  const css = read('css/simple.css');
  assert.ok(js.includes('let compassLocked=true'));
  assert.ok(js.includes('function compassSetLocked'));
  assert.ok(js.includes('function updateCompassLock'));
  assert.ok(js.includes('map.touchRotate.enable()'));
  assert.ok(js.includes('map.touchRotate.disable()'));
  assert.ok(js.includes('e.shiftKey'));
  assert.ok(js.includes('map.setBearing((map.getBearing()||0)+Math.sign(e.deltaY)*5)'));
  assert.ok(js.includes('compassSetLocked(!compassLocked)'));
  assert.ok(js.includes('compassLocked=true;'));
  assert.ok(js.includes('if(!compassLocked){ navUpdateCompass(); return; }'));
  assert.ok(js.includes("btn.classList.toggle('compass-on',locked)"));
  assert.ok(js.includes("btn.classList.toggle('dest-up',locked)"));
  assert.ok(js.includes('nord en haut'));
  assert.ok(js.includes('rotation libre'));
  assert.ok(js.includes('cap en haut')); // v494 : en navigation, le cap (sens de circulation) reste en haut (Google Maps / Waze)
  assert.ok(css.includes('html body #mapCompass.compass-on'));
  assert.ok(css.includes('html body #mapCompass.compass-free'));
  // v361 : remise au nord immediatement a l'activation, boutons tactiles de rotation sur telephone
  const html = read('index.html');
  assert.ok(js.includes("map.setBearing(0);"));
  assert.ok(js.includes('rotateLeft') && js.includes('rotateRight'));
  assert.ok(js.includes("document.getElementById('mapRotate')"));
  assert.ok(html.includes('id="rotateLeft"') && html.includes('id="rotateRight"'));
  assert.ok(html.includes('id="mapRotate"'));
  assert.ok(css.includes('html body #mapRotate button'));
  assert.ok(css.includes('html body #map{touch-action:none!important'));
});

test('mise a jour auto au demarrage (sans boucle) et plus de batterie sur la photo (v362)', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const sw = read('sw.js');
  // verification immediate au demarrage, avant meme la connexion
  assert.ok(js.includes('zelyCheckUpdate();'));
  assert.ok(js.includes('zelyUpdateServiceWorker();'));
  assert.ok(js.includes("window.addEventListener('pageshow'"));
  // uniquement si version plus recente (jamais de retour arriere)
  assert.ok(js.includes('if(!nv || nv<=+APP_VERSION) return false;'));
  // garde anti-boucle par version + navigation fraiche avec cache-buster
  assert.ok(js.includes("prev.split('@')[0]===String(nv)"));
  assert.ok(js.includes("url.searchParams.set('_u',String(nv))"));
  assert.ok(js.includes('location.replace(url.href)'));
  // pas de rechargement pendant un trajet en cours
  assert.ok(js.includes('if(zelyNavActive()){ _zelyUpdPending=true; return false; }'));
  // Service Worker enregistre et mis a jour a chaque demarrage, meme sans notifications
  assert.ok(js.includes("navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'})"));
  assert.ok(js.includes('reg.update()'));
  assert.ok(js.includes("postMessage({type:'skipWaiting'})"));
  // v451 : le pourcentage de batterie revient uniquement dans la colonne laterale (demande proprietaire)
  assert.ok(js.includes('b.innerHTML=avatarInner(m)+_batHtml;'));
  // v363 : plus de batterie non plus sur l'etiquette sous la photo du marqueur de la carte
  assert.ok(!js.includes("initial+' · '+m.battery"));
  assert.ok(js.includes(': initial; // v363'));
  assert.ok(html.includes('js/app.js?v=596'));
  assert.ok(sw.includes('v461 (v596)'));
});

test('Modifier le lieu : bouton Enregistrer toujours visible dans un pied fixe (v364)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const css = read('css/simple.css');
  const sw = read('sw.js');
  const modal = html.match(/id="placeMembersModal"[\s\S]*?id="placeModal"/)[0];
  assert.ok(modal.includes('id="btnSavePlaceAddr"'));
  assert.ok(modal.includes('aria-label="Enregistrer les changements"'));
  assert.ok(modal.includes('<span>Enregistrer</span>'));
  // les actions (Annuler / Enregistrer) sont hors de la zone qui defile : toujours visibles
  const fromBody = modal.slice(modal.indexOf('<div class="pm-body">'));
  const actionsPos = fromBody.indexOf('<div class="pm-actions">');
  assert.ok(actionsPos > 0);
  const beforeActions = fromBody.slice(0, actionsPos);
  assert.equal((beforeActions.match(/<div\b/g) || []).length, (beforeActions.match(/<\/div>/g) || []).length, 'pm-body ferme avant pm-actions');
  assert.ok(fromBody.indexOf('pm-cancel') < fromBody.indexOf('pm-save'));
  // CSS : carte en colonne, corps defilant, pied fixe, bouton bleu >= 52 px
  assert.ok(css.includes('html body #placeMembersModal .pm-card2{display:flex!important; flex-direction:column!important'));
  assert.ok(css.includes('html body #placeMembersModal .pm-body{flex:1 1 auto!important; min-height:0!important; overflow-y:auto!important'));
  assert.ok(css.includes('html body #placeMembersModal .pm-actions{'));
  assert.ok(css.includes('html body #placeMembersModal .pm-actions .pm-save{'));
  assert.ok(css.includes('min-height:52px!important'));
  // le libelle du bouton (icone + texte) est restaure apres enregistrement
  assert.ok(js.includes('const oldHtml=btn.innerHTML'));
  assert.ok(js.includes('btn.innerHTML=oldHtml'));
  assert.ok(html.includes('js/app.js?v=596'));
  assert.ok(sw.includes('v461 (v596)'));
});

test('cercle personne : 30 m par defaut, reglable par l utilisateur dans les Reglages (v366)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(html.includes('id="personCircleRange" min="10" max="100" step="5" value="30"'));
  assert.ok(html.includes('id="personCircleVal"'));
  assert.ok(html.includes('Cercle autour des personnes sur la carte'));
  assert.ok(js.includes("const LS_PERSON_CIRCLE='zely_person_circle_m'"));
  assert.ok(js.includes('function personCircleRadiusM()'));
  assert.ok(js.includes('let v=30;'));
  assert.ok(js.includes('function initPersonCircleSetting()'));
  assert.ok(js.includes('localStorage.setItem(LS_PERSON_CIRCLE,String(v))'));
  assert.ok(!js.includes('PERSON_CIRCLE_RADIUS_M=10'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('plus de cercle en doublon pour soi : un seul cercle personne + le cercle du lieu (v367)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  // le fix GPS en direct ne doit plus dessiner son propre cercle (doublon decalé de accCircles)
  assert.ok(!js.includes('geoCircle=L.circle([lat,lng]'));
  assert.ok(js.includes('plus de second cercle GPS en doublon'));
  assert.ok(js.includes('map.removeLayer(geoCircle)'));
  // il reste : cercle du lieu (drawPlaces) et cercle personne (accCircles dans syncMarkers)
  assert.ok(js.includes('accCircles[m.id]=L.circle'));
  assert.ok(js.includes("const c=L.circle([p.lat,p.lng],{radius:rad"));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('nettoyage definitif : tout cercle non suivi est retire a chaque dessin (v368)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(js.includes('function cleanupDuplicateCircles()'));
  assert.ok(js.includes('if(l instanceof L.Circle&&!keep.has(l)) stray.push(l)'));
  assert.ok(js.includes('Object.values(accCircles).forEach(c=>{ if(c) keep.add(c); })'));
  assert.ok(js.includes('cleanupDuplicateCircles(); // v368'));
  // appele a la fin de drawPlaces ET de syncMarkers
  assert.equal((js.match(/cleanupDuplicateCircles\(\); \/\/ v368/g) || []).length >= 2, true);
  // drawPlaces dedupe toujours avant de dessiner
  assert.ok(js.includes('dedupePlaces(); // v368'));
  // les lieux sont re-verifies chaque minute aupres du serveur (source de verite)
  assert.ok(js.includes('setInterval(loadPlacesServer,60000)'));
  // racine du bug : le groupe de calques du lieu est ajoute a la carte (retirer le groupe retire tout)
  assert.ok(js.includes('placeLayers[p.id]=L.layerGroup(layers).addTo(map)'));
  assert.ok(js.includes('const c=L.circle([p.lat,p.lng],{radius:rad,color:\'#0aa877\',weight:1,fillColor:\'#2ee6a8\',fillOpacity:.035,interactive:false});'));
  // les marqueurs de lieux orphelins sont aussi nettoyes
  assert.ok(js.includes("html.includes('place-wrap')"));
});

test('bouton fermer (x) de la fiche : grand, bleu visible, clic bloque vers la carte (v369)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const css = read('css/simple.css');
  assert.ok(js.includes("const _quickCloseBtn=$('#quickClose')"));
  assert.ok(js.includes("addEventListener('click',e=>{ if(e){ e.stopPropagation(); e.preventDefault(); } hideQuickMember(); })"));
  assert.ok(css.includes('html body #quickMember button.q-close, html body #memberSheet .sheet-close{'));
  assert.ok(css.includes('width:48px!important; height:48px!important'));
  assert.ok(css.includes('background:#2448D8!important; color:#FFFFFF!important'));
  assert.ok(css.includes('font-size:26px!important'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('fiche rapide : « Position fraîche » remplacee par « Itinéraire » qui demarre la navigation (v370)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(html.includes('id="quickPos" type="button" aria-label="Afficher l’itinéraire et commencer la navigation"><svg class="ui-ic" aria-hidden="true" focusable="false"><use href="#zi-compass"></use></svg> Itinéraire</button>'));
  assert.ok(!html.includes('>Position fraîche</button>'));
  assert.ok(js.includes("$('#quickPos').onclick=e=>{ // v370"));
  assert.ok(js.replace(/\r\n/g, '\n').includes('hideQuickMember();\n  showRouteTo(m);'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('demarrage rapide : Leaflet local, cache versionne, SW stale-while-revalidate, chargements differes (v371)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const sw = read('sw.js');
  const srv = read('server.js');
  assert.ok(!html.includes('unpkg.com'), 'plus aucun appel exterieur bloquant pour Leaflet');
  assert.ok(html.includes('js/leaflet.js?v=596'));
  assert.ok(html.includes('css/leaflet.css?v=596'));
  assert.ok(sw.includes('zely-cache-v596'));
  assert.ok(sw.includes('update-check='));
  assert.ok(sw.includes('const cached=await caches.match'));
  assert.ok(srv.includes('zlib.gzip(data'));
  assert.ok(srv.includes('max-age=31536000, immutable'));
  assert.ok(srv.includes("req.headers['if-none-match']===etag"));
  assert.ok(js.includes('loadFamily(); loadPlacesServer(); // v371'));
  assert.ok(js.includes('setTimeout(()=>{ try{ loadInvitesServer(); }'));
  assert.ok(html.includes('js/app.js?v=596'));
  assert.ok(sw.includes('v461 (v596)'));
});

test('Ma famille : liste simple avec distance, batterie et croix de fermeture (v418)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('<h2>Ma famille</h2>'));
  assert.ok(html.includes('class="fam-head"'));
  assert.ok(html.includes('class="fam-count" id="membersViewCount"'));
  assert.ok(html.includes('id="btnFamilleClose"'));
  assert.ok(js.includes("row.className='fam-row'+(state.selected===m.id?' selected':'')"));
  assert.ok(js.includes("fmtDist(haversine(m.pos,youPos))+' de vous'"));
  assert.ok(js.includes('<div class="fam-av m-avatar"'));
  assert.ok(js.includes("$('#btnFamilleClose').onclick=()=>{ switchView('accueil',{clean:true}); };"));
  assert.ok(js.includes("openMemberEditForMember(m); },650)"));
  assert.ok(design.includes('html body #membersViewList .fam-row{'));
  assert.ok(design.includes('html body #app #panel:has(.view.active[data-view="membres"]) #btnFamilleClose{'));
  assert.ok(design.includes('html body #membersViewList .fam-bar i{display:block!important;height:100%!important;border-radius:99px!important;background:#25D366!important}'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('langage visuel etendu a Lieux, Alertes, Messages et Trajets (v373)', () => {
  const css = read('css/simple.css');
  const html = read('index.html');
  assert.ok(css.includes('.view[data-view="lieux"],html body #app #panel .view[data-view="alertes"]'));
  assert.ok(css.includes('.view[data-view="historique"]{background:rgba(255,255,255,.55)!important'));
  assert.ok(css.includes('html body .place-card{border:1px solid #E3EAFB!important; border-radius:18px!important'));
  assert.ok(css.includes('html body .alert-item{border:1px solid #E3EAFB!important; border-radius:18px!important'));
  assert.ok(css.includes('.view[data-view="messages"] .conv-row{border:1px solid #E3EAFB!important'));
  assert.ok(css.includes('.hist-day.active,html body #app #panel .hist-days button.active{background:#2448D8!important'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('Reglages : Se deconnecter seul, Localisation et Notifications en interrupteurs directs (v374)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const home = html.match(/id="setPageHome"[\s\S]*?id="setPageFamily"/)[0];
  // Compte remplace par le seul bouton Se déconnecter : plus de ligne Compte dans la page principale
  assert.ok(home.includes('id="btnLogout"'));
  assert.ok(!home.includes('data-setpage="account"'));
  assert.ok(!home.includes('<strong>Compte</strong><span id="accountInfo">'));
  // Localisation + Notifications : interrupteur direct sur la ligne, sans fleche (v380 : fleches retirees)
  assert.ok(!home.includes('zchev-btn'));
  assert.ok(home.includes('id="zNotifToggle"'));
  assert.ok(home.includes('id="zGeoToggle"'));
  // les interrupteurs coupent vraiment : GPS arrete et persiste, push desabonne local + serveur
  assert.ok(js.includes("localStorage.setItem('zely_geo_off','1')"));
  assert.ok(js.includes('function stopRealGeoWatch()'));
  assert.ok(js.includes('navigator.geolocation.clearWatch(geoWatchId)'));
  assert.ok(js.includes('if(geoUserOff()) return; // localisation désactivée'));
  assert.ok(js.includes("localStorage.setItem('zely_push_off','1')"));
  assert.ok(js.includes('async function unsubscribePush()'));
  assert.ok(js.includes("apiFetch('/api/push/unsubscribe','POST',{endpoint:sub.endpoint})"));
  assert.ok(js.includes("notif.checked=('Notification' in window)&&Notification.permission==='granted'&&!pushUserOff()"));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('Reglages accueil epure : Ma famille, Batterie et Avance retires, le reste garde (v375)', () => {
  const html = read('index.html');
  const home = html.match(/id="setPageHome"[\s\S]*?id="setPageFamily"/)[0];
  // retirees de la page principale des Reglages
  for (const gone of ['zcard-family', 'Renommer ma famille', 'id="zBatterySub"', 'data-setpage="batt"', 'data-setpage="advanced"', 'Options techniques', 'Batterie de mon téléphone']) {
    assert.ok(!home.includes(gone), gone + ' absent de setPageHome');
  }
  // gardees : Alertes, interrupteurs directs, Se deconnecter seul, Confidentialite
  for (const kept of ['Configurer alertes', 'id="zNotifToggle"', 'id="zGeoToggle"', 'id="btnLogout"', 'Confidentialité']) {
    assert.ok(home.includes(kept), kept + ' present dans setPageHome');
  }
  assert.ok(html.includes('js/app.js?v=596'));
});

test('bouton fermer X agrandi dans son cercle (v376)', () => {
  const html = read('index.html');
  const css = read('css/simple.css');
  assert.ok(css.includes('html body #settingsModal .zset-close{width:56px!important; height:56px!important'));
  assert.ok(css.includes('font-size:30px!important'));
  assert.ok(css.includes('html body :is(.me-close,.sheet-close,#btnCloseWindow,.icon-btn){min-width:48px!important; min-height:48px!important}'));
  assert.ok(css.includes('html body :is(.me-close,.sheet-close,#btnCloseWindow) svg{width:26px!important; height:26px!important}'));
  assert.ok(css.includes('html body #settingsModal .zset-close{transform:none!important}'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('interrupteurs bien visibles, curseur dans sa piste, plus de fleches (v378-v380)', () => {
  const html = read('index.html');
  const css = read('css/simple.css');
  // bouton on/off : piste 64x36 borduree, curseur 28px dedans (transform de l'ancien CSS annule)
  assert.ok(css.includes('html body #settingsModal .zrow .zswitch .track{'));
  assert.ok(css.includes('width:64px!important; height:36px!important'));
  assert.ok(css.includes('transform:none!important; left:4px!important'));
  assert.ok(css.includes('.zswitch input:checked + .track::after{left:32px!important; transform:none!important}'));
  assert.ok(css.includes('border:1.5px solid #8FA8F2!important'));
  assert.ok(read('sw.js').includes("url.search.includes('_u=')"));
  // plus aucune fleche dans la page principale des Reglages
  const home = html.match(/id="setPageHome"[\s\S]*?id="setPageFamily"/)[0];
  assert.ok(!home.includes('zchev-btn'));
  assert.ok(!home.includes('data-setpage="phone"'));
  assert.ok(!home.includes('data-setpage="geo"'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('tous les boutons fermer utilisent l icone circulaire bleue (v383)', () => {
  const css = read('css/simple.css');
  const html = read('index.html');
  const js = read('js/app.js');
  assert.ok(fs.existsSync(require('path').join(__dirname, '..', 'close-blue.png')), 'close-blue.png present a la racine');
  assert.ok(css.includes("background-image:url('/close-blue.png?v=596')!important"));
  assert.ok(css.includes('background-size:cover!important'));
  assert.ok(js.includes('function initCloseIcons(){'));
  assert.ok(js.includes("b.innerHTML='<img class=\"close-blue-img\" src=\"/close-blue.png?v=596\""));
  assert.ok(css.includes('.close-blue-img{width:100%!important; height:100%!important'));
  assert.ok(css.includes('button.icon-btn[data-close]'));
  assert.ok(css.includes('.q-close,.sheet-close,.me-close,.zset-close,.geo-modal-x,.welcome-x,#btnCloseWindow'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('carte claire : tuiles OSM eclaircies via /tiles-claire/, cache separe, aucun filigrane (v385)', () => {
  const js = read('js/app.js');
  const srv = read('server.js');
  const css = read('css/simple.css');
  const sw = read('sw.js');
  assert.ok(!srv.includes('basemaps.cartocdn.com'), 'CARTO abandonne (cle API requise, filigrane)');
  assert.ok(srv.includes("path.join(__dirname,'tile-cache-claire')"));
  assert.ok(srv.includes("url.pathname.startsWith('/tiles-claire/')"));
  assert.ok(js.includes("url:'/tiles-claire/{z}/{x}/{y}.png'"));
  assert.ok(!js.includes('© CARTO'));
  assert.ok(sw.includes("url.pathname.startsWith('/tiles-claire/')"));
  assert.ok(css.includes('.leaflet-tile-pane{filter:brightness(1.06) saturate(.85) contrast(1.10)!important}'));
});

test('navigation : affichage toujours zoome sur la position, jamais tout le trajet (v386)', () => {
  const js = read('js/app.js').replace(/\r\n/g, '\n');
  const html = read('index.html');
  assert.ok(js.includes('const NAV_FOLLOW_ZOOM=17;'));
  assert.ok(js.includes('function navFollow(pos){'));
  assert.ok(js.includes('map.setView(center, zoom, {animate:false})'));
  assert.ok(js.includes('navFollow(ns.lastPos);'));
  // trajet deja parcouru efface au fil de l'avancement (v386)
  assert.ok(js.includes('function navEraseTraveled(pr){'));
  assert.ok(js.includes("color:'#DCE5FF',weight:5,opacity:.75"));
  assert.ok(js.includes('const done=coords.slice(0,cut+1);'));
  assert.ok(js.includes('const rest=coords.slice(Math.max(0,cut-1));'));
  assert.ok(js.includes('navEraseTraveled(pr); // v386'));
  assert.ok(js.includes('pr.traveled-ns._eraseAt<20'));
  assert.ok(js.includes('navFollow(from); // v386'));
  assert.ok(js.includes('if(pos&&!navPointInSafe(pads,pos)) navFollow(pos);'));
  assert.ok(!js.includes('navFitOverview();') || js.includes('function navFitOverview'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('navigation depuis MA position + zero ancienne notification a l ouverture (v387 definitif)', () => {
  const js = read('js/app.js');
  const sw = read('sw.js');
  const html = read('index.html');
  // depart : on annule le vol vers la destination et on centre sur nous des l'entree
  assert.ok(js.includes('function navCancelFlight(){'));
  assert.ok(js.includes('cancelAnimationFrame(map._flyToFrame)'));
  assert.ok(js.includes('map._moving=false; map._animatingZoom=false;'));
  assert.ok(js.includes('[350,900,1600].forEach'));
  assert.ok(js.includes('map.setView(from,17,{animate:false})'));
  assert.ok(js.includes('let aheadLat=pos.lat, aheadLng=pos.lng;'));
  assert.ok(js.includes('aheadLat=ns.coords[i][0]; aheadLng=ns.coords[i][1];'));
  // push recus a l'ouverture : tout push envoye avant le demarrage de la page est ignore
  assert.ok(js.includes('if(d.ts && Number(d.ts)<APP_BOOT_AT) return;'));
  // anti-doublon persistant entre redemarrages (10 min)
  assert.ok(js.includes("localStorage.getItem('zely_sysnotif_seen')"));
  assert.ok(js.includes('now-seen[key]<600000'));
  // anti-rejeu cote Service Worker par tag (60 s)
  assert.ok(sw.includes('_zelyRecentTags'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('aucun push quand la carte est affichee, interrupteurs centres (v391)', () => {
  const js = read('js/app.js');
  const css = read('css/simple.css');
  const html = read('index.html');
  // notification systeme : jamais quand l'app est visible
  assert.ok(js.includes("if(document.visibilityState==='visible') return; // v391"));
  // v494 : un nouveau message affiche desormais banniere + toast + son + notification, meme sur la carte
  assert.ok(js.includes("try{ loadMessagesServer(lastMsgT||0,lastMsgUpd||0); }catch(e){} // v494 : toujours charger le message recu"));
  assert.ok(js.includes('if(!alreadyPushed){ // v494 : afficher banniere + toast + son + notification meme sur la carte'));
  assert.ok(js.includes("showMsgBanner(lastIncoming.name, lastIncoming.text, chatKey);"));
  assert.ok(js.includes("toast('Nouveau message', lastIncoming.name"));
  // interrupteurs centres verticalement avec marge a droite, jamais coupes
  assert.ok(css.includes('html body #settingsModal .zrow{align-items:center!important}'));
  assert.ok(css.includes('html body #settingsModal .zrow .zswitch{align-self:center!important; margin-left:auto!important; margin-right:14px!important}'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('le X des Reglages n est plus masque par la boussole sur telephone (v392)', () => {
  const css = read('css/simple.css');
  const html = read('index.html');
  assert.ok(css.includes('html body .modal{z-index:1600!important}'));
  assert.ok(css.includes('html body:has(.modal:not(.hidden)) #mapCompass'));
  assert.ok(css.includes('.leaflet-control-zoom{display:none!important}'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('Reglages : barre de navigation retiree, fleches retour visibles (v395)', () => {
  const html = read('index.html');
  const css = read('css/simple.css');
  const js = read('js/app.js');
  assert.ok(css.includes('html body #settingsModal .zset-nav{display:none!important}'));
  assert.ok(html.includes('id="zBackBtn"'));
  assert.ok(html.includes('aria-label="Retour au menu précédent"'));
  assert.ok(css.includes('html body #settingsModal .zset-back{'));
  assert.ok(css.includes("content:'←'!important"));
  assert.ok(js.includes("zb.onclick=()=>{ const ap=modal.querySelector('.zset-page:not(.hidden)');"), 'fleche retour contextuelle');
  assert.ok(html.includes('js/app.js?v=596'));
});

test('fleches retour epaissies de 30% et bouton du haut = retour au lieu de l engrenage (v396)', () => {
  const html = read('index.html');
  const css = read('css/simple.css');
  const js = read('js/app.js');
  // trait des fleches +30 % : 26px -> 34px en weight 900, et SVG du haut en stroke 3.6 (2.8 x 1.3)
  assert.ok(css.includes('html body #settingsModal .zset-back svg{width:30px!important; height:30px!important'));
  assert.ok(html.includes('id="zBackBtn" aria-label="Retour au menu précédent"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6"'));
  assert.ok(css.includes('html body #settingsModal .zback::before{font-size:38px!important}'));
  assert.ok(html.includes('id="btnHeaderSettings" title="Retour au menu précédent"'));
  assert.ok(html.includes('stroke-width="3.6"'));
  assert.ok(!html.includes('id="btnHeaderSettings" title="Réglages"'));
  assert.ok(js.includes("$('#btnHeaderSettings').onclick=") && js.includes('goBackToPreviousMenu'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('fleche du haut : retour au menu precedent avec memoire, pas quitter vers la carte (v398)', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  assert.ok(js.includes('function goBackToPreviousMenu(){'));
  assert.ok(js.includes('let _viewHistory=[], _viewFromPlus=false;'));
  assert.ok(js.includes("if(_viewFromPlus){ _viewFromPlus=false; switchView('accueil',{skipHistory:true,clean:true}); openModal('moreSheet'); return; }"));
  assert.ok(js.includes('switchView(b.dataset.moreNav,{fromPlus:true})'));
  assert.ok(js.includes('function switchView(name, opts){'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('design.css du zip charge apres les autres styles, logique inchangee (v399)', () => {
  const html = read('index.html');
  const css = read('css/simple.css');
  const design = read('css/design.css');
  assert.ok(design.includes('.view[data-view="accueil"] .quick-actions{display:none!important}'));
  assert.ok(design.includes('html body #settingsModal .zset-head{padding-left:78px!important}'));
  assert.ok(design.includes('html body #app #avatarRail#avatarRail{display:flex!important; flex-direction:column!important; position:fixed!important; right:12px!important'));
  assert.ok(design.includes("content:'←'!important; font-size:34px!important"));
  assert.ok(fs.existsSync(require('path').join(__dirname, '..', 'css', 'design.css')));
  assert.ok(html.includes('<link rel="stylesheet" href="css/design.css?v=596">'));
  assert.ok(html.indexOf('css/simple.css') < html.indexOf('css/design.css'), 'design.css charge apres simple.css');
  assert.ok(css.includes('zely-cache-v596') === false); // simple.css ne porte pas le cache SW (verifie ailleurs)
  assert.ok(html.includes('js/app.js?v=596'));
});

test('bouton Carte : masque le panneau-liste, carte plein ecran, visages a droite conserves (v404)', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  const html = read('index.html');
  assert.ok(js.includes("document.body.classList.toggle('map-clean', !!(opts&&opts.clean&&name==='accueil'))"));
  assert.ok(js.includes("b.dataset.nav==='accueil'?{clean:true}:undefined"));
  assert.ok(design.includes('html body.map-clean #app #panel#panel#panel #views{display:none!important}'));
  assert.ok(design.includes('html body.map-clean #app.map-full #mapwrap{bottom:84px!important}'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('boutons d action en vert et bouton fermer parfaitement rond (v405)', () => {
  const design = read('css/design.css');
  const html = read('index.html');
  assert.ok(design.includes('html body #quickMember .q-actions #quickCall,html body #quickMember .q-actions #quickMsg'));
  assert.ok(design.includes('html body .close-blue-img{position:absolute!important; inset:0!important'));
  assert.ok(design.includes('background:#008069!important; background-image:none!important; border:2px solid #008069!important'));
  assert.ok(design.includes('aspect-ratio:1/1!important; border-radius:50%!important'));
  assert.ok(design.includes('html body .close-blue-img{width:100%!important; height:100%!important'));
  assert.ok(design.includes("content:'\\00D7'!important; font-size:32px!important; font-weight:900!important; color:#008069!important"));
  assert.ok(design.includes('html body .close-blue-img{display:none!important}'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('demarrage par defaut en mode Carte, fenetre Plus collee au menu, adresse courte quartier+ville (v409-v410)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('<body class="map-clean">'));
  assert.ok(design.includes('html body #moreSheet .modal-card.more-card{width:min(352px,calc(100vw - 88px))!important'));
  assert.ok(design.includes('html body #moreSheet{display:flex!important; flex-direction:column!important; justify-content:flex-end!important'));
  assert.ok(design.includes('html body #moreSheet{padding:0 0 0 88px!important}'));
  assert.ok(design.includes('html body #moreSheet .modal-card.more-card{height:100%!important; max-height:100%!important; margin:0!important}'));
  assert.ok(js.includes("picked[0]=head"));
  assert.ok(js.includes("const head=picked[0].split('-')[0].trim();"));
  assert.ok(js.includes("(Date.now()-prevT)<60000"));
  assert.ok(design.includes('html body #moreSheet#moreSheet#moreSheet .modal-card.more-card{') || design.includes('html body #moreSheet#moreSheet#moreSheet .modal-card.more-card{\n    border:0!important; border-radius:0 28px 28px 0!important'));
  assert.ok(design.includes('border:0!important; border-radius:0 28px 28px 0!important; box-shadow:0 0 40px rgba(20,32,74,.18)!important'));
  assert.ok(design.includes('html body #moreSheet#moreSheet#moreSheet .more-head .icon-btn{'));
  assert.ok(design.includes('border:3px solid #008069!important; color:#008069!important'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('mise a jour immediate : page en reseau d abord, verification chaque minute et au focus (v415)', () => {
  const sw = read('sw.js');
  const js = read('js/app.js');
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('const freshNow=await Promise.race([net,new Promise(res=>setTimeout(()=>res(null),1200))]);'));
  assert.ok(sw.includes('if(cached){ net.catch(()=>{}); return cached; }'));
  assert.ok(js.includes('setInterval(zelyCheckUpdate, 60*1000); // v415'));
  assert.ok(js.includes("window.addEventListener('focus',()=>{ zelyCheckUpdate(); }); // v415"));
});

test('fermeture garantie des fenetres et sw.js jamais fige en cache (v416)', () => {
  const js = read('js/app.js');
  const srv = read('server.js');
  const html = read('index.html');
  assert.ok(js.includes('/* v416 : fermeture des fenetres garantie'));
  assert.ok(js.includes("var c=t.closest('[data-close]');"));
  assert.ok(js.includes("if(e.key==='Escape')"));
  assert.ok(js.includes("navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'})"));
  assert.ok(srv.includes("const cc=(p==='/sw.js')?'no-cache'"));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('fenetre Plus masquee = display none (v417, corrige le blocage)', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('html body #moreSheet#moreSheet.hidden,html body #moreSheet#moreSheet#moreSheet.hidden{display:none!important}'));
  assert.ok(design.includes('html body .modal.modal.hidden{display:none!important}'));
});

test('Lieux compacts sur une seule ligne (v419)', () => {
  const design = read('css/design.css');
  const html = read('index.html');
  assert.ok(design.includes('html body #placeList .place-card{display:flex!important;align-items:center!important;gap:6px!important'));
  assert.ok(design.includes('html body #placeList .place-card h4{flex:1 1 auto!important;min-width:0!important;margin:0!important;font-size:17px!important'));
  assert.ok(design.includes('white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important'));
  assert.ok(design.includes('html body #placeList .place-card .place-nav-btn{width:auto!important;min-height:38px!important;height:38px!important'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('Lieux nom entier visible (Naviguer en icone) et carte qui reste sur la position choisie (v420)', () => {
  const design = read('css/design.css');
  const js = read('js/app.js');
  assert.ok(design.includes('html body #placeList .place-card .place-nav-btn{width:36px!important;min-width:36px!important;height:36px!important'));
  assert.ok(design.includes('html body #placeList .place-card .place-nav-btn span{display:none!important}'));
  assert.ok(design.includes('html body #placeList .place-card .switch{width:42px!important;height:24px!important'));
  assert.ok(js.includes('title="${escHtml(p.name)}"'));
  assert.ok(js.includes("const ZELY_MAP_VIEW_KEY='zely_map_view';"));
  assert.ok(js.includes("if(zelyHasSavedMapView()) return; // v420 : ne pas ecraser la position choisie par l'utilisateur"));
  assert.ok(js.includes("if(!silent && !(typeof navState!=='undefined'&&navState&&navState.active)) map.flyTo"));
  assert.ok(design.includes('html body #placeList .place-card .place-nav-btn svg{color:#FFFFFF!important;fill:#FFFFFF!important;display:block!important;width:18px!important;height:18px!important}'));
  assert.ok(design.includes('html body #placeList .place-card .place-edit{height:32px!important;min-height:0!important;max-height:32px!important'));
});

test('un seul lieu par endroit (<= 60 m) cote client et serveur + boutons Lieux reduits de 15% (v422)', () => {
  const js = read('js/app.js');
  const srv = read('server.js');
  const design = read('css/design.css');
  const html = read('index.html');
  assert.ok(js.includes("haversine({lat:+p.lat,lng:+p.lng},{lat:+cl.keep.lat,lng:+cl.keep.lng})<=60"));
  assert.ok(js.includes('p.memberIds=[...new Set([...p.memberIds,...cl.members])]'));
  assert.ok(srv.includes('const near=clusters.find(cl=>haversineSrv(cl.keep,p)<=60);'));
  assert.ok(srv.includes('p.memberIds=[...new Set([...p.memberIds,...cl.members])]; } return p; });'));
  assert.ok(design.includes('html body #placeList .place-card .switch{width:36px!important;height:20px!important;min-width:36px!important;flex:0 0 36px!important}'));
  assert.ok(design.includes('html body #placeList .place-card .place-nav-btn{width:30px!important;min-width:30px!important;height:30px!important;min-height:30px!important;max-height:30px!important;flex:0 0 30px!important;border-radius:50%!important}'));
  assert.ok(design.includes('html body #placeList .place-card .place-nav-btn svg{width:15px!important;height:15px!important}'));
  assert.ok(html.includes('js/app.js?v=596'));
});

test('fenetre Evenement : X du haut retire et createur mis en valeur (v423)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const srv = read('server.js');
  const design = read('css/design.css');
  const agModal = html.match(/id="agendaEventModal"[\s\S]*?id="memberEditModal"/)[0];
  assert.ok(!agModal.includes('class="me-close"'), 'plus de croix en haut de la fenetre Evenement');
  assert.equal((agModal.match(/data-close="agendaEventModal"/g) || []).length, 1, 'seul le bouton Fermer du bas ferme la fenetre');
  assert.ok(js.includes('function agCreatorInfo(ev){'));
  assert.ok(js.includes('<span class="ag-creator-av" style="--c:'));
  assert.ok(js.includes("Créé par <strong>"));
  assert.ok(srv.includes("const m=(DB.messages||[]).find(x=>x.accountId===id&&x.name); return m?m.name:'Membre';"));
  assert.ok(design.includes('html body #agendaEventModal .ag-modal-head .me-close{display:none!important}'));
  assert.ok(design.includes('html body #agendaEventModal .ag-modal-by .ag-creator-av{'));
});

test('createur evenement allege + date et heure de creation (v425)', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(js.includes('function agEventCreatedLabel(ev){'));
  assert.ok(js.includes("return dd+'/'+mm+'/'+yy+' à '+hh+':'+mi;"));
  assert.ok(js.includes('class="ag-creator-date"'));
  assert.ok(design.includes('html body #agendaEventModal .ag-modal-by .ag-creator-date{'));
  assert.ok(design.includes('html body #agendaEventModal .ag-modal-by{display:inline-flex!important;align-items:center!important;gap:7px!important;margin-top:4px!important;padding:0!important;border-radius:0!important;background:transparent!important;border:0!important'));
});


test('agenda v426-428 : grille equilibree, theme vert et point cliquable avec initial du createur', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(js.includes('class="ag-chip-dot"'), 'pastille createur cliquable dans les evenements');
  assert.ok(js.includes("const init=ev.virtual?'★':((ci&&ci.initial)||'?');"), 'initiale du createur dans la pastille');
  assert.ok(!js.includes('class="ag-chip-by"'), 'plus de nom de createur en texte dans la case');
  assert.ok(design.includes('grid-template-columns:repeat(7,minmax(0,1fr))!important'), '7 colonnes egales sans debordement');
  assert.ok(design.includes('html body #app .view[data-view="agenda"] .ag-chip-dot{'), 'style de la pastille');
  assert.ok(design.includes('html body #app .view[data-view="agenda"] .ag-chip{width:14px!important;height:14px!important'), 'pastilles compactes 2 par ligne');
  assert.ok(design.includes('html body #agendaEventModal .ag-modal-head{background:linear-gradient(135deg,#008069,#006B58)!important}'), 'fenetre Evenement au theme vert');
});

test('agenda v429 : dates passees en consultation seulement, pas de creation dans le passe', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const srv = read('server.js');
  const design = read('css/design.css');
  assert.ok(html.includes('id="agDayInfoModal"'), 'fenetre information du jour');
  assert.ok(js.includes('function openAgendaDayInfo(dateKey){'));
  assert.ok(js.includes("if(c.dataset.date<agTodayKey()) openAgendaDayInfo(c.dataset.date);"), 'date passee -> info seulement');
  assert.ok(js.includes("if(!state.agEditingId && date<agTodayKey()) return showErr('Impossible de créer un événement à une date passée. Choisissez aujourd’hui ou une date à venir.');"));
  assert.ok(js.includes("const pastEvent=!!ev && String(ev.date||'')<agTodayKey();"));
  assert.ok(srv.includes("if(date<todayMa) return json(res,400,{error:'Impossible de créer un événement à une date passée.'});"));
  assert.ok(design.includes('html body #agDayInfoModal .ag-dayinfo-item{'));
});

test('agenda v432 : formulaire Evenement clair, champs blancs et actions propres sur mobile', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v432 : Formulaire Evenement'), 'bloc v432 present');
  assert.ok(design.includes('html body #agendaEventModal #agEventTitle.field,'), 'champ titre blanc par defaut');
  assert.ok(/html body #agendaEventModal #agEventReminder\.field\{[^}]*background:#FFFFFF!important[^}]*color:#111B21!important/s.test(design), 'champs blancs et texte fonce');
  assert.ok(/html body #agendaEventModal #agEventReminder\.field\{[^}]*border:1\.5px solid #D5E2DC!important[^}]*min-height:48px!important/s.test(design), 'bordure fine visible et hauteur 48 px');
  assert.ok(design.includes('html body #agendaEventModal .ag-vis-member .ag-vis-av.m-avatar{'), 'vignettes membres compactes');
  assert.ok(design.includes('accent-color:#008069!important'), 'cases a cocher vertes');
  assert.ok(design.includes('html body #agendaEventModal .ag-modal-actions{display:grid!important;grid-template-columns:1fr 1fr!important'), 'actions en grille 2 colonnes');
  assert.ok(design.includes('html body #agendaEventModal #btnAgendaDelete.ag-del{order:3!important;grid-column:1/-1!important}'), 'supprimer sur sa propre ligne');
  assert.ok(design.includes('html body #agendaEventModal #btnAgendaDelete.ag-del.hidden,'), 'boutons masques (creation / lecture seule) restent caches');
});

test('v433 : tous les formulaires - champs blancs, bordures fines, accents verts (plus de bleu ni de sombre)', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v433 : Toutes les fenetres'), 'bloc v433 present');
  assert.ok(design.includes(':root body :is(.field,#chatInput,.circle-select,.am-prefix-sel,.search-box,input[type="text"]'), 'regle globale des champs');
  assert.ok(/:root body :is\(\.field[^}]*background:#FFFFFF!important[^}]*color:#111B21!important[^}]*border:1\.5px solid #D5E2DC!important/s.test(design), 'champs blancs bordure fine');
  assert.ok(/:root body :is\(\.field[^}]*:focus\{[^}]*border-color:#008069!important/s.test(design), 'focus vert');
  assert.ok(design.includes('html body .field-label,html body .modal .field-label'), 'libelles harmonises');
  assert.ok(design.includes('html body #settingsModal .zset-back{background:#FFFFFF!important'), 'fleche retour Reglages verte');
  assert.ok(design.includes('html body .place-type.active{background:#008069!important'), 'type de lieu selectionne en vert');
  assert.ok(design.includes('html body #chatView .chat-form input,html body #chatForm #chatInput{background:#FFFFFF!important'), 'champ de discussion blanc');
  assert.ok(design.includes('#app #panel .view[data-view="historique"] .badge-sim{background:#E7FCE3!important'), 'badge Trajets vert');
  assert.ok(design.includes('html body #newCodeModal .prov-box,html body #addMemberModal .prov-box,html body .modal .prov-box{background:#F7FAF9!important'), 'boite code provisoire claire');
  assert.ok(design.includes('html body .pm-locate,html body #placeMembersModal .pm-locate{background:#FFFFFF!important'), 'bouton Localiser blanc/vert');
  assert.ok(design.includes('html body #memberEditModal .bd-banner-mini{display:none!important}'), 'ancienne banniere anniversaire retiree');
});

test('v434 : menu Plus repense - cartes claires, icones fines vertes, sous-titres, chevrons', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  const sheet = html.match(/<div class="modal hidden" id="moreSheet">[\s\S]*?<div class="modal hidden" id="placeMembersModal">/)[0];
  assert.ok(sheet.includes('class="more-head-txt"'), 'en-tete avec sous-titre');
  assert.ok(sheet.includes('data-more-nav="lieux"') && sheet.includes('data-more-nav="agenda"') && sheet.includes('data-more-nav="historique"') && sheet.includes('data-more-nav="messages"') && sheet.includes('id="moreSettings"'), 'les 5 entrees restent presentes');
  assert.ok(sheet.includes('more-txt') && sheet.includes('<b>Lieux</b>') && sheet.includes('more-arrow'), 'lignes avec titre, sous-titre et chevron');
  assert.ok(!/more-ic">[^<]*[\u{1F300}-\u{1FAFF}]/u.test(sheet), 'plus d emoji dans les icones du menu');
  assert.ok(design.includes('v434 : menu Plus repense'), 'bloc v434 present');
  assert.ok(design.includes('html body #moreSheet#moreSheet#moreSheet .more-list button{'), 'nouvelles cartes du menu');
  assert.ok(design.includes('html body #moreSheet#moreSheet#moreSheet .more-ic svg{width:25px!important'), 'icones fines dimensionnees');
});

test('v435 : plus aucun emoji dans l interface, icones fines SVG partout', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  const emoji = /[\u{1F000}-\u{1FAFF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}\u{2139}]/u;
  const typoOk = '✓⚑★✕';
  const symboles = s => [...s].filter(c => { const p = c.codePointAt(0); return p >= 0x2600 && p <= 0x27BF && !typoOk.includes(c); });
  assert.ok(!emoji.test(html) && symboles(html).length === 0, 'index.html sans emoji brut');
  assert.ok(!emoji.test(js) && symboles(js).length === 0, 'app.js sans emoji brut');
  assert.ok(html.includes('class="ui-sprite"') && html.includes('id="zi-pin"') && html.includes('id="zi-heart"'), 'sprite SVG present');
  assert.ok(js.includes('function uiIcon(name, cls)') && js.includes('function reactionIcon(v)'), 'helpers d icones');
  assert.ok(html.includes('<use href="#zi-compass"></use></svg> Itinéraire'), 'bouton Itineraire en icone fine');
  assert.ok(html.includes('data-react="Merci"') && html.includes('data-react="Bien reçu"') && html.includes('data-react="D’accord"'), 'reponses rapides en texte');
  assert.ok(html.includes('data-emoji="&#10084;&#65039;"') && html.includes('data-emoji="&#128591;"'), 'valeurs de reaction compatibles serveur, sans emoji brut');
  assert.ok(html.includes('<span>Réponses rapides</span>'), 'libelle des reactions remplace');
  assert.ok(html.includes('Alertes</h2>') && !html.includes('id="btnToday"') && html.includes('id="btnClearAlerts"'), 'entete Alertes sans bouton Aujourd hui');
  assert.ok(design.includes('v435 : fin des emojis'), 'bloc v435 present');
});

test('v435 : croix fermer parfaitement centree, fiche membre lisible, Famille sans bleu', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes("background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23008069'"), 'croix dessinee en SVG centre');
  assert.ok(design.includes('background-position:center center!important;background-size:19px 19px!important'), 'croix centree par background-position');
  assert.ok(design.includes('html body #memberSheet .sheet-close,html body #quickMember button.q-close{position:absolute!important;top:14px!important;right:14px!important;z-index:40!important}'), 'croix fiche membre en haut a droite');
  assert.ok(design.includes('html body #moreSheet#moreSheet#moreSheet .more-head .icon-btn{'), 'croix du menu Plus reprise');
  assert.ok(design.includes('.close-blue-img{display:none!important}'), 'ancienne image de croix masquee');
  assert.ok(design.includes('html body #memberSheet .sheet-grid{display:grid!important;grid-template-columns:1fr 1fr!important'), 'grille fiche lisible');
  assert.ok(design.includes('html body #memberSheet .sheet-battery b{font-size:14px!important'), 'badge batterie lisible');
  assert.ok(design.includes('top:calc(env(safe-area-inset-top, 0px) + 66px)!important'), 'fiche mobile sous la barre du haut');
  assert.ok(design.includes('max-height:calc(100% - env(safe-area-inset-top, 0px) - 82px)!important;overflow-y:auto!important'), 'fiche mobile jamais coupee');
  assert.ok(js.includes("$('#sheetName').textContent=(m.name||m.fn||'Membre');"), 'fiche membre : nom seul, sans lien de parente');
  assert.ok(js.includes("$('#sheetStatus').textContent=areaText(m);"), 'statut remplace par quartier et ville');
  assert.ok(js.includes("avBatt.textContent=na?'n.d.':m.battery+'%';"), 'batterie sur la photo');
  assert.ok(js.includes("uiIcon(deviceIconName(m.device))+'<span>'") === false, 'plus de ligne appareil dans la fiche');
  assert.ok(design.includes('html body .view[data-view="membres"] .fam-dot{display:none!important}'), 'point bleu Famille masque');
  assert.ok(design.includes('html body #membersViewList .fam-row.selected{background:#F1F8F4!important}'), 'selection Famille verte');
  assert.ok(design.includes('html body #app #panel .section-title::before{display:none!important;content:none!important}'), 'points decoratifs bleus retires');
  assert.ok(design.includes('-webkit-line-clamp:2!important'), 'sous-titre Famille sur deux lignes');
});

test('v436 : fiche membre simple - quartier/ville, Ecrire/Appeler/Naviguer, batterie sur la photo, texte non gras', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  const sheet = html.match(/<!-- Fiche membre -->[\s\S]*?<div id="toasts">/)[0];
  assert.ok(js.includes('function areaText(m){') && js.includes('function statusText(m){ return areaText(m); }'), 'statut = quartier + ville');
  assert.ok(!js.includes('GPS en direct'), 'plus de texte GPS en direct dans app.js');
  assert.ok(!js.includes('précision ±'), 'plus de precision technique dans app.js');
  assert.ok(js.includes("if(m.real && m.realAddr) return shortArea(m.realAddr);"), 'quartier + ville depuis l adresse courte');
  assert.ok(js.includes("$('#sheetStatus').textContent=areaText(m);"), 'fiche membre sans detail technique');
  assert.ok(js.includes("const subTxt=areaText(m);"), 'liste Famille sans detail technique');
  assert.ok(!sheet.includes('sheetUpdated') && !sheet.includes('Dernière maj') && !sheet.includes('sheetAddr') && !sheet.includes('sheet-battery'), 'cases maj, lieu et batterie retirees');
  assert.ok(sheet.includes('id="sheetAvBatt"'), 'pourcentage batterie sur la photo');
  assert.ok(sheet.includes('id="sheetInfo"') && !sheet.includes('id="sheetEdit"'), 'bouton info present, stylo retire de la fiche');
  assert.ok(!sheet.includes('sheetHist') && !sheet.includes('sheetDevice') && !sheet.includes('Trajet'), 'boutons Trajet et Appareil retires');
  assert.ok(sheet.indexOf('id="sheetMsg"') < sheet.indexOf('id="sheetCall"') && sheet.indexOf('id="sheetCall"') < sheet.indexOf('id="sheetDir"'), 'ordre Ecrire, Appeler, Naviguer');
  assert.ok(sheet.includes('>Écrire</button>') && sheet.includes('>Appeler</button>') && sheet.includes('>Naviguer</button>'), 'libelles des actions');
  assert.ok(js.includes('class="fam-edit"') && js.includes("famEd.onclick=e=>{ e.stopPropagation(); openMemberEditForMember(m); };") && !js.includes("$('#sheetEdit')"), 'le stylo est dans la ligne Famille, plus dans la fiche');
  assert.ok(js.includes("$('#sheetInfo').onclick=()=>{") && !js.includes("$('#sheetHist').onclick"), 'bouton i affiche l appareil');
  assert.ok(design.includes('v436 : fiche membre simplifiee'), 'bloc v436 present');
  assert.ok(design.includes('grid-template-columns:repeat(3,minmax(0,1fr))!important'), 'grille fiche a 3 cases');
  assert.ok(design.includes('html body #memberSheet .sheet-av-batt{') && design.includes('html body #memberSheet .sheet-av-batt.low{background:#C81E1E!important}'), 'petite batterie sur la photo');
  assert.ok(design.includes('html body #memberSheet .sheet-actions #sheetDir{order:3!important;grid-column:1 / -1!important'), 'Naviguer en pleine largeur');
  assert.ok(design.includes('html body #membersViewList .fam-name{font-weight:400!important'), 'nom de famille non gras');
  assert.ok(design.includes('html body #app #panel#panel#panel #memberList .m-name{font-weight:400!important}'), 'noms de la liste accueil non gras');
  assert.ok(design.includes('html body #membersViewList .fam-sub{color:#5B6B6B!important;font-weight:400!important}'), 'sous-titre non gras');
});

test('v436 : plus de carte noire dans Alertes et plus de pastille Notifications ON', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(!html.includes('notifStateChip') && !js.includes('notifStateChip'), 'pastille Notifications ON retiree');
  assert.ok(design.includes('html body #notifStateChip{display:none!important}'), 'securite CSS pastille masquee');
  assert.ok(design.includes('html body #alertList .alert-item,html body #alertList .alert-item.alert-open,html body #alertList .alert-item:focus,html body #alertList .alert-item:active{'), 'cartes alertes claires');
  assert.ok(design.includes('background:#FFFFFF!important;background-image:none!important;color:#111B21!important;border:1px solid #E4EBE7!important'), 'fond blanc force sur les alertes');
  assert.ok(design.includes('html body #alertList .alert-item:hover{background:#F7FAF9!important;background-image:none!important'), 'survol clair, jamais sombre');
  assert.ok(design.includes('html body #alertList .alert-item strong{color:#111B21!important'), 'titres d alertes lisibles');
});

test('v437 : fenetre Modifier un membre refaite, professionnelle et responsive + valeurs de fiche non grasses', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  const modal = html.match(/<div class="modal hidden" id="memberEditModal">[\s\S]*?<!-- Fenetre de bienvenue/)[0];
  assert.ok(modal.includes('class="me-scroll"') && modal.includes('class="me-panel me-info-panel"'), 'contenu organise en cartes dans une zone defilante');
  assert.ok(modal.includes('<h3>Modifier un membre</h3>') && modal.includes('<span class="me-for">') && modal.includes('id="meTitleFor"'), 'titre et nom du membre bien separes');
  assert.ok(modal.includes('class="sheet-close me-close" data-close="memberEditModal"'), 'croix dans l en-tete');
  assert.ok(modal.includes('class="me-panel-title">Informations du membre</div>') && modal.includes('class="me-panel-title">Coordonnées</div>'), 'sections claires');
  assert.ok(modal.includes('class="me-label">Prénom</span>') && modal.includes('class="me-label">Nom <em>facultatif</em></span>'), 'champs prenom et nomsepares');
  assert.ok(modal.includes('class="ghost-btn me-cancel" type="button" data-close="memberEditModal">Annuler</button>') && modal.includes('id="btnSaveMemberEdit"'), 'pied de fenetre avec Annuler et Enregistrer');
  assert.ok(!modal.includes('<img class="bd-banner-mini"'), 'ancienne banniere anniversaire retiree du formulaire');
  assert.ok(js.includes("prev.innerHTML = photo ? `<img src=\"${photo}\" alt=\"\">` : uiIcon('contact');"), 'photo de remplacement propre');
  assert.ok(design.includes('v437 : fenetre « Modifier un membre » refaite'), 'bloc v437 present');
  assert.ok(design.includes('max-height:90dvh!important') && design.includes('display:flex!important;flex-direction:column!important;padding:0!important'), 'fenetre en colonne avec hauteur maitrisée');
  assert.ok(design.includes('align-self:center!important;transform:none!important;'), 'croix centree verticalement dans l en-tete');
  assert.ok(design.includes('html body #memberEditModal .me-scroll{') && design.includes('overflow-y:auto!important'), 'contenu defilable');
  assert.ok(design.includes('html body #memberEditModal .field{') && design.includes('min-height:46px!important'), 'champs blancs hauts et lisibles');
  assert.ok(design.includes('html body #memberEditModal .vis-cards .member-check input{position:static!important;opacity:1!important'), 'cases de visibilite visibles et claires');
  assert.ok(design.includes('html body #memberEditModal#memberEditModal .hidden{display:none!important}'), 'blocs non concernes bien masques');
  assert.ok(design.includes('html body #memberEditModal #btnSaveMemberEdit{') && design.includes('background:#008069!important'), 'bouton Enregistrer vert');
  assert.ok(design.includes('@media (max-width:640px){') && design.includes('#memberEditModal .me-actions{flex-wrap:wrap!important'), 'actions adaptees au telephone');
  assert.ok(design.includes('html body #memberSheet .sheet-grid strong{font-weight:400!important}'), 'valeurs de la fiche non grasses');
});

test('v438 : fiche rapide a droite de l ecran sans masquer le membre', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v438 : fiche rapide ancree a droite, sans masquer le membre'), 'bloc v438 present');
  assert.ok(design.includes('html body #quickMember{\n    left:auto!important;right:80px!important;bottom:24px!important;top:auto!important;transform:none!important;'), 'fiche rapide ancree a droite sur ordinateur');
  assert.ok(design.includes('width:320px!important') && design.includes('border-radius:20px!important'), 'largeur raisonnable pour ne pas couvrir la carte');
  assert.ok(js.includes("const dockRight=(window.innerWidth>=900 && cr.width<=345);"), 'detection du mode bureau');
  assert.ok(js.includes("dx=Math.max(80, Math.min(size.x-100, cardLeft-120));"), 'membre place a gauche de la fiche rapide');
  assert.ok(js.includes("dy=Math.max(80, Math.min(size.y-80, cardTop-80));"), 'sur telephone, membre place au-dessus de la fiche');
  assert.ok(js.includes("const target=map.unproject(pt.add([sx,sy]), zoom);") && js.includes("map.flyTo(target, zoom, {duration:.7});"), 'carte recentree sur le membre visible');
  assert.ok(js.includes("switchView('accueil',{clean:true}); }catch(e){}") && js.includes("// Clic sur la photo/ligne d'un membre : fermer le panneau (carte plein ecran)"), 'le panneau se masque quand on clique un membre');
  assert.ok(js.includes("return near?('Près de '+near.name):'Localisation indisponible';"), 'jamais de libelle Position GPS');
  assert.ok(js.includes("$('#quickStatus').textContent=areaText(m);"), 'fiche rapide : quartier et ville');
  assert.ok(!js.includes("'Position GPS'"), 'plus de libelle Position GPS');
  assert.ok(js.includes("qAddrEl.innerHTML='<span class=\"q-weather\" id=\"qWeather\" hidden></span>';"), 'plus de doublon d adresse dans la fiche rapide');
});

test('v439 : bulles de notification centrees en haut de la fenetre', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v439 : bulles de notification (toasts) centrees en haut de la fenetre'), 'bloc v439 present');
  assert.ok(design.includes('html body #toasts{\n  position:fixed!important;top:26px!important;left:50%!important;right:auto!important;bottom:auto!important;'), 'bulles fixes en haut avec marge, centre horizontal');
  assert.ok(design.includes('html body #toasts{top:calc(env(safe-area-inset-top, 0px) + 72px)!important;'), 'sur telephone, bulle sous la barre Zely Live');
  assert.ok(design.includes('transform:translateX(-50%)!important;align-items:center!important'), 'centrage horizontal et contenu centre');
  assert.ok(design.includes('width:min(440px,calc(100vw - 24px))!important'), 'largeur limitee et lisible');
  assert.ok(design.includes('z-index:3000!important'), 'bulles au-dessus de tout');
  assert.ok(design.includes('border-left:4px solid #008069!important'), 'accent vert de la marque');
  assert.ok(design.includes('@keyframes zToastTop{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}'), 'apparition douce depuis le haut');
});

test('v441 : telephone propre - colonne membres, Ma position, zoom, boussole toujours visible, fiche en bas au-dessus de la barre', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v441 : affichage telephone'), 'bloc v441 present');
  assert.ok(design.includes('html body #app #avatarRail#avatarRail .rail-btn{width:50px!important;height:50px!important;'), 'avatars compacts et homοgenes sur telephone');
  assert.ok(design.includes('html body #app #avatarRail#avatarRail #btnLocateMe.rail-locate{') && design.includes('border-radius:50%!important;background:#FFFFFF!important;border:2px solid #FFFFFF!important;color:#008069!important;'), 'bouton Ma position rond, blanc et vert, aligne avec les avatars');
  assert.ok(design.includes('html body #app .leaflet-control-zoom a{width:44px!important;height:44px!important;line-height:42px!important;font-size:24px!important;font-weight:600!important;color:#008069!important'), 'zoom mobile vert et compact');
  assert.ok(design.includes('border-bottom:1px solid #E2EAE6!important'), 'separateur du zoom discret');
  assert.ok(design.includes('html body #app.map-full .leaflet-bottom.leaflet-right{bottom:calc(92px + env(safe-area-inset-bottom,0px))!important}'), 'zoom pose au-dessus de la barre du bas');
  assert.ok(design.includes('html body:not(.nav-on) #mapwrap #mapCompass{top:70px!important;right:12px!important;left:auto!important;bottom:auto!important;display:flex!important;visibility:visible!important;opacity:1!important;z-index:1470!important}'), 'boussole toujours affichee');
  assert.ok(design.includes('html body:not(.nav-on) #mapwrap #mapRotate{top:74px!important;right:72px!important;left:auto!important;bottom:auto!important;display:flex!important;flex-direction:row!important;'), 'boutons Gauche / Droite places a gauche de la boussole, sans la masquer');
  assert.ok(design.includes('top:auto!important;bottom:8px!important;left:8px!important;right:8px!important;width:auto!important;max-width:none!important;'), 'fiche membre posee en bas sur telephone');
  assert.ok(!design.includes("html body:has(#memberSheet:not(.hidden)) #bottomNav{display:none!important}"), 'la barre Carte / Famille / Plus reste visible');
  assert.ok(js.includes("const desiredY=Math.max(72, Math.min(size.y-80, sr.top-mr.top-86));"), 'le membre est remonte dans la zone visible au-dessus de la fiche');
  assert.ok(js.includes("map.flyTo(map.unproject(pt.add([0,sy]), zoom), zoom, {duration:.55});"), 'carte recentree sur la position visible');
});

test('v442 : boussole centree et aux couleurs de la marque + fiche membre sans lien de parente', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v442 : boussole parfaitement centree dans son cercle'), 'bloc v442 present');
  assert.ok(design.includes('display:grid!important;place-items:center!important;align-items:center!important;justify-content:center!important;padding:0!important;'), 'boussole centree par grid');
  assert.ok(design.includes('html body #mapwrap #mapCompass > svg{\n  display:block!important;position:static!important;width:34px!important;height:34px!important;'), 'icone boussole centree, taille fixe');
  assert.ok(design.includes('border:2px solid #008069!important;background:#FFFFFF!important;'), 'anneau de la boussole vert');
  assert.ok(design.includes('box-shadow:0 0 0 3px rgba(0,128,105,.15),0 5px 14px rgba(17,27,33,.18)!important'), 'halo vert discret');
  assert.ok(html.includes('<path d="M20 34 L26 22 L20 25 L14 22 Z" fill="#008069"/>'), 'aiguille verte dans le SVG');
  assert.ok(html.includes('<circle cx="20" cy="20" r="17" fill="#F1FAF6" stroke="#CFE6DC" stroke-width="1.5"/>'), 'cercle interieur clair et vert');
  assert.ok(js.includes("$('#sheetName').textContent=(m.name||m.fn||'Membre');"), 'fiche membre : nom seul');
  assert.ok(!js.includes("nm+=' · '+m.rel"), 'plus de lien de parente dans l en-tete de la fiche');
});

test('v443-444 : bulle collee au-dessus de la fiche membre, carte plus degagee sur telephone', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(js.includes('function positionToasts(){') && js.includes("box.classList.add('above-sheet');"), 'bulles positionnees au-dessus de la fiche');
  assert.ok(js.includes("box.style.setProperty('bottom', Math.max(8, Math.round(window.innerHeight-r.top+10))+'px', 'important');"), 'bulle collee a 10 px au-dessus de la fiche');
  assert.ok(js.includes("box.style.setProperty('left', Math.round(r.left+r.width/2)+'px', 'important');"), 'bulle centree sur la largeur de la fiche');
  assert.ok(js.includes("try{ positionToasts(); }catch(e){}"), 'chaque nouvelle bulle est repositionnee');
  assert.ok(design.includes('v444 : carte plus degagee sur telephone'), 'bloc v444 present');
  assert.ok(design.includes('html body:has(#memberSheet:not(.hidden)) #app #avatarRail#avatarRail{display:none!important}'), 'avatars masques quand la fiche est ouverte, carte plus degagee');
  assert.ok(design.includes('html body:not(.nav-on) #mapwrap #mapCompass{display:grid!important;visibility:visible!important;opacity:1!important}'), 'boussole toujours visible malgre tout');
  assert.ok(design.includes('html body #app #avatarRail#avatarRail .rail-btn{width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important;flex:0 0 44px!important;border-width:2px!important}'), 'avatars plus discrets sur telephone');
  assert.ok(design.includes('html body #app .leaflet-control-zoom a{width:40px!important;height:40px!important;line-height:38px!important;font-size:22px!important}'), 'zoom plus discret');
});

test('v445 : navigation en carte plein ecran, un clic ou double-clic pour revenir a l affichage normal', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v445 : pendant la navigation, carte seule en plein ecran'), 'bloc v445 present');
  assert.ok(design.includes('html body.nav-zen #app::before,html body.nav-zen #panel,html body.nav-zen #alwaysBrand,html body.nav-zen #avatarRail,html body.nav-zen #btnLocateMe,'), 'tous les panneaux et avatars masques pendant la navigation');
  assert.ok(design.includes('html body.nav-zen #bottomNav,html body.nav-zen #mapNav,html body.nav-zen #mapRotate,html body.nav-zen #navPanel,html body.nav-zen #navMini,html body.nav-zen #routeBanner,'), 'barre du bas, panneau navigation et boutons de rotation masques');
  assert.ok(design.includes('position:fixed!important;inset:0!important;top:0!important;right:0!important;bottom:0!important;left:0!important;width:100vw!important;height:100vh!important;height:100dvh!important;'), 'carte etendue a tout l ecran');
  assert.ok(design.includes('html body.nav-zen #mapwrap #mapCompass,html body.nav-zen:not(.nav-on) #mapwrap #mapCompass{') && design.includes('visibility:visible!important;opacity:1!important;'), 'boussole toujours visible');
  assert.ok(design.includes('html body.nav-zen #mapwrap .leaflet-control-zoom,html body.nav-zen #mapwrap .map-controls'), 'zoom masque pendant la navigation');
  assert.ok(js.includes('function enterNavZen(){') && js.includes("document.body.classList.add('nav-zen');"), 'entree automatique en carte plein ecran');
  assert.ok(js.includes('function exitNavZen(){') && js.includes("document.body.classList.remove('nav-zen');"), 'sortie vers affichage normal');
  assert.ok(js.includes("map.on('click', exitNavZen);") && js.includes("map.on('dblclick', exitNavZen);"), 'un clic ou un double-clic redonne l affichage normal');
  assert.ok(js.includes("document.body.classList.add('nav-on');\n  enterNavZen();"), 'activation au demarrage de la navigation');
  assert.ok(js.includes("document.body.classList.remove('nav-on','nav-panel-open','nav-zen');"), 'nettoyage a l arret de la navigation');
  assert.ok(js.includes('if(map&&map.doubleClickZoom) map.doubleClickZoom.disable();') && js.includes('if(map&&map.doubleClickZoom) map.doubleClickZoom.enable();'), 'double-clic ne zoome pas pendant la navigation');
});

test('v446 : navigation destination en haut comme Google Maps / Waze (carte qui pivote)', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(js.includes('function navHeadingAt(pos, traveled)'), 'cap calcule le long du trajet');
  assert.ok(js.includes('const target=((360-heading)%360+360)%360;'), 'rotation inverse du cap pour mettre le sens de circulation en haut');
  assert.ok(js.includes("const diff=((target-cur+540)%360)-180;"), 'rotation la plus courte, sans tour complet');
  assert.ok(js.includes('try{ map.setBearing(target); }catch(e){}'), 'application de la rotation a la carte');
  assert.ok(js.includes("navigating?'Navigation : cap en haut - touchez pour tourner la carte librement'"), 'boussole indique le mode cap en haut');
  assert.ok(js.includes("'Activée · cap en haut'"), 'message boussole en navigation');
  assert.ok(js.includes("map.on('click', exitNavZen);") && js.includes("map.on('dblclick', exitNavZen);"), 'retour affichage normal par clic ou double-clic');
  assert.ok(design.includes('v445 : pendant la navigation, carte seule en plein ecran'), 'carte plein ecran en navigation');
});

test('v447 : en navigation, le panneau et le bouton de guidage restent affiches sans etre chevauches par la boussole', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v447 : en navigation, le panneau de guidage et le bouton navigation restent bien affiches'), 'bloc v447 present');
  assert.ok(design.includes('html body.nav-zen #navPanel:not(.hidden){display:flex!important;position:absolute!important;visibility:visible!important;opacity:1!important;z-index:1700!important}'), 'grand panneau de navigation visible');
  assert.ok(design.includes('html body.nav-zen #navMini:not(.hidden){display:inline-flex!important;position:absolute!important;visibility:visible!important;opacity:1!important;z-index:1690!important}'), 'bouton de navigation reduit visible');
  assert.ok(design.includes('z-index:1800!important;'), 'boussole au-dessus');
  assert.ok(design.includes('html body.nav-zen.nav-panel-open #app #mapwrap #mapCompass#mapCompass{\n  top:auto!important;bottom:calc(env(safe-area-inset-bottom, 0px) + 18px)!important;left:14px!important;right:auto!important;'), 'boussole deplacee en bas a gauche quand le panneau est ouvert');
  assert.ok(design.includes('html body.nav-zen #navPanel .nav-arrow{background:#008069!important;'), 'fleche de navigation verte');
  assert.ok(design.includes('html body.nav-zen #navMini{background:#FFFFFF!important;color:#008069!important;'), 'bouton navigation reduit aux couleurs de la marque');
});

test('v448 : fleches de navigation en SVG nettes, centrees et bien visibles', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(js.includes('function navArrowIcon(ch){'), 'fabrique d icones SVG presente');
  for (const ch of ['↑','↰','↱','↖','↗','↩','↻','⚑']) assert.ok(js.includes("'"+ch+"':"), 'icone pour '+ch);
  assert.ok(js.includes("const S='<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\""), 'SVG au trait net');
  assert.ok(js.includes("if(arrEl) arrEl.innerHTML=navArrowIcon(ns.arrow);"), 'fleche du panneau en SVG');
  assert.ok(js.includes("if(ma) ma.innerHTML=navArrowIcon(ns.arrow);"), 'fleche du bouton reduit en SVG');
  assert.ok(!js.includes("set('#navArrow', ns.arrow||"), 'plus de caractere brut pour la fleche');
  assert.ok(html.includes('id="navArrow" aria-hidden="true"><svg viewBox="0 0 24 24"'), 'fleche par defaut en SVG dans la page');
  assert.ok(html.includes('id="navMiniArrow" aria-hidden="true"><svg viewBox="0 0 24 24"'), 'fleche reduite par defaut en SVG');
  assert.ok(design.includes('v448 : fleches de navigation en icones SVG nettes, parfaitement centrees et bien visibles'), 'bloc v448 present');
  assert.ok(design.includes('html body .nav-arrow{width:60px!important;height:60px!important;padding:0!important;border-radius:18px!important;display:grid!important;place-items:center!important;'), 'cadre de fleche centre');
  assert.ok(design.includes('html body .nav-arrow svg{display:block!important;width:34px!important;height:34px!important;margin:auto!important;flex:0 0 auto!important}'), 'SVG grand et centre');
  assert.ok(design.includes('html body #navMini .nav-mini-arrow{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:24px!important;height:24px!important;'), 'fleche du bouton reduit centree');
  assert.ok(design.includes('html body.nav-zen #navPanel .nav-arrow{width:60px!important;height:60px!important;min-width:60px!important;background:#008069!important;'), 'cadre vert en navigation');
});

test('v449 : Reglages : croix centree dans l en-tete vert et interrupteurs verts sans contour bleu', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v449 : Reglages : croix bien centree dans l\'en-tete vert + interrupteurs verts sans contour bleu'), 'bloc v449 present');
  assert.ok(design.includes('min-height:76px!important;padding-top:12px!important;padding-bottom:12px!important;align-items:center!important;'), 'en-tete assez haut et contenu centre');
  assert.ok(design.includes('html body #settingsModal#settingsModal .modal-card .zset-head .zset-close{\n  position:relative!important;top:0!important;right:0!important;left:auto!important;bottom:auto!important;'), 'croix ramenee dans le flux sans decalage');
  assert.ok(design.includes('width:48px!important;height:48px!important;min-width:48px!important;min-height:48px!important;flex:0 0 48px!important;'), 'croix carree 48 px');
  assert.ok(design.includes('margin:0 0 0 auto!important;align-self:center!important;transform:none!important;'), 'croix alignee a droite et centree verticalement');
  assert.ok(design.includes('background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%23008069\' stroke-width=\'2.5\''), 'croix SVG verte centree');
  assert.ok(design.includes('background-position:center center!important;background-size:20px 20px!important;'), 'croix centree dans le cercle');
  assert.ok(design.includes('html body #settingsModal#settingsModal .zrow .zswitch .track{\n  background:#AEBAC1!important;border:1.5px solid #AEBAC1!important;box-shadow:none!important;'), 'interrupteur eteint gris sans contour bleu');
  assert.ok(design.includes('html body #settingsModal#settingsModal .zrow .zswitch input:checked + .track{\n  background:#008069!important;border-color:#008069!important;box-shadow:none!important;'), 'interrupteur allume vert sans contour bleu');
});

test('v450 : interrupteurs Reglages 15 % plus petits et rond centre sur l axe horizontal de la case verte', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v450 : interrupteurs Reglages 15 % plus petits, rond bien centre sur l\'axe horizontal de la case verte'), 'bloc v450 present');
  assert.ok(design.includes('html body #settingsModal#settingsModal .zrow .zswitch{width:54px!important;height:30px!important;flex:0 0 54px!important}'), 'interrupteur reduit de 15 % (64x36 -> 54x30)');
  assert.ok(design.includes('html body #settingsModal#settingsModal .zrow .zswitch .track{width:54px!important;height:30px!important;box-sizing:border-box!important;border-radius:999px!important}'), 'piste reduite et arrondie');
  assert.ok(design.includes('box-sizing:border-box!important;width:24px!important;height:24px!important;\n  top:50%!important;left:3px!important;bottom:auto!important;transform:translateY(-50%)!important;'), 'rond centre verticalement');
  assert.ok(design.includes('left:27px!important;top:50%!important;transform:translateY(-50%)!important;'), 'rond allume centre a droite');
});

test('v451 : photo de membre en cercle parfait et batterie %xx sur la colonne d avatars laterale seulement', () => {
  const design = read('css/design.css');
  const js = read('js/app.js');
  assert.ok(design.includes('v451 : photo de membre toujours en cercle parfait + batterie (%xx) sur la colonne d\'avatars laterale seulement'), 'bloc v451 present');
  assert.ok(design.includes('html body #memberSheet .sheet-avatar,\nhtml body #quickMember .q-avatar,\nhtml body #membersViewList .fam-av,\nhtml body #app .m-avatar,\nhtml body .me-avatar,\nhtml body #avatarRail .rail-btn{\n  aspect-ratio:1/1!important;border-radius:50%!important;box-sizing:border-box!important;'), 'tous les avatars forces en cercle 1:1');
  assert.ok(design.includes('html body #memberSheet .sheet-avatar,\nhtml body #quickMember .q-avatar,\nhtml body #membersViewList .fam-av,\nhtml body #app .m-avatar,\nhtml body .me-avatar{\n  overflow:hidden!important;'), 'photo coupee en cercle (plus de debordement ovale)');
  assert.ok(design.includes('object-fit:cover!important;object-position:center!important;border-radius:50%!important;overflow:hidden!important;position:static!important;'), 'images recadrees au centre en cercle');
  assert.ok(js.includes('const _batHtml=_bat==null?\'\':`<span class="rb-batt${_bat<=20?\' low\':\'\'}">${Math.round(_bat)}%</span>`;'), 'pourcentage batterie seulement dans la colonne laterale');
  assert.ok(js.includes('b.innerHTML=avatarInner(m)+_batHtml;'), 'pastille batterie ajoutee sur les avatars de cote');
  assert.ok(design.includes('html body #app #avatarRail#avatarRail .rail-btn{\n  overflow:visible!important;position:relative!important;\n}'), 'colonne laterale visible pour afficher la pastille');
  assert.ok(design.includes('font-size:9.5px!important;font-weight:700!important;line-height:1.25!important;letter-spacing:0!important;'), 'pastille %xx discrete');
});

test('v477 : membre hors ligne apres 30 s (reseau perdu, deconnexion ou telephone eteint) avec heure serveur', () => {
  const js = read('js/app.js');
  const srv = read('server.js');
  assert.ok(js.includes('const ONLINE_WINDOW_MS=30000;'), 'fenetre en ligne de 30 s');
  assert.ok(js.includes('return ((Date.now()+serverClockOffset)-t)<=ONLINE_WINDOW_MS;'), 'age calcule avec l heure serveur');
  assert.ok(js.includes('serverClockOffset=+serverTime-Date.now();'), 'decalage horloge serveur/client corrige');
  assert.ok(js.includes('const {members,circle,trackers,serverTime}=await apiFetch(\'/api/family\');'), 'serverTime recupere avec la famille');
  assert.ok(srv.includes("Date.now()-seen<30*1000") && srv.includes('liveSeen[a.id]||0'), 'serveur : en ligne = pulsation ou position de moins de 30 s');
  assert.ok(srv.includes('serverTime:Date.now()'), 'serveur : heure de reference renvoyee');
  assert.ok(js.includes("if(selfLoggedOut) return false;") && js.includes('if(selfNetDown) return false;'), 'moi : hors ligne si deconnecte ou serveur injoignable');
  assert.ok(srv.includes("route==='/api/heartbeat'") && srv.includes('liveSeen[me.id]=Date.now()'), 'serveur : pulsation de connexion en memoire');
  assert.ok(js.includes('function sendHeartbeat()') && js.includes("apiFetch('/api/heartbeat','POST',{})"), 'client : pulsation toutes les 10 s');
  assert.ok(js.includes('realTimers.push(setInterval(sendHeartbeat,10000))'), 'pulsation demarree avec la synchro');
  assert.ok(js.includes('m.lastSeen=(a.lastSeen!=null&&Number.isFinite(+a.lastSeen))?+a.lastSeen:null;'), 'lastSeen mappe depuis le serveur');
  assert.ok(js.includes('const seen=+m.lastSeen||0;'), 'en ligne base sur la pulsation ou la position recente');
});

test('v478 : duree sur place depuis l historique serveur (ex. Maison depuis hier) et format jours', () => {
  const js = read('js/app.js');
  const srv = read('server.js');
  assert.ok(srv.includes('function placeDwellInfo(accountId, pos, circleId){'), 'calcul serveur de la duree sur un lieu');
  assert.ok(srv.includes('placeSince:dwell?dwell.since:null, placeName:dwell?dwell.name:null'), 'duree et lieu renvoyes avec la famille');
  assert.ok(srv.includes('if(outside>3) break;'), 'tolere quelques points GPS aberrants sans casser la duree');
  assert.ok(js.includes('m.placeSince=(a.placeSince!=null&&Number.isFinite(+a.placeSince))?+a.placeSince:null;'), 'placeSince mappe cote client');
  assert.ok(js.includes('you.placeSince=(self.placeSince!=null'), 'placeSince aussi pour moi');
  assert.ok(js.includes('if(Number.isFinite(psince) && psince>0 && psince<=now+60000){'), 'duree serveur utilisee des que placeSince est fourni');
  assert.ok(js.includes('return fmtDwellMins(Math.max(0,Math.floor((now-psince)/60000)));'), 'affichage de la duree reelle');
  assert.ok(js.includes("return d+' j '+rh+'h'") , 'format lisible au-dela de 24 h (ex. 1 j 2h)');
  assert.ok(js.includes('function sheetStillLabel(m){'), 'libelle commun fiche, fiche rapide et bulle');
  assert.ok(js.includes("$('#quickUpdated').textContent=m.offline?('hors ligne depuis ~'") && js.includes(':sheetStillLabel(m);'), 'fiche rapide : duree sur place reelle');
  assert.ok(js.includes("escHtml(sheetStillLabel(m))+'</em>"), 'bulle membre : duree sur place reelle');
});

test('v479 : la charte de consentement precise que Zely Live localise le telephone, pas la personne', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  assert.ok(js.includes('Zely Live ne localise pas les personnes : elle affiche uniquement la position du téléphone utilisé par la personne.'), 'phrase dans le texte de consentement');
  const n = (html.match(/position du téléphone utilisé, et non de la personne/g) || []).length;
  assert.equal(n, 3, 'les 3 cases de consentement (parent, membre, fenetre) le precisent');
});

test('v480 : barre de progression sous le logo au demarrage (style WhatsApp)', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('<div class="splash-bar" id="splashBar" role="progressbar" aria-label="Chargement de Zely Live"><i></i></div>'), 'barre presente sous le logo');
  assert.ok(design.includes('v480 : barre de progression sous le logo au demarrage (style WhatsApp)'), 'bloc v480 present');
  assert.ok(design.includes('html body #splash .splash-bar{') && design.includes('background:rgba(255,255,255,.28)!important') && design.includes('background:#FFFFFF!important'), 'piste translucide et remplissage blanc');
  assert.ok(design.includes('animation:splashBar 1.2s cubic-bezier(.45,.05,.55,.95) infinite!important'), 'animation de progression');
  assert.ok(design.includes('html body #splash{ row-gap:26px!important; }'), 'barre espacee sous le logo');
});

test('v481 : barre de progression determinee liee au chargement reel, l app demarre a 100 %', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v481 : barre de progression determinee (etat reel de chargement, 0 a 100 %)'), 'bloc v481 present');
  assert.ok(design.includes('width:var(--splash-progress,0%)!important;'), 'largeur pilotee par la progression');
  assert.ok(design.includes('animation:none!important;'), 'plus d animation infinie');
  assert.ok(design.includes('transition:width .42s cubic-bezier(.4,0,.2,1)!important;'), 'transition douce de la largeur');
  assert.ok(js.includes('function setSplashProgress(p){'), 'fonction de progression');
  assert.ok(js.includes("bar.setAttribute('aria-valuenow',String(p));"), 'etat accessible mis a jour');
  assert.ok(js.includes("fill.style.setProperty('--splash-progress',p+'%');"), 'largeur de la barre mise a jour');
  assert.ok(js.includes('const firstLoad=Promise.allSettled([loadFamily(), loadPlacesServer()]);'), 'premier chargement reel attendu');
  assert.ok(js.includes('return firstLoad;'), 'startRealSync renvoie le chargement');
  assert.ok(js.includes('async function bootWithProgress(){'), 'demarrage pilote par la progression');
  const i100 = js.indexOf('setSplashProgress(100);\n  await _bootWait(120);\n  hideSplash();');
  assert.ok(i100 > 0, 'la barre atteint 100 % puis le splash disparait');
  assert.ok(js.includes('if(!$(\'#splashBar\')) return;'), 'securite si la barre est absente');
  assert.ok(js.includes('setTimeout(()=>hideSplash(),7000);'), 'securite : le splash ne reste jamais bloque');
});

test('v482 : pas de bulle technique sur la carte (En ligne / position synchronisee) ni de details techniques GPS', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v482 : pas de bulle technique sur la carte'), 'bloc v482 present');
  assert.ok(design.includes('html body #netBadge{ display:none!important; }'), 'bulle reseau masquee');
  assert.ok(!js.includes("'En ligne · position synchronisée'"), 'plus de texte technique de synchronisation');
  assert.ok(js.includes('b.classList.add(\'hidden\'); b.classList.remove(\'offline\');'), 'bulle reseau toujours masquee');
  assert.ok(!js.includes("' · code '+geoState.lastErrCode+' · essai '+geoState.tries"), 'plus de code/essai techniques dans le message GPS');
  assert.ok(js.includes("toast('Connexion retrouvée', n+' position'+(n>1?'s':'')+' envoyée'+(n>1?'s':'')+'.');"), 'message de reconnexion simple');
});

test('v484 : page Lieux remise comme avant (ligne compacte, crayon, interrupteur, Naviguer en icone)', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(!design.includes('v483 : page Lieux simple, claire et professionnelle'), 'ancien bloc v483 retire');
  assert.ok(!design.includes('html body #placeList .place-card .place-nav-btn span{display:inline!important;color:#FFFFFF!important}'), 'plus de libelle Naviguer force');
  assert.ok(design.includes('html body #placeList .place-card .place-nav-btn span{display:none!important}'), 'Naviguer reste en icone sur telephone');
  assert.ok(design.includes('html body #placeList .place-card .place-edit{height:32px!important;min-height:0!important;max-height:32px!important;width:32px!important'), 'crayon rond compact');
  assert.ok(js.includes('<button class="icon-btn place-edit" data-act="edit" title="Modifier le lieu" aria-label="Modifier le lieu">${uiIcon(\'edit\')}</button>'), 'crayon dans la ligne du lieu');
  assert.ok(js.includes('<span>Naviguer</span>'), 'bouton Naviguer conserve');
  assert.ok(!js.includes('title="Modifier le lieu" aria-label="Modifier le lieu">${uiIcon(\'edit\')}<span>'), 'plus de libelle Modifier dans la ligne Lieux');
  assert.ok(html.includes('« Placer sur la carte »'), 'texte instruction remis comme avant');
});


test('v485 : Trajets et Agenda compacts, actions visibles, couleurs agenda vertes, cloche Alertes', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(design.includes('v485 : Trajets et Agenda compactes, professionnels, actions visibles sans defilement'), 'bloc v485 present');
  assert.ok(design.includes('.hist-days{display:grid!important;grid-template-columns:repeat(7,minmax(0,1fr))!important'), '7 jours sur une seule ligne');
  assert.ok(design.includes('#histRangeOk{') && design.includes('min-width:62px!important'), 'bouton OK lisible et compact');
  assert.ok(design.includes('html body #agendaEventModal .ag-modal-actions{') && design.includes('position:sticky!important;bottom:0!important'), 'actions Evenement toujours visibles');
  assert.ok(design.includes('html body #placeModal .place-save-row{') && design.includes('position:sticky!important;bottom:0!important'), 'actions Lieu toujours visibles');
  assert.ok(design.includes('.ag-chip.bday .ag-chip-dot{background:#008069!important}'), 'anniversaires verts');
  assert.ok(!html.includes('#1668f2') && !html.includes('#a855f7'), 'palette agenda sans bleu ni violet');
  assert.ok(js.includes("state.agColor='#008069'") === false || js.includes("agColor:'#008069'"), 'couleur agenda par defaut verte');
  assert.ok(!js.includes("#1668f2") && !js.includes("color:'#a855f7'"), 'app.js sans bleu/violet agenda');
  assert.ok(html.includes('id="agEventSuggest"'), 'suggestions de titre presentes');
  assert.ok(js.includes('function agTitleSuggestions()') && js.includes('renderAgendaSuggestions'), 'suggestions intelligentes agenda');
  assert.ok(js.includes("e.target.closest('#btnHeaderBell')"), 'cloche de la carte ouvre Alertes sans retour immediat');
  assert.ok(js.includes("$('#btnHeaderBell').onclick=()=>switchView('alertes')"), 'cloche affiche la page Alertes');
  assert.ok(js.includes('class="zmb-dist">· Distance : ') && js.includes('fmtDist(dm)'), 'distance dans la bulle membre a droite de la batterie');
  assert.ok(design.includes('html body .zely-map-bubble .zmb .zmb-batt{white-space:nowrap!important}'), 'batterie et distance sur une seule ligne');
  assert.ok(js.includes("switchView(prev,{skipHistory:true,clean: prev==='accueil'})") && js.includes("switchView('accueil',{skipHistory:true,clean:true});"), 'fleche retour depuis Alertes masque la page et montre la carte, pas Ma famille');
});

test('v488 : telephone - attribution Leaflet / OpenStreetMap collee dans la barre du bas, carte degagee', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v488 : telephone - texte fournisseur carte'), 'bloc v488 present');
  assert.ok(design.includes('html body.map-clean #mapwrap .leaflet-control-attribution{'), 'attribution ciblee');
  assert.ok(design.includes('position:fixed!important;left:auto!important;right:10px!important;top:auto!important;'), 'attribution fixee hors de la carte');
  assert.ok(design.includes('bottom:calc(4px + env(safe-area-inset-bottom,0px))!important;'), 'attribution collee en bas dans la barre');
  assert.ok(design.includes('html body.map-clean #app #panel#panel#panel #bottomNav{padding-bottom:calc(18px + env(safe-area-inset-bottom,0px))!important}'), 'barre du bas reserve la place du texte');
  assert.ok(design.includes('html body.map-clean #app.map-full #mapwrap{bottom:calc(81px + env(safe-area-inset-bottom,0px))!important}'), 'carte etendue jusqua la barre');
});

test('v489 : Fermer mode trajets en bas au centre, croix X hover visible, stylo dans la liste Famille sans colonne droite', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(design.includes('v489 : telephone - bouton Fermer mode trajets'), 'bloc v489 present');
  assert.ok(design.includes('left:50%!important;right:auto!important;top:auto!important;') && design.includes('bottom:calc(env(safe-area-inset-bottom,0px) + 22px)!important;'), 'bouton Fermer mode trajets en bas au centre');
  assert.ok(design.includes('#memberSheet .sheet-close') && design.includes(':hover{') && design.includes("stroke='%23FFFFFF'"), 'croix X hover coloree et toujours visible');
  assert.ok(!html.includes('id="sheetEdit"'), 'stylo retire de la fiche membre');
  assert.ok(js.includes('class="fam-edit"') && js.includes('data-act="edit"'), 'stylo ajoute dans la liste Famille');
  assert.ok(design.includes('html body #membersViewList .fam-row .fam-side{display:none!important}'), 'colonne droite masquee');
  assert.ok(js.includes('tl-stay') && js.includes('Sur place'), 'jour avec positions affiche un resume sur place');
  assert.ok(js.includes("color:'#008069',weight:5,opacity:.98") && js.includes("color:'#FFFFFF',weight:9,opacity:.95"), 'trace de trajet plus visible');
});

test('v490 : Ma position et zoom regroupes en bas a droite PC/telephone, cloche sur la ligne du logo, trajet visible', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v490 : Ma position + zoom regroupes'), 'bloc v490 present');
  assert.ok(design.includes('html body #app #avatarRail#avatarRail #btnLocateMe.rail-locate{') && design.includes('position:fixed!important;top:auto!important;right:10px!important;left:auto!important;'), 'Ma position fixee en bas a droite avec le zoom');
  assert.ok(design.includes('bottom:calc(102px + env(safe-area-inset-bottom,0px))!important;'), 'placement PC au-dessus du zoom');
  assert.ok(design.includes('bottom:calc(173px + env(safe-area-inset-bottom,0px))!important;'), 'placement telephone au-dessus du zoom');
  assert.ok(design.includes('html body:not(.nav-on) #app #mapwrap #btnHeaderBell#btnHeaderBell{top:8px!important;right:12px!important}'), 'cloche en haut a droite');
  assert.ok(design.includes('top:calc(env(safe-area-inset-top,0px) + 8px)!important;right:10px!important;'), 'cloche sur la ligne du logo sur telephone');
  assert.ok(js.includes("map.createPane('histTrailPane')") && js.includes("pane:'histTrailPane'"), 'trace du trajet au-dessus des marqueurs');
});

test('v491 : telephone - zoom et Ma position colles en bas a droite sans chevauchement', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v491 : telephone - zoom + Ma position'), 'bloc v491 present');
  assert.ok(design.includes('html body.map-clean #app .leaflet-bottom.leaflet-right{bottom:8px!important}'), 'zoom colle en bas au-dessus de la barre');
  assert.ok(design.includes('bottom:calc(176px + env(safe-area-inset-bottom,0px))!important;'), 'Ma position juste au-dessus du zoom sans chevauchement');
});

test('v492 : fenetre de confirmation du trajet avant de demarrer la navigation', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('id="navConfirmModal"'), 'fenetre de confirmation presente');
  assert.ok(html.includes('id="navConfirmOk"') && html.includes('id="navConfirmCancel"'), 'boutons Demarrer et Annuler');
  assert.ok(js.includes('function askNavConfirm(') && js.includes('function confirmNavConfirm(') && js.includes('function cancelNavConfirm('), 'logique de confirmation');
  assert.ok(js.includes('askNavConfirm({lat:m.pos.lat,lng:m.pos.lng}, name, name);'), 'navigation vers un membre demande confirmation');
  assert.ok(js.includes('askNavConfirm({lat:p.lat,lng:p.lng}, name, name);'), 'navigation vers un lieu demande confirmation');
  assert.ok(js.includes('if(ok) ok.onclick=confirmNavConfirm;'), 'confirmer lance la navigation normale');
  assert.ok(design.includes('v492 : fenetre de confirmation du trajet'), 'style de la fenetre present');
  assert.ok(design.includes('html body #navConfirmModal .nav-confirm-actions{') && design.includes('min-height:48px!important'), 'boutons visibles et tactiles');
});

test('v493 : noms des lieux sans gras', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v493 : noms des lieux sans gras'), 'bloc v493 present');
  assert.ok(design.includes('html body #placeList .place-card h4{font-weight:500!important'), 'noms des lieux en police normale');
});

test('v494 : apercu du trajet avant depart, navigation cap en haut style Google Maps / Waze, drapeau arrivee et notifications message', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('id="navPreview"') && html.includes('id="navPreviewStart"') && html.includes('id="navPreviewCancel"'), 'fenetre apercu du trajet avec Demarrer et Annuler');
  assert.ok(html.includes('id="navBottom"') && html.includes('id="navBottomTime"') && html.includes('id="navBottomDist"') && html.includes('id="navBottomEta"'), 'barre basse de navigation');
  assert.ok(js.includes('function clearNavPreviewRoute()') && js.includes('map.fitBounds(L.latLngBounds(coords)'), 'apercu affiche tout le trajet sur la carte');
  assert.ok(js.includes('startRouteTo(p.to,p.destName,p.nearLabel,p.res)'), 'Demarrer lance la navigation normale avec le trajet deja calcule');
  assert.ok(js.includes('function navHeadingAt(pos, traveled)') && js.includes('const target=((360-heading)%360+360)%360;'), 'navigation cap en haut');
  assert.ok(js.includes('function navShowArrivalFlag(ns)') && js.includes('arrivalPopup') && js.includes('closeButton:true'), 'drapeau arrivee avec bulle fermable');
  assert.ok(js.includes("if(!alreadyPushed){ // v494 : afficher banniere + toast + son + notification meme sur la carte"), 'notification affichee aussi sur la carte');
  assert.ok(design.includes('v494 : apercu du trajet avant depart') && design.includes('html body #navPreview:not(.hidden)'), 'styles apercu presents');
  assert.ok(design.includes('html body .arrival-flag{') && design.includes('html body.nav-on #navBottom:not(.hidden)'), 'styles drapeau et barre basse presents');
});

test('v495 : radars fixes OpenStreetMap detectes pendant la navigation avec alerte vocale', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(js.includes('async function navLoadSpeedCameras(ns)'), 'chargement des radars OSM');
  assert.ok(js.includes('node["highway"="speed_camera"]') && js.includes('node["enforcement"="speed_camera"]'), 'requete Overpass radars fixes');
  assert.ok(js.includes('function navProjectOnRoute') && js.includes('offDist<=45'), 'radars filtres sur le trajet');
  assert.ok(js.includes('function navCheckSpeedCameras(ns)'), 'verification pendant l avancee');
  assert.ok(js.includes("navSpeak('Radar dans '+dd+' mètres.', false)") && js.includes("navSpeak('Radar devant vous.', false)"), 'alertes vocales radar');
  assert.ok(js.includes("toast('Radar','Radar devant vous')"), 'alerte visuelle radar');
  assert.ok(js.includes('try{ navLoadSpeedCameras(ns); }catch(e){}'), 'radars charges au demarrage et recalcul');
  assert.ok(design.includes('v495 : radars fixes OpenStreetMap') && design.includes('html body .speed-cam-marker{'), 'icone radar presente');
});

test('v496 : connexion accepte 0661388002 ou 212661388002', () => {
  const server = read('server.js');
  const js = read('js/app.js');
  assert.ok(server.includes("if(d.startsWith('00')&&d.length>2) d=d.slice(2);"), 'variante 00212 geree');
  assert.ok(server.includes("if(d.startsWith('212')&&d.length===12) out.push('0'+d.slice(3));"), '212 vers 0');
  assert.ok(server.includes("if(d.startsWith('0')&&d.length===10) out.push('212'+d.slice(1));"), '0 vers 212');
  assert.ok(server.includes('return DB.accounts.find(a=>samePhone(a.phone,phone));'), 'recherche compte par variantes');
  assert.ok(js.includes('function phoneCanon(p)') && js.includes('function phoneMatch(a,b)'), 'normalisation telephone cote client');
});

test('v497 : deconnexion coupe immediatement tous les push (serveur + navigateur)', () => {
  const js = read('js/app.js');
  const server = read('server.js');
  assert.ok(js.includes('async function logout()'), 'deconnexion asynchrone');
  assert.ok(js.includes('await waitMax(unsubscribePush(), 1200)'), 'desabonnement push serveur avant deconnexion');
  assert.ok(js.includes("fetch('/api/auth/logout',{method:'POST',headers:{'Authorization':'Bearer '+oldToken"), 'logout serveur attendu');
  assert.ok(js.includes('reg.getNotifications()'), 'notifications affichees fermees');
  assert.ok(server.includes('if(me && DB.subs && Array.isArray(DB.subs[me.id])) DB.subs[me.id]=[];'), 'serveur supprime les abonnements push au logout');
});

test('v498 : un endpoint push ne peut plus notifier un compte deconnecte (nettoyage global)', () => {
  const js = read('js/app.js');
  const server = read('server.js');
  assert.ok(server.includes("DB.subs[k]=DB.subs[k].filter(s=>s.endpoint!==endpoint);"), 'unsubscribe retire endpoint de tous les comptes');
  assert.ok(server.includes("if(k!==me.id && Array.isArray(DB.subs[k])) DB.subs[k]=DB.subs[k].filter(s=>s.endpoint!==sub.endpoint);"), 'subscribe nettoie les autres comptes');
  assert.ok(server.includes("if(endpoint && DB.subs)"), 'logout accepte endpoint');
  assert.ok(js.includes('async function clearPushWhenLoggedOut()') && js.includes('clearPushWhenLoggedOut();'), 'nettoyage push sur ecran de connexion');
  assert.ok(js.includes("body:JSON.stringify({endpoint:oldEndpoint||''})"), 'endpoint envoye au logout');
});

test('v499 : aucun push affiche quand le navigateur est deconnecte (drapeau SW + bouton manuel)', () => {
  const js = read('js/app.js');
  const sw = read('sw.js');
  const html = read('index.html');
  assert.ok(sw.includes('/__zely_logged_out__') && sw.includes("caches.open('zely-session')"), 'service worker ignore les push si deconnecte');
  assert.ok(js.includes('async function setLoggedOutPushFlag(on)'), 'drapeau de deconnexion cote page');
  assert.ok(js.includes('if(!alertsAllowed()) return; // v513'), 'aucune banniere push sans session');
  assert.ok(!html.includes('id="btnStopPushDevice"'), 'bouton manuel retire de la page de connexion');
  assert.ok(!js.includes("$('#btnStopPushDevice')"), 'action bouton manuel retiree');
});

test('v500 : nouvelle page inscription Parent fidele a la maquette (couleurs, texte, espace)', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(design.includes("v500 : page d'inscription Parent"), 'bloc v500 present');
  assert.ok(html.includes('id="acctBirthDay"') && html.includes('id="acctBirthMonth"'), 'champs jour et mois de naissance');
  assert.ok(html.includes('>Jour</option>') && html.includes('>Mois</option>'), 'choix jour et mois');
  assert.ok(html.includes('auth-section-title') && html.includes('Mon profil') && html.includes('Ma naissance'), 'sections Mon profil et Ma naissance');
  assert.ok(js.includes("ag.classList.toggle('signup-mode',!login)"), 'mode inscription actif');
  assert.ok(js.includes("Créer mon compte <span class=\"auth-title-green\">Parent</span>"), 'titre avec Parent en vert');
  assert.ok(design.includes('html body #authGate#authGate.signup-mode{') && design.includes('html body #authGate.signup-mode .auth-logo{'), 'mise en page inscription');
  assert.ok(design.includes('html body #authGate.signup-mode #acctBirthRow{display:grid!important;grid-template-columns:1fr 1fr!important'), 'jour et mois sur deux colonnes');
  assert.ok(design.includes('html body #authGate.signup-mode #btnParentSendOtp{'), 'bouton vert Creer mon compte');
  assert.ok(js.includes("authError('#parentError','Jour de naissance invalide (1 à 31).')"), 'validation jour de naissance');
});

test('v502 : la deconnexion revoque toutes les sessions du compte (aucun push apres logout)', () => {
  const server = read('server.js');
  assert.ok(server.includes('if(aid===me.id) delete DB.tokens[k];'), 'toutes les sessions supprimees au logout');
});

test('v503 : page inscription Parent - finitions professionnelles, case a cocher lisible, logo non coupe', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v503 : page inscription Parent - finitions professionnelles'), 'bloc v503 present');
  assert.ok(design.includes('html body #authGate.signup-mode #acct18Row{') && design.includes('display:block!important;'), 'texte case a cocher en flux normal, pas en colonnes');
  assert.ok(design.includes('html body #authGate.signup-mode #acct18Row input#acct18{') && design.includes('float:left!important;'), 'case a cocher flottante a gauche du texte');
  assert.ok(design.includes('v504 : page inscription Parent - haut de page propre'), 'haut de page propre');
  assert.ok(design.includes('html body #authGate.signup-mode .auth-section-title{') && design.includes('::after'), 'titres de section avec ligne de separation');
  assert.ok(design.includes('html body #authGate.signup-mode #btnParentSendOtp{'), 'bouton principal soigne');
});

test('v504 : haut de page inscription sans chevauchement (logo au-dessus de la carte, Retour en flux normal)', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v504 : page inscription Parent - haut de page propre'), 'bloc v504 present');
  assert.ok(design.includes('html body #authGate.signup-mode #parentBackBtn{') && design.includes('position:static!important;top:auto!important;left:auto!important;'), 'Retour en flux normal, plus en absolu sur le titre');
  assert.ok(design.includes('align-self:flex-end!important;margin:0 2px 12px!important;'), 'logo au-dessus de la carte, sans chevauchement');
  assert.ok(design.includes('html body #authGate.signup-mode .auth-card{') && design.includes('padding-top:0!important;'), 'plus de compensation artificielle');
});

test('v505 : inscription Parent sur une seule page non scrollable, logo bien affiche', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v505 : inscription Parent sur une seule page'), 'bloc v505 present');
  assert.ok(design.includes('height:100dvh!important;max-height:100dvh!important;overflow:hidden!important;'), 'page plein ecran sans defilement');
  assert.ok(design.includes('max-height:calc(100dvh - 24px)!important;overflow:hidden!important;'), 'carte limitee a la hauteur ecran');
  assert.ok(design.includes('html body #authGate.signup-mode .auth-logo-img{') && design.includes('object-fit:contain!important;'), 'logo bien affiche');
  assert.ok(design.includes('height:42px!important;min-height:42px!important;font-size:14.5px!important;padding:0 12px!important;border-radius:11px!important;'), 'champs compacts');
});

test('v506 : cercle photo continu sans point interrogation', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v506 : cercle photo continu'), 'bloc v506 present');
  assert.ok(design.includes('border:2px solid #008069!important;'), 'bordure continue du cercle photo');
  assert.ok(design.includes('font-size:0!important;line-height:0!important;'), 'point interrogation masque');
  assert.ok(design.includes('html body #authGate.signup-mode .photo-preview:has(img)'), 'photo affichee sans icone apres choix');
});

test('v507 : page Connexion en une seule page non scrollable, logo propre, vert, police normale', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v507 : page Connexion en une seule page'), 'bloc v507 present');
  assert.ok(design.includes('html body #authGate#authGate:not(.signup-mode){') && design.includes('overflow:hidden!important;'), 'connexion plein ecran sans defilement');
  assert.ok(design.includes('html body #authGate:not(.signup-mode) .auth-section-title{display:none!important}'), 'titres inscription masques en connexion');
  assert.ok(design.includes('html body #authGate:not(.signup-mode) .auth-logo-img{') && design.includes('object-fit:contain!important;'), 'logo connexion bien affiche');
  assert.ok(design.includes('font-weight:500!important;'), 'police normale sans gras');
  assert.ok(design.includes('background:#008069!important;background-image:none!important;'), 'bouton connexion vert');
});

test('v508 : tout le bleu remplace par le vert Zely Live sur les pages connexion et inscription', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v508 : tout le bleu remplace par le vert'), 'bloc v508 present');
  assert.ok(design.includes('html body #authGate .primary-btn,') && design.includes('border-color:#008069!important;color:#FFFFFF!important'), 'boutons verts');
  assert.ok(design.includes('html body #authGate .field:focus,') && design.includes('border-color:#008069!important;box-shadow:0 0 0 3px rgba(0,128,105,.13)!important'), 'focus vert');
  assert.ok(design.includes('accent-color:#008069!important'), 'cases a cocher vertes');
});

test('v509 : inscription Parent en 3 ecrans avec progression, indicatif pays, langue et photo a la fin', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('id="signupStep1"') && html.includes('id="signupStep2"') && html.includes('id="signupStep3"'), '3 ecrans d inscription');
  assert.ok(html.includes('signup-progress') && html.includes('id="signupStepLabel"'), 'barre de progression');
  assert.ok(html.includes('id="acctDial"') && html.includes('value="212"'), 'indicatif pays');
  assert.ok(html.includes('id="signupLangBtn"'), 'choix de langue');
  assert.ok(html.includes('id="signupNext1"') && html.includes('id="signupNext2"'), 'boutons Continuer');
  assert.ok(js.includes('function showSignupStep(n)') && js.includes('function signupPhone()') && js.includes('function signupValidateStep()'), 'logique des etapes');
  assert.ok(design.includes('v509 : inscription Parent en 3 ecrans'), 'styles des etapes');
  assert.ok(design.includes('html body #authGate.signup-mode .signup-progress span.on{background:#008069!important}'), 'progression verte');
});

test('v510 : connexion avec indicatif, ajouter un proche, ecran partager ma position avant adhesion membre', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('id="loginDial"'), 'indicatif pays sur la connexion');
  assert.ok(html.includes('>Bon retour !') === false && js.includes("'Bon retour !'"), 'titre Bon retour sur la connexion');
  assert.ok(html.includes('id="shareConsentModal"') && html.includes('Partager ma position ?'), 'ecran partager ma position');
  assert.ok(html.includes('Accepter et partager') && html.includes('arrêter le partage à tout moment'), 'acceptation et arret a tout moment');
  assert.ok(js.includes('function askShareConsent()') && js.includes('function resolveShareConsent(ok)'), 'logique ecran partage');
  assert.ok(js.includes('const okShare=await askShareConsent();'), 'ecran partage avant adhesion du membre');
  assert.ok(js.includes('function loginPhone()'), 'telephone connexion avec indicatif');
  assert.ok(design.includes('v510 : suite maquette'), 'styles suite maquette');
  assert.ok(design.includes('html body #addMemberModal .prov-box{'), 'boite code provisoire stylisee');
});

test('v511 : logo bien visible et fleches retour/langue professionnelles', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('id="signupTopbar"') && html.includes('class="back-btn signup-back"'), 'barre retour/langue');
  assert.ok(html.includes('polyline points="15 18 9 12 15 6"'), 'fleche retour vectorielle propre');
  assert.ok(html.includes('id="signupLangCode"') && html.includes('class="lang-globe"') && html.includes('class="lang-caret"'), 'bouton langue avec globe et chevron');
  assert.ok(!html.includes('FR ⌄'), 'plus de chevron texte brut');
  assert.ok(design.includes('v511 : logo bien visible'), 'styles v511');
  assert.ok(design.includes('html body #authGate#authGate.signup-mode .auth-logo-img{') && design.includes('height:64px!important;max-width:250px!important'), 'logo inscription bien visible');
  assert.ok(design.includes('align-self:center!important;width:100%!important;margin:0 0 8px!important'), 'logo centre');
  assert.ok(js.includes("const lc=$('#signupLangCode'); if(lc) lc.textContent=signupLang.toUpperCase();"), 'changement de langue met a jour le code');
});

test('v512 : bouton retour sur etape 2 et 3, boutons verts, bas de page connexion masque en inscription', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(!html.includes('id="signupBack2"') && !html.includes('id="signupBack3"'), 'aucun bouton retour en bas');
  assert.ok(html.includes('id="parentBackBtn"'), 'retour en haut a gauche conserve');
  assert.ok(design.includes('v512 : bouton Retour sur chaque etape'), 'styles v512');
  assert.ok(design.includes('html body #authGate#authGate#authGate .auth-card :is(.primary-btn,.signup-next,.auth-login-btn),'), 'boutons auth verts prioritaires');
  assert.ok(design.includes('background:#008069!important;background-color:#008069!important;background-image:none!important;'), 'vert Zely Live');
  assert.ok(design.includes('html body #authGate#authGate#authGate.signup-mode #authSep,') && design.includes('html body #authGate#authGate#authGate.signup-mode #toggleParentLogin{display:none!important}'), 'bas de page connexion masque en inscription');
  assert.ok(design.includes('.signup-back-link{'), 'style bouton retour');
  assert.ok(design.includes(':-webkit-autofill'), 'champ autofill non bleu');
});

test('v513 : aucun bip ni alerte de deplacement quand utilisateur deconnecte', () => {
  const js = read('js/app.js');
  assert.ok(js.includes('function alertsAllowed(){'), 'garde de session');
  assert.ok(js.includes("if(!authToken || selfLoggedOut) return false;"), 'refus si pas de jeton ou deconnecte');
  assert.ok(js.includes("if(gate && !gate.classList.contains('hidden')) return false;"), 'refus sur ecran de connexion');
  assert.ok(js.includes("function beep(freq=880, force=false){\n  if(!alertsAllowed()) return;"), 'beep coupe hors session');
  assert.ok(js.includes("function messageBeep(){\n  if(!alertsAllowed()) return;"), 'messageBeep coupe hors session');
  assert.ok(js.includes("function tick(){\n  if(!alertsAllowed()) return;"), 'simulation et alertes coupees hors session');
  assert.ok(js.includes("function addAlert(type, title, body){\n  if(!alertsAllowed()) return;"), 'aucune alerte hors session');
  assert.ok(js.includes("function showSysNotif(title, body, tag, url){\n  try{\n    if(!alertsAllowed()) return;"), 'aucune notification hors session');
  assert.ok(js.includes("function applyRealFix(pos){\n  if(!alertsAllowed()) return;"), 'GPS ignore hors session');
  assert.ok(js.includes("if(!alertsAllowed()) return; // v513 : deconnecte = aucune banniere/toast/son ni bip"), 'push ignore hors session');
  assert.ok(js.includes("async function logout(){\n  selfLoggedOut=true; selfNetDown=false;\n  try{ stopAudioNow(); }catch(e){}"), 'logout coupe le son immediatement');
  assert.ok(js.includes('function stopAudioNow(){'), 'arret du moteur audio');
});

test('v514 : page connexion affiche telephone, mot de passe et bouton Se connecter sur un seul ecran', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(js.includes("if(login){ [1,2,3].forEach(i=>{ const el=$('#signupStep'+i); if(el) el.classList.remove('hidden'); }); }"), 'tous les blocs visibles en connexion');
  assert.ok(js.includes("else showSignupStep(1);"), 'inscription toujours en 3 etapes');
  assert.ok(design.includes('html body #authGate#authGate:not(.signup-mode) #signupStep1,'), 'CSS connexion affiche les blocs');
  assert.ok(design.includes('html body #authGate#authGate:not(.signup-mode) .signup-next,'), 'boutons Continuer masques en connexion');
});

test('v515 : Bon retour personnalise avec le nom utilisateur', () => {
  const js = read('js/app.js');
  assert.ok(js.includes("function lastUserName(){"), 'nom utilisateur memorise');
  assert.ok(js.includes("function bonRetourMsg(a){"), 'message Bon retour personnalise');
  assert.ok(js.includes("return nm?('Bon retour '+nm+' !'):'Bon retour !';"), 'format Bon retour xxx !');
  assert.ok(js.includes("t.innerHTML=login?(nm?'Bon retour '+escHtml(nm)+' !':'Bon retour !')"), 'titre connexion personnalise');
  assert.ok(js.includes("enterRealApp([bonRetourMsg(r.account)]);"), 'toast connexion parent personnalise');
  assert.ok(js.includes("enterRealApp([bonRetourMsg(r.account),'Votre famille Zely Live est à jour.']);"), 'toast connexion membre personnalise');
});

test('v516 : inscription en 3 pages independantes avec page Confirmation claire', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(design.includes('html body #authGate#authGate#authGate.signup-mode .signup-step:not(.hidden){display:flex!important;flex-direction:column!important}'), 'une seule etape visible a la fois');
  assert.ok(design.includes('html body #authGate#authGate#authGate.signup-mode .signup-step.hidden{display:none!important}'), 'etapes masquees vraiment cachees');
  assert.ok(!design.includes('html body #authGate#authGate#authGate.signup-mode #signupStep2,'), 'plus de regle qui force les etapes 2 et 3 visibles');
  assert.ok(html.includes('id="signupSummary"') && html.includes('id="signupSumName"') && html.includes('id="signupSumPhone"') && html.includes('id="signupSumBirth"'), 'recapitulatif sur la page 3');
  assert.ok(js.includes('function fillSignupSummary(){'), 'remplissage du recapitulatif');
  assert.ok(js.includes("if(signupStep===3){ fillSignupSummary(); }"), 'recapitulatif actualise a l etape 3');
  assert.ok(html.includes('class="signup-edit" data-edit-step="1"') && html.includes('class="signup-edit" data-edit-step="2"'), 'boutons Modifier');
  assert.ok(design.includes('v516 : inscription en 3 pages independantes'), 'styles v516');
  assert.ok(design.includes('overflow-y:auto!important;overscroll-behavior:contain!important'), 'defilement interne si petit ecran');
});

test('v517 : page Connexion sans recapitulatif inscription', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v517 : masquer le recapitulatif inscription sur la page Connexion'), 'styles v517');
  assert.ok(design.includes('html body #authGate#authGate:not(.signup-mode) .signup-summary{display:none!important}'), 'recapitulatif masque en connexion');
});

test('v518 : bouton Retour du bas retire (Retour en haut conserve)', () => {
  const html = read('index.html');
  assert.ok(!html.includes('signup-back-link'), 'plus de bouton retour en bas');
  assert.ok(!html.includes('id="signupBack2"') && !html.includes('id="signupBack3"'), 'boutons bas supprimes');
  assert.ok(html.includes('id="parentBackBtn"'), 'bouton retour en haut present');
});

test('v519 : mot de passe affiche sur une seule ligne', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(js.includes("peek.style.whiteSpace='nowrap';"), 'apercu sur une ligne');
  assert.ok(js.includes("peek.style.height=ch+'px';") && js.includes("peek.style.lineHeight=ch+'px';"), 'hauteur alignee sur le champ');
  assert.ok(design.includes('v519 : mot de passe affiche sur une seule ligne'), 'styles v519');
  assert.ok(design.includes('.auth-card .pwd-wrap.peeking input.auth-input,'), 'champ masque pendant l apercu');
  assert.ok(design.includes('white-space:nowrap!important;overflow:hidden!important;text-overflow:clip!important;'), 'pas de retour a la ligne');
});

test('v521 : bouton Afficher toujours visible au-dessus de l apercu mot de passe', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v521 : le bouton Afficher/Masquer reste toujours visible'), 'styles v521');
  assert.ok(design.includes('visibility:visible!important;opacity:1!important;pointer-events:auto!important;'), 'bouton toujours visible');
  assert.ok(design.includes('z-index:20!important;background:#FFFFFF!important;'), 'bouton au-dessus de l apercu');
  assert.ok(design.includes('max-width:calc(100% - 86px)!important;'), 'apercu ne recouvre plus le bouton');
});

test('v524 : le bouton Afficher/Masquer garde toujours son texte apres clic', () => {
  const js = read('js/app.js');
  assert.ok(js.includes("if(_pt) _pt.textContent=show?'Masquer':'Afficher';"), 'texte mis a jour');
  assert.ok(js.includes("else btn.textContent=show?'Masquer':'Afficher';"), 'fallback texte');
  assert.ok(!js.includes('btn.innerHTML=show?EYE_OPEN_SVG:EYE_OFF_SVG;'), 'plus de remplacement du bouton par une icone masquee');
});

test('v525 : langues disponibles par glissement horizontal (FR / EN / AR)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('id="signupLangMenu"') && html.includes('id="signupLangTrack"'), 'menu glissable');
  assert.ok(html.includes('data-lang="fr"') && html.includes('data-lang="en"') && html.includes('data-lang="ar"'), '3 langues disponibles');
  assert.ok(js.includes('function openSignupLangMenu(') && js.includes('function initSignupLangMenu('), 'logique du selecteur');
  assert.ok(js.includes('const SIGNUP_LANGS=') && js.includes("t.addEventListener('scroll',"), 'langues glissables');
  assert.ok(design.includes('v525 : choix de langue par glissement horizontal'), 'styles v525');
  assert.ok(design.includes('scroll-snap-type:x mandatory!important'), 'arret sur chaque langue');
});

test('v526 : fenetre Mot de passe oublie professionnelle au style Zely Live', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v526 : fenetre Mot de passe oublie / validation Parent au style Zely Live'), 'styles v526');
  assert.ok(design.includes('html body #forgotModal#forgotModal#forgotModal .modal-card.forgot-card,'), 'carte arrondie et propre');
  assert.ok(design.includes('background:#E7FCE3!important;color:#008069!important;'), 'icone verte');
  assert.ok(design.includes('html body #forgotModal#forgotModal#forgotModal .forgot-spin{'), 'spinner vert');
  assert.ok(design.includes('html body #forgotModal#forgotModal#forgotModal #forgotStep2 .link-btn{'), 'bouton Changer de numero style');
  assert.ok(design.includes('html body #resetApproveModal#resetApproveModal#resetApproveModal .reset-approve-actions button{'), 'boutons validation Parent');
});

test('v527 : bouton Afficher et apercu comme iPhone dans Mot de passe oublie', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('data-pwd-eye="forgotNewPwd"') && html.includes('data-pwd-eye="forgotNewPwd2"'), 'boutons Afficher sur les deux champs');
  assert.ok(html.includes('class="field-label pwd-wrap">Nouveau mot de passe') && html.includes('class="field-label pwd-wrap">Confirmer le nouveau mot de passe'), 'champs prets pour l apercu');
  assert.ok(design.includes('v527 : champs mot de passe oublie - bouton Afficher toujours visible'), 'styles v527');
  assert.ok(design.includes('html body #forgotModal#forgotModal#forgotModal .pwd-eye{'), 'bouton Afficher style');
  assert.ok(design.includes('html body #forgotModal#forgotModal#forgotModal .pwd-wrap.peeking input.auth-input,'), 'apercu dernier caractere actif');
});

test('v528 : un seul message Bon retour et pas de connexion en double', () => {
  const js = read('js/app.js');
  assert.ok(js.includes('v528 : jamais deux fois le meme message'), 'dedoublonnage des toasts');
  assert.ok(js.includes("if(b && b.textContent===title && (sp?sp.textContent:'')===body) c.remove();"), 'meme message retire');
  assert.ok(js.includes("if(window._parentAuthSubmitting) return;\n  const phone=parentAuthMode==='login'?loginPhone():signupPhone();"), 'garde anti double clic');
  assert.ok(js.includes('window._parentAuthSubmitting=false;'), 'garde relachee apres connexion');
});

test('v529 : liste des langues verticale et defilante', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v529 : liste des langues verticale et defilante'), 'styles v529');
  assert.ok(design.includes('html body #authGate#authGate#authGate .signup-lang-track{'), 'piste verticale');
  assert.ok(design.includes('flex-direction:column!important'), 'langues empilees verticalement');
  assert.ok(design.includes('overflow-y:auto!important;overflow-x:hidden!important'), 'defilement vertical');
  assert.ok(design.includes('scroll-snap-type:y mandatory!important'), 'arret vertical sur chaque langue');
  assert.ok(js.includes('t.scrollTop=') && js.includes('e.clientY'), 'glisser vertical souris');
  assert.ok(js.includes('function centeredLangIndex(){'), 'selection de la langue centree');
});

test('v530 : croix de fermeture visible sur les fenetres Mot de passe oublie et validation Parent', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v530 : croix de fermeture visible sur Mot de passe oublie'), 'styles v530');
  assert.ok(design.includes("background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2354656F'"), 'croix dessinee en SVG');
  assert.ok(design.includes('html body #forgotModal#forgotModal#forgotModal .geo-modal-x svg,'), 'ancienne icone masquee');
});

test('v531 : selecteur de langue sans erreur JS et coins arrondis Mot de passe oublié', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(js.includes("$$('#signupLangDots i').forEach((d,i)=>d.onclick=()=>{ applySignupLang(SIGNUP_LANGS[i]); scrollLangTo(SIGNUP_LANGS[i],true); });"), 'selecteur de langue initialise sans erreur');
  assert.ok(design.includes('v531 : coins arrondis prioritaires sur Mot de passe oublie'), 'coins arrondis');
});

test('v533 : icone cadenas moderne et fermeture sobre sur Mot de passe oublie', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/>'), 'icone cadenas moderne');
  const fm=html.slice(html.indexOf('id="forgotModal"'), html.indexOf('id="resetApproveModal"'));
  assert.ok(!fm.includes('M232,98.36C230.73,136.92,198.67,168,160.09,168'), 'ancienne cle enfantine retiree de Mot de passe oublie');
  assert.ok(design.includes('v533 : icone cadenas moderne + fermeture sobre'), 'styles v533');
  assert.ok(design.includes('flex:0 0 34px!important;width:34px!important;height:34px!important;'), 'fermeture discrete 34px');
  assert.ok(design.includes("stroke='%23667781' stroke-width='1.9'"), 'croix fine et elegante');
});

test('v534 : liste des langues 20% plus petite et textes cliquables', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v534 : liste des langues 20% plus compacte + textes cliquables'), 'styles v534');
  assert.ok(design.includes('width:min(164px,calc(100% - 28px))!important'), 'largeur reduite de 20%');
  assert.ok(design.includes('flex:0 0 33px!important;height:33px!important;min-height:33px!important'), 'lignes reduites de 20%');
  assert.ok(design.includes('pointer-events:auto!important;cursor:pointer!important'), 'textes cliquables');
  assert.ok(js.includes('if(!_pd.moved){ _pd.moved=true; t.classList.add(\'dragging\'); try{ t.setPointerCapture(_pd.pid); }catch(_){} }'), 'capture uniquement pendant le glissement');
});


test('v536 : fenetre localisation non repetee a chaque demarrage', () => {
  const js = read('js/app.js');
  assert.ok(!js.includes("localStorage.removeItem('zely_onboarded_v1')"), 'drapeau accueil conserve apres deconnexion');
  assert.ok(js.includes('const alreadyGranted=()=>new Promise(res=>{'), 'verification permission existante');
  assert.ok(js.includes("navigator.permissions.query({name:'geolocation'}).then(p=>res(p&&p.state==='granted'))"), 'localisation deja autorisee detectee');
  assert.ok(js.includes("if(granted){ try{ localStorage.setItem(LS_ONB,'1'); }catch(e){} return; }"), 'onboarding marque comme fait');
});
test('v537 : liste des lieux compacte comme avant, alignee et sans debordement', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(!js.includes('class="place-main"') && !js.includes('class="place-alert-toggle"'), 'ancienne structure compacte retablie');
  assert.ok(js.includes('class="place-card-head" style="display:flex;align-items:center;gap:10px"'), 'ligne unique comme avant');
  assert.ok(design.includes('v537 : liste des Lieux compacte comme avant'), 'styles v537');
  assert.ok(design.includes('flex-wrap:nowrap!important'), 'pas de retour a la ligne');
  assert.ok(design.includes('width:34px!important;min-width:34px!important;max-width:34px!important;height:34px!important'), 'bouton Naviguer rond fixe');
  assert.ok(design.includes('.place-nav-btn span{display:none!important}'), 'Naviguer en icone seule');
});

test('v538 : en-tete Modifier le lieu sans chevauchement titre et fermeture', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v538 : en-tete Modifier le lieu propre, sans chevauchement'), 'styles v538');
  assert.ok(design.includes('padding:12px 56px 12px 14px!important'), 'espace reserve au bouton fermer');
  assert.ok(design.includes('white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;'), 'titre tronque proprement');
  assert.ok(design.includes("stroke='%23008069' stroke-width='2.1'"), 'croix fine et lisible');
  assert.ok(design.includes('width:36px!important;height:36px!important;min-width:36px!important;min-height:36px!important;flex:0 0 36px!important;'), 'bouton fermer discret');
});

test('v539 : infos rapides 5 s, pas/vitesse, espacement controles carte, deconnexion et retour Reglages', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('<span>Nombre de pas</span><strong id="sheetSteps">0 pas</strong>'), 'pas a la place de vitesse sur la fiche');
  assert.ok(!html.includes('id="sheetSpeed"'), 'plus de vitesse dans la fiche membre');
  assert.ok(js.includes('function memberTodaySteps(m){'), 'calcul des pas du jour');
  assert.ok(js.includes('quickTimer=setTimeout(hideQuickMember,5000);'), 'fiche rapide 5 secondes');
  assert.ok(design.includes('html body #quickMember .q-timer{animation-duration:5s!important}'), 'barre minuteur 5 s');
  assert.ok(js.includes('vitesse · max '), 'vitesse dans les statistiques du trajet');
  assert.ok(design.includes('bottom:calc(185.7px + env(safe-area-inset-bottom,0px))!important'), '1,5 mm entre Ma position et zoom mobile');
  assert.ok(design.includes('bottom:calc(99.7px + env(safe-area-inset-bottom,0px))!important'), '1,5 mm entre Ma position et zoom PC');
  assert.ok(design.includes('top:-0.7mm!important'), 'bouton Se deconnecter remonte de 0,7 mm');
  assert.ok(design.includes('v539 : infos rapides 5 s'), 'styles v539');
  assert.ok(design.includes('html body #settingsModal#settingsModal#settingsModal .modal-card .zset-head .zset-back{'), 'cercle fleche retour Reglages');
});

test('v541 : bouton Ma position separe du zoom de 1,5 mm sur tous les ecrans', () => {
  const js = read('js/app.js');
  assert.ok(js.includes('function positionLocateAboveZoom(){'), 'calcul exact de la position');
  assert.ok(js.includes('const gap=1.5*96/25.4;'), '1,5 mm en pixels CSS');
  assert.ok(js.includes("loc.style.setProperty('bottom', bottom.toFixed(2)+'px', 'important');"), 'position appliquee');
});

test('v542 : fiche membre 5 s sur photo/bulle carte, carte rapide retiree, deconnexion -5 mm, temperature a droite du lieu', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('html body #quickMember{display:none!important}'), 'carte rapide retiree');
  assert.ok(js.includes('selectMember(m.id,true,5000);'), 'photo membre sur la carte affiche la fiche 5 secondes');
  assert.ok(js.includes('closeMapBubble(); selectMember(id,true,5000);'), 'bulle info membre affiche la fiche 5 secondes');
  assert.ok(js.includes('if(sheetAutoTimer){ clearTimeout(sheetAutoTimer); sheetAutoTimer=null; }'), 'minuteur fiche membre');
  assert.ok(js.includes('autoHideMs=0'), 'parametre masquage automatique');
  assert.ok(design.includes('top:-5mm!important'), 'bouton deconnexion remonte de 5 mm');
  assert.ok(html.includes('id="sheetTemp"') && js.includes("_tmpEl.textContent=Math.round(w.t)+'°C';"), 'temperature dans la fiche membre');
  assert.ok(design.includes('html body #memberSheet .sheet-loc-row .sheet-temp{'), 'temperature a droite du lieu');
  assert.ok(design.includes('v542 : fiche membre 5 s sur photo/bulle carte'), 'styles v542');
});

test('v543 : deconnexion +1 cm, Configurer alertes avec bouton play, cases a choix dans les alertes', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('<strong>Configurer alertes</strong>'), 'texte Configurer alertes');
  assert.ok(html.includes('class="zplay"') && !html.includes('<label class="switch zswitch"><input type="checkbox" id="zMasterAlerts"'), 'switch remplace par bouton play');
  assert.ok(design.includes('top:-15mm!important'), 'deconnexion remontee de 1 cm de plus');
  assert.ok(design.includes('html body #settingsModal#settingsModal#settingsModal .zcard.zrow .zplay{'), 'style bouton play');
  assert.ok(design.includes('#setPageAlerts .set-toggles .check input[type="checkbox"]{'), 'cases a choix dans alertes');
  assert.ok(design.includes('appearance:auto!important;-webkit-appearance:checkbox!important;'), 'vraies cases a cocher');
});

test('v544 : un seul bouton Retour dans Reglages, contextuel', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v544 : un seul bouton Retour dans Reglages'), 'styles v544');
  assert.ok(design.includes('html body #settingsModal#settingsModal#settingsModal .zback{'), 'doublon masque');
  assert.ok(js.includes("if(cur!=='home'){ showPage('home'); refresh(); return; }"), 'fleche du haut revient a la page Reglages');
});

test('v545 : page Configurer alertes professionnelle, compacte et lisible', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('class="zset-sub"'), 'sous-titre de la page');
  assert.ok(design.includes('v545 : page Configurer alertes - design professionnel'), 'styles v545');
  assert.ok(design.includes('html body #settingsModal#settingsModal#settingsModal #setPageAlerts .set-km-slider{'), 'sliders compacts');
  assert.ok(design.includes('grid-template-columns:20px 1fr!important'), 'liste alertes alignee');
  assert.ok(design.includes('font-size:11.5px!important;font-weight:400!important;line-height:1.45!important'), 'aides compactes');
});

test('v546 : X de fermeture des Reglages agrandi de 20 %', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v546 : X de fermeture des Reglages agrandi de 20 %'));
  assert.ok(design.includes('flex:0 0 43px!important;width:43px!important;height:43px!important'));
  assert.ok(design.includes('background-size:18px 18px!important'));
});

test('v547 : bouton Se deconnecter reduit horizontalement de 20 %', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v547 : bouton Se deconnecter reduit horizontalement de 20 %'));
  assert.ok(design.includes('width:80%!important;max-width:80%!important;'));
});

test('v548 : Reglages PC fixe, seul le contenu defile, page derriere bloquee', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v548 : Reglages sur PC - volet fixe plein ecran'), 'styles v548');
  assert.ok(design.includes('html:has(#settingsModal:not(.hidden)), body:has(#settingsModal:not(.hidden)){overflow:hidden!important'));
  assert.ok(design.includes('overscroll-behavior:contain!important'));
  assert.ok(design.includes('height:100vh!important;height:100dvh!important;max-height:100dvh!important'));
});
test('v549 : bouton Configurer alertes = chevron vert Zely', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('class="zplay"') && html.includes('d="M9 5l7 7-7 7"'), 'chevron dans bouton zplay');
  assert.ok(!html.includes('<path d="M8 5v14l11-7z" fill="currentColor"/>'), 'ancien triangle retire');
  assert.ok(design.includes('v549 : bouton Configurer alertes = chevron vert'), 'styles v549');
  assert.ok(design.includes('fill:none!important;stroke:#008069!important'), 'chevron vert');
});

test('v550 : Reglages PC sans volet lateral, fenetre centree, login masque', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v550 : Reglages sur PC - suppression du volet lateral'), 'styles v550');
  assert.ok(design.includes('html body #authGate.hidden{display:none!important}'), 'authGate masque');
  assert.ok(design.includes('width:min(470px,96vw)!important;max-width:470px!important'), 'fenetre centree');
  assert.ok(design.includes('background:rgba(17,27,33,.48)!important'), 'fond opaque');
  assert.ok(design.includes('height:min(900px,94dvh)!important;max-height:94dvh!important'), 'hauteur limitee ecran');
});

test('v551 : authGate masque par priorite maximale', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v551 : la page de connexion masquee (.hidden) reste vraiment masquee'));
  assert.ok(design.includes('html body #authGate#authGate#authGate.hidden,'));
  assert.ok(design.includes('display:none!important;'));
});

test('v552 : interrupteur Grand texte retire de la page Configurer alertes', () => {
  const html = read('index.html');
  assert.ok(!html.includes('id="setBigText"'));
  assert.ok(!html.includes('Grand texte'));
});

test('v553 : page Configurer alertes compacte, sans defilement, tout visible', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v553 : page Configurer alertes sur une seule page'));
  assert.ok(design.includes('min-height:20px!important;height:20px!important'));
  assert.ok(design.includes('width:min(640px,96vw)!important;max-width:640px!important'));
  assert.ok(design.includes('grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important'));
});

test('v555 : bouton Aujourd hui retire de la page Alertes', () => {
  const html = read('index.html');
  assert.ok(!html.includes('id="btnToday"'));
  assert.ok(html.includes('id="btnClearAlerts"'));
});

test('v556 : bouton + visible dans l en-tete Famille pour ajouter un membre', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('id="btnAddMemberFromView" type="button" title="Ajouter un proche" aria-label="Ajouter un proche">+</button>'));
  assert.ok(!html.includes('id="btnAddMemberFromView" type="button" title="Ajouter un proche" aria-label="Ajouter un proche" style="display:none'));
  assert.ok(design.includes("v556 : bouton + dans l'en-tete Famille"));
  assert.ok(design.includes('#btnAddMemberFromView#btnAddMemberFromView.add-relative-btn:not(.hidden)'));
});

test('v557 : telephone dans le bandeau Modifier un membre + cercle photo agrandi', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('id="meTitlePhone"'));
  assert.ok(js.includes('updateMeTitlePhone(f.phone)'));
  assert.ok(js.includes('updateMeTitlePhone(mp.value)'));
  assert.ok(design.includes('v557 : telephone visible a droite du nom'));
  assert.ok(design.includes('width:140px!important;height:140px!important'));
});

test('v558 : cercle photo agrandi dans Modifier un membre', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v558 : cercle photo encore plus grand'));
  assert.ok(design.includes('width:180px!important;height:180px!important'));
  assert.ok(design.includes('width:132px!important;height:132px!important'));
});

test('v559 : fenetre Ajouter un membre remise au propre', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v559 : fenetre Ajouter un membre remise au propre'));
  assert.ok(design.includes('#addMemberModal #amStepForm'));
  assert.ok(design.includes('padding:16px 20px 20px!important'));
});

test('v560 : boutons de la fenetre Ajouter un membre en vert Zely Live', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v560 : boutons de la fenetre Ajouter un membre'));
  assert.ok(design.includes('color:#008069!important;-webkit-text-fill-color:#008069!important;font-weight:600!important'));
});

test('v561 : cercle photo tres grand + bouton Retirer sans bleu', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v561 : cercle photo tres grand'));
  assert.ok(design.includes('width:232px!important;height:232px!important'));
  assert.ok(design.includes('width:160px!important;height:160px!important'));
});

test('v562 : cercle photo 300 px PC / 190 px mobile, parfaitement rond', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v562 : cercle photo encore plus grand'));
  assert.ok(design.includes('width:300px!important;height:300px!important'));
  assert.ok(design.includes('width:190px!important;height:190px!important'));
  assert.ok(design.includes('aspect-ratio:1/1!important'));
});

test('v563 : libelle Connexion Membre remplace par Entrer nouveau mot de passe', () => {
  const html = read('index.html');
  assert.ok(html.includes('Entrer nouveau mot de passe *<input id="memberPassword"'));
  assert.ok(!html.includes('Mot de passe *<input id="memberPassword"'));
});

test('v564 : cercle photo revenu a 140 px / 112 px et Derniers passages retire de Modifier un membre', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(!html.includes('meControlLogWrap'), 'bloc Derniers passages retire');
  assert.ok(!html.includes('Derniers passages'), 'libelle Derniers passages retire');
  assert.ok(design.includes('v564 : cercle arrondi a la bonne taille'));
  assert.ok(design.includes('width:140px!important;height:140px!important'));
  assert.ok(design.includes('width:112px!important;height:112px!important'));
});

test('v565 : fenetre Partager ma position visible au-dessus de la connexion pour rejoindre la famille', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v565 : fenetre Partager ma position AU-DESSUS de la connexion'));
  assert.ok(design.includes('#shareConsentModal{z-index:7200!important}'));
  assert.ok(design.includes('#shareConsentModal.hidden{display:none!important}'));
});

test('v566 : plus de bulles techniques sur le serveur pour l utilisateur', () => {
  const js = read('js/app.js');
  assert.ok(!js.includes('Modifié sur le serveur'));
  assert.ok(!js.includes('Supprimé sur le serveur'));
  assert.ok(js.includes("toast('Modifications enregistrées', name)"));
});

test('v567 : fiches en attente sans gras', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v567 : fiches en attente sans gras'));
  assert.ok(design.includes('#membersPendingList .pending-card .m-name'));
  assert.ok(design.includes('font-weight:500!important;font-size:15px!important'));
});

test('v568 : ecran Bienvenue compact, sans avatars, personnalise avec le nom', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(!html.includes('welcome-img'), 'image avatars retiree');
  assert.ok(html.includes('id="welcomeTitle"') && html.includes('id="welcomeText"'));
  assert.ok(js.includes("('Bonjour '+nm+', bienvenue !')"));
  assert.ok(js.includes('await showWelcome(r.account&&(r.account.prenom||r.account.nom)'));
  assert.ok(design.includes('v568 : fenetre Bienvenue compacte'));
  assert.ok(design.includes('#welcomeModal.hidden{display:none!important}'));
});

test('v569 : la fenetre Bienvenue se ferme correctement apres Commencer', () => {
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(design.includes('v569 : fermeture fiable de la fenetre Bienvenue'));
  assert.ok(js.includes("wm.style.display='none'"));
  assert.ok(js.includes("wm.style.display='grid'"));
});

test('v570 : bouton Copier code et telephone dans l invitation', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('id="btnCopyProvBoth"'));
  assert.ok(html.includes('Copier code et téléphone'));
  assert.ok(js.includes("$('#btnCopyProvBoth').onclick"));
  assert.ok(js.includes("'Téléphone : '+inv.phone"));
  assert.ok(design.includes('v570 : bouton Copier code et telephone'));
});

test('v571 : Connexion Membre compacte sur mobile + croix Partager ma position a droite', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v571 : Connexion Membre compacte'));
  assert.ok(design.includes('#shareConsentModal .sheet-close'));
  assert.ok(design.includes('top:12px!important;right:12px!important'));
  assert.ok(design.includes('height:38px!important;max-width:165px!important'));
});

test('v572 : fenetre de confirmation avant suppression d un membre', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('id="confirmDeleteMemberModal"'));
  assert.ok(html.includes('id="confirmDeleteMemberOk"'));
  assert.ok(html.includes('id="confirmDeleteCancel"'));
  assert.ok(js.includes('function deleteEditingMember()'));
  assert.ok(js.includes("openModal('confirmDeleteMemberModal')"));
  assert.ok(design.includes('v572 : fenetre de confirmation avant suppression'));
});

test('v573 : fenetre Nouveau code provisoire au-dessus de Modifier un membre', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v573 : fenetre Nouveau code provisoire visible AU-DESSUS'));
  assert.ok(design.includes('#newCodeModal{z-index:2500!important}'));
});

test('v574 : messagerie professionnelle (en-tete, bulles, puces rapides, champ)', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v574 : refonte professionnelle de la messagerie'));
  assert.ok(design.includes('#chatView .chat-x{display:none!important}'));
  assert.ok(design.includes('background:#DDF3E6!important;border-color:#C8E8D6!important'));
  assert.ok(design.includes('#chatQuickReplies.chat-quick-replies'));
});

test('v575 : finitions messagerie pro (fleches fines, menu v retire, reponses rapides entieres)', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('id="btnChatBack"') && html.includes('polyline points="15 18 9 12 15 6"'));
  assert.ok(js.includes("'Discussion privée':'Discussion de groupe'"));
  assert.ok(design.includes('v575 : finitions messagerie'));
  assert.ok(design.includes('#chatBox .msg .msg-tools{display:none!important}'));
  assert.ok(design.includes('flex-wrap:wrap!important;overflow:visible!important'));
});

test('v576 : liste des discussions sans gras ni bleu', () => {
  const design = read('css/design.css');
  const js = read('js/app.js');
  assert.ok(design.includes('v576 : liste des discussions sans gras ni bleu'));
  assert.ok(design.includes('#chatConvList .conv-row .conv-name'));
  assert.ok(js.includes("'Discussion privée':'Discussion de groupe'"));
});

test('v577 : liste discussions sans gras ni bleu avec selecteur prioritaire', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v577 : liste des discussions - priorite maximale'));
  assert.ok(design.includes('#app #panel .view[data-view="messages"] #chatConvList .conv-name'));
});

test('v578 : gras et bleu retires aussi dans les sources CSS de la liste', () => {
  const simple = read('css/simple.css');
  const styles = read('css/styles.css');
  const design = read('css/design.css');
  assert.ok(!/\.conv-name\{color:#14204A[^}]*font-weight:700/.test(simple));
  assert.ok(simple.includes('.conv-name{color:#111B21!important;font-weight:500!important}'));
  assert.ok(styles.includes('[data-view="messages"] .conv-name{color:#111B21;font-size:15.5px;font-weight:500}'));
  assert.ok(design.includes('v578 : suppression definitive du gras/bleu'));
});

test('v579 : barre Messages avec titre Zely Live message et X de fermeture a droite', () => {
  const design = read('css/design.css');
  const js = read('js/app.js');
  assert.ok(design.includes('v579 : page Messages'));
  assert.ok(design.includes('content:"Zely Live message"!important'));
  assert.ok(design.includes('font-size:24px!important'));
  assert.ok(design.includes('content:"\\2715"'));
  assert.ok(js.includes("currentViewName()==='messages'") && js.includes("switchView('accueil',{skipHistory:true,clean:true})"));
});

test('v580 : 2e photo ouvre la fiche 5 s + reaction alerte notifie le membre concerne', () => {
  const js = read('js/app.js');
  const srv = read('server.js');
  assert.ok(js.includes("closeMapBubble(); selectMember(id,true,5000); return;"));
  assert.ok(js.includes('async function reactToAlert'));
  assert.ok(js.includes("/api/alerts/'+encodeURIComponent(a._sid)+'/react"));
  assert.ok(srv.includes("route.match(/^\\/api\\/alerts\\/([\\w-]+)\\/react$/)"));
  assert.ok(srv.includes('Réaction de '));
  assert.ok(srv.includes("accountId:target.id,reactorId:me.id,alertId:al.id,noReact:true"));
});

test('v580 : l emetteur ne recoit pas l alerte de sa propre reaction', () => {
  const srv = read('server.js');
  assert.ok(srv.includes("a.type!=='reaction'||a.reactorId!==me.id"));
  const design = read('css/design.css');
  assert.ok(design.includes('Zely Live message'));
  assert.ok(design.includes('font-size:24px!important'));
});

test('v581 : boutons Modifier remplaces par une pastille ronde crayon', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(!html.includes('>Modifier</button>'), 'plus de texte Modifier dans les boutons');
  assert.ok((html.match(/class="signup-edit" data-edit-step="[12]"/g)||[]).length===4);
  assert.ok((html.split('<use href="#zi-edit"></use>').length-1)>=3);
  assert.ok(design.includes('v581 : boutons Modifier = pastille ronde crayon'));
  assert.ok(design.includes('border-radius:50%!important') && design.includes('background:#F4FBF7!important'));
});

test('v582 : en-tete uniforme - titre a gauche, X a droite sur toutes les pages', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v582 : en-tete uniforme sur toutes les pages'));
  assert.ok(design.includes('html body #app #panel#panel#panel .brandbar::before{'));
  assert.ok(design.includes('content:"Zely Live message"!important'));
  assert.ok(design.includes('content:"\\2715"'));
});

test('v583 : boutons Modifier en pastille verte avec crayon et texte', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const design = read('css/design.css');
  assert.ok(html.includes('<use href="#zi-edit"></use></svg><span>Modifier</span></button>'), 'recapitulatif : crayon + Modifier');
  assert.ok(js.includes('class="fam-edit" data-act="edit" title="Modifier ce membre" aria-label="Modifier ce membre">${uiIcon(\'edit\')}<span>Modifier</span></button>'), 'liste famille : crayon + Modifier');
  assert.ok(design.includes('v583 : boutons Modifier = pastille verte arrondie'));
  assert.ok(design.includes('linear-gradient(135deg,#16B364 0%,#008069 100%)'));
});

test('v584 : bouton Nouveau message compact et elegant', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v584 : bouton Nouveau message compact'));
  assert.ok(design.includes('#chatListView .chat-list-head .clh-new{'));
  assert.ok(design.includes('height:30px!important;min-height:30px!important;max-height:30px!important'));
});

test('v585 : boutons Modifier reduits de 20 %', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v585 : boutons Modifier reduits de 20 %'));
  assert.ok(design.includes('height:27px!important;min-height:27px!important;max-height:27px!important;'));
  assert.ok(design.includes('font-size:10.5px!important;letter-spacing:0!important;'));
});

test('v586 : menu Plus = Messages a la place d Alertes, titres sans gras', () => {
  const html = read('index.html');
  const design = read('css/design.css');
  assert.ok(html.includes('data-more-nav="messages"'));
  assert.ok(!html.includes('data-more-nav="alertes"'));
  assert.ok(html.includes('<b>Messages</b><small>Discussions de la famille</small>'));
  assert.ok(design.includes('v586 : titres principaux sans gras'));
  assert.ok(design.includes('font-weight:500!important;letter-spacing:-.01em!important;'));
});

test('v587 : compteur Ma famille sans gras', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('.fam-head .fam-count'));
});

test('v588 : Discussions et bouton Nouveau message sur une ligne, bouton reduit de 20 %', () => {
  const design = read('css/design.css');
  assert.ok(design.includes('v588 : Discussions + bouton Nouveau message a droite'));
  assert.ok(design.includes('flex-wrap:nowrap!important'));
  assert.ok(design.includes('height:24px!important;min-height:24px!important;max-height:24px!important;'));
});

test('v589 : en-tetes verts par page, titres noirs, boutons uniformes, cartes, messages, fiche membre, carte et variables de couleur', () => {
  const design = read('css/design.css');
  const html = read('index.html');
  const sw = read('sw.js');
  assert.ok(design.includes('v589 : finition globale'));
  assert.ok(design.includes('--zl-green:#008069'));
  assert.ok(design.includes('--zl-bubble-sent:#DDF3E6'));
  assert.ok(design.includes('--zl-radius:16px'));
  assert.ok(design.includes('.brandbar::before{content:"Lieux"!important}'));
  assert.ok(design.includes('.brandbar::before{content:"Zely Live message"!important'));
  assert.ok(design.includes('#settingsModal#settingsModal#settingsModal#settingsModal .zprivacy strong'));
  assert.ok(design.includes('top:33px!important'));
  assert.ok(design.includes('transform:translateY(5.67px)!important'));
  assert.ok(html.includes('css/design.css?v=596'));
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('zely-cache-v596'));
});

test('v590 : Nouvelle conversation et Transferer - rangees blanches lisibles, en-tete propre sans chevauchement', () => {
  const design = read('css/design.css');
  const html = read('index.html');
  const sw = read('sw.js');
  assert.ok(design.includes('v590 : rangees de conversations des fenetres Nouveau message et Transferer'));
  assert.ok(design.includes('#newChatList .conv-row'));
  assert.ok(design.includes('#forwardList .conv-row'));
  assert.ok(design.includes('v590 : en-tete propre des fenetres Nouvelle conversation et Transferer'));
  assert.ok(design.includes('content:"\\00D7"!important'));
  assert.ok(html.includes('css/design.css?v=596'));
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('zely-cache-v596'));
});

test('v591 : telephone - bande verte du haut masquee quand le panneau couvre l ecran, logo flottant reserve a la carte seule, ordre menu Plus Lieux Messages Agenda Trajets Reglages', () => {
  const design = read('css/design.css');
  const html = read('index.html');
  const sw = read('sw.js');
  assert.ok(design.includes('v591 : telephone - bande verte du haut et logo flottant masques'));
  assert.ok(design.includes('#panel#panel#panel:not(.hidden) ~ #mapwrap{top:0!important}'));
  assert.ok(design.includes('#panel .view.active[data-view="accueil"]'));
  assert.ok(html.includes('data-more-nav=\"lieux\"'));
  assert.ok(html.indexOf('data-more-nav=\"lieux\"') < html.indexOf('data-more-nav=\"messages\"'));
  assert.ok(html.indexOf('data-more-nav=\"messages\"') < html.indexOf('data-more-nav=\"agenda\"'));
  assert.ok(html.indexOf('data-more-nav=\"agenda\"') < html.indexOf('data-more-nav=\"historique\"'));
  assert.ok(html.includes('css/design.css?v=596'));
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('zely-cache-v596'));
});

test('v592 : telephone - la bande verte brandbar disparait sur la Carte propre et sur l accueil', () => {
  const design = read('css/design.css');
  const html = read('index.html');
  const sw = read('sw.js');
  assert.ok(design.includes('v592 : telephone - la bande verte'));
  assert.ok(design.includes('html body.map-clean #app #panel#panel#panel#panel#panel#panel#panel .brandbar{display:none!important}'));
  assert.ok(design.includes(':has(.view.active[data-view="accueil"]) .brandbar'));
  assert.ok(html.includes('css/design.css?v=596'));
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('zely-cache-v596'));
});


test('v593 : le bouton Famille affiche la page au premier appui et la masque au second', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const sw = read('sw.js');
  assert.ok(js.includes('v593 : Famille affiche/masque'));
  assert.ok(js.includes("if(!plusOpen && currentViewName()==='membres'){ switchView('accueil',{clean:true}); return; }"));
  assert.ok(html.includes('js/app.js?v=596'));
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('zely-cache-v596'));
});


test('v594 : fenetre Plus remontee comme Famille, bouton + affiche et masque la fenetre', () => {
  const design = read('css/design.css');
  const html = read('index.html');
  const js = read('js/app.js');
  const sw = read('sw.js');
  assert.ok(js.includes('function toggleMoreSheet(){'));
  assert.ok(js.includes('v594 : le bouton Plus affiche la fenetre au premier appui et la masque au second'));
  assert.ok(js.includes("if(_btnNavPlus) _btnNavPlus.onclick=e=>{ if(e) e.stopPropagation(); toggleMoreSheet(); };"));
  assert.ok(js.includes("if(_btnTopMore) _btnTopMore.onclick=e=>{ if(e) e.stopPropagation(); toggleMoreSheet(); };"));
  assert.ok(html.includes('<h3>Plus</h3>'));
  assert.ok(design.includes('v594 : telephone - fenetre Plus remontee comme Famille'));
  assert.ok(design.includes('top:0!important;') && design.includes('bottom:calc(72px + env(safe-area-inset-bottom,0px))!important'));
  assert.ok(design.includes('html body.map-clean #moreSheet#moreSheet#moreSheet .modal-card.more-card{'));
  assert.ok(html.includes('js/app.js?v=596'));
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('zely-cache-v596'));
});


test('v595 : un seul menu a la fois - chaque bouton ferme l autre fenetre et affiche son propre contenu', () => {
  const js = read('js/app.js');
  const html = read('index.html');
  const sw = read('sw.js');
  assert.ok(js.includes('function _navBottomClick(b){'));
  assert.ok(js.includes("v595 : chaque bouton ferme l'autre fenetre ouverte puis affiche son propre contenu"));
  assert.ok(js.includes("const plusOpen=!!(ms&&!ms.classList.contains('hidden'));"));
  assert.ok(js.includes("if(plusOpen) closeModal('moreSheet');"));
  assert.ok(js.includes("if(!plusOpen && currentViewName()==='membres'){ switchView('accueil',{clean:true}); return; }"));
  assert.ok(js.includes("if(currentViewName()!=='accueil' || !document.body.classList.contains('map-clean')) switchView('accueil',{clean:true});"));
  assert.ok(js.includes("$$('#bottomNav button[data-nav]').forEach(b=>b.onclick=()=>_navBottomClick(b));"));
  assert.ok(js.includes("$$('#mapNav button[data-nav]').forEach(b=>b.onclick=()=>_navBottomClick(b));"));
  assert.ok(html.includes('js/app.js?v=596'));
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('zely-cache-v596'));
});


test('v596 : e-mail de recuperation Parent + code temporaire via Brevo', () => {
  const html = read('index.html');
  const js = read('js/app.js');
  const server = read('server.js');
  const design = read('css/design.css');
  const sw = read('sw.js');
  assert.ok(html.includes('id="acctEmail"') && html.includes('id="acctEmailCode"'), 'e-mail et code a l inscription Parent');
  assert.ok(html.includes('id="btnSignupEmailCode"'), 'bouton recevoir le code');
  assert.ok(html.includes('id="forgotStepEmail"') && html.includes('id="btnForgotEmailReset"'), 'etape code e-mail mot de passe oublie');
  assert.ok(html.includes('id="setEmailCard"') && html.includes('id="btnSendSetEmailCode"') && html.includes('id="btnVerifySetEmail"'), 'e-mail de recuperation dans Reglages');
  const settingsHome = html.match(/id="setPageHome"[\s\S]*?id="setPageFamily"/)[0];
  assert.ok(settingsHome.includes('id="setEmailCard"'), 'carte e-mail directement accessible dans l accueil Reglages (pas de page Compte orpheline)');
  assert.ok(js.includes("'/api/auth/email-code'") && js.includes("'/api/auth/reset-email-password'"), 'appels API e-mail cote client');
  assert.ok(js.includes("'/api/account/email-code'") && js.includes("'/api/account/email-verify'"), 'appels API e-mail Reglages');
  assert.ok(js.includes('function sendSignupEmailCode(){'), 'envoi du code e-mail inscription');
  assert.ok(server.includes('BREVO_API_KEY') && server.includes('sendBrevoEmail'), 'Brevo configure cote serveur');
  assert.ok(server.includes("route==='/api/auth/reset-email-password'"), 'route reinitialisation par e-mail');
  assert.ok(server.includes("route==='/api/auth/email-code'"), 'route envoi code inscription');
  assert.ok(server.includes("route==='/api/account/email-code'") && server.includes("route==='/api/account/email-verify'"), 'routes e-mail Reglages');
  assert.ok(server.includes("channel:'email'"), 'demandes parent par e-mail');
  assert.ok(design.includes('v596 : e-mail de recuperation du Parent (Brevo)'), 'styles v596');
  assert.ok(html.includes('js/app.js?v=596'));
  assert.ok(html.includes('css/design.css?v=596'));
  assert.ok(sw.includes('Service Worker v461 (v596)'));
  assert.ok(sw.includes('zely-cache-v596'));
});
