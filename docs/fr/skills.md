# Les skills

🇬🇧 [Read in English](../skills.md) · 🇫🇷 Français

Trois skills couvrent ce qu'un programme ne peut pas faire seul : décider avec le propriétaire de l'app, lire le code pour trouver où une action se passe vraiment, et modifier ce code. Ils sont écrits au format [Agent Skills](https://agentskills.io), et chacun s'appuie sur la [ligne de commande](cli.md) pour chaque verdict. Un skill ne décide jamais un verdict à la main.

| Skill | Pour | Il écrit | Il ne doit jamais |
| --- | --- | --- | --- |
| [`area-plan`](#area-plan) | écrire ou mettre à jour le plan de tracking | `.area/context.yaml`, `.area/plan.yaml`, `.area/legacy.yaml` (une fois, à partir du brouillon de l'audit) | modifier le code de l'app |
| [`area-audit`](#area-audit) | dire ce que le tracking peut mesurer, et pourquoi | `.area/legacy.draft.yaml` (la correspondance proposée), `.area/audit/inventory.json`, `diagnostic.json`, et la page `report.html` | modifier le code de l'app, ni le plan, ni `.area/legacy.yaml` |
| [`area-fix`](#area-fix) | corriger un manque, ou instrumenter une nouvelle feature | le code de l'app, le catalogue, les listes et les events du plan | ajouter une ligne à la liste legacy, ni renommer un event que l'app envoie déjà |

L'ordre dépend de l'app ([getting-started.md](getting-started.md#par-où-commencer)) :

- **elle envoie déjà des events :** audit, puis plan, puis correction. L'audit propose la correspondance des events existants avec AREA, et le plan la valide ;
- **elle n'a encore aucun tracking :** plan, puis correction, puis audit. Il n'y a rien à auditer avant l'envoi des premiers events.

Dans les deux cas, `area-fix` prend un point à la fois. Revenez ensuite à `area-fix` pour chaque nouvelle feature, et à `area-audit` quand le tracking a beaucoup changé.

## Les installer

**Dans Claude Code**, par le plugin. Il apporte aussi le serveur MCP, dont les skills se servent pour lire AREA, et le Stop hook :

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

Les skills s'appellent alors `area-core:area-plan`, `area-core:area-audit` et `area-core:area-fix`. Ils se chargent quand une demande correspond à leur description, ou quand vous les nommez. La première commande répond que la marketplace est déjà sur le disque quand vous l'aviez ajoutée avant, et garde son ancienne copie : lancez `claude plugin marketplace update area-core`, puis `claude plugin update area-core@area-core`, et relancez Claude Code. L'option `analytics_guard` est celle du [Stop hook](#le-stop-hook).

**Dans Codex, Cursor ou un autre agent** qui lit les Agent Skills :

```bash
npx skills add igniters-studio/area-core
```

Sans le serveur MCP, les skills lisent AREA dans `node_modules/area-framework/dist/registry.json` une fois `area-core` installé dans l'app. Ajoutez le serveur à l'agent ([mcp.md](mcp.md)) pour avoir les mêmes outils que dans Claude Code.

Chaque skill lance la ligne de commande en `npx area-core …` quand l'app l'a en dépendance de développement, et en `npx --yes @igniters/area-core@<version> …` sinon.

## Le modèle

Les skills tournent avec le modèle de votre agent de code. Le score de l'audit part de l'inventaire écrit par l'agent : il est donc indicatif, quel que soit le modèle. L'agent écrit l'id de son propre modèle dans l'inventaire (`agent.model`), sans jamais le deviner, `score` le reporte dans le diagnostic, et la page affiche « Score indicatif » et le modèle. `area-core score` sans inventaire reste déterministe, sans cette mention.

## `area-plan`

**Demander :** *« Écris le plan de tracking AREA de cette app »*, *« qu'est-ce que cette app devrait tracker ? »*, *« on adopte AREA »*, *« l'action cœur a changé »*.

Ce qu'il fait :

1. **Détermine le cas.** Une app neuve, une app existante qui adopte AREA, une mise à jour du plan, ou une liste legacy qui existe déjà. Cette dernière n'est jamais réécrite.
2. **Lit AREA, les sources et le code.** AREA vient du serveur MCP, ou du fichier du registre. Les sources sont les fichiers de `.area/sources/` (un PRD, des notes), avec leurs hashs. Dans le code, il lit la stack, l'adaptateur d'analytics, chaque appel de tracking (tous comptés, puis lus), les mécaniques et les surfaces de l'action cœur.
3. **Distille `context.yaml` :** l'app, son modèle économique, les objectifs et les questions du propriétaire de l'app.
4. **Propose, puis demande.** Il ne demande au propriétaire de l'app que ce que le code et les sources ne peuvent pas dire :
   - l'action cœur, une seule par app, avec sa liste de types ;
   - l'aha moment, avec son `aha_version` ;
   - les objectifs de chaque pilier ;
   - les fenêtres ;
   - la question à laquelle répond chaque event propre à l'app.

   Il ne décide jamais seul de l'action cœur ni de l'aha moment. Quand personne ne répond, il les écrit comme des hypothèses (`validation.by_owner: false`).

   Il sépare les faits des choix. Qu'une mécanique existe dans l'app se lit dans le code, et aucune réponse n'y change rien. Les features à suivre sont un choix : « aucune » est l'une des réponses, elle s'écrit `followed: false`, jamais « l'app n'a pas de features », et le skill dit ce que chaque refus change dans le score.

   Il enregistre ce que le propriétaire a vraiment relu (`validated`) et ce qu'il a écrit sans sa relecture (`not_reviewed`), partie par partie, dans `context.yaml` et en tête du plan.
5. **Écrit `plan.yaml` :** chaque mécanique d'AREA, présente ou absente ; les events à condition écartés, avec leur raison ; les listes fermées de l'app ; ses propres events, chacun avec une question. Puis il valide le fichier.
6. **Écrit `legacy.yaml`, une fois,** quand une app existante adopte AREA. Quand l'audit a laissé `.area/legacy.draft.yaml`, il valide ce brouillon plutôt que de partir de rien : il vérifie chaque entrée dans le code, la présente au propriétaire de l'app event par event, écrit `.area/legacy.yaml` avec le jour de la validation comme `adopted_at`, et supprime le brouillon. Sans brouillon, il fait correspondre chaque event que l'app envoie déjà à l'event AREA qu'il remplit, avec ses propriétés et ses valeurs. Pour chaque event propre à l'app, le propriétaire dit à quelle question il répond : il le garde sous son nom (`own: true`), ou le retire. Le renommer n'est jamais exigé. Dans les deux cas, un seul event au plus remplit `core_action_completed`, et la liste passe par le validateur d'AREA lui-même.
7. **Le catalogue.** Si le code n'a pas de générateur de catalogue, il en propose un : un seul endroit qui définit les events, un `track()` typé, et un script qui écrit le catalogue. Il ne l'impose jamais.
8. **Contrôle et note.** Il lance `check` et `score`, trie ce qui reste entre « à corriger dans le plan » et « pour `area-fix` », et donne le verdict de chaque pilier.

Références incluses dans le skill :
- un modèle commenté de `plan.yaml` et de `context.yaml` ;
- chacune des 14 mécaniques : comment savoir qu'elle est présente, et ses pièges ; quand un résultat que l'app produit d'elle-même compte comme action cœur ;
- comment valider le brouillon de l'audit, et comment faire correspondre les events legacy ;
- le générateur de catalogue.

## `area-audit`

**Demander :** *« Audite le tracking de cette app »*, *« peut-on se fier à notre taux d'activation ? »*, *« que mesure notre tracking ? »*

**Temps et tokens :** 10 à 20 minutes et 6 à 9 millions de vos tokens sur une app d'environ 340 fichiers de code ([en savoir plus](getting-started.md#temps-et-tokens)). Le skill le dit avant de commencer.

Ce qu'il fait :

1. **La partie déterministe.** Il trouve le catalogue et lance le générateur de l'app, avec `--catalog` quand le générateur écrit ailleurs. Sans générateur, il lance `area-core catalog`, puis complète à la main ce que l'extraction n'a pas pu lire. Il lance ensuite `scan --inventory` et `check`.
2. **Lit le code et complète l'inventaire :**
   - `sent` : si un site d'appel envoie vraiment chaque event que définit le catalogue ;
   - `surfaces` : chaque endroit où l'action se fait, trouvé par le code qui exécute l'action, jamais par le nom de l'event. Les chemins que l'utilisateur ne déclenche pas sont marqués ;
   - `semantic_issues`, pour chaque event envoyé, les vôtres compris : un event qui part avant le résultat, une annulation envoyée à la simple fermeture, un doublon, un event envoyé à chaque affichage d'un écran alors qu'il désigne une action, une valeur fausse ;
   - les mécaniques, chacune avec sa preuve ;
   - les quatre Fondations. Ce qui n'a pas été observé reste `null`, jamais une supposition ;
   - les divergences entre le plan et le code, et les décisions que les docs du projet notent sur son tracking : l'audit les cite, au lieu de signaler l'écart comme si personne ne l'avait vu ;
   - son propre modèle, dans `agent.model`.
3. **Mappe les events existants,** quand l'app envoie des events et n'a pas de `.area/legacy.yaml`. Il écrit `.area/legacy.draft.yaml`, au format legacy d'AREA :
   - par rôle, jamais par ressemblance de nom : quel event dit que l'app s'ouvre, que l'action cœur est accomplie, que l'aha moment est atteint ;
   - chaque propriété et chaque valeur rapprochée de son équivalent AREA ;
   - un seul event au plus pour `core_action_completed`, choisi avec le test d'AREA : un utilisateur qui ne fait que cette action revient-il pour la valeur de l'app ? Les autres candidats prennent leur vrai rôle, une étape vers l'aha moment ou `feature_used` ;
   - un event qui ne joue aucun rôle d'AREA, et dont le nom ou une propriété ne suit pas AREA, reçoit `own: true` : il garde les deux. Le rôle est cherché d'abord ;
   - un event qui joue un rôle avec un sens faux, par exemple envoyé avant le résultat, ne compte jamais comme l'event AREA : c'est un constat. L'app envoie l'event AREA, et peut garder le sien à côté ;
   - la raison de chaque correspondance dans un commentaire YAML.

   Il ne propose jamais de renommer un event, et n'écrit jamais `.area/legacy.yaml` : le propriétaire valide le brouillon avec `area-plan`.
4. **Note** avec `score --inventory … --out .area/audit/diagnostic.json`. Le score projette le brouillon de lui-même : à côté des verdicts d'aujourd'hui, le diagnostic reçoit ceux qu'aurait l'app avec la correspondance, et les events AREA qui manquent même avec elle ([scoring.md](scoring.md#7-la-projection)). Il ajoute ensuite ce que le programme ne peut pas écrire : un résumé, un plan d'action ordonné, les réponses aux questions du propriétaire de l'app, et ses notes (un catalogue tiré du code, des surfaces non tracées, la vérification à l'exécution). Le plan d'action met les Fondations en premier, puis ce qui fait bouger un KPI de référence, puis le reste. Chaque point a son numéro (`A1`, `A2`…), son problème, sa correction, du code suggéré et un prompt pour un agent de code. Avant d'écrire un point, le skill le vérifie dans le registre d'AREA (le moment où part l'event, ses propriétés requises et leurs valeurs), et vérifie son code avec sa propre liste de fautes : il ne suggère jamais ce qu'il signalerait.
5. **Rend la page** avec `area-core report --lang <en|fr>` : `.area/audit/report.html`, une page autonome qui s'ouvre depuis le disque. Elle montre :
   - d'abord le résumé, et le Minimum Viable Tracking avec ce dont est fait le reste : manquants, incomplets, trou de couverture, faux ;
   - le verdict de chaque pilier, avec son KPI de référence et le volume avec lequel il se lit ;
   - que le score est indicatif, avec le modèle qui a écrit l'inventaire, et ce qui n'a pas été contrôlé ;
   - le plan d'action, une ligne numérotée par point, son code et son prompt repliés, puis les questions du propriétaire ;
   - en dessous, repliés : les events à corriger, les KPI qui ne peuvent pas être mesurés, les Fondations, vos events face à AREA (chaque event du catalogue par statut, puis les events AREA qui manquent encore), les events propres à l'app, les constats, les notes et les divergences ;
   - avec un brouillon, chaque verdict aujourd'hui et avec la correspondance proposée.

   Le diagnostic est la seule source : la page est rendue à partir de lui, jamais écrite à la main.
6. **En option, un contrôle à l'exécution.** Avec une build de développement locale, il confirme chaque event dans la vue de debug de l'outil d'analytics (Firebase DebugView, par exemple), ou par le serveur MCP de l'outil quand votre agent l'a. L'audit n'a pas besoin de cette connexion : elle ajoute ce qui arrive vraiment, que le code ne montre pas.

Lancez-le en mode normal, pas en mode plan : il lance des commandes et écrit des fichiers dans `.area/`. Il ne modifie jamais le code de l'app.

Un diagnostic dont `unchecked` est vide a lu les Fondations, les surfaces et la sémantique. Quand `unchecked` n'est pas vide, ses verdicts ne valent que pour ce qui a été contrôlé.

## `area-fix`

**Demander :** *« Corrige A2 de l'audit »*, *« activation_rate est partial, corrige-le »*, *« instrumente la feature de parrainage que je viens de construire »*.

Deux modes :

- **Corriger un manque.** L'entrée est un point du plan d'action du diagnostic, par le numéro qu'affiche la page (« A4 »), un event manquant, ou un KPI `partial` ou `not_measurable`. Il fait ce que le verdict demande :
  - envoyer l'event manquant ;
  - ajouter la propriété manquante ;
  - envoyer depuis la surface oubliée ;
  - déplacer l'appel après le résultat ;
  - corriger une Fondation.
- **Instrumenter une nouvelle feature.** Il détermine quelles mécaniques d'AREA la feature contient, et prend les events que ces mécaniques exigent (outil MCP `candidate_events`). Il nomme les events propres à l'app avec `check_name`. Il met à jour le plan (mécaniques, listes fermées, events de l'app avec leur question), puis écrit les appels.

Dans les deux modes :

- **Un seul adaptateur.** Les appels passent par l'unique adaptateur d'analytics de l'app, jamais par des appels au SDK éparpillés dans les écrans.
- **Depuis le code qui exécute l'action,** pour que chaque surface envoie l'event : un écran, un widget, une action de notification, une extension. Le handler d'un bouton, c'est trop tôt quand le résultat arrive plus tard.
- **Les bonnes propriétés,** avec des valeurs prises dans les listes fermées.
- **Les noms legacy conservés.** Un event de la liste legacy, ou proposé dans le brouillon de l'audit, garde son nom, qu'il remplisse un event AREA ou soit propre à l'app, et la liste elle-même ne change jamais après `adopted_at`. Un event legacy qui remplit `core_action_completed` sans `core_action_type` reçoit la propriété, pas un nouveau nom.
- **Les versions.** Quand `check` avertit que la ligne de commande, le plugin et la devDependency nomment des versions différentes d'area-core (`versions_differ`), il dit lesquelles au propriétaire de l'app, et la commande qui les aligne.
- **Avant et après.** Il termine par `check`, `score` et `scan --changed`, et montre les verdicts avant et après.

Références incluses dans le skill :
- un exemple d'adaptateur typé. Ses types viennent de `npx area-framework types` : un nom d'event ou une valeur erronés cassent le build ;
- des exemples d'intégration pour React Native et Expo, qui couvrent chaque event du socle, les mécaniques et les Fondations ;
- les pièges à éviter ;
- la vérification dans la vue de debug ;
- des guides facultatifs pour Firebase et Mixpanel.

## Le Stop hook

Le plugin lance `area-core scan --changed --hook` à la fin de chaque tour de Claude Code :

- **Ce qu'il signale :** un écran de la modification non commitée qui ajoute une interaction (un handler d'appui, un lien, une navigation) et ne contient aucun appel de tracking. Il renvoie vers `area-fix`.
- **Ce qu'il ne fait pas :** il ne bloque jamais le tour, et ne se répète pas dans un même tour.
- **La fausse alerte :** il ne lit que le fichier de l'écran. Un écran dont le résultat est tracké dans un service partagé est signalé quand même. Laissez-le : n'ajoutez jamais un appel pour la seule raison de faire taire l'avertissement.
- **Le couper :** mettez l'option `analytics_guard` du plugin à `false`.
