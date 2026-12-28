# area-core

🇬🇧 **[Read in English](README.md)** · 🇫🇷 Français

**Le [framework AREA](https://github.com/igniters-studio/area-framework), appliqué au repo d'une app mobile.**

AREA dit quoi tracker et pourquoi. area-core vérifie qu'une app le fait, et dit quels KPI son tracking permet déjà de lire.

`v0.9.2` · AREA `0.5.0` · [Apache 2.0](LICENSE)

Pensé d'abord pour React Native et Expo, il a trois parties :

- **Une ligne de commande déterministe**, `area-core`, sans LLM :
  - contrôle le nommage et le Minimum Viable Tracking ;
  - donne un verdict pour chaque KPI ;
  - note chaque pilier ;
  - vérifie que la liste legacy reste fermée.
- **Trois skills**, au format Agent Skills :
  - `area-plan` écrit le plan de tracking ;
  - `area-audit` lit le code, propose la correspondance des events que l'app envoie déjà avec ceux d'AREA, et écrit le diagnostic ;
  - `area-fix` traduit les recommandations en code.

  Le score d'un audit est indicatif, avec le modèle qui l'a écrit.

  Ils tournent dans votre agent de code, avec vos propres tokens. Sur une app d'environ 340 fichiers de code, un audit prend **10 à 20 minutes et 6 à 9 millions de tokens**, dont environ 90 % relus depuis le cache ([en savoir plus](docs/fr/getting-started.md#temps-et-tokens)).
- **Un serveur MCP en lecture seule**, `area-core mcp`. Il sert à n'importe quel agent le registre AREA et le contrôle de nommage.

area-core lit AREA dans le package [`area-framework`](https://www.npmjs.com/package/area-framework), épinglé sur une version exacte, jamais dans une copie. Chaque version d'area-core suit une version d'AREA, et `area-core --version` affiche les deux.

## Documentation

| Guide | Contenu |
| --- | --- |
| [Démarrer](docs/fr/getting-started.md) | **Commencez ici.** Un parcours pour une app qui tracke déjà, un autre pour une app sans tracking |
| [La ligne de commande](docs/fr/cli.md) | Chaque commande et option, avec des sorties réelles, les codes de sortie et une recette de CI |
| [Les skills](docs/fr/skills.md) | Ce que font, demandent et écrivent `area-plan`, `area-audit` et `area-fix` |
| [Les fichiers](docs/fr/files.md) | Tout le contenu de `.area/`, champ par champ |
| [Comment le score est décidé](docs/fr/scoring.md) | Les règles derrière chaque verdict |
| [Le serveur MCP](docs/fr/mcp.md) | Ses outils, et comment l'ajouter à un agent |

## Installation

**Dans une app**, en dépendance de développement épinglée sur une version exacte, pour que les contrôles tournent de la même façon en CI. Avec le gestionnaire de paquets de l'app :

| | Installer | Lancer |
| --- | --- | --- |
| **npm** | `npm i -D -E @igniters/area-core` | `npx area-core` |
| **Yarn** | `yarn add -D -E @igniters/area-core` | `yarn area-core` |
| **pnpm** | `pnpm add -D -E @igniters/area-core` | `pnpm exec area-core` |
| **Bun** | `bun add -d --exact @igniters/area-core` | `bunx area-core` |

Le package est `@igniters/area-core` ; `area-core` n'est que sa commande. Sans le package dans l'app, `npx area-core` cherche un package qui n'est pas le nôtre, et répond 404. Pour le lancer une fois sans l'ajouter : [Essayer sans installer](docs/fr/getting-started.md#essayer-sans-installer).

Les skills s'installent dans votre agent de code, qui les suit pour auditer l'app, écrire le plan et corriger les manques.

**Dans Claude Code**, en plugin. Il apporte les skills, le serveur MCP et un avertissement facultatif :

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

Pour le mettre à jour ensuite : `claude plugin marketplace update area-core`, puis `claude plugin update area-core@area-core`, et relancez Claude Code.

L'avertissement est un Stop hook. À la fin d'un tour, il signale un écran modifié qui ajoute une interaction sans aucun appel de tracking. Il ne bloque jamais, et l'option `analytics_guard` du plugin, mise à `false`, le coupe.

**Dans Codex, Cursor ou un autre agent** qui lit les [Agent Skills](https://agentskills.io) :
- les skills : `npx skills add igniters-studio/area-core` ;
- le serveur MCP : `npx --yes @igniters/area-core@0.9.2 mcp`, en stdio.

## Les fichiers d'une app

Tout ce qu'area-core lit ou écrit vit dans `.area/`, à la racine du repo de l'app, versionné avec le code :

| Fichier | Contenu | Écrit par |
| --- | --- | --- |
| `.area/plan.yaml` | Le plan de tracking au sens d'AREA (détail sous le tableau) | `area-plan`, validé par le propriétaire de l'app |
| `.area/context.yaml` | Ce que le code ne montre pas : l'app, son modèle économique, les objectifs et questions du propriétaire, les sources dont il est tiré | `area-plan` |
| `.area/legacy.yaml` | Les events que l'app envoyait déjà quand elle a adopté AREA, au [format d'AREA](https://github.com/igniters-studio/area-framework/blob/main/spec/fr/mvt.md) | `area-plan`, une fois |
| `.area/legacy.draft.yaml` | La même liste, proposée par l'audit et pas encore validée. `score` la projette ; elle n'est pas fermée | `area-audit`, validée par `area-plan` |
| `.area/sources/` | Les documents dont vient le contexte, un PRD par exemple | le propriétaire de l'app |
| `.area/catalog.json` | Le catalogue d'events : les events et propriétés que le code définit | le générateur de l'app, sinon `area-core catalog` |
| `.area/audit/inventory.json` | Ce que fait le code : des faits, jamais de verdict | `area-core scan`, puis `area-audit` |
| `.area/audit/diagnostic.json` | Les verdicts, le score, le plan d'action | `area-core score`, puis `area-audit` |
| `.area/audit/report.html` | Le diagnostic en une page, à ouvrir dans un navigateur | `area-core report` |

Le plan de tracking contient :
- l'objectif de chaque pilier ;
- l'action cœur et l'aha moment ;
- les fenêtres de mesure ;
- les mécaniques présentes ;
- les listes fermées et les events propres à l'app, chacun avec la question à laquelle il répond.

Les JSON Schemas de ces fichiers sont dans [`schemas/`](schemas). [`schemas/examples/`](schemas/examples) en donne un exemple complet de chacun, celui de Runlog, une app de course fictive. Les schémas sont versionnés avec le package, en `0.6.0` aujourd'hui ; les fichiers de 0.1 à 0.5 restent valides.

### Le catalogue d'events

Les contrôles lisent les events dans un catalogue que génère le code, jamais dans une liste tenue à la main. Son format est celui de l'exemple en anglais du [README](README.md#the-event-catalog). Toute autre clé est permise et ignorée. Son chemin est donné par `catalog` dans le plan, et vaut `.area/catalog.json` par défaut. Si l'app n'a pas de générateur, `area-core catalog` l'extrait du code : il suit les appels du SDK d'analytics à travers les fonctions de l'app, et liste ce qu'il ne résout pas au lieu de le deviner.

## La ligne de commande

Ses commandes :

| Commande | Rôle |
| --- | --- |
| `area-core catalog` | Extrait le catalogue d'events du code ; `--check` dit s'il est à jour |
| `area-core check` | Les trois contrôles du catalogue : `names`, `plan` et `legacy-closure` |
| `area-core score` | Le score : Minimum Viable Tracking et verdicts des KPI |
| `area-core validate <fichier>...` | Valide des fichiers contre les schémas ; `legacy.yaml` passe par le validateur d'AREA |
| `area-core scan` | Lit le code : stack, écrans, imports de SDK, vues d'écran manuelles |
| `area-core scan --changed` | Les écrans modifiés qui ajoutent une interaction sans tracking |
| `area-core report` | Rend le diagnostic en une page HTML autonome |
| `area-core mcp` | Le serveur MCP (stdio, lecture seule) |

Chaque commande prend `--root <dossier>` (l'app, le dossier courant par défaut) et `--json`.

Le `check` complet, et `score`, avertissent aussi (`versions_differ`) quand la ligne de commande, le plugin area-core installé pour l'app et sa devDependency exacte nomment des versions différentes d'area-core. L'avertissement dit comment les aligner, et ne fait jamais échouer.

Codes de sortie :
- `0` : aucun contrôle n'a trouvé d'erreur ; un avertissement ou un point à relire ne fait pas échouer ;
- `1` : un contrôle a trouvé une erreur ;
- `2` : la commande ne peut pas tourner.

- **`check names`** donne un statut à chaque event du catalogue :
  - `area` : un event défini par AREA ;
  - `legacy` : un event de `.area/legacy.yaml`. Il garde son nom et ses propriétés. Il compte comme l'event AREA qu'il remplit (`as`), ou est propre à l'app et n'en remplit aucun (`own: true`) ;
  - `app_defined` : un event propre à l'app, au nom conforme ;
  - `error` : un event propre à l'app, hors liste legacy, dont le nom enfreint une règle.

  Il contrôle aussi les noms de propriétés, le préfixe `is_` ou `has_` des booléens, la longueur des valeurs, et 25 propriétés au plus par event.
- **`check plan`** confronte le catalogue au plan :
  - les events du socle et ceux des mécaniques présentes sont envoyés. Un event à condition peut être écarté dans le plan, avec sa raison ;
  - chaque event AREA porte ses propriétés requises, du bon type, avec des valeurs prises dans les listes fermées. Un event legacy est lu à travers sa correspondance ;
  - les listes propres à l'app sont celles du plan ;
  - chaque event de l'app y est écrit avec sa question ;
  - chaque mécanique y est déclarée, présente ou absente.

  Sans plan, le contrôle avertit une fois (`no_plan`). Un repo qui n'a pas de plan à dessein, comme un template dont les apps sont créées, passe `--plan-optional` pour retirer cet avertissement, et lui seul ; avec un plan, l'option ne change rien. Passez-la là où le repo est contrôlé, jamais dans un script dont une app hérite.
- **`check legacy-closure`** prouve par l'historique git que la liste legacy est fermée depuis `adopted_at`. La référence est la liste telle que commitée ce jour-là ou avant. Ensuite :
  - modifier `area_version` ou `adopted_at` est une erreur ;
  - un retrait est un avertissement ;
  - un event propre à l'app (`own: true`) ajouté plus tard est une erreur : un nouvel event suit les noms d'AREA ;
  - tout autre ajout est signalé **à relire**. AREA ne le permet que pour l'ancien nom d'une entrée qu'il a renommée, et il ne publie pas encore ses renommages en données : area-core ne peut donc ni l'accepter ni le refuser, c'est à une personne de le vérifier ;
  - une exception : une liste fermée avant AREA 0.5.0 ne pouvait pas contenir d'events propres à l'app. Elle peut ajouter une fois ceux que l'app envoyait déjà, et cet ajout est signalé à relire, pas refusé ;
  - un clone superficiel fait échouer le contrôle, faute d'historique. Il ne passe jamais en silence. En CI : `fetch-depth: 0`.
- **`score`** écrit la partie déterministe du diagnostic :
  - les Fondations (identité, propriétés communes, consentement, données de test séparées), chacune `met`, `incomplete`, `missing` ou `unchecked` ;
  - le verdict de chaque event AREA ;
  - le verdict AREA de chaque KPI (`measurable`, `partial`, `not_measurable`), avec ses raisons ;
  - le score : la part des events attendus du Minimum Viable Tracking qui sont corrects, avec le nombre de ceux qui sont manquants, incomplets, avec un trou de couverture ou faux, et, par pilier, le verdict de son KPI de référence.

  Un event legacy compte comme l'event AREA qu'il remplit. S'il lui manque une propriété requise, les KPI qui en ont besoin passent en `partial`. Sans inventaire d'audit, le diagnostic dit ce qu'il n'a pas pu contrôler (`unchecked`). Sans plan, il y ajoute les mécaniques que rien ne montre : elles sont non connues, jamais comptées comme absentes. Le score est entièrement public : il n'a pas de partie cachée.

  **Le score d'un audit est indicatif.** Avec `--inventory`, les verdicts partent de ce qu'un agent de code a lu dans le code. `score` les calcule toujours sans modèle, mais le diagnostic nomme le modèle de l'agent (`agent.model` de l'inventaire), et `score` comme la page présentent le score comme indicatif. Sans `--inventory`, le score est déterministe et ne porte pas cette mention.

  Tant que l'app n'a pas de `.area/legacy.yaml`, `score` lit la liste proposée par l'audit, `.area/legacy.draft.yaml`, et ajoute une projection : le score et les verdicts des piliers qu'aurait l'app avec elle, les KPI qu'elle change, et les events AREA qui manquent même avec elle. `--legacy <fichier>` projette une autre liste. Les verdicts d'aujourd'hui restent tels quels ; la page d'`area-core report` montre les deux.
- **`scan`** lit le code sans l'interpréter. Il trouve :
  - la stack ;
  - les écrans d'Expo Router ;
  - les imports d'un SDK d'analytics hors de l'adaptateur. L'adaptateur est un dossier nommé `analytics`, ou les chemins donnés par `adapter` dans le plan ;
  - les vues d'écran envoyées à la main.

  `--inventory <fichier>` écrit le squelette d'un inventaire, que complète `area-audit`.

## Le serveur MCP

Il est en lecture seule : aucun fichier, aucun réseau, rien d'écrit. Il sert le registre AREA de sa version, avec cinq outils :
- `get_framework` ;
- `get_naming_rules` ;
- `check_name` ;
- `candidate_events` : les events qu'un ensemble de mécaniques rend obligatoires ;
- `get_entry`.

Le raisonnement reste à l'agent. La configuration est celle du [README en anglais](README.md#the-mcp-server).

## Contribuer

Les questions et idées vont dans les discussions d'[area-framework](https://github.com/igniters-studio/area-framework/discussions). Pour travailler sur le repo : `corepack enable`, `yarn install`, puis `yarn check`. Il faut Node 22.18 ou plus récent.

Une version sort quand elle arrive sur `main` : le workflow de release publie sur npm, avec provenance, la version de
`package.json` qui n'a pas encore de tag, puis crée son tag et sa release GitHub avec sa section du changelog. Une PR de
version change donc seulement la version partout (`yarn versions` le vérifie) et date la section du changelog ; aucun tag
n'est poussé à la main.

## Licence

[Apache 2.0](LICENSE). Le registre AREA que lit area-core est versé au domaine public ([CC0 1.0](https://github.com/igniters-studio/area-framework/blob/main/registry/LICENSE)). Voir [NOTICE](NOTICE).
