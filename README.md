# Zely Live — Application familiale temps réel (type Life360)

Application web fonctionnelle inspirée de Life360 : carte familiale en temps réel,
alertes de lieux, historique de trajets, sécurité conduite, SOS, mode Bulle,
partage temporaire de position, batterie faible, objets/animal GPS.

## Parcours d’accès (nouvelle logique)

1. **Parent** : à l’ouverture, choisir « Je suis un Parent » → fenêtre de création de compte : **photo (facultatif), prénom, nom, téléphone, adresse** (saisie manuelle, **détection GPS** de la position actuelle, ou **choix sur la carte** avec géocodage inverse OpenStreetMap) et **confirmation 18 ans ou plus** (obligatoire) → **OTP à 6 chiffres** (5 min, 3 essais, renvoi après 30 s) → compte créé avec le profil enregistré (retrouvé à chaque connexion), ou connexion si le numéro existe déjà.
2. **Ajouter un membre** (bouton dans la barre du cercle) : fenêtre avec **Photo, Prénom, Nom, Âge numérique + case « 18 ans ou plus » synchronisée (≥18 ans = cochée), Sexe, Lien** — tous facultatifs **sauf le téléphone** (obligatoire). Validation → génération d’un **code provisoire aléatoire** type `ZL-9HCFRQ`, **valide 2 heures**, à copier/envoyer par SMS au membre. Le membre apparaît dans « En attente de connexion » avec compte à rebours, boutons « Nouveau code » / « Annuler ».
3. **Membre** : il télécharge Zely Live, choisit **« Je suis un Membre »**, entre **son numéro + le code provisoire** → il rejoint le cercle, devient « Vous » sur la carte, et apparaît comme membre actif chez le Parent. Code expiré/incorrect/inconnu = messages d’erreur explicites.
4. **Nommer son réseau** : dans **Paramètres → Réseau familial**, le Parent choisit le réseau affiché et le renomme (✎ Renommer ce réseau) — Famille, Amis, Travail. Le nom s’affiche sur la carte, dans Membres, le chat et les invitations. Le Parent peut aussi **renommer un membre** directement depuis sa fiche (✎ Renommer). Un membre ne peut pas renommer.
5. Déconnexion et changement de rôle dans Paramètres. Stockage local de démo (`localStorage`) : en production, OTP par fournisseur SMS + backend.

## Lancer l’application

```bash
# depuis ce dossier (Node.js requis) :
node server.js
```
Puis ouvrir http://localhost:8765
# Alternative : python -m http.server 8765  ou  npx serve .

> Ouvrir le fichier directement (`index.html`) fonctionne aussi hors-ligne partiellement,
> mais le serveur local est recommandé (géolocalisation HTTPS/localhost).

## Test réel avec la famille (backend intégré)

Le serveur `server.js` inclut maintenant une API réelle (comptes, invitations, positions, lieux, messages), persistée dans `zely-data.json`. Il n'y a **plus de mode démo** : chaque téléphone crée/envoie sa vraie position GPS.

```bash
node server.js            # API + site sur http://localhost:8765
ngrok http 8765           # lien public HTTPS à partager (Maroc, Canada, USA…)
```

1. **Parent** : ouvrir le lien → « Je suis un Parent » → profil + mot de passe → compte créé, cercle familial créé.
2. **Ajouter un membre** (onglet Membres → + Ajouter un membre) → code provisoire `ZL-XXXXXX` valide 2 h, à envoyer au proche.
3. **Membre** : ouvrir le même lien → « Je suis un Membre » → numéro + code + mot de passe → position envoyée au serveur, visible en temps réel par toute la famille.
4. Sur téléphone, autoriser la localisation ; une connexion data/Wi-Fi est requise pour transmettre (les positions hors ligne sont mises en file et envoyées au retour du réseau).

> Le lien ngrok gratuit change à chaque redémarrage et l'ordinateur doit rester allumé pendant le test. Pour un lien stable, héberger sur un VPS/Railway/Render (HTTPS) avec `node server.js`.

## GPS réel et fonctionnement mondial

- **Position réelle** : API Geolocation du navigateur (`watchPosition`, haute précision) sur **PC et téléphone**, avec cercle de précision et adresse géocodée. WGS84 → valable dans **tous les pays**.
- **Carte** : Leaflet + OpenStreetMap, tuiles mondiales.
- **Adresses** : géocodage / géocodage inverse **mondial** (Nominatim). Les recherches vagues sont d'abord biaisées vers **votre position GPS réelle**, puis vers le Maroc par défaut si aucun GPS, et enfin recherche mondiale sans restriction. Testé : New York, Tokyo, Paris, Dubaï, Sydney, Lagos, Casablanca.
- **Maroc par défaut** : si aucun GPS n'est autorisé, la démo s'ouvre sur Casablanca ; le choix d'adresse sur la carte part de votre position GPS si elle est connue, sinon du Maroc.
- **Mode hors ligne** : si le réseau tombe, les positions GPS sont stockées sur l'appareil (badge « 📵 Hors ligne · N positions en attente ») puis envoyées automatiquement au retour de la connexion. Le GPS et la carte fonctionnent pendant la coupure.
- **Repli SMS** : SOS → « Envoyer ma position par SMS » ou Paramètres → Localisation. Ouvre l'app Messages avec les coordonnées + lien Google Maps ; fonctionne **sans data** (réseau GSM uniquement).

### Pass *6 au Maroc — pourquoi l'app ne peut pas l'utiliser
Le pass `*6` (Maroc Telecom, Orange, inwi) ne couvre que les **réseaux sociaux** (WhatsApp, Facebook, Instagram…). L'opérateur identifie le trafic par application/domaine : le trafic vers votre serveur Zely Live et les tuiles OpenStreetMap n'est **pas** inclus. Installer l'app via APK, Play Store ou PWA **ne change rien** — la facturation dépend de la SIM, pas de l'app.

**Faire fonctionner Zely Live à 100 % dans l'app avec `*6` exige l'une de ces conditions :**
1. **Accord zero-rating / sponsored data avec l'opérateur** : l'opérateur ajoute le domaine Zely Live à l'offre (partenariat commercial, comme Free Basics). C'est la seule façon d'avoir l'app complète avec `*6`.
2. **Connexion Internet classique** : pass `*3`, forfait data ou Wi-Fi → l'app fonctionne entièrement (GPS, carte, temps réel) sans aucun intermédiaire. Consommation ~20–50 Mo/jour.
3. **Repli SMS intégré** (bouton dans SOS et Paramètres → Localisation) : sans data, l'app ouvre l'app Messages avec les coordonnées + lien Google Maps.

Le partage via WhatsApp a été **retiré** de l'interface : Zely Live reste 100 % dans l'app. Pour un vrai temps réel automatique entre téléphones, il faut un **backend** (positions envoyées par chaque appareil) et une connexion data.

### ⚠️ HTTPS obligatoire sur téléphone
Les navigateurs mobiles **bloquent le GPS sur une page HTTP** (sauf localhost). Pour tester/ utiliser sur téléphone :
1. **Recommandé** : héberger le dossier sur un service HTTPS statique (Netlify, Vercel, Cloudflare Pages, GitHub Pages, Render…). Le GPS fonctionne alors partout dans le monde.
2. **En local** : créer `key.pem` + `cert.pem` puis relancer `node server.js` (le serveur passe automatiquement en HTTPS) :
   ```bash
   openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 365 -subj "/CN=zely.local" -addext "subjectAltName=DNS:localhost,IP:ADRESSE_IP_DU_PC"
   node server.js
   ```
   Accepter/installer le certificat sur le téléphone, puis ouvrir `https://IP_DU_PC:8765`.

### Pour un produit vendu dans le monde entier
Le GPS et la carte sont prêts, mais un vrai service multi-utilisateurs nécessite encore : **backend temps réel** (positions de chaque téléphone), **SMS OTP réels**, **base de données/comptes**, **fournisseur de cartes/geocoding commercial** (quotas), **i18n** (français/anglais/arabe…), **RGPD/confidentialité** et **abonnements**. L'interface et la logique de carte/alertes sont déjà en place.

## Ce qui est implémenté (fonctionnel, pas une maquette)

| Fonction Life360 | Zely Live |
|---|---|
| Cercles privés | Sélecteur de cercle : Famille / Amis / Travail, invitation par code `ZELY-XXXX` |
| Carte temps réel | Carte Leaflet/OpenStreetMap **mondiale**, **GPS réel du PC / téléphone** (API Geolocation, suivi continu `watchPosition`, cercle de précision, adresse géocodée) + avatars avec batterie, barre de raccourcis, la famille bouge en continu (simulation accélérée ×12 pour les autres membres) |
| Fiche membre | Distance, ETA, vitesse, adresse, batterie + Itinéraire / Message / Appeler / Trajet. Modification du profil (photo, prénom, nom, âge + 18+, sexe, lien, téléphone) **+ adresse** : saisie manuelle, **choix sur la carte** ou position GPS — **Maroc par défaut** (carte et recherche centrées sur le Maroc) |
| Place Alerts (géofencing) | Lieux Maison/École/Bureau, rayon réglable, clic sur la carte pour placer un lieu, arrivée/départ détectés automatiquement, alertes + toasts + réactions ❤️ |
| Alerte d’absence (No-Show) | Option par lieu |
| Historique | Relecture du trajet du jour (curseur + lecture animée), polyline, distance, timeline arrivée/départ |
| Driving reports | Score conducteur, km, vitesse max, freinages brusques, accélérations, téléphone au volant (événements générés en conduite) |
| Crash / SOS | Bouton SOS avec compte à rebours 3 s → alerte cercle + contacts d’urgence + messages automatiques |
| Bulle (Bubble) | Position approximative 1–25 km, durée 30 min → 24 h, cercle flou sur la carte, SOS toujours actif |
| Partage temporaire (Light Circle) | Lien `zely.live/s/...` à durée limitée, copiable |
| Quitter un lieu | Alerte de départ quand un membre sort du rayon choisi du lieu (100 m → 5 km, réglable à la création). Lieu créé par nom + **adresse** (géocodée automatiquement, détection GPS ou clic sur la carte). **Carte de lieu compacte** (bande : nom + petit bouton ✎ + interrupteur on/off) ouvrant la fenêtre de modification du lieu : nom, **adresse modifiable géocodée**, **localisation** (clic sur la carte ou GPS), **membres concernés** et actions **Voir sur la carte / Supprimer** |
| Quitter le périmètre | Alerte quand un membre sort du périmètre autour de la Maison, kilométrage choisi dans Paramètres (0,5 / 1 / 2 / 5 / 10 km), cercle pointillé sur la carte |
| Téléphone éteint | Statut hors-ligne (position figée « éteint », avatar grisé), alerte éteint/rallumé ; déclenché automatiquement quand la batterie atteint 0 % |
| Batterie faible | Alerte automatique < 20 %, barres de batterie sur les fiches |
| Onglet Membres | Vue complète des membres du cercle + en attente ; Modifier (photo, prénom, nom, âge + confirmation 18+, sexe, lien, téléphone) et Supprimer, persistés après rechargement. Le Parent modifie/supprime tout le monde ; un membre ne peut modifier que son propre profil (« Vous », modifiable aussi en Parent et en démo) et ne peut rien supprimer |
| Notifications | Bannières en haut à gauche de la carte (fermables, barre de temps, clic → Alertes), cloche avec compteur en haut à gauche — **un toucher arrête/réactive les bips** (🔕 barrée, synchronisé avec Paramètres → Sons de notification ; le SOS reste audible), + notifications système du téléphone via l’API Notification (Paramètres → activer ; affichées quand l’app est en arrière-plan) |
| Messages entre famille | Discussion de groupe du cercle + **messages directs par membre** (sélecteur de conversation, bouton Message de la fiche membre), réponses automatiques, historique conservé (`localStorage`). Inclus dans Zely Plus, illimité dans Zely Famille |
| Objets & animaux (Tile / Pet GPS) | Mia le chat, clés de Léa, sac de Lucas sur la même carte |
| Plans | Modale Premium : Gratuit / Plus 7,99 € / Famille 12,99 € (historique 2 j → 30 j, lieux illimités, SOS dispatch) |
| Vraie géolocalisation | Bouton ⌖ : utilise la position réelle du navigateur pour « Vous » |

Les lieux créés, les réglages et les alertes sont conservés dans `localStorage`.

## Structure

```
index.html      # interface + modales
css/styles.css  # design responsive (desktop : panneau + carte / mobile : carte + panneau bas)
js/app.js       # moteur : simulation des membres, géofencing, conduite, historique, SOS, bulle, chat
manifest.webmanifest
```

## Prochaines étapes (hébergement + réel multi-appareils)

1. **Backend temps réel** : Supabase / Firebase Realtime Database ou WebSocket (Socket.IO) — chaque téléphone publie sa position (throttled ~30 s), les membres s’abonnent au cercle.
2. **Auth** : Supabase Auth / Firebase Auth (email + téléphone), invitation par lien profond.
3. **Mobile** : empaqueter en React Native / Flutter, ou PWA installable (manifest déjà présent) + géolocalisation d’arrière-plan (Capacitor Geolocation) pour un suivi quand l’app est fermée.
4. **Notifications push** : service worker + Web Push (VAPID) pour les alertes de lieux même app fermée.
5. **Sécurité** : règles Firestore/RLS par cercle, expiration des liens temporaires, journal d’accès à la position.

## Recherche (sources)

- life360.com — plans : Gratuit (historique 2 j, 2 Place Alerts), Silver 9,99 $ (7 j, 5 lieux), Gold 16,99 $ (30 j, lieux illimités, crash dispatch, rapports individuels), Platinum 24,99 $.
- support.life360.com — Bubbles (zone approximative jusqu’à 25 miles / 6 h), Drive Detection (≥ ½ mile, > 15 mph), Crash Detection (> 25 mph avant impact, batterie > 10 %).
- greenlight.com / cybernews — comparatifs d’alternatives (Geozilla, FamiSafe…).
