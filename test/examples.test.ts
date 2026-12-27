/**
 * The `app_opened` example of the area-fix skill, run as written: the skill has agents copy it into
 * apps, so a wrong moment in it becomes a wrong moment in every app.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { ROOT } from './helpers.ts';

type State = 'active' | 'background' | 'inactive';
type Sent = { name: string; props: Record<string, unknown> };
interface Device {
  state: State;
  listeners: ((state: State) => void)[];
  launchUrl: string | null;
  consent: boolean;
  updated: boolean;
  user: string | null;
  stored: Map<string, unknown>;
  sent: Sent[];
}
interface Example {
  startAppOpenedTracking(): void;
  noteEntryPoint(entry: string): void;
  onConsentGranted(source: string): void;
  onConsentWithdrawn(): void;
}

/** The code of an example of the page, by the file it is for, without its imports. */
function exampleCode(file: string): string {
  const page = readFileSync(join(ROOT, 'plugin/skills/area-fix/references/integration-examples.md'), 'utf8');
  const block = page.split('```ts\n').find((b) => b.startsWith(`// ${file}`));
  assert.ok(block, `the example of ${file} is on the page`);
  return block.split('\n```')[0]!.replace(/^import .*$/gm, '');
}
const code = exampleCode('src/analytics/app-opened.ts');

/** What the example imports, on a fake device. */
const STUBS = `
const device = (globalThis as any).device;
const AppState = { get currentState() { return device.state; }, addEventListener: (_: string, f: any) => { device.listeners.push(f); } };
const Linking = { getInitialURL: async () => device.launchUrl };
const hasConsent = () => device.consent;
const setConsent = (granted: boolean) => { device.consent = granted; };
const storeConsent = (_: boolean) => {};
const currentUserId = () => device.user;
const identify = (id: string) => { device.sent.push({ name: 'identify', props: { id } }); };
const track = (name: string, props: any) => { device.sent.push({ name, props }); };
const storage = { getNumber: (k: string) => device.stored.get(k), getBoolean: (k: string) => device.stored.get(k), set: (k: string, v: unknown) => { device.stored.set(k, v); } };
const hasDataFromPreviousVersion = () => device.updated;
`;

const device: Device = { state: 'active', listeners: [], launchUrl: null, consent: true, updated: false, user: null, stored: new Map(), sent: [] };
(globalThis as unknown as { device: Device }).device = device;
const dir = mkdtempSync(join(tmpdir(), 'area-core-example-'));
let processes = 0;

/** A new process of the app: the module state is new, the storage stays. */
async function launch(state: State, over: Partial<Device> = {}): Promise<Example> {
  Object.assign(device, { launchUrl: null, listeners: [], sent: [] }, over, { state });
  const file = join(dir, `app-opened-${processes++}.ts`);
  writeFileSync(file, STUBS + code);
  const example = (await import(pathToFileURL(file).href)) as Example;
  example.startAppOpenedTracking();
  await settle();
  return example;
}
const install = (state: State, over: Partial<Device> = {}) => launch(state, { stored: new Map(), consent: true, updated: false, ...over });

/** Lets the timers and the promises run. */
async function settle() {
  for (let i = 0; i < 10; i++) {
    mock.timers.tick(1000);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}
async function go(...states: State[]) {
  for (const state of states) {
    device.state = state;
    for (const listener of device.listeners) listener(state);
  }
  await settle();
}
const names = () => device.sent.map((e) => e.name);
const opens = () => device.sent.filter((e) => e.name === 'app_opened').map((e) => e.props);

test('the app_opened example', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());

  await t.test('a launch, then each return from the background', async () => {
    await install('active');
    assert.deepEqual(opens(), [{ entry_point: 'icon', is_first_launch: true }]);
    await go('inactive', 'active');
    assert.equal(opens().length, 1, 'a system dialog is not an opening');
    await go('inactive', 'background', 'active');
    assert.deepEqual(opens()[1], { entry_point: 'icon', is_first_launch: false });
  });

  await t.test('a launch whose state becomes active after the module runs', async () => {
    await install('inactive');
    await go('active');
    assert.deepEqual(opens(), [{ entry_point: 'icon', is_first_launch: true }]);
  });

  await t.test('a start by the system in the background sends nothing until the user opens the app', async () => {
    await install('background');
    assert.deepEqual(opens(), []);
    // iOS reports "background" once more as the app enters the foreground.
    await go('background', 'active');
    assert.deepEqual(opens(), [{ entry_point: 'icon', is_first_launch: true }], 'the first launch is still to come');
  });

  await t.test('what opened the app', async () => {
    await install('active', { launchUrl: 'https://example.com/run' });
    assert.equal(opens()[0]!.entry_point, 'link');
    const app = await install('background');
    device.state = 'active';
    app.noteEntryPoint('notification');
    await go('active');
    assert.equal(opens()[0]!.entry_point, 'notification');
    // The return from a sign-in page starts the app again: the launch link is the app's own.
    const signIn = await install('background', { launchUrl: 'runlog://auth/callback' });
    device.state = 'active';
    signIn.noteEntryPoint('other');
    await go('active');
    assert.equal(opens()[0]!.entry_point, 'other');
  });

  await t.test('an update is not a first launch, and neither is a second process', async () => {
    await install('active', { updated: true });
    assert.equal(opens()[0]!.is_first_launch, false);
    await install('active');
    await launch('active');
    assert.deepEqual(opens(), [{ entry_point: 'icon', is_first_launch: false }]);
  });

  await t.test('consent: app_opened first, once, then analytics_consent_granted', async () => {
    const app = await install('active', { consent: false });
    assert.deepEqual(device.sent, []);
    app.onConsentGranted('prompt');
    await settle();
    assert.deepEqual(names(), ['app_opened', 'analytics_consent_granted']);
    assert.equal(opens()[0]!.is_first_launch, true);
    app.onConsentWithdrawn();
    app.onConsentGranted('settings');
    await settle();
    assert.equal(opens().length, 1, 'a second grant in the same opening sends no second app_opened');
  });

  await t.test('consent given by a user already signed in: identified before the first event', async () => {
    const app = await install('active', { consent: false, user: 'u1' });
    app.onConsentGranted('prompt');
    await settle();
    device.user = null;
    assert.deepEqual(names(), ['identify', 'app_opened', 'analytics_consent_granted']);
  });

  await t.test('consent given before the launch delay ends: one app_opened', async () => {
    Object.assign(device, { launchUrl: null, listeners: [], sent: [], stored: new Map(), consent: false, updated: false, state: 'active' });
    const file = join(dir, `app-opened-${processes++}.ts`);
    writeFileSync(file, STUBS + code);
    const app = (await import(pathToFileURL(file).href)) as Example;
    app.startAppOpenedTracking();
    app.onConsentGranted('prompt');
    await settle();
    assert.deepEqual(names(), ['app_opened', 'analytics_consent_granted']);
  });
});

test('the incoming links example, run as written, counts only links given out outside the app', async () => {
  const file = join(dir, 'native-intent.ts');
  writeFileSync(file, `const calls = (globalThis as any).calls;
const track = (name: string) => { calls.push(name); };
const noteEntryPoint = (entry: string) => { calls.push(entry); };
${exampleCode('src/app/+native-intent.tsx')}`);
  const calls: string[] = [];
  (globalThis as unknown as { calls: string[] }).calls = calls;
  const { redirectSystemPath } = (await import(pathToFileURL(file).href)) as { redirectSystemPath(link: { path: string; initial: boolean }): string };
  const open = (path: string) => {
    calls.length = 0;
    assert.equal(redirectSystemPath({ path, initial: false }), path);
    return [...calls];
  };
  for (const own of ['runlog://auth/callback?code=1', 'runlog:///auth/callback', 'https://runlog.example/auth/callback', '/auth/callback']) assert.deepEqual(open(own), ['other'], own);
  for (const referral of ['runlog://r/abc', 'https://runlog.example/r/abc']) assert.deepEqual(open(referral), ['link', 'referral_link_opened'], referral);
  assert.deepEqual(open('https://runlog.example/runs/12?src=email'), ['link', 'deep_link_opened']);
  assert.deepEqual(open('runlog://log?from=widget'), ['widget']);
});
