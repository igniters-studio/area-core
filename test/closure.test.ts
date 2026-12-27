import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkLegacyClosure } from '../src/closure.ts';
import { commitAt, git, tempRepo } from './helpers.ts';

const LIST = `area_version: 0.4.1
adopted_at: 2026-11-01
events:
  workout_saved:
    as: core_action_completed
    properties:
      workout_kind: core_action_type
      source:
        as: entry_point
        values: { push: notification }
`;

function repoWithList(date = '2026-10-30') {
  const dir = tempRepo();
  mkdirSync(join(dir, '.area'));
  writeFileSync(join(dir, '.area/legacy.yaml'), LIST);
  commitAt(dir, date, 'adopt AREA');
  return dir;
}

const codes = (r: { findings: { severity: string; code: string }[] }) => r.findings.map((f) => `${f.severity}:${f.code}`).sort();

test('closure: an unchanged list passes', () => {
  const dir = repoWithList();
  const result = checkLegacyClosure(dir, undefined, '2026-12-02');
  assert.deepEqual(result.findings, []);
  assert.equal(result.reference?.date, '2026-10-30');
});

test('closure: a header change is an error, an addition is to review, a removal a warning', () => {
  const dir = repoWithList();
  writeFileSync(
    join(dir, '.area/legacy.yaml'),
    LIST.replace('adopted_at: 2026-11-01', 'adopted_at: 2026-11-20')
      .replace('      workout_kind: core_action_type\n', '')
      .replace('{ push: notification }', '{ push: notification, home: icon }') + '  run_shared:\n    as: content_shared\n',
  );
  commitAt(dir, '2026-11-15', 'edit the list');
  assert.deepEqual(codes(checkLegacyClosure(dir, undefined, '2026-12-02')), [
    'error:adopted_at_changed',
    'review:event_added',
    'review:value_added',
    'warning:property_removed',
  ]);
});

test('closure: the reference is the last version committed on or before adopted_at', () => {
  const dir = repoWithList('2026-10-20');
  writeFileSync(join(dir, '.area/legacy.yaml'), `${LIST}  run_shared:\n    as: content_shared\n`);
  commitAt(dir, '2026-10-31', 'complete the list before it closes');
  const result = checkLegacyClosure(dir, undefined, '2026-12-02');
  assert.deepEqual(result.findings, []);
  assert.equal(result.reference?.date, '2026-10-31');
});

test('closure: a list first committed after it closed is compared with that commit, flagged for review', () => {
  const dir = repoWithList('2026-11-10');
  assert.deepEqual(codes(checkLegacyClosure(dir, undefined, '2026-12-02')), ['review:committed_after_adoption']);
});

test('closure: an uncommitted list is an error once closed, a warning before', () => {
  const dir = tempRepo();
  mkdirSync(join(dir, '.area'));
  writeFileSync(join(dir, '.area/legacy.yaml'), LIST);
  assert.deepEqual(codes(checkLegacyClosure(dir, undefined, '2026-12-02')), ['error:not_committed']);
  assert.deepEqual(codes(checkLegacyClosure(dir, undefined, '2026-10-01')), ['warning:not_committed']);
});

const OWN = (...names: string[]) => names.map((name) => `  ${name}:\n    own: true\n`).join('');
const write = (dir: string, text: string) => writeFileSync(join(dir, '.area/legacy.yaml'), text);

test('closure: a list closed before AREA 0.5.0 may add its own events once, to review, never an error', () => {
  const dir = repoWithList();
  write(dir, LIST + OWN('account_logout', 'reminder_snoozed'));
  const uncommitted = checkLegacyClosure(dir, undefined, '2026-12-28');
  assert.deepEqual(codes(uncommitted), ['review:own_events_added'], 'one finding for the whole addition');
  assert.match(uncommitted.findings[0]!.message, /account_logout, reminder_snoozed.*before AREA 0\.5\.0.*once/);
  commitAt(dir, '2026-12-27', 'add our own events');
  assert.deepEqual(codes(checkLegacyClosure(dir, undefined, '2026-12-28')), ['review:own_events_added']);

  write(dir, LIST + OWN('account_logout', 'reminder_snoozed', 'tip_hidden'));
  const again = checkLegacyClosure(dir, undefined, '2026-12-28');
  assert.deepEqual(codes(again), ['review:own_event_added_again', 'review:own_events_added']);
  assert.equal(again.findings.find((f) => f.code === 'own_event_added_again')!.subject, 'tip_hidden');
});

test('closure: an own event added to a list closed under AREA 0.5.0 is an error: a new event follows AREA', () => {
  const list = LIST.replace('area_version: 0.4.1', 'area_version: 0.5.0') + OWN('account_logout');
  const dir = tempRepo();
  mkdirSync(join(dir, '.area'));
  write(dir, list);
  commitAt(dir, '2026-10-30', 'adopt AREA');
  assert.deepEqual(codes(checkLegacyClosure(dir, undefined, '2026-12-28')), [], 'own events listed at adoption');
  write(dir, list + OWN('tip_hidden'));
  assert.deepEqual(codes(checkLegacyClosure(dir, undefined, '2026-12-28')), ['error:own_event_added']);
});

test('closure: an entry that changes form is to review, and says what it becomes', () => {
  const dir = repoWithList();
  write(dir, 'area_version: 0.4.1\nadopted_at: 2026-11-01\nevents:\n  workout_saved:\n    own: true\n');
  const changed = checkLegacyClosure(dir, undefined, '2026-12-28').findings.find((f) => f.code === 'event_target_changed')!;
  assert.equal(changed.severity, 'review');
  assert.match(changed.message, /no longer fills core_action_completed/);
  assert.doesNotMatch(changed.message, /undefined/);
  write(dir, 'area_version: 0.4.1\nadopted_at: 2026-11-01\nevents:\n  workout_saved:\n');
  assert.doesNotThrow(() => checkLegacyClosure(dir, undefined, '2026-12-28'), 'an empty entry is for the validator to refuse');
});

test('closure: a shallow clone fails, it never passes silently', () => {
  const dir = repoWithList();
  writeFileSync(join(dir, 'README.md'), 'later\n');
  commitAt(dir, '2026-11-20', 'later');
  const clone = `${dir}-shallow`;
  git(dir, ['clone', '-q', '--depth', '1', `file://${dir}`, clone]);
  assert.deepEqual(codes(checkLegacyClosure(clone, undefined, '2026-12-02')), ['error:shallow_history']);
});

test('closure: no list, nothing to check; no git, an error', () => {
  assert.deepEqual(checkLegacyClosure(tempRepo(), undefined, '2026-12-02').findings, []);
  const plain = mkdtempSync(join(tmpdir(), 'area-core-nogit-'));
  mkdirSync(join(plain, '.area'));
  writeFileSync(join(plain, '.area/legacy.yaml'), LIST);
  assert.deepEqual(codes(checkLegacyClosure(plain, undefined, '2026-12-02')), ['error:no_history']);
});
