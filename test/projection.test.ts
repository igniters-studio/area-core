import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { validateAgainst } from '../src/schemas.ts';
import type { Diagnostic } from '../src/types.ts';
import { ROOT } from './helpers.ts';

const LEGACY_APP = fileURLToPath(new URL('./fixtures/legacy-app/', import.meta.url));
const cli = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args], { encoding: 'utf8' });

const DRAFT = `area_version: 0.3.1
adopted_at: 2026-12-04
events:
  # The core action: a runner adds a shoe to log its runs.
  shoe_added:
    as: core_action_completed
`;

/** A copy of the legacy-app fixture with its extracted catalog, and the files given. */
function app(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'area-core-projection-'));
  cpSync(LEGACY_APP, root, { recursive: true });
  assert.equal(cli('catalog', '--root', root).status, 0);
  mkdirSync(join(root, '.area'), { recursive: true });
  for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text);
  return root;
}

function scoreOf(root: string, ...args: string[]): Diagnostic {
  const run = cli('score', '--root', root, '--json', ...args);
  assert.equal(run.status, 0, run.stderr);
  const d = JSON.parse(run.stdout) as Diagnostic;
  assert.deepEqual(validateAgainst('diagnostic', d), []);
  return d;
}

test('projection: the draft legacy list changes the verdicts it would unlock, and names what still lacks', () => {
  const d = scoreOf(app({ '.area/legacy.draft.yaml': DRAFT }));
  assert.equal(d.score.pillars.engagement.verdict, 'not_measurable', 'today, the draft is not the app\'s list');
  const p = d.projection!;
  assert.equal(p.legacy, '.area/legacy.draft.yaml');
  assert.equal(p.score.pillars.engagement.verdict, 'partial', 'no plan yet: the core action is not written down');
  assert.deepEqual(
    p.kpis.filter((k) => k.reference).map((k) => [k.id, k.verdict, k.projected]),
    [
      ['core_usage_rate', 'not_measurable', 'partial'],
      ['core_retention', 'not_measurable', 'partial'],
    ],
  );
  assert.ok(p.kpis.every((k) => k.verdict !== k.projected), 'only the KPIs that change');
  assert.deepEqual(p.missing, ['aha_moment_reached']);
});

test('projection: catalog_events says how each event stands, proposed included', () => {
  const d = scoreOf(app({ '.area/legacy.draft.yaml': DRAFT }));
  const by = Object.fromEntries(d.catalog_events!.map((e) => [e.name, e]));
  assert.deepEqual(by.shoe_added, { name: 'shoe_added', status: 'proposed', fills: 'core_action_completed' });
  assert.deepEqual(by.app_opened, { name: 'app_opened', status: 'area', fills: 'app_opened' });
  assert.equal(by.paywall_viewed!.status, 'app_defined');
  assert.equal(by.shoe_retired!.unreferenced, true);
  assert.deepEqual(d.extraction, { tool: d.extraction!.tool, unresolved: 1, unreferenced: 1, untyped: 0 });
});

test('projection: none without a draft, and none once the app has its validated list', () => {
  assert.equal(scoreOf(app()).projection, undefined);
  const validated = DRAFT.replace('shoe_added', 'paywall_viewed');
  const d = scoreOf(app({ '.area/legacy.draft.yaml': DRAFT, '.area/legacy.yaml': validated }));
  assert.equal(d.projection, undefined, 'the draft is read only while there is no .area/legacy.yaml');
  assert.equal(d.catalog_events!.find((e) => e.name === 'shoe_added')!.status, 'error');
  assert.deepEqual(d.catalog_events!.find((e) => e.name === 'paywall_viewed'), { name: 'paywall_viewed', status: 'legacy', fills: 'core_action_completed' });
});

test('projection: --legacy projects an explicit list, even next to a validated one', () => {
  const root = app({ '.area/legacy.yaml': DRAFT.replace('shoe_added', 'paywall_viewed') });
  const elsewhere = join(mkdtempSync(join(tmpdir(), 'area-core-projection-')), 'mine.yaml');
  writeFileSync(elsewhere, DRAFT);
  const d = scoreOf(root, '--legacy', elsewhere);
  assert.ok(d.projection, 'projected with the list given');
  assert.equal(d.catalog_events!.find((e) => e.name === 'shoe_added')!.status, 'proposed');
});

test('projection: a broken draft warns and projects nothing; a missing --legacy is an error', () => {
  const root = app({ '.area/legacy.draft.yaml': DRAFT.replace('core_action_completed', 'no_such_event') });
  const d = scoreOf(root);
  assert.equal(d.projection, undefined);
  const finding = d.findings.find((f) => f.code === 'invalid_legacy_draft')!;
  assert.equal(finding.severity, 'warning', 'a draft is a proposal: it does not fail check');
  const check = JSON.parse(cli('check', 'names', '--root', root, '--json').stdout) as { findings: Diagnostic['findings'] };
  assert.equal(check.findings.find((f) => f.code === 'invalid_legacy_draft')!.severity, 'warning');
  const missing = scoreOf(app(), '--legacy', join(tmpdir(), 'area-core-no-such-list.yaml'));
  assert.ok(missing.findings.some((f) => f.severity === 'error' && f.code === 'unreadable_file'));
});

test('projection: a draft that fills an event the app already sends, or names an absent one, warns on the draft', () => {
  const wrong = `${DRAFT}  paywall_viewed:
    as: app_opened
  no_such_app_event:
    as: invite_shared
`;
  const root = app({ '.area/legacy.draft.yaml': wrong });
  const d = scoreOf(root);
  assert.ok(!d.findings.some((f) => f.code === 'filled_twice' || f.code === 'legacy_not_sent'), 'the codes of the validated list, which area-fix fixes in the code');
  const twice = d.findings.find((f) => f.code === 'proposed_filled_twice')!;
  assert.equal(twice.severity, 'warning', 'the draft is a proposal: it does not fail check');
  assert.match(twice.message, /^In \.area\/legacy\.draft\.yaml, not yet validated: app_opened is sent twice/);
  const absent = d.findings.find((f) => f.code === 'proposed_legacy_not_sent')!;
  assert.match(absent.message, /^In \.area\/legacy\.draft\.yaml, not yet validated: .*no_such_app_event/);
  const check = JSON.parse(cli('check', 'names', '--root', root, '--json').stdout) as { findings: Diagnostic['findings'] };
  const draft = check.findings.filter((f) => f.code.startsWith('proposed_'));
  assert.deepEqual(draft.map((f) => f.severity), ['warning', 'warning'], 'check names says it too, as warnings');
});

test('projection: --legacy on the validated list repeats none of its findings, and calls nothing unvalidated', () => {
  const validated = `${DRAFT.replace('shoe_added', 'paywall_viewed')}  no_such_app_event:
    as: invite_shared
`;
  const root = app({ '.area/legacy.yaml': validated });
  const d = scoreOf(root, '--legacy', join(root, '.area/legacy.yaml'));
  assert.ok(d.projection, 'projected with the list given');
  assert.equal(d.findings.filter((f) => f.code === 'legacy_not_sent').length, 1, "today's finding");
  assert.equal(d.findings.filter((f) => f.code.startsWith('proposed_')).length, 0, 'not said twice');
  const elsewhere = join(mkdtempSync(join(tmpdir(), 'area-core-projection-')), 'mine.yaml');
  writeFileSync(elsewhere, `${DRAFT}  other_app_event:
    as: invite_shared
`);
  const other = scoreOf(root, '--legacy', elsewhere).findings.find((f) => f.code === 'proposed_legacy_not_sent')!;
  assert.match(other.message, /, projected: .*other_app_event/);
  assert.doesNotMatch(other.message, /not yet validated/, 'only the draft is said not yet validated');
});

test('projection: an older diagnostic, without the 0.3.0 blocks, stays valid', () => {
  const old = JSON.parse(readFileSync(join(ROOT, 'schemas/examples/diagnostic.json'), 'utf8'));
  delete old.catalog_events;
  delete old.extraction;
  delete old.projection;
  old.version = '0.2.0';
  assert.deepEqual(validateAgainst('diagnostic', old), []);
});
