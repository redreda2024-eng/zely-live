# Zély Live — Fiabilité et sauvegarde des données (v331)

## 1. Où sont les données aujourd’hui

| Donnée | Où elle est enregistrée | Survit au redémarrage du téléphone | Perdue si… |
|---|---|---|---|
| Comptes, famille, positions, lieux, messages, alertes, arrivées/départs (`placeLog`) | Serveur : `zely-data.json` (`~/zely-live/zely-data.json`) | Oui | Disque du serveur perdu ou fichier effacé sans sauvegarde |
| Réglages, Grand texte, conversations locales, famille en mode démo | `localStorage` du navigateur du téléphone | Oui | Effacement des données du site, désinstallation, navigation privée |
| Jeton de connexion | `localStorage` du téléphone | Oui | Effacement des données du site (il suffit de se reconnecter) |

- Le serveur écrit `zely-data.json` de façon atomique (fichier `.tmp` puis renommage) et garde une copie `zely-data.json.backup.json`.
- Les alertes sont conservées côté serveur (`DB.alerts`, 1 500 max) et les passages arrivent/départ aussi (`DB.placeLog`, 5 000 max). Un redémarrage du service ne les efface pas : vérifié après plusieurs redémarrages, le fichier fait ~160 Ko et le disque a 34 Go libres (25/12/2026).
- **Limite actuelle** : tout tient dans **un seul fichier sur un seul serveur**. En cas de panne disque ou de fausse manœuvre, on perd tout. Il n’y a pas encore de sauvegarde automatique quotidienne hors serveur.

## 2. Ce qui n’est pas garanti (à dire clairement)

- **Écran éteint** : une application web (PWA) ne peut pas promettre d’envoyer la position en continu quand l’écran est éteint ou le navigateur fermé. La position est envoyée quand l’application est ouverte (ou au retour au premier plan). Le texte de l’application ne promet pas le contraire.
- **Batterie faible** : la carte « Aujourd’hui » et les alertes reposent sur la dernière position reçue. Si le téléphone est éteint, la dernière position connue s’affiche avec la mention correspondante.
- **Notifications** : elles fonctionnent quand le navigateur l’autorise (Android/Chrome surtout). Sur iPhone, elles sont limitées par iOS pour les sites web.

## 3. Solution proposée (avec coût indicatif)

1. **Sauvegarde automatique quotidienne hors serveur (priorité)** — script `tar` + envoi chiffré vers un stockage objet (Scaleway, OVH, Backblaze B2, etc.).
   - Coût : souvent **0 à 2 €/mois** pour moins de 1 Go (les données font moins de 1 Mo ; autant dire gratuit).
   - Mise en place : ~1 h, sans interruption de service.
2. **Snapshot du serveur (option)** — snapshot hebdomadaire du VPS chez l’hébergeur.
   - Coût : généralement **1 à 3 €/mois** selon l’hébergeur.
3. **Export manuel** — bouton « Exporter mes données » ou copie du fichier `zely-data.json` par le Parent. Coût : 0 €, mais dépend de l’utilisateur.
4. **Paiement / abonnements** : non branchés, donc aucune offre payante n’est affichée (déjà retirée au lot 1).

## 4. Ce qui a été vérifié pour cette version

- `zely-data.json` contient bien les comptes, cercles, lieux, messages, alertes et `placeLog` (arrivées/départs).
- Redémarrage du service `zely-live` : données toujours présentes, service `active`.
- Grand texte mémorisé sur l’appareil (`zely_big_text`) : conservé après rechargement.
- Première utilisation mémorisée (`zely_onboarded_v1`) : ne se réaffiche pas.
- Mode hors ligne des messages : un message non envoyé affiche « Non envoyé, réessayer » et peut être renvoyé.

## 5. À tester sur un vrai téléphone

- Autoriser la position puis fermer/rouvrir le navigateur : la position remonte-t-elle ?
- Éteindre l’écran 5 minutes : constater que la position ne s’actualise pas (comportement normal d’une PWA).
- Effacer les données du site : se reconnecter et vérifier que la famille et les lieux sont bien rechargés depuis le serveur.
