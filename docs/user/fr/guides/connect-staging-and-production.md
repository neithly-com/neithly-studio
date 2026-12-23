# Relier Staging et Production

C'est vous qui les hébergez. L'outil les lit.

## 1. Déployer

Déployez la branche avec votre hébergeur (`staging`, ou `main` pour la production). Chaque API a besoin de PostgreSQL, de Valkey et des variables de son `.env.example`. Définissez aussi `API_KEY` et `APPS_SECRET`, vides dans ce fichier : sans eux, les routes qu'ils protègent refusent tous les appels. L'application applique ses migrations à son démarrage.

## 2. Faire la clé d'administration

Donnez à toutes les API de l'environnement la même `ADMIN_API_KEY` : `openssl rand -hex 32`. Gardez-la comme un mot de passe de base de données : qui l'a lit les données.

## 3. Ajouter l'environnement

Dans l'outil, donnez cette clé dans **Clé d'administration**, puis, pour chaque application, cochez **Déployée dans** et donnez son **Adresse**. Changer une adresse plus tard redemande la clé. Utilisez **Tester la connexion**, puis enregistrez. Marquez-le comme **protégé**.

Rien ne le déploie pour vous : redéployez avec votre hébergeur quand la branche avance.

## Ensuite

- [Les environnements](../environments.md)
