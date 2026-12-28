# area-core

🇬🇧 English · 🇫🇷 **[Lire en français](README.fr.md)** · [Démarrer en français](docs/fr/getting-started.md)

**The [AREA Framework](https://github.com/igniters-studio/area-framework), applied to a mobile app's repo.**

AREA says what to track and why. area-core checks that an app does it, and tells which KPIs its tracking can read today.

`v0.9.2` · AREA `0.5.0` · [Apache 2.0](LICENSE)

React Native and Expo first. It comes in three parts:

- **A deterministic command line**, `area-core`, with no LLM:
  - checks the naming and the Minimum Viable Tracking;
  - gives a verdict for every KPI;
  - scores each pillar;
  - checks that the legacy list stays closed.
- **Three skills**, in the Agent Skills format:
  - `area-plan` writes the tracking plan;
  - `area-audit` reads the code, proposes how the events the app already sends map to AREA, and writes the diagnostic;
  - `area-fix` turns the recommendations into code.

  An audit's score is indicative, with the model that wrote it.

  They run in your own coding agent, on your own tokens. On an app of about 340 code files, an audit takes **10 to 20 minutes and 6 to 9 million tokens**, about 90% of them read again from the cache ([more](docs/getting-started.md#time-and-tokens)).
- **A read-only MCP server**, `area-core mcp`. It serves the AREA registry and its naming check to any agent.

area-core reads AREA from the [`area-framework`](https://www.npmjs.com/package/area-framework) package, pinned to an exact version, never from a copy. Each version of area-core follows one version of AREA. `area-core --version` names both.

## Documentation

| Guide | For |
| --- | --- |
| [Getting started](docs/getting-started.md) | **Start here.** One path for an app that already tracks, one for an app with no tracking yet |
| [The command line](docs/cli.md) | Every command and option, with real output, exit codes and a CI recipe |
| [The skills](docs/skills.md) | What `area-plan`, `area-audit` and `area-fix` do, ask and write |
| [The files](docs/files.md) | Everything in `.area/`, field by field |
| [How the score is decided](docs/scoring.md) | The rules behind every verdict |
| [The MCP server](docs/mcp.md) | Its tools, and how to add it to an agent |

## Install

**In an app**, as a development dependency pinned to an exact version, so the checks run the same way in CI. With the app's package manager:

| | Install | Run |
| --- | --- | --- |
| **npm** | `npm i -D -E @igniters/area-core` | `npx area-core` |
| **Yarn** | `yarn add -D -E @igniters/area-core` | `yarn area-core` |
| **pnpm** | `pnpm add -D -E @igniters/area-core` | `pnpm exec area-core` |
| **Bun** | `bun add -d --exact @igniters/area-core` | `bunx area-core` |

The package is `@igniters/area-core`; `area-core` is only its command. Without the package in the app, `npx area-core` looks for a package that is not ours, and answers 404. To run it once without adding it: [Try it without installing](docs/getting-started.md#try-it-without-installing).

The skills go in your coding agent, which follows them to audit the app, write the plan and fix the gaps.

**In Claude Code**, as a plugin. It brings the skills, the MCP server and an optional warning:

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

To update it later: `claude plugin marketplace update area-core`, then `claude plugin update area-core@area-core`, and restart Claude Code.

The warning is a Stop hook. At the end of a turn, it flags a changed screen that adds interaction without any tracking call. It never blocks. To turn it off, set the plugin option `analytics_guard` to `false`.

**In Codex, Cursor or another agent** that reads [Agent Skills](https://agentskills.io):
- the skills: `npx skills add igniters-studio/area-core`;
- the MCP server: `npx --yes @igniters/area-core@0.9.2 mcp`, over stdio.

## The files of an app

Everything area-core reads or writes lives in `.area/`, at the root of the app's repo, versioned with the code:

| File | What it holds | Written by |
| --- | --- | --- |
| `.area/plan.yaml` | The tracking plan, in the AREA sense. See the list below | `area-plan`, validated by the owner |
| `.area/context.yaml` | What the code cannot show: the app, its business model, the owner's objectives and questions, and the sources it was distilled from | `area-plan` |
| `.area/legacy.yaml` | The events the app already sent when it adopted AREA, in [AREA's format](https://github.com/igniters-studio/area-framework/blob/main/spec/mvt.md#adopting-area-in-an-existing-app) | `area-plan`, once |
| `.area/legacy.draft.yaml` | The same list, proposed by the audit and not validated yet. `score` projects it; it is not closed | `area-audit`, validated by `area-plan` |
| `.area/sources/` | The documents the context comes from, a PRD for example | the owner |
| `.area/catalog.json` | The event catalog: the events and properties the code defines | the app's generator, else `area-core catalog` |
| `.area/audit/inventory.json` | What the code does: facts only, never a verdict | `area-core scan`, then `area-audit` |
| `.area/audit/diagnostic.json` | The verdicts, the score, the action plan, the audit's notes | `area-core score`, then `area-audit` |
| `.area/audit/report.html` | The diagnostic as a page, to open in a browser | `area-core report` |

The tracking plan (`.area/plan.yaml`) holds:
- the goal of each pillar;
- the core action;
- the aha moment;
- the windows;
- which mechanics are present;
- the app's own closed lists;
- the app's own events, each with the question it answers.

The JSON Schemas of these files are in [`schemas/`](schemas), with a complete example of each in [`schemas/examples/`](schemas/examples). The examples follow Runlog, a fictional running app. The schemas are versioned with the package, `0.6.0` today; files of 0.1 to 0.5 stay valid.

### The event catalog

The checks read the events from a catalog the code generates, never from a list written by hand:

```json
{
  "version": 1,
  "events": [
    {
      "name": "app_opened",
      "params": [
        { "name": "entry_point", "type": "string", "required": true, "enum": ["icon", "notification", "link", "widget", "shortcut", "other"] },
        { "name": "is_first_launch", "type": "boolean", "required": true }
      ]
    }
  ]
}
```

Any other key is allowed and ignored. Its path is set by `catalog` in the plan, and defaults to `.area/catalog.json`. If the app has no generator, `area-core catalog` extracts it from the code: it follows the calls of the analytics SDK through the app's own functions, and lists what it cannot resolve instead of guessing.

## The command line

```
area-core catalog [--check]                   Extract the event catalog from the code (.area/catalog.json)
area-core check [names|plan|legacy-closure]   Check the event catalog against AREA (all three by default)
area-core score                               Score the tracking: Minimum Viable Tracking and KPI verdicts
area-core validate <file>...                  Validate files against the schemas (legacy.yaml: AREA's validator)
area-core scan                                Read the code: stack, screens, SDK imports, manual screen views
area-core scan --changed                      Changed screens that add interaction without tracking
area-core report                              Render the diagnostic as a self-contained HTML page
area-core mcp                                 Serve the AREA registry over MCP (stdio, read-only)
```

Every command takes `--root <dir>` (the app, by default the current folder) and `--json`.

The full `check`, and `score`, also warn (`versions_differ`) when the command line, the area-core plugin installed for the app and its exact devDependency name different versions of area-core. The warning says how to align them, and never fails.

Exit codes:
- `0`: no check found an error. Warnings and items to review do not fail.
- `1`: a check found an error.
- `2`: the command cannot run.

### `check names`

Every event of the catalog gets one status:

| Status | Meaning |
| --- | --- |
| `area` | an event AREA defines |
| `legacy` | listed in `.area/legacy.yaml`: it keeps its name and its properties. It counts as the AREA event it fills (`as`), or is the app's own and fills none (`own: true`) |
| `app_defined` | the app's own event, named by AREA's rules |
| `error` | the app's own event, not in the legacy list, and its name breaks a rule |

The naming rules checked are:
- the pattern and the length;
- the object then verb grammar, with a verb from AREA's closed vocabulary;
- the names and prefixes the analytics tools reserve;
- the `is_` or `has_` prefix of a boolean;
- the length of values;
- 25 properties at most per event.

### `check plan`

The catalog is checked against the plan and the registry:
- The core events are sent, and so are the events of every mechanic the plan declares present. An event with a condition can be skipped in the plan, with the reason. An example is `onboarding_step_completed` for a one-step onboarding.
- Every AREA event carries its required properties, with the right types. A legacy event is read through its mapping.
- Its values stay within AREA's closed lists.
- The app's own closed lists match the plan's.
- Every app event is written in the plan with the question it answers.
- Every mechanic is declared, present or absent.

Without a plan, the check warns once (`no_plan`). A repo that has no plan on purpose, such as a template the apps are created from, passes `--plan-optional` to drop that warning, and only it; with a plan, the option changes nothing. Pass it where the repo is checked, never in a script an app inherits.

### `check legacy-closure`

The legacy list closes on `adopted_at`, and its git history proves it.

The reference is the list as committed on or before that day. Compared with it:
- a change of `area_version` or `adopted_at` is an error;
- a removal is a warning;
- an own event (`own: true`) added later is an error: a new event follows AREA's names;
- any other added line is flagged **to review**.

AREA allows such a line only as the old name of an entry it renamed. AREA does not publish its renames as data yet, so area-core can neither accept nor refuse it: a person checks it. One exception: a list closed before AREA 0.5.0 could not hold own events. It may add once those the app already sent, and that addition is flagged to review, not refused.

A shallow clone fails the check, because the history it needs is missing. It never passes silently. In CI, check out with `fetch-depth: 0`.

### `score`

```bash
npx area-core score                                   # from the catalog and the plan
npx area-core score --inventory .area/audit/inventory.json --out .area/audit/diagnostic.json
```

`score` writes the deterministic part of the diagnostic:

- **The Foundations**: identity, common properties, consent, and test data kept apart. Each one is `met`, `incomplete`, `missing` or `unchecked`. They come from the audit's inventory, and are `unchecked` without one.
- **Each AREA event**, with its verdict:
  - `correct`;
  - `incomplete`: a required property is missing;
  - `coverage_gap`: a surface does not send it;
  - `wrong`: it fires at the wrong moment, or sends values outside AREA's lists;
  - `missing`;
  - `not_applicable`.
- **Each KPI**, with AREA's verdict: `measurable`, `partial` or `not_measurable`, with the reasons. A KPI whose mechanics the app does not have is `not_applicable`.
- **The score**:
  - Minimum Viable Tracking: how many of the expected events are correct, and how many are missing, incomplete, with a coverage gap or wrong;
  - for each pillar: the verdict of its reference KPI, and how many of its KPIs get each verdict.

A legacy event counts as the AREA event it fills. When it lacks a required property, the KPIs that need that property are `partial`.

While the app has no `.area/legacy.yaml`, `score` reads the audit's proposed list, `.area/legacy.draft.yaml`, and adds a projection: the score and the pillar verdicts the app would get with it, the KPIs it changes, and the AREA events still missing even with it. `--legacy <file>` projects another list. Today's verdicts stay as they are; the page of `area-core report` shows both.

From the catalog and the plan alone, the diagnostic says what it could not check in `unchecked`: the Foundations, the surfaces, the semantics. Without a plan, it adds the mechanics that nothing shows: they are not known, never counted as absent. The `area-audit` skill reads the code to fill them in. It then adds the summary, the action plan and the answers to the owner's questions.

**An audit's score is indicative.** With `--inventory`, the verdicts start from what a coding agent read in the code. `score` still computes them without a model, but the diagnostic names the agent's model (the inventory's `agent.model`), and `score` and the page call the score indicative. Without `--inventory`, the score is deterministic and carries no such mention.

The whole score is public: there is no hidden part.

### `scan`

`scan` reads the code without interpreting it. It finds:
- the stack;
- the screens Expo Router declares;
- imports of an analytics SDK outside the adapter. The adapter is any folder named `analytics`, or the paths set by `adapter` in the plan;
- screen views sent by hand.

`--inventory <file>` writes the skeleton of an inventory, which `area-audit` completes.

## The MCP server

The server is read-only: no file, no network, nothing written. It serves the AREA registry of its version:

| Tool | Returns |
| --- | --- |
| `get_framework` | The pillars, core events, mechanics, properties and KPIs, as an overview or section by section |
| `get_naming_rules` | The naming rules, the reserved names, and the rules for legacy events |
| `check_name` | Whether an event or property name complies, and whether AREA defines it |
| `candidate_events` | The events a set of mechanics makes required, with their properties and the KPIs they serve |
| `get_entry` | One event, property, KPI, mechanic or pillar, in full |

Reasoning stays with the agent: which mechanics a feature has, and what to name its events.

Configuration for any MCP client:

```json
{ "mcpServers": { "area": { "command": "npx", "args": ["--yes", "@igniters/area-core@0.9.2", "mcp"] } } }
```

## Contributing

Issues and ideas go to the discussions of [area-framework](https://github.com/igniters-studio/area-framework/discussions).

```bash
corepack enable
yarn install
yarn check   # type check, tests, schema examples, build
```

Node 22.18 or later runs the TypeScript sources directly. The published package runs on Node 22.18 or later too.

A version is released when it reaches `main`: the release workflow publishes on npm, with provenance, the version of
`package.json` that has no tag yet, then tags it and creates its GitHub release with its section of the changelog. A
release PR therefore only changes the version everywhere (`yarn versions` checks it) and dates the changelog section;
no tag is pushed by hand.

## License

[Apache 2.0](LICENSE). The AREA registry that area-core reads is dedicated to the public domain ([CC0 1.0](https://github.com/igniters-studio/area-framework/blob/main/registry/LICENSE)). See [NOTICE](NOTICE).
