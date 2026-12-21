import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { validateAgainst } from '../src/schemas.ts';
import type { Diagnostic, Inventory } from '../src/types.ts';
import { ROOT, RUNLOG } from './helpers.ts';

const cli = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args], { encoding: 'utf8' });

/**
 * The criterion of the change: an audit names the model the agent used and calls its score
 * indicative, in the diagnostic, the command line and the page.
 */
test('an audit names its model and calls its score indicative', () => {
  const dir = mkdtempSync(join(tmpdir(), 'area-core-indicative-'));
  const inventory: Inventory = JSON.parse(readFileSync(join(ROOT, 'schemas/examples/inventory.json'), 'utf8'));
  inventory.agent = { model: ' some-model-7 ' };
  writeFileSync(join(dir, 'inventory.json'), JSON.stringify(inventory));
  assert.deepEqual(validateAgainst('inventory', inventory), []);

  const score = cli('score', '--root', RUNLOG, '--inventory', join(dir, 'inventory.json'), '--out', join(dir, 'diagnostic.json'));
  assert.equal(score.status, 0, score.stderr);
  assert.match(score.stdout, /Indicative score: it starts from the audit's inventory, which a coding agent wrote \(model: some-model-7\)/);
  assert.doesNotMatch(score.stdout, /validated/);

  const diagnostic: Diagnostic = JSON.parse(readFileSync(join(dir, 'diagnostic.json'), 'utf8'));
  assert.deepEqual(validateAgainst('diagnostic', diagnostic), []);
  assert.deepEqual(diagnostic.agent, { model: 'some-model-7' }, 'the model, trimmed');

  for (const [lang, mention, model] of [
    ['en', 'Indicative score', 'model some-model-7'],
    ['fr', 'Score indicatif', 'modèle some-model-7'],
  ]) {
    const out = join(dir, `report.${lang}.html`);
    const report = cli('report', '--root', RUNLOG, '--diagnostic', join(dir, 'diagnostic.json'), '--inventory', join(dir, 'inventory.json'), '--lang', lang!, '--out', out);
    assert.equal(report.status, 0, report.stderr);
    const html = readFileSync(out, 'utf8');
    assert.ok(html.includes(`<strong>${mention}.</strong>`), `${lang}: the mention`);
    assert.ok(html.includes(model!), `${lang}: the model in the header line`);
  }
});

test('an inventory that does not name its model: indicative all the same, the model not named', () => {
  const dir = mkdtempSync(join(tmpdir(), 'area-core-indicative-'));
  const inventory: Inventory = JSON.parse(readFileSync(join(ROOT, 'schemas/examples/inventory.json'), 'utf8'));
  inventory.agent = { model: null };
  writeFileSync(join(dir, 'inventory.json'), JSON.stringify(inventory));
  const score = cli('score', '--root', RUNLOG, '--inventory', join(dir, 'inventory.json'), '--json');
  assert.equal(score.status, 0, score.stderr);
  assert.deepEqual((JSON.parse(score.stdout) as Diagnostic).agent, { model: null });
  assert.match(cli('score', '--root', RUNLOG, '--inventory', join(dir, 'inventory.json')).stdout, /\(model: not named\)/);
});

test('score without an inventory is deterministic: no model, no indicative mention', () => {
  const run = cli('score', '--root', RUNLOG, '--json');
  assert.equal(run.status, 0, run.stderr);
  const d: Diagnostic = JSON.parse(run.stdout);
  assert.equal(d.basis, 'catalog');
  assert.equal(d.agent, undefined);
  assert.doesNotMatch(cli('score', '--root', RUNLOG).stdout, /Indicative|model/i);
});
