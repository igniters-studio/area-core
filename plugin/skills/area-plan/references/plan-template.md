# Templates: plan.yaml and context.yaml

Both files follow area-core's schemas (`schemas/plan.schema.json`, `schemas/context.schema.json`),
which refuse unknown keys: comments are the only place for notes. Validate after every write:

```sh
npx area-core validate .area/plan.yaml .area/context.yaml
```

The values below are placeholders for a fictional app. Replace every one; never leave an example
value in a real plan.

## `.area/plan.yaml`

```yaml
# The tracking plan: what the app tracks, and why. Read by `area-core check` and `area-core score`.
# Validated by the owner on 2026-12-02: core action, aha moment, goals, windows, mechanics, closed lists.
# Not reviewed by the owner: the questions of app_events.      (the same parts as context.yaml, validation)
version: 0.6.0                # the version of area-core's plan schema, not of the app
area_version: 0.5.0           # the AREA version the app follows: the one `area-core --version` names
catalog: .area/catalog.json   # the event catalog the code generates; omit when it is this default path
adapter:                      # the only paths allowed to import the analytics SDK
  - src/features/analytics    # default when omitted: any folder named analytics

# One sentence per pillar, written for this app: why the pillar matters here. Start from the
# registry's business-goal example of each pillar (get_framework), then make it specific.
goals:
  activation: Bring new users to their first planted seed within their first week.
  retention: Make gardeners come back every week to log what they did.
  engagement: Make logging a habit, and learn which tools help them plan.
  advocacy: Turn happy gardeners into invitations to their friends.

# The action that delivers the app's value, the one the user repeats because they get something
# out of it. An outcome, never navigation. ONE core action per app (AREA 0.5.0). Test: does a user
# who only does this action come back for the app's value? If not, it is a step toward the aha
# moment, or a feature (feature_used). An action done once or rarely is not a core action.
# Several kinds count as types only if they bring the same value; they stay ONE event
# (core_action_completed) told apart by core_action_type: `types` is that closed list, snake_case,
# the values the code sends. Never one event per type. An outcome the app produces on its own is a type
# of its own, under three conditions: "Automatic outcomes" in mechanics.md.
core_action:
  description: The gardener logs a garden task (sowing, watering or harvesting).
  types: [sowing, watering, harvesting]

# ONE aha moment per app. A hypothesis, checked against the data after a few weeks. Default: the
# first completion of the core action. Never the end of onboarding. When aha_moment_reached is about a core action, it
# also carries core_action_type.
aha_moment:
  description: The gardener logs a second task within 7 days of the first.
  aha_version: v2
  history:                    # earlier definitions, oldest first; only `until` is added later, the day the new one ships
    - aha_version: v1
      description: The gardener logs a first task.
      until: 2027-03-01       # the last day v1 was sent

# Windows and thresholds. Changing one starts a new series, never compared with the previous one:
# record the change in setup_changes.
#
#   frequency (context.yaml) | activation_days | recommendation_days | core_usage | advocacy | retention_read_at
#   daily                    | 1 to 7          | 30                  | week       | month    | [d1, d7, d30]
#   weekly                   | 7               | 30                  | week       | month    | [week_1, week_4, month_3]
#   occasional               | 14 to 30        | more than 30        | month      | quarter  | [week_1, week_4, month_3]
#
# recommendation_days is the time an activated user has, from their first aha moment, to share the
# app (recommendation_rate). advocacy is the period of the other sharing KPIs (app_share_rate,
# content_share_rate).
#
# AREA's defaults are a 7-day activation window, a 30-day recommendation window, the week for core
# usage, the month for advocacy, and D1/D7/D30. An app used once a week or less reads retention by window (the
# user counts if they come back at least once in it), not day by day: day by day, it looks bad even
# when every user comes back.
windows:
  activation_days: 7
  recommendation_days: 30
  core_usage: week
  advocacy: month
  retention_read_at: [week_1, week_4, month_3]   # a weekly app; [d1, d7, d30] for a daily one
  # power_user_threshold: set only after looking at the distribution of core-action days per
  # period, e.g. "3 days a week". Never before.

# Every mechanic of the registry, present or not (get_framework, section mechanics). The list
# below is AREA 0.5.0's; if the registry lists another one, the registry wins.
# - present: a fact, read in the code. true makes the mechanic's events required.
# - followed: false, on features only, with a note: the app has features and the owner chose not to
#   follow their adoption. feature_used leaves the score. Never write present: false for a choice.
# - note: the evidence (a file, an owner's answer). Write one for every absent mechanic too.
# - skip: only a CONDITIONAL event of a present mechanic whose condition does not hold, with why.
#   Any other skip is refused by `check plan` (invalid_skip).
mechanics:
  consent:
    present: true
    note: Distributed in the EU; consent screen in src/features/consent/ConsentSheet.tsx.
  onboarding:
    present: true
    note: app/(onboarding)/ with four screens.
  permissions:
    present: true
    note: Notifications and photos requested in src/features/permissions/.
  navigation:
    present: false
    note: The owner does not analyze flows screen by screen; no screen view is sent.
  features:
    present: true
    note: Garden planner and plant search, beyond logging a task.
  notifications:
    present: true
    note: Local watering reminders (expo-notifications), no push.
  deep_links:
    present: false
    note: No associated domains or web intent filters; the scheme only serves the sign-in return. The owner gives out no link to the app.
  satisfaction_prompt:
    present: false
    note: No satisfaction question in the app.
  nps:
    present: false
    note: No NPS.
  review_prompt:
    present: true
    note: expo-store-review after the third logged harvest.
  referral:
    present: true
    note: A "Share the app" button in the profile, with the store link; no referral code or link.
    skip:
      referral_link_opened: The app has no referral links.
      referral_code_applied: The app has no referral code.
  content_sharing:
    present: true
    note: Share a harvest photo from the task detail.
  co_creation:
    present: false
    note: No feedback or voting in the app.
  rewards:
    present: false
    note: The app grants no rewards.

# The app's own closed lists, for the AREA properties whose values are app_defined and that an
# expected event carries. Versions (aha_version, onboarding_version) are not lists, and
# core_action_type lives in core_action.types. Same values as the code: `check plan` compares them.
closed_lists:
  step_name: [welcome, garden_size, climate_zone, notifications]
  feature_name: [garden_planner, plant_search]
  content_type: [harvest_photo]
  user_plan: [free, pro]      # same values as business_model.paid_tiers in context.yaml

# The app's own events, beyond Minimum Viable Tracking. Each one answers a question written here;
# kpi names the KPI or metric that reads it, when it has one. New names pass
# check_name (MCP); an event of the legacy list keeps its own.
# An app that tracks its paywall or purchases does it here, as its own events: they are not AREA.
app_events:
  paywall_shown:
    question: Which limits make gardeners see the paywall, and how many of them activate after?
  garden_plan_export_completed:
    question: Do gardeners who export their plan log more tasks the following month?
    kpi: core_action_frequency

# Changes that move a KPI without any change in users, dated.
setup_changes:
  - date: 2027-01-15
    change: Review prompt moved from the second to the third logged harvest.
    kpis: [review_prompt_rate]
```

For an existing app that adopts AREA, add the adoption itself to `setup_changes`:

```yaml
setup_changes:
  - date: 2026-12-01
    change: AREA adopted (legacy list closed). Cohort KPIs are read only on users who entered from this date.
    kpis: [activation_rate, core_retention]
```

The day a release starts sending the events that were missing, add another entry: the KPIs that read them start there.

## `.area/context.yaml`

```yaml
# What the code cannot show, distilled from .area/sources/ and the owner's answers.
version: 0.6.0
app:
  name: Seedling
  platform: both              # ios | android | both, from app.json / app.config and the native folders
  sector: lifestyle
  persona: Balcony and allotment gardeners who plan their season on their phone.
  frequency: weekly           # daily | weekly | occasional: sets the default windows of the plan
business_model:
  summary: Free to log tasks; a Pro plan unlocks the garden planner.
  paid_tiers: [free, pro]     # the values of user_plan, free included
  trial: false
objectives:                   # objective, then KPI, then events
  - id: o1
    text: Get more new gardeners to log a second task in their first week.
    pillar: activation
    kpi: activation_rate
    events: [app_opened, aha_moment_reached]
questions:                    # what the owner wants to know; each needs a KPI or an own event
  - id: q1
    text: Do gardeners who allow reminders come back more often?
validation:
  by_owner: false             # true only when the owner reviewed everything these files hold: not_reviewed is then empty
  date: 2026-12-02            # the day of the owner's last review; omit it, with validated, before any review
  validated: [app, business_model, objectives, questions, goals, core_action, aha_moment, windows, mechanics, closed_lists]
  not_reviewed: [app_events]  # written, but not shown to the owner in full: here, the question of each own event
sources:                      # every file read under .area/sources/, with its sha256 (shasum -a 256)
  - path: .area/sources/prd.md
    sha256: "9f2c4e1a7b3d5f60817a2b4c6d8e0f1325476a8b9c0d1e2f3a4b5c6d7e8f9a0b"   # quoted: a hash could parse as a number
```

A source that is a link to a document outside the repo is saved as a small file under
`.area/sources/` holding the link and the date it was read, so that it has a hash.
