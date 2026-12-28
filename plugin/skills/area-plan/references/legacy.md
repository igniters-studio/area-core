# The legacy list: adopting AREA in an existing app

An event the app already sends carries a history: its KPIs and dashboards read it over months.
AREA never forces an app to rename it. On adoption, the app lists its existing events **once**, in
`.area/legacy.yaml`, versioned with its code. Each line takes one of two forms, never both:

- `as: <AREA event>` for an event that plays an AREA role, with how its properties and their values
  map to AREA's when the names differ. It counts as that AREA event;
- `own: true` for an event of the app's own, which fills no AREA event, when its name **or one of its
  properties** does not follow AREA's conventions. It keeps its name and all its properties, takes no
  `properties` key, and counts in no AREA KPI. An own event that follows the conventions throughout
  needs no line.

From `adopted_at`, the list is closed: every new event follows AREA strictly.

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
| `.area/legacy.yaml` exists | Never rewrite it. When AREA renames an entry (event, property or value) the app already sends, the old name enters the list. `check legacy-closure` flags that addition for a human to review |
| `.area/legacy.yaml` exists, with an `area_version` before 0.5.0, and `check names` refuses events the app sent before `adopted_at` | Add those own events [once](#a-list-closed-before-area-050) |

## Validating the audit's draft

The draft was written with the method below. Validating it is checking that method was followed,
then letting the owner decide.

1. **Check it against the code.** For each `as` entry, the event fires where its comment says, on the
   outcome of the AREA event it fills, with the property and value mappings it lists. For each
   `own: true` entry, no AREA event has that role: look for it again, since a role missed here leaves
   its KPI not measurable. An entry that fails is corrected before the owner sees it, and the report
   says so.
2. **Check it against the plan.** The entry that fills `core_action_completed` is the core action
   the owner validated (step 4 of the skill), and the one for `aha_moment_reached` is the aha
   moment. When the owner picks another core action, the draft's entry goes: the event takes its
   real role.
3. **Present it to the owner, event by event**: the app event, the AREA event it would fill, its
   properties and values, the reason. Then the own events, each with the question it answers: the
   owner **keeps** it under its name (`own: true`, and its question in the plan's `app_events`), or
   **removes** it from the code when it answers no question. Renaming is never the condition for
   keeping one. "All good" for the whole list is not a review.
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
| Wrong meaning: fires before the outcome, on a tap rather than the result, on a non-user path, on display rather than answer | It fills no AREA event: never `as`. The app sends the AREA event, on the right outcome. The owner keeps the old event next to it, as an own event with its question, or removes it |
| An AREA name with another meaning | The one event that changes name: AREA's KPIs would count it. The validator refuses an entry for it. Rename it in the code, and send the AREA event on its own outcome |
| An outcome AREA does not define, name and properties compliant (`check_name`) | No line needed: an own event in the plan's `app_events`, with its question |
| An outcome AREA does not define, its name or one of its properties not compliant | `<app name>: { own: true }`, and its question in `app_events`. If it answers no question, the owner removes it from the code. Renaming it stops its history: only if the owner asks for it |
| Two events play the same AREA role | The validator accepts one app event per AREA event ("already filled by"). Map the one that covers the role best; the other becomes an own event, or is removed, as the owner decides, and the report says which part of the role it leaves uncovered |
| The app's name says only a part of the role: `health_access_granted` for `permission_granted`, when the app also asks for photos | It fills no AREA event: the other cases would go out under a wrong name. The app sends the AREA event for every case, and the old one stays as an own event with its question, or goes |
| Several events look like the core action | AREA 0.5.0 has one core action per app. Test each: does a user who only does this action come back for the app's value? An action done once or rarely is not one. Map the one that passes to `core_action_completed`; the others take their real role, a step toward the aha moment or `feature_used`, or stay own events. An event the app sends without the user has its own rule: "Automatic outcomes" in mechanics.md. Types that bring the same value go in one event with `core_action_type`, never one event per type |

**The role first, `own` last.** Mark an event `own: true` only after you have looked for its role among
AREA's events and found none. When you hesitate between `as` and `own`, ask the owner.

A mapped event is a mapping of names, not a verdict of conformity: whether it is sent from every
surface is proven later by the `area-audit` skill. Never write that a mapped event is "compliant".

### 3. Map the properties, then the values

For an `as` entry. An `own: true` entry has no `properties`: AREA has nothing to map them to. Only the
properties whose name differs from AREA's are listed:

- Same values as AREA: the name is enough, `<app property>: <AREA property>`.
- Different values: `<app property>: { as: <AREA property>, values: { <app value>: <AREA value> } }`.
  Each AREA value belongs to the property's closed list.
- An app property that already carries the AREA name is not listed: mapping it onto itself, or
  mapping another property onto a name the event already carries, is refused.
- A required AREA property the event lacks is not invented in the list: it makes the KPIs whose
  calculation reads it partial, and adding it to the code is work for `area-fix`. The common case: an
  event mapped to `core_action_completed` that sends no `core_action_type`. The validator accepts it,
  the score marks the event `incomplete` (no KPI verdict changes, since none is calculated from that
  property), and `area-fix` adds the property to the event without renaming it.

### 4. The header

- `area_version: 0.5.0`, the version the app follows at adoption.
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

Tell the owner to commit the list in one commit, before or on `adopted_at`. Committed later, the check flags it for
review, and that first commit is the reference. From then on,
`npx area-core check legacy-closure` reads the file's git history: a changed header is an error,
an own event added later is an error, any other added line is flagged for review, a removed line is a
warning. It needs the full history: in a shallow clone it fails.

The list names no property of an own event. A property added to one after adoption follows AREA's
names, and no check can see it: `area-fix` checks each new property with `check_name`.

### A list closed before AREA 0.5.0

Such a list could not hold own events, so the app had to rename or remove them. AREA lets it add them
**once**, when the app moves to 0.5.0 or later:

1. Take the events `check names` refuses, for their name or for a property. For each one, prove in the
   history of the code that the app sent it before `adopted_at`
   (`git log -S'<event name>' --before=<adopted_at> --oneline`). An event that came later follows AREA.
2. Look for its AREA role first, as in [§ 2](#2-map-by-role-not-by-name). A role found now is a finding
   for the owner: the closed list takes no new `as`.
3. Go through them with the owner: keep (`own: true`, with a question), or remove from the code.
4. Add them all in one commit. `area_version` and `adopted_at` do not change.

`check legacy-closure` then names them once, to review. Own events added in a later commit are named
one by one.

## Template

```yaml
# .area/legacy.yaml — the events this app already sent when it adopted AREA. Written once.
area_version: 0.5.0          # the AREA version followed at adoption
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
  account_logout:                    # the app's own: no AREA event has this role
    own: true                        # it keeps its name and its properties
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
