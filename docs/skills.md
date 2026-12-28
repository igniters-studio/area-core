# The skills

🇬🇧 English · 🇫🇷 [Lire en français](fr/skills.md)

Three skills cover what a program cannot do alone: deciding with the app's owner, reading code to find where an action really happens, and changing that code. They are written in the [Agent Skills](https://agentskills.io) format, and each relies on the [command line](cli.md) for every verdict. A skill never decides a verdict by hand.

| Skill | Use it to | It writes | It never |
| --- | --- | --- | --- |
| [`area-plan`](#area-plan) | write or update the tracking plan | `.area/context.yaml`, `.area/plan.yaml`, `.area/legacy.yaml` (once, from the audit's draft) | change the app's code |
| [`area-audit`](#area-audit) | say what the tracking can measure, and why | `.area/legacy.draft.yaml` (the proposed mapping), `.area/audit/inventory.json`, `diagnostic.json`, and the page `report.html` | change the app's code, the plan, or `.area/legacy.yaml` |
| [`area-fix`](#area-fix) | fix a gap, or instrument a new feature | the app's code, the catalog, the plan's lists and events | add a line to the legacy list, or rename an event the app already sends |

The order depends on the app ([getting-started.md](getting-started.md#where-to-start)):

- **it already sends events:** audit, then plan, then fix. The audit proposes how the existing events map to AREA, and the plan validates it;
- **it has no tracking yet:** plan, then fix, then audit. There is nothing to audit before the first events are sent.

In both, `area-fix` takes one item at a time. Then go back to `area-fix` for each new feature, and to `area-audit` when the tracking has changed a lot.

## Installing them

**In Claude Code**, through the plugin. It also brings the MCP server, which the skills use to read AREA, and the Stop hook:

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

The skills are then named `area-core:area-plan`, `area-core:area-audit` and `area-core:area-fix`. They load when a request matches their description, or when you name them. The first command says the marketplace is "already on disk" when you added it before, and keeps its old copy: run `claude plugin marketplace update area-core`, then `claude plugin update area-core@area-core`, and restart Claude Code. The option `analytics_guard` is the one of [the Stop hook](#the-stop-hook).

**In Codex, Cursor or another agent** that reads Agent Skills:

```bash
npx skills add igniters-studio/area-core
```

Without the MCP server, the skills read AREA from `node_modules/area-framework/dist/registry.json` once `area-core` is installed in the app. Add the server to the agent ([mcp.md](mcp.md)) for the same tools as in Claude Code.

Every skill runs the command line as `npx area-core …` when the app has it as a dev dependency, and as `npx --yes @igniters/area-core@<version> …` otherwise.

## The model

The skills run on the model of your coding agent. The audit's score starts from the inventory the agent wrote, so it is indicative whatever the model: the agent writes its own model's id in the inventory (`agent.model`), never a guess, `score` carries it into the diagnostic, and the page shows "Indicative score" and the model. `area-core score` without an inventory stays deterministic, with no such mention.

## `area-plan`

**Ask:** *"Write the AREA tracking plan of this app"*, *"what should this app track?"*, *"we are adopting AREA"*, *"the core action changed"*.

What it does:

1. **Works out the case.** A new app, an existing app that adopts AREA, an update of the plan, or a legacy list that already exists. The last one is never rewritten.
2. **Reads AREA, the sources and the code.** AREA comes from the MCP server, or from the registry file. The sources are the files in `.area/sources/` (a PRD, notes), with their hashes. From the code it reads the stack, the analytics adapter, every tracking call (all of them counted, then read), the mechanics, and the surfaces of the core action.
3. **Distills `context.yaml`:** the app, its business model, the owner's objectives and questions.
4. **Proposes, then asks.** It asks the owner only what the code and the sources cannot say:
   - the core action, one per app, with its list of types;
   - the aha moment, with its `aha_version`;
   - the goals of each pillar;
   - the windows;
   - the question each of the app's own events answers.

   It never decides the core action or the aha moment alone. When nobody answers, it writes them as hypotheses (`validation.by_owner: false`).

   It keeps the facts apart from the choices. Whether the app has a mechanic is read in the code, and no answer changes it. Which features to follow is a choice: "none" is one of the answers, it is written `followed: false`, never "the app has no features", and the skill says what each refusal changes in the score.

   It records what the owner really reviewed (`validated`) and what it wrote without their review (`not_reviewed`), part by part, in `context.yaml` and at the head of the plan.
5. **Writes `plan.yaml`:** each of AREA's mechanics, present or absent; the conditional events skipped, with their reason; the app's closed lists; its own events, each with a question. Then it validates the file.
6. **Writes `legacy.yaml`, once,** when an existing app adopts AREA. When the audit left `.area/legacy.draft.yaml`, it validates that draft rather than starting from nothing: it checks each entry against the code, presents it to the owner event by event, writes `.area/legacy.yaml` with the day of validation as `adopted_at`, and deletes the draft. Without a draft, it maps each event the app already sends to the AREA event it fills, with its properties and values. For each event of the app's own, the owner says which question it answers: they keep it under its name (`own: true`), or remove it. Renaming it is never required. Either way, at most one event fills `core_action_completed`, and the list goes through AREA's own validator.
7. **The catalog.** If the code has no catalog generator, it proposes one: a single place that defines the events, a typed `track()`, and a script that writes the catalog. It never imposes one.
8. **Checks and scores.** It runs `check` and `score`, sorts what is left into "fix in the plan" and "for `area-fix`", and gives the verdict of each pillar.

References inside the skill:
- a commented template of `plan.yaml` and `context.yaml`;
- each of the 14 mechanics: how to tell it is present, and its traps; when an outcome the app produces on its own counts as the core action;
- how to validate the audit's draft, and how to map legacy events;
- the catalog generator.

## `area-audit`

**Ask:** *"Audit the tracking of this app"*, *"can we trust our activation rate?"*, *"what does our tracking measure?"*

**Time and tokens:** 10 to 20 minutes and 6 to 9 million of your tokens on an app of about 340 code files ([more](getting-started.md#time-and-tokens)). The skill says so before it starts.

What it does:

1. **The deterministic part.** It finds the catalog and runs the app's generator, using `--catalog` when the generator writes elsewhere. Without a generator, it runs `area-core catalog`, then completes by hand what the extraction could not read. Then it runs `scan --inventory` and `check`.
2. **Reads the code and completes the inventory:**
   - `sent`: whether a call site really sends each event the catalog defines;
   - `surfaces`: every place the action happens, found through the code that runs the action, never through the event name. Paths the user does not trigger are marked;
   - `semantic_issues`, for every event sent, your own included: an event that fires before the outcome, a cancel sent on dismiss, a duplicate, an event sent at each display of a screen when it means an action, a wrong value;
   - the mechanics, each with its evidence;
   - the four Foundations. What was not observed stays `null`, never a guess;
   - the divergences between the plan and the code, and the decisions your project's docs record about its tracking: the audit cites them instead of reporting the gap as if nobody had seen it;
   - its own model, in `agent.model`.
3. **Maps the existing events,** when the app sends events and has no `.area/legacy.yaml`. It writes `.area/legacy.draft.yaml`, in AREA's legacy format:
   - by role, never by name resemblance: which event says the app opens, the core action is completed, the aha moment is reached;
   - each property and value mapped to its AREA equivalent;
   - at most one event for `core_action_completed`, chosen with AREA's test: does a user who only does this action come back for the app's value? The other candidates take their real role, a step toward the aha moment or `feature_used`;
   - an event that plays no AREA role, and whose name or property does not follow AREA, gets `own: true`: it keeps both. The role is looked for first;
   - an event that plays a role with a wrong meaning, such as one sent before the outcome, never counts as the AREA event: it is a finding. The app sends the AREA event, and may keep its own next to it;
   - the reason of each mapping in a YAML comment.

   It never proposes to rename an event, and never writes `.area/legacy.yaml`: the owner validates the draft with `area-plan`.
4. **Scores** with `score --inventory … --out .area/audit/diagnostic.json`. The score projects the draft by itself: next to today's verdicts, the diagnostic gets those the app would have with the mapping, and the AREA events still missing even with it ([scoring.md](scoring.md#7-the-projection)). It then adds what the program cannot write: a summary, an ordered action plan, the answers to the owner's questions, and its notes (a catalog written from the code, surfaces not traced, the runtime check). The action plan puts the Foundations first, then what moves a reference KPI, then the rest. Each item has its number (`A1`, `A2`…), its problem, its fix, suggested code and a prompt for a coding agent. Before writing an item, the skill checks it against AREA's registry (when the event goes out, its required properties and values) and its code against its own list of faults, so that it never suggests what it would report.
5. **Renders the page** with `area-core report --lang <en|fr>`: `.area/audit/report.html`, one self-contained page that opens from disk. It shows:
   - first, the summary, and Minimum Viable Tracking with what the rest is made of: missing, incomplete, coverage gap, wrong;
   - the verdict of each pillar, with its reference KPI and the volume it is read with;
   - that the score is indicative, with the model that wrote the inventory, and what was not checked;
   - the action plan, one numbered line per item, its code and prompt folded, then the owner's questions;
   - below, folded: the events to fix, the KPIs that cannot be measured, the Foundations, your events against AREA (every event of the catalog by status, then the AREA events still missing), the app's own events, the findings, the notes and the divergences;
   - with a draft, each verdict today and with the proposed mapping.

   The diagnostic is the only source: the page is rendered from it, never written by hand.
6. **Optionally, a runtime check.** With a local development build, it confirms each event in the analytics tool's debug view (Firebase DebugView, for example), or through the tool's own MCP server when your agent has it. The audit does not need that connection: it adds what really arrives, which the code cannot show.

Run it in normal mode, not in plan mode: it runs commands and writes files under `.area/`. It never changes the app's code.

A diagnostic whose `unchecked` is empty has read the Foundations, the surfaces and the semantics. When `unchecked` is not empty, its verdicts hold only for what was checked.

## `area-fix`

**Ask:** *"Fix A2 of the audit"*, *"activation_rate is partial, fix it"*, *"instrument the referral feature I just built"*.

Two modes:

- **Fix a gap.** The input is an item of the diagnostic's action plan, by the number the report shows ("A4"), a missing event, or a KPI that is partial or not measurable. It does what the verdict calls for:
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
- **Legacy names kept.** An event in the legacy list, or proposed in the audit's draft, keeps its name, whether it fills an AREA event or is the app's own, and the list itself never changes after `adopted_at`. A legacy event that fills `core_action_completed` without `core_action_type` gets the property, not a new name.
- **The versions.** When `check` warns that the command line, the plugin and the devDependency name different versions of area-core (`versions_differ`), it tells the owner which ones, and the command that aligns them.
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
