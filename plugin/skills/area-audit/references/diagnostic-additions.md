# What the audit adds to the diagnostic

`area-core score` writes the deterministic part of `.area/audit/diagnostic.json`: Foundations,
event and KPI verdicts, the score, the findings of the checks, and, while the app has a proposed
legacy list, `projection` and `catalog_events`. The audit adds four top-level keys, and only
those: `summary`, `action_plan`, `questions` and `notes` (schema: `schemas/diagnostic.schema.json`
of area-core). Everything `score` wrote stays as it is: to change a verdict, correct the inventory and
score again. Scoring again rewrites the file, so add the four keys **after** the last `score`.

Add them with a small script that reads the JSON, sets the four keys and writes it back
(`node -e` or `jq`), rather than by retyping the file. Then:

```bash
npx area-core validate .area/audit/diagnostic.json
```

## `summary`

One or two sentences for the head of the page: which pillars can be read and which cannot, and
the one or two causes that matter most. Name the app's own events and surfaces, not generic ones.
With a projection, say what the proposed mapping would change, and what it leaves missing.

> Runlog can read Activation, Retention and Engagement only partially: the quick-log widget does
> not send workout_saved, and TestFlight builds send as production. Advocacy cannot be read: the
> "Share the app" button sends ShareTapped, which is not yet mapped to invite_shared.

## `action_plan`

Ordered fixes. Each item fixes one cause, which may repair several events or KPIs.

### Order

1. **Foundations** (`kind: foundation`): a broken Foundation makes every pillar partial. Consent
   first when consent is required, or when nobody has said whether it is: the item then asks the owner,
   and gives both options (data that should not exist), then identity, test data, common
   properties.
2. **What moves a reference KPI**: the events whose gap appears in the `reasons` of
   `activation_rate`, `core_retention`, `core_usage_rate` or `recommendation_rate` (read the
   reference KPI of each pillar from `score.pillars`). Within this group, the fix that repairs the
   most reference KPIs comes first.
3. **The rest**: the other KPIs, the naming errors, the documentation items.

`rank` follows that order, from 1.

### Number

`id` is the item's number: `A1`, `A2`… and nothing else (`validate` refuses any other form, and a
number used twice). The page and `area-core report` show it, and the owner uses it: "Fix A4 of the
audit". So a number never changes meaning:

- **First audit**: number the items in the order of `rank`.
- **Next audits**: an item that still stands keeps the number it had in the previous diagnostic, even
  when its `rank` changes. A new item takes the number after the highest one of the previous
  diagnostic. The number of an item that is done is not given to another one.
- **A previous diagnostic with other ids** (written before area-core 0.8.0): number again from `A1`.

### Kind

| kind | When |
| --- | --- |
| `foundation` | the fix repairs a Foundation |
| `fix` | the event exists and is wrong, incomplete or misses surfaces |
| `implement` | the event is missing: a present mechanic, a core event, or an app event a question needs |
| `document` | nothing to code: validate the proposed mapping (`.area/legacy.draft.yaml`) with `area-plan`, write a question for an app event, declare a mechanic, add a catalog generator |

### Fields

- `title`: the fix, in the imperative: "Send workout_saved from the quick-log widget".
- `events`: the AREA events this fix makes correct (the AREA name, even when the app sends a
  legacy or a proposed name).
- `kpis`: the KPIs whose verdict it improves, by registry id, taken from the diagnostic's `kpis`
  and their `reasons`. A KPI that lacks a whole event gives that reason alone: when a property this fix adds
  would still hold the KPI back once the event is sent, list the KPI too. Only KPIs that are `partial` or `not_measurable` today: one that is
  `measurable` or `not_applicable` has no verdict to improve, and `validate` refuses it. An item that
  adds a mechanic (a "Share the app" button) lists the reference KPI it unlocks, and may say in `fix`
  which other KPIs will then apply. The score names a Foundation only in the reasons of the KPIs that
  are `partial`: a `foundation` item lists those, and says in `problem` that it holds for the others too.
- `problem`: what is wrong today and what it does to the data, in the app's words.
- `fix`: what to change, and where. Prefer the chokepoint (the service, the adapter, the shared
  component that executes the action) over each caller: instrumenting the service covers every
  surface by construction, and a required context parameter (`source`, `trigger_context`) makes the
  compiler prove nothing was forgotten. Say what the non-user paths must not do.
- `code`: suggested code, short, in the app's own style, through its `track()` adapter. Start from the
  example of the same action in
  [integration-examples.md](../../area-fix/references/integration-examples.md), adapted to the app's
  names. When the right code is too long to show, show its key part and say in `fix` what the rest
  does: never a shorter version that is wrong. **The audit never applies it.**
- `agent_prompt`: an instruction a coding agent can follow without having read the audit: the
  files, the change, the constraints (through the adapter, at the chokepoint, no event on non-user
  paths, values from the closed list) and how to check it (`npx area-core check`, then the runtime
  check of that event).

Example:

```json
{
  "id": "A2",
  "rank": 2,
  "title": "Send workout_saved from the quick-log widget",
  "kind": "fix",
  "events": ["core_action_completed"],
  "kpis": ["core_usage_rate", "core_retention", "core_action_frequency"],
  "problem": "Runs saved from the quick-log widget send nothing: the core action is undercounted and so is retention.",
  "fix": "Track inside saveRun() in src/features/workouts/save.ts, which both the screen and the widget call, with a required source parameter; remove the call from the screen. The health import calls saveRun() too: pass it a flag that skips tracking.",
  "code": "export async function saveRun(run: Run, opts: { source: 'screen' | 'widget' | 'import' }) {\n  const saved = await db.runs.insert(run);\n  if (opts.source !== 'import') track('workout_saved', { workout_kind: run.kind });\n  return saved;\n}",
  "agent_prompt": "In src/features/workouts/save.ts, make saveRun() send workout_saved (workout_kind from run.kind) after the insert succeeds, through the track() adapter, with a required `source` option. Remove the track call from src/app/(tabs)/index.tsx. Pass source 'widget' from src/widgets/quick-log.tsx and 'import' from src/features/sync/import-health.ts, where nothing is sent. Run `npx area-core check`, then save a run from the widget with the analytics debug view open."
}
```

### Check each item before writing it

A recommendation the owner follows becomes the app's tracking. Take each item in turn, `title`, `fix`,
`code` and `agent_prompt` together, and correct it until every answer is yes.

**Against AREA**, with `get_entry` open on each event it names, never from memory:

1. Does the event go out at the moment its `when` gives? The two sides that are easy to confuse:
   `invite_shared` and `content_shared` go out when the share **starts** (the share sheet opens, the
   link is copied), not once it is done; a permission, a satisfaction question or an NPS goes out on
   the **answer**, not on the request or the display.
2. Is every required property there, with a value from its closed list, that varies when the reality
   varies?
3. Does a proposal about the core action name an **outcome** the user repeats for the value it gives?
   Displaying a screen, opening the app or scrolling a list is navigation: never a core action, not
   even as one option among others. A sync or an import never is either, and an outcome the app produces
   on its own only is under AREA's three conditions (notes of `core_action_completed`).
4. Does it respect the event's notes and the spec's rules for its pillar (the review prompt never
   behind a button or a satisfaction answer, one event per share, no event for a refusal of consent)?
5. Does the `aha_version` in the code name the definition the event goes out on? Without a plan, `v1` is what
   the app sends today, and an item that proposes another definition, or one more outcome that counts, sends
   `v2`. With a plan, it is the plan's.
6. Does every option it offers exist in AREA? Only `features` and `navigation` can be left out by choice. For any
   other mechanic the app has, "do not measure it" is not an option of the plan: its events count as missing.

**Against this skill's own list of faults**, [§3 of reading-the-code.md](reading-the-code.md#3-semantic_issues-wired-but-wrong):
would the audit accuse this code if it read it in the app? In particular:

- a value hard-coded where it should vary: `entry_point: 'icon'` on every opening is a
  `wrong_property_value`. The example of `app_opened` notes what opened the app
  (`noteEntryPoint`), then reads it when the event goes out;
- an event sent before its outcome, or twice for one action;
- a path the user does not trigger that sends the event. An `app_opened` sent as soon as the code runs
  also goes out when the system starts the app in the background: it waits for the first `active` state,
  as the example does;
- an event sent from an effect at each mount of a screen, when it means an action.

**Against the owner's decisions** written in the project's docs: does the item touch one? Then `problem`
quotes it, with its place and its reason, and says what it leaves open. `fix` starts from it: what holds,
what AREA still asks for, and the condition the owner set for coming back to it, when they set one. Never
propose the opposite as if nobody had decided.

**Against the diagnostic**: does it agree with the verdicts, the other items and the notes? Two items
never propose two different fixes for one event.

An item that rests on a choice AREA leaves to the owner states the choice and its options, all of them
valid for AREA.

Every item says the fix is a proposal. Applying it is the `area-fix` skill's job, with the owner.

### Items that are easy to forget

- A reset with `trigger: launch` in the inventory, or an `other` one that nothing justifies (a second
  reset for the same account deletion): a `foundation` item, even though the identity verdict may read
  `met`.
- The proposed mapping: a `document` item that sends the owner to the `area-plan` skill to validate
  `.area/legacy.draft.yaml`. Rank it with what it moves: when the projection turns a reference KPI
  from `not_measurable` to `partial` or `measurable`, it comes right after the Foundations.
- An event whose meaning is wrong: a `fix` item that sends the AREA event on the right outcome. The old
  event stays next to it as an own event, or goes, as the owner decides.
- An event of the app's own that goes out at the wrong moment (an offer said shown before it is, an
  event sent at each mount): a `fix` item, with no `events` since no AREA event changes. No verdict
  shows it: without this item, the owner never learns it.
- A proposed event that lacks a required property (`core_action_completed` without
  `core_action_type`): a `fix` item that adds the property, never a rename.
- A catalog the audit wrote by hand: a `document` item to generate it from the code.
- The app's own events that `check names` refuses: one `document` item for all of them, never one rename
  each. `area-plan` goes through them with the owner: keep (`own: true`), or remove.
- An app event with no question in the plan: a `document` item, or removing the event if no
  question justifies it.
- A divergence between the plan and the code: a `document` item to settle it with the owner.

The paywall, trials and purchases are not part of AREA's pillars. When the app tracks them, they
are its own events: they keep their names like any existing event and need a question, and are never an
AREA gap.

## `questions`

One entry per question of `.area/context.yaml`, with the same `id` and `text`. No context, or no
questions in it: leave the array empty and say so in a note.

For each question:

1. Translate it into what would answer it: AREA KPIs (registry ids) and the events they read, or
   the app's own events when no AREA KPI covers it.
2. Take the verdicts from the diagnostic: the KPIs' and the events'.
3. Give the verdict:

| verdict | When |
| --- | --- |
| `answerable` | every KPI it needs is `measurable`, every event it needs is `correct` |
| `partial` | it can be read, with a known bias: a KPI `partial`, an event with a coverage gap |
| `unanswerable` | an event it needs is missing or wrong in a way that hides the answer, or nothing in the tracking relates to it |

4. `reason`: what is missing, in one sentence. `unlocked_by`: the `action_plan` ids that would
   make it answerable. A question that needs an app event not yet tracked gets an `implement` item
   with the question written in the plan's `app_events`.

A question about causes ("does X make users stay?") is answered by a correlation at best: say so
in `reason`. Only an experiment proves an effect.

## `notes`

What the owner must know beyond the verdicts, each as a short `title` and its `text`, in the owner's
language. The page shows them after the findings, in this order:

1. **The catalog**, when the audit wrote it from the code: at which commit, and that it goes stale
   with the next change.
2. **Not traced**: the events whose surfaces could not be traced, and why.
3. **Limits of the score met**: a reset triggered at launch, mechanics the plan declares that the
   code contradicts.
4. **The proposed mapping**: that the audit wrote `.area/legacy.draft.yaml`, how many events it
   maps, how many it keeps as the app's own, and what it would change (from `projection`). When the app has
   `.area/legacy.yaml`: the roles played but not listed. Then the screens declared but not emitted
   (and the reverse).
5. **Runtime check**: each step passed, failed or not run.

A note never restates a verdict: the page already shows them. Divergences between the plan and the
code go in the inventory's `divergences`, which the page renders on its own.
