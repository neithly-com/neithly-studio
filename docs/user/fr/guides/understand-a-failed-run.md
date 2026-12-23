# Comprendre un run échoué

## 1. Le trouver

Ouvrez **Runs** dans l'environnement, et choisissez **Échoué** dans le filtre **Statut**.

## 2. Le lire

Sélectionnez le run échoué, puis l'icône d'agrandissement pour sa page entière : **Erreur** dit pourquoi elle a échoué, **Entrée** sur quoi elle travaillait, quand le run l'a gardé. **Organigramme** montre où le run s'est arrêté.

![Un run échoué : l'erreur, les étapes et l'entrée](../../images/fr/understand-a-failed-run-page.webp)

## 3. Corriger et repartir

| Bouton                           | Ce qu'il fait                                                        |
| -------------------------------- | -------------------------------------------------------------------- |
| **Réessayer**                    | Reprend à l'étape échouée. Les étapes terminées ne sont pas refaites |
| **Relancer avec la même entrée** | Un nouveau run : toutes les étapes rejouent, paiements compris       |

## Ensuite

- [Runs et monitoring](../runs.md)
