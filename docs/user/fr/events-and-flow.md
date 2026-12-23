# Événements et flux

Voyez ce que vos workflows émettent et attendent, et comment ils s'enchaînent.

## Événements

**Événements** liste les événements d'un environnement : ce qui émet chacun, ce qu'il lance et ce qui
l'attend. Cherchez par nom, ne gardez que les événements qui ne lancent rien, que rien n'émet ou que
quelque chose attend, et cliquez un nom pour le lire dans un panneau à côté de la liste, chaque
workflow étant un lien vers sa page. La page **Flux** ouvre le même panneau quand vous cliquez un
événement.

## Le flux

**Flux** dessine comment les workflows d'un environnement s'enchaînent. **Graphe** les dispose de gauche à droite : ce qui lance chaque workflow (une route, un horaire, un événement extérieur), le workflow, les événements qu'il émet, et les workflows qu'ils lancent. Un trait en pointillés va d'un événement à un workflow qui l'attend.

- Glissez le fond pour vous déplacer ; zoomez avec − et + (touches `-`, `+`, `0` sur le canevas) ; **Ajuster** montre tout le graphe dans son cadre, jusqu'à 50 % au plus ; un graphe plus grand se parcourt depuis son coin haut gauche.
- Cliquez sur un workflow ou un événement pour le lire dans un panneau.
- Le filtre entoure ce qu'il trouve ; choisir une application grise les autres.
- **Chaînes** montre une ligne par chaîne, groupée par l'API où elle commence.

## Variables qui manquent à l’environnement

Chaque API liste les variables qu’elle attend dans son `.env.example`. Une ligne avec une valeur
(`STRIPE_KEY=sk_test_…`) est une variable que l’environnement doit définir ; une ligne sans valeur
(`ADMIN_API_KEY=`) est facultative.

Certaines sont attendues alors que leur ligne n'a pas de valeur : les secrets d'un module
(`BASIC_AUTH_SECRET`), les variables d'un module qui n'ont pas de valeur par défaut, et `API_KEY` dès
qu'une route de l'application demande la clé. Une variable d'un module écrite avec sa valeur par défaut
est facultative.

Quand une API d’un environnement n’a pas de valeur pour certaines, son tableau de bord dit lesquelles, par
leur nom, dans une section **Variables**. L’outil lit le `.env.example` de la branche que l’environnement
fait tourner, et chaque API répond avec les noms qui lui manquent. **L’outil ne lit, ne garde ni n’affiche
jamais une valeur** : à renseigner là où l’environnement est hébergé. La section disparaît dès que rien ne
manque.

Elle ne dit rien quand l’environnement ne peut pas répondre : une API d’une ancienne version (voir [Quand un environnement ne répond pas](environments.md#when-an-environment-does-not-respond)), ou qui ne répond pas.
