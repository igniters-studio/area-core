# Changelog

Every version of area-core, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
the versions follow [Semantic Versioning](https://semver.org/). The release workflow publishes the section of a
version as the notes of its GitHub release, and publishes no version that has no section here.

## [Unreleased]

## [0.9.2] - 2026-12-28

This version follows AREA 0.5.0. No verdict changes, and the command line does the same.

### Fixed

- **Fewer commands refused during an audit.** In Claude Code's auto mode, a tool that rewrites shell commands to save
  tokens, such as rtk, can get them refused, and the audit could end without having read some of the app's documents.
  The three skills now read files with the agent's file tool, keep each search in a command of its own, and run a
  command refused for this reason once more. The getting started guide explains the message, and how to avoid it.

## [0.9.1] - 2026-12-28

This version follows AREA 0.5.0. No verdict changes.

### Added

- **The time and the tokens an audit takes are said before it starts.** The README, the getting started guide, the
  skills page and `area-audit` itself give what was measured: 10 to 20 minutes and 6 to 9 million tokens on an app of
  about 340 code files, about 90% of them read again from the cache. The command line uses no tokens.

### Fixed

- **The version of an aha moment the app already sends.** When the app sends `aha_moment_reached` without
  `aha_version`, what it sends today is `v1`, and a definition the owner chooses instead is `v2`, with `v1` in the
  plan's history. `area-plan` could give the new definition `v1`, the version `area-audit` suggested for the old one:
  both would have shared a curve.
- **A notification or a store review found in the code is no longer lost by `scan --inventory`** when the app also has
  one of AREA's events for it: the skeleton now says the mechanic is present, with where the call is.
- **A proposed mapping that changes no verdict no longer shows each verdict twice**, in the page or in `score`: one
  line says so.
- **`area-fix`'s example of the environment** keeps the last known answer when the store cannot be read. A real
  customer could be counted as a tester.
- **`area-audit` says what to do** when nobody has said whether consent is required, when a mechanic is turned off by a
  flag, when a review is only asked for from a button, and in which language to write the notes of the inventory.
- **`area-plan` says what to do** when the owner does not know yet whether consent is required, when they remove an
  existing event, when the app sets an automation by default, and how to present many events in one session. The
  proposal now shows the app, its business model, the objectives, the questions and the closed lists, which the owner
  validates too.
- **`area-plan` reports the score of the audit** when there is one. Without its inventory, `score` could count as
  correct an event the audit had found wrong.

## [0.9.0] - 2026-12-27

This version follows AREA 0.5.0. Every rule was compared with AREA's, and some verdicts change: run `score` again.

### Added

- **An app without accounts is no longer penalized**, as AREA asks. The inventory says it with `accounts: false`: the
  identity is judged without them, and each KPI says that it counts installs.
- **One project per environment is recognized** (`separate_projects` in the inventory): the `environment` property is
  then not expected.
- **An issue can name the property at fault** (`property` in `semantic_issues`).

An inventory written before stays valid.

### Fixed

- **A wrong value makes partial only the KPIs that need the property.** An `entry_point` outside the closed list made
  partial every KPI that reads `app_opened`.
- **A surface that does not send the event always makes its KPIs partial.** When the event also lacked a required
  property, the missing surface was hidden, and the KPIs stayed measurable.
- **A repeated `aha_moment_reached` is no longer wrong**: the KPIs read the first one only.
- **Consent given by a user who is already signed in** now identifies them, in the adapter examples. They stayed
  anonymous until their next sign-in. If you copied `onConsentGranted` into your app, copy it again.
- **The return from a sign-in page is no longer sent as `deep_link_opened`** by the incoming links example.
- **An app used once a week reads its retention by window** (week 1, week 4, month 3) in the plan template, not day by
  day.
- **The `app_opened` example no longer counts a start by the system as an opening.** A silent push, a background task or
  a health data delivery starts the app with nobody in front of it. The example sent `app_opened` then, and could use up
  `is_first_launch`. It now waits for the first `active` state. If you copied it into your app, copy it again. A test runs
  the example as written.
- **A URL scheme alone no longer makes the audit expect `deep_link_opened`.** Expo Router requires a scheme, so every app
  that uses it was asked for the event. The incoming links mechanic now needs a link given out outside the app.
- **The audit finds events sent each time a screen shows**, such as an `onboarding_started` that also counts a user who
  signs in, and checks the moment of the app's own events too.
- **The audit reads the decisions written in the project's docs** about its tracking, and cites them.
- **`area-core report` keeps the language of the page it replaces.** Without `--lang`, it turned a French report into an
  English one.
- **`area-core score` says when an audit exists** and why its total can differ from the report's. The guide explains it,
  and gives the command that prints the audit's score.
- **Clearer instructions for the audit**: an event whose name says only a part of a role, a property sent under another
  name, the reset that follows an account deletion, a rare defect, and what Mixpanel adds by itself in JavaScript mode.

### Changed

- **The getting started guide opens on where to start.** A table sends each reader to one path, followed from top to
  bottom: an app that already sends events, or an app with no tracking yet. What explains rather than guides moves to the
  end. `skills.md` no longer gives one order for both: the audit comes first when the app already tracks.
- **One install line per package manager**, in the guide and the READMEs, and no step written for npm alone. The guide
  says why a recent Yarn or pnpm may install the previous version the day of a release.
- **The guide speaks to every coding agent**, not to Claude Code alone: it says what the skills are for, then how to
  install them in Claude Code, and in Codex, Cursor or another agent.
- **French is one click away**: a language line under the title of the READMEs and of every guide.

## [0.8.0] - 2026-12-26

This version follows AREA 0.5.0.

### Added

- **An app keeps the events of its own it already sent.** AREA 0.5.0 lets the legacy list hold them, with `own: true`:
  they keep their names and their properties, and `check names` reports neither. Until now, an existing event that
  plays no AREA role and whose name or property breaks a rule stayed in error: the message said to list it, and the
  validator refused the line. `area-audit` puts these events in the draft, and `area-plan` goes through them with the
  owner: keep, or remove when it answers no question. No rename is asked for.
- **`check legacy-closure` knows own events.** A list closed before AREA 0.5.0 may add them once: the check names them
  together, to review. Added to a list closed since, an own event is an error (`own_event_added`).

- **The action plan has numbers.** Each item is `A1`, `A2`…, shown by the report, printed by `area-core report`, and
  accepted by the `area-fix` skill ("Fix A4 of the audit"). An item keeps its number from one audit to the next.
  `validate` refuses a number used twice. The items of a diagnostic written before are numbered in the order of the
  plan.
- **The breakdown of Minimum Viable Tracking**, next to its total, in `score` and the report: how many events are
  missing, incomplete, with a coverage gap or wrong. No verdict changes.
- **The plan tells a fact from a choice**: `followed: false` on the `features` mechanic says that the app has features
  and that its owner chose not to follow them. `feature_used` leaves the score, and the plan no longer has to say that
  the app has none. `check plan` refuses it on any other mechanic (`invalid_followed`), and warns when `feature_used` is
  sent all the same (`mechanic_unfollowed_but_sent`).
- **What the owner reviewed, part by part**, in `context.yaml`: `validation.validated` and `validation.not_reviewed`.
  `by_owner: true` now needs both a date and the list, and nothing left to review.

### Changed

- **Naming errors say what to write in the legacy list**: `as: <AREA event>` or `own: true`. Those on a property now
  say it too.
- **Automatic outcomes**: the skills follow AREA's new rule. An outcome the app produces on its own counts as the core
  action only when the user set it up, under its own `core_action_type`, and when it is sent as they see new results in
  the open app.
- **An event with a wrong meaning no longer has to go**: the skills propose to send the AREA event, and let the owner
  keep the old one next to it as an own event. Only an event that carries an AREA name with another meaning changes
  name.
- **An own event of the legacy list still needs its question** in the plan (`app_event_undocumented`). It appears with
  the status `legacy` in the `app_events` of the diagnostic.
- **In the library, `mapCatalog().legacyOf` holds only the legacy events that fill an AREA event.** `isOwnEvent` tells
  the others.
- **The report starts with the score and what to do**: the summary, Minimum Viable Tracking, the pillars, the action
  plan (one line per item, folded) and the owner's questions. The details come after, folded. What was repeated on
  every row, such as "no question written in the plan", is said once.
- **The skills check what they recommend.** `area-audit` compares each item with AREA's registry (when the event goes
  out, its properties and values) and its suggested code with its own list of faults. `area-plan` says what each
  refusal of the owner changes, and never turns an unticked proposal into "the app does not have it".
- **The guides install the package first**, since `npx area-core` alone looks for a package that is not ours and
  answers 404. They also say how to update an already added marketplace, what `analytics_guard` does, that the audit
  runs in normal mode and not in plan mode, and that connecting the analytics tool is optional.
- **The schemas are `0.6.0`.** Files of 0.1 to 0.5 stay valid: the stricter rules apply only to files that name 0.6.0.

### Fixed

- **An event whose mechanic the plan says is absent gives one warning**, no longer one more error per property and
  value.
- **An action no longer claims to improve a KPI that does not apply** or that is already measurable: `validate` refuses
  it, and the report leaves it out for older diagnostics.

## [0.7.0] - 2026-12-21

### Added

- **An audit's score is indicative, and names the model that wrote it.** The inventory gets `agent.model`, the id
  of the coding agent's model, which the `area-audit` skill fills with its own id and never guesses (the skeleton
  leaves it `null`). With `--inventory`, `score` carries it into the diagnostic's new `agent` block. `score` and
  the report call the score indicative and name the model (« Score indicatif » in French). `score` without an
  inventory stays deterministic, with no such mention. A diagnostic written before is shown as indicative too, its
  model not named.

### Changed

- **The schemas are `0.5.0`**: `agent` in the inventory and the diagnostic, both optional. Files of 0.1 to 0.4 stay
  valid.

## [0.6.0] - 2026-12-20

### Added

- **`scan` reports the mechanics a call proves**: a permission asked, a notification handled, a store review
  asked, with the file and line. `score` and the inventory skeleton use them, so an app that asks for permissions
  and sends no event about them now has a gap to fix.
- **The recommendation window in the plan**, `windows.recommendation_days`: the days an activated user has, from
  their first aha moment, to share the app (30 by default).

### Changed

- **AREA 0.4.1**: the reference KPI of Advocacy is the recommendation rate (`recommendation_rate`), which counts
  the users who share the app (`invite_shared`). It replaces `advocacy_intent_rate`: an app that only has a
  satisfaction question or an NPS goes from measurable to not measurable until it lets users share it.
  `content_share_rate` replaces `share_rate`, and `app_share_rate` replaces `referral_rate`.
- **An app that does not let users share it loses a point** of Minimum Viable Tracking, since AREA expects it of
  every app: `invite_shared` is `missing` when the plan or the audit says the app cannot do it, and stays out of the
  score when that is not known. Its Advocacy is not measurable. The reason says what is enough: a "Share the app"
  button that sends the link to the store page. `check plan` gives a warning (`app_sharing_absent`) and does not fail.
- **The skills follow AREA 0.4.1**: `area-plan` proposes the "Share the app" button when the app has none, and the
  three skills tell sharing the app, sharing content and exporting one's own data apart.
- **A mechanic nothing shows is not known, no longer absent.** Without a plan, `score` used to say "the app has no
  … mechanic" of any mechanic with no event in the catalog. It is now `present: null` in the diagnostic and in the
  inventory skeleton, `mechanics` is listed under `unchecked`, and `score` and the report name the mechanics to
  settle in the plan. The schemas are `0.4.0`; files of 0.1 to 0.3 stay valid.
- **`check` and the report say the naming rule once**, followed by the names that break it. `--json` and the
  diagnostic keep one finding per name.
- **A version is released when it reaches `main`**, no longer when its tag is pushed: the release workflow
  publishes it on npm with provenance, then tags it and creates its GitHub release, the first time `main` carries
  a version with no tag.

### Fixed

- **Consent is no longer `met` when nothing was checked.** It is `met` only when the plan says it is not required,
  or when the gate the app has holds; otherwise it is `unchecked` or judged.
- **The French report is in French**: the pillar questions, the volumes, the reasons and the findings were still in
  English. Reports rendered from older diagnostics are translated too.
- **The report's table of events to fix** keeps each event name on one line, and drops the Surfaces column when no
  surface was traced.

## [0.5.0] - 2026-12-10

### Added

- **`check --plan-optional`**, for a repo that has no `.area/plan.yaml` on purpose, such as a template the apps
  are created from: it drops the `no_plan` warning, and only it. With a plan, it changes nothing. Without the
  option, `check` warns as before.

## [0.4.0] - 2026-12-04

### Added

- **A proposed mapping of the events an app already sends**, `.area/legacy.draft.yaml`. The `area-audit` skill
  writes it by role, never by name, in AREA's legacy format with its reasons as comments; the `area-plan` skill
  validates it with the owner event by event, writes `.area/legacy.yaml` and deletes the draft. Nothing is renamed.
- **The score with the proposed mapping.** While the app has no `.area/legacy.yaml`, `area-core score` reads the
  draft and adds `projection` to the diagnostic: the score, the pillar verdicts and the KPIs the mapping would
  change, and the AREA events still missing with it. `--legacy <file>` projects any list.
- **Every catalog event in the diagnostic**, `catalog_events`, with its status (`area`, `legacy`, `proposed`,
  `app_defined`, `error`), and `extraction`, what `area-core catalog` could not read.
- **The report** shows each pillar today and with the proposed mapping, a section "Your events against AREA"
  that ends with what the app really lacks, and a banner for an extracted catalog.
- **One version per app**: `check` and `score` warn (`versions_differ`) when the command line, the area-core
  plugin installed for the app and its devDependency name different versions. It never fails a check.
- `area-core validate` checks `.area/legacy.draft.yaml` with AREA's validator.
- **A GitHub release for each version**, with its section of this changelog as notes.

### Changed

- **AREA 0.3.1**: one core action per app, its types told apart by `core_action_type` in one event, and one aha
  moment. The skills apply AREA's test to pick the core action.
- The schemas of the plan, context, inventory and diagnostic move to `0.3.0`; files of 0.1 and 0.2 stay valid.

### Fixed

- **The version line of the README** (English and French) names the version of `package.json` and the pinned
  AREA version. `scripts/versions.ts` checks it, with the changelog section of the version.

## [0.3.0] - 2026-12-04

### Added

- **`area-core catalog`** extracts the event catalog from an app's TypeScript and JavaScript, for apps that have
  none. It follows wrappers to the SDK calls (Firebase, Mixpanel, Amplitude, PostHog, Segment, or an in-house SDK
  with `--sink`), reads names and closed lists from the code, and lists what it cannot read, never guessing.
- **`catalog --check`** fails once the catalog no longer matches the code.
- **`scan --inventory`** reads where each event is sent from, and the events no code calls.
- The `area-audit` skill runs `catalog` when the app has no catalog.

## [0.2.0] - 2026-12-03

### Added

- **`area-core report`** renders the diagnostic as a self-contained HTML page, in English or French. It replaces
  the `report.md` the `area-audit` skill wrote.

### Changed

- **The plugin lives in `plugin/`**, apart from the package: Claude Code installs nothing for it, whatever the
  app's package manager. The skills run the app's own `area-core` when it has one, `npx` otherwise.
- **One version everywhere**: `scripts/versions.ts` checks the package, the plugin, the marketplace and every
  pinned command.

## [0.1.0] - 2026-12-03

### Added

- **The `area-core` command line**: naming checks, Minimum Viable Tracking, KPI verdicts by AREA's rules, and the
  closure of the legacy list.
- **The skills** `area-plan`, `area-audit` and `area-fix`.
- **A read-only MCP server** over the AREA registry.
- Published on npm as `@igniters/area-core`, with provenance.

[Unreleased]: https://github.com/igniters-studio/area-core/compare/v0.9.2...HEAD
[0.9.2]: https://github.com/igniters-studio/area-core/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/igniters-studio/area-core/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/igniters-studio/area-core/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/igniters-studio/area-core/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/igniters-studio/area-core/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/igniters-studio/area-core/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/igniters-studio/area-core/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/igniters-studio/area-core/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/igniters-studio/area-core/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/igniters-studio/area-core/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/igniters-studio/area-core/releases/tag/v0.1.0
