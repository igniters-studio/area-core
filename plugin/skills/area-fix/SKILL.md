---
name: area-fix
description: Turns AREA Framework recommendations into tracking code in a React Native or Expo app. Fixes a gap from the area-core diagnostic (an action_plan item, a missing event, a KPI that is partial or not_measurable), or instruments a feature that was just shipped (its mechanics, required events and properties, the tracking plan, the calls). Implements through the app's single analytics adapter, from the code that executes the action, then shows the verdicts before and after. Use after an area-core audit, when a KPI verdict must improve, right after building a screen or flow users act on, or when the area-core Stop hook flags a changed screen without tracking.
---

# area-fix

Turns what AREA recommends into code, in one of two modes:

- **Mode A, fix a gap.** Input: an `action_plan` item of `.area/audit/diagnostic.json`, most often by
  its number ("Fix A4 of the audit"), an AREA
  event the diagnostic marks missing, incomplete or with a coverage gap, or a KPI whose verdict is
  `partial` or `not_measurable`.
- **Mode B, instrument a feature.** Input: a feature that was just built, a diff, or the screens
  the area-core Stop hook listed.

Both modes end the same way: the calls go through the app's analytics adapter, the plan and the
event catalog say what the code now does, and `area-core` shows the verdicts before and after.

What this skill never does: call an analytics SDK outside the adapter, add a line to
`.area/legacy.yaml` after its `adopted_at`, rename an event the app already sends (legacy or
proposed), edit `.area/legacy.draft.yaml`, copy AREA's registry into the app or into a reply,
overwrite the audit's `diagnostic.json`, or commit.

## Read AREA pinned, never from memory

Events, properties, closed lists, mechanics and KPIs come from the AREA version the app pins.
Read them, in this order of preference:

1. The plugin's MCP server (`area`, read-only): `get_framework` (start with the overview, then a
   section), `candidate_events` (the events a set of mechanics makes required, with their
   properties, closed lists, conditions and the KPIs they serve), `get_entry` (one event,
   property, KPI or mechanic in full), `check_name` and `get_naming_rules`.
2. The app's `node_modules/area-framework/dist/registry.json` (importable as
   `area-framework/registry.json`), when the app depends on `area-framework`.
3. The area-core commands (`check`, `score`, `validate`, `scan`), run as
   [Running area-core](#running-area-core) says.

If none of them can be read, stop and say so. Never fall back to a list remembered from another
version. The meaning behind the data is in the AREA spec (Minimum Viable Tracking, Foundations,
Conventions, and the four pillar pages) at the version `.area/plan.yaml` states.

You may name events and properties in prose and code; never paste a list of them from the
registry into a file of the app.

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

**When `check` or `score` warns `versions_differ`** (check `version`): the command line, the
area-core plugin installed for the app and the app's devDependency name different versions. This
skill follows the plugin's version and runs the app's command line, so its steps may not match what
the command line does. It never fails a check, and it does not block the fix. Tell the owner the
versions the warning names, and the two ways it gives: pin the devDependency on the plugin's
version, or update the plugin (`claude plugin update area-core@area-core`, which installs the
latest) then pin the devDependency on the version it installs. A plugin disabled in Claude Code
runs no skill: its version then does not matter. Do not change either yourself; say it again in
the report.

## Step 0: read the app's state (both modes)

Read files with your file-reading tool, not with `cat`, and keep each search in a command of its own: a tool that
rewrites shell commands can get them refused. When a refusal says the command was changed after its review, run it once
more as it says, alone. When it is refused for what it does, do not get around it.

1. **The AREA files.** `.area/plan.yaml` (core action, aha moment, mechanics, closed lists,
   `app_events`, `adapter`, `catalog`), `.area/legacy.yaml`, `.area/legacy.draft.yaml` (the
   mapping the audit proposed, not validated yet), `.area/context.yaml`, and, in mode A,
   `.area/audit/diagnostic.json` and `.area/audit/inventory.json`.
   - No plan: the core action and the aha moment are unknown, so `core_action_completed` and
     `aha_moment_reached` cannot be placed. Run the `area-plan` skill first, or ask the owner the
     two questions and stop there.
   - Mode A without a diagnostic: run the `area-audit` skill first, or work from the output of
     `npx area-core check` and `npx area-core score`.
2. **The adapter.** The plan's `adapter` paths, else the folder named `analytics`. Run
   `npx area-core scan` to list SDK imports outside it. Find the app's tracking function and how
   events are typed. Count the call sites first, then read them all: never conclude from a
   truncated search. If there is no adapter, or several, building the one adapter comes before any
   event: [references/adapter.md](references/adapter.md).
3. **The event catalog.** The plan's `catalog` (default `.area/catalog.json`) is what `check` and
   `score` read, not the code. Find how it is produced: a script of the app (look in
   `package.json`), or written by the audit from the code. You will update it at the end.
4. **The baseline.** Run `npx area-core check` and `npx area-core score` and keep their output:
   it is the "before". Pass `--inventory .area/audit/inventory.json` to `score` when that file
   exists, and use the same arguments for the "after". Never pass
   `--out .area/audit/diagnostic.json`: it would replace the audit's summary, action plan and
   answers. Write elsewhere, or read the output in the terminal.

## Mode A: fix a gap from the diagnostic

1. **Find what the input refers to in `diagnostic.json`.**
   - A number (`A4`, "A4 of the audit"): the `action_plan` item whose `id` is that number. Repeat its
     title before starting, so the owner sees it is the right one. When no item has it, list the
     numbers and titles there are, and ask; never take the nearest one. In a diagnostic whose ids are
     not numbers (written before area-core 0.8.0), `A4` is the fourth item in the order of `rank`, as
     the page and `npx area-core report` show it.
   - An `action_plan` item: its `events`, `kpis`, `problem`, `fix`, `agent_prompt`. Its `code` is a
     suggestion written by the audit, never applied as is: check it against the rules below.
   - An event: its entry in `events` (`verdict`, `reason`, `missing_properties`,
     `surfaces_covered` and `surfaces_expected`), and the `findings` whose `subject` names it.
   - A KPI: its entry in `kpis` and its `reasons`. Each reason points to an event, a property, a
     surface or a Foundation: work on those.
2. **Pick the work from the verdict.**

   | Verdict or reason | Work |
   | --- | --- |
   | `missing` | Implement the event from the code that executes the action, on every surface |
   | `invite_shared` `missing`, or Advocacy `not_measurable`, because the app does not let users share it | The feature is missing, not only its event. Propose a "Share the app" button that sends the link to the store page; build it only if the owner agrees, with `invite_shared` sent when the share starts. Never send the event without the button |
   | `incomplete` | Add the missing required properties, with values from the closed list |
   | `coverage_gap` | Find the surfaces that run the action and do not send; send from the executor they share, or from each surface that has its own executor |
   | `wrong` | The event fires on something other than the outcome (a tap, a screen shown, a dismiss, a non-user path): move it to the outcome. If its meaning is wrong, send the AREA event on the right outcome; the old event may stay next to it as an own event ([conventions](#legacy-and-names)) |
   | A Foundation `incomplete` or `missing` | Fix it in the adapter: identity, common properties, consent gate, environment. [references/adapter.md](references/adapter.md) |
   | A KPI `partial` because there is no plan: the core action or the aha moment is not written down | A product decision, not code: ask the owner, then record it in the plan (the `area-plan` skill) |

3. **Re-read the surfaces yourself.** The audit's inventory lists the surfaces it found, but the
   code may have moved. Search for the code that executes the action, not for the event name.
4. Go to [Implement](#implement-both-modes).

## Mode B: instrument a feature that was just shipped

1. **Scope.** The files the user names, the screens the Stop hook listed, or the uncommitted
   change (`git status`, `git diff HEAD`). List the user actions the feature adds and, for each one,
   the code that executes it: the service, mutation, store action or native call, not the button.
   Do not retro-instrument the rest of the app.
2. **Find the mechanics.** Read `get_framework` (section `mechanics`) and decide which mechanics
   the feature has: onboarding, permissions, notifications, incoming links, a satisfaction
   question, sharing, referral, a feature beyond the core action, and so on. Also decide:
   - Is it the core action, or a new type of it? AREA 0.5.0 has one core action per app: a new
     type only if it brings the same value as the others. Then it sends `core_action_completed`
     (or the legacy event that fills it) with a `core_action_type` the plan lists, never an event
     of its own. Otherwise it is a feature (`feature_used`) or a step toward the aha moment.
     An outcome the app produces on its own counts only when the user set it up, with its own
     `core_action_type`, sent when they see new results in the open app, once for all of them; never
     from the background, never for a sync, an import, a restore or a migration.
   - Does it move the aha moment? Changing the definition is the owner's call, and takes a new
     `aha_version`. Never change it on your own.
   - Does it change a setup a KPI depends on (where the app offers to share it, how often the
     satisfaction question is asked, when the review prompt is triggered)? That is a `setup_changes` entry.
3. **List the required events.** Call `candidate_events` with those mechanic ids, with
   `include_core: false` unless the feature touches the core action or the aha moment. Without the
   MCP server, filter `registry.json`: the events whose `mechanic` is one of the ids. For each
   event, note its required and optional properties, their closed lists, its condition, and the
   KPIs it serves.
4. **Map by role, not by name.** Check the catalog and the legacy list: an event the app already
   sends for that role keeps its name and gets what it lacks. Never add the AREA event next to it.
5. **The app's own events.** Only for a question the owner states that no AREA event answers.
   Name each event, and each of its properties, with `check_name` (`kind: event`, then
   `kind: property` with its `scope` and `type`): object first, a verb of AREA's vocabulary in the
   past participle, an outcome rather than a tap. Never a `*_viewed` event that duplicates a
   screen view, never a property that duplicates an AREA one.
6. **Update `.area/plan.yaml`.**
   - `mechanics`: each mechanic the feature has becomes `present: true`, with a `note` when useful.
     A conditional event whose condition does not hold goes under `skip`, with the reason (a
     one-step onboarding skips `onboarding_step_completed`). Leave every other mechanic as it is.
   - `closed_lists`: the new values of the app-defined lists the feature uses (`feature_name`,
     `screen_name`, `step_name`, `content_type`, `user_plan`…). A new core action type goes in
     `core_action.types`, not in `closed_lists`.
   - `app_events`: each new event of the app's own, with its `question` (and `kpi` when one
     reads it).
   - `setup_changes`: a dated entry when the feature changes a setup a KPI depends on.

   Show the owner the plan changes that are product decisions (a core action type, the aha
   moment, an app event and its question) before writing them. Then run
   `npx area-core validate .area/plan.yaml`.
7. Go to [Implement](#implement-both-modes).

## Implement (both modes)

Patterns, traps and the reasons behind each rule: [references/patterns.md](references/patterns.md).
React Native and Expo code: [references/integration-examples.md](references/integration-examples.md).
Provider specifics, only for the provider the app uses:
[references/providers/firebase.md](references/providers/firebase.md),
[references/providers/mixpanel.md](references/providers/mixpanel.md).

### Through the single adapter

- Every call goes through the app's adapter: events, screen views, identity, user and common
  properties. No screen, hook or service imports the SDK. `npx area-core scan` lists the imports
  that break the rule.
- Extend the adapter the way it is already typed. If the app depends on `area-framework`,
  `npx area-framework types --out <adapter folder>/area.gen.ts` writes the types of every event it
  may send, legacy names included; pass the plan's closed lists as type arguments.
- Never check consent at the call site: the gate lives in the adapter, closed by default, and
  drops what comes before consent, never queues it.
- A screen view goes through the adapter's screen primitive, from one navigation listener, never
  written by hand in each screen, and never under the reserved name `screen_view`.

### From the code that executes the action

- Send from the code that executes the business action, after it succeeds: the function the
  screen, the widget, the notification action, the shortcut and the share extension all reach.
  Every surface then sends by construction.
- Never from a button handler when the outcome comes later (a request, a save, a system dialog,
  a share sheet): the tap does not say whether the action happened.
- List the surfaces through the executor's callers: count them, then read them all. A surface with
  its own executor gets its own call. A native extension that cannot reach the JavaScript adapter
  sends through a native mirror of it, with the same identifier and the same consent state
  (shared through an App Group on iOS).
- Paths the user does not trigger (sync, restore, background import, migration) send nothing.
- Never send a step the user did not see, and never send on a dismiss what belongs to a
  completion.

### With the right properties and values

- Every required property of the event, under AREA's name, typed as AREA types it. Closed lists
  as literal unions, so the catalog carries their `enum`: AREA's values for AREA's lists, the
  plan's values for the app-defined ones.
- Booleans start with `is_` or `has_`. No personal data, no free text typed by the user, no date,
  no counter, no time between two events (the tool computes those).
- A value that comes from outside (a notification payload, a link) is mapped to the closed list in
  one place, with `other` or a documented default when the list has one.

### Legacy and names

- An event listed in `.area/legacy.yaml` keeps its name and the property names and values its
  entry maps. Send it from the surfaces it misses; never send the AREA event it fills as well (the
  check reports `filled_twice`).
- An event listed with `own: true` is the app's own: it keeps its name and its properties, and fills no
  AREA event. A property you add to it follows AREA (`check_name`): the list cannot tell it from the
  old ones, and no check will.
- An event the audit proposed in `.area/legacy.draft.yaml` (status `proposed` in the diagnostic's
  `catalog_events`) is never renamed either: the owner validates the mapping through the
  `area-plan` skill. Fix it under its own name, as a legacy event, and leave the draft alone.
  Until the owner validates it, `check` and `score` read it as the app's own event: its fix shows
  in the diagnostic's `projection`, not in today's verdicts. `proposed_filled_twice` and
  `proposed_legacy_not_sent` are mistakes of the draft, not of the code: never change the code
  for them (never stop sending an AREA event because the draft fills it as well). Tell the owner;
  they settle them when they validate the draft.
- A legacy or proposed event that fills `core_action_completed` without `core_action_type` scores
  `incomplete`: add `core_action_type` to the event, with a value from `core_action.types`. Never
  rename it to `core_action_completed`.
- A required property a legacy event lacks is added under AREA's own name: an unmapped property is
  read as itself, so the legacy list does not change. The generated types carry only the mapped
  properties: extend the event's type in the adapter.
- Every new event follows AREA's names.
- Never add a line to the legacy list after `adopted_at`: that is not this skill's work. When
  `check names` refuses an event, find out when the app started to send it. New: rename it. Sent before
  `adopted_at`, or while the app has no list yet: never rename it, and send the owner to `area-plan`,
  which lists it (`as` or `own: true`).
- An event whose meaning is wrong fills no AREA event: send the AREA event on its outcome. The old one
  may stay next to it, as the app's own event with a question, or go: the owner decides. Never give the
  old event a new meaning. Only an event that carries an **AREA name** with another meaning changes
  name; say so in the report, since its history stops there.

### Update the catalog

After the code, bring the event catalog up to date: run the app's generator, or, when the audit
wrote the catalog from the code, edit it by hand for each event and property you added or changed
(name, type, required, `enum`), and say so in the report. `check` and `score` read the catalog:
a catalog left behind makes the "after" lie.

## Verify

Details and the runtime checklist: [references/verification.md](references/verification.md).

1. The app's own type check, lint and tests.
2. `npx area-core check` and `npx area-core score`, with the same arguments as the baseline. Show
   before and after: the verdict of each event you touched, the KPI verdicts per pillar, the MVT
   ratio, and every new finding. An exit code is not the result: read the output, and report an
   error outside your change rather than hide it.
3. When `score` reads an inventory, its Foundations and surface verdicts describe the code the
   audit saw. Update the inventory entries your change made false (a surface that now sends, a
   gate now present), facts only, with their new locations, then run
   `npx area-core validate .area/audit/inventory.json`. Otherwise say that those verdicts are
   stale until the next audit.
4. `npx area-core scan --changed`. It lists changed screens that add interaction with no tracking
   call in the file. A screen whose outcome is now sent from its executor is still listed: name
   the executor and line in the report. Never add a call to a screen to silence it.
5. The runtime check in the provider's debug view, or say it is not done.

## Report

End with a tracking diff, short:

- **Events**: each event added or changed, its trigger (the executing code, file and line), its
  properties, and the surfaces it now covers.
- **Plan and catalog**: the lines changed in `.area/plan.yaml`, how the catalog was updated.
- **Before and after**: the verdicts that moved, and those that did not, with why.
- **Left untracked**: each interaction deliberately left out, with a one-line reason.
- **Not verified**: the runtime check, a native extension, anything you could not run.

`diagnostic.json` is not edited: list the numbers of the `action_plan` items this change addresses,
and the next audit rewrites it, keeping the number of each item still to do.

## When the Stop hook calls

With the plugin's `analytics_guard` option on (the default), a Stop hook runs
`area-core scan --changed --hook` at the end of a turn. When a changed screen adds interaction
without any tracking call, it prints the screens and points here. It never blocks; it stays
silent when the previous stop was already a hook, and setting the option to `false` turns it off.

Treat its message as mode B, scoped to the listed screens. Many interactions need no event: pure
navigation, a toggle of local UI state, a form being typed. Say which ones, and why. When the
outcome belongs to an executor shared with other surfaces, instrument the executor; the screen
stays listed, and the report says where its outcome is sent.
