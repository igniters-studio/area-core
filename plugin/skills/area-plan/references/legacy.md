# The legacy list: adopting AREA in an existing app

An event the app already sends carries a history: its KPIs and dashboards read it over months.
AREA never forces an app to rename it. On adoption, the app lists its existing events **once**, in
`.area/legacy.yaml`, versioned with its code: for each one, the AREA event it fills, and how its
properties and their values map to AREA's when the names differ. From `adopted_at`, the list is
closed: every new event follows AREA strictly.

The format belongs to AREA (`get_naming_rules`, `legacy_events`), and AREA's own validator checks
it. area-core does not re-implement it.

The `area-audit` skill usually proposes the list first, in `.area/legacy.draft.yaml`: the same
format, with the reason of each mapping in a YAML comment. A draft is not closed and is not the
app's list: `check legacy-closure` does not read it, and `score` only projects it. This skill
validates it with the owner, writes `.area/legacy.yaml`, and deletes the draft.

## When to write it

| Situation | What to do |
|---|---|
| New app, no event sent yet | No legacy file |
| Existing app, `.area/legacy.draft.yaml`, no `.area/legacy.yaml` | Validate the draft with the owner ([below](#validating-the-audits-draft)), then close it |
| Existing app, no draft, no `.area/legacy.yaml` | Write it once, with this method |
| `.area/legacy.yaml` exists | Never rewrite it. One addition only: when AREA renames an entry (event, property or value) the app already sends, the old name enters the list. `check legacy-closure` flags any addition for a human to review |

## Validating the audit's draft

The draft was written with the method below. Validating it is checking that method was followed,
then letting the owner decide.

1. **Check it against the code.** For each entry, the event fires where its comment says, on the
   outcome of the AREA event it fills, with the property and value mappings it lists. An entry
   that fails is corrected or removed before the owner sees it, and the report says so.
2. **Check it against the plan.** The entry that fills `core_action_completed` is the core action
   the owner validated (step 4 of the skill), and the one for `aha_moment_reached` is the aha
   moment. When the owner picks another core action, the draft's entry goes: the event takes its
   real role.
3. **Present it to the owner, event by event**: the app event, the AREA event it would fill, its
   properties and values, the reason. Then the events left out, with why. The owner keeps,
   corrects or removes each entry; "all good" for the whole list is not a review.
4. **Write `.area/legacy.yaml`**: the header ([§ 4](#4-the-header)) with `adopted_at` set to the
   day of validation, the validated entries, the comments that still hold.
5. **Validate it** ([§ 5](#5-validate)), then **delete `.area/legacy.draft.yaml`**, and **close it**
   ([§ 6](#6-close-it)).

## Method

### 1. The full list of events sent

From step 2 of the skill: every tracking call, counted, then read in full. For each event, write
down its name, its properties, the values each property can take, and every place it is sent
from. An event defined in a constant map but never sent is not sent: it is not in the list.

### 2. Map by role, not by name

For each event:

1. Name the outcome it signals, in words: "a run is saved", "the app comes to the foreground",
   "a notification is tapped". Not its name.
2. Find the AREA event that plays that role (`get_framework`, sections `events` and `mechanics`).
   `workout_saved` can play the role of `core_action_completed`; `push_tapped` the role of
   `notification_opened`.
3. Check the meaning against AREA's `when`. Then decide:

| What you find | Decision |
|---|---|
| Right meaning, another name | A legacy entry: `<app name>: { as: <AREA event> }` |
| Right meaning, the AREA name already | No entry: it needs none, and the validator refuses one |
| Wrong meaning: fires before the outcome, on a tap rather than the result, on a non-user path, on display rather than answer | Not in the list. The owner decides to replace it with the AREA event (a new name, so its history stops) or to keep it as an own event with a question |
| An outcome AREA does not define, compliant name (`check_name`) | Not in the list: an own event in the plan's `app_events`, with its question |
| An outcome AREA does not define, non-compliant name | Not in the list, and `check names` reports it as an error. Ask the owner: rename it (its history stops) or remove it if it answers no question |
| Two events play the same AREA role | The validator accepts one app event per AREA event ("already filled by"). Map the one that covers the role best; the owner decides what the other becomes (replaced, or an own event), and the report says which part of the role it leaves uncovered |
| Several events look like the core action | AREA 0.3.1 has one core action per app. Test each: does a user who only does this action come back for the app's value? An action done once or rarely is not one. Map the one that passes to `core_action_completed`; the others take their real role, a step toward the aha moment or `feature_used`, or stay own events. Types that bring the same value go in one event with `core_action_type`, never one event per type |

A mapped event is a mapping of names, not a verdict of conformity: whether it is sent from every
surface is proven later by the `area-audit` skill. Never write that a mapped event is "compliant".

### 3. Map the properties, then the values

Only the properties whose name differs from AREA's are listed:

- Same values as AREA: the name is enough, `<app property>: <AREA property>`.
- Different values: `<app property>: { as: <AREA property>, values: { <app value>: <AREA value> } }`.
  Each AREA value belongs to the property's closed list.
- An app property that already carries the AREA name is not listed: mapping it onto itself, or
  mapping another property onto a name the event already carries, is refused.
- A required AREA property the event lacks is not invented in the list: it makes the KPIs that need
  it partial, and adding it to the code is work for `area-fix`. The common case: an event mapped to
  `core_action_completed` that sends no `core_action_type`. The validator accepts it, the score
  marks it `incomplete`, and `area-fix` adds the property to the event without renaming it.

### 4. The header

- `area_version: 0.3.1`, the version the app follows at adoption.
- `adopted_at`: the day the list closes, as `YYYY-MM-DD`: the day the owner validates it. In a
  draft, it is the day of the proposal; replace it. Write the adoption in the plan's
  `setup_changes` too: cohort KPIs are read only on users who entered from that date.

### 5. Validate

```sh
npx area-core validate legacy
```

It runs AREA's validator on `.area/legacy.yaml`. Fix every error and run it again until it prints
`✔`. Read the warnings too: a mapping to a deprecated AREA event is allowed but worth reporting.

### 6. Close it

Tell the owner to commit the list in one commit, before or on `adopted_at`. From then on,
`npx area-core check legacy-closure` reads the file's git history: a changed header is an error,
an added line is flagged for review, a removed line is a warning. It needs the full history: in a
shallow clone it fails.

## Template

```yaml
# .area/legacy.yaml — the events this app already sent when it adopted AREA. Written once.
area_version: 0.3.1          # the AREA version followed at adoption
adopted_at: 2026-12-01       # the day the list closes; every new event follows AREA from then on
events:
  workout_saved:                     # the name the app already sends
    as: core_action_completed        # the AREA event it fills
    properties:
      workout_kind: core_action_type # same values as the plan's core_action.types: the name is enough
  push_tapped:
    as: notification_opened
    properties:
      kind:                          # different values: the AREA property and the value mapping
        as: notification_type
        values: { remind: reminder, digest: content_update }
```

## What adoption also changes in the code

These are not part of the list, but the plan must say them, and `area-fix` implements them:

- **`is_first_launch` is true only after a real install.** A user who updates the app is not at
  their first launch: the app recognizes local data from a previous version.
- **The aha moment of existing users is not rebuilt.** `aha_moment_reached` is sent only to users
  who entered after the switch.
- **A legacy event counts as the AREA event it fills, and the app never also sends that AREA
  event**: the same outcome would count twice. `npx area-framework types` writes TypeScript types
  from the list that refuse it at build time.
