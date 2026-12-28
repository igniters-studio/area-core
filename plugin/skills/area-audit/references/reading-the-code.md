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
- **Open files with the file tool, never `cat`**, and keep each search in a command of its own (the method
  rule in the skill says why).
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

A mechanic whose events are only defined in the catalog (the skeleton leaves it `null`, and its
note says so) is not present until a call site, or the code that executes it, proves it.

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
| Import, sync, restore, migration, server-side creation | `non_user: true`: it must not send the event |
| An outcome the app produces on its own (a run it detects) | a surface like another, without `non_user`, when AREA's three conditions hold: the user set the automation up, it has its own `core_action_type`, and it is sent when the user sees new results in the open app, once for all of them. Otherwise `non_user: true` |

An event with an empty `surfaces` array is scored as if every surface sent it. So for every event a
KPI reads, trace its surfaces; when you could not, say so in a note of the diagnostic ("surfaces not traced").

### Surfaces of the core events

- `app_opened`: the cold start and every return to the foreground (`AppState` going `active`),
  including opens from a notification, a link, a widget or a shortcut. Check that a start in the
  background sends nothing: when the app can be woken by the system (background modes in its config, a
  health data delivery, a silent push, a background task), an event sent as soon as the code runs is a
  `fires_on_non_user_path`. Check `entry_point` is set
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
| deep_links | the link listener **and** the initial URL at cold start; with Expo Router, the `+native-intent` file or the root layout. A `scheme` alone does not make the mechanic present (§ 4) |
| review_prompt | every call to the store review API |
| referral | every place that shares the app itself: its link or store page, an invitation, a referral link (share sheet, link copy, in-app share) |
| content_sharing | every share sheet call, link copy and in-app share of content; an export of the user's own data is not one |
| onboarding | the first and the last step, and every way out of it (skip, back, deep link into the app) |
| satisfaction_prompt, nps | the answer handler, not the display |

## 3. `semantic_issues`: wired, but wrong

An event that exists and fires can still measure the wrong thing. Check **every event the app sends**,
its own events included: an own event sent at the wrong moment misleads the owner as much as an AREA
one. One entry is enough to make an AREA event `wrong`: record what skews a figure the owner reads, and put a
rare case that skews nothing in a note of the diagnostic. One entry per problem, with its `kind`,
`location` and a `note` that says what happens:

| Kind | What it looks like |
| --- | --- |
| `fires_before_outcome` | sent before the `await` of the action, in an `onPress` before validation, on an optimistic update the server can reject, in a `finally` that also runs on failure; `permission_granted` sent when the dialog opens instead of from its answer; a satisfaction event sent when the question is shown instead of answered; an event that says something was shown, sent before the call that shows it, which can fail; a "started" event sent when a screen mounts, also for people who leave it without starting |
| `cancel_on_dismiss` | a "cancelled" event sent from a sheet's or modal's dismiss handler: closing a screen is not cancelling the action. A cancel comes from the dedicated callback that says the user cancelled; without one, send nothing rather than a false cancel |
| `fires_on_non_user_path` | a sync, restore, import, migration or background task goes through the same code and sends the event: the KPI counts actions nobody made. An automatic outcome sent from the background, at each opening, or when nothing is new falls here too, and so does an `app_opened` sent when the system starts the app in the background |
| `duplicate` | two paths send the event for one action (the screen and the service both track; a listener registered twice; a React effect that runs twice); an effect that sends each time a screen mounts, when the user can come back to that screen |
| `wrong_property_value` | a value outside AREA's closed list or the plan's, a value hard-coded where it should vary (`entry_point: 'icon'` always), `is_first_launch` true after an update, a counter or free text sent as a property |
| `other` | anything else that makes the event lie; say what in `note` |

### Events sent when a screen shows

List every event sent from an effect or a screen's life cycle (`useEffect`, `useFocusEffect`, a
"mounted" callback) rather than from the handler of an action. Count them, then answer three questions
for each:

1. **How many times can it go out for one action?** Follow the navigation: can the user come back to the
   screen (back button, a step reopened, a sheet closed, a sign-out)? Each mount sends again, unless
   something kept beyond the component prevents it. A `useRef` does not: it dies with the screen.
2. **Who passes through this screen without doing what the event says?** A welcome screen also shows to
   a user who taps "Sign in": `onboarding_started` then counts people who start no onboarding.
3. **Is it sent once the thing has happened?** An event sent on the line before the call that shows an
   offer goes out even when the offer cannot load.

A wrong answer is an issue: `duplicate` for the first, `fires_before_outcome` for the two others. An
event whose name says a screen is displayed, sent once per display, is right.

A non-user path that **emits** is both a surface with `non_user: true, emits: true` and a
`fires_on_non_user_path` issue. The score reads the first issue of each event: put the most
damaging one first. When the event goes out at the right moment and only one property lies, name it in
`property`: only the KPIs that read this property become partial. `aha_moment_reached` may go out more
than once, since the KPIs read the first one only: a repeated one is not a `duplicate`.

## 4. `mechanics`: present or absent, with evidence

The skeleton copies the plan. Without one, it sets `present: true` where a call proves the mechanic
(a permission asked, a notification handled, a store review asked), and `null` everywhere else.
Replace each entry with what the code shows: `present`, and
`evidence` (the locations that prove it: the API call, the screen, the native target). Absent
with an empty `evidence` when a full search found nothing: write in `note` what you searched for.
A mechanic whose code is there but turned off by a flag in the released app is absent for now: `present: false`,
its events `sent: false`, and a `note` that names the flag. A review requested only from a button is a
`review_prompt` that is present, with its event wrong.
Leave `null` a mechanic you did not search for: the score then says it is not known, instead of
absent. A `scheme` in the app's config does not prove `deep_links`: Expo Router requires one. Look for a
link given out outside the app that opens it (associated domains, web intent filters, links in its site
or its emails). When a full search finds only the scheme, `present: false`, with a `note` that says so
and asks the owner whether they give out such links. Search for `referral` in every audit: AREA expects
every app to let users share it, so `present: false` costs the app a point (`invite_shared` is
`missing`), and `null` hides it. `consent` means that regulation requires consent, which no code shows:
without a plan that says so, leave it `null` unless the app has a gate, and ask the owner.
The list of mechanics and their ids comes from the registry (`get_framework`, section mechanics).

When the code and the plan disagree, keep the code's truth here **and** add a divergence (§ 6).
The score still follows the plan, so the report must say which events the plan leaves out.

## 5. `foundations`

The rules are those of AREA 0.5.0's Foundations page (`spec/foundations.md`); below is what to
observe for each field. Each one is `true`, `false`, or `null` when not observed.

### Identity

- `accounts`: `false` when the app has no accounts at all, not even optional ones. The analytics tool's
  anonymous id is then the right one: `identifies_from_auth` and `links_previous_id` stay `null`, and
  AREA does not penalize the app. Its KPIs count installs, and the report says so. `true` otherwise.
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
  at every launch of a signed-out user: that is `launch`, and each launch becomes a new user. The reset
  that follows an account deletion is `other`, and it is right; a second one for the same deletion is a
  flaw.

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

- `environment_property`: every event says which environment it comes from, or each environment sends
  to its own project. A property under another name (`app_env`) counts here, and `environment` is still
  missing from the common properties: the KPIs filter on AREA's name.
- `separate_projects`: `true` when each environment sends to its own project (a key or a config file per
  environment). AREA then does not expect the `environment` property. A development project next to one
  that receives both the test builds and the store build is `false`.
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
- a decision written in the project's own docs (see "Before starting" in the skill) and AREA, or the
  code: `plan_says` quotes the decision with its place (`docs/analytics.md:42`), `code_shows` says what
  AREA expects or what the code does instead;
- a closed list of the plan (`screen_name`, `feature_name`…) and the values the code sends;
- an event of the plan's `app_events` that the code never sends.

## Mapping the existing events

An event the app already sends for an AREA role (`workout_saved` for `core_action_completed`) is
scored as `missing` until a legacy list says which role it plays. The audit proposes that list in
`.area/legacy.draft.yaml` (step 3 of the skill); the owner validates it through the `area-plan`
skill, which turns it into `.area/legacy.yaml`. The audit never renames an event, and never writes
`.area/legacy.yaml`.

### When

| The app | What to do |
| --- | --- |
| sends no event yet | No draft |
| sends events, no `.area/legacy.yaml` | Write the draft, or rewrite the one an earlier audit left |
| has `.area/legacy.yaml` | No draft: the list is closed. An event that plays a role but is not listed is reported under "Findings to review", with a `document` item for the owner: after `adopted_at`, the list takes no new event |
| has `.area/legacy.yaml` with an `area_version` before 0.5.0, and own events `check names` refuses | No draft. A `document` item: AREA lets that list add once, with `own: true`, the own events the app sent before `adopted_at`. `area-plan` does it with the owner |

### Method

1. **Start from the events sent.** Every event of the inventory with `sent: true` whose status is
   not `area`: `error` and `app_defined` events can both play an AREA role. An event defined but
   never sent is not mapped.
2. **Map by role, never by name resemblance.** For each AREA event the app is expected to send
   (the core events, the events of each present mechanic), read its `when` (`get_entry`) and name
   the outcome in words: "the app comes to the foreground", "a run is saved", "a permission is
   granted". Then find, in the code you read in step 2, the app event that fires on that outcome.
   `session_began` can play `app_opened`; `plan_started` is not `onboarding_started` because the
   names look alike.
3. **One core action.** AREA 0.5.0 has one core action per app. It can have several types if they
   bring the same value: they go in one event, told apart by `core_action_type`. Test each
   candidate: does a user who only does this action come back for the app's value? If not, it is a
   step toward the aha moment, or a feature (`feature_used`). An action done once or rarely (adding
   an item at setup, completing a profile) is not a core action. At most one app event fills
   `core_action_completed`; map the others to their real role, or leave them as the app's own
   events.
4. **One app event per AREA event.** AREA's validator refuses a second event for the same AREA
   event ("already filled by"). When two events play one role, map the one that covers it best,
   and say in a note which part of the role the other leaves uncovered. An event whose **name** says
   only a part of the role (`health_access_granted` for `permission_granted`) gets no `as` when the app
   has, or will have, other cases to send: photos would go out under a health name. Keep it as an own
   event, and add an item that sends the AREA event for every case, this one included.
5. **Properties, then values.** Map each app property whose name differs from AREA's
   (`origin: entry_point`), and its values when they differ too
   (`values: { push: notification }`). Each AREA value belongs to the property's closed list. An
   app property that already has the AREA name is not listed. A required AREA property the event
   does not send is not invented: a legacy event that fills `core_action_completed` without
   `core_action_type` is accepted, scores `incomplete`, and `area-fix` adds the property to it
   without renaming the event.
6. **A wrong meaning gets no `as`.** An event that plays the role but fires before the outcome,
   on a tap, on display rather than answer, or on a non-user path would carry its error into every
   KPI. Record the issue in `semantic_issues`, and add a `fix` item to the action plan: the app sends
   the AREA event on the right outcome. The old event may stay next to it, as an own event (7). Only an
   event that carries an **AREA name** with another meaning changes name.
7. **The app's own events.** What is left fills no AREA event. When `check names` refuses its name
   **or one of its properties** (a boolean without `is_` or `has_`), it enters the draft as
   `<event>: { own: true }`, with nothing else: it keeps its name and its properties. One that passes
   needs no line. Read `when` once more before writing `own`: an event that plays an AREA role goes in
   with `as`, even under a name that does not look like it. Marked `own`, it would count in no KPI.
8. **Write the reasons as YAML comments.** Above each `as` entry: the outcome it signals, where it
   fires (`file:line`), and for the core action, the answer to the test. Above each `own` entry: what
   it signals, and why no AREA event has that role. The compliant own events, which need no line, go in
   a comment at the end. AREA's validator refuses any key it does not know, so a reason is never a key.
9. **Check it.** `npx area-core validate .area/legacy.draft.yaml` runs AREA's validator: fix every
   error. An event that already has its AREA name takes no entry, even for a property sent under
   another name: AREA refuses it, and that property is a gap for `area-fix`. Then `score` projects
   the draft.

### Template

```yaml
# .area/legacy.draft.yaml: proposed by the area-audit skill. Not the app's list until the owner
# validates it with the area-plan skill, which writes .area/legacy.yaml and deletes this file.
area_version: 0.5.0
adopted_at: 2026-12-04            # the day of the proposal; area-plan sets the adoption date
events:
  # The app comes to the foreground: cold start and AppState 'active', src/app/_layout.tsx:18.
  session_began:
    as: app_opened
    properties:
      first_run: is_first_launch
      origin:                     # different values: the AREA property and the value mapping
        as: entry_point
        values: { push: notification, home_icon: icon }
  # The core action: saving a run. A user who only saves runs comes back for what the app gives
  # (their training log). Sent after the insert succeeds, src/features/workouts/save.ts:42.
  # It sends no core_action_type: the score says incomplete, area-fix adds it.
  workout_saved:
    as: core_action_completed
  # A goal is set, once, at setup: not the core action, and no AREA event. src/features/goals.ts:20.
  goal_set:
    own: true
  # Shows the share menu, before anything is shared (src/features/share.ts:12): a wrong meaning for
  # content_shared. The action plan sends content_shared when the share starts.
  plan_share_menu:
    own: true
# No line needed: paywall_shown, the app's own event, follows AREA's names.
```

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
