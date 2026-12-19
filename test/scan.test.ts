import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { changedScreensWithoutTracking, inAdapter, routeOf, scan } from '../src/scan.ts';
import type { Diagnostic, Inventory } from '../src/types.ts';
import { commitAt, ROOT, RUNLOG, tempRepo } from './helpers.ts';

test('routes: groups dropped, index folded, layouts and API routes left out', () => {
  assert.equal(routeOf('src/app/(tabs)/index.tsx', 'src/app'), '/');
  assert.equal(routeOf('src/app/(tabs)/settings/index.tsx', 'src/app'), '/settings');
  assert.equal(routeOf('app/run/[id].tsx', 'app'), '/run/[id]');
  assert.equal(routeOf('app/+not-found.tsx', 'app'), '/+not-found');
  assert.equal(routeOf('app/_layout.tsx', 'app'), undefined);
  assert.equal(routeOf('app/api/runs+api.ts', 'app'), undefined);
});

test('the adapter: a folder named analytics, or the plan’s paths', () => {
  assert.ok(inAdapter('src/features/analytics/track.ts'));
  assert.ok(!inAdapter('src/app/index.tsx'));
  assert.ok(inAdapter('src/lib/telemetry.ts', ['src/lib/telemetry.ts']));
  assert.ok(!inAdapter('src/features/analytics/track.ts', ['src/lib']));
});

test('scan: stack, screens, SDK imports outside the adapter, manual screen views', () => {
  const result = scan(RUNLOG);
  assert.deepEqual(result.stack, { framework: 'expo', navigation: 'expo-router', analytics_providers: ['firebase'] });
  assert.deepEqual(result.screens.map((s) => s.route).sort(), ['/', '/+not-found', '/history']);
  assert.deepEqual(result.sdkImports, [{ package: '@react-native-firebase/analytics', location: { file: 'src/app/(tabs)/history.tsx', line: 1 } }]);
  assert.deepEqual(result.manualScreenViews, [{ file: 'src/app/(tabs)/history.tsx', line: 5 }]);
  assert.deepEqual(result.findings.map((f) => f.code), ['sdk_outside_adapter', 'manual_screen_view']);
});

test('scan --changed: a changed screen that adds interaction without tracking', () => {
  const dir = tempRepo();
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { 'expo-router': '1' } }));
  mkdirSync(join(dir, 'app'));
  writeFileSync(join(dir, 'app/index.tsx'), 'export default function Home() { return null; }\n');
  writeFileSync(join(dir, 'app/tracked.tsx'), 'export default function T() { return null; }\n');
  commitAt(dir, '2026-11-01', 'init');
  assert.deepEqual(changedScreensWithoutTracking(dir), []);

  writeFileSync(join(dir, 'app/index.tsx'), 'export default function Home() { return <Pressable onPress={go} />; }\n');
  writeFileSync(join(dir, 'app/tracked.tsx'), "export default function T() { return <Pressable onPress={() => trackEvent('x')} />; }\n");
  writeFileSync(join(dir, 'app/new.tsx'), 'export default function N() { return <Button onPress={go} />; }\n');
  writeFileSync(join(dir, 'app/_layout.tsx'), 'export default function L() { return <Link href="/" />; }\n');
  assert.deepEqual(changedScreensWithoutTracking(dir).sort(), ['app/index.tsx', 'app/new.tsx']);
});

test('scan: the mechanics a call proves, not those a comment, an import, a definition, a translation or a status read names', () => {
  const dir = tempRepo();
  mkdirSync(join(dir, 'src/analytics'), { recursive: true });
  writeFileSync(join(dir, 'src/ask.ts'), "import { requestPermissionsAsync } from 'expo-camera';\n// requestPermissionsAsync() later\nexport const ask = () => requestPermissionsAsync();\n");
  writeFileSync(join(dir, 'src/status.ts'), "export const read = () => Notifications.getPermissionsAsync();\n");
  writeFileSync(join(dir, 'src/analytics/push.ts'), 'export const on = () => Notifications.addNotificationResponseReceivedListener(track);\n');
  writeFileSync(join(dir, 'src/review.ts'), "import * as StoreReview from 'expo-store-review';\nexport const rate = () => StoreReview.requestReview();\n");
  writeFileSync(join(dir, 'src/code-review.ts'), 'export const go = () => requestReview(pullRequest);\n');
  writeFileSync(join(dir, 'src/fr.ts'), "export const fr = {\n  requestPermission: 'Autoriser',\n  label: t('health.requestPermission'),\n};\n");
  writeFileSync(join(dir, 'src/types.ts'), 'export async function requestPermissions(): Promise<boolean> {\n  return false;\n}\nclass Port {\n  async requestPermission(): Promise<void> {\n  }\n}\nconst later = async () => fetchThem();\n');
  writeFileSync(join(dir, 'src/wrapped.ts'), 'export async function requestPermissions() {\n  return Notifications.requestPermissionsAsync();\n}\n');
  assert.deepEqual(scan(dir).mechanics, [
    { id: 'notifications', location: { file: 'src/analytics/push.ts', line: 1 } },
    { id: 'permissions', location: { file: 'src/ask.ts', line: 3 } },
    { id: 'review_prompt', location: { file: 'src/review.ts', line: 2 } },
    { id: 'permissions', location: { file: 'src/wrapped.ts', line: 2 } },
  ]);
});

test('scan: a permission of the app itself is not a system permission, a library one is', () => {
  const dir = tempRepo();
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src/api.ts'), "import { api } from './permissions';\nexport const invite = () => api.requestPermission({ role: 'admin' });\n");
  writeFileSync(join(dir, 'src/old.ts'), '/*\n The old flow called requestCameraPermissionsAsync() here.\n*/\nexport const a = 1; /* requestReview() */\n');
  writeFileSync(join(dir, 'src/push.ts'), "import messaging from '@react-native-firebase/messaging';\nconst types = 'image/*';\nexport const ask = () => messaging().requestPermission(); /* once */\n");
  writeFileSync(join(dir, 'src/health.ts'), "import { requestPermission } from 'react-native-health-connect';\nexport const ask = () => requestPermission([{ accessType: 'read', recordType: 'Steps' }]);\n");
  writeFileSync(join(dir, 'src/wrapper.ts'), "import { request, PERMISSIONS } from 'react-native-permissions';\nexport const ask = () => request(PERMISSIONS.IOS.CAMERA);\n");
  assert.deepEqual(scan(dir).mechanics, [
    { id: 'permissions', location: { file: 'src/health.ts', line: 2 } },
    { id: 'permissions', location: { file: 'src/push.ts', line: 3 } },
    { id: 'permissions', location: { file: 'src/wrapper.ts', line: 2 } },
  ]);
});

test('scan --inventory, then score: a guess stays a guess, and consent is not met', () => {
  const dir = tempRepo();
  const cli = (...args: string[]) => {
    const run = spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args, '--root', dir], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { expo: '1', 'mixpanel-react-native': '1' } }));
  mkdirSync(join(dir, 'src'));
  writeFileSync(
    join(dir, 'src/App.tsx'),
    "import { Mixpanel } from 'mixpanel-react-native';\nimport * as Notifications from 'expo-notifications';\nconst mixpanel = new Mixpanel('token', false);\nmixpanel.init();\nmixpanel.track('screen_viewed', { screen_name: 'home' });\nNotifications.requestPermissionsAsync();\n",
  );
  cli('catalog');
  const file = join(dir, '.area/audit/inventory.json');
  cli('scan', '--inventory', file);
  const inventory = JSON.parse(readFileSync(file, 'utf8')) as Inventory;
  const presence = Object.fromEntries(inventory.mechanics.map((m) => [m.id, m.present]));
  assert.deepEqual([presence.permissions, presence.navigation, presence.referral], [true, null, null]);

  const d = JSON.parse(cli('score', '--inventory', file, '--json')) as Diagnostic;
  const source = Object.fromEntries(d.mechanics.map((m) => [m.id, [m.present, m.source]]));
  assert.deepEqual([source.permissions, source.navigation, source.referral], [[true, 'inventory'], [true, 'inferred'], [null, 'inferred']]);
  assert.equal(d.foundations.find((f) => f.id === 'consent')!.verdict, 'unchecked');
  assert.equal(d.events.find((e) => e.event === 'permission_denied')!.verdict, 'missing');
  assert.match(cli('score', '--inventory', file), /Mechanics not known: consent, onboarding, /);
});

test('screens on one URL keep their groups', () => {
  const dir = tempRepo();
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { 'expo-router': '1' } }));
  mkdirSync(join(dir, 'app/(tabs)/(home)'), { recursive: true });
  mkdirSync(join(dir, 'app/(tabs)/(settings)'), { recursive: true });
  writeFileSync(join(dir, 'app/(tabs)/(home)/index.tsx'), '');
  writeFileSync(join(dir, 'app/(tabs)/(settings)/index.tsx'), '');
  writeFileSync(join(dir, 'app/(tabs)/(settings)/about.tsx'), '');
  assert.deepEqual(scan(dir).screens.map((s) => s.route).sort(), ['/(tabs)/(home)', '/(tabs)/(settings)', '/about']);
});
