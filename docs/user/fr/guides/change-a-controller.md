# Modifier un contrôleur

Un contrôleur sert les routes d'un module. C'est un fichier comme un autre.

## Changer l'adresse de la route d'un workflow

Ouvrez le workflow, puis **Réglages** : sous **Route**, changez **Méthode** et **Chemin**. L'outil écrit ensemble le workflow et le contrôleur.

## Ajouter votre propre route

Ouvrez le fichier `*.controller.ts` dans l'explorateur et écrivez-la, comme dans tout projet NestJS.

```ts
// Ajoutez Get à l'import de "@nestjs/common".
@Get("ping")
ping() {
  return { ok: true };
}
```

L'éditeur montre le schéma d'un contrôleur en lecture seule : modifiez-le dans le code.

Une route sans décorateur d'accès est publique. Voir [les décorateurs](../reference/routes.md).
