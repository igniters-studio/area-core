import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { ROOT } from './helpers.ts';

const FILES = ['package.json', 'plugin/.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', 'README.md', 'README.fr.md', 'CHANGELOG.md'];
const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version as string;

/** scripts/versions.ts run in a git repo holding the files it reads, the changelog given. */
function versions(changelog: string) {
  const root = mkdtempSync(join(tmpdir(), 'area-core-versions-'));
  for (const file of FILES) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    cpSync(join(ROOT, file), join(root, file));
  }
  writeFileSync(join(root, 'CHANGELOG.md'), changelog);
  for (const args of [['init', '-q'], ['add', '.']]) assert.equal(spawnSync('git', args, { cwd: root }).status, 0);
  return spawnSync(process.execPath, [join(ROOT, 'scripts/versions.ts')], { cwd: root, encoding: 'utf8' });
}

test('versions: the changelog section of the version must have notes', () => {
  const ok = versions(`# Changelog\n\n## [${version}] - 2026-12-04\n\n### Added\n\n- Something.\n\n## [0.0.1] - 2026-01-01\n`);
  assert.equal(ok.status, 0, ok.stderr);
  const empty = versions(`# Changelog\n\n## [${version}] - 2026-12-04\n\n## [0.0.1] - 2026-01-01\n\n- Older.\n`);
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, new RegExp(`CHANGELOG\\.md section ${version.replaceAll('.', '\\.')} has no notes`));
  const last = versions(`# Changelog\n\n## [${version}] - 2026-12-04\n\n[${version}]: https://example.com\n`);
  assert.match(last.stderr, /has no notes/, 'the link references are not notes');
  assert.match(versions('# Changelog\n').stderr, /has no section/);
});
