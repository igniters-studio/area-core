# How the score is decided

🇬🇧 English · 🇫🇷 [Lire en français](fr/scoring.md)

`area-core score` applies AREA's rules to the event catalog and the plan, and to the audit's inventory when there is one. Every rule below is in [`src/score.ts`](../src/score.ts) and covered by tests. No verdict depends on an LLM. The whole score is public: nothing is held back for another product.

## 1. Which mechanics the app has

For each of AREA's mechanics (onboarding, permissions, notifications, referral…), presence comes from the first source that answers:

1. **The plan** (`mechanics.<id>.present`): what the app has, as written with the owner.
2. **The audit's inventory**: what the code shows, with evidence.
3. **The catalog**: the mechanic is inferred present when one of its events is defined.
4. **The code**: a call proves three of them. The app asks for a permission (`permissions`), handles a notification (`notifications`), or asks for a store review (`review_prompt`). The file and line are recorded as evidence.

When none of them answers, the mechanic is **not known** (`present: null`), which is not the same as absent. Its events stay out of the score, the diagnostic lists `mechanics` under `unchecked`, and `score` names the mechanics to settle in the plan.

`consent` is a special case: it means that regulation requires consent, and no code shows that. Only the plan can say that it is not required.

Each diagnostic records which source answered for each mechanic (`mechanics[].source`).

## 2. Which events are expected

| Event | Expected when |
| --- | --- |
| The core: `app_opened`, `aha_moment_reached`, `core_action_completed` | Always. |
| `analytics_consent_granted` | The `consent` mechanic is present, that is, regulation requires consent. |
| `invite_shared` | The app lets users share it, or is known not to: AREA expects that of every app. |
| `feature_used` | The `features` mechanic is present, unless the plan says the owner does not follow the app's features (`followed: false`). |
| The other events of a mechanic | The mechanic is present, unless the plan skips one of its conditional events with a reason. |

An event that is not expected is `not_applicable`, and leaves the score. So is the event of a mechanic that is not known; its reason says so.

## 3. The verdict of each expected event

The app fills an AREA event either under its AREA name or through a legacy event. A legacy event counts as the AREA event it fills, with its properties and values translated. An event listed with `own: true` fills none, and changes no verdict. The first rule that matches gives the verdict:

| Verdict | When | Counts as |
| --- | --- | --- |
| `missing` | No event fills it, or the inventory says no code sends it (`sent: false`). Also `invite_shared`, when the plan or the inventory says the app does not let users share it. | a gap |
| `wrong` | A value outside AREA's closed list, a property of the wrong type, or a semantic issue recorded by the audit (it fires before the outcome, a cancel on dismiss, a duplicate…). A repeated `aha_moment_reached` is not one: the KPIs read the first only. | a gap |
| `incomplete` | A required property is missing. | a gap |
| `coverage_gap` | The audit found surfaces of the action that do not send it. Paths the user does not trigger, such as a background sync, are left out. | a gap |
| `correct` | None of the above. | correct |

**Minimum Viable Tracking** is the number of `correct` expected events out of all expected events. The command and the page give the total with its breakdown, the number of events of each other verdict, because the work differs: a missing event is to write, an incomplete one lacks a property. An app that does not let users share it loses a point: `invite_shared` is `missing`, and the reason says that the feature itself is to add. It is the only mechanic that counts when absent. When it is not known whether the app has it, `invite_shared` stays out of the score, like the events of any mechanic that is not known.

## 4. The Foundations

They come from the audit's inventory. A field left `null` was not observed, and is never read as missing.

| Foundation | `missing` | `incomplete` |
| --- | --- | --- |
| Identity | — | The user is identified by an email; the id does not come from the authentication system; a changed id is not linked to the previous one; no reset on sign-out. An app without accounts is judged on the email alone. |
| Common properties | None of `app_version`, `platform`, `environment` is set. | One of them is missing (`environment` is not expected when each environment sends to its own project); `user_plan` (when the app has paid tiers) or `is_trial` (when it has a trial) is missing or never updated. |
| Consent, when required | No consent gate. | The gate is open by default; events before consent are queued instead of dropped; a path sends before consent. |
| Test data | Neither a separate environment nor runtime detection. | No `environment` property or separate project; the environment is set at build time, so a TestFlight build sends as production; the team is not flagged with `is_internal`. |

Each Foundation is `met`, `incomplete`, `missing`, or `unchecked`. Without an inventory, all four are `unchecked`.

Consent is `met` in two cases only: the plan says it is not required, or the gate the app has holds. When the plan does not say and the app has no gate, it is `unchecked`. A gate the app has is judged even when the plan does not say.

## 5. The verdict of each KPI

AREA gives every KPI its inputs, its required properties, and sometimes the mechanics it needs. area-core takes a KPI's verdict from the first case that applies:

1. **The mechanics.** If the KPI needs mechanics and the app has none of them, the KPI is `not_applicable`. The same goes when the owner chose not to follow the features the app has. For a pillar's reference KPI, it is `not_measurable` instead: Advocacy needs the app to let users share it (the `referral` mechanic). AREA expects that in every app, and the reason says what is enough: a "Share the app" button that sends the link to the store page. When it is not known whether the app has them, the verdict is the same and the reason says so.
2. **The inputs.** An input that comes from a mechanic the app does not have is an alternative, not a requirement. No KPI of AREA 0.5.0 has one. If an input the KPI needs is skipped in the plan, the KPI is `not_applicable`.
3. **`not_measurable`.** An input the KPI needs is `missing`.
4. **`partial`.** At least one of these holds, and the diagnostic lists each one that does:
   - there is no plan: the event is sent, but the aha moment or the core action it stands for is not written down;
   - an event the KPI reads lacks a property the KPI needs, or sends a wrong value in it. An event with a missing or wrong property makes partial only the KPIs that need that property;
   - an event the KPI reads is sent at the wrong moment, or not from every surface, even when its verdict is `incomplete` for another reason;
   - a Foundation is `incomplete` or `missing`.
5. **`measurable`.** None of the above holds.

Each KPI also states the **volume** it is read with, as AREA asks: a rate never travels without the number of users behind it. When the app has no accounts, each KPI also says that it counts installs (`counts` in the diagnostic), and its verdict does not suffer: that is a limit of such an app, not a tracking flaw.

## 6. The score per pillar

Each pillar gets two things:

- the verdict of its **reference KPI**: `activation_rate`, `core_retention`, `core_usage_rate` or `recommendation_rate`;
- how many of its KPIs are measurable, partial, not measurable and not applicable.

There is no single number that merges the pillars. A pillar that cannot be read is not compensated by another.

## 7. The projection

An app that already tracks often sends the events AREA expects under its own names. Until a legacy list says which role each one plays, they score as `missing`. The `area-audit` skill proposes that list in `.area/legacy.draft.yaml`, and the owner validates it later with `area-plan`. In the meantime, `score` shows both:

- **When:** the app has `.area/legacy.draft.yaml` and no `.area/legacy.yaml`, or `--legacy <file>` names a list.
- **How:** the list first goes through AREA's validator; a list it refuses gives a warning and no projection. Then every rule above runs a second time, with that list as the legacy list. The catalog, the plan and the inventory stay the same.
- **What it gives** (`projection` in the diagnostic): Minimum Viable Tracking and each pillar's verdict with the list, the KPIs whose verdict changes, and the expected AREA events still missing with it.
- **What it never does:** replace today's verdicts. The score, the events and the KPIs of the diagnostic stay those of the app as it is; the projection sits beside them.

A mapped event is judged like any legacy event. An event mapped to `core_action_completed` that sends no `core_action_type` makes `core_action_completed` `incomplete`, and the projection says so before the owner validates anything. No KPI verdict changes: none is calculated from that property.

## An audit's score is indicative

The rules above run without a model, from files. Without an inventory, they read the catalog and the plan only: the score is deterministic, and nothing more is said. With an inventory, they read what a coding agent saw in the code too: the surfaces, the semantics, the Foundations. Their verdicts then depend on that reading, so the score is **indicative**, whatever the model:

- the diagnostic's `agent` names the model the inventory names (`agent.model`), or `null`;
- `score` and the page call the score indicative, and name the model.

The model never changes a verdict.

## What `unchecked` means

| Listed | Because | Then |
| --- | --- | --- |
| `plan` | There is no `.area/plan.yaml`. | The mechanics come from the other sources of §1, and the core definitions are unknown. |
| `mechanics` | No source says whether the app has some of them. | Their events are left out of the score, which can only be incomplete. |
| `foundations`, `surfaces`, `semantics` | No inventory was given. | The verdicts above hold only for what the catalog and the plan show. |

Run the `area-audit` skill to check them all.
