# Zely Live — Application familiale temps réel (type Life360)

Carte familiale temps réel, zones sécurisées, alertes d'arrivée/départ, historique,
SOS, partage temporaire de position, messages entre proches, notifications push Web.

Le serveur `server.js` sert le site **et** l'API (comptes, invitations, positions GPS,
lieux, messages, partage, push). Aucune donnée de démonstration : chaque téléphone
envoie sa vraie position GPS au serveur.

## Lancer l'application

Prérequis : Node.js ≥ 18.

```bash
npm install          # dépendance : web-push (notifications)
node server.js       # http://localhost:8765
```

Pour un accès depuis un téléphone (GPS) : la page doit être en **HTTPS**
(localhost excepté). Options :

- Tunnel (test rapide, PC allumé requis) : `ngrok http 8765` → lien public HTTPS ;
- Hébergement : voir « Déploiement » plus bas (`fly.toml` / `render.yaml` inclus).

### Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `8765` | Port d'écoute (imposé par Fly/Render en production) |
| `ZELY_DATA_FILE` | `./zely-data.json` | Fichier de données (tests isolés, ou volume persistant) |
| `STRIPE_SECRET_KEY` | — | Active la détection de configuration paiement (le checkout répond 501 tant que l'intégration Stripe n'est pas finalisée) |

HTTPS direct : déposer `key.pem` + `cert.pem` à côté de `server.js` → le serveur
passe automatiquement en HTTPS.

## Parcours utilisateur

1. **Parent** : « Je suis un Parent » → profil (photo, prénom, nom, téléphone, adresse
   par saisie/GPS/carte, confirmation **18 ans ou plus** vérifiée côté serveur) +
   **mot de passe** → le cercle familial est créé. La localisation est demandée
   **au moment du clic** (obligatoire sur iOS Safari, sinon le navigateur la bloque).
2. **Ajouter un membre** (onglet Membres → + Ajouter un membre) : téléphone requis,
   génération d'un **code provisoire `ZL-XXXXXX` valide 2 h**. Le parent peut
   renvoyer un nouveau code, modifier ou supprimer l'invitation (stylo ✎ de la carte).
3. **Membre** : « Je suis un Membre » → numéro + code + mot de passe → il rejoint le cercle.
   Un compte déjà créé (par erreur en « Parent ») peut être rattaché au cercle
   en entrant son mot de passe + le code.
4. **Connexion suivante** : session restaurée automatiquement (jeton valide 30 jours),
   numéro pré-rempli, retour direct au formulaire du rôle habituel si la session a expiré.

## Fonctionnalités réelles

| Fonction | État réel |
|---|---|
| Carte temps réel | Leaflet + tuiles **OpenStreetMap** servies par le serveur (`/tiles/…`, cache disque 30 jours, plafond 200 Mo, repli Esri si OSM ne répond pas) : carte OSM d'origine partout, aucun blocage « Access blocked » côté navigateur |
| GPS réel | `watchPosition` haute précision, cercle de précision, adresse géocodée (Nominatim, biais position puis Maroc par défaut), envoi au serveur ~10 s |
| Hors ligne | Positions mises en file sur l'appareil, envoyées au retour du réseau (badge + compteur) |
| Zones sécurisées | Création/modification/suppression, rayon 100 m → 5 km **modifiable au clavier**, visualisation sur la carte, membres concernés, détection entrée/sortie **côté client et côté serveur** (hystérésis anti-clignotement, précision GPS prise en compte), alertes avec **distance du lieu** + push |
| Notifications | Badge + bip + toast + notification système (onglet caché) + **Web Push VAPID** (Service Worker) pour messages, entrées/sorties de zone et SOS — y compris app fermée (Android, iOS 16.4+ en PWA installée) |
| Messages | Liste des conversations (groupe + directs), fenêtre de conversation au premier plan avec retour arrière, non-lus par conversation, synchronisés serveur |
| SOS | Compte à rebours 3 s + déclenchement immédiat, position précise jointe, message au cercle (push inclus), repli SMS « Envoyer ma position par SMS » si pas de data. **Ce n'est pas un service d'urgence officiel.** |
| Partage temporaire | Lien réel `/s/<id>` (page publique), durée 1 h/4 h/24 h, **révocable** par le créateur, expire automatiquement, n'expose que la dernière position |
| Historique | Trajet du jour par membre (positions serveur fusionnées à l'ouverture), distance, relecture animée |
| Conduite | Statistiques déterministes depuis les positions/vitesses réelles (distance, vitesse max, freinages/accélérations par variation de vitesse ≥ 30 km/h). Pas de détection « téléphone au volant » en web |
| Batterie | Valeur réelle via API Battery (Android/Chrome/PC) ; sur iOS Safari l'API n'existe pas → **saisie manuelle** dans Paramètres, sinon « n.d. » |
| Appareil | Type (téléphone/tablette/ordinateur), plateforme et navigateur détectés (client + repli User-Agent serveur), bouton « Appareil » dans la fiche membre |
| Premium | Plans affichés ; **paiement non intégré** : le bouton répond honnêtement « non configuré » (architecture `GET /api/plan`, `POST /api/plan/checkout` → 501, prête pour Stripe) |
| Bulle | Zone approximative 1–25 km (rayon saisissable), durée configurable, SOS toujours actif |

## Sécurité

- Mots de passe hachés **scrypt** (+ sel), comparaison en temps constant (y compris compte inexistant).
- Jeton de session : seul son **SHA-256** est stocké (migration automatique des anciens jetons), **expiration 30 jours**, révocation à la déconnexion (`POST /api/auth/logout`).
- **Limitation de tentatives** : connexions, inscriptions et jointures (429).
- **18+ parent vérifié côté serveur** à l'inscription.
- Autorisations vérifiées côté serveur sur chaque route (propriétaire du cercle pour invitations/membres ; les messages directs ne sont livrés qu'à leurs deux participants).
- Codes d'invitation : 6 caractères, **2 h**, usage unique, régénérables.
- Fichiers sensibles (`zely-data*.json`, `*.pem`, `.git/`) **inaccessibles** en statique (404) ; en-têtes `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`. HTML/JS/CSS servis en `no-store` et l'app se recharge d'elle-même si une nouvelle version est publiée (pas de version figée en cache).
- Sauvegarde : écriture atomique (`.tmp` + rotation `.backup.json`) à chaque mutation.

## Données

`zely-data.json` (comptes, cercles, invitations, positions courantes, historique borné
à 1000 points/compte, lieux, messages, abonnements push, clés VAPID, état géofencing,
liens de partage). Fichier **jamais commité** (voir `.gitignore`) et jamais servi en HTTP.
Avant toute migration : copier le fichier (copie de secours) puis redémarrer le serveur.

## Tests

```bash
npm test     # node --test tests/ — suite d'intégration API sur instance isolée (port 18765, données temporaires)
```

Couvre : inscription (dont refus sans 18+), connexion/déconnexion révocable, limitation
de tentatives, invitation + jonction, isolation entre deux familles (positions,
historique, messages directs), géofencing serveur, fichier de données non exposé,
partage temporaire (création, accès public, révocation), Premium honnête (501),
persistance après redémarrage.

## Déploiement

- **Fly.io** : `fly.toml` inclus → `fly auth login` puis `fly deploy` (région cdg, HTTPS forcé, port interne 8080 via `PORT`).
- **Render** : `render.yaml` inclus → Blueprint, Runtime Node, Start `node server.js`.
- **Tunnel de test** : `ngrok http 8765` (lien gratuit variable, PC allumé requis).
- Monter un **volume persistant** sur `zely-data.json` en production (ou migrer vers PostgreSQL — voir limites ci-dessous).

## Limites connues (honnêtes)

- **Tuiles OpenStreetMap** : servies via le proxy `/tiles/` du serveur (cache 30 jours) pour éviter les blocages navigateur ; volume adapté à un usage familial. Pour une audience large, utiliser un fournisseur de tuiles commercial (MapTiler, Thunderforest…) ou auto-héberger un serveur de tuiles.

- **Arrière-plan** : un navigateur web ne peut pas suivre le GPS écran éteint/app fermée de façon fiable — iOS Safari coupe dès que l'onglet passe en arrière-plan ; Android Chrome est limité par l'OS. Pour un suivi 24/7, empaqueter en **app native (Capacitor)** avec géolocalisation d'arrière-plan.
- **Notifications push** : Web Push (VAPID) — Android OK ; iOS uniquement via PWA installée (16.4+) ; nécessite l'autorisation de l'utilisateur et un Service Worker actif.
- **Géocodage** : Nominatim public (quotas ~1 req/s, usage test) — passer à un fournisseur commercial en production.
- **Base JSON** : adaptée à un usage familial/test ; pour des milliers d'utilisateurs, migrer vers PostgreSQL/SQLite + files.
- **Paiement** : non intégré (voir Premium ci-dessus).
- **SMS OTP** : remplacé par téléphone + mot de passe ; un vrai OTP SMS demanderait un fournisseur (Twilio/Vonage…).
- **Pass `*6` marocain** : ne couvre que les réseaux sociaux — l'app a besoin d'un forfait data (`*3`) ou Wi-Fi ; le géofencing et le push ne contourneront pas la facturation opérateur.

## Structure

```
index.html      # interface (splash logo, carte plein écran, fenêtres centrées)
css/styles.css  # design vert/blanc Nunito, responsive
js/app.js       # client : GPS réel, sync serveur, géofencing, chat, push, historique
server.js       # API + statique + HTTPS optionnel + géofencing serveur + push VAPID
sw.js           # Service Worker : notifications push
tests/api.test.js
```
