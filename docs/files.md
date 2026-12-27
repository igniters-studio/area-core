# The files of an app

🇬🇧 English · 🇫🇷 [Lire en français](fr/files.md)

Everything area-core reads or writes lives in `.area/`, at the root of the app's repo, and is versioned with the code. Every format has a JSON Schema in [`schemas/`](../schemas) and a complete example in [`schemas/examples/`](../schemas/examples). The examples follow Runlog, a fictional running app. `npx area-core validate <file>` checks a file against its schema.

```
.area/
├── plan.yaml            the tracking plan                       written by area-plan, validated by the owner
├── context.yaml         what the code cannot show               written by area-plan
├── legacy.yaml          the events sent before AREA, once       written by area-plan, AREA's format
├── legacy.draft.yaml    the proposed legacy list, until valid   written by area-audit, validated by area-plan
├── sources/             the documents the context comes from    a PRD, notes (often a link)
├── catalog.json         the events the code defines             generated from the code (or another path)
└── audit/
    ├── inventory.json   what the code does: facts only          scan, then area-audit
    ├── diagnostic.json  what the tracking can measure           score, then area-audit
    └── report.html      the diagnostic as a page                area-core report
```

The schemas of area-core's own files are versioned with the package (`0.6.0` today). Each file carries its schema version in `version`. Files written with the schemas 0.1 to 0.5 stay valid: the stricter rules of 0.6.0 (the numbers of the action plan, what `validation` records) apply only to files that name it. `legacy.yaml` is AREA's own format, and AREA's validator checks it.

## `plan.yaml`

[Schema](../schemas/plan.schema.json) · [example](../schemas/examples/plan.yaml)

| Key | Holds |
| --- | --- |
| `version`, `area_version` | The schema's version, and the version of AREA the app follows. |
| `catalog` | Path of the event catalog, from the repo root. Default: `.area/catalog.json`. |
| `adapter` | Paths where the analytics SDK may be imported. Default: any folder named `analytics`. |
| `goals` | The business goal of each pillar, written for the app. |
| `core_action` | Its description and the closed list of `core_action_type`. Required. |
| `aha_moment` | Its description, its `aha_version` and the history of earlier definitions. Required. |
| `windows` | The activation window and the recommendation window (`recommendation_days`, 30 by default), in days, the period of core usage and of advocacy, the retention reading points, the power user threshold. |
| `mechanics` | Each of AREA's mechanics, `present: true` or `false`: a fact about the app. `followed: false`, on `features` only and with a `note`, is the owner's choice not to follow the features the app has: `feature_used` leaves the score. `skip` names a conditional event that does not apply, with why: `onboarding_step_completed` for a one-step onboarding, for example. Required. |
| `closed_lists` | The app's own lists for AREA's app-defined properties: `feature_name`, `screen_name`, `step_name`, `content_type`, `user_plan`. |
| `app_events` | The app's own events, each with the `question` it answers and, optionally, its `kpi`. |
| `setup_changes` | Dated changes that affect a KPI, such as where the app offers to share it, or how often the satisfaction question is asked. |

## `context.yaml`

[Schema](../schemas/context.schema.json) · [example](../schemas/examples/context.yaml)

- **`app`:** the app's name, platform, sector and persona, plus `frequency` (daily, weekly or occasional), which sets the default windows.
- **`business_model`:** a summary, the values of `user_plan` (`paid_tiers`) and whether there is a trial.
- **`objectives` and `questions`:** the owner's own. The diagnostic answers each question.
- **`validation`:** what the owner reviewed, part by part.
  - `validated` lists the parts they read in full and approved, among `app`, `business_model`, `objectives`, `questions`, `goals`, `core_action`, `aha_moment`, `windows`, `mechanics`, `closed_lists`, `app_events` and `legacy`.
  - `not_reviewed` lists the parts written without their review, such as the questions of the app's own events.
  - `by_owner: true` means everything was reviewed: it needs `validated` and `date`, and refuses a `not_reviewed` that is not empty. `by_owner: false` with no `validated` means the content is a proposal, read as hypotheses.
- **`sources`:** each file the context was distilled from, with its `sha256`. A changed hash calls for a new distillation.

## `legacy.yaml`

This is [AREA's format](https://github.com/igniters-studio/area-framework/blob/main/spec/mvt.md#adopting-area-in-an-existing-app), written once when an existing app adopts AREA:

```yaml
area_version: 0.5.0      # the version of AREA at adoption
adopted_at: 2026-11-01   # the day the list closes
events:
  workout_saved:                       # the name the app already sends
    as: core_action_completed          # the AREA event it fills
    properties:
      workout_kind: core_action_type   # same values: the name is enough
  session_began:
    as: app_opened
    properties:
      first_run: is_first_launch
      origin:                          # different values: the name and the values
        as: entry_point
        values: { push: notification, home_icon: icon }
  account_logout:                      # an event of the app's own
    own: true                          # it keeps its name and its properties
```

Each event takes one of two forms, never both:

- **`as`:** the event plays an AREA role, even under a name that does not look like it. It counts as that AREA event.
- **`own: true`:** the event plays no AREA role, and its name or one of its properties does not follow AREA's conventions. It keeps them all, and counts in no AREA KPI. An own event that follows the conventions throughout needs no line.

Look for the role first: an event marked `own` by mistake leaves its KPI not measurable. An own event also has its question in the plan's `app_events`; one that answers none has no reason to be sent.

`npx area-core validate legacy` runs AREA's validator on it. `npx area-core check legacy-closure` proves it stayed closed ([cli.md](cli.md#check-legacy-closure)).

## `legacy.draft.yaml`

The legacy list the `area-audit` skill proposes, before the owner validates it. It exists only while the app has no `.area/legacy.yaml`.

- **The format:** AREA's, the same as `legacy.yaml`. AREA's validator refuses any key it does not know, so the reason of each mapping is a YAML comment.
- **`adopted_at`:** the day of the proposal. The `area-plan` skill replaces it with the day the owner validates the list.
- **Not closed:** `check legacy-closure` does not read it, and it changes no status in `check`. A mistake in it is a warning (`invalid_legacy_draft`), never an error.
- **What reads it:** `score`, which projects it: the verdicts the app would get with the list ([cli.md](cli.md#the-projection)).
- **Its end:** `area-plan` presents it to the owner event by event, writes `.area/legacy.yaml` with the validated entries, and deletes it.

```yaml
# Proposed by the area-audit skill: not the app's list until the owner validates it (area-plan).
area_version: 0.5.0
adopted_at: 2026-12-04            # the day of the proposal
events:
  # The core action: saving a run. Sent after the insert succeeds, src/features/workouts/save.ts:42.
  workout_saved:
    as: core_action_completed
```

## The event catalog

[Schema](../schemas/catalog.schema.json) · [example](../schemas/examples/catalog.json)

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

- **`type`:** one of `string`, `number`, `integer` or `boolean`.
- **`enum`:** present when the code closes the values. Without it, the property accepts any value.
- **Other keys:** a `$comment` or an event's `source`, for example, are ignored.
- **`extraction`:** written by `area-core catalog`, as hints for the audit, never verdicts:
  - `sinks`: the `--sink` it was extracted with, reused by `catalog --check`;
  - `sources`: the calls that send each event;
  - `unreferenced`: the events sent only from functions no code calls;
  - `untyped`: the properties written as `string` because the code never shows their type;
  - `mixed`: the properties different calls send with different types, written with one of them;
  - `unresolved`: the calls whose event name or properties the code does not fix, in whole or in part.
- **What it lists:** the events the code **defines**. Whether a call site really sends each one is the audit's job (`sent` in the inventory).

Generate the catalog from the code, never by hand. It goes stale with the first change otherwise. Without a generator, extract it with `area-core catalog`, and keep it current with `area-core catalog --check` in CI. The `area-plan` skill can also propose a generator.

## `audit/inventory.json`

[Schema](../schemas/inventory.schema.json) · [example](../schemas/examples/inventory.json)

The inventory holds facts and no verdicts. `scan --inventory` writes its deterministic part; the `area-audit` skill completes the rest. When a field is `null`, that fact was not observed, and the score reads it as `unchecked`.

- **`agent`:** the model of the coding agent that completed the inventory, its id as the agent names it. The skeleton leaves it `null`, and so does an agent that cannot tell.
- **`app`:** the commit, the branch, and the stack.
- **`mechanics`:** each one present or absent, with its evidence, or `null` when nothing shows it.
- **`events`:** each event the app defines, with:
  - its status (`area`, `legacy`, `app_defined` or `error`) and the AREA event it fills;
  - `sent`;
  - its properties;
  - its `surfaces`: each action, where it runs, whether it sends the event, and whether it is a path the user triggers;
  - its `semantic_issues`.
- **`screens`:** the screens declared and the screen names sent.
- **`sdk_imports`:** imports of an analytics SDK outside the adapter.
- **`foundations`:**
  - identity: whether the app has accounts, the source of the id, the use of an email, the resets;
  - common properties, and whether they stay up to date;
  - consent: the gate, and the bypasses that send before consent;
  - test data: the `environment` property or one project per environment, whether the environment is detected at runtime, and `is_internal`.
- **`divergences`:** where the plan or the owner says one thing and the code shows another.

## `audit/diagnostic.json`

[Schema](../schemas/diagnostic.schema.json) · [example](../schemas/examples/diagnostic.json)

`score` writes:

- `basis` and `unchecked`;
- `agent`, with an inventory: the model that wrote it. The score is then indicative, whatever the model;
- the verdict of each Foundation;
- the score: the Minimum Viable Tracking ratio, and each pillar's reference KPI with its verdict and counts;
- the mechanics, present, absent or not known (`null`), with the source of each answer;
- the verdict of each AREA event;
- the verdict of each KPI, with its reasons;
- the app's own events, with their question;
- `catalog_events`: every event of the catalog with its status (`area`, `legacy`, `proposed`, `app_defined`, `error`) and the AREA event it fills or would fill (`null` for the app's own);
- `extraction`, when `area-core catalog` wrote the catalog: how many calls, events and properties it could not fully read;
- `projection`, while there is a proposed legacy list: the score and the pillar verdicts it would give, the KPIs it changes, and the expected AREA events still missing with it;
- every finding of the checks.

The `area-audit` skill adds `summary`, `action_plan`, `questions` and `notes`. Each item of the action plan has its number as `id` (`A1`, `A2`…), used once and kept from one audit to the next, and lists in `kpis` only KPIs that are not measurable or partial today. `area-core report` renders the whole as `.area/audit/report.html`, with the divergences of the inventory. How each verdict is decided: [scoring.md](scoring.md).
