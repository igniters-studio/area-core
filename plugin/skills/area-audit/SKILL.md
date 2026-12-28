---
name: area-audit
description: >
  Audits the analytics tracking of a React Native / Expo app against the AREA Framework 0.5.0 and
  writes .area/audit/inventory.json and .area/audit/diagnostic.json, rendered as .area/audit/report.html: the
  verdict of each pillar's reference KPI, today and with the proposed mapping of the app's existing
  events (.area/legacy.draft.yaml), the Foundations (identity, common properties, consent,
  test data), the events to fix with their surfaces, the owner's questions answered, and an ordered
  action plan with suggested code. Runs area-core's deterministic checks, then reads the code to
  find every surface of each action and the events that fire at the wrong moment. Use it to audit,
  score or diagnose an app's tracking, before trusting its KPIs, or after the tracking changed; it
  also guides an optional runtime check in the analytics tool's debug view. It never modifies the
  app's code: fixes go through the area-fix skill.
---

# area-audit

Audit an app's tracking against **AREA 0.5.0** and say, for each pillar, whether its reference KPI
can be read. The deterministic part comes from `area-core`; this skill does what a program cannot:
read the code to find where each action really happens, and whether the event tells the truth.

It writes these files, and nothing else in the app:

| File | What | Written by |
| --- | --- | --- |
| `.area/legacy.draft.yaml` | the proposed mapping of the events the app already sends to AREA's, only when the app has no `.area/legacy.yaml` | this skill (step 3), validated by the owner through `area-plan` |
| `.area/audit/inventory.json` | what the code does: facts, no verdict, and the model that read it | `scan`, completed by this skill |
| `.area/audit/diagnostic.json` | what the tracking can measure | `score`, plus `summary`, `action_plan`, `questions` and `notes` from this skill |
| `.area/audit/report.html` | the diagnostic as a page, for the owner | `area-core report`, from the diagnostic |

Plus `.area/catalog.json` when the app has no event catalog: `area-core catalog` extracts it (step 1), said in a note.

The diagnostic is the one source: the page is rendered from it, never written by hand. Everything the
owner must read goes into `diagnostic.json`.

## What this skill never does

- **Modify the app's code.** It proposes fixes with suggested code; the `area-fix` skill applies
  them. It does not write `.area/plan.yaml`, `.area/context.yaml` or `.area/legacy.yaml` either:
  that is the `area-plan` skill's job. It writes only the proposal, `.area/legacy.draft.yaml`,
  which `area-plan` validates with the owner.
- **Edit a verdict by hand.** Verdicts come from `area-core score`. A verdict that looks wrong
  means the inventory is wrong or incomplete: correct it and score again.
- **Guess.** What was not observed stays `null` in the inventory, and the page lists it as not checked.
- **Work from memory.** Events, properties, closed lists, mechanics and KPIs come from the registry
  AREA pins, read through the plugin's MCP server (`get_framework`, `get_entry`, `get_naming_rules`,
  `check_name`, `candidate_events`) or, without the server, from
  `node_modules/area-framework/dist/registry.json`, where each list sits under its own name twice
  (`events.events`, `kpis.kpis`, `mechanics.mechanics`, `properties.properties`).
- **Rename an event the app already sends.** It keeps its name: the legacy list says which AREA role
  it plays (`as`), or that it is the app's own (`own: true`), and the draft proposes it. One
  exception: an event that carries an AREA name with another meaning.
- **Treat the paywall, trials or purchases as AREA.** AREA 0.5.0 has no such pillar or event. An
  app that tracks them does so with its own events, each with the question it answers.

## Running area-core

This skill writes the commands `npx area-core …`. Run them the way the app allows, the same way every
time:

| The app | Run |
| --- | --- |
| has `@igniters/area-core` in its devDependencies, with `package-lock.json` | `npx area-core …` |
| the same, with `yarn.lock` | `yarn area-core …` (Yarn Plug'n'Play included) |
| the same, with `pnpm-lock.yaml` | `pnpm exec area-core …` |
| the same, with `bun.lock` or `bun.lockb` | `bunx area-core …` |
| does not have it | `npx --yes @igniters/area-core@0.9.2 …`, the version this plugin pins |

`area-core --version` prints the version of AREA it checks against.

## Before starting

**Not in plan mode.** The audit writes files under `.area/` and runs commands: plan mode refuses both.
If the session is in plan mode, say so, ask the owner to switch to normal mode, and stop there. The
app's code is never modified, in any mode.

**Say what it takes, first.** Your first message tells the owner, in one or two sentences, that the
audit reads the code with their own tokens: on an app of about 340 code files, 10 to 20 minutes and
6 to 9 million tokens, about 90% of them read again from the cache, and more on a larger app. It is
an order of magnitude, not a promise, and not a question: go on without waiting for an answer.

Work from the app's repository root, and run area-core as [Running area-core](#running-area-core) says. Exit codes: `0` nothing wrong, `1` errors
found (a result, not a failure), `2` the command cannot run (stop and say why).

Read what exists:

- `.area/plan.yaml`: the tracking plan (core action, aha moment, mechanics, closed lists, app
  events). Without it the audit still runs, the diagnostic marks `plan` as unchecked, and a note
  recommends the `area-plan` skill.
- `.area/context.yaml`: the app, its business model, and the owner's **questions**. Without it, the
  questions section is empty. Its `validation` says what the owner reviewed: when `by_owner` is false,
  whatever `validated` does not list is a hypothesis, and a verdict that rests on it says so. If a
  file of `sources` changed since its `sha256`, say the context may be out of date.
- `.area/legacy.yaml`: the events the app already sent when it adopted AREA, and the role each plays.
  When it exists, the app has adopted AREA: no draft (step 3).
- `.area/legacy.draft.yaml`: a mapping proposed by an earlier audit, not validated yet. Step 3
  rewrites it from this audit's reading.
- **What the project's own docs say about its tracking**: `docs/`, the README, the instructions for
  coding agents (`CLAUDE.md`, `AGENTS.md`), decision records, the comments of the analytics code. Search
  for "analytics", "tracking" and the name of the analytics tool: count, then read every match. The app
  may have settled on purpose what looks like a gap (how test data is set apart, an event left out),
  with a reason and a condition for coming back to it. Cite such a decision where it matters, in the
  `divergences` and in the action plan item it touches: never report the gap as if nobody had seen it. It
  does not change a verdict, which follows AREA.
- A previous `.area/audit/diagnostic.json`: before `score` overwrites it, note its score, to say what
  changed, and its `action_plan` with each number, which the new plan keeps (step 5).

## Method rule: count, then read everything

When the question is "are there other places?" (call sites, surfaces, resets, SDK imports), count
the matches first, then read every one of them. Never conclude from a truncated search (`head`,
`-m 1`): it gives a wrong answer stated with confidence. And a surface is found through the code
that **executes the action**, never by searching for the event's name, which only finds what is
already tracked.

## Method rule: read files with the file tool

Open files with your file-reading tool, not with `cat` in the shell: this skill's references, the app's code, its
docs. Keep the shell for searches and for area-core's commands, and never put a listing or a file read in the
same command as a search. Some developers run a tool that rewrites shell commands, to save tokens for example, and an
agent that reviews each command can then refuse it.

When a refusal says that the command was changed after its review, run it once more as the refusal says, alone.
When a command is refused for what it does, do not get around it. Leave every `.env*` file out of a search,
`.env.example` included: many setups forbid reading them, and one of them in a command gets the whole command refused.
Before the report says that a document could not be read, open that document with the file tool, unless it is the one
the refusal was about.

## Step 1: the deterministic part

**The event catalog.** The checks read the catalog the code generates: the plan's `catalog` path,
else `.area/catalog.json`. Without a plan, look for the app's own generator (a `package.json`
script) and where it writes: when that path is not `.area/catalog.json`, pass
`--catalog <its path>` to every command below. If the generator can say whether the catalog is up
to date (a `--check` mode), run it; else regenerate. Only when the app has no generator, extract
`.area/catalog.json` with `area-core catalog`, complete by hand what it could not read, and say so
in a note ([reading-the-code.md](references/reading-the-code.md#when-the-app-has-no-event-catalog)).

A catalog lists the events the code **defines**, not the ones it sends: a typed helper with no
caller is in it all the same. The `sent` field of the inventory says which ones a call site really
sends (step 2). An extracted catalog gives a head start: `scan --inventory` copies its call sites
into `defined_at`, and sets `sent: false` for the events it found only in functions no code calls.
Both are hints: confirm each in step 2.

Then:

```bash
npx area-core scan --inventory .area/audit/inventory.json          # add --force when re-auditing
npx area-core check
```

- `scan` prints the stack, the screens the router declares, the analytics SDK imports outside the
  adapter and the screen views sent by hand, and writes the inventory skeleton: events with their
  status, screens, mechanics copied from the plan or proved by a call (`null` for the others:
  settle each one in step 2), `sent` and the Foundations at `null`.
- `check` runs `names` (status of each event: `area`, `legacy`, `app_defined`, `error`), `plan`
  (core and mechanic events sent, required properties, closed lists, app events documented, every
  mechanic declared) and `legacy-closure` (the legacy list's git history since `adopted_at`: an
  addition is a `review` finding). A shallow clone fails this last check: fetch the full history.

Keep both outputs: `score` carries their warnings and `review` findings into the diagnostic.

A `versions_differ` warning (check `version`) means the command line, the area-core plugin and
the app's devDependency name different versions of area-core. It never fails; say it in a note,
with the command the warning gives to align them.

## Step 2: read the code and complete the inventory

This is the audit's real work. Follow [reading-the-code.md](references/reading-the-code.md) and
fill, in `.area/audit/inventory.json`:

1. **`defined_at`** of each event: where its name is bound to its properties.
2. **`surfaces`** of every event a KPI reads (core events, events of present mechanics, app events
   tied to a question): name the business action, find the service or function that executes it,
   list every caller. Each surface says whether it `emits`. A path the user does not trigger
   (import, sync, restore, background task) is `non_user: true`. An event left with no surfaces is
   scored as fully covered: trace them, or list the event in a note "Surfaces not traced".
3. **`semantic_issues`**, for every event sent, the app's own included: an event that fires before the
   outcome, a cancel sent on a dismiss, an event on a non-user path, a duplicate, an event sent at each
   display of a screen when it means an action, a wrong property value.
4. **`mechanics`**: present or absent in the code, each with its evidence.
5. **`foundations`**: identity (id from the auth system, no email, previous id linked, every reset
   and its trigger), common properties (and whether user properties are kept up to date), the
   consent gate and its bypasses, test-data separation. `null` for what was not observed.
6. **`divergences`**: where the plan, the owner or the project's docs say one thing and the code, or
   AREA, says another.
7. **`agent.model`**: your own model's id, as you know it (the id your API takes, for example).
   The skeleton leaves it `null`; leave it `null` when you cannot tell: never guess one, never
   another model's id. `score` carries it into the diagnostic, and the page shows it next to the
   mention "Indicative score": a score from an audit is indicative whatever the model, since
   `score` computes its verdicts from what you read in the code. A command line
   older than 0.7.0 (`area-core --version`) writes no `agent` and refuses one: then add none, name
   the model in a note, and say the versions differ (the `versions_differ` advice).

Do not touch the deterministic fields (`status`, `fills`, `properties`, `screens`, `sdk_imports`).
Then:

```bash
npx area-core validate .area/audit/inventory.json
```

Fix every error before going on.

## Step 3: map the existing events

Only when the app already sends events and has no `.area/legacy.yaml`. Without this step, an event
that plays an AREA role under its own name scores as `missing`, and the diagnostic says the app
lacks what it already tracks; and an event of the app's own whose name or property does not follow
AREA stays an error in `check names`. The method and a template are in
[reading-the-code.md](references/reading-the-code.md#mapping-the-existing-events).

Write `.area/legacy.draft.yaml`, in AREA's legacy format:

- **By role, never by name resemblance.** For each expected AREA event, name the outcome it
  signals (`get_entry`, its `when`), then find the app event that signals that outcome: which one
  says the app opens, the core action is completed, the aha moment is reached, a permission is
  granted. A similar name proves nothing.
- **Properties and values too.** Each app property and value that has an AREA equivalent is
  mapped to it. A required AREA property the event does not send is not invented: the score marks
  the event `incomplete`, and `area-fix` adds the property.
- **At most one event fills `core_action_completed`.** AREA 0.5.0 has one core action per app. Pick
  it with AREA's test: does a user who only does this action come back for the app's value? An
  action done once or rarely is not a core action. The other candidates are mapped to their real
  role (a step toward the aha moment, `feature_used`) or stay the app's own events. One app event
  per AREA event in all: AREA's validator refuses a second one ("already filled by").
- **An event that already has its AREA name takes no entry.** AREA's validator refuses it, even to
  map a property sent under another name: that property is a gap (`incomplete`), which `area-fix`
  closes.
- **Then the app's own events, with `own: true`.** Every existing event that fills no AREA event,
  when `check names` refuses its name **or one of its properties**. It keeps both: no `properties` key,
  no mapping. Look for its AREA role first: an event marked `own` by mistake leaves its KPI not
  measurable. An own event that passes `check names` needs no line. Never propose a rename.
- **A wrong meaning is a finding, not a mapping.** An event that plays a role but fires before the
  outcome, on a tap, on display rather than answer, or on a non-user path never gets `as`: record the
  issue in the inventory, and an action that sends the AREA event. The old event may stay next to it, as
  an own event.
- **The reasons go in YAML comments**, above each entry: the outcome, the evidence (`file:line`),
  and for the core action, the test. AREA's validator refuses any key it does not know.
- **`adopted_at` is the date of the proposal.** `area-plan` replaces it with the adoption date when
  the owner validates the list.

Then run `npx area-core validate .area/legacy.draft.yaml`: AREA's validator, and each error is a
mistake to fix. Every event `check names` refuses must be in the draft, except one that carries an AREA
name. A draft is a proposal: in `check` and `score` it only warns
(`invalid_legacy_draft`), and `check legacy-closure` does not read it. Two more warnings are
mistakes of the draft, to fix in it too: `proposed_filled_twice` (it fills an AREA event the app
already sends, or one event twice) and `proposed_legacy_not_sent` (an entry names an event the
catalog lacks).

Never rename an event, and never write `.area/legacy.yaml`. When `.area/legacy.yaml` exists, skip
this step: a role played but not listed there, or an existing own event missing from a list closed
before AREA 0.5.0, is a finding (reading-the-code.md).

## Step 4: score

```bash
npx area-core score --inventory .area/audit/inventory.json --out .area/audit/diagnostic.json
```

It writes the deterministic diagnostic: the four Foundations (`met`, `incomplete`, `missing`,
`unchecked`), a verdict per expected AREA event (`correct`, `incomplete`, `coverage_gap`, `wrong`,
`missing`, `not_applicable`), a verdict per KPI (`measurable`, `partial`, `not_measurable`,
`not_applicable`) with its reasons, Minimum Viable Tracking (`correct`/`expected`), each pillar's
reference KPI with its verdict, and the checks' findings.

Read the printed summary against what you saw in the code. When a verdict surprises you, find the
inventory fact behind it: a surface marked `emits: true` by mistake, a missing semantic issue, a
`null` you could have resolved. Correct the inventory, validate, score again. If a verdict still
contradicts the code, report it as a finding (it may be a limit of area-core); never patch it.

Known limits of the score to carry into a note yourself: it does not grade a reset whose
trigger is `launch` or `other`, and it follows the plan's mechanics even where the code disagrees.

**The projection.** While the app has no `.area/legacy.yaml`, `score` reads the draft by itself,
scores a second time with it, and adds two blocks to the diagnostic:

- `projection`: the list projected (`legacy`), the score it would give (`score`: Minimum Viable
  Tracking and each pillar's verdict), the KPIs whose verdict changes (`kpis`, each with
  `verdict` today and `projected`), and the expected AREA events still missing with it
  (`missing`): what the app really lacks.
- `catalog_events`: every event of the catalog with its status (`area`, `legacy`, `proposed`,
  `app_defined`, `error`), the AREA event it fills or would fill, and `unreferenced` when the
  extraction found it only in code nothing calls.

Today's verdicts stay the diagnostic's: the draft is not the app's list until the owner validates
it. Read the projection against your mapping: a pillar that does not move, or an event still in
`missing`, says what the mapping cannot fix. A broken draft gives an `invalid_legacy_draft`
warning and no projection: fix it and score again. `--legacy <file>` projects another list.

## Step 5: what the audit adds to the diagnostic

Add four keys to `.area/audit/diagnostic.json`, after the last `score` (scoring again rewrites the
file). Details and an example: [diagnostic-additions.md](references/diagnostic-additions.md).

- **`summary`**: one or two sentences: which pillars can be read, and the main causes. It calls
  the score indicative: it starts from the inventory you wrote.
- **`action_plan`**: ordered fixes. **Foundations first**, then what moves a **reference KPI**,
  then the rest. Each item has a `kind` (`foundation`, `fix`, `implement`, `document`), the events
  and KPIs it repairs, the `problem`, a concrete `fix` placed at the chokepoint (the service, the
  adapter, the shared component) rather than at each caller, suggested `code` through the app's
  `track()` adapter, and an `agent_prompt` a coding agent can follow alone. **The code is never
  applied.** With a draft, a `document` item sends the owner to `area-plan` to validate it.
  - Each item has a **number**, `A1`, `A2`…, by which the owner asks for it ("Fix A4 of the audit").
    An item already in the previous diagnostic keeps its number.
  - **Check each item against AREA before writing it**, and its code against the integration
    examples and this skill's own list of faults:
    [diagnostic-additions.md](references/diagnostic-additions.md#check-each-item-before-writing-it).
- **`questions`**: each question of `.area/context.yaml`, with the KPIs and events that would
  answer it, a verdict (`answerable`, `partial`, `unanswerable`), the reason, and the action plan
  items that would unlock it.
- **`notes`**: what the owner must know beyond the verdicts, one `title` and its `text` each: the
  catalog written from the code, surfaces not traced, limits of the score met, the proposed mapping
  and the events left out of it, screens declared but not emitted, the runtime check. Divergences
  go in the inventory, where the page reads them.

Then:

```bash
npx area-core validate .area/audit/diagnostic.json
```

## Step 6: the page

```bash
npx area-core report --lang <the owner's language: en or fr>
```

Rendered again later without `--lang`, the page keeps this language.

It renders `.area/audit/diagnostic.json`, with the divergences of the inventory, as
`.area/audit/report.html`: one self-contained page, with no external resource, that opens from disk.
It opens on the summary, Minimum Viable Tracking with what the rest is made of (missing, incomplete,
coverage gap, wrong), the pillars with their reference KPI and volume, and what was not checked. Then
come the action plan, one numbered line per item, and the owner's questions. The details are folded
below: the events to fix, the KPIs not measurable, the Foundations, "Your events against AREA" (every
event of the catalog by status, then the AREA events still missing), the app's own events, the
findings, the notes and the divergences. When the proposed mapping changes a verdict, the
pillars, Minimum Viable Tracking and the KPI table show the verdicts today and with it; when it changes
none, one line says so. The command also prints the
numbered action plan. Never edit the page: change the diagnostic and render it again. Write `summary`, `action_plan`, `questions` and `notes` in the
owner's language too, and in the inventory the `divergences` and the notes, which the page shows.

## Step 7: runtime check (optional)

The audit reads the code; it does not prove the events arrive. Offer the runtime check, and run it
when the owner wants it: a local development build (`npx expo run:ios`, `npx expo run:android`),
the analytics tool's debug view (for example Firebase DebugView), and a checklist covering consent,
identity, `app_opened`, the aha moment, every surface of the core action, each present mechanic, the
environment, and whether the analytics configuration reaches the release build. No build service
is needed, and no connection to the analytics tool is needed for the audit itself. When the agent has
the tool's own MCP server, it can read the live events through it, read-only, instead of the debug
view. Steps and per-tool instructions: [runtime-check.md](references/runtime-check.md).

A failure is a fact the reading missed: add it to the inventory and redo steps 4 to 6. Record the
check itself in a note titled "Runtime check".

## Ending

Tell the owner, in a few lines:

- that the score is indicative, and the model you ran on;
- the verdict of each pillar's reference KPI, and Minimum Viable Tracking with its breakdown (how
  many events are missing, incomplete, with a coverage gap, wrong), today and, only when it changes one of them,
  with the proposed mapping;
- the Foundations that are not met;
- the first items of the action plan, each with its number;
- what was not checked;
- where the files are; that the `area-plan` skill validates the proposed mapping with them, event
  by event, and turns it into `.area/legacy.yaml`; and that the `area-fix` skill applies the action
  plan, one item at a time.

Do not commit. Whether `.area/audit/` is versioned is the owner's choice.
