# Démarrer

Ce guide mène une app de zéro AREA à un plan de tracking, un premier score et des contrôles qui le gardent juste. Il couvre une app neuve comme une app existante. Le [framework AREA](https://github.com/igniters-studio/area-framework/blob/main/README.fr.md) lui-même n'est pas expliqué ici : lisez d'abord son README si les quatre piliers, l'action cœur et le moment aha sont nouveaux pour vous.

## 1. Installer

Dans le repo de l'app, en dépendance de développement épinglée sur une version exacte, pour que chaque machine et la CI lancent les mêmes contrôles sur la même version d'AREA. Utilisez le gestionnaire de paquets de l'app :

| | npm | Yarn | pnpm | Bun |
| --- | --- | --- | --- | --- |
| L'ajouter | `npm i -D -E @igniters/area-core` | `yarn add -D -E @igniters/area-core` | `pnpm add -D -E @igniters/area-core` | `bun add -d --exact @igniters/area-core` |
| Le lancer | `npx area-core …` | `yarn area-core …` | `pnpm exec area-core …` | `bunx area-core …` |
| Le lancer une fois, sans l'ajouter | `npx --yes @igniters/area-core@0.3.0 …` | `yarn dlx @igniters/area-core@0.3.0 …` | `pnpm dlx @igniters/area-core@0.3.0 …` | `bunx @igniters/area-core@0.3.0 …` |

Puis vérifiez-le : `area-core --version` affiche `area-core 0.2.0 (AREA 0.3.0)`. Les exemples de ces guides écrivent `npx area-core` : utilisez la forme de votre gestionnaire.

Dans Claude Code, ajoutez aussi le plugin. Il ne dépend pas du gestionnaire de paquets de l'app : il appelle la ligne de commande par `npx`, livré avec Node. Il apporte les trois skills, le serveur MCP et l'avertissement facultatif sur les écrans modifiés :

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

Installez-le à la portée du projet. À la portée utilisateur, le plugin se chargerait aussi dans des repos qui ne sont pas des apps.

## 2. Donner un catalogue d'events aux contrôles

Les contrôles lisent les events dans un catalogue que génère le code, jamais dans une liste tenue à la main. Son format est un fichier JSON, décrit dans [files.md](files.md#le-catalogue-devents).

- **Pas de générateur ?** `npx area-core catalog` extrait `.area/catalog.json` du code. Il suit les appels du SDK d'analytics à travers les fonctions de l'app. Lisez son bilan, puis [cli.md](cli.md#catalog).
- Si vos events sont typés en un seul endroit (une union de noms, une map de définitions), un court script peut les exporter. Le skill `area-plan` en propose un quand l'app n'en a pas, voir [skills.md](skills.md#area-plan).
- Indiquez le catalogue au plan : mettez `catalog: <path>` dans `.area/plan.yaml`. Tant que le plan n'existe pas, passez `--catalog <path>` à chaque commande.

## 3. Écrire le plan de tracking

Le plan, `.area/plan.yaml`, dit ce que l'app tracke et pourquoi :

- l'objectif de chaque pilier ;
- l'action cœur et le moment aha ;
- les fenêtres ;
- les mécaniques d'AREA que l'app contient ;
- les listes fermées et les events propres à l'app.

Le plus rapide est le skill `area-plan`. Dans Claude Code, demandez :

> Écris le plan de tracking AREA de cette app à partir de docs/PRD.md.

Il lit les sources que vous avez mises dans `.area/sources/` (un PRD, des notes) et le code. Il ne vous demande que ce qu'aucun des deux ne peut dire, comme l'action cœur, le moment aha et les objectifs. Il écrit ensuite `.area/context.yaml` et `.area/plan.yaml`, et termine par un premier score.

Pour écrire le plan à la main, partez de l'[exemple commenté](../../schemas/examples/plan.yaml). Puis vérifiez-le :

```bash
npx area-core validate .area/plan.yaml
```

### Une app existante : la liste legacy

Une app qui envoie déjà des events ne les renomme jamais : ce serait couper toutes les séries que lisent ses tableaux de bord. À l'adoption, elle les liste plutôt une fois dans `.area/legacy.yaml` : chaque event existant, l'event AREA qu'il remplit, et la correspondance de ses propriétés et de ses valeurs avec celles d'AREA. `area-plan` écrit cette liste dans le même passage que le plan.

Ensuite :

- un event legacy compte comme l'event AREA qu'il remplit, dans chaque contrôle et dans le score ;
- la liste se ferme à sa date `adopted_at`. Tout nouvel event suit les noms d'AREA, et `area-core check legacy-closure` le prouve par l'historique git du fichier.

## 4. Contrôler et noter

```bash
npx area-core check     # naming, plan, legacy list: exit 1 on an error
npx area-core score     # what the tracking can measure, pillar by pillar
```

`check` liste les erreurs à corriger : un event qui enfreint le nommage, un event ou une propriété requis qui manque, une valeur hors des listes d'AREA. `score` donne à chaque pilier le verdict de son KPI de référence : `measurable` (mesurable), `partial` (partiel) ou `not_measurable` (non mesurable). Les règles complètes sont dans [scoring.md](scoring.md).

À partir du seul catalogue et du plan, `score` ne peut pas voir trois choses, et le dit sous `unchecked` :

- les Fondations : identité, propriétés communes, consentement, données de test ;
- les surfaces : l'event part-il de chaque endroit où l'action se fait ?
- la sémantique : l'event part-il au bon moment ?

L'audit les couvre.

## 5. Auditer

Le skill `area-audit` lit le code là où un programme ne le peut pas : il suit chaque action jusqu'à chaque surface qui l'exécute, et vérifie les quatre Fondations. Demandez :

> Audite le tracking de cette app.

Il écrit deux fichiers, et rend le second sous forme de page :

- `.area/audit/inventory.json` : les faits ;
- `.area/audit/diagnostic.json` : les verdicts, le score, un plan d'action ordonné, les réponses aux questions de `context.yaml`, et les notes de l'audit ;
- `.area/audit/report.html` : la même chose, en une page autonome à ouvrir dans un navigateur (`area-core report`).

Il ne modifie jamais le code de l'app.

## 6. Corriger, puis garder le tracking juste

Le skill `area-fix` applique un point du plan d'action à la fois, ou instrumente une feature que vous venez de construire :

> Corrige A4 de l'audit.
> Instrumente la nouvelle feature de partage.

Chaque correction se termine par `check` et `score`, avant et après. Ensuite, deux habitudes gardent le tracking juste :

- **En CI**, lancez `npx area-core check`. Il fait échouer le build sur une erreur. Voir [cli.md](cli.md#en-ci).
- **Dans Claude Code**, le Stop hook du plugin avertit à la fin d'un tour quand un écran modifié ajoute une interaction sans aucun appel de tracking. Il ne bloque jamais. L'option `analytics_guard` du plugin le coupe.

## Où trouver quoi

| Vous voulez | Lisez |
| --- | --- |
| Chaque commande, option et sortie | [cli.md](cli.md) |
| Ce que chaque skill fait, demande et écrit | [skills.md](skills.md) |
| Les fichiers de `.area/` | [files.md](files.md) |
| Comment un verdict est décidé | [scoring.md](scoring.md) |
| Le serveur MCP et ses outils | [mcp.md](mcp.md) |
