import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkNames } from '../src/check-names.ts';
import { checkPlan } from '../src/check-plan.ts';
import { mapCatalog } from '../src/mapping.ts';
import { validateAgainst } from '../src/schemas.ts';
import { score } from '../src/score.ts';
import type { Catalog, Plan } from '../src/types.ts';
import { catalogOf, runlog } from './helpers.ts';

const codes = (findings: { code: string; subject?: string }[]) => findings.map((f) => `${f.code}:${f.subject}`).sort();

test('check names: each event gets its status, and a legacy name is not an error', () => {
  const { named } = runlog();
  const status = Object.fromEntries(named.events.map((e) => [e.name, `${e.status}${e.fills && e.fills !== e.name ? `>${e.fills}` : ''}`]));
  assert.deepEqual(status, {
    app_opened: 'area',
    aha_moment_reached: 'area',
    workout_saved: 'legacy>core_action_completed',
    onboarding_started: 'area',
    onboarding_completed: 'area',
    permission_granted: 'area',
    permission_denied: 'area',
    notification_opened: 'area',
    paywall_shown: 'app_defined',
    ShareTapped: 'error',
  });
  assert.deepEqual(codes(named.findings), ['boolean_prefix:paywall_shown.premium', 'object_verb:ShareTapped', 'pattern:ShareTapped']);
});

test('check names: a duplicate event and too many properties', () => {
  const params = Array.from({ length: 26 }, (_, i) => ({ name: `p${i}_name`, type: 'string' as const, required: false }));
  const result = checkNames(catalogOf({ name: 'run_started', params }, { name: 'run_started', params: [] }));
  assert.deepEqual(codes(result.findings), ['duplicate_event:run_started', 'max_per_event:run_started']);
});

test('mapping: a legacy event fills its AREA entry under its own names', () => {
  const { mapping } = runlog();
  const fill = mapping.fills.get('core_action_completed')!;
  assert.equal(fill.appEvent, 'workout_saved');
  assert.equal(fill.status, 'legacy');
  assert.deepEqual(fill.params.get('core_action_type'), { appName: 'workout_kind', type: 'string', required: true, values: ['run', 'walk'] });
});

test('mapping: legacy values are translated to AREA values', () => {
  const legacy = {
    area_version: '0.4.1',
    adopted_at: '2026-11-01',
    events: { session_began: { as: 'app_opened', properties: { origin: { as: 'entry_point', values: { push: 'notification', home: 'icon' } } } } },
  };
  const catalog = catalogOf({ name: 'session_began', params: [{ name: 'origin', type: 'string', required: true, enum: ['push', 'home', 'other'] }] });
  const fill = mapCatalog(catalog, legacy).fills.get('app_opened')!;
  assert.deepEqual(fill.params.get('entry_point')?.values, ['notification', 'icon', 'other']);
});

test('mapping: an AREA event sent next to the legacy event that fills it is an error', () => {
  const legacy = { area_version: '0.4.1', adopted_at: '2026-11-01', events: { workout_saved: { as: 'core_action_completed' }, gone_viewed: { as: 'screen_viewed' } } };
  const catalog = catalogOf({ name: 'workout_saved', params: [] }, { name: 'core_action_completed', params: [] });
  assert.deepEqual(codes(mapCatalog(catalog, legacy).findings), ['filled_twice:core_action_completed', 'legacy_not_sent:gone_viewed']);
});

const OWN_LIST = { area_version: '0.5.0', adopted_at: '2026-12-28', events: { account_logout: { own: true }, plant_list_viewed: { own: true }, gone_hidden: { own: true } } } as const;
const OWN_CATALOG = catalogOf(
  { name: 'account_logout', params: [] },
  { name: 'plant_list_viewed', params: [{ name: 'sorted', type: 'boolean', required: true }] },
  { name: 'app_opened', params: [{ name: 'premium', type: 'boolean', required: true }] },
);

test('own events: legacy with their properties, filling nothing; an unlisted one is told how to be listed', () => {
  const named = checkNames(OWN_CATALOG, OWN_LIST);
  assert.deepEqual(named.events.map((e) => [e.name, e.status, e.fills]), [['account_logout', 'legacy', null], ['plant_list_viewed', 'legacy', null], ['app_opened', 'area', 'app_opened']]);
  assert.deepEqual(codes(named.findings), ['boolean_prefix:app_opened.premium']);
  assert.doesNotMatch(named.findings[0]!.message, /legacy\.yaml/, 'AREA refuses an entry for an AREA name: never advise one');

  const unlisted = checkNames(OWN_CATALOG).findings.filter((f) => !f.subject!.startsWith('app_opened'));
  assert.deepEqual(codes(unlisted), ['boolean_prefix:plant_list_viewed.sorted', 'object_verb:account_logout']);
  for (const f of unlisted) assert.match(f.message, /list .*\.area\/legacy\.yaml: .*own: true/);
});

test('own events: two of them never fill the same thing, and one the app stopped sending is said', () => {
  const mapping = mapCatalog(OWN_CATALOG, OWN_LIST);
  assert.deepEqual([...mapping.fills.keys()], ['app_opened']);
  assert.deepEqual(codes(mapping.findings), ['legacy_not_sent:gone_hidden']);
});

test('own events: listed or not, each still owes the plan its question', () => {
  const plan = { ...runlog().project.plan!, app_events: { account_logout: { question: 'Do users who log out come back?' } } };
  const findings = checkPlan(mapCatalog(OWN_CATALOG, OWN_LIST), checkNames(OWN_CATALOG, OWN_LIST).events, plan);
  assert.deepEqual(codes(findings.filter((f) => f.code.startsWith('app_event'))), ['app_event_undocumented:plant_list_viewed']);
});

test('check plan: missing events and properties, values outside lists, undocumented app events', () => {
  const { mapping, named, project } = runlog();
  assert.deepEqual(codes(checkPlan(mapping, named.events, project.plan)), [
    'app_event_undocumented:ShareTapped',
    'event_missing:invite_shared',
    'event_missing:satisfaction_prompt_answered',
    'required_property_missing:permission_denied.permission_type',
    'value_outside_closed_list:notification_opened.notification_type',
  ]);
});

test('check plan: a skipped event must be a conditional event of its mechanic', () => {
  const { mapping, named, project } = runlog();
  const plan: Plan = structuredClone(project.plan!);
  plan.mechanics.onboarding!.skip = { onboarding_started: 'no reason' };
  plan.mechanics.permissions = { present: true, skip: { onboarding_step_completed: 'wrong mechanic' } };
  const found = codes(checkPlan(mapping, named.events, plan));
  assert.ok(found.includes('invalid_skip:onboarding.onboarding_started'));
  assert.ok(found.includes('invalid_skip:permissions.onboarding_step_completed'));
  assert.ok(found.includes('event_missing:onboarding_step_completed'));
});

test('check plan: undeclared and unknown mechanics, a mechanic declared absent whose events are sent', () => {
  const { mapping, named, project } = runlog();
  const plan: Plan = structuredClone(project.plan!);
  delete plan.mechanics.rewards;
  plan.mechanics.notifications = { present: false };
  plan.mechanics.telepathy = { present: true };
  const found = codes(checkPlan(mapping, named.events, plan));
  assert.ok(found.includes('mechanic_undeclared:rewards'));
  assert.ok(found.includes('unknown_mechanic:telepathy'));
  assert.ok(found.includes('mechanic_absent_but_sent:notification_opened'));
});

test('check plan: an event whose mechanic the plan denies has one finding, not one per property', () => {
  const { mapping, named, project } = runlog();
  const plan: Plan = structuredClone(project.plan!);
  const about = () => checkPlan(mapping, named.events, plan).filter((f) => f.message.includes('notification_opened'));
  assert.deepEqual(about().map((f) => f.code), ['value_outside_closed_list'], 'present: its properties are checked');
  plan.mechanics.notifications = { present: false };
  const found = about();
  assert.deepEqual(found.map((f) => [f.severity, f.code]), [['warning', 'mechanic_absent_but_sent']]);
  assert.match(found[0]!.message, /the plan says the app has no notifications mechanic\. If the app has it, set present: true/);
});

test('check plan: features the app has and the owner does not follow stay a fact, out of the score', () => {
  const { catalog, named, project } = runlog();
  const plan: Plan = structuredClone(project.plan!);
  const run = (events: Catalog['events'] = catalog.events) => checkPlan(mapCatalog(catalogOf(...events), project.legacy), named.events, plan).filter((f) => /feature|followed/.test(`${f.code} ${f.subject}`));
  plan.mechanics.features = { present: true };
  assert.deepEqual(codes(run()), ['event_missing:feature_used']);
  plan.mechanics.features = { present: true, followed: false, note: 'The owner chose not to follow them.' };
  assert.deepEqual(validateAgainst('plan', plan), []);
  assert.deepEqual(run(), []);
  assert.deepEqual(codes(run([...catalog.events, { name: 'feature_used', params: [] }])), ['mechanic_unfollowed_but_sent:feature_used'], 'one finding when it is sent all the same');

  const d = score({ mapping: mapCatalog(catalog, project.legacy), named: named.events, plan });
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  assert.deepEqual(d.mechanics.find((m) => m.id === 'features'), { id: 'features', pillar: 'engagement', present: true, followed: false, source: 'plan' });
  assert.equal(d.events.find((e) => e.event === 'feature_used')!.reason, 'the app has the features beyond the core action mechanic, and its owner chose not to follow it: The owner chose not to follow them.');
  assert.equal(d.kpis.find((k) => k.id === 'feature_adoption_rate')!.verdict, 'not_applicable');

  plan.mechanics.features = { present: true, followed: false };
  assert.equal(validateAgainst('plan', plan).length, 1, 'the choice says why');
  plan.mechanics.features = { present: false, followed: false, note: 'x' };
  assert.equal(validateAgainst('plan', plan).length, 1, 'only features the app has can be left aside');
  plan.mechanics.notifications = { present: true, followed: false, note: 'x' };
  assert.ok(codes(checkPlan(mapCatalog(catalog, project.legacy), named.events, plan)).includes('invalid_followed:notifications'));
});

test('check plan: app-defined closed lists against the plan', () => {
  const { named, project } = runlog();
  const catalog = catalogOf(
    { name: 'core_action_completed', params: [{ name: 'core_action_type', type: 'string', required: true, enum: ['run', 'swim'] }] },
    { name: 'feature_used', params: [{ name: 'feature_name', type: 'string', required: true }] },
  );
  const plan: Plan = { ...structuredClone(project.plan!), closed_lists: {} };
  plan.mechanics.features = { present: true };
  const found = codes(checkPlan(mapCatalog(catalog), named.events, plan));
  assert.ok(found.includes('closed_list_differs:core_action_completed.core_action_type'));
  assert.ok(found.includes('closed_list_undocumented:feature_used.feature_name'));
});

test('check plan: without a plan, a single warning and the registry checks', () => {
  const { mapping, named } = runlog();
  const found = codes(checkPlan(mapping, named.events, undefined));
  assert.ok(found.includes('no_plan:.area/plan.yaml'));
  assert.ok(!found.some((c) => c.startsWith('app_event_undocumented')));
});

test('check plan: a property of the wrong type', () => {
  const catalog = catalogOf({ name: 'app_opened', params: [{ name: 'entry_point', type: 'string', required: true, enum: ['icon'] }, { name: 'is_first_launch', type: 'string', required: true }] });
  const { named } = runlog();
  assert.ok(codes(checkPlan(mapCatalog(catalog), named.events, undefined)).includes('property_type:app_opened.is_first_launch'));
});
