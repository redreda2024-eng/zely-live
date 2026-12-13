// Zely Live — serveur statique + API temps réel
// Lancement : node server.js   (PORT=8765 par défaut)
// HTTPS automatique si key.pem + cert.pem présents (requis pour le GPS sur téléphone).
// Données persistées dans zely-data.json (comptes, positions, lieux, messages).
const http=require('http'),https=require('https'),fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
let webpush=null; try{ webpush=require('web-push'); }catch(e){ console.log('web-push absent : push désactivé'); }
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.webp':'image/webp'};

/* ---------------- Base de données (fichier JSON) ---------------- */
const DATA_FILE=process.env.ZELY_DATA_FILE?path.resolve(process.env.ZELY_DATA_FILE):path.join(__dirname,'zely-data.json');
let DB={accounts:[],circles:{},invites:[],positions:{},history:{},places:{},messages:[],tokens:{},subs:{},vapid:null,geoState:{}};
try{ if(fs.existsSync(DATA_FILE)) DB=Object.assign(DB,JSON.parse(fs.readFileSync(DATA_FILE,'utf8'))); }catch(e){ console.error('zely-data.json illisible, base neuve:',e.message); }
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
const uid=p=>p+'_'+crypto.randomBytes(8).toString('hex');
const digits=s=>String(s||'').replace(/[^\d]/g,'');
function haversineSrv(a,b){
  const R=6371000, rad=d=>d*Math.PI/180;
  const dLa=rad(b.lat-a.lat), dLo=rad(b.lng-a.lng);
  return 2*R*Math.asin(Math.sqrt(Math.sin(dLa/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLo/2)**2));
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
function genCode(){ const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c=''; for(let i=0;i<6;i++) c+=A[Math.floor(Math.random()*A.length)]; return 'ZL-'+c; }
function publicAccount(a){
  if(!a) return null;
  const {passwordHash,tokens,...pub}=a; return pub;
}
function accountByPhone(phone){ const d=digits(phone); return DB.accounts.find(a=>digits(a.phone)===d); }
function makeToken(accountId){ const t=crypto.randomBytes(24).toString('hex'); DB.tokens[t]=accountId; saveDB(); return t; }
function authAccount(req){
  const h=req.headers.authorization||'';
  const token=h.startsWith('Bearer ')?h.slice(7):'';
  const id=DB.tokens[token];
  return id?DB.accounts.find(a=>a.id===id):null;
}
function circleOf(a){ return a?DB.circles[a.circleId]:null; }
function isCircleOwner(a){ const c=circleOf(a); return !!(c && c.ownerId===a.id); }
function json(res,code,obj){ const body=JSON.stringify(obj); res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(body); }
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
    if(req.method==='POST' && route==='/api/auth/signup'){
      const b=await readBody(req);
      const phone=digits(b.phone), password=String(b.password||'');
      if(phone.length<8||phone.length>15) return json(res,400,{error:'Numéro de téléphone invalide (8 à 15 chiffres).'});
      if(password.length<6) return json(res,400,{error:'Mot de passe trop court (6 caractères minimum).'});
      if(!String(b.prenom||'').trim()||!String(b.nom||'').trim()) return json(res,400,{error:'Prénom et nom requis.'});
      if(accountByPhone(phone)) return json(res,409,{error:'Ce numéro a déjà un compte. Connectez-vous.'});
      const circleId=uid('circle');
      const account={ id:uid('acc'), phone, passwordHash:hashPassword(password),
        prenom:String(b.prenom).trim(), nom:String(b.nom).trim(), photo:b.photo||null, device:b.device||parseUA(req.headers['user-agent']),
        address:b.address||null, role:'parent', circleId, relation:'Vous',
        age:b.age!=null?b.age:null, adult18:!!b.adult18, sexe:b.sexe||null, createdAt:Date.now() };
      DB.circles[circleId]={ id:circleId, name:'Famille '+account.nom, ownerId:account.id };
      DB.accounts.push(account); saveDB();
      return json(res,201,{token:makeToken(account.id),account:publicAccount(account),circle:DB.circles[circleId]});
    }
    if(req.method==='POST' && route==='/api/auth/login'){
      const b=await readBody(req);
      const account=accountByPhone(b.phone);
      if(!account||!checkPassword(b.password||'',account.passwordHash)) return json(res,401,{error:'Numéro ou mot de passe incorrect.'});
      return json(res,200,{token:makeToken(account.id),account:publicAccount(account),circle:circleOf(account)});
    }
    if(req.method==='POST' && route==='/api/auth/join'){
      const b=await readBody(req);
      const phone=digits(b.phone), code=String(b.code||'').toUpperCase().trim(), password=String(b.password||'');
      if(password.length<6) return json(res,400,{error:'Choisissez un mot de passe (6 caractères minimum).'});
      const inv=DB.invites.find(i=>digits(i.phone)===phone && String(i.code).toUpperCase()===code && i.status==='pending');
      if(!inv) return json(res,404,{error:'Code provisoire incorrect pour ce numéro.'});
      if(Date.now()>inv.expiresAt) return json(res,410,{error:'Ce code provisoire est expiré (validité 2 heures). Demandez un nouveau code à votre parent.'});
      const existing=accountByPhone(phone);
      if(existing){
        // Compte déjà créé (souvent en « Parent » par erreur) : vérifier le mot de passe puis le rattacher au cercle invitant.
        if(!checkPassword(password,existing.passwordHash)) return json(res,401,{error:'Ce numéro a déjà un compte avec un autre mot de passe. Entrez le mot de passe de ce compte pour rejoindre la famille.'});
        if(existing.circleId!==inv.circleId){
          existing.circleId=inv.circleId; existing.role='member';
          if(inv.relation) existing.relation=inv.relation;
          if(b.device) existing.device=b.device;
        }
        inv.status='joined'; inv.joinedAt=Date.now(); inv.joinedAccountId=existing.id;
        saveDB();
        return json(res,200,{token:makeToken(existing.id),account:publicAccount(existing),circle:circleOf(existing)});
      }
      const account={ id:uid('acc'), phone, passwordHash:hashPassword(password),
        prenom:inv.prenom||null, nom:inv.nom||null, photo:inv.photo||null, device:b.device||parseUA(req.headers['user-agent']),
        address:inv.address?{text:inv.address,lat:inv.addrLat,lng:inv.addrLng}:null,
        role:'member', circleId:inv.circleId, relation:inv.relation||'Membre',
        age:inv.age!=null?inv.age:null, adult18:!!inv.adult18, sexe:inv.sexe||null, createdAt:Date.now() };
      inv.status='joined'; inv.joinedAt=Date.now(); inv.joinedAccountId=account.id;
      DB.accounts.push(account); saveDB();
      return json(res,201,{token:makeToken(account.id),account:publicAccount(account),circle:circleOf(account)});
    }

    if(req.method==='GET' && route==='/api/push/key') return json(res,200,{key:webpush&&DB.vapid?DB.vapid.publicKey:null});

    const me=needAuth();
    if(route.startsWith('/api/') && !me) return json(res,401,{error:'Non connecté.'});

    if(req.method==='GET' && route==='/api/me') return json(res,200,{account:publicAccount(me),circle:circleOf(me)});
    if(req.method==='POST' && route==='/api/push/subscribe'){
      const b=await readBody(req);
      const sub=b.subscription||b;
      if(!sub||!sub.endpoint||!sub.keys) return json(res,400,{error:'Abonnement push invalide.'});
      DB.subs=DB.subs||{};
      const list=(DB.subs[me.id]||[]).filter(s=>s.endpoint!==sub.endpoint);
      list.push({endpoint:sub.endpoint,keys:sub.keys,expirationTime:sub.expirationTime||null});
      DB.subs[me.id]=list.slice(-5); saveDB();
      return json(res,200,{ok:true});
    }
    if(req.method==='PATCH' && route==='/api/me'){
      const b=await readBody(req);
      for(const k of ['prenom','nom','photo','age','adult18','sexe','address','relation']) if(k in b) me[k]=b[k];
      saveDB(); return json(res,200,{account:publicAccount(me)});
    }
    if(req.method==='POST' && route==='/api/invite'){
      if(!isCircleOwner(me)) return json(res,403,{error:'Réservé au Parent (propriétaire du cercle).'});
      const b=await readBody(req); const phone=digits(b.phone);
      if(phone.length<8) return json(res,400,{error:'Numéro de téléphone invalide.'});
      if(DB.accounts.some(a=>digits(a.phone)===phone&&a.circleId===me.circleId)) return json(res,409,{error:'Ce numéro est déjà membre du cercle.'});
      if(DB.invites.some(i=>digits(i.phone)===phone&&i.circleId===me.circleId&&i.status==='pending'&&Date.now()<=i.expiresAt))
        return json(res,409,{error:'Une invitation est déjà en cours pour ce numéro.'});      const inv={ id:uid('inv'), circleId:me.circleId, phone, code:genCode(), expiresAt:Date.now()+2*3600*1000, createdAt:Date.now(), status:'pending',
        prenom:b.prenom||null, nom:b.nom||null, relation:b.relation||null, age:b.age!=null?b.age:null, adult18:!!b.adult18,
        sexe:b.sexe||null, photo:b.photo||null, address:b.address||null, addrLat:b.addrLat!=null?b.addrLat:null, addrLng:b.addrLng!=null?b.addrLng:null };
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
          const dup=DB.accounts.find(a=>a.circleId===me.circleId&&a.id!==inv.joinedAccountId&&digits(a.phone)===d);
          const dupInv=DB.invites.find(i=>i.id!==inv.id&&i.circleId===me.circleId&&i.status==='pending'&&digits(i.phone)===d);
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
      const pos={ lat, lng, accuracy:b.accuracy!=null?+b.accuracy:null, speed:b.speed!=null?+b.speed:null,
        battery:b.battery!=null?+b.battery:null, t:Date.now() };
      if(b.device&&typeof b.device==='object') me.device=b.device;
      else { const d=parseUA(req.headers['user-agent']); if(d) me.device=d; }
      DB.positions[me.id]=pos;
      (DB.history[me.id]=DB.history[me.id]||[]).push(pos);
      if(DB.history[me.id].length>1000) DB.history[me.id].splice(0,DB.history[me.id].length-1000);
      // Géofencing serveur : entrée/sortie de rayon -> push aux autres membres du cercle (avec distance)
      try{
        DB.geoState=DB.geoState||{};
        const circle=DB.circles[me.circleId];
        const fullName=[me.prenom,me.nom].filter(Boolean).join(' ')||'Membre';
        (DB.places[me.circleId]||[]).filter(p=>p.enabled!==false).forEach(p=>{
          const ids=Array.isArray(p.memberIds)?p.memberIds:[];
          const concerned=ids.includes(me.id)||ids.includes('m_'+me.id)||(ids.includes('vous')&&circle&&circle.ownerId===me.id);
          if(!concerned) return;
          const radius=+p.radius||300;
          const dist=haversineSrv(pos,p);
          const inside=dist<=radius;
          const key=me.id+':'+p.id;
          const was=DB.geoState[key];
          if(was===undefined){ DB.geoState[key]=inside; return; }
          if(inside===was) return;
          DB.geoState[key]=inside;
          if(inside&&p.arrive===false) return;
          if(!inside&&p.leave===false) return;
          if(webpush){
            const payload=JSON.stringify({
              title:'📍 '+(inside?fullName+' est arrivé à '+p.name:fullName+' a quitté '+p.name),
              body:(inside?'Entrée dans le rayon':'Sortie du rayon')+' · à '+fmtDistSrv(dist)+' du lieu · rayon '+fmtRadiusSrv(radius),
              url:'/?view=alertes', tag:'geo-'+p.id+'-'+me.id
            });
            DB.accounts.filter(a=>a.circleId===me.circleId&&a.id!==me.id).forEach(a=>{
              (DB.subs[a.id]||[]).forEach(sub=>{
                webpush.sendNotification(sub,payload).catch(err=>{
                  if(err&&err.statusCode&&(err.statusCode===404||err.statusCode===410)){ DB.subs[a.id]=(DB.subs[a.id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); }
                });
              });
            });
          }
        });
      }catch(e){ console.error('geofence:',e.message); }
      saveDB();
      return json(res,200,{ok:true,position:pos});
    }
    if(req.method==='GET' && route==='/api/family'){
      const members=DB.accounts.filter(a=>a.circleId===me.circleId).map(a=>{
        const pos=DB.positions[a.id]||null;
        return { ...publicAccount(a), position:pos, online:!!(pos&&Date.now()-pos.t<5*60*1000) };
      });
      return json(res,200,{circle:circleOf(me),members});
    }
    const histMatch=route.match(/^\/api\/history\/([\w-]+)$/);
    if(req.method==='GET' && histMatch){
      const target=DB.accounts.find(a=>a.id===histMatch[1]&&a.circleId===me.circleId);
      if(!target) return json(res,404,{error:'Membre introuvable.'});
      return json(res,200,{history:(DB.history[target.id]||[]).slice(-500)});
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
          const dup=DB.accounts.find(a=>a.circleId===me.circleId&&a.id!==target.id&&digits(a.phone)===d);
          if(dup) return json(res,409,{error:'Ce numéro est déjà utilisé par un autre membre de la famille.'});
          target.phone=d;
        }
        for(const k of ['prenom','nom','photo','age','adult18','sexe','relation','address']) if(k in b) target[k]=b[k];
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
    if(req.method==='POST' && route==='/api/places'){
      const b=await readBody(req);
      if(!Array.isArray(b.places)) return json(res,400,{error:'Liste de lieux invalide.'});
      DB.places[me.circleId]=b.places.slice(0,100); saveDB();
      return json(res,200,{ok:true});
    }
    if(req.method==='POST' && route==='/api/messages'){
      const b=await readBody(req);
      const text=String(b.text||'').trim(); if(!text) return json(res,400,{error:'Message vide.'});
      const msg={ id:uid('msg'), circleId:me.circleId, accountId:me.id,
        name:[me.prenom,me.nom].filter(Boolean).join(' ')||'Membre', text:text.slice(0,1000),
        to:b.to||'all', t:Date.now() };
      DB.messages.push(msg); if(DB.messages.length>2000) DB.messages.splice(0,DB.messages.length-2000);
      saveDB();
      if(webpush){
        const payload=JSON.stringify({title:'💬 '+msg.name,body:msg.text,url:'/?view=messages',tag:'zely-'+msg.id});
        DB.accounts.filter(a=>a.circleId===me.circleId&&a.id!==me.id&&(msg.to==='all'||msg.to===a.id)).forEach(a=>{
          (DB.subs[a.id]||[]).forEach(sub=>{
            webpush.sendNotification(sub,payload).catch(err=>{
              if(err&&err.statusCode&&(err.statusCode===404||err.statusCode===410)){ DB.subs[a.id]=(DB.subs[a.id]||[]).filter(s=>s.endpoint!==sub.endpoint); saveDB(); }
            });
          });
        });
      }
      return json(res,201,{message:msg});
    }
    if(req.method==='GET' && route==='/api/messages'){
      const after=+url.searchParams.get('after')||0;
      let list=DB.messages.filter(m=>m.circleId===me.circleId);
      list = after? list.filter(m=>m.t>after) : list.slice(-100);
      return json(res,200,{messages:list});
    }
    return json(res,404,{error:'Route API inconnue.'});
  }catch(e){
    console.error('API error',route,e);
    return json(res,500,{error:'Erreur serveur.'});
  }
}

/* ---------------- Serveur statique + HTTPS ---------------- */
function handler(req,res){
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){ handleApi(req,res,url); return; }
  let p=decodeURIComponent(url.pathname); if(p==='/') p='/index.html';
  const file=path.join(__dirname,p);
  if(!file.startsWith(__dirname)){ res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file,(e,data)=>{ if(e){ res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'}); res.end(data); });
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
