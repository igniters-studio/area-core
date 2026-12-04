# The skills

Three skills cover what a program cannot do alone: deciding with the app's owner, reading code to find where an action really happens, and changing that code. They are written in the [Agent Skills](https://agentskills.io) format, and each relies on the [command line](cli.md) for every verdict. A skill never decides a verdict by hand.

| Skill | Use it to | It writes | It never |
| --- | --- | --- | --- |
| [`area-plan`](#area-plan) | write or update the tracking plan | `.area/context.yaml`, `.area/plan.yaml`, `.area/legacy.yaml` (once) | change the app's code |
| [`area-audit`](#area-audit) | say what the tracking can measure, and why | `.area/audit/inventory.json`, `diagnostic.json`, and the page `report.html` | change the app's code, or the plan |
| [`area-fix`](#area-fix) | fix a gap, or instrument a new feature | the app's code, the catalog, the plan's lists and events | add a line to the legacy list, or rename an event the app already sends |

The usual order is **plan, then audit, then fix**, each one item at a time. Then go back to `area-fix` for each new feature, and to `area-audit` when the tracking has changed a lot.

## Installing them

**In Claude Code**, through the plugin. It also brings the MCP server, which the skills use to read AREA, and the Stop hook:

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

The skills are then named `area-core:area-plan`, `area-core:area-audit` and `area-core:area-fix`. They load when a request matches their description, or when you name them.

**In another agent** that reads Agent Skills:

```bash
npx skills add igniters-studio/area-core
```

Without the MCP server, the skills read AREA from `node_modules/area-framework/dist/registry.json` once `area-core` is installed in the app. Add the server to the agent ([mcp.md](mcp.md)) for the same tools as in Claude Code.

Every skill runs the command line as `npx area-core …` when the app has it as a dev dependency, and as `npx --yes @igniters/area-core@<version> …` otherwise.

## `area-plan`

**Ask:** *"Write the AREA tracking plan of this app"*, *"what should this app track?"*, *"we are adopting AREA"*, *"the core action changed"*.

What it does:

1. **Works out the case.** A new app, an existing app that adopts AREA, an update of the plan, or a legacy list that already exists. The last one is never rewritten.
2. **Reads AREA, the sources and the code.** AREA comes from the MCP server, or from the registry file. The sources are the files in `.area/sources/` (a PRD, notes), with their hashes. From the code it reads the stack, the analytics adapter, every tracking call (all of them counted, then read), the mechanics, and the surfaces of the core action.
3. **Distills `context.yaml`:** the app, its business model, the owner's objectives and questions.
4. **Proposes, then asks.** It asks the owner only what the code and the sources cannot say:
   - the core action, with its list of types;
   - the aha moment, with its `aha_version`;
   - the goals of each pillar;
   - the windows;
   - the question each of the app's own events answers.

   It never decides the core action or the aha moment alone. When nobody answers, it writes them as hypotheses (`validation.by_owner: false`).
5. **Writes `plan.yaml`:** each of AREA's mechanics, present or absent; the conditional events skipped, with their reason; the app's closed lists; its own events, each with a question. Then it validates the file.
6. **Writes `legacy.yaml`, once,** when an existing app adopts AREA. Each event the app already sends gets the AREA event it fills, and the mapping of its properties and values. The list goes through AREA's own validator.
7. **The catalog.** If the code has no catalog generator, it proposes one: a single place that defines the events, a typed `track()`, and a script that writes the catalog. It never imposes one.
8. **Checks and scores.** It runs `check` and `score`, sorts what is left into "fix in the plan" and "for `area-fix`", and gives the verdict of each pillar.

References inside the skill:
- a commented template of `plan.yaml` and `context.yaml`;
- each of the 14 mechanics: how to tell it is present, and its traps;
- how to map legacy events;
- the catalog generator.

## `area-audit`

**Ask:** *"Audit the tracking of this app"*, *"can we trust our activation rate?"*, *"what does our tracking measure?"*

What it does:

1. **The deterministic part.** It finds the catalog and runs the app's generator, using `--catalog` when the generator writes elsewhere. Without a generator, it runs `area-core catalog`, then completes by hand what the extraction could not read. Then it runs `scan --inventory` and `check`.
2. **Reads the code and completes the inventory:**
   - `sent`: whether a call site really sends each event the catalog defines;
   - `surfaces`: every place the action happens, found through the code that runs the action, never through the event name. Paths the user does not trigger are marked;
   - `semantic_issues`: an event that fires before the outcome, a cancel sent on dismiss, a duplicate, a wrong value;
   - the mechanics, each with its evidence;
   - the four Foundations. What was not observed stays `null`, never a guess;
   - the divergences between the plan and the code.
3. **Scores** with `score --inventory … --out .area/audit/diagnostic.json`. It then adds what the program cannot write: a summary, an ordered action plan, the answers to the owner's questions, and its notes (a catalog written from the code, surfaces not traced, the runtime check). The action plan puts the Foundations first, then what moves a reference KPI, then the rest. Each item has its problem, its fix, suggested code and a prompt for a coding agent.
4. **Renders the page** with `area-core report --lang <en|fr>`: `.area/audit/report.html`, one self-contained page that opens from disk. It shows:
   - the verdict of each pillar, with its reference KPI and the volume it is read with;
   - Minimum Viable Tracking and the Foundations;
   - what was not checked;
   - the events to fix and the KPIs that cannot be measured;
   - the action plan, with its code and prompts;
   - the owner's questions, the findings, the notes and the divergences.

   The diagnostic is the only source: the page is rendered from it, never written by hand.
5. **Optionally, a runtime check.** With a local development build, it confirms each event in the analytics tool's debug view (Firebase DebugView, for example).

A diagnostic whose `unchecked` is empty has read the Foundations, the surfaces and the semantics. When `unchecked` is not empty, its verdicts hold only for what was checked.

## `area-fix`

**Ask:** *"Fix A2 of the audit"*, *"activation_rate is partial, fix it"*, *"instrument the referral feature I just built"*.

Two modes:

- **Fix a gap.** The input is an item of the diagnostic's action plan, a missing event, or a KPI that is partial or not measurable. It does what the verdict calls for:
  - send the missing event;
  - add the missing property;
  - send from the surface that is left out;
  - move the call to after the outcome;
  - fix a Foundation.
- **Instrument a new feature.** It works out which of AREA's mechanics the feature has, and takes the events those mechanics require (MCP tool `candidate_events`). It names the app's own events with `check_name`. It updates the plan (mechanics, closed lists, app events with their question), then writes the calls.

In both modes:

- **One adapter.** Calls go through the app's single analytics adapter, never through SDK calls spread across screens.
- **From the code that runs the action,** so that every surface sends the event: a screen, a widget, a notification action, an extension. A button handler is too early when the outcome comes later.
- **The right properties,** with values from the closed lists.
- **Legacy names kept.** An event in the legacy list keeps its name, and the list itself never changes after `adopted_at`.
- **Before and after.** It ends with `check`, `score` and `scan --changed`, and shows the verdicts before and after.

References inside the skill:
- an example of a typed adapter. Its types come from `npx area-framework types`, so a wrong event name or value breaks the build;
- integration examples for React Native and Expo, covering each core event, the mechanics and the Foundations;
- the traps to avoid;
- verification in the debug view;
- optional guides for Firebase and Mixpanel.

## The Stop hook

The plugin runs `area-core scan --changed --hook` at the end of each turn of Claude Code:

- **What it flags:** a screen of the uncommitted change that adds an interaction (a press handler, a link, a navigation) and contains no tracking call. It points to `area-fix`.
- **What it does not do:** it never blocks the turn, and it does not repeat itself in the same turn.
- **The false alarm:** it reads only the screen file. A screen whose outcome is tracked in a shared service is flagged all the same. Leave it: never add a call only to silence the warning.
- **Turning it off:** set the plugin option `analytics_guard` to `false`.
