import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { MODEL_TASKS, modelStatus, recommendedModels, VALIDATED_MODELS } from '../src/models.ts';
import type { ValidatedModel } from '../src/models.ts';
import { validateAgainst } from '../src/schemas.ts';
import type { Diagnostic, Inventory } from '../src/types.ts';
import { ROOT, RUNLOG } from './helpers.ts';

const cli = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args], { encoding: 'utf8' });

test('models: no model is validated until the evals of the skills justify one', () => {
  // A model enters the list only with the evals that validate it: none exist yet.
  assert.deepEqual(VALIDATED_MODELS, []);
  for (const task of MODEL_TASKS) {
    const s = modelStatus('any-model', task);
    assert.deepEqual([s.validated, s.recommended], [false, []]);
    assert.match(s.message, new RegExp(`validated no model for the ${task} task yet`));
    assert.match(s.advice!, /Nothing stops the skill/);
  }
  assert.match(modelStatus('any-model', 'audit').advice!, /read its score as indicative/);
  assert.match(modelStatus('any-model', 'fix').advice!, /review what it writes/);
  assert.match(modelStatus(undefined, 'audit').message, /the model, which the agent did not name, is not validated either/);
});

test('models: with a list, a model is validated for its tasks only, its id read without case or spaces', () => {
  const list: ValidatedModel[] = [{ id: 'model-a', tasks: ['audit', 'fix'], evals: 'https://example.com/evals' }];
  assert.deepEqual(recommendedModels('audit', list), ['model-a']);
  assert.deepEqual(recommendedModels('plan', list), []);
  const ok = modelStatus(' Model-A ', 'audit', list);
  assert.deepEqual([ok.model, ok.validated], ['Model-A', true]);
  assert.match(ok.message, /is validated for the audit task/);
  assert.equal(ok.advice, undefined);
  const other = modelStatus('model-b', 'audit', list);
  assert.equal(other.validated, false);
  assert.match(other.message, /model-b is not among the models area-core validated for the audit task \(model-a\)/);
  assert.equal(modelStatus('model-a', 'plan', list).validated, false, 'not validated for a task it was not evaluated on');
  const unnamed = modelStatus('  ', 'audit', list);
  assert.deepEqual([unnamed.model, unnamed.validated], [null, false]);
  assert.match(unnamed.message, /did not name its model/);
});

test('models: the command line says what is validated and never fails on a model', () => {
  const all = cli('models');
  assert.equal(all.status, 0);
  assert.match(all.stdout, /^plan {3}validated: none yet$/m);
  assert.match(all.stdout, /^audit {2}validated: none yet$/m);
  const one = cli('models', 'some-model', '--task', 'audit', '--json');
  assert.equal(one.status, 0);
  const json = JSON.parse(one.stdout);
  assert.equal(json.model, 'some-model');
  assert.deepEqual(json.tasks.map((t: { task: string; validated: boolean }) => [t.task, t.validated]), [['audit', false]]);
  assert.equal(cli('models', '--task', 'deploy').status, 2);
});

/**
 * The criterion of the change: an audit run with a model absent from the list shows the warning,
 * the model used and the mention that the score is indicative, in the diagnostic, the command line
 * and the page.
 */
test('an audit with a model absent from the list: warning, model and indicative score', () => {
  const dir = mkdtempSync(join(tmpdir(), 'area-core-models-'));
  const inventory: Inventory = JSON.parse(readFileSync(join(ROOT, 'schemas/examples/inventory.json'), 'utf8'));
  inventory.agent = { model: 'unlisted-model-7' };
  writeFileSync(join(dir, 'inventory.json'), JSON.stringify(inventory));
  assert.deepEqual(validateAgainst('inventory', inventory), []);

  const score = cli('score', '--root', RUNLOG, '--inventory', join(dir, 'inventory.json'), '--out', join(dir, 'diagnostic.json'));
  assert.equal(score.status, 0, score.stderr);
  assert.match(score.stdout, /Indicative score: it starts from the audit's inventory, which a coding agent wrote \(model: unlisted-model-7\)/);
  assert.match(score.stdout, /^! area-core has validated no model for the audit task yet: .*unlisted-model-7 is not validated either/m);

  const diagnostic: Diagnostic = JSON.parse(readFileSync(join(dir, 'diagnostic.json'), 'utf8'));
  assert.deepEqual(validateAgainst('diagnostic', diagnostic), []);
  assert.deepEqual(diagnostic.agent, { model: 'unlisted-model-7', validated: false, recommended: [] });

  for (const [lang, mention, warning] of [
    ['en', 'Indicative score', 'is not validated either'],
    ['fr', 'Score indicatif', 'unlisted-model-7 n&#39;est donc pas validé non plus'],
  ]) {
    const out = join(dir, `report.${lang}.html`);
    const report = cli('report', '--root', RUNLOG, '--diagnostic', join(dir, 'diagnostic.json'), '--inventory', join(dir, 'inventory.json'), '--lang', lang!, '--out', out);
    assert.equal(report.status, 0, report.stderr);
    const html = readFileSync(out, 'utf8');
    assert.ok(html.includes(`<strong>${mention}.</strong>`), `${lang}: the mention`);
    assert.ok(html.includes('unlisted-model-7'), `${lang}: the model`);
    assert.ok(html.includes(warning!), `${lang}: the warning`);
    assert.match(html, /<div class="banner warn">! /);
  }
});

test('score without an inventory is deterministic: no model, no indicative mention', () => {
  const run = cli('score', '--root', RUNLOG, '--json');
  assert.equal(run.status, 0, run.stderr);
  const d: Diagnostic = JSON.parse(run.stdout);
  assert.equal(d.basis, 'catalog');
  assert.equal(d.agent, undefined);
  assert.doesNotMatch(cli('score', '--root', RUNLOG).stdout, /Indicative|model/i);
});
