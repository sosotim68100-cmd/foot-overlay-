# Overlay Foot Live — Backend Node.js + Dashboard + Overlay OBS

Système complet : un backend Node.js interroge **une seule source** (API-Football)
et pousse les données en temps réel (score, minute, stats, compositions) au dashboard
admin et à l'overlay OBS via WebSocket.

## 1. Récupérer une clé API-Football

- Va sur https://rapidapi.com/api-sports/api/api-football
- Crée un compte, souscris au plan qui te convient :
  - **Free** : 100 requêtes/jour (ok pour tester)
  - **Pro** : 19$/mois, 7 500 requêtes/jour (largement suffisant pour ~5 matchs/semaine
    avec un rafraîchissement toutes les 20s, soit environ 12 000 à 24 000 requêtes/mois)
- Copie ta clé API ("X-RapidAPI-Key")

## 2. Déployer sur Render

1. Crée un nouveau dépôt Git (GitHub par exemple) et pousse ce dossier dedans
2. Sur Render : **New +** → **Web Service** → connecte ton dépôt
3. Configuration du service :
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
   - **Environment** : ajoute ces variables (onglet "Environment") :
     - `RAPIDAPI_KEY` = ta clé API-Football
     - `ADMIN_PASSWORD` = un mot de passe de ton choix (protège le dashboard)
4. Déploie. Render te donne une URL du type `https://ton-service.onrender.com`

## 3. Utiliser le dashboard

1. Va sur `https://ton-service.onrender.com/dashboard.html`
2. Rentre ton mot de passe admin (celui mis dans `ADMIN_PASSWORD`)
3. Choisis une date, tape le nom d'une équipe (optionnel), clique **Chercher**
4. Clique **Lancer** sur le match qui t'intéresse
5. Le backend commence à interroger l'API toutes les 20 secondes et pousse les
   mises à jour à l'overlay automatiquement

## 4. Ajouter l'overlay dans OBS

1. Dans OBS : clic droit sur ta scène → **Ajouter** → **Source Navigateur**
2. URL : `https://ton-service.onrender.com/overlay.html`
3. Largeur **1920**, Hauteur **1080**
4. Coche "Actualiser le navigateur quand la scène devient active"
5. Valide — le fond est transparent, ça se pose directement sur ta scène

L'overlay affiche automatiquement :
- score + minute + logos (mis à jour en continu)
- possession, tirs, tirs cadrés, corners, fautes
- compositions + formations (récupérées une fois au lancement du match)

## 5. Arrêter le suivi

Sur le dashboard, clique **Arrêter le suivi**. L'overlay repasse en attente
automatiquement (pas besoin de retirer la source d'OBS).

## Notes importantes

- **Un seul match à la fois** dans cette version (volontairement simple pour le MVP).
  Si tu veux gérer plusieurs matchs en parallèle, dis-le moi, ça se rajoute.
- **Le mot de passe admin** protège seulement le lancement/arrêt (`/api/start`,
  `/api/stop`), pas la recherche. C'est suffisant pour un usage perso mais pas
  destiné à un vrai système multi-utilisateurs.
- **Render (plan gratuit)** met le service en veille après inactivité — le premier
  chargement du dashboard/overlay après une pause peut prendre 30-60s. Si ça te
  gêne en live, passe sur un plan payant Render qui reste toujours actif.
- Si l'API ne renvoie pas encore les stats ou les compositions (match pas encore
  commencé, ou données pas encore publiées par le fournisseur), l'overlay affiche
  simplement 0 ou vide jusqu'à la prochaine mise à jour — c'est normal, l'IA/le
  backend ne peut pas inventer une donnée que l'API n'a pas encore.
