/**
 * What the command line and the page both read in a diagnostic: the breakdown of Minimum Viable
 * Tracking, the numbers of the action plan, and the rules between fields a JSON Schema cannot say.
 */
import type { Diagnostic, EventVerdict, Pillar } from './types.ts';

export type GapVerdict = Exclude<EventVerdict, 'correct' | 'not_applicable'>;

const GAPS: readonly GapVerdict[] = ['missing', 'incomplete', 'coverage_gap', 'wrong'];

/** The expected events that are not correct, counted by verdict. A verdict no event has is left out. */
export function mvtGaps(events: Diagnostic['events']): { verdict: GapVerdict; count: number }[] {
  return GAPS.map((verdict) => ({ verdict, count: events.filter((e) => e.verdict === verdict).length })).filter((g) => g.count > 0);
}

export type Action = NonNullable<Diagnostic['action_plan']>[number];

const NUMBER = /^A[1-9]\d*$/;

/**
 * The action plan in its order, each item with its number: its id (A1, A2…). A diagnostic written
 * before the schema 0.6.0 may carry other ids: its items are then numbered by rank.
 */
export function numberedActions(d: Diagnostic): { number: string; action: Action }[] {
  const actions = [...(d.action_plan ?? [])].sort((a, b) => a.rank - b.rank);
  const numbered = actions.every((a) => NUMBER.test(a.id)) && new Set(actions.map((a) => a.id)).size === actions.length;
  return actions.map((action, i) => ({ number: numbered ? action.id : `A${i + 1}`, action }));
}

/** The KPIs an action improves: a KPI already measurable, or that does not apply, has nothing to gain. */
export function improvableKpis(d: Diagnostic, action: Action): string[] {
  const verdicts = new Map(d.kpis.map((k) => [k.id, k.verdict]));
  return (action.kpis ?? []).filter((id) => !['measurable', 'not_applicable'].includes(verdicts.get(id) ?? ''));
}

/** The rules between fields, for the diagnostics of the schema 0.6.0 and later. */
export function diagnosticIssues(d: Diagnostic): string[] {
  if (/^0\.[0-5]\./.test(d.version)) return [];
  const issues: string[] = [];
  const actions = d.action_plan ?? [];
  const seen = new Set<string>();
  const verdicts = new Map(d.kpis.map((k) => [k.id, k.verdict]));
  actions.forEach((a, i) => {
    if (seen.has(a.id)) issues.push(`/action_plan/${i}/id ${a.id} is used twice: each action keeps its own number`);
    seen.add(a.id);
    const improvable = new Set(improvableKpis(d, a));
    for (const id of a.kpis ?? []) {
      if (!improvable.has(id)) issues.push(`/action_plan/${i}/kpis ${id} is ${verdicts.get(id)}: an action improves only a KPI that is partial or not_measurable`);
    }
  });
  (d.questions ?? []).forEach((q, i) => {
    for (const id of q.unlocked_by ?? []) if (!seen.has(id)) issues.push(`/questions/${i}/unlocked_by ${id} is not an action of the plan`);
  });
  return issues;
}

/** Whether the proposed mapping changes the score or a verdict: when it does not, showing both says nothing. */
export function projectionMoves(d: Diagnostic): boolean {
  const p = d.projection;
  if (!p) return false;
  const pillars = Object.keys(p.score.pillars) as Pillar[];
  return (
    p.kpis.length > 0 ||
    p.score.mvt.correct !== d.score.mvt.correct ||
    p.score.mvt.expected !== d.score.mvt.expected ||
    pillars.some((x) => p.score.pillars[x].verdict !== d.score.pillars[x].verdict)
  );
}
