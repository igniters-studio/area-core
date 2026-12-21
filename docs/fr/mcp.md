# Le serveur MCP

`area-core mcp` sert le registre AREA de sa version à tout agent qui parle le [Model Context Protocol](https://modelcontextprotocol.io).

Il est en lecture seule :

- il ne lit aucun fichier de l'app ;
- il n'ouvre aucune connexion réseau ;
- il n'écrit rien.

Chaque outil le déclare dans ses annotations (`readOnlyHint`). Le raisonnement reste à l'agent : quelles mécaniques une feature contient, et comment nommer ses events.

## Configuration

Le plugin Claude Code déclare le serveur pour vous, sous le nom `area`. Pour tout autre client, voici l'entrée du serveur :

```json
{
  "mcpServers": {
    "area": { "command": "npx", "args": ["--yes", "@igniters/area-core@0.7.0", "mcp"] }
  }
}
```

Épinglez la version : elle fixe la version d'AREA que lit l'agent. Quand l'app a `@igniters/area-core` en dépendance de développement, utilisez plutôt `"command": "npx", "args": ["area-core", "mcp"]`, pour que l'agent lise le même AREA que les contrôles de l'app.

## Les outils

### `get_framework`

```json
{ "section": "overview" }
```

La vue d'ensemble : la version d'AREA, sa règle, les quatre piliers avec leur question et leur KPI de référence, les events du socle et les mécaniques.

Passez une `section` pour le détail :

- `pillars` ;
- `mechanics`, chacune avec ses events ;
- `events`, avec leurs propriétés, leurs listes fermées, leurs conditions et les KPI qu'ils servent ;
- `properties` ;
- `kpis`.

### `get_naming_rules`

Les règles de nommage, en entier :

- la grammaire objet puis verbe, et le vocabulaire fermé des verbes ;
- les motifs et les longueurs ;
- les noms et préfixes que réservent les outils d'analytics ;
- les règles des propriétés ;
- les règles des events qu'une app envoyait déjà (la liste legacy).

### `check_name`

```json
{ "name": "run_logged", "kind": "event" }
```

Renvoie `{ name, kind, defined_by_area, complies, issues[] }`. Pour une propriété, passez aussi :

- `scope` : `event` ou `user` ;
- `type` : nécessaire pour contrôler le préfixe `is_` ou `has_` d'un booléen.

### `candidate_events`

```json
{ "mechanics": ["onboarding", "permissions"], "include_core": true }
```

Renvoie :

- les events que ces mécaniques rendent obligatoires, plus les events du socle sauf si `include_core` vaut `false`. Chaque event vient avec ses propriétés, leurs listes fermées et sa condition ;
- les KPI que sert cet ensemble d'events ;
- tout identifiant de mécanique que le serveur ne connaît pas.

C'est le point de départ pour instrumenter une feature.

### `get_entry`

```json
{ "kind": "kpi", "id": "core_retention" }
```

Une entrée du registre, en entier : un `event`, une `property`, un `kpi`, une `mechanic` ou un `pillar`.

### `check_model`

```json
{ "model": "my-model-id", "task": "audit" }
```

Dit si un modèle fait partie de ceux qu'area-core a validés, par les evals de ses skills, pour une tâche : `plan` (écrire le plan de tracking), `audit` ou `fix`. Sans `task`, les trois. Il renvoie, par tâche, `validated`, les modèles recommandés (`recommended`), un `message` pour le développeur et, sauf si le modèle est validé, un conseil (`advice`). Aucun modèle n'est encore validé : chaque modèle reçoit l'avertissement.

Il guide et ne bloque jamais : un skill tourne de la même façon avec n'importe quel modèle. Les instructions du serveur, envoyées à la connexion du client, disent la même chose. La ligne de commande donne la même réponse : `area-core models [<modèle>] [--task <tâche>]`.

## Protocole

Le serveur parle JSON-RPC 2.0 sur stdio, un message par ligne. Il prend en charge ces versions du protocole MCP : `2025-11-25`, `2025-06-18`, `2025-03-26` et `2024-11-05`. Il n'a aucune dépendance au-delà d'area-core lui-même.
