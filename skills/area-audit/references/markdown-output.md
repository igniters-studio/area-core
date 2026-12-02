# The Markdown output: `.area/audit/report.md`

The report is written from `diagnostic.json` and `inventory.json`, never from memory: every verdict
in it is one of theirs. It is for the app's owner: plain sentences, the app's own event and file
names, no internal jargon. It is a diagnostic, not an implementation story.

Keep the sections below in this order. Leave a section out only when it would be empty, and write
"none" in the ones the owner expects to see (events to fix, what was not checked).

````markdown
# Tracking audit: <app name>

<commit> on <branch> · <date> · AREA <area_version> · area-core <tool.version> · aha_version <aha_version>

> <summary>

<Only when the audit wrote the event catalog: "No catalog generator was found: the audit wrote
.area/catalog.json from the code at <commit>. It goes stale with the next change (see A<n>).">
<Only when a previous diagnostic existed: one line on what changed since then.>

## Verdicts by pillar

| Pillar | Reference KPI | Verdict | Read with | Why |
| --- | --- | --- | --- | --- |
| Activation | activation_rate | partial | Number of activated users in the cohort | <the reasons of the KPI, shortened> |
| Retention | core_retention | … | … | … |
| Engagement | core_usage_rate | … | … | … |
| Advocacy | advocacy_intent_rate | … | … | … |

Minimum Viable Tracking: <score.mvt.correct>/<score.mvt.expected> expected events correct.

<"Read with" is the KPI's `volume`: a rate is never read without the number of users it counts.
When the app has no accounts, add that the KPIs count installs, not users.>

## Foundations

| Foundation | Verdict | Findings |
| --- | --- | --- |
| Identity | … | … |
| Common properties | … | … |
| Consent | … | … |
| Test data | … | … |

<Then the Foundations defects the score does not grade, if any: a reset at launch, an extension
that sends with its own identifier.>

## What was not checked

<Every limit, so that no verdict reads stronger than it is:>
- <each item of the diagnostic's `unchecked`, with what it means: "plan: no .area/plan.yaml, so
  the aha moment and the core action are not written down">
- <each "not observed" finding of the Foundations, and every null left in the inventory>
- <each expected event whose surfaces were not traced>
- <mechanics whose presence comes from the plan while the code disagrees (see divergences)>
- The audit reads the code: it does not prove the events arrive. <"The runtime check was not run",
  or its result below.>

## Events to fix

| AREA event | App event | Verdict | Surfaces | Why |
| --- | --- | --- | --- | --- |
| core_action_completed | workout_saved | coverage gap | 1/2 | not sent from src/widgets/quick-log.tsx |

<Every event of the diagnostic whose verdict is not `correct` or `not_applicable`, then the app's
own events with a naming error or no question.>

## KPIs not measurable

| KPI | Pillar | Verdict | Why |
| --- | --- | --- | --- |

<Every KPI `not_measurable`, then every KPI `partial`. A pillar that cannot be measured at all
(Advocacy with no satisfaction question, NPS or invitation) is a product finding, not a missing
event: say so.>

## Your questions

| Question | Verdict | Why | Unlocked by |
| --- | --- | --- | --- |

## Action plan

<One block per item, in rank order:>

### A1. <title> · <kind>

**Problem.** <problem>
**Fix.** <fix>
**Improves.** <kpis> · <events>

```ts
<code>
```

<details><summary>Prompt for a coding agent</summary>

<agent_prompt>

</details>

<Close the section with: "Nothing here has been applied. The area-fix skill applies these items
one at a time, with you.">

## Findings to review

<What needs a human decision, not a code change:>
- Additions to .area/legacy.yaml after its closing date (`review` findings of check
  legacy-closure): each must be the old name of an entry AREA renamed; anything else breaks the
  closed list.
- Divergences between the plan or the owner and the code.
- Events that play an AREA role but are not declared in the legacy list.
- Screens: declared but never emitted, emitted but not declared.
- SDK imports outside the adapter, and screen views sent by hand (scan warnings).
- Every other `warning` and `review` finding of the checks.

## Runtime check

<Only when it was run: each step, passed / failed / not run, with what was seen.>
````

## Writing rules

- Verdicts in words (`partial`, `not measurable`), never as icons or colors alone.
- File paths from the repository root, with the line when known.
- Each KPI or event named once with its id, then in plain words if needed.
- No percentage of "compliance": the score is per pillar, by its reference KPI, plus the Minimum
  Viable Tracking count.
- Never present the paywall, trials or purchases as an AREA pillar or an AREA gap. If the app tracks
  them, they appear with its own events.
