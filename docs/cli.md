# The command line

🇬🇧 English · 🇫🇷 [Lire en français](fr/cli.md)

`area-core` checks an app's tracking against the AREA Framework, without an LLM: the same input always gives the same output. Each version checks against one version of AREA, and `area-core --version` names both.

```bash
npx area-core <command> [options]
```

These commands need the package in the app: [install it with your package manager](getting-started.md#1-install), then use its form of `npx area-core`. Without it, `npx area-core` looks on npm for a package named `area-core`, which is not ours, and answers 404. To run it once without installing: `npx --yes @igniters/area-core@0.9.1 <command>`.

The examples below run on Runlog, the fictional app of the test fixture ([`test/fixtures/runlog`](../test/fixtures/runlog)).

## Common options

| Option | Meaning |
| --- | --- |
| `--root <dir>` | The app's repo. Default: the current folder. The `.area/` files are read from there. |
| `--catalog <file>` | The event catalog, from the current folder. Default: the plan's `catalog`, read from the root, else `.area/catalog.json`. |
| `--json` | Machine-readable output, on stdout. |
| `-h`, `--help` / `-v`, `--version` | Help; version of area-core and of AREA. |

Paths you give on the command line (`--catalog`, `--inventory`, `--legacy`, `--out`, the files of `validate`) are read from the current folder, like any command line.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | No check found an error. Warnings (`!`) and items to review (`?`) do not fail. |
| `1` | A check found an error (`✘`). This is a result, not a crash. |
| `2` | The command cannot run: bad usage, no catalog, an unreadable file. |

## `catalog`

```bash
npx area-core catalog                         # writes .area/catalog.json
npx area-core catalog --out docs/catalog.json
npx area-core catalog --sink tracker.send     # an SDK or a function area-core does not know
npx area-core catalog --check                 # in CI: fails when the catalog no longer matches the code
```

Extracts the event catalog from the code, for an app that has no generator of its own. It reads the code without running it, and without an LLM:

- **The calls of an analytics SDK:** Firebase, Mixpanel, Amplitude, PostHog and Segment, in their React Native and web packages.
- **The app's own functions:** a function that passes its parameter as the event name to such a call is followed in turn. This goes through imports, re-exports, the aliases of `tsconfig.json` and of the configs it extends, objects and classes, and from a property typed by an interface (`this.provider.track`) to every class that implements it.
- **The event names:** a literal, a constant, the member of a constant map (`EVENTS.shoe_added`), an enum member, or a template made of those. A name computed at run time is never guessed: it is listed with its place.
- **The properties:** the keys of the object sent with the name, their type, and the values the code fixes (literals, constants, a union of literal types). A property is required when every call sends it.

`--sink <call>` names a call that sends an event, with the name first and the properties second. Repeat it for each one. The catalog records them, and `--check` reuses them when you give none.

The summary counts, for each SDK, the calls found, resolved and not resolved. It also counts the wrappers followed (the app's functions that call the SDK), the events, and the calls that look like tracking but were not followed. These lines name no event and no file, so they can be shared as they are. The places to look at come after them.

Beside the events, the catalog gets an `extraction` record ([files.md](files.md#the-event-catalog)):
- where each event is sent from;
- the events whose every call sits in a function no code calls;
- the properties whose type the code never shows, and those sent with different types;
- what could not be resolved.

`scan --inventory` copies the first two into the inventory, as hints for the audit.

`--check` compares the events with the catalog on disk, and writes nothing. It exits with `1` when they differ, and lists the events added, removed and changed.

## `check`

```bash
npx area-core check                  # names, plan and legacy-closure
npx area-core check names
npx area-core check plan
npx area-core check legacy-closure
```

Every finding has a severity, the check that found it, a stable code (in `--json`) and a message that says what to do.

`--plan-optional` is for a repo that has no `.area/plan.yaml` on purpose, such as a template the apps are created from: it drops the `no_plan` warning, and only it. When the plan exists, it changes nothing. Pass it where the repo is checked, never in a script an app inherits: an app without a plan must keep the warning.

```bash
npx area-core check --plan-optional --catalog docs/analytics/event-catalog.json
```

While the app has no `.area/legacy.yaml`, `check` also reads the proposed list `.area/legacy.draft.yaml` with AREA's validator. Each mistake in it is a warning (`invalid_legacy_draft`), never an error: a draft is a proposal. So is a mapping the app could not follow: `proposed_filled_twice` (it fills an AREA event the app already sends, or one event twice) and `proposed_legacy_not_sent` (an entry names an event the catalog lacks). It changes no status, and `check legacy-closure` does not read it. `area-core validate .area/legacy.draft.yaml` checks it alone, with the same validator.

### `check names`

Gives each event of the catalog its status, then checks the names:

```
$ npx area-core check names
AREA 0.5.0 · .area/catalog.json: 10 events (7 area, 1 legacy, 1 app_defined, 1 error)

✘ [names] paywall_shown: boolean "premium" does not start with is_ or has_
✘ [names] "ShareTapped" does not match ^[a-z][a-z0-9_]*$ (lowercase snake_case). If the app already sent it when it adopted AREA, list it in .area/legacy.yaml: "as: <AREA event>" when it fills one, "own: true" when it fills none. If it is new, rename it.
✘ [names] "ShareTapped" does not end with an object then a verb of the vocabulary (started, completed, …). If the app already sent it when it adopted AREA, list it in .area/legacy.yaml: "as: <AREA event>" when it fills one, "own: true" when it fills none. If it is new, rename it.

3 error(s), 0 warning(s), 0 to review
```

When several names break the same vocabulary rule, the message is said once, with the names below it. `--json` keeps one finding per name.

| Status | Meaning |
| --- | --- |
| `area` | An event AREA defines. |
| `legacy` | Listed in `.area/legacy.yaml`. It keeps its name and its properties, whose names are not checked. With `as`, it counts as the AREA event it fills. With `own: true`, it is the app's own and fills none. |
| `app_defined` | The app's own event, named by AREA's rules. |
| `error` | The app's own event, not in the legacy list, whose name breaks a rule. |

**An error on an event the app already sent does not ask for a rename.** List the event in `.area/legacy.yaml`: with `as` when it plays an AREA role, with `own: true` when it plays none ([files.md](files.md#legacyyaml)). The same goes for an event whose name follows the rules and one of whose properties does not. An event added after adoption follows AREA's names.

What it checks:

- **Event names:** the pattern and the length; the object then verb grammar, with a verb from AREA's vocabulary; the names and prefixes the analytics tools reserve (`screen_view`, `firebase_…`).
- **Properties:** the names, `is_` or `has_` before a boolean, the length of values, 25 properties at most per event.
- **Duplicates:** an event listed twice.
- **Legacy events:** an AREA event sent next to the legacy event that fills it (the legacy event replaces it), and a legacy event the catalog no longer has.

### `check plan`

Checks the catalog against the plan and AREA's registry:

```
$ npx area-core check plan
✘ [plan] satisfaction_prompt_answered is not sent: required by the satisfaction_prompt mechanic
✘ [plan] invite_shared is not sent: required by the referral mechanic
✘ [plan] permission_denied: required property permission_type is missing
✘ [plan] notification_opened: notification_type sends "weekly_digest", outside AREA's list (reminder, re_engagement, …)
! [plan] ShareTapped is the app's own event, and the plan writes no question it answers
```

| Code | Severity | When |
| --- | --- | --- |
| `event_missing` | error | A core event, or an event of a mechanic the plan declares present, is not in the catalog. An event with a condition can be skipped in the plan with its reason. |
| `required_property_missing` | error | An AREA event, or the legacy event that fills it, lacks a required property. |
| `property_type` | error | A property's type differs from AREA's. |
| `value_outside_closed_list` | error | A value is outside AREA's closed list, after the legacy value mapping. |
| `unknown_mechanic`, `invalid_skip` | error | The plan names a mechanic AREA does not have, or skips an event that has no condition. |
| `property_optional_in_code` | warning | AREA requires the property, the code makes it optional. |
| `closed_list_open_in_code` | warning | The code accepts any value where AREA or the plan closes the list. |
| `closed_list_undocumented`, `closed_list_differs` | warning | An app-defined list (`feature_name`, `screen_name`…) is missing from the plan, or differs from the code's. |
| `mechanic_undeclared` | warning | The plan does not say whether the app has a mechanic. |
| `mechanic_absent_but_sent` | warning | The plan says a mechanic is absent, but one of its events is sent. This is the only finding of that event: its properties and values are not judged as well. |
| `invalid_followed` | error | The plan writes `followed: false` on a mechanic other than `features`. |
| `mechanic_unfollowed_but_sent` | warning | The plan says the owner does not follow the app's features, but `feature_used` is sent. |
| `app_sharing_absent` | warning | The plan says the app does not let users share it. AREA expects it of every app, so `invite_shared` counts as missing in the score. |
| `app_event_undocumented`, `app_event_not_sent` | warning | An app event has no question in the plan, or the plan lists an event the catalog lacks. |
| `area_version_differs`, `no_plan` | warning | The plan follows another version of AREA, or there is no plan (`--plan-optional` drops `no_plan`). |

### `check legacy-closure`

Proves from git that the legacy list stayed closed since `adopted_at`:

```
$ npx area-core check legacy-closure
.area/legacy.yaml, compared with c5b4da5e1662 (2026-10-30)
? [legacy_closure] run_shared was added after 2026-11-01. AREA allows an addition after adopted_at only as the old name of an entry it renamed; it does not publish its renames as data yet, so check this one by hand.

0 error(s), 0 warning(s), 1 to review
```

- **The reference:** the list as committed on or before `adopted_at`. It is the first committed version that sets `adopted_at`, so changing the date later does not move it.
- **Errors:**
  - a change of `area_version` or `adopted_at`;
  - a list that closed without being committed;
  - a shallow clone, or a folder outside git. The history is missing, so the check fails rather than pass silently.
  - an own event (`own: true`) added after `adopted_at`, in a list closed under AREA 0.5.0 or later: a new event follows AREA's names.
- **To review (`?`):**
  - an added event, property or value, or a changed mapping. AREA allows these only for its own renames, and it does not publish renames as data yet: a person decides;
  - the own events added to a list closed before AREA 0.5.0, which could not hold them. AREA allows it once, for events the app already sent before `adopted_at`. They are named together, and `adopted_at` does not change. Those added in a later commit are named one by one.
- **Warnings:** a removed event, property or value.

Without `.area/legacy.yaml`, there is nothing to check. Before `adopted_at`, the list is still open, so no finding.

### The versions

The full `check`, and `score`, compare three versions of area-core: the command line that runs, the area-core plugin installed for the app in Claude Code (for the user, or for this project), and the exact devDependency `@igniters/area-core` of the app's `package.json`. When they differ, one warning names them and says how to align them. Here, a command line run with `npx --yes` in an app that pins another version:

```
! [version] area-core versions differ for this app: this command line is 0.4.0, package.json pins @igniters/area-core 0.3.0. The plugin's skills follow their own version and run the app's command line: align them, run the version the app pins.
```

When the plugin differs, the warning names its version too, and the two ways to align: pin the devDependency on the plugin's version, or update the plugin (`claude plugin update area-core@area-core`, which installs the latest version) then pin the devDependency on the version it installs. The warning counts a plugin even when it is disabled in Claude Code: its version then does not matter. It is a warning (code `versions_differ`), never an error. In CI, no plugin is installed and the command line is the app's devDependency: nothing differs. The Stop hook does not compare: it runs the plugin's own pinned version.

## `score`

```bash
npx area-core score
npx area-core score --inventory .area/audit/inventory.json --out .area/audit/diagnostic.json
```

`score` computes the deterministic part of the diagnostic and prints it:

```
$ npx area-core score --inventory .area/audit/inventory.json
AREA 0.5.0 score · basis: inventory

Indicative score: it starts from the audit's inventory, which a coding agent wrote (model: example-model-1).
area-core computes the verdicts without a model; what the agent read in the code decides them.

Minimum Viable Tracking: 4/10 expected events correct (2 missing, 1 incomplete, 1 with a coverage gap, 2 wrong)

Activation  activation_rate        partial         (0 measurable, 4 partial, 0 not measurable, 1 n/a)
Retention   core_retention         partial         (0 measurable, 4 partial, 0 not measurable, 0 n/a)
Engagement  core_usage_rate        partial         (0 measurable, 3 partial, 0 not measurable, 2 n/a)
Advocacy    recommendation_rate    not measurable  (0 measurable, 0 partial, 3 not measurable, 9 n/a)

Foundations: identity met · common properties incomplete · consent met · test data incomplete

Events to fix:
  core_action_completed (as workout_saved): coverage gap, not sent from 1 of 2 surfaces: src/widgets/quick-log.tsx
  permission_granted: wrong, fires before outcome at src/features/permissions/request.ts:10: …
  permission_denied: incomplete, required properties missing: permission_type
  …
```

| Option | Meaning |
| --- | --- |
| `--inventory <file>` | An audit's inventory: adds the Foundations, the surfaces and the semantics, and makes the score indicative, with the model of the agent that wrote it. Without it, they are listed as `unchecked`, and the score is deterministic. When the app has an audit, `score` then says that its total can differ from the report's, and prints the command that reads the audit's. |
| `--legacy <file>` | A proposed legacy list to project the score with. Default: `.area/legacy.draft.yaml`, while `.area/legacy.yaml` does not exist. |
| `--out <file>` | Writes the diagnostic as JSON, valid against [`schemas/diagnostic.schema.json`](../schemas/diagnostic.schema.json). |

Next to the total, Minimum Viable Tracking says what the other events are: missing (nothing is sent), incomplete (a required property is missing), coverage gap (not sent from every place the action happens) or wrong (sent at the wrong moment, or with a wrong value). The verdicts do not change: an incomplete event is not counted as correct.

`score` always exits `0`: a low score is a result. The rules behind every verdict are in [scoring.md](scoring.md).

### The projection

The `area-audit` skill proposes a mapping of the events the app already sends in `.area/legacy.draft.yaml`. While the app has no validated `.area/legacy.yaml`, `score` reads that draft by itself, scores a second time with it, and prints what it would change. Here on the fixture [`test/fixtures/legacy-app`](../test/fixtures/legacy-app), after `area-core catalog`, with a draft that maps `shoe_added` to `core_action_completed`:

```
$ npx area-core score
AREA 0.5.0 score · basis: catalog · unchecked: plan, mechanics, foundations, surfaces, semantics

Minimum Viable Tracking: 1/4 expected events correct (2 missing, 1 incomplete)

Activation  activation_rate        not measurable  (0 measurable, 0 partial, 2 not measurable, 3 n/a)
Retention   core_retention         not measurable  (0 measurable, 2 partial, 2 not measurable, 0 n/a)
Engagement  core_usage_rate        not measurable  (0 measurable, 0 partial, 4 not measurable, 1 n/a)
Advocacy    recommendation_rate    not measurable  (0 measurable, 0 partial, 1 not measurable, 11 n/a)
…

With .area/legacy.draft.yaml, not yet validated:
  Minimum Viable Tracking: 1/4 → 1/4
  Retention: not measurable → partial
  Engagement: not measurable → partial
  3 other KPI(s) change: core_action_frequency not measurable → partial; power_user_ratio not measurable → partial; screen_reach_rate not measurable → partial
  Still missing: aha_moment_reached
```

The verdicts at the top are today's: the draft is not the app's list until its owner validates it. Below, the score it would give. Here, Retention and Engagement go from not measurable to partial. Minimum Viable Tracking does not move: `shoe_added` sends no `core_action_type`, so `core_action_completed` would be `incomplete`. `Still missing` lists the expected AREA events that no event of the app fills, even with the mapping: what the app really lacks.

`--legacy <file>` projects another list, even next to a validated one. A draft that AREA's validator refuses gives a warning (`invalid_legacy_draft`) and no projection; a `--legacy` file that does not exist is an error. The mapping warnings of a `--legacy` list are the same `proposed_*` ones, said "projected", and none that the app's own list already gives.

In the diagnostic (`--out`, `--json`), the projection is the `projection` block: `legacy` (the list projected), `score` (Minimum Viable Tracking and each pillar's verdict with it), `kpis` (only the KPIs whose verdict changes, each with `verdict` today and `projected`), and `missing` (the expected AREA events still missing with it). Two other blocks come with or without a draft:

- `catalog_events`: every event of the catalog with its `status` (`area`, `legacy`, `proposed`, `app_defined` or `error`), the AREA event it `fills` or would fill, and `unreferenced` when it is sent only from code nothing calls;
- `extraction`, when `area-core catalog` wrote the catalog: the tool, and how many calls it could not resolve, events it found only in code nothing calls, and properties with no visible type.

## `validate`

```bash
npx area-core validate .area/plan.yaml .area/context.yaml .area/audit/diagnostic.json
npx area-core validate legacy                     # .area/legacy.yaml, with AREA's own validator
npx area-core validate my-file.json --schema inventory
```

The schema is found from the file name: `plan`, `context`, `inventory`, `diagnostic`, `catalog`, and also `event-catalog.json`. Use `--schema` for other names. A file named `legacy.yaml` goes through AREA's own validator, so area-core never re-implements AREA's format.

## `scan`

```bash
npx area-core scan
npx area-core scan --inventory .area/audit/inventory.json [--force]
npx area-core scan --changed
```

`scan` reads the code without interpreting it. It reports:

- the stack: Expo or React Native, Expo Router or React Navigation, the analytics SDKs installed;
- the screens Expo Router declares, with their routes;
- analytics SDK imports outside the adapter. The adapter is any folder named `analytics`, or the paths the plan sets in `adapter`. Every event should go through one place;
- screen views sent by hand: `screen_view` is reserved by the analytics tools, and AREA's `screen_viewed` is sent from the navigation, in one place;
- the mechanics a call proves: a permission asked, a notification handled, a store review asked, with the file and line.

`--inventory <file>` writes the skeleton of an inventory: the events with their status, the screens, and the mechanics from the plan or proved by a call. A mechanic that neither shows is `null`. Fields that need someone to read the code (`sent`, surfaces, semantics, Foundations) stay empty or `null`, for the `area-audit` skill to fill. Add `--force` to overwrite an existing file.

`--changed` lists the screens of the uncommitted change that add an interaction (`onPress`, a link, a navigation) and contain no tracking call. With `--hook`, it speaks the protocol of a Claude Code Stop hook: a warning at most, never a failure, silent when the plugin option `analytics_guard` is `false`.

## `report`

```bash
npx area-core report                         # .area/audit/diagnostic.json → .area/audit/report.html
npx area-core report --lang fr
npx area-core report --diagnostic other/diagnostic.json --out other/report.html
```

Renders a diagnostic as one self-contained HTML page, to open from disk in any browser, and prints the action plan with its numbers:

```
$ npx area-core report
Action plan, 5 item(s):
  A1  Detect the environment at runtime
  A2  Send workout_saved from the quick-log widget
  A3  Map ShareTapped to invite_shared
  A4  Send satisfaction_prompt_answered
  A5  Send the permission events from the system's answer
To apply one, in Claude Code: "Fix A1 of the audit" (the area-fix skill).
```

- **First, the score and what to do:** the summary; Minimum Viable Tracking with its breakdown and what each part means; the pillars with their reference KPI, verdict and volume; what was not checked; the action plan, one numbered line per item, its problem, fix, code and prompt folded; the owner's questions, each with the items that would unlock it.
- **Then the details, folded:** the events to fix; the KPIs not fully measurable; the Foundations; your events against AREA; the app's own events; the findings; the audit's notes; the divergences of the inventory.
- **The numbers of the action plan:** `A1`, `A2`…, those of the diagnostic. The `area-fix` skill takes them: "Fix A4 of the audit". A diagnostic written before 0.8.0 may have other ids: its items are then numbered in the order of the plan.
- **Your events against AREA:** every event of the catalog, grouped by status (AREA, mapped, proposed, the app's own, to rename or map), with the AREA event it fills. It ends with "Still missing": the expected AREA events no event of the app fills, with the proposed mapping when there is one.
- **With a projection that changes a verdict:** a banner says the mapping is a proposal the owner validates. The pillar cards show each verdict "today → with the proposed mapping", Minimum Viable Tracking gets a line with the mapping, and the table of KPIs gets a column for it. When the mapping changes no verdict, one line says so and nothing is shown twice.
- **With an extracted catalog:** a banner says `area-core catalog` wrote it, and counts what it could not read.
- **With an inventory:** a banner says the score is indicative (« Score indicatif » in French) and names the agent's model, also given in the header line. A diagnostic written before 0.7.0 is indicative too, its model "not named". Without an inventory, the page has neither.
- **How it is built:** inline CSS, light and dark, no script, no external resource. Every text of the diagnostic is escaped.
- **Its inputs:** the diagnostic is validated against its schema first. The inventory (`--inventory`, default `.area/audit/inventory.json` when it exists) gives the divergences and the app's name.
- **The language:** `--lang` sets the language of the page, `en` or `fr`: its labels, and every reason and finding area-core writes. Without it, the page keeps the language of the one it replaces, so rendering an audit again does not change its language. A first page is in English. The texts of others (the audit, the owner, AREA's validator) are shown as written.

The page is never edited by hand: change the diagnostic and render it again.

## `mcp`

```bash
npx area-core mcp
```

Starts the read-only MCP server on stdio. See [mcp.md](mcp.md).

## In CI

`check` fails the build on an error. `check legacy-closure` needs the whole git history:

```yaml
# .github/workflows/tracking.yml
name: Tracking
on: pull_request
jobs:
  area:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0 # check legacy-closure reads the history of .area/legacy.yaml
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm ci
      - run: npx area-core catalog --check # when the app commits a catalog extracted by area-core
      - run: npx area-core check
      - run: npx area-core score
```

Regenerate the event catalog before `check` if the CI does not commit it, so the check reads the code of the PR.

## As a library

The same checks run on data you already loaded:

```ts
import { checkNames, checkPlan, mapCatalog, score } from '@igniters/area-core';

const named = checkNames(catalog, legacy);
const mapping = mapCatalog(catalog, legacy);
const findings = [...named.findings, ...mapping.findings, ...checkPlan(mapping, named.events, plan)];
const diagnostic = score({ mapping, named: named.events, plan, findings });
```

The types of every file are exported too (`Plan`, `Catalog`, `Inventory`, `Diagnostic`…).
