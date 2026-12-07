# Devinémoi

Jeu de devinette sémantique en français : on cherche un mot secret, chaque proposition reçoit une « température » selon sa proximité de sens (similarité cosinus de word embeddings). Projet personnel de l'utilisateur, pour jouer avec ses amis et en stream Twitch. Répondre en français.

## Choix déjà faits
- Nom : **Devinémoi** (le dossier `D:\Jeux Twitch` sera renommé).
- Parties **illimitées** (bouton « Nouvelle partie », secret tiré au hasard), pas un mot par jour.
- **Multijoueur** : salons avec code à 5 lettres + lien `?salon=CODE`, essais partagés en temps réel avec pseudo. Backend : **Firebase Realtime Database** (SDK compat 10.14.1 via CDN).
- Hébergement prévu : **GitHub Pages** (site 100 % statique, tout le calcul se fait dans le navigateur).
- Jeu original : ne pas reprendre le nom, l'interface ni le look de Cémantix.

## Fichiers
- `index.html`, `style.css`, `jeu.js` : le jeu.
- `firebase-config.js` : config Firebase (encore `null` → solo uniquement).
- Dictionnaire en deux niveaux :
  - `data/mots.txt` + `data/vecteurs.bin` : 100 000 mots courants (int8, 128 dims), chargés au démarrage, servent au classement (rang).
  - `data/mots_rares.txt` + `data/vecteurs_rares.bin` : 400 000 mots rares (51 Mo), chargés en arrière-plan, gardés en int8 en mémoire ; leur rang = nombre de mots courants plus proches. Index = 100 000 + position.
  - `data/secrets.txt` : 4 000 mots secrets possibles (pris parmi les mots courants, jamais un nom propre).
- Les noms propres de fastText (Twitch, Paris…) sont gardés en minuscules. Fichiers texte en fins de ligne `\n` (le jeu accepte aussi `\r\n`).
- `outils/preparer_donnees.py` : régénère `data/` depuis fastText `cc.fr.300.vec.gz` (streaming, ~1 M lignes, PCA à 128 dims calculée sur les mots courants). Nécessite numpy.
- `outils/choisir_secrets.py` : à lancer après preparer_donnees.py ; réécrit `data/secrets.txt` avec des noms communs au singulier (base Lexique 3 de lexique.org, téléchargée automatiquement).
- `npm run dev` : serveur local (http-server, port 8080, sans cache).

## Structure Firebase
`salons/{CODE}` : `{ secret: idx, partie: n, abandon?: true, cree, joueurs: {pushId: pseudo}, essais: {pushId: {idx, joueur, partie, t}} }`. Les essais sont filtrés par numéro de `partie`.

## Test local
`npm run dev` (ou `python -m http.server 8080`) dans le dossier puis http://localhost:8080 (le fichier ouvert directement ne charge pas les données).

## Reste à faire
1. Tester le jeu dans un navigateur (pas encore fait).
2. L'utilisateur crée le projet Firebase et fournit la config, puis écrire des règles de base de données (le mode test expire au bout de 30 jours).
3. Mise en ligne sur GitHub Pages.
4. Option proposée : le chat Twitch joue directement dans un salon (pas encore confirmé).
