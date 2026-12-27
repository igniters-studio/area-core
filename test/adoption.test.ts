/**
 * An existing app adopts AREA, on an invented app (fixtures/garden-app): catalog, draft, validated
 * list. Two of its own events have a name AREA refuses, a third a compliant name and a boolean that
 * is not. None is renamed, `check names` ends with no error, and a new event still follows AREA.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type { Diagnostic } from '../src/types.ts';
import { commitAt, ROOT, tempRepo } from './helpers.ts';

const GARDEN = fileURLToPath(new URL('./fixtures/garden-app/', import.meta.url));
const run = (root: string, ...args: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args, '--root', root], { encoding: 'utf8' });
  return { status, out: stdout + stderr };
};
type Names = { events: { name: string; status: string; fills: string | null }[]; findings: Diagnostic['findings'] };
const names = (root: string) => JSON.parse(run(root, 'check', 'names', '--json').out) as Names;
const statuses = (n: Names) => Object.fromEntries(n.events.map((e) => [e.name, e.status]));

test('adoption: from the catalog to the validated list, with no event renamed and no error left', () => {
  const root = tempRepo();
  cpSync(GARDEN, root, { recursive: true });
  const draft = join(root, '.area/legacy.draft.yaml');
  const list = join(root, '.area/legacy.yaml');
  const proposed = readFileSync(draft, 'utf8');
  rmSync(draft);

  // 1. The catalog, and no list: five events break a naming rule, and each message says how to list them.
  assert.equal(run(root, 'catalog').status, 0);
  const before = names(root);
  assert.deepEqual(before.findings.map((f) => f.subject).sort(), ['account_logout', 'app_launched', 'plant_list_viewed.sorted', 'plant_watered', 'reminder_snoozed']);
  for (const f of before.findings) assert.match(f.message, /own: true/);
  assert.equal(run(root, 'check', 'names').status, 1);

  // 2. The draft: AREA's validator accepts it, and the score projects it.
  writeFileSync(draft, proposed);
  assert.equal(run(root, 'validate', draft).status, 0);
  const d = JSON.parse(run(root, 'score', '--json').out) as Diagnostic;
  const by = Object.fromEntries(d.catalog_events!.map((e) => [e.name, [e.status, e.fills]]));
  assert.deepEqual(by, {
    app_launched: ['proposed', 'app_opened'],
    plant_watered: ['proposed', 'core_action_completed'],
    account_logout: ['proposed', null],
    reminder_snoozed: ['proposed', null],
    plant_list_viewed: ['proposed', null],
    care_tip_viewed: ['app_defined', null],
  });
  assert.ok(!d.findings.some((f) => f.code.startsWith('proposed_') || f.code === 'invalid_legacy_draft'), 'a draft with own events is a clean draft');

  // 3. The validated list: no error, every listed event is legacy, properties included.
  renameSync(draft, list);
  assert.equal(run(root, 'validate', 'legacy').status, 0);
  const after = names(root);
  assert.deepEqual(after.findings, []);
  assert.equal(run(root, 'check', 'names').status, 0);
  assert.deepEqual(statuses(after), {
    app_launched: 'legacy',
    plant_watered: 'legacy',
    account_logout: 'legacy',
    reminder_snoozed: 'legacy',
    plant_list_viewed: 'legacy',
    care_tip_viewed: 'app_defined',
  });
  commitAt(root, '2026-12-01', 'adopt AREA');
  assert.equal(run(root, 'check', 'legacy-closure').status, 0);

  // 4. A new non-compliant event fails, and the closed list does not take it.
  appendFileSync(join(root, 'lib/analytics/index.ts'), "\nexport const trackPotRepaint = () => trackEvent('pot_repaint');\n");
  writeFileSync(join(root, 'app/pots.tsx'), "import { trackPotRepaint } from '../lib/analytics';\n\nexport default function Pots() {\n  trackPotRepaint();\n  return null;\n}\n");
  assert.equal(run(root, 'catalog').status, 0);
  assert.equal(run(root, 'check', 'names').status, 1);
  assert.deepEqual(names(root).findings.map((f) => f.subject), ['pot_repaint']);
  appendFileSync(list, '  pot_repaint:\n    own: true\n');
  const closure = run(root, 'check', 'legacy-closure');
  assert.equal(closure.status, 1);
  assert.match(closure.out, /pot_repaint was added as an own event after 2026-12-01/);
});
