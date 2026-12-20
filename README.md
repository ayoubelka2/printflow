# PrintFlow

Plateforme web de gestion de commandes d'impression : demande de devis en étapes avec prix en temps réel, dépôt de fichiers, devis PDF, messagerie, suivi des statuts et espace équipe / administrateur.

## Technologies (conformes au cahier des charges)

| Couche | Technologie |
|---|---|
| Frontend | React 18 + Vite (CSS personnalisé), application web installable (PWA) |
| Backend | Node.js + Express, API REST |
| Base de données | PostgreSQL |
| Authentification | JWT (cookie HttpOnly), mots de passe hachés avec bcrypt, 3 rôles : Client, Employé, Administrateur |
| Génération des devis PDF | PDFKit |
| Stockage des fichiers | Volume local sécurisé (`server/uploads/`, accès contrôlé par l'API) |

## Prérequis
- Node.js 18 ou plus récent
- PostgreSQL 14 ou plus récent
- Git (Git Bash sous Windows)

## Installation (Git Bash)

```bash
git clone https://github.com/ayoubelka2/PrintFlow.git
cd PrintFlow
```

1. **Créer la base PostgreSQL** (adaptez l'utilisateur) :
```bash
psql -U postgres -c "CREATE ROLE printflow LOGIN PASSWORD 'printflow'"
psql -U postgres -c "CREATE DATABASE printflow OWNER printflow"
```
2. **Configurer l'environnement** :
```bash
cp server/.env.example server/.env
```
puis modifier `server/.env` (au minimum `JWT_SECRET`, et `DATABASE_URL` si vos identifiants PostgreSQL diffèrent).
3. **Installer les dépendances et construire l'interface** :
```bash
npm run setup
npm run build
```
4. **Démarrer** :
```bash
npm start
```
Ouvrir http://localhost:3000. Au premier démarrage, les tables sont créées (`database/schema.sql`) et les données de démonstration sont insérées automatiquement.

### Mode développement (rechargement automatique)
Deux terminaux : `npm run dev:server` (API sur le port 3000) et `npm run dev:client` (interface sur http://localhost:5173).

## Comptes de démonstration
Mot de passe commun : `PrintFlow2026!`

| Rôle | Adresse |
|---|---|
| Client | client@printflow.demo |
| Employé | equipe@printflow.demo |
| Administrateur | admin@printflow.demo |

## Structure
```
client/     interface React (Vite)
server/     API Express (src/index.js, src/db.js, src/initDb.js)
database/   schema.sql (tables PostgreSQL)
```

## Fonctionnalités
- Inscription / connexion, profil client, rôles Client / Employé / Administrateur.
- Demande de devis en 3 étapes avec estimation tarifaire et TVA en temps réel.
- Dépôt de fichiers (PDF, PNG, JPEG, AI, PSD ; 8 Mo max, contrôle du contenu).
- Devis numérotés avec versions, PDF téléchargeable, acceptation avec signature, refus motivé ou demande de modification.
- Suivi des statuts : Reçu, Devis envoyé, Accepté, En production, Prêt, Livré.
- Messagerie par commande et notifications.
- Espace équipe (tableau Kanban) et administrateur (analytiques, catalogue et tarifs, utilisateurs).

> Projet de démonstration : ne pas l'exposer sur Internet avec des données réelles sans durcissement supplémentaire (HTTPS, sauvegardes, révocation des sessions).
