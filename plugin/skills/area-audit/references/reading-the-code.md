# Reading the code: completing the inventory

`area-core scan --inventory` writes what a program can see: the stack, the events of the catalog
with their status, the screens the router declares, the SDK imports outside the adapter, and the
mechanics the plan declares. This page is how the audit completes the rest by reading the code.

The inventory holds **facts, never verdicts**: `area-core score` turns them into verdicts. Write
what the code does, with its location (`file` from the repository root, `line` when there is one).

## Ground rules

- **Count first, then read every result.** Before concluding "there is no other call site", count
  the matches (`grep -rn … | wc -l`), then read all of them. Never truncate a search you draw a
  conclusion from (no `head`, no `-m 1`): a truncated list read as complete gives a wrong answer
  stated with confidence.
- **null means not observed.** When the code does not show it (a native setting you cannot read,
  a server you do not have), write `null` and say so in a note of the diagnostic. Never a guess, never a default.
- **Leave the deterministic fields alone**: `status`, `fills`, `properties`, `screens`,
  `sdk_imports`, `app`, `tool`. They come from the catalog and the scan. If one of them is wrong,
  the catalog or the legacy list is wrong: report it, do not patch the inventory.
- **Search beyond the screens**: `app/` and `src/`, but also native extension folders
  (`targets/`, widget targets under `ios/` and `android/`), config plugins, background tasks, and
  server functions that ship in the repo.

## 1. `defined_at`: where each event is defined

The place the event's name is bound to its properties: a typed function (`trackRunSaved()`), a
constant in an event map, or, without either, every call site of `track('name', …)`. Several
locations are fine; list them all.

## 1b. `sent`: is there a call site at all?

A catalog generated from typed definitions lists every event the code defines, used or not. For
each event, count the call sites of its tracking function or helper (all of them, then read them):

- at least one call that runs in the app: `sent: true`;
- none (a helper exported and never called, a definition left from a template): `sent: false`. The
  score then counts the event as `missing`, and the KPIs that need it as not measurable. Never use a
  `semantic_issues` entry for this;
- not checked: leave `null`.

A mechanic inferred from the catalog alone (the skeleton's note says so) is not present until a
call site, or the code that executes it, proves it.

## 2. `surfaces`: found through the action, never through the event name

Searching for `track('workout_saved'` only finds what is already tracked: it confirms the existing
tracking and is blind to what is missing. A surface is a place that **executes the business
action**, whether or not it tracks it.

For each event a KPI reads (the core events, the events of every present mechanic, and the app's
own events tied to a question):

1. **Name the action**, not the event: "save a run", "grant a permission", "answer the
   satisfaction question".
2. **Find the code that executes it**: the service, mutation, repository function, store action
   or API call that performs it (`saveRun()`, an insert into the runs table, a `POST /runs`).
3. **List every caller of that code**, then every caller of those callers until you reach a user
   gesture or a system trigger. Count, then read them all.
4. For each one, write a surface: `action`, `location` (where the action is executed from),
   `emits` (does this path end up sending the event?), and `non_user: true` when the user does not
   trigger it.

Surfaces a screen-by-screen read misses:

| Surface | Where it hides |
| --- | --- |
| Home-screen widget, App Intent, Siri shortcut | a native target or a config plugin, often its own code path |
| Notification action button | the notification response handler, with an action identifier |
| Share extension, watch app | a separate target: check it sends with the same user id (App Group on iOS) |
| Quick action / shortcut | `expo-quick-actions` or a native handler |
| A second screen doing the same thing | an edit screen that re-saves, a "duplicate" or "repeat" action |
| Import, sync, restore, server-side creation | `non_user: true`: it must not send the event |

An event with an empty `surfaces` array is scored as if every surface sent it. So for every event a
KPI reads, trace its surfaces; when you could not, say so in a note of the diagnostic ("surfaces not traced").

### Surfaces of the core events

- `app_opened`: the cold start and every return to the foreground (`AppState` going `active`),
  including opens from a notification, a link, a widget or a shortcut. Check `entry_point` is set
  from what actually opened the app, and that `is_first_launch` is true only after a real install:
  an app that adopts AREA must not mark its existing users as new after an update (it knows them
  from local data of a previous version), and the flag stays true until that first `app_opened`
  could be sent (after consent, when consent is required).
- `aha_moment_reached`: every surface where the aha condition can become true, which is usually
  every surface of the core action. `aha_version` must match the plan's.
- `core_action_completed` (or the event that plays its role): every surface of the core action,
  the first completion included. This is where widgets and notification actions get forgotten.

### Surfaces of the mechanics

Read the event's page through the MCP server (`get_entry`) for its "when" and its properties.
Places to look, by mechanic:

| Mechanic | Where the action runs |
| --- | --- |
| permissions | every `request…PermissionsAsync` / `requestPermission` call, and the result it returns |
| notifications | the response listener **and** the "last response" read at cold start: an app opened from a notification while killed only goes through the second one |
| deep_links | the link listener **and** the initial URL at cold start; with Expo Router, the `+native-intent` file or the root layout |
| review_prompt | every call to the store review API |
| content_sharing, referral | every share sheet call, link copy and in-app share |
| onboarding | the first and the last step, and every way out of it (skip, back, deep link into the app) |
| satisfaction_prompt, nps | the answer handler, not the display |

## 3. `semantic_issues`: wired, but wrong

An event that exists and fires can still measure the wrong thing. One entry per problem, with its
`kind`, `location` and a `note` that says what happens:

| Kind | What it looks like |
| --- | --- |
| `fires_before_outcome` | sent before the `await` of the action, in an `onPress` before validation, on an optimistic update the server can reject, in a `finally` that also runs on failure; `permission_granted` sent when the dialog opens instead of from its answer; a satisfaction event sent when the question is shown instead of answered |
| `cancel_on_dismiss` | a "cancelled" event sent from a sheet's or modal's dismiss handler: closing a screen is not cancelling the action. A cancel comes from the dedicated callback that says the user cancelled; without one, send nothing rather than a false cancel |
| `fires_on_non_user_path` | a sync, restore, import, migration or background task goes through the same code and sends the event: the KPI counts actions nobody made |
| `duplicate` | two paths send the event for one action (the screen and the service both track; a listener registered twice; a React effect that runs twice) |
| `wrong_property_value` | a value outside AREA's closed list or the plan's, a value hard-coded where it should vary (`entry_point: 'icon'` always), `is_first_launch` true after an update, a counter or free text sent as a property |
| `other` | anything else that makes the event lie; say what in `note` |

A non-user path that **emits** is both a surface with `non_user: true, emits: true` and a
`fires_on_non_user_path` issue. The score reads the first issue of each event: put the most
damaging one first.

## 4. `mechanics`: present or absent, with evidence

The skeleton copies the plan, or infers presence from the events sent when there is no plan.
Replace each entry with what the code shows: `present`, and
`evidence` (the locations that prove it: the API call, the screen, the native target). Absent
with an empty `evidence` when a full search found nothing: write in `note` what you searched for.
The list of mechanics and their ids comes from the registry (`get_framework`, section mechanics).

When the code and the plan disagree, keep the code's truth here **and** add a divergence (§ 6).
The score still follows the plan, so the report must say which events the plan leaves out.

## 5. `foundations`

The rules are those of AREA 0.3.0's Foundations page (`spec/foundations.md`); below is what to
observe for each field. Each one is `true`, `false`, or `null` when not observed.

### Identity

- `identifies_from_auth`: the id passed to the analytics tool (`setUserId`, `identify`) comes from
  the authentication system, after it confirmed the sign-in (not from a form field, not before the
  session exists).
- `uses_email`: an email (or a hash of it) serves as the identifier.
- `links_previous_id`: when the id changes (anonymous to account), the old one is linked to the new
  one (an alias or the tool's own merge call), or the auth system keeps the same id on conversion.
  `null` when the app has no anonymous phase you could observe.
- `resets`: **every** call that resets the identity (`reset()`, `resetAnalyticsData()`,
  `setUserId(null)`): count them, read them all, and record each with its `trigger`.
  `sign_out` only when it runs on the sign-out *transition*. A reset on the "no session" *state* runs
  at every launch of a signed-out user: that is `launch`, and each launch becomes a new user.

### Common properties

One entry per common or user property the app sets on every event: `name`, `has_setter` (something
updates it whenever its state changes: a plan change, a trial ending, a renewal seen at next
launch) and `location`. A property the analytics tool documents as collected on its own (the app
version and the platform for some tools) counts: record it with `has_setter: true`, without
location, and say in a note of the diagnostic that the tool collects it. `null` only if you could not find where
properties are set at all.

### Consent

- `gate.present`: one gate, in the adapter, that every call goes through (events, screen views,
  identify, properties). A check repeated at call sites is not a gate.
- `gate.closed_by_default`: before any answer, the gate refuses.
- `gate.queues_before_consent`: calls made before consent are kept and sent later (they must be
  dropped).
- `bypasses`: every path that sends before consent: `direct_sdk_call` (the scan's `sdk_imports`
  are the candidates), `emits_at_init` (an SDK that collects on its own as soon as it starts,
  unless its automatic collection is turned off in its native config), `property_before_consent`,
  `third_party_sdk` (another SDK sending its own events).

Fill them even when the plan says consent is not required: the score only grades them when it is.

### Test data

- `environment_property`: `environment` is set on every event, or each environment sends to its
  own project.
- `detected_at_runtime`: the environment is read at runtime (the install source, the sandbox
  receipt) or set explicitly. `__DEV__` or a build-time variable alone is `false`: a TestFlight or
  internal-testing build is the same binary as the store one, and sends as production.
- `is_internal`: the team's devices are flagged from the install (a hidden setting, a dedicated
  build), not only when a team account signs in.

## 6. `divergences`

The plan or the owner says one thing, the code shows another. Never settle it silently: each one
is `{ topic, plan_says, code_shows, evidence }`. Look for:

- a mechanic the plan declares absent and the code has (or the reverse);
- `context.yaml` and the code: paid tiers declared but no `user_plan` anywhere, a trial declared but
  no `is_trial`, a platform declared that the code does not build;
- the core action or aha moment of the plan, and what the event that plays the role actually
  fires on;
- a closed list of the plan (`screen_name`, `feature_name`…) and the values the code sends;
- an event of the plan's `app_events` that the code never sends.

## Roles played but not declared

Without a legacy list, an event the app already sends for an AREA role (`workout_saved` for
`core_action_completed`) is scored as `missing`. Map by role, not by name: if an existing event
plays the role with the right meaning, it keeps its name. Do not touch `status` or `fills`: report
it under "Findings to review", and add a `document` item to the action plan that sends the owner to
the `area-plan` skill to list it in `.area/legacy.yaml`. An event that plays a role with the wrong
meaning is not a candidate: it is a gap.

## When the app has no event catalog

The checks read an event catalog the code generates. Without one:

1. Look for a generator first: a `package.json` script, or the `catalog` path of the plan. If it
   exists, run it.
2. Otherwise run `area-core catalog`. It writes `.area/catalog.json` from the code: it follows the
   SDK calls through the app's wrappers, and resolves each event name from a literal, a constant,
   a constant map or an enum. Read its summary:
   - **No tracking call found, or calls "not followed"**: the app sends through an SDK or a function
     area-core does not know. Find it in the code, then run again with `--sink <call>` (for example
     `--sink tracker.send`), as many as needed.
   - **Not resolved**: `extraction.unresolved` lists each call whose event name or properties the
     code does not fix, with its place. Read each one and add what it sends by hand.
   - **Untyped**: `extraction.untyped` lists the properties written as `string` because the code
     never shows their type. Correct the ones that are not strings.
3. Validate it: `npx area-core validate .area/catalog.json`.
4. Say in a note that the catalog was extracted by `area-core catalog`, at which commit, what was
   added by hand, and that it goes stale with the next change. The action plan gets a `document`
   item: keep it current with `area-core catalog --check` in CI, or generate it from typed event
   definitions.

If the plan names a catalog path that does not exist, pass `--catalog .area/catalog.json` to every
command, and record the divergence.
