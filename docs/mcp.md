# The MCP server

`area-core mcp` serves the AREA registry of its version to any agent that speaks the [Model Context Protocol](https://modelcontextprotocol.io).

It is read-only:

- it reads no file of the app;
- it opens no network connection;
- it writes nothing.

Every tool says so in its annotations (`readOnlyHint`). The reasoning stays with the agent: which mechanics a feature has, and what to name its events.

## Configuration

The Claude Code plugin declares the server for you, under the name `area`. For any other client, here is the server entry:

```json
{
  "mcpServers": {
    "area": { "command": "npx", "args": ["--yes", "@igniters/area-core@0.7.0", "mcp"] }
  }
}
```

Pin the version: it fixes the version of AREA the agent reads. When the app has `@igniters/area-core` as a dev dependency, use `"command": "npx", "args": ["area-core", "mcp"]` instead, so the agent reads the same AREA as the app's checks.

## Tools

### `get_framework`

```json
{ "section": "overview" }
```

The overview: the version of AREA, its rule, the four pillars with their question and reference KPI, the core events and the mechanics.

Pass a `section` for the details:

- `pillars`;
- `mechanics`, each with its events;
- `events`, with their properties, closed lists, conditions and the KPIs they serve;
- `properties`;
- `kpis`.

### `get_naming_rules`

The naming rules, in full:

- the object then verb grammar, and the closed vocabulary of verbs;
- the patterns and lengths;
- the names and prefixes the analytics tools reserve;
- the property rules;
- the rules for the events an app already sent (the legacy list).

### `check_name`

```json
{ "name": "run_logged", "kind": "event" }
```

Returns `{ name, kind, defined_by_area, complies, issues[] }`. For a property, also pass:

- `scope`: `event` or `user`;
- `type`: needed to check the `is_` or `has_` prefix of a boolean.

### `candidate_events`

```json
{ "mechanics": ["onboarding", "permissions"], "include_core": true }
```

Returns:

- the events these mechanics make required, plus the core events unless `include_core` is `false`. Each event comes with its properties, their closed lists and its condition;
- the KPIs that set of events serves;
- any mechanic id the server does not know.

This is the starting point for instrumenting a feature.

### `get_entry`

```json
{ "kind": "kpi", "id": "core_retention" }
```

One entry of the registry, in full: an `event`, a `property`, a `kpi`, a `mechanic` or a `pillar`.

### `check_model`

```json
{ "model": "my-model-id", "task": "audit" }
```

Whether a model is among those area-core validated, by the evals of its skills, for a task: `plan` (writing the tracking plan), `audit` or `fix`. Without `task`, all three. It returns, per task, `validated`, the `recommended` models, a `message` for the developer and, unless the model is validated, an `advice`. No model is validated yet: every model gets the warning.

It guides and never blocks: a skill runs the same with any model. The server's instructions, sent when the client connects, say the same. The command line gives the same answer: `area-core models [<model>] [--task <task>]`.

## Protocol

The server speaks JSON-RPC 2.0 over stdio, one message per line. It supports these MCP protocol versions: `2025-11-25`, `2025-06-18`, `2025-03-26` and `2024-11-05`. It has no dependency beyond area-core itself.
