import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { extractCatalog, sameEvents } from '../src/catalog.ts';
import { validateAgainst } from '../src/schemas.ts';
import type { Catalog, Inventory } from '../src/types.ts';
import { ROOT } from './helpers.ts';

const LEGACY_APP = fileURLToPath(new URL('./fixtures/legacy-app/', import.meta.url));
const cli = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'src/cli.ts'), ...args], { encoding: 'utf8' });
const event = (catalog: Catalog, name: string) => catalog.events.find((e) => e.name === name);

/** An app in a temporary folder (no git: every code file is read). */
function app(files: Record<string, string>, dependencies: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'area-core-catalog-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'app', dependencies }));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

test('catalog: names resolved through wrappers, constant maps, enums and re-exports', () => {
  const { catalog, stats } = extractCatalog(LEGACY_APP);
  assert.deepEqual(
    catalog.events.map((e) => e.name),
    ['app_opened', 'app_rated', 'first_run', 'paywall_viewed', 'screen_viewed', 'shoe_added', 'shoe_retired'],
  );
  // trackEvent → mixpanel.track, and the class adapter's log → trackEvent.
  assert.equal(stats.wrappers, 2);
  assert.deepEqual(stats.providers, { mixpanel: { found: 7, resolved: 6, unresolved: 1 } });
  assert.deepEqual(catalog.extraction.sources.app_rated, [{ file: 'app/(tabs)/index.tsx', line: 14 }]);
  assert.deepEqual(validateAgainst('catalog', catalog), []);
});

test('catalog: properties, their types, the values the code fixes and whether they are required', () => {
  const { catalog } = extractCatalog(LEGACY_APP);
  assert.deepEqual(event(catalog, 'paywall_viewed')!.params, [
    { name: 'category', type: 'string', required: true, enum: ['paywall'] },
    // The parameter's type: a union of literals in another file.
    { name: 'source', type: 'string', required: true, enum: ['onboarding', 'settings'] },
  ]);
  // (typeof SCREENS)[number]: the values of the constant list.
  assert.deepEqual(event(catalog, 'screen_viewed')!.params, [{ name: 'screen_name', type: 'string', required: true, enum: ['home', 'settings', 'shoe_detail'] }]);
  assert.deepEqual(event(catalog, 'shoe_added')!.params, [
    { name: 'brand', type: 'string', required: true },
    { name: 'category', type: 'string', required: true, enum: ['shoes'] },
    { name: 'is_first', type: 'boolean', required: true },
  ]);
  // A number seen in the code closes no list.
  assert.deepEqual(event(catalog, 'app_rated')!.params, [{ name: 'stars', type: 'number', required: true }]);
  // A conditional name gives both events; a conditional spread gives an optional property.
  for (const name of ['first_run', 'app_opened']) assert.deepEqual(event(catalog, name)!.params, [{ name: 'cohort', type: 'string', required: false, enum: ['new'] }]);
});

test('catalog: a helper only a test calls is unreferenced, a computed name is listed, never guessed', () => {
  const { catalog, unfollowed } = extractCatalog(LEGACY_APP);
  assert.deepEqual(catalog.extraction.unreferenced, ['shoe_retired']);
  assert.deepEqual(catalog.extraction.unresolved, [{ file: 'lib/analytics/track.ts', line: 24, reason: 'name', code: '`experiment_${variant}`' }]);
  // A tracker from an unknown package is not followed, but it is pointed out.
  assert.deepEqual(unfollowed, [{ file: 'app/settings.tsx', line: 10, callee: 'tracker.track' }]);
});

test('catalog: --sink follows a call area-core does not know', () => {
  const { catalog, stats, unfollowed } = extractCatalog(LEGACY_APP, { sinks: ['tracker.track'] });
  assert.deepEqual(event(catalog, 'settings_opened')!.params, [{ name: 'from', type: 'string', required: true, enum: ['tab'] }]);
  assert.deepEqual(stats.providers['--sink tracker.track'], { found: 1, resolved: 1, unresolved: 0 });
  assert.deepEqual(unfollowed, []);
});

test('catalog: Firebase in both styles, PostHog, and a local object filled in place', () => {
  const dir = app(
    {
      'src/a.ts': `import analytics from '@react-native-firebase/analytics';
export const a = () => analytics().logEvent('run_saved', { distance: 5, unit: 'km' });`,
      'src/b.ts': `import { getAnalytics, logEvent } from 'firebase/analytics';
export const b = () => logEvent(getAnalytics(), 'run_shared', { channel: 'link' });`,
      'src/c.tsx': `import { usePostHog } from 'posthog-react-native';
export function C({ plan }: { plan: 'free' | 'pro' }) {
  const posthog = usePostHog();
  const props: Record<string, string> = { plan };
  if (plan === 'pro') props.badge = 'gold';
  posthog.capture('plan_viewed', props);
  return null;
}`,
    },
    { '@react-native-firebase/analytics': '*', 'posthog-react-native': '*' },
  );
  const { catalog, stats } = extractCatalog(dir);
  assert.deepEqual(Object.keys(stats.providers).sort(), ['firebase', 'posthog']);
  assert.deepEqual(event(catalog, 'run_saved')!.params, [
    { name: 'distance', type: 'number', required: true },
    { name: 'unit', type: 'string', required: true, enum: ['km'] },
  ]);
  assert.deepEqual(event(catalog, 'run_shared')!.params, [{ name: 'channel', type: 'string', required: true, enum: ['link'] }]);
  assert.deepEqual(event(catalog, 'plan_viewed')!.params, [
    { name: 'badge', type: 'string', required: false, enum: ['gold'] },
    { name: 'plan', type: 'string', required: true, enum: ['free', 'pro'] },
  ]);
});

test('catalog: a property typed by an interface follows the classes that implement it; a type never shown is listed', () => {
  const dir = app(
    {
      'src/provider.ts': `export interface Provider { track(event: string, props?: Record<string, unknown>): void }`,
      'src/mixpanel.ts': `import { Mixpanel } from 'mixpanel-react-native';
import type { Provider } from './provider';
export class MixpanelProvider implements Provider {
  private instance = new Mixpanel('t', false);
  track(event: string, props?: Record<string, unknown>) { this.instance.track(event, props); }
}`,
      'src/console.ts': `import type { Provider } from './provider';
export class ConsoleProvider implements Provider { track(event: string) { console.log(event); } }`,
      'src/analytics.ts': `import type { Provider } from './provider';
import { ConsoleProvider } from './console';
class Analytics {
  private provider: Provider = new ConsoleProvider();
  track(event: string, props?: Record<string, unknown>) { this.provider.track(event, props); }
}
export const analytics = new Analytics();`,
      'src/screen.tsx': `import { analytics } from './analytics';
export function Screen({ streak }: { streak: number }) {
  analytics.track('feature_used', { feature_name: 'streak_pill', streak, day: getDay() });
  return null;
}`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog, stats } = extractCatalog(dir);
  assert.equal(stats.wrappers, 2);
  assert.deepEqual(event(catalog, 'feature_used')!.params, [
    { name: 'day', type: 'string', required: true },
    { name: 'feature_name', type: 'string', required: true, enum: ['streak_pill'] },
    { name: 'streak', type: 'number', required: true },
  ]);
  assert.deepEqual(catalog.extraction.untyped, { feature_used: ['day'] });
});

test('catalog: a property read from an object-typed parameter takes the type of its member', () => {
  const dir = app(
    {
      'src/types.ts': `export const KINDS = { a: 'alpha', b: 'beta' } as const;
export type Kind = (typeof KINDS)[keyof typeof KINDS];
export interface PageOptions { kind?: Kind; count: number }`,
      'src/track.ts': `import { Mixpanel } from 'mixpanel-react-native';
import type { Kind, PageOptions } from './types';
const mixpanel = new Mixpanel('t', false);
export function trackPageOpened(page: string, options?: { kind?: Kind }) {
  const props: Record<string, string> = { page };
  if (options?.kind) props.kind = options.kind;
  mixpanel.track('page_opened', props);
}
export function trackPageClosed(options: PageOptions | undefined) {
  mixpanel.track('page_closed', { kind: options?.kind, count: options?.count, label: options?.label });
}`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog } = extractCatalog(dir);
  assert.deepEqual(event(catalog, 'page_opened')!.params, [
    { name: 'kind', type: 'string', required: false, enum: ['alpha', 'beta'] },
    { name: 'page', type: 'string', required: true },
  ]);
  assert.deepEqual(event(catalog, 'page_closed')!.params, [
    { name: 'count', type: 'number', required: true },
    { name: 'kind', type: 'string', required: true, enum: ['alpha', 'beta'] },
    // A member the type does not declare stays unknown, and is listed.
    { name: 'label', type: 'string', required: true },
  ]);
  assert.deepEqual(catalog.extraction.untyped, { page_closed: ['label'] });
});

test('catalog: a variable the code reassigns is not a constant: its name is listed, never guessed', () => {
  const dir = app(
    {
      'src/a.ts': `import { Mixpanel } from 'mixpanel-react-native';
const mixpanel = new Mixpanel('t', false);
let current = 'module_event';
export function setCurrent(v: string) { current = v; }
export function a(kind: string) {
  let name = 'first_event';
  if (kind === 'b') name = 'second_event';
  mixpanel.track(name);
}
export function b() { mixpanel.track(current); }
export function d(names: string[]) {
  let each = 'loop_event';
  for (each of names) mixpanel.track(each);
}
export function c(list: string[]) {
  for (const item of list) mixpanel.track(item);
  if (list.length) {
    const label = 'block_event';
    mixpanel.track(label);
  }
}`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog } = extractCatalog(dir);
  // A block's constant is read; a reassigned variable and a loop variable are not.
  assert.deepEqual(catalog.events.map((e) => e.name), ['block_event']);
  assert.deepEqual(catalog.extraction.unresolved.map((u) => u.code), ['name', 'current', 'each', 'item']);
});

test('catalog: an object spread it cannot read keeps the keys it can, and the call is listed', () => {
  const dir = app(
    {
      'src/a.ts': `import { Mixpanel } from 'mixpanel-react-native';
const mixpanel = new Mixpanel('t', false);
export function a(base: Record<string, string>) {
  mixpanel.track('page_viewed', { ...base, extra: 'x' });
}
export function b(base: Record<string, string>) {
  const props = { ...base };
  props.origin = 'menu';
  mixpanel.track('menu_opened', props);
}`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog } = extractCatalog(dir);
  assert.deepEqual(event(catalog, 'page_viewed')!.params, [{ name: 'extra', type: 'string', required: true, enum: ['x'] }]);
  assert.deepEqual(event(catalog, 'menu_opened')!.params, [{ name: 'origin', type: 'string', required: false, enum: ['menu'] }]);
  assert.deepEqual(
    catalog.extraction.unresolved.map((u) => [u.line, u.reason]),
    [
      [4, 'properties'],
      [9, 'properties'],
    ],
  );
});

test('catalog: a property sent with different types is listed', () => {
  const dir = app(
    {
      'src/a.ts': `import { Mixpanel } from 'mixpanel-react-native';
const mixpanel = new Mixpanel('t', false);
export const a = () => mixpanel.track('level_reached', { level: 3 });
export const b = () => mixpanel.track('level_reached', { level: true });`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog } = extractCatalog(dir);
  assert.deepEqual(catalog.extraction.mixed, { level_reached: ['level'] });
  assert.deepEqual(validateAgainst('catalog', catalog), []);
});

test('catalog: the path aliases of a tsconfig.json it extends are followed', () => {
  const dir = app(
    {
      'tsconfig.json': `{ "extends": "./config/tsconfig.base.json" } // the app's own adds nothing`,
      // No baseUrl: the paths are read from the folder of the file that declares them.
      'config/tsconfig.base.json': `{ "compilerOptions": { "paths": { "@app/*": ["../src/*"] } } }`,
      'src/analytics.ts': `import { Mixpanel } from 'mixpanel-react-native';
const mixpanel = new Mixpanel('t', false);
export function trackEvent(name: string) { mixpanel.track(name); }`,
      'src/screen.tsx': `import { trackEvent } from '@app/analytics';
export function Screen() { trackEvent('screen_opened'); return null; }`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog, stats } = extractCatalog(dir);
  assert.deepEqual(catalog.events.map((e) => e.name), ['screen_opened']);
  assert.equal(stats.wrappers, 1);
});

test('catalog: a call that spreads an object it cannot read closes no list of values', () => {
  const dir = app(
    {
      'src/a.ts': `import { Mixpanel } from 'mixpanel-react-native';
const mixpanel = new Mixpanel('t', false);
export const a = () => mixpanel.track('screen_viewed', { screen: 'home' });
export const b = (routeProps: Record<string, string>) => mixpanel.track('screen_viewed', { ...routeProps });
// Set before the spread, which may replace it: no list either.
export const c = (extra: Record<string, string>) => mixpanel.track('tab_opened', { tab: 'home', ...extra });`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog } = extractCatalog(dir);
  assert.deepEqual(event(catalog, 'screen_viewed')!.params, [{ name: 'screen', type: 'string', required: false }]);
  assert.deepEqual(event(catalog, 'tab_opened')!.params, [{ name: 'tab', type: 'string', required: true }]);
});

test('catalog: a module object the code reassigns keeps its methods, not its values', () => {
  const dir = app(
    {
      'src/analytics.ts': `import { Mixpanel } from 'mixpanel-react-native';
const mixpanel = new Mixpanel('t', false);
export let analytics = { track(name: string) { mixpanel.track(name); } };
export let EVENTS = { opened: 'app_opened' };
export function useMock(mock: typeof analytics, events: typeof EVENTS) { analytics = mock; EVENTS = events; }`,
      'src/screen.tsx': `import { analytics, EVENTS } from './analytics';
export function Screen() { analytics.track('screen_opened'); analytics.track(EVENTS.opened); return null; }`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog, stats } = extractCatalog(dir);
  assert.equal(stats.wrappers, 1);
  assert.deepEqual(catalog.events.map((e) => e.name), ['screen_opened']);
  assert.deepEqual(catalog.extraction.unresolved.map((u) => u.code), ['EVENTS.opened']);
});

test('catalog: of several configs extended, the last wins; a package config is read, paths from the baseUrl in force', () => {
  const files = (tsconfig: Record<string, string>) => ({
    ...tsconfig,
    'src/analytics.ts': `import { Mixpanel } from 'mixpanel-react-native';
const mixpanel = new Mixpanel('t', false);
export function trackEvent(name: string) { mixpanel.track(name); }`,
    'src/screen.tsx': `import { trackEvent } from '@app/analytics';
export function Screen() { trackEvent('screen_opened'); return null; }`,
  });
  const names = (dir: string) => extractCatalog(dir).catalog.events.map((e) => e.name);
  // An array: b.json comes last and wins over a.json.
  const array = app(
    files({
      'tsconfig.json': `{ "extends": ["./a.json", "./b.json"] }`,
      'a.json': `{ "compilerOptions": { "paths": { "@app/*": ["wrong/*"] } } }`,
      'b.json': `{ "compilerOptions": { "paths": { "@app/*": ["src/*"] } } }`,
    }),
    { 'mixpanel-react-native': '*' },
  );
  assert.deepEqual(names(array), ['screen_opened']);
  // A package's config declares the paths; the app's baseUrl is the folder they are read from.
  const pkg = app(
    files({
      'tsconfig.json': `{ "extends": "@acme/tsconfig", "compilerOptions": { "baseUrl": "." } }`,
      'node_modules/@acme/tsconfig/tsconfig.json': `{ "compilerOptions": { "paths": { "@app/*": ["src/*"] } } }`,
    }),
    { 'mixpanel-react-native': '*' },
  );
  assert.deepEqual(names(pkg), ['screen_opened']);
});

test('catalog: a wrapper that adds properties it cannot read is listed once', () => {
  const dir = app(
    {
      'src/analytics.ts': `import { Mixpanel } from 'mixpanel-react-native';
import { superProps } from './super';
const mixpanel = new Mixpanel('t', false);
export function trackEvent(name: string, props: Record<string, string>) {
  mixpanel.track(name, { ...props, ...superProps() });
}`,
      'src/screen.tsx': `import { trackEvent } from './analytics';
export function Screen() { trackEvent('screen_opened', { screen: 'home' }); trackEvent('tab_opened', { tab: 'a' }); return null; }`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog } = extractCatalog(dir);
  assert.deepEqual(catalog.events.map((e) => e.name), ['screen_opened', 'tab_opened']);
  assert.deepEqual(catalog.extraction.unresolved, [{ file: 'src/analytics.ts', line: 5, reason: 'properties', code: '{ ...props, ...superProps() }' }]);
});

test('catalog: a block constant that shadows a parameter does not take its type', () => {
  const dir = app(
    {
      'src/screen.tsx': `import { Mixpanel } from 'mixpanel-react-native';
const mixpanel = new Mixpanel('t', false);
type Kind = 'a' | 'b';
export function open(kind: Kind, retry: boolean) {
  if (retry) {
    const kind = 'other';
    mixpanel.track('page_opened', { kind });
  }
}`,
    },
    { 'mixpanel-react-native': '*' },
  );
  const { catalog } = extractCatalog(dir);
  // Not the enum of Kind: which binding the read means depends on the block, so the value is unknown.
  assert.deepEqual(catalog.events, [{ name: 'page_opened', params: [{ name: 'kind', type: 'string', required: true }] }]);
  assert.deepEqual(catalog.extraction?.untyped, { page_opened: ['kind'] });
});

test('sameEvents ignores the extraction record and the order of properties', () => {
  const a: Catalog = { version: 1, events: [{ name: 'x', params: [{ name: 'a', type: 'string', required: true }, { name: 'b', type: 'number', required: false }] }] };
  const b: Catalog = { version: 1, events: [{ name: 'x', params: [{ name: 'b', type: 'number', required: false }, { name: 'a', type: 'string', required: true }] }], extraction: { unreferenced: ['x'] } };
  assert.deepEqual(sameEvents(a, b), { added: [], removed: [], changed: [] });
  assert.deepEqual(sameEvents(a, { version: 1, events: [{ name: 'y', params: [] }] }), { added: ['y'], removed: ['x'], changed: [] });
  // The order of the keys and of the enum values does not count either.
  const c = JSON.parse('{"version":1,"events":[{"name":"x","params":[{"type":"string","required":true,"name":"a","enum":["q","p"]}]}]}') as Catalog;
  const d: Catalog = { version: 1, events: [{ name: 'x', params: [{ name: 'a', type: 'string', required: true, enum: ['p', 'q'] }] }] };
  assert.deepEqual(sameEvents(c, d), { added: [], removed: [], changed: [] });
});

test('catalog --check --json answers in JSON when there is no catalog', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'area-core-catalog-')), 'none.json');
  const run = cli('catalog', '--root', LEGACY_APP, '--out', out, '--check', '--json');
  assert.equal(run.status, 1);
  assert.deepEqual(JSON.parse(run.stdout), { catalog: out, up_to_date: false, missing: true });
});

test('catalog --check refuses a file that is not a catalog, with a message', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'area-core-catalog-')), 'catalog.json');
  writeFileSync(out, '{}');
  const run = cli('catalog', '--root', LEGACY_APP, '--out', out, '--check');
  assert.equal(run.status, 2, run.stderr);
  assert.match(run.stderr, /is not a valid catalog/);
});

test('the catalog command writes the catalog, and --check fails once the code moves on', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'area-core-catalog-')), 'catalog.json');
  const run = cli('catalog', '--root', LEGACY_APP, '--out', out);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Tracking calls: 7 found, 6 resolved, 1 unresolved/);
  assert.match(run.stdout, /Events: 7, 1 of them defined in a function no code calls/);
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).events.length, 7);
  assert.equal(cli('catalog', '--root', LEGACY_APP, '--out', out, '--check').status, 0);
  const stale = cli('catalog', '--root', LEGACY_APP, '--out', out, '--check', '--sink', 'tracker.track');
  assert.equal(stale.status, 1);
  assert.match(stale.stdout, /new in the code: settings_opened/);
  assert.equal(cli('catalog', '--root', LEGACY_APP, '--out', join(dirname(out), 'none.json'), '--check').status, 1);
});

test('the catalog records its --sink, and --check reuses them when given none', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'area-core-catalog-')), 'catalog.json');
  assert.equal(cli('catalog', '--root', LEGACY_APP, '--out', out, '--sink', 'tracker.track').status, 0);
  assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')).extraction.sinks, ['tracker.track']);
  const check = cli('catalog', '--root', LEGACY_APP, '--out', out, '--check');
  assert.equal(check.status, 0, check.stdout);
  assert.match(check.stdout, /--sink tracker\.track/);
});

test('scan --inventory takes the extraction: where each event is sent from, and the ones never sent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'area-core-catalog-'));
  const catalog = join(dir, 'catalog.json');
  const inventory = join(dir, 'inventory.json');
  assert.equal(cli('catalog', '--root', LEGACY_APP, '--out', catalog).status, 0);
  const run = cli('scan', '--root', LEGACY_APP, '--catalog', catalog, '--inventory', inventory);
  assert.equal(run.status, 0, run.stderr);
  const inv = JSON.parse(readFileSync(inventory, 'utf8')) as Inventory;
  const byName = new Map(inv.events.map((e) => [e.name, e]));
  assert.equal(byName.get('shoe_retired')!.sent, false);
  assert.equal(byName.get('shoe_added')!.sent, null);
  assert.deepEqual(byName.get('shoe_added')!.defined_at, [{ file: 'lib/analytics/track.ts', line: 10 }]);
  assert.deepEqual(validateAgainst('inventory', inv), []);
});
