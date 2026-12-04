---
name: area-audit
description: >
  Audits the analytics tracking of a React Native / Expo app against the AREA Framework 0.3.0 and
  writes .area/audit/inventory.json and .area/audit/diagnostic.json, rendered as .area/audit/report.html: the
  verdict of each pillar's reference KPI, the Foundations (identity, common properties, consent,
  test data), the events to fix with their surfaces, the owner's questions answered, and an ordered
  action plan with suggested code. Runs area-core's deterministic checks, then reads the code to
  find every surface of each action and the events that fire at the wrong moment. Use it to audit,
  score or diagnose an app's tracking, before trusting its KPIs, or after the tracking changed; it
  also guides an optional runtime check in the analytics tool's debug view. It never modifies the
  app's code: fixes go through the area-fix skill.
---

# area-audit

Audit an app's tracking against **AREA 0.3.0** and say, for each pillar, whether its reference KPI
can be read. The deterministic part comes from `area-core`; this skill does what a program cannot:
read the code to find where each action really happens, and whether the event tells the truth.

It writes three files, and nothing else in the app:

| File | What | Written by |
| --- | --- | --- |
| `.area/audit/inventory.json` | what the code does: facts, no verdict | `scan`, completed by this skill |
| `.area/audit/diagnostic.json` | what the tracking can measure | `score`, plus `summary`, `action_plan`, `questions` and `notes` from this skill |
| `.area/audit/report.html` | the diagnostic as a page, for the owner | `area-core report`, from the diagnostic |

Plus `.area/catalog.json` when the app has no event catalog: `area-core catalog` extracts it (step 1), said in a note.

The diagnostic is the one source: the page is rendered from it, never written by hand. Everything the
owner must read goes into `diagnostic.json`.

## What this skill never does

- **Modify the app's code.** It proposes fixes with suggested code; the `area-fix` skill applies
  them. It does not write `.area/plan.yaml`, `.area/context.yaml` or `.area/legacy.yaml` either:
  that is the `area-plan` skill's job.
- **Edit a verdict by hand.** Verdicts come from `area-core score`. A verdict that looks wrong
  means the inventory is wrong or incomplete: correct it and score again.
- **Guess.** What was not observed stays `null` in the inventory, and the page lists it as not checked.
- **Work from memory.** Events, properties, closed lists, mechanics and KPIs come from the registry
  AREA pins, read through the plugin's MCP server (`get_framework`, `get_entry`, `get_naming_rules`,
  `check_name`, `candidate_events`) or from `node_modules/area-framework/dist/registry.json`.
- **Rename an event the app already sends.** An existing event that plays an AREA role keeps its
  name; the legacy list says which role it plays.
- **Treat the paywall, trials or purchases as AREA.** AREA 0.3.0 has no such pillar or event. An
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
| does not have it | `npx --yes @igniters/area-core@0.3.0 …`, the version this plugin pins |

`area-core --version` prints the version of AREA it checks against.

## Before starting

Work from the app's repository root, and run area-core as [Running area-core](#running-area-core) says. Exit codes: `0` nothing wrong, `1` errors
found (a result, not a failure), `2` the command cannot run (stop and say why).

Read what exists:

- `.area/plan.yaml`: the tracking plan (core action, aha moment, mechanics, closed lists, app
  events). Without it the audit still runs, the diagnostic marks `plan` as unchecked, and a note
  recommends the `area-plan` skill.
- `.area/context.yaml`: the app, its business model, and the owner's **questions**. Without it, the
  questions section is empty. If `validation.by_owner` is false, or a file of `sources` changed
  since its `sha256`, say the context may be out of date.
- `.area/legacy.yaml`: the events the app already sent when it adopted AREA, and the role each plays.
- A previous `.area/audit/diagnostic.json`: note its score before it is overwritten, to say what
  changed.

## Method rule: count, then read everything

When the question is "are there other places?" (call sites, surfaces, resets, SDK imports), count
the matches first, then read every one of them. Never conclude from a truncated search (`head`,
`-m 1`): it gives a wrong answer stated with confidence. And a surface is found through the code
that **executes the action**, never by searching for the event's name, which only finds what is
already tracked.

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
  status, screens, mechanics copied from the plan (inferred from the catalog's events when there
  is no plan: check each one in step 2), `sent` and the Foundations at `null`.
- `check` runs `names` (status of each event: `area`, `legacy`, `app_defined`, `error`), `plan`
  (core and mechanic events sent, required properties, closed lists, app events documented, every
  mechanic declared) and `legacy-closure` (the legacy list's git history since `adopted_at`: an
  addition is a `review` finding). A shallow clone fails this last check: fetch the full history.

Keep both outputs: `score` carries their warnings and `review` findings into the diagnostic.

## Step 2: read the code and complete the inventory

This is the audit's real work. Follow [reading-the-code.md](references/reading-the-code.md) and
fill, in `.area/audit/inventory.json`:

1. **`defined_at`** of each event: where its name is bound to its properties.
2. **`surfaces`** of every event a KPI reads (core events, events of present mechanics, app events
   tied to a question): name the business action, find the service or function that executes it,
   list every caller. Each surface says whether it `emits`. A path the user does not trigger
   (import, sync, restore, background task) is `non_user: true`. An event left with no surfaces is
   scored as fully covered: trace them, or list the event in a note "Surfaces not traced".
3. **`semantic_issues`**: an event that fires before the outcome, a cancel sent on a dismiss, an
   event on a non-user path, a duplicate, a wrong property value.
4. **`mechanics`**: present or absent in the code, each with its evidence.
5. **`foundations`**: identity (id from the auth system, no email, previous id linked, every reset
   and its trigger), common properties (and whether user properties are kept up to date), the
   consent gate and its bypasses, test-data separation. `null` for what was not observed.
6. **`divergences`**: where the plan or the owner says one thing and the code shows another.

Do not touch the deterministic fields (`status`, `fills`, `properties`, `screens`, `sdk_imports`).
Then:

```bash
npx area-core validate .area/audit/inventory.json
```

Fix every error before going on.

## Step 3: score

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

## Step 4: what the audit adds to the diagnostic

Add three keys to `.area/audit/diagnostic.json`, after the last `score` (scoring again rewrites the
file). Details and an example: [diagnostic-additions.md](references/diagnostic-additions.md).

- **`summary`**: one or two sentences: which pillars can be read, and the main causes.
- **`action_plan`**: ordered fixes. **Foundations first**, then what moves a **reference KPI**,
  then the rest. Each item has a `kind` (`foundation`, `fix`, `implement`, `document`), the events
  and KPIs it repairs, the `problem`, a concrete `fix` placed at the chokepoint (the service, the
  adapter, the shared component) rather than at each caller, suggested `code` through the app's
  `track()` adapter, and an `agent_prompt` a coding agent can follow alone. **The code is never
  applied.**
- **`questions`**: each question of `.area/context.yaml`, with the KPIs and events that would
  answer it, a verdict (`answerable`, `partial`, `unanswerable`), the reason, and the action plan
  items that would unlock it.
- **`notes`**: what the owner must know beyond the verdicts, one `title` and its `text` each: the
  catalog written from the code, surfaces not traced, limits of the score met, roles played but not
  declared, screens declared but not emitted, the runtime check. Divergences go in the inventory,
  where the page reads them.

Then:

```bash
npx area-core validate .area/audit/diagnostic.json
```

## Step 5: the page

```bash
npx area-core report --lang <the owner's language: en or fr>
```

It renders `.area/audit/diagnostic.json`, with the divergences of the inventory, as
`.area/audit/report.html`: one self-contained page, with no external resource, that opens from disk.
It holds the pillars with their reference KPI and volume, Minimum Viable Tracking, the Foundations,
what was not checked, the events to fix, the KPIs not measurable, the action plan, the owner's
questions, the findings, the notes and the app's own events. Never edit the page: change the
diagnostic and render it again. Write `summary`, `action_plan`, `questions` and `notes` in the
owner's language too.

## Step 6: runtime check (optional)

The audit reads the code; it does not prove the events arrive. Offer the runtime check, and run it
when the owner wants it: a local development build (`npx expo run:ios`, `npx expo run:android`),
the analytics tool's debug view (for example Firebase DebugView), and a checklist covering consent,
identity, `app_opened`, the aha moment, every surface of the core action, each present mechanic, the
environment, and whether the analytics configuration reaches the release build. No build service
is needed. Steps and per-tool instructions: [runtime-check.md](references/runtime-check.md).

A failure is a fact the reading missed: add it to the inventory and redo steps 3 to 5. Record the
check itself in a note titled "Runtime check".

## Ending

Tell the owner, in a few lines:

- the verdict of each pillar's reference KPI, and Minimum Viable Tracking;
- the Foundations that are not met;
- the first items of the action plan;
- what was not checked;
- where the three files are, and that the `area-fix` skill applies the action plan, one item at a
  time, with them.

Do not commit. Whether `.area/audit/` is versioned is the owner's choice.
