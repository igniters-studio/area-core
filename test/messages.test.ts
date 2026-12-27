import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { checkNames } from '../src/check-names.ts';
import { checkPlan } from '../src/check-plan.ts';
import { compareLegacy } from '../src/closure.ts';
import { mapCatalog } from '../src/mapping.ts';
import { MESSAGES, say, toFrench } from '../src/messages.ts';
import { areaEvents, areaKpis, areaMechanics, registry } from '../src/registry.ts';
import { renderReport } from '../src/report.ts';
import { scan } from '../src/scan.ts';
import { score } from '../src/score.ts';
import type { Inventory } from '../src/types.ts';
import { catalogOf, ROOT, RUNLOG, runlog } from './helpers.ts';

const textsOf = (d: ReturnType<typeof score>) => [
  ...d.foundations.flatMap((f) => f.findings),
  ...d.events.flatMap((x) => (x.reason ? [x.reason] : [])),
  ...d.kpis.flatMap((k) => [...k.reasons, ...(k.volume ? [k.volume] : [])]),
  ...d.findings.map((f) => f.message),
];
/** The texts with no French, or whose French keeps an English word (a parameter that swallowed the rest). */
const untranslated = (texts: string[]) =>
  texts.filter((x) => / (is|are|the|of|or|not|sends|does|accepts|outside|with|and) /.test(` ${toFrench(x)?.replace(/«[^»]*»/g, '').replaceAll(OWNER, '').replaceAll(AUDIT, '') ?? ' the '} `));
// Written by the fixtures' owner and audit: shown as written, in any language.
const OWNER = 'The onboarding is a single screen.';
const AUDIT = 'sent when the system dialog opens, before the answer';

test('each message names the same parameters in both languages', () => {
  const names = (text: string) => [...new Set([...text.matchAll(/\{(\w+)(?:\|\w+)?\}/g)].map((m) => m[1]))].sort();
  for (const [key, { en, fr }] of Object.entries(MESSAGES)) assert.deepEqual(names(fr), names(en), key);
});

test('every English text of the registry the report shows has its French', () => {
  const texts = [
    ...registry.pillars.pillars.map((p) => p.question),
    ...areaKpis.flatMap((k) => (k.volume ? [k.volume] : [])),
    ...areaMechanics.map((m) => m.name.toLowerCase()),
    ...areaEvents.flatMap((x) => (x.condition ? [x.condition] : [])),
  ];
  assert.deepEqual(untranslated(texts), []);
});

test('every text a check or the score writes has its French', () => {
  const { mapping, named, project } = runlog();
  const bad = catalogOf(
    { name: 'screen_view', params: [{ name: 'ga_x', type: 'boolean', required: true }] },
    { name: 'app_opened', params: [{ name: 'entry_point', type: 'string', required: false, enum: ['icon', 'siri'] }] },
    { name: 'session_began', params: [] },
    { name: 'core_action_completed', params: [{ name: 'core_action_type', type: 'number', required: true }] },
    { name: 'feature_used', params: [{ name: 'feature_name', type: 'string', required: true, enum: ['export'] }] },
    { name: 'feature_used', params: [] },
  );
  const legacy = { area_version: '0.3.1', adopted_at: '2026-11-01', events: { session_began: { as: 'app_opened' }, gone: { as: 'feature_used' } } };
  const plan = { ...structuredClone(project.plan!), area_version: '0.3.0', closed_lists: { feature_name: ['planner'] } };
  delete plan.mechanics.rewards;
  plan.mechanics.permissions = { present: true, skip: { permission_granted: 'x' } };
  const badMapping = mapCatalog(bad, legacy);
  const findings = [
    ...checkNames(bad, legacy).findings,
    ...badMapping.findings,
    ...checkPlan(badMapping, checkNames(bad, legacy).events, plan),
    ...checkPlan(mapping, named.events),
    ...scan(RUNLOG).findings,
    ...compareLegacy(
      { area_version: '0.3.0', adopted_at: '2026-11-01', events: { a_b: { as: 'app_opened', properties: { x: 'entry_point', y: { as: 'z', values: { p: 'q', r: 's' } } } }, c_d: { as: 'feature_used' } } },
      { area_version: '0.3.1', adopted_at: '2026-11-02', events: { a_b: { as: 'feature_used', properties: { y: { as: 'w', values: { p: 'r', n: 'm' } }, v: 'u' } }, e_f: { as: 'feature_used' } } },
      '2026-11-01',
    ),
    ...compareLegacy(
      { area_version: '0.4.1', adopted_at: '2026-11-01', events: { a_b: { as: 'app_opened' }, c_d: { own: true } } },
      { area_version: '0.4.1', adopted_at: '2026-11-01', events: { a_b: { own: true }, c_d: { as: 'app_opened' }, e_f: { own: true }, g_h: { own: true } } },
      '2026-11-01',
      ['e_f'],
    ),
    ...compareLegacy(
      { area_version: '0.5.0', adopted_at: '2026-11-01', events: {} },
      { area_version: '0.5.0', adopted_at: '2026-11-01', events: { e_f: { own: true } } },
      '2026-11-01',
    ),
    ...checkNames(catalogOf({ name: 'list_viewed', params: [{ name: 'sorted', type: 'boolean', required: true }] })).findings,
  ];
  assert.ok(findings.length > 30, `${findings.length} findings`);
  assert.deepEqual(untranslated(findings.map((f) => f.message)), []);
  const inventory = (): Inventory => JSON.parse(readFileSync(`${ROOT}schemas/examples/inventory.json`, 'utf8'));
  const worst = inventory();
  worst.foundations = {
    identity: { identifies_from_auth: true, links_previous_id: false, uses_email: true, resets: [] },
    common_properties: [],
    consent: { gate: { present: true, closed_by_default: false, queues_before_consent: true }, bypasses: (['direct_sdk_call', 'emits_at_init', 'property_before_consent', 'third_party_sdk', 'other'] as const).map((kind) => ({ kind, location: { file: 'a.ts' } })) },
    test_data: { environment_property: false, detected_at_runtime: false, is_internal: false },
  };
  const blank = inventory();
  blank.mechanics = [];
  blank.foundations = {
    identity: { identifies_from_auth: null, uses_email: null, resets: [] },
    common_properties: null,
    consent: { gate: { present: null }, bypasses: [] },
    test_data: { environment_property: null, detected_at_runtime: null, is_internal: null },
  };
  for (const inv of [inventory(), worst, blank]) {
    for (const p of [project.plan, undefined]) assert.deepEqual(untranslated(textsOf(score({ mapping, named: named.events, plan: p, context: project.context, inventory: inv }))), []);
  }
  for (const d of [score({ mapping, named: named.events, plan: project.plan }), score({ mapping, named: named.events }), score({ mapping: badMapping, named: [], plan })]) {
    assert.deepEqual(untranslated(textsOf(d)), []);
  }
});

test('a long note is translated without trying the same text twice', () => {
  // Each "; " doubled the time: this note would have taken hours.
  const note = Array.from({ length: 40 }, (_, i) => `call ${i} sends before the result`).join('; ');
  const start = performance.now();
  assert.equal(toFrench(`fires before outcome at src/a.ts:12: ${note}`), `part avant le résultat (src/a.ts:12)\u00a0: ${note}`);
  assert.ok(performance.now() - start < 5000);
});

test('the longest match wins, nested texts are translated, and the texts of others are left alone', () => {
  assert.equal(toFrench(say('about', { subject: 'app_opened', message: say('core_not_sent') })), "app_opened\u00a0: un event du socle que l'app n'envoie pas");
  const outside = (value: string) => say('value_outside', { sent: 'entry_point', value, values: 'icon, link' });
  const french = (value: string) => `entry_point envoie «\u00a0${value}\u00a0», hors de la liste d'AREA (icon, link)`;
  assert.equal(toFrench(`app_opened: ${outside('siri')}; ${outside('push')}`), `app_opened\u00a0: ${french('siri')}\u00a0; ${french('push')}`);
  assert.equal(toFrench('Foundations: common properties incomplete'), 'Fondation «\u00a0propriétés communes\u00a0» incomplète');
  assert.equal(
    toFrench(`invite_shared: ${say('no_app_sharing')}`),
    "invite_shared\u00a0: l'app ne permet pas de la partager, ce qu'AREA attend de toutes les apps\u00a0: un bouton «\u00a0Partager l'app\u00a0» qui envoie le lien de la fiche du store suffit",
  );
  assert.equal(toFrench('skipped in the plan: The onboarding is a single screen.'), 'écarté dans le plan\u00a0: The onboarding is a single screen.');
  assert.equal(toFrench('Surfaces not traced: the widget, the share extension'), undefined);
  const { mapping, named, project } = runlog();
  const html = renderReport(score({ mapping, named: named.events, plan: project.plan, findings: checkPlan(mapping, named.events, project.plan) }), { lang: 'fr' });
  for (const english of ['Do new users', 'Number of', 'is not sent', 'required propert', 'no inventory']) assert.ok(!html.includes(english), english);
});
