import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { alignmentFindings, declaredVersion, pluginVersions } from '../src/alignment.ts';
import { VERSION } from '../src/version.ts';
import { ROOT, RUNLOG } from './helpers.ts';

const temp = (prefix: string) => mkdtempSync(join(tmpdir(), `area-core-${prefix}-`));

/** A Claude Code config folder with the given installs of area-core. */
function config(installs: { scope: string; projectPath?: string; version: string }[], id = 'area-core@area-core'): NodeJS.ProcessEnv {
  const dir = temp('config');
  mkdirSync(join(dir, 'plugins'));
  const other = [{ scope: 'user', version: '9.9.9' }];
  writeFileSync(join(dir, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [id]: installs, 'other-plugin@other-marketplace': other } }));
  return { CLAUDE_CONFIG_DIR: dir };
}

function app(devDependency?: string): string {
  const root = temp('app');
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', devDependencies: devDependency ? { '@igniters/area-core': devDependency } : {} }));
  return root;
}

test('alignment: the plugin installed for the user or for this project, not for another one', () => {
  const root = app();
  const elsewhere = app();
  const env = config([
    { scope: 'user', version: '0.2.0' },
    { scope: 'project', projectPath: root, version: '0.3.0' },
    { scope: 'local', projectPath: elsewhere, version: '0.1.0' },
  ]);
  assert.deepEqual(pluginVersions(root, env).sort(), ['0.2.0', '0.3.0']);
  const link = join(temp('link'), 'app');
  symlinkSync(root, link);
  assert.deepEqual(pluginVersions(link, env).sort(), ['0.2.0', '0.3.0'], 'the same folder through a link');
  assert.deepEqual(pluginVersions(root, config([{ scope: 'user', version: '0.2.0' }], 'area-core@another-marketplace')), ['0.2.0']);
  assert.deepEqual(pluginVersions(root, { CLAUDE_CONFIG_DIR: temp('empty') }), [], 'no plugin installed, as in CI');
});

test('alignment: the exact devDependency only', () => {
  assert.equal(declaredVersion(app('0.3.0')), '0.3.0');
  assert.equal(declaredVersion(app('=0.3.0')), '0.3.0');
  assert.equal(declaredVersion(app('^0.3.0')), undefined, 'a range says nothing of the installed version');
  assert.equal(declaredVersion(app()), undefined);
  assert.equal(declaredVersion(temp('no-package')), undefined);
});

test('alignment: one warning naming each version when they differ, none when they agree', () => {
  const agree = app(VERSION);
  assert.deepEqual(alignmentFindings(agree, config([{ scope: 'user', version: VERSION }])), []);
  assert.deepEqual(alignmentFindings(agree, { CLAUDE_CONFIG_DIR: temp('empty') }), []);

  const [finding, ...rest] = alignmentFindings(app(VERSION), config([{ scope: 'user', version: '0.1.0' }]));
  assert.equal(rest.length, 0);
  assert.equal(finding!.severity, 'warning', 'it never fails a check');
  assert.equal(finding!.code, 'versions_differ');
  assert.match(finding!.message, new RegExp(`this command line is ${VERSION.replaceAll('.', '\\.')}, the area-core plugin is 0\\.1\\.0, package\\.json pins @igniters/area-core ${VERSION.replaceAll('.', '\\.')}`));
  assert.match(finding!.message, /@igniters\/area-core@0\.1\.0.*claude plugin update area-core@area-core\) then pin the devDependency on the version it installs/);
  assert.doesNotMatch(finding!.message, /to the devDependency's/, 'claude plugin update cannot install a chosen version');
  assert.match(finding!.message, /A plugin disabled in Claude Code runs no skill/);
  const [elsewhere] = alignmentFindings(app(VERSION), config([{ scope: 'user', version: '0.1.0' }], 'area-core@another-marketplace'));
  assert.match(elsewhere!.message, /claude plugin update area-core@another-marketplace\)/, 'the id of the install found');

  const npx = alignmentFindings(app('0.1.0'), { CLAUDE_CONFIG_DIR: temp('empty') });
  assert.match(npx[0]!.message, /package\.json pins @igniters\/area-core 0\.1\.0\. .*run the version the app pins/);
  assert.doesNotMatch(npx[0]!.message, /disabled/, 'no plugin, nothing to say about one');
});

test('alignment: check and score carry the warning, and still exit as before', () => {
  const env = { ...process.env, ...config([{ scope: 'user', version: '0.1.0' }]) };
  const run = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args], { encoding: 'utf8', env });
  const check = JSON.parse(run('check', '--root', RUNLOG, '--json').stdout) as { findings: { code: string; severity: string }[] };
  assert.equal(check.findings.find((f) => f.code === 'versions_differ')?.severity, 'warning');
  const names = JSON.parse(run('check', 'names', '--root', RUNLOG, '--json').stdout) as { findings: { code: string }[] };
  assert.ok(!names.findings.some((f) => f.code === 'versions_differ'), 'only the full check');
  const score = run('score', '--root', RUNLOG, '--json');
  assert.equal(score.status, 0);
  assert.ok((JSON.parse(score.stdout) as { findings: { code: string }[] }).findings.some((f) => f.code === 'versions_differ'));
});
