import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkNames } from '../src/check-names.ts';
import { groupFindings } from '../src/findings.ts';
import { escapeHtml, renderReport } from '../src/report.ts';
import type { Diagnostic } from '../src/types.ts';
import { catalogOf, ROOT, RUNLOG } from './helpers.ts';

const example = (): Diagnostic => JSON.parse(readFileSync(join(ROOT, 'schemas/examples/diagnostic.json'), 'utf8'));

test('the page has every section, in order', () => {
  const html = renderReport(example(), { appName: 'Runlog' });
  const sections = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(sections, ['Pillars', 'Minimum Viable Tracking', 'Foundations', 'Your events against AREA', 'Events to fix', 'KPIs not fully measurable', 'Action plan', 'Your questions', 'Findings', 'Notes of the audit', "The app&#39;s own events"]);
  assert.match(html, /<title>Tracking audit · Runlog<\/title>/);
  for (const kpi of ['activation_rate', 'core_retention', 'core_usage_rate', 'recommendation_rate']) assert.ok(html.includes(kpi), kpi);
  assert.equal((html.match(/<details class="item"/g) ?? []).length, example().action_plan!.length);
});

test('the divergences of the inventory join the page', () => {
  const inventory = JSON.parse(readFileSync(join(ROOT, 'schemas/examples/inventory.json'), 'utf8'));
  const html = renderReport(example(), { inventory });
  assert.ok(html.includes('<h2>Divergences between the plan and the code</h2>'));
  assert.ok(html.includes('src/features/feedback/review.ts:9'));
});

test('a score from an inventory is indicative: the model, and a warning while it is not validated', () => {
  const html = renderReport(example());
  assert.ok(html.includes('<strong>Indicative score.</strong> It starts from the audit&#39;s inventory, which a coding agent wrote with the model example-model-1.'));
  assert.ok(html.includes('<div class="banner warn">! area-core has validated no model for audits yet'));
  assert.ok(html.includes('model example-model-1'), 'the model in the header line');
  const validated = example();
  validated.agent = { model: 'example-model-1', validated: true, recommended: ['example-model-1'] };
  const ok = renderReport(validated, { lang: 'fr' });
  assert.ok(ok.includes('<strong>Score indicatif.</strong>'), 'indicative whatever the model');
  assert.ok(ok.includes('example-model-1 est validé pour l&#39;audit'));
  assert.doesNotMatch(ok, /banner warn/);
  const among = example();
  among.agent = { model: 'example-model-1', validated: false, recommended: ['model-a', 'model-b'] };
  assert.ok(renderReport(among).includes('example-model-1 is not among the models area-core validated for audits: model-a, model-b.'));
});

test('a diagnostic from before the model was recorded is indicative too, its model not named', () => {
  const d = example();
  delete d.agent;
  const html = renderReport(d);
  assert.ok(html.includes('<strong>Indicative score.</strong>'));
  assert.ok(html.includes('with a model the inventory does not name'));
  assert.ok(html.includes('model not named'));
});

test('a score from the catalog alone is not indicative and names no model', () => {
  const d = example();
  d.basis = 'catalog';
  delete d.agent;
  const html = renderReport(d);
  assert.doesNotMatch(html, /Indicative score|not named|banner warn/);
});

test('the page is self-contained: no external resource, no script', () => {
  const html = renderReport(example());
  assert.doesNotMatch(html, /<(script|link|img|iframe)\b/i);
  assert.doesNotMatch(html, /(src|href)\s*=\s*["']?https?:/i);
  assert.doesNotMatch(html, /url\(/i);
});

test('every text of the diagnostic is escaped', () => {
  const d = example();
  d.summary = '<script>alert(1)</script> & "quotes"';
  d.action_plan![0]!.code = '</pre><img src=x onerror=alert(1)>';
  const html = renderReport(d);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;'));
  assert.ok(!html.includes('<img src=x'));
  assert.equal(escapeHtml(`<a href='x'>`), '&lt;a href=&#39;x&#39;&gt;');
});

test('French labels, with a non-breaking space before a colon', () => {
  const html = renderReport(example(), { lang: 'fr' });
  assert.match(html, /<html lang="fr">/);
  assert.ok(html.includes('<h2>Fondations</h2>'));
  assert.ok(html.includes('non mesurable'));
  assert.ok(html.includes('Se lit avec :'));
});

test('area-core report writes the page next to the diagnostic', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'area-core-report-')), 'report.html');
  const run = spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), 'report', '--root', RUNLOG, '--diagnostic', join(ROOT, 'schemas/examples/diagnostic.json'), '--out', out, '--lang', 'fr'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(readFileSync(out, 'utf8'), /<title>Audit du tracking · Runlog<\/title>/);
  const bad = spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), 'report', '--root', RUNLOG, '--lang', 'de'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
});

test('with a projection: today and with the proposed mapping, side by side', () => {
  const html = renderReport(example());
  assert.match(html, /Proposed mapping: the verdicts &quot;with the proposed mapping&quot; are those the legacy list \.area\/legacy\.proposed\.yaml would give/);
  const advocacy = html.slice(html.indexOf('<h3>Advocacy</h3>'), html.indexOf('</div></div>', html.indexOf('<h3>Advocacy</h3>')));
  assert.match(advocacy, /today<\/span> <span class="badge bad">not measurable<\/span> → <span class="small">with the proposed mapping<\/span> <span class="badge mid">partial<\/span>/);
  assert.match(html, /with the proposed mapping: 4 of 10 expected events correct/);
  const kpis = html.slice(html.indexOf('<h2>KPIs not fully measurable</h2>'), html.indexOf('<h2>Action plan</h2>'));
  assert.ok(kpis.includes('<th>with the proposed mapping</th>'));
});

test('without a projection: one verdict per pillar, no mapping column', () => {
  const d = example();
  delete d.projection;
  const html = renderReport(d);
  assert.doesNotMatch(html, /with the proposed mapping/);
  assert.match(html, /The expected AREA events no event of the app fills\./);
});

test('your events against AREA: grouped by status, then what is still missing', () => {
  const html = renderReport(example());
  const section = html.slice(html.indexOf('<h2>Your events against AREA</h2>'), html.indexOf('<h2>Events to fix</h2>')).replaceAll('<wbr>', '');
  const order = [...section.matchAll(/<td class="name"><code>([^<]+)<\/code>/g)].map((m) => m[1]);
  assert.deepEqual(order.slice(-2), ['paywall_shown', 'streak_lost'], "the app's own events come last, by name");
  assert.ok(order.indexOf('ShareTapped') < order.indexOf('paywall_shown'), 'a proposed event comes before the app\'s own');
  const statuses = [...section.matchAll(/<span class="badge (\w+)">([^<]+)<\/span>/g)].map((m) => m[2]);
  const rank = { AREA: 0, mapped: 1, proposed: 2, 'the app&#39;s own': 3, 'to rename or map': 4 } as Record<string, number>;
  assert.deepEqual(statuses, [...statuses].sort((a, b) => rank[a]! - rank[b]!), 'grouped in status order');
  assert.ok(section.includes('<code>streak_lost</code> <span class="small">(defined, never called)</span>'));
  assert.ok(section.includes('<h3>Still missing</h3>'));
  assert.ok(section.includes('<p><code>satisfaction_prompt_answered</code></p>'));
});

test('the banner of an extracted catalog says what it could not read', () => {
  const html = renderReport(example(), { lang: 'fr' });
  assert.ok(html.includes("Le catalogue d&#39;events a été extrait du code par area-core 0.4.0\u00a0: 1 appel(s) non résolu(s), 1 event(s) défini(s) dans du code que rien n&#39;appelle, 2 propriété(s) sans type visible."));
  assert.ok(html.includes('<h2>Vos events face à AREA</h2>'));
});

test('names that break the same rule make one entry, with the vocabulary said once', () => {
  const { findings } = checkNames(catalogOf({ name: 'run_saved', params: [] }, { name: 'ShareTapped', params: [] }, { name: 'shoe_removed', params: [] }));
  const groups = groupFindings(findings);
  assert.equal(findings.length, 4, 'one finding per name in --json and the diagnostic');
  assert.deepEqual(groups.map((g) => [g.code, g.names]), [['object_verb', ['run_saved', 'ShareTapped', 'shoe_removed']], ['pattern', undefined]]);
  assert.deepEqual(groupFindings(findings.slice(0, 1)), findings.slice(0, 1), 'a single name keeps its own message');
  for (const lang of ['en', 'fr'] as const) {
    const html = renderReport({ ...example(), findings }, { lang });
    assert.equal((html.match(/started, completed, failed/g) ?? []).length, 1);
    assert.ok(html.includes('<code>run_saved</code>, <code>ShareTapped</code>, <code>shoe_removed</code>'));
  }
});

test('events to fix: names on one line, and no Surfaces column when none was traced', () => {
  const d = example();
  const section = (html: string) => html.slice(html.indexOf('<h2>Events to fix</h2>'), html.indexOf('<h2>KPIs not fully measurable</h2>'));
  assert.ok(section(renderReport(d)).includes('<th>Surfaces</th>'));
  for (const x of d.events) delete x.surfaces_expected;
  const html = renderReport(d);
  assert.ok(!section(html).includes('<th>Surfaces</th>'));
  assert.match(html, /td\.name\{white-space:nowrap\}/);
  assert.ok(section(html).includes('<td class="name"><code>satisfaction_<wbr>prompt_<wbr>answered</code>'));
});

test('the mechanics nothing shows are listed as not known', () => {
  const d = example();
  assert.doesNotMatch(renderReport(d), /Mechanics not known/);
  d.mechanics.find((m) => m.id === 'referral')!.present = null;
  assert.match(renderReport(d), /Mechanics not known: <code>referral<\/code>\. Their events are left out of the score/);
});
