import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { changedScreensWithoutTracking, inAdapter, routeOf, scan } from '../src/scan.ts';
import { commitAt, RUNLOG, tempRepo } from './helpers.ts';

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
