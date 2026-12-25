# Zély Live — Plan Android / iPhone (à part, non commencé)

Ce document décrit comment obtenir un suivi fiable **écran éteint** et des notifications fiables, sans rien promettre avant de l’avoir testé sur de vrais téléphones.

## Objectif

- Application installable sur Android (Play Store ou APK) et iPhone (App Store ou TestFlight).
- Position envoyée en arrière-plan (écran éteint), avec accord clair de l’utilisateur.
- Notifications push fiables (arrivée, départ, batterie faible, messages).
- Même compte, mêmes données serveur (`zely-data.json`), même simplicité d’usage.

## Option recommandée : enveloppe native avec Capacitor

- Le code web actuel (HTML/CSS/JS) est réutilisé presque tel quel dans une coque native.
- Plugins nécessaires :
  - **Géolocalisation en arrière-plan** : plugin de géolocalisation en arrière-plan (service au premier plan côté Android, autorisation « toujours » côté iOS).
  - **Notifications push** : Firebase Cloud Messaging (Android) et APNs (iOS) ; le serveur `server.js` envoie déjà des push web (VAPID), il faudra ajouter l’envoi vers FCM/APNs.
  - **Contacts** (déjà prévu pour le bouton « Choisir dans mes contacts »), **Téléphone** (déjà géré par `tel:`), **Stockage sécurisé** pour le jeton.

## Étapes

1. **Préparation** (1–2 jours) : compte Google Play, compte Apple Developer, icônes/splash (conserver le logo actuel), numéro de version.
2. **Coque Capacitor + build Android/iOS** (2–3 jours) : projet généré autour du site actuel, test sur un appareil Android et un iPhone.
3. **Arrière-plan Android** (3–5 jours) : service de localisation au premier plan, notification permanente « Zély Live partage votre position », gestion de la batterie (optimisations constructeurs), tests écran éteint 30 min / 2 h / nuit.
4. **Arrière-plan iPhone** (3–5 jours) : autorisation « Toujours », mode « significatif » + visites, limite iOS (l’app peut être mise en pause), tests réels.
5. **Push natifs** (2–3 jours) : clés FCM + APNs côté serveur, envoi aux abonnés natifs en plus du push web.
6. **Conformité et publication** (3–5 jours) : politique de confidentialité, autorisations expliquées, fiche Play Store / App Store, TestFlight, validation.
7. **Bêta réelle** (1 semaine) : Parent + membre, Android + iPhone, écran éteint, batterie faible, arrivées/départs.

## Coûts indicatifs (à confirmer)

- Google Play : **25 $ une seule fois**.
- Apple Developer : **99 $/an**.
- Firebase (FCM) : **gratuit** dans la majorité des usages.
- Certificats / matériel de test : variable (un Android et un iPhone réels sont nécessaires).
- Si l’App Store est refusé ou trop coûteux au début : publier d’abord sur Android, garder la PWA sur iPhone (avec la limite écran éteint clairement affichée).

## Points de vigilance

- Ne jamais afficher « position en direct » si l’app est en arrière-plan sans certitude : garder l’heure de dernière mise à jour.
- Demander l’autorisation de localisation en arrière-plan de façon compréhensible et révocable.
- Ne pas dépendre uniquement du web pour les alertes critiques tant que le natif n’est pas validé sur de vrais appareils.

## Décision

Ce plan n’est **pas commencé**. Il attend votre accord sur le budget (Apple 99 $/an, Google 25 $) et sur la priorité Android d’abord ou les deux en parallèle.
