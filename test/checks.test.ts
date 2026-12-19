import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkNames } from '../src/check-names.ts';
import { checkPlan } from '../src/check-plan.ts';
import { mapCatalog } from '../src/mapping.ts';
import type { Plan } from '../src/types.ts';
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

test('check plan: app-defined closed lists against the plan', () => {
  const { named, project } = runlog();
  const catalog = catalogOf(
    { name: 'core_action_completed', params: [{ name: 'core_action_type', type: 'string', required: true, enum: ['run', 'swim'] }] },
    { name: 'feature_used', params: [{ name: 'feature_name', type: 'string', required: true }] },
  );
  const plan: Plan = { ...structuredClone(project.plan!), closed_lists: {} };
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
