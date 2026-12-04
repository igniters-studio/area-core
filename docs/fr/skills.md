# Les skills

Trois skills couvrent ce qu'un programme ne peut pas faire seul : décider avec le propriétaire de l'app, lire le code pour trouver où une action se passe vraiment, et modifier ce code. Ils sont écrits au format [Agent Skills](https://agentskills.io), et chacun s'appuie sur la [ligne de commande](cli.md) pour chaque verdict. Un skill ne décide jamais un verdict à la main.

| Skill | Pour | Il écrit | Il ne doit jamais |
| --- | --- | --- | --- |
| [`area-plan`](#area-plan) | écrire ou mettre à jour le plan de tracking | `.area/context.yaml`, `.area/plan.yaml`, `.area/legacy.yaml` (une fois) | modifier le code de l'app |
| [`area-audit`](#area-audit) | dire ce que le tracking peut mesurer, et pourquoi | `.area/audit/inventory.json`, `diagnostic.json`, et la page `report.html` | modifier le code de l'app, ni le plan |
| [`area-fix`](#area-fix) | corriger un manque, ou instrumenter une nouvelle feature | le code de l'app, le catalogue, les listes et les events du plan | ajouter une ligne à la liste legacy, ni renommer un event que l'app envoie déjà |

L'ordre habituel est **plan, puis audit, puis correction**, chacun un point à la fois. Revenez ensuite à `area-fix` pour chaque nouvelle feature, et à `area-audit` quand le tracking a beaucoup changé.

## Les installer

**Dans Claude Code**, par le plugin. Il apporte aussi le serveur MCP, dont les skills se servent pour lire AREA, et le Stop hook :

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

Les skills s'appellent alors `area-core:area-plan`, `area-core:area-audit` et `area-core:area-fix`. Ils se chargent quand une demande correspond à leur description, ou quand vous les nommez.

**Dans un autre agent** qui lit les Agent Skills :

```bash
npx skills add igniters-studio/area-core
```

Sans le serveur MCP, les skills lisent AREA dans `node_modules/area-framework/dist/registry.json` une fois `area-core` installé dans l'app. Ajoutez le serveur à l'agent ([mcp.md](mcp.md)) pour avoir les mêmes outils que dans Claude Code.

Chaque skill lance la ligne de commande en `npx area-core …` quand l'app l'a en dépendance de développement, et en `npx --yes @igniters/area-core@<version> …` sinon.

## `area-plan`

**Demander :** *« Écris le plan de tracking AREA de cette app »*, *« qu'est-ce que cette app devrait tracker ? »*, *« on adopte AREA »*, *« l'action cœur a changé »*.

Ce qu'il fait :

1. **Détermine le cas.** Une app neuve, une app existante qui adopte AREA, une mise à jour du plan, ou une liste legacy qui existe déjà. Cette dernière n'est jamais réécrite.
2. **Lit AREA, les sources et le code.** AREA vient du serveur MCP, ou du fichier du registre. Les sources sont les fichiers de `.area/sources/` (un PRD, des notes), avec leurs hashs. Dans le code, il lit la stack, l'adaptateur d'analytics, chaque appel de tracking (tous comptés, puis lus), les mécaniques et les surfaces de l'action cœur.
3. **Distille `context.yaml` :** l'app, son modèle économique, les objectifs et les questions du propriétaire de l'app.
4. **Propose, puis demande.** Il ne demande au propriétaire de l'app que ce que le code et les sources ne peuvent pas dire :
   - l'action cœur, avec sa liste de types ;
   - le moment aha, avec son `aha_version` ;
   - les objectifs de chaque pilier ;
   - les fenêtres ;
   - la question à laquelle répond chaque event propre à l'app.

   Il ne décide jamais seul de l'action cœur ni du moment aha. Quand personne ne répond, il les écrit comme des hypothèses (`validation.by_owner: false`).
5. **Écrit `plan.yaml` :** chaque mécanique d'AREA, présente ou absente ; les events à condition écartés, avec leur raison ; les listes fermées de l'app ; ses propres events, chacun avec une question. Puis il valide le fichier.
6. **Écrit `legacy.yaml`, une fois,** quand une app existante adopte AREA. Chaque event que l'app envoie déjà reçoit l'event AREA qu'il remplit, et la correspondance de ses propriétés et de ses valeurs. La liste passe par le validateur d'AREA lui-même.
7. **Le catalogue.** Si le code n'a pas de générateur de catalogue, il en propose un : un seul endroit qui définit les events, un `track()` typé, et un script qui écrit le catalogue. Il ne l'impose jamais.
8. **Contrôle et note.** Il lance `check` et `score`, trie ce qui reste entre « à corriger dans le plan » et « pour `area-fix` », et donne le verdict de chaque pilier.

Références incluses dans le skill :
- un modèle commenté de `plan.yaml` et de `context.yaml` ;
- chacune des 14 mécaniques : comment savoir qu'elle est présente, et ses pièges ;
- comment faire correspondre les events legacy ;
- le générateur de catalogue.

## `area-audit`

**Demander :** *« Audite le tracking de cette app »*, *« peut-on se fier à notre taux d'activation ? »*, *« que mesure notre tracking ? »*

Ce qu'il fait :

1. **La partie déterministe.** Il trouve le catalogue et lance le générateur de l'app, avec `--catalog` quand le générateur écrit ailleurs. Sans générateur, il lance `area-core catalog`, puis complète à la main ce que l'extraction n'a pas pu lire. Il lance ensuite `scan --inventory` et `check`.
2. **Lit le code et complète l'inventaire :**
   - `sent` : si un site d'appel envoie vraiment chaque event que définit le catalogue ;
   - `surfaces` : chaque endroit où l'action se fait, trouvé par le code qui exécute l'action, jamais par le nom de l'event. Les chemins que l'utilisateur ne déclenche pas sont marqués ;
   - `semantic_issues` : un event qui part avant le résultat, une annulation envoyée à la simple fermeture, un doublon, une valeur fausse ;
   - les mécaniques, chacune avec sa preuve ;
   - les quatre Fondations. Ce qui n'a pas été observé reste `null`, jamais une supposition ;
   - les divergences entre le plan et le code.
3. **Note** avec `score --inventory … --out .area/audit/diagnostic.json`. Il ajoute ensuite ce que le programme ne peut pas écrire : un résumé, un plan d'action ordonné, les réponses aux questions du propriétaire de l'app, et ses notes (un catalogue tiré du code, des surfaces non tracées, la vérification à l'exécution). Le plan d'action met les Fondations en premier, puis ce qui fait bouger un KPI de référence, puis le reste. Chaque point a son problème, sa correction, du code suggéré et un prompt pour un agent de code.
4. **Rend la page** avec `area-core report --lang <en|fr>` : `.area/audit/report.html`, une page autonome qui s'ouvre depuis le disque. Elle montre :
   - le verdict de chaque pilier, avec son KPI de référence et le volume avec lequel il se lit ;
   - le Minimum Viable Tracking et les Fondations ;
   - ce qui n'a pas été contrôlé ;
   - les events à corriger et les KPI qui ne peuvent pas être mesurés ;
   - le plan d'action, avec son code et ses prompts ;
   - les questions du propriétaire, les constats, les notes et les divergences.

   Le diagnostic est la seule source : la page est rendue à partir de lui, jamais écrite à la main.
5. **En option, un contrôle à l'exécution.** Avec une build de développement locale, il confirme chaque event dans la vue de debug de l'outil d'analytics (Firebase DebugView, par exemple).

Un diagnostic dont `unchecked` est vide a lu les Fondations, les surfaces et la sémantique. Quand `unchecked` n'est pas vide, ses verdicts ne valent que pour ce qui a été contrôlé.

## `area-fix`

**Demander :** *« Corrige A2 de l'audit »*, *« activation_rate est partial, corrige-le »*, *« instrumente la feature de parrainage que je viens de construire »*.

Deux modes :

- **Corriger un manque.** L'entrée est un point du plan d'action du diagnostic, un event manquant, ou un KPI `partial` ou `not_measurable`. Il fait ce que le verdict demande :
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
- **Les noms legacy conservés.** Un event de la liste legacy garde son nom, et la liste elle-même ne change jamais après `adopted_at`.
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
