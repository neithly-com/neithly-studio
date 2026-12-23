# Relier Staging et Production

C'est vous qui les hébergez. L'outil les lit.

## 1. Déployer

Déployez la branche avec votre hébergeur (`staging`, ou `main` pour la production). Chaque API a besoin de PostgreSQL, de Valkey et des variables de son `.env.example`.

## 2. Faire la clé d'administration

Donnez à toutes les API de l'environnement la même `ADMIN_API_KEY` : `openssl rand -hex 32`. Gardez-la comme un mot de passe de base de données : qui l'a lit les données.

## 3. Ajouter l'environnement

Dans l'outil, donnez l'adresse de chaque application et cette clé. Utilisez **Tester la connexion**, puis enregistrez. Marquez-le comme **protégé**.

Rien ne le déploie pour vous : redéployez avec votre hébergeur quand la branche avance.

## Ensuite

- [Les environnements](../environments.md)
