import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkNames } from '../src/check-names.ts';
import { mvtGaps } from '../src/diagnostic.ts';
import { groupFindings } from '../src/findings.ts';
import { toFrench } from '../src/messages.ts';
import { escapeHtml, renderReport } from '../src/report.ts';
import { validateAgainst } from '../src/schemas.ts';
import type { Diagnostic, Finding } from '../src/types.ts';
import { catalogOf, ROOT, RUNLOG } from './helpers.ts';

const example = (): Diagnostic => JSON.parse(readFileSync(join(ROOT, 'schemas/examples/diagnostic.json'), 'utf8'));

test('the page has every section, in order', () => {
  const html = renderReport(example(), { appName: 'Runlog' });
  const sections = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(sections, ['Minimum Viable Tracking', 'Pillars', 'Action plan', 'Your questions', 'Details', 'Events to fix', 'KPIs not fully measurable', 'Foundations', 'Your events against AREA', "The app&#39;s own events", 'Findings', 'Notes of the audit']);
  assert.equal((html.match(/<details class="section"/g) ?? []).length, 7, 'every section after Details is folded');
  assert.doesNotMatch(html, /<details class="section" open/);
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

test('a score from an inventory is indicative, with its model', () => {
  const html = renderReport(example());
  assert.ok(html.includes('<strong>Indicative score.</strong> It starts from the audit&#39;s inventory, which a coding agent wrote with the model example-model-1.'));
  assert.ok(html.includes('model example-model-1'), 'the model in the header line');
  const fr = renderReport(example(), { lang: 'fr' });
  assert.ok(fr.includes('<strong>Score indicatif.</strong> Il part de l&#39;inventaire de l&#39;audit, écrit par un agent de code avec le modèle example-model-1.'));
  assert.ok(fr.includes('modèle example-model-1'));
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
  assert.doesNotMatch(html, /Indicative score|not named/);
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
  const kpis = html.slice(html.indexOf('<h2>KPIs not fully measurable</h2>'), html.indexOf('<h2>Foundations</h2>'));
  assert.ok(kpis.includes('<th>with the proposed mapping</th>'));
});

test('without a projection: one verdict per pillar, no mapping column', () => {
  const d = example();
  delete d.projection;
  const html = renderReport(d);
  assert.doesNotMatch(html, /with the proposed mapping/);
  assert.match(html, /The expected AREA events no event of the app fills\./);
});

test('a projection that changes no verdict: said once, no verdict shown twice', () => {
  const d = example();
  d.projection = { ...d.projection!, score: structuredClone(d.score), kpis: [] };
  const html = renderReport(d);
  assert.match(html, /the legacy list \.area\/legacy\.proposed\.yaml changes no verdict/);
  assert.doesNotMatch(html, /<th>with the proposed mapping<\/th>/);
  assert.doesNotMatch(html, /<span class="small">with the proposed mapping<\/span>/);
});

test('your events against AREA: grouped by status, then what is still missing', () => {
  const html = renderReport(example());
  const section = html.slice(html.indexOf('<h2>Your events against AREA</h2>'), html.indexOf('<h2>The app&#39;s own events</h2>')).replaceAll('<wbr>', '');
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

test('the total comes with what the rest is made of', () => {
  const d = example();
  const html = renderReport(d);
  const gaps = Object.fromEntries(mvtGaps(d.events).map((g) => [g.verdict, g.count]));
  assert.equal(Object.values(gaps).reduce((a, b) => a + b, 0), d.score.mvt.expected - d.score.mvt.correct, 'the breakdown adds up to the total');
  const card = html.slice(html.indexOf('<h2>Minimum Viable Tracking</h2>'), html.indexOf('<h2>Pillars</h2>'));
  assert.ok(card.includes(`<span class="badge bad">${gaps.missing} missing</span> <span class="small">nothing is sent.</span>`));
  assert.ok(card.includes(`<span class="badge bad">${gaps.wrong} wrong</span>`));
});

test('actions carry their number; a diagnostic from before 0.6.0 is numbered by rank', () => {
  const numbers = (d: Diagnostic) => [...renderReport(d).matchAll(/<span class="num">([^<]+)<\/span>/g)].map((m) => m[1]);
  const d = example();
  assert.deepEqual(numbers(d), ['A1', 'A2', 'A3', 'A4', 'A5']);
  // The next audit: A1 is done, A3 now comes first, A6 is new. Each keeps its number.
  d.action_plan = [{ ...d.action_plan![1]!, rank: 2 }, { ...d.action_plan![2]!, rank: 1 }, { ...d.action_plan![3]!, id: 'A6', rank: 3 }];
  d.questions = [];
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  assert.deepEqual(numbers(d), ['A3', 'A2', 'A6']);

  const old = example();
  old.version = '0.5.0';
  old.action_plan!.forEach((a) => (a.id = `fix-${a.rank}`));
  old.questions![0]!.unlocked_by = ['fix-2'];
  assert.deepEqual(validateAgainst('diagnostic', old), []);
  assert.deepEqual(numbers(old), ['A1', 'A2', 'A3', 'A4', 'A5']);
  assert.ok(renderReport(old).includes('Unlocked by: A2'));
});

test('from 0.6.0 on, validate refuses an unnumbered action, a number used twice and a KPI with nothing to improve', () => {
  const issues = (change: (d: Diagnostic) => void) => {
    const d = example();
    change(d);
    return validateAgainst('diagnostic', d);
  };
  assert.deepEqual(issues(() => {}), []);
  assert.match(issues((d) => (d.action_plan![0]!.id = 'consent-gate')).join(), /\/action_plan\/0\/id must match pattern/);
  assert.match(issues((d) => (d.action_plan![1]!.id = 'A1')).join(), /A1 is used twice/);
  assert.match(issues((d) => (d.action_plan![0]!.kpis = ['nps'])).join(), /nps is not_applicable: an action improves only a KPI/);
  assert.match(issues((d) => (d.questions![0]!.unlocked_by = ['A9'])).join(), /A9 is not an action of the plan/);
});

test('an action never says it improves a KPI that does not apply', () => {
  const d = example();
  d.version = '0.5.0';
  d.action_plan![0]!.kpis = ['nps', 'recommendation_rate'];
  d.action_plan![0]!.events = ['nps_answered', 'invite_shared'];
  const html = renderReport(d);
  const item = html.slice(html.indexOf('<span class="num">A1</span>'), html.indexOf('<span class="num">A2</span>'));
  assert.match(item, /Improves:<\/strong> <code>recommendation_rate<\/code>, <code>invite_shared<\/code><\/p>/);
});

test('a missing question is said once, not on every row', () => {
  const d = example();
  const own = (section: string) => section.slice(section.indexOf('<h2>The app&#39;s own events</h2>'), section.indexOf('<h2>Findings</h2>'));
  d.app_events = ['one_saved', 'two_saved', 'three_saved'].map((name) => ({ name, status: 'app_defined', question: null }));
  assert.equal((own(renderReport(d)).match(/No question is written in the plan/g) ?? []).length, 1);
  d.unchecked = ['plan'];
  const html = own(renderReport(d));
  assert.equal((html.match(/There is no tracking plan yet/g) ?? []).length, 1);
  assert.ok(html.includes('<code>one_saved</code>, <code>two_saved</code>, <code>three_saved</code>'));
  assert.doesNotMatch(html, /<table>/);
});

test('without an action plan, the events to fix are open', () => {
  const d = example();
  delete d.action_plan;
  delete d.questions;
  assert.ok(renderReport(d).includes('<details class="section" open><summary><h2>Events to fix</h2>'));
});

test('own events without a question make one finding on screen', () => {
  const finding = (name: string): Finding => ({ severity: 'warning', check: 'plan', code: 'app_event_undocumented', subject: name, message: `${name} is the app's own event, and the plan writes no question it answers` });
  const groups = groupFindings([finding('one_saved'), finding('two_saved')]);
  assert.deepEqual(groups.map((g) => g.names), [['one_saved', 'two_saved']]);
  assert.ok(toFrench(groups[0]!.message)?.startsWith("2 events propres à l'app n'ont aucune question"));
});
