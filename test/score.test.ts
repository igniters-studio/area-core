import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { checkPlan } from '../src/check-plan.ts';
import { mapCatalog } from '../src/mapping.ts';
import { renderReport } from '../src/report.ts';
import { validateAgainst } from '../src/schemas.ts';
import { score } from '../src/score.ts';
import type { Inventory } from '../src/types.ts';
import { catalogOf, ROOT, runlog } from './helpers.ts';

const verdicts = (d: ReturnType<typeof score>, key: 'events' | 'kpis') =>
  Object.fromEntries((d[key] as { verdict: string; id?: string; event?: string }[]).map((x) => [x.id ?? x.event, x.verdict]));

const inventory = (): Inventory => JSON.parse(readFileSync(`${ROOT}schemas/examples/inventory.json`, 'utf8'));

test('score from the catalog and the plan: events, KPIs and pillars', () => {
  const { mapping, named, project } = runlog();
  const d = score({ mapping, named: named.events, plan: project.plan, context: project.context, now: new Date('2026-12-02T00:00:00Z') });
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  assert.equal(d.basis, 'catalog');
  assert.equal(d.agent, undefined, 'no inventory, no model: the score is deterministic');
  assert.deepEqual(d.unchecked, ['foundations', 'surfaces', 'semantics']);
  const events = verdicts(d, 'events');
  assert.equal(events.core_action_completed, 'correct');
  assert.equal(events.permission_denied, 'incomplete');
  assert.equal(events.notification_opened, 'wrong');
  assert.equal(events.satisfaction_prompt_answered, 'missing');
  assert.equal(events.onboarding_step_completed, 'not_applicable');
  assert.equal(events.screen_viewed, 'not_applicable');
  assert.deepEqual(d.score.mvt, { correct: 6, expected: 10 });
  const legacy = d.events.find((e) => e.event === 'core_action_completed')!;
  assert.equal(legacy.app_event, 'workout_saved');
  assert.equal(legacy.status, 'legacy');

  const kpis = verdicts(d, 'kpis');
  assert.equal(kpis.core_usage_rate, 'measurable', 'a legacy event counts as its AREA entry');
  assert.equal(kpis.permission_acceptance_rate, 'partial');
  assert.equal(kpis.onboarding_step_dropoff, 'not_applicable', 'its input is skipped in the plan');
  assert.equal(events.invite_shared, 'missing', 'the plan says the app lets users share it');
  assert.equal(events.referral_link_opened, 'not_applicable', 'skipped in the plan');
  assert.equal(kpis.recommendation_rate, 'not_measurable');
  assert.equal(kpis.nps, 'not_applicable');
  assert.deepEqual(
    Object.fromEntries(Object.entries(d.score.pillars).map(([p, s]) => [p, s.verdict])),
    { activation: 'measurable', retention: 'measurable', engagement: 'measurable', advocacy: 'not_measurable' },
  );
  assert.equal(d.aha_version, 'second-run-7d');
  assert.deepEqual(d.app_events, [
    { name: 'paywall_shown', status: 'app_defined', question: 'Which limits make runners see the paywall?' },
    { name: 'ShareTapped', status: 'error', question: null },
  ]);
});

test('score: a legacy event missing a required property makes its KPIs partial', () => {
  const legacy = { area_version: '0.4.1', adopted_at: '2026-11-01', events: { session_began: { as: 'app_opened' } } };
  const catalog = catalogOf(
    { name: 'session_began', params: [{ name: 'entry_point', type: 'string', required: true, enum: ['icon'] }] },
    { name: 'aha_moment_reached', params: [{ name: 'aha_version', type: 'string', required: true }] },
    { name: 'core_action_completed', params: [{ name: 'core_action_type', type: 'string', required: true }] },
  );
  const { project } = runlog();
  const d = score({ mapping: mapCatalog(catalog, legacy), named: [], plan: project.plan });
  const kpis = verdicts(d, 'kpis');
  assert.equal(kpis.activation_rate, 'partial');
  assert.ok(d.kpis.find((k) => k.id === 'activation_rate')!.reasons.includes('session_began does not carry is_first_launch'));
  assert.equal(kpis.core_usage_rate, 'measurable');
  assert.equal(verdicts(d, 'events').app_opened, 'incomplete');
});

test('score without a plan: mechanics inferred, core definitions unknown', () => {
  const { mapping, named } = runlog();
  const d = score({ mapping, named: named.events });
  assert.deepEqual(d.unchecked, ['plan', 'mechanics', 'foundations', 'surfaces', 'semantics']);
  assert.equal(d.mechanics.find((m) => m.id === 'notifications')!.source, 'inferred');
  assert.equal(verdicts(d, 'kpis').core_usage_rate, 'partial');
  assert.equal(verdicts(d, 'kpis').recommendation_rate, 'not_measurable', 'no share of the app is sent');
  assert.deepEqual(validateAgainst('diagnostic', d), []);
});

/** Runlog's plan, its satisfaction question sent, with or without a way to share the app. */
function sharing(present: boolean, ...sent: string[]) {
  const { catalog, project } = runlog();
  const plan = structuredClone(project.plan!);
  if (!present) plan.mechanics.referral = { present: false };
  const param = (name: string) => ({ name, type: 'string' as const, required: true });
  const params: Record<string, string[]> = {
    satisfaction_prompt_answered: ['satisfaction_answer', 'trigger_context'],
    invite_shared: ['share_method'],
    content_shared: ['content_type', 'share_method'],
  };
  const events = [...catalog.events, ...sent.map((name) => ({ name, params: params[name]!.map(param) }))];
  if (sent.includes('content_shared')) plan.mechanics.content_sharing = { present: true };
  return score({ mapping: mapCatalog(catalogOf(...events), project.legacy), named: [], plan });
}

test('score: Advocacy is measurable once the app lets users share it and sends invite_shared', () => {
  const d = sharing(true, 'invite_shared');
  assert.equal(d.score.pillars.advocacy.reference_kpi, 'recommendation_rate');
  assert.equal(d.score.pillars.advocacy.verdict, 'measurable', 'no satisfaction answer is needed');
  assert.equal(verdicts(d, 'kpis').app_share_rate, 'measurable');
});

test('score: a satisfaction question and content sharing do not make Advocacy measurable', () => {
  const d = sharing(false, 'satisfaction_prompt_answered', 'content_shared');
  assert.equal(verdicts(d, 'kpis').declared_satisfaction, 'measurable');
  assert.equal(verdicts(d, 'kpis').content_share_rate, 'measurable');
  assert.equal(d.score.pillars.advocacy.verdict, 'not_measurable');
});

test('score: an app known not to let users share it misses invite_shared, and only that event', () => {
  const without = sharing(false);
  const events = verdicts(without, 'events');
  assert.deepEqual(without.score.mvt, { correct: 6, expected: 10 });
  assert.deepEqual([events.invite_shared, events.referral_link_opened, events.referral_code_applied], ['missing', 'not_applicable', 'not_applicable']);
  assert.equal(events.content_shared, 'not_applicable', 'the other absent mechanics stay out of the score');
  const reason = without.events.find((e) => e.event === 'invite_shared')!.reason!;
  assert.match(reason, /^the app does not let users share it, .*"Share the app" button/, 'the feature is missing, not only its event');
  const reference = without.kpis.find((k) => k.id === 'recommendation_rate')!;
  assert.deepEqual([reference.verdict, reference.reasons], ['not_measurable', [reason]]);
  assert.equal(verdicts(without, 'kpis').app_share_rate, 'not_applicable');
  assert.deepEqual(validateAgainst('diagnostic', without), []);

  // The button exists: its event is a gap until it is sent.
  const silent = sharing(true);
  assert.deepEqual(silent.score.mvt, { correct: 6, expected: 10 });
  assert.equal(silent.events.find((e) => e.event === 'invite_shared')!.reason, 'required by the referral mechanic, not sent');
  assert.deepEqual(sharing(true, 'invite_shared').score.mvt, { correct: 7, expected: 10 });
  // The plan says the app cannot share itself: an event defined all the same earns nothing.
  assert.deepEqual(sharing(false, 'invite_shared').score.mvt, { correct: 6, expected: 10 });
});

test('score: an inventory settles that the app does not let users share it; not known stays out', () => {
  const { mapping, named } = runlog();
  const inviteWith = (present: boolean | null) => {
    const inv = inventory();
    inv.mechanics.find((m) => m.id === 'referral')!.present = present;
    const d = score({ mapping, named: named.events, inventory: inv });
    return [verdicts(d, 'events').invite_shared, d.score.mvt.expected];
  };
  const [unknown, expected] = inviteWith(null);
  assert.equal(unknown, 'not_applicable');
  assert.deepEqual(inviteWith(false), ['missing', (expected as number) + 1]);
});

test('check plan: an app the plan says cannot be shared gives a warning, never an error', () => {
  const { mapping, named, project } = runlog();
  const plan = structuredClone(project.plan!);
  const about = (p: typeof plan) => checkPlan(mapping, named.events, p).filter((f) => f.subject === 'invite_shared').map((f) => [f.severity, f.code]);
  assert.deepEqual(about(plan), [['error', 'event_missing']]);
  plan.mechanics.referral = { present: false };
  assert.deepEqual(about(plan), [['warning', 'app_sharing_absent']]);
});

test('plan: the recommendation window, in days', () => {
  const plan = structuredClone(runlog().project.plan!);
  assert.deepEqual(validateAgainst('plan', { ...plan, windows: { ...plan.windows, recommendation_days: 45 } }), []);
  assert.equal(validateAgainst('plan', { ...plan, windows: { recommendation_days: 0 } }).length, 1);
});

test('score from an inventory: Foundations, surfaces and semantics', () => {
  const { mapping, named, project } = runlog();
  const d = score({ mapping, named: named.events, plan: project.plan, context: project.context, inventory: inventory() });
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  assert.equal(d.basis, 'inventory');
  assert.deepEqual(d.agent, { model: 'example-model-1' }, 'the model that wrote the inventory');
  assert.deepEqual(d.unchecked, []);
  assert.deepEqual(Object.fromEntries(d.foundations.map((f) => [f.id, f.verdict])), {
    identity: 'met',
    common_properties: 'incomplete',
    consent: 'met',
    test_data: 'incomplete',
  });
  const common = d.foundations.find((f) => f.id === 'common_properties')!;
  assert.deepEqual(common.findings, ['user_plan is never updated when the state changes']);
  const events = verdicts(d, 'events');
  assert.equal(events.core_action_completed, 'coverage_gap', 'the widget does not send it; the background import is not a user path');
  const core = d.events.find((e) => e.event === 'core_action_completed')!;
  assert.deepEqual([core.surfaces_covered, core.surfaces_expected], [1, 2]);
  assert.equal(events.permission_granted, 'wrong');
  assert.equal(verdicts(d, 'kpis').core_usage_rate, 'partial');
  assert.ok(d.kpis.find((k) => k.id === 'activation_rate')!.reasons.some((r) => r.startsWith('Foundations: test data')));
});

test('score from an inventory: a required consent without a gate is missing', () => {
  const { mapping, named, project } = runlog();
  const plan = structuredClone(project.plan!);
  plan.mechanics.consent = { present: true };
  const d = score({ mapping, named: named.events, plan, inventory: inventory() });
  assert.equal(d.foundations.find((f) => f.id === 'consent')!.verdict, 'missing');
  assert.equal(verdicts(d, 'events').analytics_consent_granted, 'missing');
});

test('score: an unobserved Foundation stays unchecked, it is never read as missing', () => {
  const { mapping, named, project } = runlog();
  const inv = inventory();
  inv.foundations.common_properties = null;
  inv.foundations.consent.gate.present = null;
  const plan = structuredClone(project.plan!);
  plan.mechanics.consent = { present: true };
  const d = score({ mapping, named: named.events, plan, inventory: inv });
  assert.equal(d.foundations.find((f) => f.id === 'common_properties')!.verdict, 'unchecked');
  assert.equal(d.foundations.find((f) => f.id === 'consent')!.verdict, 'unchecked');
});

test('score from an inventory: an event defined but never sent is missing; a wrong event keeps its surfaces', () => {
  const { mapping, named, project } = runlog();
  const inv = inventory();
  inv.events.find((e) => e.name === 'aha_moment_reached')!.sent = false;
  inv.events.find((e) => e.name === 'permission_granted')!.surfaces = [
    { action: 'ask', location: { file: 'a.ts', line: 1 }, emits: true },
    { action: 'ask', location: { file: 'b.ts', line: 1 }, emits: false },
  ];
  const d = score({ mapping, named: named.events, plan: project.plan, inventory: inv });
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  assert.equal(verdicts(d, 'events').aha_moment_reached, 'missing');
  assert.equal(verdicts(d, 'kpis').activation_rate, 'not_measurable');
  const granted = d.events.find((e) => e.event === 'permission_granted')!;
  assert.deepEqual([granted.verdict, granted.surfaces_covered, granted.surfaces_expected], ['wrong', 1, 2]);
});

test('score: consent is met only when the plan says it is not required, or when a gate holds', () => {
  const { mapping, named, project } = runlog();
  const consentOf = (change: (inv: Inventory) => void, plan = false) => {
    const inv = inventory();
    inv.mechanics = inv.mechanics.filter((m) => m.id !== 'consent');
    change(inv);
    const d = score({ mapping, named: named.events, plan: plan ? project.plan : undefined, inventory: inv });
    return d.foundations.find((f) => f.id === 'consent')!;
  };
  const noGate = (inv: Inventory) => (inv.foundations.consent = { gate: { present: false }, bypasses: [] });

  assert.deepEqual(consentOf(noGate), { id: 'consent', verdict: 'unchecked', findings: ['not observed: whether consent is required'] });
  assert.deepEqual(consentOf((inv) => (inv.foundations.consent = { gate: { present: null }, bypasses: [] })).findings, ['not observed: whether consent is required', 'not observed: the consent gate']);
  // The code cannot tell where the app is distributed: an inventory does not settle it either.
  assert.equal(consentOf((inv) => (noGate(inv), inv.mechanics.push({ id: 'consent', present: false }))).verdict, 'unchecked');
  assert.equal(consentOf(noGate, true).verdict, 'met', 'the plan declares it not required');
  assert.equal(consentOf((inv) => (inv.foundations.consent = { gate: { present: true, closed_by_default: true }, bypasses: [] })).verdict, 'met');
  assert.equal(consentOf((inv) => (inv.foundations.consent = { gate: { present: true, closed_by_default: false }, bypasses: [] })).verdict, 'incomplete');
});

test('score: a mechanic nothing shows is unknown, never absent', () => {
  const { mapping, named, project } = runlog();
  const d = score({ mapping, named: named.events });
  assert.equal(d.mechanics.find((m) => m.id === 'referral')!.present, null);
  const invite = d.events.find((e) => e.event === 'invite_shared')!;
  assert.equal(invite.verdict, 'not_applicable');
  assert.match(invite.reason!, /^not known whether the app has the app sharing, invitation or referral mechanic/);
  assert.deepEqual(validateAgainst('diagnostic', d), []);

  const unsettled = d.kpis.find((k) => k.id === 'recommendation_rate')!;
  assert.deepEqual([unsettled.verdict, unsettled.reasons], ['not_measurable', ['not known whether the app has one of these mechanics: referral']], 'it does not claim the app lacks it');

  const declared = score({ mapping, named: named.events, plan: project.plan });
  assert.equal(declared.events.find((e) => e.event === 'nps_answered')!.reason, 'the app has no nps mechanic');
  assert.ok(!declared.unchecked.includes('mechanics'));
});

test('score: a mechanic the code shows is expected, so an app that sends nothing for it has a gap', () => {
  const mapping = mapCatalog(catalogOf({ name: 'app_opened', params: [] }));
  const signals = [{ id: 'permissions', location: { file: 'src/ask.ts', line: 3 } }];
  const blind = score({ mapping, named: [] });
  const d = score({ mapping, named: [], signals });
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  assert.deepEqual(d.mechanics.find((m) => m.id === 'permissions'), { id: 'permissions', pillar: 'activation', present: true, source: 'code', evidence: [signals[0]!.location] });
  assert.equal(verdicts(d, 'events').permission_granted, 'missing');
  assert.match(d.events.find((e) => e.event === 'permission_granted')!.reason!, /seen in the code at src\/ask\.ts:3, not sent/);
  assert.equal(d.score.mvt.expected, blind.score.mvt.expected + 2);
  const { project } = runlog();
  const plan = structuredClone(project.plan!);
  plan.mechanics.permissions = { present: false };
  assert.equal(verdicts(score({ mapping, named: [], plan, signals }), 'events').permission_granted, 'not_applicable', 'the plan decides');
});

test('score: a call in the code is the proof of a mechanic, even when the catalog has its event', () => {
  const mapping = mapCatalog(catalogOf({ name: 'review_prompt_triggered', params: [] }));
  const signals = [{ id: 'review_prompt', location: { file: 'src/review.ts', line: 7 } }];
  const d = score({ mapping, named: [], signals });
  assert.deepEqual(d.mechanics.find((m) => m.id === 'review_prompt'), { id: 'review_prompt', pillar: 'advocacy', present: true, source: 'code', evidence: [signals[0]!.location] });
});

/** Runlog's inventory with every defect removed, so that each test below adds one. */
function clean(change: (inv: Inventory) => void = () => undefined) {
  const { named, project } = runlog();
  const inv = inventory();
  for (const e of inv.events) {
    delete e.semantic_issues;
    for (const s of e.surfaces ?? []) s.emits = !s.non_user;
  }
  for (const p of inv.foundations.common_properties!) p.has_setter = true;
  inv.foundations.test_data = { environment_property: true, detected_at_runtime: true, is_internal: true };
  change(inv);
  const catalog = structuredClone(runlog().catalog);
  const d = (c = catalog) => score({ mapping: mapCatalog(c, project.legacy), named: named.events, plan: project.plan, context: project.context, inventory: inv });
  return { d: d(), catalog, scored: d };
}
const event = (inv: Inventory, name: string) => inv.events.find((e) => e.name === name)!;
const partial = (d: ReturnType<typeof score>) => d.kpis.filter((k) => k.verdict === 'partial').map((k) => k.id);

test('score: a repeated aha moment does no harm, since KPIs read the first one only', () => {
  const baseline = clean().d;
  const repeated = clean((inv) => (event(inv, 'aha_moment_reached').semantic_issues = [{ kind: 'duplicate', location: { file: 'a.ts' } }])).d;
  assert.deepEqual([repeated.score, partial(repeated)], [baseline.score, partial(baseline)]);
  const early = clean((inv) => (event(inv, 'aha_moment_reached').semantic_issues = [{ kind: 'duplicate', location: { file: 'a.ts' } }, { kind: 'fires_before_outcome', location: { file: 'a.ts' } }])).d;
  assert.equal(verdicts(early, 'events').aha_moment_reached, 'wrong');
  assert.equal(verdicts(early, 'kpis').activation_rate, 'partial');
});

test('score: a surface that sends nothing makes the KPIs partial, even when a property is missing too', () => {
  const { scored, catalog } = clean((inv) => {
    const surfaces = event(inv, 'workout_saved').surfaces!;
    surfaces.filter((s) => !s.non_user)[0]!.emits = false;
  });
  const core = catalog.events.find((e) => e.name === 'workout_saved')!;
  (core as { params: unknown[] }).params = [];
  const d = scored(catalog);
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  const entry = d.events.find((e) => e.event === 'core_action_completed')!;
  assert.deepEqual([entry.verdict, entry.surfaces_covered, entry.surfaces_expected], ['incomplete', 1, 2]);
  assert.equal(verdicts(d, 'kpis').core_usage_rate, 'partial');
  assert.ok(d.kpis.find((k) => k.id === 'core_retention')!.reasons.some((r) => r.startsWith('core_action_completed: not sent from 1 of 2')));
});

test('score: a wrong value makes partial only the KPIs that need the property', () => {
  const { scored, catalog } = clean();
  const entry = catalog.events.find((e) => e.name === 'app_opened')!.params.find((p) => p.name === 'entry_point')! as { enum?: string[] };
  entry.enum = ['icon', 'push'];
  const d = scored(catalog);
  assert.equal(verdicts(d, 'events').app_opened, 'wrong');
  assert.deepEqual(partial(d).filter((id) => !partial(clean().d).includes(id)), ['return_channels']);

  const seen = clean((inv) => (event(inv, 'app_opened').semantic_issues = [{ kind: 'wrong_property_value', property: 'entry_point', location: { file: 'a.ts' }, note: 'always icon' }])).d;
  assert.equal(verdicts(seen, 'events').app_opened, 'wrong');
  assert.deepEqual(partial(seen), partial(d));

  const typo = clean((inv) => (event(inv, 'app_opened').semantic_issues = [{ kind: 'wrong_property_value', property: 'entrypoint', location: { file: 'a.ts' } }])).d;
  assert.equal(verdicts(typo, 'kpis').activation_rate, 'partial', 'an unknown property excuses no KPI');
});

test('score: an app without accounts is not penalized, and its KPIs say they count installs', () => {
  const d = clean((inv) => (inv.foundations.identity = { accounts: false, identifies_from_auth: false, links_previous_id: null, uses_email: false, resets: [] })).d;
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  assert.equal(d.foundations.find((f) => f.id === 'identity')!.verdict, 'met');
  assert.equal(verdicts(d, 'kpis').activation_rate, 'measurable');
  assert.ok(d.kpis.every((k) => k.counts === 'installs'));
  assert.ok(clean().d.kpis.every((k) => k.counts === undefined));
  assert.match(renderReport(d, { lang: 'fr' }), /comptent des installations/);
});

test('score: with one project per environment, the environment property is not expected', () => {
  const without = (separate: boolean) =>
    clean((inv) => {
      inv.foundations.common_properties = inv.foundations.common_properties!.filter((p) => p.name !== 'environment');
      inv.foundations.test_data = { environment_property: false, separate_projects: separate, detected_at_runtime: true, is_internal: true };
    }).d.foundations.filter((f) => ['common_properties', 'test_data'].includes(f.id)).map((f) => f.verdict);
  assert.deepEqual(without(true), ['met', 'met']);
  assert.deepEqual(without(false), ['incomplete', 'incomplete']);
});
