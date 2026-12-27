# Zely Live — instructions pour l'agent IA (OpenCode)

Lis ce fichier en entier, puis `README.md`, avant de modifier quoi que ce soit.

## 1. Le projet
Application familiale de géolocalisation en temps réel (français, public marocain).
- `server.js` : serveur Node (≥ 18) qui sert le site et l'API ; données dans `zely-data.json` (créé à l'exécution).
- `index.html` : interface. `js/app.js` : toute la logique client.
- `css/styles.css`, `luxe.css`, `simple.css`, `vif.css`, `leaflet.css` : styles d'origine.
- `css/design.css` : **le nouveau design** (chargé après les autres).
- `sw.js` : service worker (cache + notifications). `tests/` : tests API et interface.
- Carte : Leaflet, tuiles via le serveur (`/tiles/`, OpenStreetMap, repli Esri).

## 2. Demande du propriétaire (règles à respecter)
1. Changer **seulement le design** : même logique, même programme, même carte.
2. Résultat simple, facile, agréable, comme une vraie application (PC Windows, Android, iPhone).
3. Style **inspiré** d'une messagerie type WhatsApp (vert, listes, bulles, réglages en lignes), y compris réglages et boutons.
4. Barre du bas : **Carte, Famille, Plus** uniquement (un test le vérifie).
5. Textes de l'interface en français.
Demande ton accord au propriétaire avant de modifier `js/app.js`, `server.js` ou les tests.

## 3. Ce qui a été changé
- Ajout de `css/design.css`.
- Une ligne dans `index.html` : le lien vers `css/design.css`.
- Ajout de `LANCER-ZELY.bat`, `AGENTS.md`, `apercu/`.
Aucune autre modification. `js/app.js` et `server.js` sont ceux d'origine.

## 4. Lancer et vérifier
- Windows : double-clic sur `LANCER-ZELY.bat`.
- Sinon : `npm ci` puis `node server.js`, ouvrir http://localhost:8765
- Tests : `node --test tests/api.test.js tests/ui.test.js`
  (`npm test` échoue avec certaines versions de Node, déjà avant le changement de design).
- Référence au moment de la livraison : API 31/31, interface 39/39.

## 5. Comment fonctionne design.css
Le fichier est empilé par couches, les dernières l'emportent :
1. disposition : panneau fixe à gauche (≥ 900 px) ; carte en haut et panneau en bas (< 900 px) ;
2. accueil, liste de la famille, bouton « Ma position » ;
3. « v2 » : avatars colorés, marqueurs, onglets, menu Plus ;
4. thème messagerie (vert), discussion ;
5. réglages, fenêtres, boutons, interrupteurs.

Pièges :
- Les styles d'origine utilisent beaucoup `!important` et des sélecteurs forts ; d'où les `#panel#panel#panel`. Vérifie le rendu réel après chaque changement.
- `app.js` déplace `#btnLocateMe` dans `#avatarRail` : ne pas masquer `#avatarRail` avec `display:none`.
- `#settingsModal` a sa propre barre de navigation (`.zset-nav`).
- Le service worker garde en cache les fichiers `?v=NNN` : après une modification de `design.css`, augmente son numéro dans `index.html` (ex. `?v=384`) et relance les tests.

## 6. Couleurs actuelles
`#008069` vert principal · `#25D366` vert vif · `#D9FDD3` bulle envoyée · `#D8FDD2` onglet actif ·
`#E7FCE3` fond d'icône · `#EFEAE2` fond de discussion · `#F0F2F5` gris clair · `#111B21` texte · `#667781` texte secondaire.
Certaines règles des couches 1 à 3 citent encore `#2448D8` (bleu) ; elles sont en partie recouvertes par le thème.

## 7. Tâches recommandées (à confirmer avec le propriétaire)
1. **Juridique** : ces couleurs et bulles sont très proches de WhatsApp. Avant toute publication, passer aux couleurs du logo Zely Live et changer le fond de discussion. Ne jamais utiliser le nom, le logo ou les icônes de WhatsApp.
2. Nettoyer `design.css` : regrouper les couleurs en variables, fusionner les couches, réduire les `!important`.
3. Vérifier chaque fenêtre (ajout de membre, lieux, partage, bulle, agenda, trajets, alertes, connexion) et corriger les restes de bleu.
4. Tester sur de vrais appareils : Windows (Chrome/Edge), Android, iPhone (Safari, zones sûres).
5. Le README décrit un SOS, mais aucun bouton SOS n'a été trouvé dans `index.html` : le signaler au propriétaire, ne pas l'ajouter sans accord.

## 8. Non vérifié à la livraison
- L'affichage réel des tuiles de carte (réseau bloqué dans l'environnement de création).
- `LANCER-ZELY.bat` sur un vrai Windows.
- Android et iPhone réels (rendu contrôlé seulement avec Chromium en tailles PC et mobile).

## 9. Publication (Google Play / App Store)
Il faut : serveur en ligne en HTTPS avec stockage persistant ; emballage natif (par ex. Capacitor, voir README) ;
géolocalisation en arrière-plan ; comptes développeur ; politique de confidentialité et consentement
(au Maroc : loi 09-08, CNDP, à confirmer avec un juriste, surtout pour les mineurs).

## 10. Sécurité
Ne jamais publier ni partager `zely-data.json`, `*.pem` ou des clés.
`apercu/demo-hors-serveur.html` est une démo à données fictives : ne pas la déployer.
