# Vérifier avant de déployer

La commande `neithly-studio check` trouve les problèmes avant de pousser ou de déployer.

## Vérifier votre code

`neithly-studio check` lit le code de votre copie de travail comme le fait l’éditeur et liste ses problèmes, un
par ligne avec son fichier et sa ligne. Il n’a besoin ni du réseau ni d’une clé, et ne change rien.

```bash
pnpm neithly-studio check
```

Une erreur (un workflow déclaré deux fois, par exemple) le fait sortir avec le code 1 ; les
avertissements sont affichés et ne le font pas échouer. Il sort avec 2 si le dossier ne peut pas être
lu. `--json` donne la même chose en JSON, pour une CI, et `--root <dossier>` lit un autre dossier que
le dossier courant.

## Vérifier un environnement avant de déployer

`neithly-studio check --env <environnement>` compare le code que vous allez déployer avec ce qui tourne là.
Il lit votre arbre de travail et l’API d’administration de l’environnement, et ne change rien.

Dites où tourne l’environnement dans `neithly-studio.json`, à la racine du dépôt : l’adresse de chaque
application de `apps/`. Il ne contient aucune clé.

```json
{
  "environments": {
    "staging": {
      "applications": {
        "api": "https://api.staging.example.com",
        "billing": "https://billing.staging.example.com"
      }
    }
  }
}
```

La clé d’administration de l’environnement (`ADMIN_API_KEY`) va dans la variable
`NEITHLY_STUDIO_KEY_<NOM>`, ici `NEITHLY_STUDIO_KEY_STAGING`. Puis, depuis le dépôt de l’outil :

```bash
NEITHLY_STUDIO_KEY_STAGING=… pnpm neithly-studio check --env staging
```

Il dit, pour chaque application, les variables que son `.env.example` attend et pour lesquelles
l’environnement n’a pas de valeur (leur nom seulement, comme sur le tableau de bord), et les runs non
terminés qu’un déploiement laisserait **bloqués · version manquante** : des runs d’une version de
workflow dont le code n’est plus dans `apps/`. Gardez cette version à côté de la nouvelle, comme le
fait l’éditeur, ou annulez d’abord ces runs. Les runs déjà bloqués sont listés aussi, et ne font pas
échouer la vérification.

| Code de sortie | Veut dire                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| 0              | Rien ne gêne un déploiement                                                                                   |
| 1              | Un déploiement casserait quelque chose : variables manquantes, ou runs privés de leur code                    |
| 2              | Quelque chose n’a pas pu être vérifié (une application ne répond pas, ou est trop ancienne), ou mauvais appel |

`--json` écrit la même chose en JSON, pour une CI. `--root <dossier>` lit un autre dossier que le dossier courant.
