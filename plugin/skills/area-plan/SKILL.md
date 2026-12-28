---
name: area-plan
description: Writes or updates the tracking plan of a React Native / Expo app following the AREA Framework 0.5.0 - `.area/plan.yaml`, its distilled context `.area/context.yaml`, and, when an existing app adopts AREA, its legacy list `.area/legacy.yaml`, validated with the owner from the mapping the area-audit skill proposed (`.area/legacy.draft.yaml`). Use when an app adopts AREA, when someone asks what an app should track, or to define its core action, aha moment, goals, windows, mechanics or own events, and whenever the product changes in a way the plan must follow (a new mechanic, a new core action type, a new aha moment definition, a new question). It proposes from the sources and the code, asks the owner only what they cannot tell, and ends with area-core's check and score and the verdict of each pillar.
---

# area-plan

Writes the app's tracking plan: what it tracks, and why. The plan follows AREA 0.5.0, whose
Minimum Viable Tracking is three layers: the Foundations, the core (`app_opened`,
`aha_moment_reached`, `core_action_completed`), and the events of each mechanic the app has. Every
event exists because a KPI or a written question needs it.

| Writes | When |
|---|---|
| `.area/context.yaml` | Always: what the code cannot show, distilled from `.area/sources/` and the owner's answers |
| `.area/plan.yaml` | Always: goals, core action, aha moment, windows, mechanics, closed lists, own events, setup changes |
| `.area/legacy.yaml` | Once, when an app that already sends events adopts AREA: validated from the audit's `.area/legacy.draft.yaml` when there is one, which it then deletes. Never for a new app |

It does not instrument the code (the `area-fix` skill does) and does not prove coverage surface by
surface or check the Foundations in the code (the `area-audit` skill does).

References, read when the step points to them:

- [references/plan-template.md](references/plan-template.md): commented `plan.yaml` and `context.yaml`.
- [references/mechanics.md](references/mechanics.md): each mechanic, how to tell it is present, its traps.
- [references/legacy.md](references/legacy.md): validating the proposed mapping, or mapping the events an app already sends, `legacy.yaml`.
- [references/catalog.md](references/catalog.md): the event catalog, and a generator to suggest.

## Rules for every step

- **AREA is read, never recalled.** Event names, properties, closed lists, mechanics, conditions
  and KPIs come from the pinned registry (step 1). Nothing in this skill replaces it: when a
  reference here and the registry differ, the registry wins and the difference is reported.
- **The owner decides the product, the code tells the facts.** The core action, the aha moment,
  the goals and the app's own questions are the owner's. Which mechanics exist, which events are
  sent and from where are read in the code. Never ask the owner what the code answers; a
  divergence between what the owner says and what the code does is written in the report, never
  settled silently.
- **A fact is never an answer, and a choice is never a fact.** Whether the app has a mechanic is read
  in the code, and no answer of the owner changes it. What the app follows is the owner's choice, and
  is written as a choice. An option left unticked means "not chosen", never "the app does not have
  it" (step 4).
- **Never decide the core action or the aha moment alone.** Propose them with their evidence; the
  owner validates; `context.yaml` records what they reviewed, part by part, in `validation`.
- **Exhaustive searches are counted, then read in full.** Never conclude from truncated output
  (`| head`, `-m 1`): count with `wc -l`, then read every line. A list of call sites read halfway
  produces a wrong plan stated with confidence.
- **Files are read with the file tool, not with `cat`.** Keep the shell for searches and area-core's commands, one
  search per command: a tool that rewrites shell commands can get them refused. When a refusal says the command was
  changed after its review, run it once more as it says, alone. When it is refused for what it does, do not get
  around it.
- **An event the app already sends is never renamed to fit AREA.** It enters the legacy list once:
  with the AREA event it fills, or as the app's own (`own: true`). One exception: an event that
  carries an AREA name with another meaning (references/legacy.md).
- **One core action, one aha moment.** AREA 0.5.0 has one core action per app: several types only
  if they bring the same value, in one event told apart by `core_action_type`, never one event per
  type. And one aha moment per app.
- **The paywall, trials and purchases are not AREA.** An app that wants them tracks them as its
  own events, in `app_events`, each with the question it answers.
- **A status is not a result.** After every command, read its output and check the effect (the
  file exists, the validation prints no error), not only the exit code.

## Step 0 — Where the app stands

List `.area/` and decide the case before anything else:

| Case | Signs | What this run does |
|---|---|---|
| New app | No tracking call in the code, no `.area/plan.yaml` | Context, plan. No legacy file |
| Existing app adopting AREA | Tracking calls in the code, no `.area/plan.yaml`, no `.area/legacy.yaml` | Context, plan, and the legacy list, once: validated from `.area/legacy.draft.yaml` when the audit left one |
| Plan update | `.area/plan.yaml` exists | Re-read the sources and the code, change only what changed |
| Legacy list already written | `.area/legacy.yaml` exists | Never rewrite it. Two additions only: the old name of an entry AREA renamed, and once, in a list closed before AREA 0.5.0, the own events the app already sent (references/legacy.md) |

The command line: run area-core as [Running area-core](#running-area-core) says, and check
`npx area-core --version` first. It prints `area-core <version> (AREA 0.5.0)`: the plan's `area_version`
is `0.5.0`.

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

## Step 1 — Read AREA

From the plugin's `area` MCP server (read-only):

1. `get_framework`: the overview first (pillars, reference KPIs, core events, mechanics), then
   the sections you need (`mechanics`, `events`, `properties`, `kpis`).
2. `get_naming_rules`: grammar, verb vocabulary, reserved names, lengths, the legacy-list rules.
3. `candidate_events`, once the mechanics are known (step 4): the events they make required,
   with properties, closed lists, conditions and the KPIs they serve.
4. `get_entry` for one entry in full, `check_name` for every name you propose.

Without the MCP server: `node_modules/area-framework/dist/registry.json` when the app depends on
`area-framework` (check that it says `0.5.0`). For the meaning of a rule, the AREA spec at tag
`v0.5.0`: `spec/mvt.md`, `spec/foundations.md`, `spec/conventions.md`, `spec/pillars/*.md`.

If neither source can be read, stop and say which one failed and why. Never plan from memory.

## Step 2 — Read the sources and the code

**Sources.** List every file under `.area/sources/` (a PRD, notes, a link to a document) and read
each one in full. Compute each file's hash (`shasum -a 256 <file>`). When `context.yaml` exists,
compare with its `sources`: an unchanged hash needs no new distillation; a changed or new file
calls for one, limited to what that file changes. The app's own documents (`README.md`, `docs/`, `openspec/`) are
read too, for its product decisions: quote them with their place, and do not copy them. `sources` lists only the
files of `.area/sources/`, and stays empty when there are none.

**Code.** Facts only, each with its file and line:

1. `npx area-core scan`: the stack (analytics SDKs, navigation), the Expo Router screens, SDK
   imports outside the adapter, screen views written by hand.
2. The analytics abstraction: find it, never assume it. Look for the module every call goes
   through (`track(...)`, typed `trackXxx(...)` helpers, an event-name constant map). Its folder
   becomes the plan's `adapter`.
3. Every tracking call: search the abstraction's functions and the SDK's own calls (`logEvent`,
   `track`, `capture`…). Count, then read every match. Note each event name, its properties and
   the values the code can send.
4. The event catalog, if the app already generates one (references/catalog.md).
5. Each mechanic: the dependency **and** the code that executes it (references/mechanics.md). A
   dependency without a call site is not a mechanic; a screen that does it without a dependency is.
6. The core action: the function, hook or service that completes it, and every surface that
   reaches it (screens, a widget, a notification action, a share extension, an App Intent or
   shortcut, the server). Search through the code that executes the action, not through event
   names: an event-name search only finds what is already tracked.
7. Platforms (`ios`, `android` or both) from `app.json` / `app.config.*` and the native folders.

## Step 3 — Distill the context

Fill `context.yaml` (template in references/plan-template.md) from the sources first, the code
second:

- `app`: name, platform, sector, persona, and `frequency` (daily, weekly, occasional), which sets
  the default windows.
- `business_model`: a one-line summary, `paid_tiers` (the values of `user_plan`, free included),
  `trial`. Write what the app sells as facts about the business, never as an AREA pillar.
- `objectives`: the owner's objectives of the moment, each as objective, then KPI, then events.
- `questions`: what the owner wants to know; each one will need a KPI or an own event that answers
  it.
- `sources`: every file read, with its hash.
- `validation`: `by_owner: false` until the owner has reviewed the proposal of step 4, then what they
  reviewed exactly ([What the owner validated](#what-the-owner-validated)).

## Step 4 — Propose, then ask the owner, once

Build the whole proposal before asking anything, then hold **one** session with the owner: every
open question at once, each with your proposed answer and its evidence, so that most answers are
"yes".

The proposal:

```
AREA 0.5.0 — tracking plan proposal for <app>

App: <persona, platform, frequency> · business model: <summary, tiers, trial>
Objectives: <objective → KPI> · questions: <what the owner wants to know>
Core action: <outcome>. core_action_type: <types>        [evidence: <file:line>, <source>]
Aha moment (hypothesis, aha_version <v1>): <definition>  [why this milestone]
Goals: activation · retention · engagement · advocacy     [one line each]
Windows: activation <N> days · recommendation <N> days · core usage per <week> · advocacy per <month> · retention at <d1, d7, d30>
Mechanics present: <id → events> · absent: <ids> · skipped events: <event: why>   [facts, from the code: correct me if one is wrong]
Features to follow: <feature_name values>                [a choice; following none is one]
Closed lists: <property: values>
Own events: <name → question, and the KPI that reads it when it has one>
Existing events (legacy): <app event → AREA event, property mappings>   [existing app only; from the audit's draft when there is one]
Existing own events: <name → the question it answers; keep it as it is, or remove it>
Expected verdicts, today and once the code is fixed: activation <…> · retention <…> · engagement <…> · advocacy <…>
To decide: <the questions below>
```

| Ask the owner | Never ask the owner |
|---|---|
| Validate the core action and its types, and the aha moment | Which analytics SDK, which events exist, which screens exist |
| The goals, when the sources do not state them | Whether a mechanic is present, when the code shows it |
| How often the app is meant to be used, when the sources are silent | Where an event is sent from |
| Whether consent is required where the app is distributed | The values the code already sends |
| A mechanic the code cannot settle (push sent by a server outside the repo, a referral program planned) | |
| Which features are worth following, and the question behind each own event | |
| Whether the closed lists suit them (steps, screens, plans), shown as the code sends them: one question for all | |
| When no code lets users share the app: whether to add a "Share the app" button, without which Advocacy stays not measurable and `invite_shared` counts as missing | |
| For an existing app: each entry of the proposed mapping, the adoption date, and any event whose meaning looks wrong | |
| For each existing own event: which question it answers. If none, whether to remove it | |

Write it in the owner's language, and so the texts they validate: the goals, the objectives and the questions
go in the files as they read them. With many own events, group the ones that answer the same question on one
numbered line, each event named, so that the owner answers by number. Say which events you propose to remove, and
why.

### Facts and choices

Show the facts as facts, with their evidence, and ask only for the choices. A choice shown as a list of
boxes always has a box that says no ("Follow none of them"): an empty answer is not a refusal. When the
owner ticks nothing, ask once more or keep your proposal as a hypothesis (`not_reviewed`); never turn it
into `present: false`.

Before writing a refusal down, tell the owner what it changes:

| The owner refuses | What the plan says | What it changes |
|---|---|---|
| To follow any feature, in an app that has some | `features: { present: true, followed: false }`, with a `note`: who decided, when, why | `feature_used` leaves the score and `feature_adoption_rate` is not applicable: nothing says which features are adopted |
| To follow one of the features | Nothing: it is left out of `closed_lists.feature_name` | The adoption of that feature stays unknown |
| To analyze flows screen by screen | `navigation: { present: false }`, with a `note` that says it is a choice: AREA defines this mechanic by that choice | `screen_viewed` is not expected. No reference KPI needs it |
| A "Share the app" button | `referral: { present: false }`: the app does not have it, a fact | Advocacy stays not measurable, and `invite_shared` counts as missing |
| The events of any other mechanic the app has | `present: true` all the same | Its events count as missing until the app sends them |
| To say whether consent is required, because they do not know yet | No `consent` entry, and a comment that says so | `check` keeps warning that the mechanic is undeclared, and the consent Foundation stays unchecked |
| To answer for one of the app's own events | Nothing in `app_events` | `check` keeps warning that the event has no question |

Then compare the refusals with the goals: a goal that names something the owner chose not to follow
cannot be read. Say so, and let them change one or the other.

### What the owner validated

`validation`, in `context.yaml`, records what the owner **saw in full and approved**, not that a
session took place:

- `validated`: the parts reviewed, among `app`, `business_model`, `objectives`, `questions`, `goals`,
  `core_action`, `aha_moment`, `windows`, `mechanics`, `closed_lists`, `app_events` and `legacy`.
- `not_reviewed`: the parts you wrote that they have not reviewed. The questions you wrote for the
  app's own events are the usual one: `app_events` is validated only when the owner has read each
  event with its question.
- `by_owner: true` only when nothing written is left out: `not_reviewed` is then empty, and `validate`
  checks it. Otherwise `by_owner: false`, with both lists.
- `date`: the day of the last review.

The comment at the head of `plan.yaml` says the same thing, with the same parts: "Validated by the
owner on <date>: core action, aha moment, goals, mechanics. Not reviewed: the questions of
app_events." Never "validated by the owner" alone.

**If nobody answers, do not block.** Write the files from the proposal, keep
`validation.by_owner: false` with no `validated`, and say in the report that the core action, the aha
moment and the goals are unvalidated hypotheses.

## Step 5 — Write the plan

Write `.area/plan.yaml` section by section, from the commented template in
references/plan-template.md.

1. **Header.** `version: 0.6.0` (the plan schema), `area_version: 0.5.0`, `catalog` when the
   catalog is not at `.area/catalog.json`, `adapter` with the abstraction's folder (step 2).
2. **Goals**, one sentence per pillar, written for this app, starting from the registry's
   business-goal examples. All four pillars, Advocacy included.
3. **Core action.** One per app: an outcome the user repeats for the value it gives, never
   navigation (opening the app, displaying a screen, scrolling a list). AREA's test: does a user
   who only does this action come back for the app's value? If not, it is a step toward the aha
   moment, or a feature (`feature_used`). An action done once or rarely is not a core action.
   Several kinds of outcome are types of it only if they bring the same value: they stay one
   event, told apart by `core_action_type`, and `types` is that closed list, in `snake_case`.
   An outcome the app produces on its own is a type only under AREA's three conditions, with a type of
   its own: "Automatic outcomes" in references/mechanics.md. Tell the owner that the core usage rate and
   core retention are then also read by type.
4. **Aha moment.** One per app. A hypothesis to check against the data, by default the first completion of the
   core action, and never the end of onboarding. `aha_version` names the definition. Changing the
   definition never edits it in place: the current one moves to `history` with `until`, and the
   new one gets a new `aha_version`, so two definitions never share a curve.
   **An app that already sends its aha event, without a version,** has a first definition: what the code
   sends it on today. That one is `v1`, written as the code does it. The owner keeps it: `aha_version: v1`.
   They choose another: the new one is `v2`, and `v1` goes to `history`, its `until` added the day the app
   starts sending `v2`. The same holds when only the outcomes that count for the aha change, such as an automatic one added.
   A new type of the core action that the aha does not count changes no `aha_version`.
5. **Windows.** From `frequency` and the spec's defaults (references/plan-template.md).
   `power_user_threshold` stays unset until the distribution of core-action days has been looked
   at. A window that changes starts a new series: add a `setup_changes` entry.
6. **Mechanics.** Every mechanic of the registry, `present: true` or `false`, each with a `note`
   giving the evidence (a file, an owner's answer). A present mechanic makes its events required.
   `present` is a fact about the app; the choice not to follow its features is `followed: false`, on
   `features` only, with a `note` ([Facts and choices](#facts-and-choices)).
   `skip` only names a conditional event of a present mechanic whose condition does not hold, with
   why; `check plan` refuses any other skip. Guidance per mechanic: references/mechanics.md.
7. **Closed lists.** For each AREA property whose values are `app_defined` and that an expected
   event carries, the app's closed list: `feature_name`, `screen_name`, `step_name`,
   `content_type`, `user_plan` (same values as `business_model.paid_tiers`). Versions
   (`aha_version`, `onboarding_version`) are not lists, and `core_action_type` lives in
   `core_action.types`. Values in `snake_case`, the same as the code sends: `check plan` compares
   them.
8. **Own events**, in `app_events`: each with the `question` it answers and, when it has one, the
   `kpi` that reads it. A new event's name, and its
   properties, pass `check_name`; one of the legacy list keeps its own. An own event without a question is
   removed, not documented: volume never justifies an event. Before adding one, check whether an
   AREA event with a property answers the question (`feature_used` with `feature_name` often
   does).
9. **Setup changes**, dated: anything that moves a KPI without a change in users. Where the app
   offers to share it, how often the satisfaction question is asked, a new window, the adoption of AREA in an existing app (cohort
   KPIs read only on cohorts that entered after that date). An event the app does not send yet is read only from the
   release that sends it: that release gets its own entry, the day it ships. A change decided but not shipped has no
   date yet: write it in a comment above `setup_changes`, and in the next steps of the report.

For an update, change only the sections the new sources, answers or code call for, and say which.

## Step 6 — The legacy list (existing app, once)

Only when the app already sends events, in one of two cases:

- `.area/legacy.yaml` does not exist: write it, as below. The method is in references/legacy.md.
- It exists with an `area_version` before 0.5.0, and `check names` refuses events the app sent before
  `adopted_at`: add those own events, once, and change nothing else
  ([A list closed before AREA 0.5.0](references/legacy.md#a-list-closed-before-area-050)).

**With a draft.** When the `area-audit` skill left `.area/legacy.draft.yaml`, validate it rather
than write the list from nothing:

1. Check each entry against the code read at step 2, and the core action entry against the core
   action of step 4. The draft is a proposal: the audit can be wrong. An entry that `check` warns
   about with `proposed_filled_twice` (it fills an AREA event the app already sends) or
   `proposed_legacy_not_sent` (the app does not send its event) is wrong as it stands: correct it
   or remove it with the owner.
2. Present it to the owner event by event, in the session of step 4: the app event, the AREA event
   it would fill, its property and value mappings, and the reason written in its comment. Then each
   `own: true` event with the question it answers: the owner keeps it as it is, or removes it from the
   code if it answers none. Never offer a rename as the only way to keep an event. Tell them that an event they
   remove cannot enter the list again once it is closed, and that `check` refuses it until the code stops
   sending it: expected, and work for `area-fix`.
3. Write `.area/legacy.yaml` with the validated entries, and the comments that still hold.
   `adopted_at` is the day the owner validates it, never the draft's date (the day of the proposal).
4. Validate it, and fix until it prints no error:

   ```sh
   npx area-core validate legacy
   ```

5. Delete `.area/legacy.draft.yaml`. Once `.area/legacy.yaml` exists, `score` no longer projects it.

**Without a draft.** Write the list from the code:

1. Start from the full list of events sent (step 2), counted and read in full.
2. Map by role, not by name: name the outcome each event signals, then the AREA event that plays
   that role. Right meaning, other name: an `as` entry. Already an AREA name: no entry. No AREA
   role, or a wrong meaning: an own event, in `app_events` with its question, and in the list with
   `own: true` when its name or one of its properties does not follow AREA. For a wrong meaning, the
   app also sends the AREA event, on the right outcome. At most one event fills
   `core_action_completed`, chosen with AREA's test (step 5).
3. Map the properties whose names differ, and their values when they differ too.
4. `adopted_at`: the day the owner validates the list.
5. Validate with `npx area-core validate legacy`, as above.

Then tell the owner to commit the list in one commit. From `adopted_at`, `check legacy-closure`
reads its git history: a changed header or an added own event is an error, any other added line is
flagged for review.

A new app writes no legacy file.

## Step 7 — Validate the files

```sh
npx area-core validate .area/plan.yaml .area/context.yaml
```

Every file must print `✔`. Fix each error in the file and run it again.

## Step 8 — The event catalog

`check` and `score` read the catalog the code generates (default `.area/catalog.json`, or the
plan's `catalog`); without one they cannot run.

- **The app has a generator:** run it, then check that the file lists the events found at step 2. It does
  not change when it was already up to date, as after an audit.
- **The app has none:** suggest one to the owner (references/catalog.md); do not impose it. If they
  accept, add it as described there. If they decline, derive the catalog from the code, every
  tracking call read, and say in the report that it is derived by hand, not generated, and goes
  stale at the next change.
- **A new app with no tracking yet:** the catalog lists no events; `check` then reports every
  expected event as missing, which is the work for `area-fix`.

## Step 9 — Check and score

```sh
npx area-core check
npx area-core score                                          # no audit yet
npx area-core score --inventory .area/audit/inventory.json   # when the audit left an inventory
```

Run one of the two `score` commands, and report that one. Exit codes: 0 no error, 1 errors found, 2 cannot run. Read the output, not only the code.

Sort the findings in two groups:

| Findings about the plan: fix them now | Findings about the code: leave them for `area-fix` |
|---|---|
| `invalid_skip`, `invalid_followed`, `unknown_mechanic`, `mechanic_undeclared` (except `consent`, while the owner does not know) | `event_missing`, `required_property_missing` |
| `closed_list_undocumented`, `closed_list_differs` when the plan is wrong | `property_type`, `value_outside_closed_list`, `closed_list_open_in_code` |
| `app_event_undocumented` (except an event the owner removes: the code still sends it), `app_event_not_sent` when the plan is wrong | Naming errors on an event newer than `adopted_at`. For an older one, the list lacks it: step 6, unless the owner chose to remove it from the code |
| `area_version_differs`, `mechanic_unfollowed_but_sent` | `mechanic_absent_but_sent`: settle with the code, never by flipping the plan blindly. When a flag turns the code off, the warning stays: say so |

Never change the plan to silence a finding about the code: declaring a mechanic absent because
its events are not sent hides a gap. A `versions_differ` warning is neither: tell the owner the
versions it names, and the command it gives to align them. After each fix, run the two commands again.

`score` without an audit inventory leaves the Foundations, the surfaces and the semantics
`unchecked`: say so. The `area-audit` skill proves them.

## Step 10 — Report

In this order:

1. **The verdict of each pillar**, from `score`:

   | Pillar | Reference KPI | Verdict | What to fix first |
   |---|---|---|---|

   Then the Minimum Viable Tracking ratio (`correct/expected`) with its breakdown, and what is
   `unchecked`.
2. **What the owner validated, and what they have not reviewed** (`validation`), part by part, and
   each refusal with what it changes.
3. **The files written or changed**, and for an update, which sections changed and why.
4. **The legacy list**: validated from the audit's draft (and the draft deleted) or written from
   the code, adoption date, events mapped, own events kept, events to remove; or "new app, none".
5. **Divergences** between the owner's answers, the sources and the code.
6. **The catalog**: generated, or derived by hand (and the generator suggestion, if declined).
7. **Next steps**: `area-fix` for the missing events and properties, `area-audit` to prove
   surfaces and Foundations; when to check the aha moment again (after a few weeks of data, by
   comparing the D30 core retention of users by number of core actions in the activation window).
