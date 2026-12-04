import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { validateAgainst } from '../src/schemas.ts';
import { ROOT, RUNLOG } from './helpers.ts';

const cli = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args], { encoding: 'utf8' });

test('check names and check plan fail on errors, with exit code 1', () => {
  const names = cli('check', 'names', '--root', RUNLOG);
  assert.equal(names.status, 1);
  assert.match(names.stdout, /10 events \(7 area, 1 legacy, 1 app_defined, 1 error\)/);
  const plan = cli('check', 'plan', '--root', RUNLOG, '--json');
  assert.equal(plan.status, 1);
  assert.ok(JSON.parse(plan.stdout).findings.some((f: { code: string }) => f.code === 'event_missing'));
});

test('score writes a valid diagnostic and exits 0', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'area-core-cli-')), 'diagnostic.json');
  const run = cli('score', '--root', RUNLOG, '--inventory', join(ROOT, 'schemas/examples/inventory.json'), '--out', out);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Minimum Viable Tracking: 4\/9/);
  assert.deepEqual(validateAgainst('diagnostic', JSON.parse(readFileSync(out, 'utf8'))), []);
});

test('paths given on the command line are read from the current folder, not from --root', () => {
  const here = mkdtempSync(join(tmpdir(), 'area-core-cli-'));
  copyFileSync(join(RUNLOG, '.area/catalog.json'), join(here, 'catalog.json'));
  copyFileSync(join(ROOT, 'schemas/examples/inventory.json'), join(here, 'inventory.json'));
  const run = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args], { encoding: 'utf8', cwd: here });
  const score = run('score', '--root', RUNLOG, '--catalog', 'catalog.json', '--inventory', 'inventory.json', '--out', 'diagnostic.json');
  assert.equal(score.status, 0, score.stderr);
  assert.ok(existsSync(join(here, 'diagnostic.json')));
  assert.ok(!existsSync(join(RUNLOG, 'diagnostic.json')));
  const scan = run('scan', '--root', RUNLOG, '--catalog', 'catalog.json', '--inventory', 'skeleton.json');
  assert.equal(scan.status, 0, scan.stderr);
  assert.ok(existsSync(join(here, 'skeleton.json')));
  assert.ok(!existsSync(join(RUNLOG, 'skeleton.json')));
});

test('validate: a proposed legacy list goes through AREA’s validator too', () => {
  const dir = mkdtempSync(join(tmpdir(), 'area-core-cli-'));
  const draft = join(dir, 'legacy.draft.yaml');
  copyFileSync(join(ROOT, 'schemas/examples/legacy.yaml'), draft);
  const ok = cli('validate', draft);
  assert.equal(ok.status, 0, ok.stdout);
  assert.match(ok.stdout, /legacy\.draft\.yaml \(AREA \d+\.\d+\.\d+ legacy list\)/);
});

test('validate: the schemas of area-core, and AREA’s validator for a legacy list', () => {
  const ok = cli('validate', join(ROOT, 'schemas/examples/plan.yaml'), join(ROOT, 'schemas/examples/legacy.yaml'));
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /legacy list/);
  assert.equal(cli('validate', join(ROOT, 'package.json')).status, 1);
});

test('usage errors exit with 2', () => {
  assert.equal(cli('frobnicate').status, 2);
  assert.equal(cli('check', 'everything', '--root', RUNLOG).status, 2);
  assert.equal(cli('check', '--root', tmpdir()).status, 2, 'no catalog');
  assert.equal(cli('--nope').status, 2);
  assert.equal(cli().status, 2);
});

test('scan --changed --hook never fails and stays silent outside a change', () => {
  const run = spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), 'scan', '--changed', '--hook'], {
    input: JSON.stringify({ stop_hook_active: false, cwd: tmpdir() }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: tmpdir() },
  });
  assert.equal(run.status, 0);
  assert.equal(run.stdout, '');
});

test('--version names area-core and AREA', () => {
  assert.match(cli('--version').stdout, /^area-core \d+\.\d+\.\d+ \(AREA 0\.3\.1\)/);
});
