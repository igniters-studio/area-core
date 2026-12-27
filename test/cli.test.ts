import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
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
  assert.match(run.stdout, /Minimum Viable Tracking: 4\/10 expected events correct \(\d+ missing, \d+ incomplete, \d+ with a coverage gap, \d+ wrong\)/);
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

test('check --plan-optional drops the no_plan warning of a repo without a plan, and nothing else', () => {
  const here = mkdtempSync(join(tmpdir(), 'area-core-cli-'));
  copyFileSync(join(RUNLOG, '.area/catalog.json'), join(here, 'event-catalog.json'));
  const findings = (...args: string[]) => {
    const run = cli('check', '--root', here, '--catalog', join(here, 'event-catalog.json'), '--json', ...args);
    return (JSON.parse(run.stdout).findings as { code: string; subject: string }[]).map((f) => `${f.code}:${f.subject}`);
  };
  const without = findings();
  assert.ok(without.includes('no_plan:.area/plan.yaml'), 'without the option, no_plan stays');
  const optional = findings('--plan-optional');
  assert.ok(!optional.includes('no_plan:.area/plan.yaml'));
  assert.deepEqual(optional, without.filter((f) => f !== 'no_plan:.area/plan.yaml'), 'every other finding stays');
  const text = cli('check', '--root', here, '--catalog', join(here, 'event-catalog.json'), '--plan-optional');
  assert.doesNotMatch(text.stdout, /no tracking plan/);
});

test('check --plan-optional changes nothing when the plan exists', () => {
  const findings = (...args: string[]) => {
    const run = cli('check', 'plan', '--root', RUNLOG, '--json', ...args);
    return { status: run.status, findings: JSON.parse(run.stdout).findings };
  };
  assert.deepEqual(findings('--plan-optional'), findings());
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
  assert.match(cli('--version').stdout, /^area-core \d+\.\d+\.\d+ \(AREA 0\.5\.0\)/);
});

test('report prints the numbered action plan', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'area-core-cli-')), 'report.html');
  const run = cli('report', '--root', RUNLOG, '--diagnostic', join(ROOT, 'schemas/examples/diagnostic.json'), '--out', out);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Action plan, 5 item\(s\):\n  A1  .+\n  A2  .+\n  A3  .+\n  A4  .+\n  A5  .+\nTo apply one, in Claude Code: "Fix A1 of the audit"/);
});

test('report keeps the language of the page it replaces, unless --lang says otherwise', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'area-core-cli-')), 'report.html');
  const report = (...args: string[]) => {
    const run = cli('report', '--root', RUNLOG, '--diagnostic', join(ROOT, 'schemas/examples/diagnostic.json'), '--out', out, ...args);
    assert.equal(run.status, 0, run.stderr);
    return /<html lang="(\w+)">/.exec(readFileSync(out, 'utf8'))?.[1];
  };
  assert.equal(report(), 'en', 'a first page');
  assert.equal(report('--lang', 'fr'), 'fr');
  assert.equal(report(), 'fr');
  assert.equal(report('--lang', 'en'), 'en');
});

test('score without --inventory says an audit exists, and how to read its score', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'area-core-cli-')), 'app');
  cpSync(RUNLOG, root, { recursive: true });
  const run = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), 'score', ...args], { encoding: 'utf8', cwd: root });
  assert.doesNotMatch(run().stdout, /not the audit/, 'no audit, nothing to say');
  mkdirSync(join(root, '.area/audit'), { recursive: true });
  copyFileSync(join(ROOT, 'schemas/examples/inventory.json'), join(root, '.area/audit/inventory.json'));
  assert.match(run().stdout, /its total can differ from the report's[^]*area-core score --inventory \.area\/audit\/inventory\.json/);
  assert.doesNotMatch(run('--inventory', '.area/audit/inventory.json').stdout, /not the audit/);
  assert.doesNotThrow(() => JSON.parse(run('--json').stdout), 'the JSON stays JSON');
});

test('the command that score prints for the audit runs as printed, from another folder too', () => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'area-core-cli-')));
  const root = join(cwd, 'apps/mobile');
  cpSync(RUNLOG, root, { recursive: true });
  mkdirSync(join(root, '.area/audit'), { recursive: true });
  copyFileSync(join(ROOT, 'schemas/examples/inventory.json'), join(root, '.area/audit/inventory.json'));
  const run = (args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args], { encoding: 'utf8', cwd });
  const catalog = 'apps/mobile/.area/catalog.json';
  for (const given of [['--root', 'apps/mobile'], ['--root', 'apps/mobile', '--catalog', catalog]]) {
    const printed = /^  area-core (score .+)$/m.exec(run(['score', ...given]).stdout)?.[1];
    assert.equal(printed, `score ${given.join(' ')} --inventory apps/mobile/.area/audit/inventory.json`);
    const again = run(printed!.split(' '));
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /basis: inventory/);
  }
});

test('validate: by_owner is true only when nothing is left to review', () => {
  const context = { version: '0.6.0', app: { name: 'Runlog', platform: 'both' }, sources: [] };
  const issues = (validation: object, version = '0.6.0') => validateAgainst('context', { ...context, version, validation });
  assert.deepEqual(issues({ by_owner: false }), []);
  assert.deepEqual(issues({ by_owner: false, date: '2026-12-26', validated: ['core_action'], not_reviewed: ['app_events'] }), []);
  assert.deepEqual(issues({ by_owner: true, date: '2026-12-26', validated: ['core_action', 'app_events'] }), []);
  assert.equal(issues({ by_owner: true, date: '2026-12-26', validated: ['core_action'], not_reviewed: ['app_events'] }).length, 1);
  assert.equal(issues({ by_owner: true, date: '2026-12-26' }).length, 1, 'it says what was validated');
  assert.equal(issues({ by_owner: true, date: '2026-12-26', validated: [] }).length, 1, 'an empty list validates nothing');
  assert.deepEqual(issues({ by_owner: true, date: '2026-12-26' }, '0.5.0'), [], 'an older file stays valid');
});
