# Démarrer

🇬🇧 [Read in English](../getting-started.md) · 🇫🇷 Français

area-core contrôle le tracking d'une app par rapport au [framework AREA](https://github.com/igniters-studio/area-framework/blob/main/README.fr.md), et dit ce qu'il permet de mesurer. AREA lui-même n'est pas expliqué ici : lisez d'abord son README si les quatre piliers, l'action cœur et l'aha moment sont nouveaux pour vous.

## Par où commencer

Trouvez votre app dans le tableau, puis suivez son parcours de haut en bas. Vous pouvez sauter l'autre.

| Votre app | Suivez | Vous obtenez |
| --- | --- | --- |
| **envoie déjà des events**, même peu (Mixpanel, Firebase, Amplitude…) | [1. Installer](#1-installer), puis [2A. Votre app envoie déjà des events](#2a-votre-app-envoie-déjà-des-events) | Un audit du tracking en place. Vos events gardent leur nom |
| **n'a encore aucun tracking** | [1. Installer](#1-installer), puis [2B. Votre app n'a encore aucun tracking](#2b-votre-app-na-encore-aucun-tracking) | Un plan de tracking, puis vos premiers events |
| **a déjà été auditée** | [3. Corriger, puis garder le tracking juste](#3-corriger-puis-garder-le-tracking-juste) | Les manques corrigés, un par un |

### Temps et tokens

- **La ligne de commande** répond en quelques secondes et ne consomme aucun token : elle n'appelle aucun modèle.
- **Les skills** tournent dans votre agent de code : ils consomment donc vos propres tokens, ou les limites de votre abonnement. Sur une app d'environ 340 fichiers de code, **un audit prend 10 à 20 minutes et 6 à 9 millions de tokens**. Environ 90 % viennent de l'agent qui relit son propre contexte depuis le cache, ce qui compte bien moins que des tokens nouveaux.

Ces chiffres viennent de quatre audits d'une même app, qui envoie 73 events, avec Claude Opus 5.6. Un autre modèle en donne d'autres. Comptez plus sur une app plus grosse, et avec un agent qui charge beaucoup de plugins et de connecteurs : il les relit à chaque étape.

## 1. Installer

area-core se compose de deux parties, et les parcours ci-dessous utilisent les deux :

- **une ligne de commande**, qui liste les events, les contrôle et calcule le score ;
- **trois skills pour votre agent de code** (Claude Code, Codex, Cursor…). Auditer l'app, écrire le plan et corriger un manque demandent de lire votre code et de vous poser des questions : c'est votre agent qui le fait, et un skill est le mode d'emploi qu'il suit.

### La ligne de commande

Dans le repo de l'app, avec le gestionnaire de paquets de l'app :

| | Installer | Lancer |
| --- | --- | --- |
| **npm** | `npm i -D -E @igniters/area-core` | `npx area-core` |
| **Yarn** | `yarn add -D -E @igniters/area-core` | `yarn area-core` |
| **pnpm** | `pnpm add -D -E @igniters/area-core` | `pnpm exec area-core` |
| **Bun** | `bun add -d --exact @igniters/area-core` | `bunx area-core` |

C'est une dépendance de développement épinglée sur une version exacte, pour que chaque machine et la CI lancent les mêmes contrôles sur la même version d'AREA.

La suite de ces guides écrit `npx area-core` : utilisez la forme de votre gestionnaire. Vérifiez l'installation avec `npx area-core --version` : la commande affiche `area-core <version> (AREA 0.5.0)`.

### Les skills, pour votre agent de code

Installez-les aussi dans le repo de l'app. La commande dépend de votre agent, pas de votre gestionnaire de paquets.

**Claude Code**, sous forme de plugin, limité à ce repo par `--scope project` :

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

**Codex, Cursor ou un autre agent** qui lit les [Agent Skills](https://agentskills.io) :

```bash
npx skills add igniters-studio/area-core
```

La commande les installe pour l'agent qu'elle détecte. Pour choisir, ajoutez son nom : `-a codex`, `-a cursor`.

Dans les deux cas, votre agent a ensuite les trois mêmes skills : `area-audit`, `area-plan` et `area-fix`. Vous lui demandez avec vos mots, et les parcours ci-dessous donnent chaque phrase. Le plugin Claude Code ajoute deux choses : un serveur où l'agent lit AREA, que les autres agents peuvent [ajouter aussi](mcp.md#configuration), et [un avertissement sur les écrans modifiés](#3-corriger-puis-garder-le-tracking-juste).

**Pas d'agent de code ?** La ligne de commande marche seule : elle liste, contrôle et note vos events. Vous [écrivez alors le plan à la main](#le-plan-de-tracking), et vous vous passez de l'audit.

### Si quelque chose cloche

- **`npx area-core` répond 404.** Le package n'est pas installé dans l'app. Il s'appelle `@igniters/area-core` ; `area-core` n'est que sa commande, et npm n'a aucun package à nous sous ce nom.
- **Une version plus ancienne s'installe.** Les versions récentes de Yarn et de pnpm retiennent un package publié depuis moins d'un jour. Relancez la commande d'installation le lendemain.
- **Claude Code dit que la marketplace est déjà sur le disque (« already on disk »).** Vous l'aviez ajoutée avant, et elle garde son ancienne copie. Mettez-la à jour, puis le plugin, et relancez Claude Code :

  ```bash
  claude plugin marketplace update area-core
  claude plugin update area-core@area-core
  ```

- **Des commandes sont refusées pendant l'audit, en mode auto de Claude Code.** Le message dit qu'un hook a modifié la commande. Un outil comme [rtk](https://github.com/rtk-ai/rtk) réécrit les commandes pour économiser des tokens, après leur contrôle par le mode auto. Laissez l'audit continuer : l'agent les relance. Pour éviter la plupart de ces refus avec rtk, ajoutez ceci à son `config.toml` :

  ```toml
  [hooks]
  exclude_commands = ["cat", "ls", "grep"]
  ```

- **Claude Code mentionne l'option `analytics_guard`.** Elle ne demande aucune réponse. C'est l'avertissement sur les écrans modifiés, actif par défaut ([plus bas](#3-corriger-puis-garder-le-tracking-juste)).

## 2A. Votre app envoie déjà des events

Votre app envoie sans doute l'essentiel de ce qu'attend AREA, sous ses propres noms. Notés tels quels, ces events compteraient comme manquants. Ce parcours propose d'abord quel event AREA chacun remplit, puis montre ce que cela change. Il ne renomme rien.

### Étape 1 : lister les events

```bash
npx area-core catalog
```

La commande extrait les events du code dans `.area/catalog.json`, et affiche combien d'appels de tracking elle a trouvés et résolus. Si l'app génère déjà la liste de ses events, voir [Le catalogue d'events](#le-catalogue-devents).

### Étape 2 : auditer

Demandez à votre agent, en **mode normal, pas en mode plan** :

> Audite le tracking de cette app.

L'audit lance des commandes et écrit des fichiers dans `.area/`, ce que le mode plan refuse. Il ne modifie jamais le code de l'app.

**Inutile de connecter votre outil d'analytics.** L'audit lit le code. Connecter l'outil (son serveur MCP, ou sa vue de debug ouverte à côté de l'app) est facultatif, et le skill le propose à la fin. Cela ajoute la seule chose que le code ne montre pas : quels events arrivent vraiment, et avec quelles propriétés. Le calcul du score n'en dépend pas.

Vous obtenez :

- **le rapport**, `.area/audit/report.html`, à ouvrir dans un navigateur. Il s'ouvre sur le score, ce qu'il veut dire, et un plan d'action numéroté (`A1`, `A2`…) ;
- **une correspondance proposée**, `.area/legacy.draft.yaml` : pour chaque event que vous envoyez, l'event AREA qu'il remplirait, par rôle et jamais par nom, avec la raison en commentaire. Un event qui n'en remplit aucun, et dont le nom ou une propriété ne suit pas AREA, est proposé avec `own: true` : il garde son nom.

### Étape 3 : lire le score, aujourd'hui et avec la correspondance

Ouvrez le rapport, `.area/audit/report.html`. Il montre chaque verdict d'aujourd'hui, à côté de celui qu'aurait l'app avec la correspondance, puis vos events face à AREA, et les events AREA qui manquent même avec elle. Pour lire le même score dans le terminal :

```bash
npx area-core score --inventory .area/audit/inventory.json
```

**Sans `--inventory`, le total n'est pas le même**, par exemple 1 sur 11 au lieu de 1 sur 14. Aucun des deux n'est une erreur. `score` seul lit la liste de vos events, et rien d'autre de votre app que quelques appels : il ne connaît pas toutes les mécaniques de l'app, donc il attend moins d'events. L'audit, lui, a lu le code : il a trouvé ces mécaniques, et vérifié quand et d'où part chaque event. Fiez-vous au score de l'audit ([cli.md](cli.md#score)).

### Étape 4 : écrire le plan, et valider la correspondance

Demandez :

> Écris le plan de tracking AREA de cette app.

Le skill `area-plan` ne vous demande que ce que le code ne peut pas dire, comme l'action cœur, l'aha moment et les objectifs. Il parcourt ensuite la correspondance avec vous, event par event. Un event qui vous est propre est gardé tel quel, ou retiré s'il ne répond à aucune question : vous n'avez jamais à le renommer.

Vous obtenez `.area/plan.yaml`, le plan de tracking, `.area/context.yaml`, ce que le code ne montre pas, et `.area/legacy.yaml`, la correspondance validée, avec la date du jour comme date d'adoption. Le brouillon est supprimé. Dès lors, les events mappés comptent comme les events AREA qu'ils remplissent, `check names` accepte ceux qui vous sont propres, et [la liste est fermée](#la-liste-legacy).

**Ensuite :** [corrigez ce qui manque encore](#3-corriger-puis-garder-le-tracking-juste).

## 2B. Votre app n'a encore aucun tracking

Vous décidez d'abord quoi mesurer, puis vous envoyez les events un par un.

### Étape 1 : écrire le plan

Si vous avez un PRD ou des notes, mettez-les dans `.area/sources/`, ou nommez le fichier dans votre demande. Demandez à votre agent :

> Écris le plan de tracking AREA de cette app à partir de docs/PRD.md.

Le skill `area-plan` lit ces documents et le code. Il ne vous demande que ce qu'aucun des deux ne peut dire, comme l'action cœur, l'aha moment et les objectifs.

Vous obtenez `.area/plan.yaml`, le plan de tracking, `.area/context.yaml`, ce que le code ne montre pas, et un premier score. Tous les events attendus manquent : c'est normal à ce stade.

### Étape 2 : lire ce qui manque

```bash
npx area-core catalog
npx area-core check
npx area-core score
```

`catalog` liste les events que le code envoie, aucun pour l'instant, et les deux autres lisent cette liste. `check` liste chaque event que le plan attend et que le code n'envoie pas. C'est votre liste de travail. `score` dit ce que chacun permettrait de mesurer.

### Étape 3 : envoyer les premiers events

Commencez par les trois events du socle : `app_opened`, `core_action_completed` et `aha_moment_reached`. Chaque KPI de référence a besoin d'au moins l'un d'eux. Demandez, un à la fois :

> Envoie app_opened, qu'area-core check signale comme manquant.

Le skill `area-fix` écrit l'appel à travers un adaptateur d'analytics unique, qu'il crée si l'app n'en a pas, puis relance `check` et `score`. Si l'app n'a pas encore d'outil d'analytics (Mixpanel, Firebase…), choisissez-le d'abord.

### Étape 4 : auditer

Une fois les premiers events envoyés, demandez à votre agent, en **mode normal, pas en mode plan** :

> Audite le tracking de cette app.

L'audit lit ce que `check` ne peut pas voir : si chaque event part de tous les endroits où l'action se fait, au bon moment, et si les quatre Fondations sont en place. Il n'a pas besoin d'être connecté à votre outil d'analytics, et ne modifie jamais le code de l'app. Vous obtenez un rapport à ouvrir dans un navigateur, `.area/audit/report.html`, avec un plan d'action numéroté.

**Ensuite :** [corrigez ce qu'il a trouvé](#3-corriger-puis-garder-le-tracking-juste).

## 3. Corriger, puis garder le tracking juste

Le skill `area-fix` applique un point du plan d'action à la fois, ou instrumente une feature que vous venez de construire :

> Corrige A4 de l'audit.

> Instrumente la nouvelle feature de partage.

`A4` est le numéro qu'affiche le rapport. `npx area-core report` affiche la même liste numérotée dans le terminal. Un point garde son numéro d'un audit à l'autre, tant qu'il n'est pas fait.

Chaque correction se termine par `check` et `score`, avant et après. Ensuite, deux habitudes gardent le tracking juste :

- **En CI**, lancez `npx area-core check`. Il fait échouer le build sur une erreur. Voir [cli.md](cli.md#en-ci).
- **Dans Claude Code**, le [Stop hook](skills.md#le-stop-hook) du plugin avertit à la fin d'un tour quand un écran modifié ajoute une interaction sans aucun appel de tracking. Il ne bloque jamais et n'envoie rien. Pour le couper, mettez l'option `analytics_guard` à `false` dans les options du plugin (`/plugin` dans Claude Code).

Refaites un audit quand le tracking a beaucoup changé.

## Pour aller plus loin

Vous n'avez pas besoin de cette section pour suivre un parcours. Elle explique sur quoi chacun s'appuie.

### Le catalogue d'events

Les contrôles lisent les events dans un catalogue que génère le code, jamais dans une liste tenue à la main. Son format est un fichier JSON, décrit dans [files.md](files.md#le-catalogue-devents).

- **Pas de générateur ?** `npx area-core catalog` extrait `.area/catalog.json` du code. Il suit les appels du SDK d'analytics à travers les fonctions de l'app. Lisez son bilan, puis [cli.md](cli.md#catalog).
- **Vos events sont typés en un seul endroit** (une union de noms, une map de définitions) ? Un court script peut les exporter. Le skill `area-plan` en propose un quand l'app n'en a pas, voir [skills.md](skills.md#area-plan).
- **Le catalogue est ailleurs ?** Mettez `catalog: <path>` dans `.area/plan.yaml`. Tant que le plan n'existe pas, passez `--catalog <path>` à chaque commande.

### Le plan de tracking

Le plan, `.area/plan.yaml`, dit ce que l'app tracke et pourquoi :

- l'objectif de chaque pilier ;
- l'action cœur et l'aha moment ;
- les fenêtres ;
- les mécaniques d'AREA que l'app contient ;
- les listes fermées et les events propres à l'app.

Pour l'écrire à la main, partez de l'[exemple commenté](../../schemas/examples/plan.yaml). Puis vérifiez-le :

```bash
npx area-core validate .area/plan.yaml
```

### La liste legacy

Une app qui envoie déjà des events ne les renomme jamais : ce serait couper toutes les séries que lisent ses tableaux de bord. À l'adoption, elle les liste plutôt une fois dans `.area/legacy.yaml` : chaque event existant, l'event AREA qu'il remplit, et la correspondance de ses propriétés et de ses valeurs avec celles d'AREA ; ou `own: true` pour un event qui vous est propre et n'en remplit aucun. L'audit propose cette liste, et `area-plan` la valide avec vous. Sans le brouillon de l'audit, `area-plan` écrit la liste dans le même passage que le plan.

Ensuite :

- un event legacy compte comme l'event AREA qu'il remplit, dans chaque contrôle et dans le score ;
- un event qui vous est propre (`own: true`) garde son nom et ses propriétés, et `check` ne les signale plus ;
- la liste se ferme à sa date `adopted_at`. Tout nouvel event suit les noms d'AREA, et `area-core check legacy-closure` le prouve par l'historique git du fichier.

### `check` et `score`

```bash
npx area-core check     # naming, plan, legacy list: exit 1 on an error
npx area-core score     # what the tracking can measure, pillar by pillar
```

`check` liste les erreurs à corriger : un event qui enfreint le nommage, un event ou une propriété requis qui manque, une valeur hors des listes d'AREA. `score` donne à chaque pilier le verdict de son KPI de référence : `measurable` (mesurable), `partial` (partiel) ou `not_measurable` (non mesurable). Les règles complètes sont dans [scoring.md](scoring.md).

À côté du total, le Minimum Viable Tracking dit de quoi est fait le reste. « 0 sur 13 » peut être treize events manquants, ou treize events envoyés à qui il manque à chacun une propriété : le travail n'est pas le même.

À partir du seul catalogue et du plan, `score` ne peut pas voir trois choses, et le dit sous `unchecked` :

- les Fondations : identité, propriétés communes, consentement, données de test ;
- les surfaces : l'event part-il de chaque endroit où l'action se fait ?
- la sémantique : l'event part-il au bon moment ?

Sans plan, il liste aussi `mechanics` : celles que ni le catalogue ni un appel dans le code ne montrent sont non connues, et leurs events restent hors du score. Son total peut alors compter moins d'events que celui de l'audit.

L'audit les couvre.

### Ce qu'écrit l'audit

Le skill `area-audit` lit le code là où un programme ne le peut pas : il suit chaque action jusqu'à chaque surface qui l'exécute, et vérifie les quatre Fondations. Il écrit deux fichiers, et rend le second sous forme de page :

- `.area/audit/inventory.json` : les faits ;
- `.area/audit/diagnostic.json` : les verdicts, le score, un plan d'action ordonné, les réponses aux questions de `context.yaml`, et les notes de l'audit ;
- `.area/audit/report.html` : la même chose, en une page autonome (`area-core report`). Le plan d'action tient en une ligne par point ; les détails sont repliés en dessous.

Son score est indicatif : il part de ce que votre agent a lu dans le code. La page le dit, et nomme le modèle de l'agent.

### Essayer sans installer

| | Lancer une fois |
| --- | --- |
| **npm** | `npx --yes @igniters/area-core@0.9.2 …` |
| **Yarn** (2 ou plus) | `yarn dlx @igniters/area-core@0.9.2 …` |
| **pnpm** | `pnpm dlx @igniters/area-core@0.9.2 …` |
| **Bun** | `bunx @igniters/area-core@0.9.2 …` |

### Les autres guides

| Vous voulez | Lisez |
| --- | --- |
| Chaque commande, option et sortie | [cli.md](cli.md) |
| Ce que chaque skill fait, demande et écrit | [skills.md](skills.md) |
| Les fichiers de `.area/` | [files.md](files.md) |
| Comment un verdict est décidé | [scoring.md](scoring.md) |
| Le serveur MCP et ses outils | [mcp.md](mcp.md) |
