# PrintFlow

Plateforme web de gestion de commandes d'impression : demande de devis en étapes avec prix en temps réel, dépôt de fichiers, devis PDF, messagerie, suivi des statuts et espace équipe / administrateur.

Projet du module « Entrepreneuriat et Gestion de Projet » (ESTN Nador).

**Technologies :** React 18 + Vite · Node.js + Express · PostgreSQL · JWT + bcrypt · PDFKit

---

## Lancer le projet sur votre PC (Windows)

Suivez les étapes dans l'ordre. Toutes les commandes se tapent dans **Git Bash**.

### Étape 1 : installer les outils (une seule fois)

| Outil | Lien | Remarque |
|---|---|---|
| Git (avec Git Bash) | https://git-scm.com/download/win | Garder les options par défaut |
| Node.js (version LTS) | https://nodejs.org | Garder les options par défaut |
| PostgreSQL | https://www.postgresql.org/download/windows | **Notez le mot de passe** de l'utilisateur `postgres`. Gardez le port `5432` |

Fermez puis rouvrez Git Bash, et vérifiez :
```bash
git --version
node -v
psql --version
```
Si `psql` n'est pas reconnu, ajoutez-le au PATH (remplacez `19` par le numéro de version installé dans `C:\Program Files\PostgreSQL`) :
```bash
echo 'export PATH="$PATH:/c/Program Files/PostgreSQL/19/bin"' >> ~/.bashrc
source ~/.bashrc
psql --version
```

### Étape 2 : accès au dépôt

Le dépôt est **public** : vous pouvez le cloner sans invitation.

Pour **modifier** le projet (`git push`), le propriétaire doit vous ajouter comme collaborateur (*Settings → Collaborators*). Vous devez ensuite accepter l'invitation reçue par e-mail, ou sur https://github.com/ayoubelka2/printflow/invitations.

### Étape 3 : récupérer le projet

Placez-vous dans le dossier où vous voulez le projet (par exemple le Bureau), puis clonez :
```bash
cd ~/Desktop
git clone https://github.com/ayoubelka2/printflow.git
cd printflow
```
Cloner un dépôt public ne demande aucun mot de passe. Le compte GitHub n'est nécessaire que pour envoyer des modifications (`git push`) : dans ce cas, si Git demande un mot de passe, utilisez un **Personal Access Token** (GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) → cocher `repo`).

> Dans Git Bash, écrivez les chemins avec des `/` (exemple : `cd ~/Desktop/printflow`), jamais avec des `\`.

### Étape 4 : créer la base de données

Remplacez `VOTRE_MOT_DE_PASSE` par le mot de passe de `postgres` choisi à l'installation :
```bash
export PGPASSWORD=VOTRE_MOT_DE_PASSE
psql -U postgres -c "CREATE ROLE printflow LOGIN PASSWORD 'printflow'"
psql -U postgres -c "CREATE DATABASE printflow OWNER printflow"
```
Vous devez voir `CREATE ROLE` puis `CREATE DATABASE`.

### Étape 5 : créer le fichier de configuration
```bash
cp server/.env.example server/.env
```
Les valeurs par défaut correspondent à la base créée à l'étape 4. Vous pouvez seulement changer `JWT_SECRET` (une longue phrase au choix) dans `server/.env`.

### Étape 6 : installer et construire
```bash
npm run setup
npm run build
```
L'installation prend quelques minutes.

### Étape 7 : démarrer
```bash
npm start
```
Ouvrez **http://localhost:3000** dans le navigateur. Au premier démarrage, les tables et les données de démonstration sont créées automatiquement.

Pour arrêter le serveur : `Ctrl + C`. Pour le relancer plus tard : `cd` dans le dossier puis `npm start`.

---

## Comptes de démonstration

Mot de passe commun : `PrintFlow2026!`

| Rôle | Adresse e-mail |
|---|---|
| Client | client@printflow.demo |
| Employé | equipe@printflow.demo |
| Administrateur | admin@printflow.demo |

---

## Problèmes fréquents

| Message ou problème | Solution |
|---|---|
| `psql: command not found` | Ajouter PostgreSQL au PATH (étape 1) |
| `password authentication failed for user "postgres"` | Mauvais mot de passe `postgres` : utilisez celui choisi à l'installation |
| `role "printflow" already exists` | Le rôle existe déjà : passez à la commande suivante |
| `database "printflow" already exists` | La base existe déjà : passez à l'étape 5 |
| `EADDRINUSE` / port 3000 déjà utilisé | Fermez l'autre serveur, ou mettez `PORT=3001` dans `server/.env` |
| Erreur de connexion à la base au démarrage | Vérifiez que PostgreSQL est lancé et que `DATABASE_URL` dans `server/.env` est correct |
| `cd: No such file or directory` | Utilisez des `/`, et vérifiez les majuscules avec `ls` |
| `Permission denied` ou erreur 403 au `git push` | Vous n'êtes pas encore collaborateur : demandez une invitation au propriétaire et acceptez-la |
| Page blanche sur localhost:3000 | Refaites `npm run build` puis `npm start` |

---

## Modifier le projet et partager ses changements

Ne travaillez pas directement sur `main` : créez une branche.
```bash
git pull                              # récupérer les derniers changements
git switch -c ma-modification         # créer sa branche
# ... modifier les fichiers ...
git add .
git commit -m "Description claire de la modification"
git push -u origin ma-modification
```
Sur GitHub, cliquez ensuite sur **Compare & pull request**, puis **Merge pull request** après vérification. Les autres membres font `git switch main` puis `git pull` pour récupérer le résultat.

**Ne jamais envoyer sur GitHub :** le fichier `server/.env`, les dossiers `node_modules`, `uploads` et `dist` (déjà exclus par `.gitignore`).

---

## Mode développement (rechargement automatique)

Ouvrez deux terminaux :
```bash
npm run dev:server    # API sur le port 3000
npm run dev:client    # interface sur http://localhost:5173
```

## Structure
```
client/     interface React (Vite)
server/     API Express (src/index.js, src/db.js, src/initDb.js)
database/   schema.sql (tables PostgreSQL)
```

## Fonctionnalités
- Inscription / connexion, profil client, 3 rôles : Client, Employé, Administrateur.
- Demande de devis en 3 étapes avec estimation tarifaire et TVA en temps réel.
- Dépôt de fichiers (PDF, PNG, JPEG, AI, PSD ; 8 Mo max, contrôle du contenu).
- Devis numérotés avec versions, PDF téléchargeable, acceptation avec signature, refus motivé ou demande de modification.
- Suivi des statuts : Reçu, Devis envoyé, Accepté, En production, Prêt, Livré.
- Messagerie par commande et notifications.
- Espace équipe (tableau Kanban) et administrateur (analytiques, catalogue et tarifs, utilisateurs).

> Projet de démonstration : ne pas l'exposer sur Internet avec des données réelles sans durcissement supplémentaire (HTTPS, sauvegardes, révocation des sessions).
