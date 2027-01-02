'use strict';
/* Tests d'intégration API Zely Live — instance isolée (PORT + fichier de données temporaires).
   Ne touche jamais à la base réelle. Lancement : npm test */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const PORT = 18765;
const BASE = 'http://127.0.0.1:' + PORT;
let proc = null, dataFile = null;
let mailServer = null, MAIL_PORT = 0;
const mails = [];
const S = {}; // état partagé entre tests séquentiels

async function api(method, p, body, token, extraHeaders) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(extraHeaders || {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let j = {};
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}
const wait = ms => new Promise(r => setTimeout(r, ms));

function lastCodeFor(email){
  const target = String(email || '').toLowerCase();
  for (let i = mails.length - 1; i >= 0; i--) {
    const m = mails[i];
    const to = (m.to || []).map(x => String((x && x.email) || '').toLowerCase());
    if (to.includes(target)) {
      const match = String(m.textContent || m.htmlContent || '').match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
  }
  return '';
}
async function sendSignupCode(email){
  const r = await api('POST', '/api/auth/email-code', { email, purpose: 'signup' });
  assert.equal(r.status, 200, 'code e-mail envoye: ' + JSON.stringify(r.body));
  return lastCodeFor(email);
}
async function signupParent(phone, password, prenom, nom, extra){
  const email = String(phone).replace(/\D/g, '') + '@test.ma';
  const emailCode = await sendSignupCode(email);
  return api('POST', '/api/auth/signup', Object.assign({ phone, password, prenom, nom, email, emailCode, adult18: true }, extra || {}));
}

before(async () => {
  mailServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      try { mails.push(JSON.parse(body)); } catch (e) {}
      res.writeHead(200, { 'Content-Type': 'application/json', 'Connection': 'close' });
      res.end('{"messageId":"test-mail"}');
    });
  });
  await new Promise(resolve => mailServer.listen(0, '127.0.0.1', resolve));
  MAIL_PORT = mailServer.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zely-test-'));
  dataFile = path.join(dir, 'data.json');
  proc = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), ZELY_DATA_FILE: dataFile, ZELY_IMPORT_TOKEN: 'jeton-de-test-import',
      BREVO_API_KEY: 'test-key', BREVO_SENDER_EMAIL: 'no-reply@zely.test', BREVO_SENDER_NAME: 'Zely Live Test',
      BREVO_API_URL: 'http://127.0.0.1:' + MAIL_PORT + '/v3/smtp/email' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/'); if (r.ok) break; } catch (e) {}
    await wait(150);
  }
});
after(() => { if (proc) proc.kill('SIGKILL'); if (mailServer) mailServer.close(); });

test('inscription parent refusee sans confirmation 18+', async () => {
  const r = await api('POST', '/api/auth/signup', { phone: '+212 600 000 001', password: 'abc12345', prenom: 'A', nom: 'B' });
  assert.equal(r.status, 400);
});

test('inscription parent + jeton hache au repos', async () => {
  const r = await signupParent('+212 600 000 001', 'parent123', 'Parent', 'Test', { address: { text: 'Casa', lat: 33.57, lng: -7.59 } });
  assert.equal(r.status, 201);
  S.tokParent = r.body.token; S.parent = r.body.account;
  assert.ok(S.tokParent && S.parent && S.parent.role === 'parent');
  await wait(400);
  const db = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const keys = Object.keys(db.tokens || {});
  assert.ok(keys.length >= 1 && keys.every(k => /^[a-f0-9]{64}$/.test(k)), 'les cles de jetons doivent etre des sha256 (64 hex)');
});

test('limitation des tentatives de connexion (429)', async () => {
  await signupParent('+212 600 000 050', 'decoy123', 'Decoy', 'Test', { address: { text: 'Casa', lat: 33.57, lng: -7.59 } });
  let last = 0;
  for (let i = 0; i < 12; i++) {
    const r = await api('POST', '/api/auth/login', { phone: '+212 600 000 050', password: 'mauvais' });
    last = r.status;
  }
  assert.equal(last, 429);
});

test('connexion accepte 0661388002 ou 212661388002 (et +212 / 00212)', async () => {
  const su = await signupParent('0661388002', 'test1234', 'Num', 'Test');
  assert.equal(su.status, 201);
  for (const phone of ['0661388002', '212661388002', '00212661388002', '+212 6 61 38 80 02']) {
    const r = await api('POST', '/api/auth/login', { phone, password: 'test1234' });
    assert.equal(r.status, 200, 'connexion acceptee avec ' + phone);
  }
});

test('connexion correcte puis deconnexion revocable', async () => {
  const r = await api('POST', '/api/auth/login', { phone: '+212 600 000 001', password: 'parent123' });
  assert.equal(r.status, 200);
  S.tokParent = r.body.token;
  const lo = await api('POST', '/api/auth/logout', {}, S.tokParent);
  assert.equal(lo.status, 200);
  const me = await api('GET', '/api/me', null, S.tokParent);
  assert.equal(me.status, 401);
  const r2 = await api('POST', '/api/auth/login', { phone: '+212 600 000 001', password: 'parent123' });
  assert.equal(r2.status, 200);
  S.tokParent = r2.body.token;
});

test('invitation + jonction membre + famille isolee par cercle', async () => {
  const inv = await api('POST', '/api/invite', { phone: '+212 600 000 002', prenom: 'Membre', nom: 'Test', relation: 'Frère' }, S.tokParent);
  assert.equal(inv.status, 201);
  const code = inv.body.invite.code;
  assert.match(code, /^ZL-[A-Z0-9]{6}$/);
  const join = await api('POST', '/api/auth/join', { phone: '+212 600 000 002', code, password: 'membre123' });
  assert.equal(join.status, 201);
  S.tokMembre = join.body.token; S.membre = join.body.account;
  const fam = await api('GET', '/api/family', null, S.tokParent);
  assert.equal(fam.body.members.length, 2);
  // Mauvais code refuse
  const bad = await api('POST', '/api/auth/join', { phone: '+212 600 000 003', code: 'ZL-XXXXXX', password: 'membre123' });
  assert.equal(bad.status, 404);
});

test('protection entre deux familles (positions, historique, messages)', async () => {
  const other = await signupParent('+212 600 000 099', 'autre123', 'Autre', 'Famille', { address: { text: 'Casa', lat: 33.57, lng: -7.59 } });
  S.tokAutre = other.body.token;
  const fam = await api('GET', '/api/family', null, S.tokAutre);
  assert.equal(fam.body.members.length, 1);
  const hist = await api('GET', '/api/history/' + S.membre.id, null, S.tokAutre);
  assert.equal(hist.status, 404);
  // message direct du membre vers le parent : invisible pour l'autre famille
  await api('POST', '/api/messages', { text: 'SECRET-DM-123', to: S.parent.id }, S.tokMembre);
  const msgsAutre = await api('GET', '/api/messages', null, S.tokAutre);
  assert.ok(!(msgsAutre.body.messages || []).some(m => String(m.text).includes('SECRET-DM-123')));
  const msgsParent = await api('GET', '/api/messages', null, S.tokParent);
  assert.ok((msgsParent.body.messages || []).some(m => String(m.text).includes('SECRET-DM-123')));
});

test('renommage du reseau et des membres memorise cote serveur', async () => {
  const r = await api('PATCH', '/api/circle', { name: '  Famille Test Renommée  ' }, S.tokParent);
  assert.equal(r.status, 200);
  assert.equal(r.body.circle.name, 'Famille Test Renommée');
  const fam = await api('GET', '/api/family', null, S.tokMembre);
  assert.equal(fam.body.circle.name, 'Famille Test Renommée', 'le nouveau nom doit etre visible par les autres membres');
  const denied = await api('PATCH', '/api/circle', { name: 'Pirate' }, S.tokMembre);
  assert.equal(denied.status, 403);
  const empty = await api('PATCH', '/api/circle', { name: '   ' }, S.tokParent);
  assert.equal(empty.status, 400);
  const mr = await api('PATCH', '/api/members/' + S.membre.id, { prenom: 'MembreRenomme', nom: 'Test' }, S.tokParent);
  assert.equal(mr.status, 200);
  const fam2 = await api('GET', '/api/family', null, S.tokParent);
  const m = fam2.body.members.find(x => x.id === S.membre.id);
  assert.equal(m.prenom, 'MembreRenomme');
  const me = await api('GET', '/api/me', null, S.tokMembre);
  assert.equal(me.body.account.prenom, 'MembreRenomme', 'le membre voit son nouveau nom');
});

test('positions GPS + geofencing serveur (geoState)', async () => {
  const places = await api('POST', '/api/places', { places: [{ id: 'p1', name: 'Maison', icon: '⌂', lat: 33.5731, lng: -7.5898, radius: 1000, enabled: true, arrive: true, leave: true, memberIds: ['vous', 'm_' + S.membre.id] }] }, S.tokParent);
  assert.equal(places.status, 200);
  const inside = await api('POST', '/api/positions', { lat: 33.58, lng: -7.60, accuracy: 10, speed: 0, battery: 55 }, S.tokMembre);
  assert.equal(inside.status, 200);
  const outside = await api('POST', '/api/positions', { lat: 34.0209, lng: -6.8416, accuracy: 10, speed: 0, battery: 54 }, S.tokMembre);
  assert.equal(outside.status, 200);
  await wait(400);
  const db = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(db.geoState[S.membre.id + ':p1'], false, 'le membre doit etre marque hors zone apres sortie');
  const fam = await api('GET', '/api/family', null, S.tokParent);
  const m = fam.body.members.find(x => x.id === S.membre.id);
  assert.equal(m.position.battery, 54);
});

test('lieu du proprietaire : rayon 50 m et alertes entree/sortie pour lui-meme', async () => {
  const places = await api('POST', '/api/places', { places: [{ id: 'p50', name: 'Maison', icon: '⌂', lat: 33.93463, lng: -6.92327, radius: 50, enabled: true, arrive: true, leave: true, memberIds: ['vous'] }] }, S.tokParent);
  assert.equal(places.status, 200);
  const seedOut = await api('POST', '/api/positions', { lat: 33.95460, lng: -6.92325, accuracy: 5, speed: 0, battery: 80 }, S.tokParent);
  assert.equal(seedOut.status, 200);
  const in1 = await api('POST', '/api/positions', { lat: 33.93460, lng: -6.92325, accuracy: 5, speed: 0, battery: 80 }, S.tokParent);
  assert.equal(in1.status, 200);
  const out1 = await api('POST', '/api/positions', { lat: 33.95460, lng: -6.92325, accuracy: 5, speed: 0, battery: 80 }, S.tokParent);
  assert.equal(out1.status, 200);
  await wait(300);
  const db = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const saved = (db.places[S.parent.circleId] || []).find(p => p.id === 'p50');
  assert.equal(saved.radius, 50, 'le rayon de 50 m est conserve cote serveur');
  assert.equal(db.geoState[S.parent.id + ':p50'], false);
  const mine = (db.placeLog || []).filter(x => x.accountId === S.parent.id && x.placeId === 'p50');
  assert.deepEqual(mine.map(x => x.event), ['arrive', 'leave'], 'le proprietaire a son propre journal entree/sortie');
  const alerts = (db.alerts || []).filter(a => a.accountId === S.parent.id && a.placeId === 'p50');
  assert.ok(alerts.some(a => a.type === 'place' && /arrivé/.test(a.title)));
  assert.ok(alerts.some(a => a.type === 'leave' && /quitté/.test(a.title)));
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(src.includes('x.id===owner||(x.id===subjectId&&!(actorId&&x.id===actorId))'), 'le proprietaire reste destinataire meme quand il est l\'acteur');
});

test('lieux : deux « Maison » envoyees ensemble -> le serveur n\'en garde qu\'une (v365)', async () => {
  const r = await api('POST', '/api/places', { places: [
    { id: 'p_old', name: 'maison', icon: '⌂', lat: 33.93463, lng: -6.92327, radius: 20, enabled: true, arrive: true, leave: true, memberIds: ['vous'] },
    { id: 'p_new', name: '🏠 Maison ', icon: '⌂', lat: 33.93460, lng: -6.92377, radius: 50, enabled: true, arrive: true, leave: true, memberIds: ['vous', 'm_' + S.membre.id] },
    { id: 'p_ecole', name: 'Ecole', icon: '🎓', lat: 33.94657, lng: -6.86275, radius: 20, enabled: true, arrive: true, leave: true, memberIds: ['vous'] }
  ] }, S.tokParent);
  assert.equal(r.status, 200);
  const maisons = r.body.places.filter(p => p.id === 'p_old' || p.id === 'p_new');
  assert.equal(maisons.length, 1, 'un seul lieu Maison conserve');
  assert.equal(maisons[0].id, 'p_new', 'celui avec le plus de membres (et le rayon choisi) est garde');
  assert.equal(maisons[0].radius, 50);
  assert.ok(r.body.places.some(p => p.id === 'p_ecole'), 'les autres lieux ne sont pas touches');
  const list = await api('GET', '/api/places', null, S.tokParent);
  assert.equal(list.body.places.filter(p => /maison/i.test(p.name)).length, 1);
});

test('lieux : deux noms differents au meme endroit (<= 60 m) -> un seul lieu, membres fusionnes (v422)', async () => {
  const r = await api('POST', '/api/places', { places: [
    { id: 'p_maison', name: 'Maison', icon: '⌂', lat: 33.569219864195475, lng: -7.63663085629389, radius: 100, enabled: true, arrive: true, leave: true, memberIds: ['vous', 'm_a'] },
    { id: 'p_lwalida', name: 'lwalida', icon: '◎', lat: 33.569019394216, lng: -7.636538837197548, radius: 20, enabled: true, arrive: true, leave: true, memberIds: ['m_b', 'm_c'] },
    { id: 'p_mimi', name: 'mimi', icon: '◎', lat: 33.9308083, lng: -6.9483328, radius: 20, enabled: true, arrive: true, leave: true, memberIds: ['vous'] }
  ] }, S.tokParent);
  assert.equal(r.status, 200);
  const ids = r.body.places.map(p => p.id);
  assert.ok(ids.includes('p_maison'), 'le lieu maison est garde');
  assert.ok(!ids.includes('p_lwalida'), 'le doublon au meme endroit est supprime');
  assert.ok(ids.includes('p_mimi'), 'un lieu ailleurs nest pas touche');
  const home = r.body.places.find(p => p.id === 'p_maison');
  assert.ok(home.memberIds.includes('m_a') && home.memberIds.includes('m_b') && home.memberIds.includes('m_c'), 'membres fusionnes');
  assert.equal(home.radius, 100);
});

test('fichier de donnees non expose en statique', async () => {
  const r = await fetch(BASE + '/zely-data.json');
  assert.equal(r.status, 404);
  const ok = await fetch(BASE + '/index.html');
  assert.equal(ok.status, 200);
});

test('demarrage rapide : gzip + ETag + cache long des fichiers versionnes (v371)', async () => {
  const gz = await fetch(BASE + '/js/app.js?v=371', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(gz.status, 200);
  assert.equal(gz.headers.get('content-encoding'), 'gzip', 'app.js servi en gzip');
  const etag = gz.headers.get('etag');
  assert.ok(etag, 'ETag present');
  await gz.arrayBuffer();
  const reval = await fetch(BASE + '/js/app.js?v=371', { headers: { 'If-None-Match': etag } });
  assert.equal(reval.status, 304, 'revalidation ETag -> 304 sans recharger le fichier');
  const ver = await fetch(BASE + '/css/simple.css?v=371');
  assert.match(ver.headers.get('cache-control') || '', /immutable/, 'fichier versionne : cache long immutable');
  await ver.arrayBuffer();
  const html = await fetch(BASE + '/index.html');
  assert.equal(html.headers.get('cache-control'), 'no-cache', 'index non versionne : toujours revalide');
  await html.arrayBuffer();
});

test('partage temporaire : creation, acces public, revocation, expiration', async () => {
  await api('POST', '/api/positions', { lat: 33.58, lng: -7.60, accuracy: 9, speed: 0 }, S.tokParent);
  const sh = await api('POST', '/api/shares', { minutes: 60 }, S.tokParent);
  assert.equal(sh.status, 201);
  const id = sh.body.id;
  const pub = await api('GET', '/api/shares/' + id);
  assert.equal(pub.status, 200);
  assert.ok(pub.body.position && Math.abs(pub.body.position.lat - 33.58) < 0.01);
  const page = await fetch(BASE + '/s/' + id);
  assert.equal(page.status, 200);
  const del = await api('DELETE', '/api/shares/' + id, null, S.tokParent);
  assert.equal(del.status, 200);
  const afterDel = await api('GET', '/api/shares/' + id);
  assert.equal(afterDel.status, 404);
});

test('alertes serveur : messages et batterie faible visibles par la famille, effaçables', async () => {
  await api('POST', '/api/messages', { text: 'Alerte test', to: 'all' }, S.tokMembre);
  await api('POST', '/api/positions', { lat: 33.57, lng: -7.58, accuracy: 8, speed: 0, battery: 12 }, S.tokMembre);
  const r = await api('GET', '/api/alerts', null, S.tokParent);
  assert.equal(r.status, 200);
  const msg = r.body.alerts.find(a => a.type === 'msg' && /Alerte test/.test(a.body));
  const batt = r.body.alerts.find(a => a.type === 'battery');
  assert.ok(msg, 'alerte message attendue');
  assert.ok(batt, 'alerte batterie faible attendue');
  const del = await api('DELETE', '/api/alerts', null, S.tokParent);
  assert.equal(del.status, 200);
  const after = await api('GET', '/api/alerts', null, S.tokParent);
  assert.equal(after.body.alerts.length, 0);
});

test('demande de position fraiche : parent uniquement, horodatage visible du membre', async () => {
  const r = await api('POST', '/api/members/' + S.membre.id + '/request-position', {}, S.tokParent);
  assert.equal(r.status, 200);
  assert.ok(r.body.posRequestAt > 0);
  const fam = await api('GET', '/api/family', null, S.tokMembre);
  const me = fam.body.members.find(a => a.id === S.membre.id);
  assert.ok(me && me.posRequestAt === r.body.posRequestAt);
  const denied = await api('POST', '/api/members/' + S.parent.id + '/request-position', {}, S.tokMembre);
  assert.equal(denied.status, 403);
});

test('premium honnete : plan gratuit, paiement non configure (501)', async () => {
  const plan = await api('GET', '/api/plan', null, S.tokParent);
  assert.equal(plan.status, 200);
  assert.equal(plan.body.plan, 'free');
  const co = await api('POST', '/api/plan/checkout', { plan: 'plus' }, S.tokParent);
  assert.equal(co.status, 501);
});

test('persistance apres redemarrage du serveur', async () => {
  proc.kill('SIGKILL');
  await wait(400);
  proc = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), ZELY_DATA_FILE: dataFile, ZELY_IMPORT_TOKEN: 'jeton-de-test-import',
      BREVO_API_KEY: 'test-key', BREVO_SENDER_EMAIL: 'no-reply@zely.test', BREVO_SENDER_NAME: 'Zely Live Test',
      BREVO_API_URL: 'http://127.0.0.1:' + MAIL_PORT + '/v3/smtp/email' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/'); if (r.ok) break; } catch (e) {}
    await wait(150);
  }
  const fam = await api('GET', '/api/family', null, S.tokParent);
  assert.equal(fam.status, 200);
  assert.equal(fam.body.members.length, 2);
  assert.equal(fam.body.circle.name, 'Famille Test Renommée', 'le nom du reseau survit au redemarrage');
  const m = fam.body.members.find(x => x.id === S.membre.id);
  assert.equal(m.prenom, 'MembreRenomme', 'le nom du membre survit au redemarrage');
});

test('batterie manuelle (iPhone/Opera) publiee et visible par la famille', async () => {
  const set = await api('PATCH', '/api/me', { battery: 37, manual: true }, S.tokMembre);
  assert.equal(set.status, 200);
  assert.equal(set.body.account.battery.level, 37);
  const fam = await api('GET', '/api/family', null, S.tokParent);
  const m = fam.body.members.find(x => x.id === S.membre.id);
  assert.equal(m.battery.level, 37);
  assert.equal(m.batterySource, 'manuel');
  const bad = await api('PATCH', '/api/me', { battery: 120 }, S.tokMembre);
  assert.equal(bad.status, 400);
});

test('batterie via Raccourci iOS : jeton personnel et mise a jour', async () => {
  const tk = await api('GET', '/api/battery/token', null, S.tokMembre);
  assert.equal(tk.status, 200);
  assert.match(tk.body.token, /^zb_[a-f0-9]{36}$/);
  const same = await api('GET', '/api/battery/token', null, S.tokMembre);
  assert.equal(same.body.token, tk.body.token, 'le jeton reste stable');
  const ok = await api('POST', '/api/battery', { level: 44 }, tk.body.token);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.level, 44);
  const fam = await api('GET', '/api/family', null, S.tokParent);
  const m = fam.body.members.find(x => x.id === S.membre.id);
  assert.equal(m.battery.level, 44);
  assert.equal(m.batterySource, 'raccourci');
  const badTok = await api('POST', '/api/battery', { level: 44 }, 'zb_invalid');
  assert.equal(badTok.status, 401);
  const badLvl = await api('POST', '/api/battery', { level: 150 }, tk.body.token);
  assert.equal(badLvl.status, 400);
  const noAuth = await api('POST', '/api/battery', { level: 44 });
  assert.equal(noAuth.status, 401);
});

test('messages : reponse citee et reactions synchronisees', async () => {
  const r = await api('POST', '/api/messages', { text: 'Salut', to: 'all', reply: { who: 'Parent Test', text: 'Question' } }, S.tokMembre);
  assert.equal(r.status, 201);
  assert.equal(r.body.message.reply.who, 'Parent Test');
  const id = r.body.message.id;
  const re = await api('PATCH', '/api/messages/' + id, { react: '❤️' }, S.tokParent);
  assert.equal(re.status, 200);
  assert.equal(re.body.reactors[S.parent.id], '❤️');
  const off = await api('PATCH', '/api/messages/' + id, { react: null }, S.tokParent);
  assert.equal(off.status, 200);
  assert.ok(!off.body.reactors[S.parent.id]);
  const foreign = await api('PATCH', '/api/messages/' + id, { react: '👍' }, S.tokAutre);
  assert.equal(foreign.status, 404);
  const fam = await api('GET', '/api/messages', null, S.tokParent);
  const saved = fam.body.messages.find(m => m.id === id);
  assert.ok(saved && saved.reply && saved.reply.text === 'Question');
});

test('proxy de tuiles : seules les coordonnees valides sont acceptees', async () => {
  const bad = await fetch(BASE + '/tiles/15/99999999/1.png');
  assert.equal(bad.status, 404);
  const out = await fetch(BASE + '/tiles/2/9/9.png');
  assert.equal(out.status, 404);
  const trav = await fetch(BASE + '/tiles/../zely-data.json');
  assert.notEqual(trav.status, 200);
});

test('programme de partage invalide refuse', async () => {
  const r2 = await api('POST', '/api/auth/signup', { phone: '+212 600 000 777', password: 'x123456', prenom: 'Sans', nom: 'Age' });
  assert.equal(r2.status, 400);
});

test('trackers cartes BLE : creation parent, ingestion par jeton, visibilite cercle', async () => {
  const denied = await api('POST', '/api/trackers', { name: 'Sac' }, S.tokMembre);
  assert.equal(denied.status, 403, 'un membre ne peut pas creer de tracker');
  const created = await api('POST', '/api/trackers', { name: 'Sac du parent', icon: '🎒', provider: 'google-findhub', externalId: 'google-device-123' }, S.tokParent);
  assert.equal(created.status, 201);
  assert.match(created.body.token, /^zt_[a-f0-9]{36}$/);
  assert.ok(!('tokenHash' in created.body.tracker), 'le hash du jeton ne doit jamais etre expose');
  const badTok = await api('POST', '/api/trackers/ingest', { lat: 33.58, lng: -7.60 }, 'zt_invalide');
  assert.equal(badTok.status, 401);
  const noTok = await api('POST', '/api/trackers/ingest', { lat: 33.58, lng: -7.60 });
  assert.equal(noTok.status, 401);
  const badCoord = await api('POST', '/api/trackers/ingest', { lat: 999, lng: -7.60 }, created.body.token);
  assert.equal(badCoord.status, 400);
  const ing = await api('POST', '/api/trackers/ingest', { lat: 33.581, lng: -7.601, accuracy: 40, battery: 73 }, created.body.token);
  assert.equal(ing.status, 200);
  assert.ok(!('tokenHash' in ing.body.tracker));
  const famP = await api('GET', '/api/family', null, S.tokParent);
  const tr = (famP.body.trackers || []).find(t => t.id === created.body.tracker.id);
  assert.ok(tr && Math.abs(tr.position.lat - 33.581) < 1e-9 && tr.position.battery === 73, 'position ingeree visible par le cercle');
  assert.ok(!('tokenHash' in tr));
  const famM = await api('GET', '/api/family', null, S.tokMembre);
  assert.ok((famM.body.trackers || []).some(t => t.id === created.body.tracker.id), 'visible aussi par les membres du cercle');
  const famAutre = await api('GET', '/api/family', null, S.tokAutre);
  assert.ok(!(famAutre.body.trackers || []).some(t => t.id === created.body.tracker.id), 'invisible pour une autre famille');
  const del = await api('DELETE', '/api/trackers/' + created.body.tracker.id, null, S.tokParent);
  assert.equal(del.status, 200);
  const afterDel = await api('POST', '/api/trackers/ingest', { lat: 33.58, lng: -7.60 }, created.body.token);
  assert.equal(afterDel.status, 401, 'jeton revoque apres suppression');
});

// Dernier test : remplace la base du serveur de test (ne pas déplacer plus haut)
test('visibilite : le Parent masque un membre a un autre (photo puis complet), applique cote serveur', async () => {
  await api('PATCH', '/api/me', { photo: 'data:image/jpeg;base64,/9j/abc' }, S.tokParent);
  const fam0 = await api('GET', '/api/family', null, S.tokMembre);
  assert.ok(fam0.body.members.find(a => a.id === S.parent.id).photo, 'photo visible avant masquage');
  const p1 = await api('PATCH', '/api/members/' + S.membre.id, { hidePhotosOf: [S.parent.id] }, S.tokParent);
  assert.equal(p1.status, 200);
  const fam1 = await api('GET', '/api/family', null, S.tokMembre);
  const par1 = fam1.body.members.find(a => a.id === S.parent.id);
  assert.ok(par1 && par1.photo === null, 'photo du parent masquee pour le membre');
  const p2 = await api('PATCH', '/api/members/' + S.membre.id, { hiddenMembers: [S.parent.id], hidePhotosOf: [] }, S.tokParent);
  assert.equal(p2.status, 200);
  const fam2 = await api('GET', '/api/family', null, S.tokMembre);
  assert.ok(!fam2.body.members.some(a => a.id === S.parent.id), 'membre masque totalement absent pour un membre non-premium (pas dans sa liste)');
  const famP = await api('GET', '/api/family', null, S.tokParent);
  assert.ok(famP.body.members.some(a => a.id === S.membre.id), 'le Parent voit toujours le membre');
  const denied = await api('PATCH', '/api/members/' + S.parent.id, { hiddenMembers: [S.membre.id] }, S.tokMembre);
  assert.equal(denied.status, 403);
});

test('agenda : creation d un evenement familial visible par les membres choisis', async () => {
  const futureDate = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const bad = await api('POST', '/api/events', { date: 'nimporte', time: '09:00', title: 'Test' }, S.tokParent);
  assert.equal(bad.status, 400);
  const past = await api('POST', '/api/events', { date: '2020-01-01', time: '09:00', title: 'Evenement passe' }, S.tokParent);
  assert.equal(past.status, 400, 'pas de creation dans le passe');
  const created = await api('POST', '/api/events', { date: futureDate(5), time: '14:30', title: 'Rendez-vous médical', visibleTo: [S.membre.id], color: '#1668f2', reminder: 15 }, S.tokParent);
  assert.equal(created.status, 201);
  assert.equal(created.body.event.title, 'Rendez-vous médical');
  const listM = await api('GET', '/api/events', null, S.tokMembre);
  assert.equal(listM.status, 200);
  assert.ok(listM.body.events.some(e => e.id === created.body.event.id), 'evenement visible par le membre choisi');
  const created2 = await api('POST', '/api/events', { date: futureDate(4), time: '10:00', title: 'Privé parent', visibleTo: [S.parent.id] }, S.tokParent);
  assert.equal(created2.status, 201);
  const listM2 = await api('GET', '/api/events', null, S.tokMembre);
  assert.ok(!listM2.body.events.some(e => e.id === created2.body.event.id), 'evenement non visible par les autres');
  const del = await api('DELETE', '/api/events/' + created.body.event.id, null, S.tokParent);
  assert.equal(del.status, 200);
});

test('anniversaire : le Parent enregistre la date d un membre, elle est visible et validee', async () => {
  const r = await api('PATCH', '/api/members/' + S.membre.id, { birthday: '2012-05-20' }, S.tokParent);
  assert.equal(r.status, 200);
  const fam = await api('GET', '/api/family', null, S.tokParent);
  const m = fam.body.members.find(a => a.id === S.membre.id);
  assert.equal(m.birthday, '2012-05-20', 'anniversaire enregistre et renvoye');
  const bad = await api('PATCH', '/api/members/' + S.membre.id, { birthday: 'pas-une-date' }, S.tokParent);
  assert.equal(bad.status, 200);
  const fam2 = await api('GET', '/api/family', null, S.tokParent);
  assert.ok(!fam2.body.members.find(a => a.id === S.membre.id).birthday, 'date invalide effacee');
});

test('inscription parent : nom facultatif accepte', async () => {
  const r = await signupParent('0699999998', 'abc12345', 'SansNom', '');
  assert.equal(r.status, 201);
  assert.equal(r.body.account.nom, '');
  assert.ok(r.body.circle.name.includes('SansNom'));
});

test('connexion membre invite : invite-status reconnait le code provisoire sans exposer le compte', async () => {
  const inv = await api('POST', '/api/invite', { phone: '0691112233', prenom: 'Invite', nom: 'Test', relation: 'Fils' }, S.tokParent);
  assert.equal(inv.status, 201);
  const code = inv.body.invite.code;
  const st = await api('POST', '/api/auth/invite-status', { phone: '0691112233', code });
  assert.equal(st.status, 200);
  assert.equal(st.body.invited, true);
  assert.equal(st.body.codeMatches, true);
  const bad = await api('POST', '/api/auth/invite-status', { phone: '0691112233', code: 'ZL-FAUX00' });
  assert.equal(bad.body.invited, true);
  assert.equal(bad.body.codeMatches, false);
  const unknown = await api('POST', '/api/auth/invite-status', { phone: '0690000000', code: 'ZL-ABC123' });
  assert.equal(unknown.body.invited, false);
});

test('messages : clientId persiste (anti-doublon envoi/reception)', async () => {
  const r = await api('POST', '/api/messages', { text: 'Anti doublon', to: 'all', clientId: 'c-test-1234' }, S.tokMembre);
  assert.equal(r.status, 201);
  assert.equal(r.body.message.clientId, 'c-test-1234');
  const fam = await api('GET', '/api/messages', null, S.tokParent);
  const saved = fam.body.messages.find(m => m.id === r.body.message.id);
  assert.equal(saved.clientId, 'c-test-1234');
});

test('deconnexion supprime les abonnements push du compte (v497)', async () => {
  const su = await signupParent('0677777777', 'abc12345', 'Push', 'Logout');
  assert.equal(su.status, 201);
  const tok = su.body.token, id = su.body.account.id;
  const sub = await api('POST', '/api/push/subscribe', { endpoint: 'https://push.example.test/logout-test', keys: { p256dh: 'x', auth: 'y' } }, tok);
  assert.equal(sub.status, 200);
  const lo = await api('POST', '/api/auth/logout', {}, tok);
  assert.equal(lo.status, 200);
  await wait(250);
  const db = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal((db.subs[id] || []).length, 0, 'plus aucun abonnement push apres deconnexion');
});

test('push : un endpoint appartient au dernier compte connecte et disparait partout au logout (v498)', async () => {
  const su1 = await signupParent('0688888881', 'abc12345', 'Nav', 'Un');
  const su2 = await signupParent('0688888882', 'abc12345', 'Nav', 'Deux');
  const tok1 = su1.body.token, id1 = su1.body.account.id;
  const tok2 = su2.body.token, id2 = su2.body.account.id;
  const ep = 'https://push.example.test/meme-navigateur';
  await api('POST', '/api/push/subscribe', { endpoint: ep, keys: { p256dh: 'x', auth: 'y' } }, tok1);
  await api('POST', '/api/push/subscribe', { endpoint: ep, keys: { p256dh: 'x', auth: 'y' } }, tok2);
  await wait(300);
  let db = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.ok(!(db.subs[id1] || []).some(su => su.endpoint === ep), 'endpoint retire de l ancien compte');
  assert.ok((db.subs[id2] || []).some(su => su.endpoint === ep), 'endpoint present sur le compte connecte');
  const lo = await api('POST', '/api/auth/logout', { endpoint: ep }, tok2);
  assert.equal(lo.status, 200);
  await wait(300);
  db = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const reste = Object.keys(db.subs || {}).some(k => (db.subs[k] || []).some(su => su.endpoint === ep));
  assert.equal(reste, false, 'endpoint supprime de tous les comptes au logout');
});

test('push : desabonnement depuis Reglages (v374)', async () => {
  const sub = await api('POST', '/api/push/subscribe', { endpoint: 'https://push.example.test/telephone-test', keys: { p256dh: 'x', auth: 'y' } }, S.tokParent);
  assert.equal(sub.status, 200);
  await wait(400);
  const db1 = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.ok((db1.subs[S.parent.id] || []).some(su => su.endpoint === 'https://push.example.test/telephone-test'), 'abonnement present');
  const un = await api('POST', '/api/push/unsubscribe', { endpoint: 'https://push.example.test/telephone-test' }, S.tokParent);
  assert.equal(un.status, 200);
  assert.equal(un.body.removed, 1);
  await wait(400);
  const db2 = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.ok(!(db2.subs[S.parent.id] || []).some(su => su.endpoint === 'https://push.example.test/telephone-test'), 'abonnement retire cote serveur');
  const bad = await api('POST', '/api/push/unsubscribe', {}, S.tokParent);
  assert.equal(bad.status, 400);
});

test('v596 : mot de passe oublie membre - validation Parent inchangee', async () => {
  const r = await api('POST', '/api/auth/forgot-password', { phone: '+212 600 000 002' });
  assert.equal(r.status, 200);
  assert.ok(!r.body.emailSent, 'un membre ne recoit pas de code e-mail');
  const list = await api('GET', '/api/reset-requests', null, S.tokParent);
  assert.ok((list.body.requests || []).some(x => x.id === r.body.requestId), 'demande visible du Parent');
  const appr = await api('POST', '/api/reset-requests/' + r.body.requestId + '/respond', { approve: true }, S.tokParent);
  assert.equal(appr.status, 200);
  const reset = await api('POST', '/api/auth/reset-password-request', { id: r.body.requestId, password: 'nouveau123' });
  assert.equal(reset.status, 200);
});

test('v596 : parent oublie son code - code temporaire par e-mail Brevo', async () => {
  const email = '212600000001@test.ma';
  const r = await api('POST', '/api/auth/forgot-password', { phone: '+212 600 000 001' });
  assert.equal(r.status, 200);
  assert.equal(r.body.emailSent, true);
  assert.ok(r.body.maskedEmail && r.body.maskedEmail.includes('@'));
  const code = lastCodeFor(email);
  assert.match(code, /^\d{6}$/);
  const wrong = code === '000000' ? '111111' : '000000';
  const bad = await api('POST', '/api/auth/reset-email-password', { id: r.body.requestId, code: wrong, password: 'nouveauParent1' });
  assert.equal(bad.status, 400);
  const ok = await api('POST', '/api/auth/reset-email-password', { id: r.body.requestId, code, password: 'nouveauParent1' });
  assert.equal(ok.status, 200);
  const oldLogin = await api('POST', '/api/auth/login', { phone: '+212 600 000 001', password: 'parent123' });
  assert.equal(oldLogin.status, 401);
  const newLogin = await api('POST', '/api/auth/login', { phone: '+212 600 000 001', password: 'nouveauParent1' });
  assert.equal(newLogin.status, 200);
});

test('v596 : inscription parent exige un e-mail verifie par code', async () => {
  const noEmail = await api('POST', '/api/auth/signup', { phone: '+212 600 000 888', password: 'abc12345', prenom: 'SansEmail', adult18: true });
  assert.equal(noEmail.status, 400);
  const email = 'parent888@test.ma';
  const emailCode = await sendSignupCode(email);
  const good = await api('POST', '/api/auth/signup', { phone: '+212 600 000 888', password: 'abc12345', prenom: 'AvecEmail', email, emailCode, adult18: true });
  assert.equal(good.status, 201);
  const me = await api('GET', '/api/me', null, good.body.token);
  assert.equal(me.body.email, email);
});

test('import admin : jeton requis puis base importee', async () => {
  const noTok = await api('POST', '/api/admin/import', { accounts: [{}] });
  assert.equal(noTok.status, 401);
  const imp = await api('POST', '/api/admin/import', {
    accounts: [{ id: 'acc_import1', phone: '0699999999', passwordHash: '', prenom: 'Importe', nom: 'Test', role: 'parent', circleId: 'circle_import', createdAt: 1 }],
    circles: { circle_import: { id: 'circle_import', name: 'Famille Importe', ownerId: 'acc_import1' } },
    invites: [], positions: {}, history: {}, places: {}, messages: [], tokens: {}, subs: {}
  }, null, { 'x-import-token': 'jeton-de-test-import' });
  assert.equal(imp.status, 200);
  assert.equal(imp.body.accounts, 1);
});
