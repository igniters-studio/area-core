import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { escapeHtml, renderReport } from '../src/report.ts';
import type { Diagnostic } from '../src/types.ts';
import { ROOT, RUNLOG } from './helpers.ts';

const example = (): Diagnostic => JSON.parse(readFileSync(join(ROOT, 'schemas/examples/diagnostic.json'), 'utf8'));

test('the page has every section, in order', () => {
  const html = renderReport(example(), { appName: 'Runlog' });
  const sections = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(sections, ['Pillars', 'Minimum Viable Tracking', 'Foundations', 'Events to fix', 'KPIs not fully measurable', 'Action plan', 'Your questions', 'Findings', 'Notes of the audit', "The app&#39;s own events"]);
  assert.match(html, /<title>Tracking audit · Runlog<\/title>/);
  for (const kpi of ['activation_rate', 'core_retention', 'core_usage_rate', 'advocacy_intent_rate']) assert.ok(html.includes(kpi), kpi);
  assert.equal((html.match(/<details class="item"/g) ?? []).length, example().action_plan!.length);
});

test('the divergences of the inventory join the page', () => {
  const inventory = JSON.parse(readFileSync(join(ROOT, 'schemas/examples/inventory.json'), 'utf8'));
  const html = renderReport(example(), { inventory });
  assert.ok(html.includes('<h2>Divergences between the plan and the code</h2>'));
  assert.ok(html.includes('src/features/feedback/review.ts:9'));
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
