# Integration examples, React Native and Expo

Every example calls the app's thin adapter ([adapter.md](adapter.md)): `track`, `screen`,
`identify`, `reset`, `syncProperties`, `setConsent`. Paths such as `@/analytics` and
`@/features/runs` are examples: use the app's own. The app is a fictional running app whose core
action is logging a run, typed `run` or `walk`.

Library APIs move between versions: check each call against the version the app has installed.

## The core action, from its executor

```ts
// src/features/runs/log-run.ts
import { track } from '@/analytics';
import { runs } from './repository';
import { checkAhaMoment } from './aha-moment';

/** The only way a run gets saved: the screen, the widget and the notification action call this. */
export async function logRun(input: RunInput): Promise<Run> {
  const run = await runs.save(input); // the outcome: nothing is sent if this throws
  track('core_action_completed', { core_action_type: input.kind });
  checkAhaMoment(run);
  return run;
}
```

```tsx
// src/app/(tabs)/log.tsx: the screen calls the executor and sends nothing itself
async function onSave() {
  await logRun(form);
  router.back();
}
```

A background import from a health store calls `runs.save` directly, not `logRun`: it is not a user
action and sends no `core_action_completed`.

If the app's legacy list maps `run_saved` to `core_action_completed`, the executor sends
`track('run_saved', { run_kind: input.kind })` under the names the list maps, and never
`core_action_completed` as well.

## The aha moment

```ts
// src/features/runs/aha-moment.ts
import { track } from '@/analytics';
import { runs } from './repository';
import { firstLaunchAt } from '@/analytics/app-opened';

/** The hypothesis in force, as in .area/plan.yaml: a second run within 7 days of the first launch. */
const AHA_VERSION = 'second-run-first-week';
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function checkAhaMoment(run: Run): void {
  const start = firstLaunchAt(); // undefined for users who were there before the app adopted AREA
  if (start === undefined || run.createdAt - start > WINDOW_MS) return;
  // True at exactly one completion: the run that makes the count reach 2.
  if (runs.countBetween(start, start + WINDOW_MS) === 2) {
    track('aha_moment_reached', { aha_version: AHA_VERSION, core_action_type: run.kind });
  }
}
```

The condition holds at one completion, so the event goes out once without a persisted flag. If it
went out twice (data deleted and logged again), the KPI would still read only the first.

## `app_opened` and consent

```ts
// src/analytics/app-opened.ts: in the adapter folder, never in a screen
import { AppState } from 'react-native';
import * as Linking from 'expo-linking';
import { hasConsent, identify, setConsent, track } from './index';
import { storage } from './storage'; // the app's synchronous key-value store
import { storeConsent } from './consent';
import { hasDataFromPreviousVersion } from '@/features/migration'; // the app's own check
import { currentUserId } from '@/features/auth/session'; // null when nobody is signed in; an app without accounts drops it

type EntryPoint = 'icon' | 'notification' | 'link' | 'widget' | 'shortcut' | 'other';

const FIRST_LAUNCH_SENT = 'analytics.first_launch_sent';
const FIRST_LAUNCH_AT = 'analytics.first_launch_at';
const ENTRY_SETTLE_MS = 1000; // time for the notification and link handlers to note the entry point
const LAUNCH_LINK_TIMEOUT_MS = 3000;

/**
 * A notification that opens a link stays a notification; a widget that opens a link stays a widget; a
 * link the app gave itself, noted as 'other', is not an incoming link.
 */
const PRIORITY: Record<EntryPoint, number> = { notification: 3, widget: 2, shortcut: 2, other: 2, link: 1, icon: 0 };

let noted: EntryPoint | null = null;
let inForeground = false;
let openOwed = false; // the app came to the foreground, and its app_opened has not gone out yet

/** Called by the handler that brought the app up: notification, link, widget, shortcut. */
export function noteEntryPoint(entry: EntryPoint): void {
  if (noted && PRIORITY[noted] > PRIORITY[entry]) return;
  noted = entry;
}

function takeEntryPoint(): EntryPoint {
  const entry = noted ?? 'icon';
  noted = null;
  return entry;
}

export function firstLaunchAt(): number | undefined {
  return storage.getNumber(FIRST_LAUNCH_AT);
}

/** One app_opened per opening, as soon as the gate is open. is_first_launch stays true until it goes out. */
export function sendOwedOpen(): void {
  if (!openOwed || !hasConsent()) return;
  openOwed = false;
  const firstSend = !storage.getBoolean(FIRST_LAUNCH_SENT);
  const is_first_launch = firstSend && !hasDataFromPreviousVersion(); // an update is not an install
  track('app_opened', { entry_point: takeEntryPoint(), is_first_launch });
  if (firstSend) storage.set(FIRST_LAUNCH_SENT, true);
  if (is_first_launch) storage.set(FIRST_LAUNCH_AT, Date.now());
}

export function startAppOpenedTracking(): void {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), LAUNCH_LINK_TIMEOUT_MS));
  const launchLink = Promise.race([Linking.getInitialURL(), timeout])
    .then((url) => {
      if (url) noteEntryPoint('link');
    })
    .catch(() => undefined);

  // The process starting is not an opening: the system also starts the app in the background, with
  // nobody in front of it (a silent push, a background task, a health data delivery). An opening is
  // the first 'active' of the process, then each 'active' that follows a 'background'. 'inactive'
  // alone (control center, app switcher, a system dialog) is not one.
  const onActive = () => {
    if (inForeground) return;
    inForeground = true;
    openOwed = true;
    void launchLink.then(() => setTimeout(sendOwedOpen, ENTRY_SETTLE_MS));
  };
  AppState.addEventListener('change', (state) => {
    if (state === 'active') onActive();
    if (state === 'background') {
      inForeground = false;
      noted = null;
    }
  });
  if (AppState.currentState === 'active') onActive(); // already in front when this runs
}

/**
 * AREA's order: the consent, then the app_opened it unblocks, then analytics_consent_granted.
 * A refusal sends nothing. A second grant in the same process sends no second app_opened.
 */
export function onConsentGranted(consent_source: 'prompt' | 'settings'): void {
  storeConsent(true);
  setConsent(true); // opens the gate and sets the properties again
  const userId = currentUserId();
  if (userId) identify(userId); // the identify of an earlier sign-in was dropped at the closed gate
  sendOwedOpen();
  track('analytics_consent_granted', { consent_source });
}

export function onConsentWithdrawn(): void {
  storeConsent(false);
  setConsent(false); // closes the gate at once and resets the SDK
}
```

`hasDataFromPreviousVersion()` belongs to the app: local data from an earlier version means an
update, not an install. In an app that adopts AREA, it is what keeps every existing user from
counting as new. The same rule keeps `FIRST_LAUNCH_AT` unset for them, so they never get an aha
moment rebuilt.

An app the system starts in the background sends nothing until the user opens it: its state is then
`background`, not `active`. Sent as soon as the code runs, `app_opened` would count people who did not
open the app: more active users, a better open retention, a first launch on the wrong day.

## Start-up

```tsx
// src/app/_layout.tsx
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { init, syncProperties } from '@/analytics';
import { createProvider } from '@/analytics/provider'; // the provider implementation
import { getStoredConsent } from '@/analytics/consent';
import { startAppOpenedTracking } from '@/analytics/app-opened';
import { refreshEnvironment } from '@/analytics/environment';
import { ScreenTracker } from '@/analytics/screen-tracker';

init(createProvider(), getStoredConsent()); // module scope: before the first render and any handler

export default function RootLayout() {
  useEffect(() => {
    startAppOpenedTracking();
    void refreshEnvironment().then(syncProperties); // the runtime read is async
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncProperties(); // a permission may have changed in the settings
    });
    return () => sub.remove();
  }, []);

  return (
    <>
      <ScreenTracker />
      <Stack />
    </>
  );
}
```

## `screen_viewed` from Expo Router, in one place

Only if the plan keeps the navigation mechanic. No reference KPI depends on it.

```tsx
// src/analytics/screen-tracker.tsx
import { useEffect, useRef } from 'react';
import { useSegments } from 'expo-router';
import { screen, type Lists } from './index';

/** Route pattern → screen_name, the plan's closed list. Dynamic segments stay patterns: no ids. */
const SCREENS: Record<string, Lists['screen_name']> = {
  '(tabs)': 'home',
  '(tabs)/history': 'history',
  '(tabs)/history/[runId]': 'run_detail',
  settings: 'settings',
};

export function ScreenTracker(): null {
  const segments = useSegments();
  const key = segments.join('/');
  const last = useRef<string | null>(null);

  useEffect(() => {
    const screenName = SCREENS[key];
    if (!screenName || last.current === screenName) return;
    last.current = screenName;
    screen(screenName);
  }, [key]);

  return null;
}
```

One listener covers every screen by construction: no effect in each screen, and the map doubles as
the declared list the audit compares with what the code sends. A route missing from the map sends
nothing: add it, and its value to `closed_lists.screen_name` in the plan. Check the segments your
router version returns for index routes and groups before you write the map.

## Permissions

```ts
// src/features/permissions/request.ts: the one function every permission request goes through
import * as Notifications from 'expo-notifications';
import * as MediaLibrary from 'expo-media-library';
import { track, syncProperties } from '@/analytics';

export async function requestNotifications(): Promise<boolean> {
  const result = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true, allowProvisional: true },
  });
  const provisional = result.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  if (result.granted || provisional) {
    track('permission_granted', {
      permission_type: 'notifications',
      permission_scope: provisional ? 'provisional' : 'full',
    });
  } else {
    // Also sent when Android denies without a dialog after two refusals.
    track('permission_denied', { permission_type: 'notifications' });
  }
  syncProperties(); // a property such as notifications_enabled follows at once
  return result.granted || provisional;
}

export async function requestPhotos(): Promise<boolean> {
  const result = await MediaLibrary.requestPermissionsAsync();
  if (result.granted) {
    track('permission_granted', {
      permission_type: 'photos',
      permission_scope: result.accessPrivileges === 'limited' ? 'limited' : 'full',
    });
  } else {
    track('permission_denied', { permission_type: 'photos' });
  }
  return result.granted;
}
```

Send only when the system answers a request. A permission read at launch without a request
(`getPermissionsAsync`) is state for a user property, not an event.

## Notification opened

```ts
// src/features/notifications/opened.ts, registered once at start-up
import * as Notifications from 'expo-notifications';
import { track } from '@/analytics';
import { noteEntryPoint } from '@/analytics/app-opened';

type NotificationType =
  | 'reminder' | 're_engagement' | 'streak_reminder' | 'social'
  | 'promotional' | 'content_update' | 'transactional';

const TYPES: readonly NotificationType[] = [
  'reminder', 're_engagement', 'streak_reminder', 'social',
  'promotional', 'content_update', 'transactional',
];
const handled = new Set<string>();

function onResponse(response: Notifications.NotificationResponse): void {
  const { identifier, content } = response.notification.request;
  if (handled.has(identifier)) return; // the launch response can arrive through both paths
  handled.add(identifier);

  const data = (content.data ?? {}) as { notification_type?: string; from_server?: boolean };
  const notification_type = TYPES.find((t) => t === data.notification_type) ?? 'reminder';
  track('notification_opened', {
    notification_type, // set in the payload by whoever creates the notification
    delivery_type: data.from_server ? 'push' : 'local',
  });
  noteEntryPoint('notification'); // the app_opened that follows carries entry_point: notification
}

export function startNotificationTracking(): void {
  void Notifications.getLastNotificationResponseAsync().then((r) => r && onResponse(r));
  Notifications.addNotificationResponseReceivedListener(onResponse);
}
```

A notification action that completes the core action (a "log it" button on a reminder) calls
`logRun`, the executor, which sends `core_action_completed`.

## Deep links

```ts
// src/app/+native-intent.tsx: Expo Router passes every incoming link through here
import { track } from '@/analytics';
import { noteEntryPoint } from '@/analytics/app-opened';

type LinkSource = 'email' | 'social' | 'qr_code' | 'other';
const SOURCES: readonly LinkSource[] = ['email', 'social', 'qr_code'];
/** Links the app gives itself through its URL scheme: nobody gave them out, so they are not incoming links. */
const OWN_PATHS = ['/auth/callback'];

/** Expo Router passes the whole URL: in runlog://auth/callback, 'auth' is the host, not the path. */
function routeOf(url: URL): string {
  const web = url.protocol === 'https:' || url.protocol === 'http:';
  return web ? url.pathname : `/${url.host}${url.pathname}`.replace(/^\/+/, '/');
}

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const url = new URL(path, 'https://app.invalid');
    if (url.searchParams.get('from') === 'widget') {
      noteEntryPoint('widget'); // the app's own widget: not an external link
      return path;
    }
    const route = routeOf(url);
    if (OWN_PATHS.includes(route)) {
      noteEntryPoint('other'); // the return from a sign-in page: no deep_link_opened
      return path;
    }
    noteEntryPoint('link');
    if (route.startsWith('/r/')) {
      track('referral_link_opened', {}); // a referral link, never also deep_link_opened
    } else {
      const source = url.searchParams.get('src');
      track('deep_link_opened', { link_source: SOURCES.find((s) => s === source) ?? 'other' });
    }
  } catch {
    // an unreadable link still opens the app
  }
  return path;
}
```

Links the app opens itself (from a notification handler, from inside the app) do not send
`deep_link_opened`: the notification already counted the return.

## The core action from a widget or an extension

**A widget that opens the app** with a link (`runlog://log?from=widget`) lands in the app:
`redirectSystemPath` notes `widget` as the entry point and sends no `deep_link_opened`, and the
route it opens runs the executor.

```ts
// the route the widget link opens
await logRun({ kind: 'run', quick: true }); // sends core_action_completed like any other surface
```

**A widget handled in JavaScript** (an Android widget library that runs a headless task): the task
runs outside the root layout, so it initializes the adapter itself, then calls the same executor.

```ts
// src/widgets/task-handler.ts
import { init } from '@/analytics';
import { createProvider } from '@/analytics/provider';
import { getStoredConsent } from '@/analytics/consent';
import { logRun } from '@/features/runs/log-run';

export async function widgetTaskHandler(props: { clickAction?: string }): Promise<void> {
  init(createProvider(), getStoredConsent()); // no consent stored: the gate drops the event
  if (props.clickAction === 'LOG_RUN') await logRun({ kind: 'run', quick: true });
}
```

**A native extension** (an interactive iOS widget running an App Intent, a share extension, a watch
app) cannot reach the JavaScript adapter. It sends through a native mirror of it: the same event
name and properties as the catalog, the identifier the app stores in its App Group, and nothing at
all unless the consent stored there is granted.

```swift
// The extension side of the mirror: a sketch, adapt it to the provider's native SDK.
let shared = UserDefaults(suiteName: "group.example.runlog")
guard shared?.bool(forKey: "analytics.consent") == true,
      let distinctId = shared?.string(forKey: "analytics.distinct_id") else { return }
sendEvent("core_action_completed", userId: distinctId, properties: ["core_action_type": "run"])
```

The app writes the consent and the identifier to the App Group whenever they change. When neither
path is possible, the action is executed by the server, which sends the event with the same user
identifier.

## Satisfaction question and NPS

```ts
// src/features/feedback/answer.ts
import { track } from '@/analytics';

type TriggerContext = 'post_aha_moment' | 'post_positive_event' | 'day_7' | 'day_30';

export function onSatisfactionAnswer(liked: boolean, trigger_context: TriggerContext): void {
  track('satisfaction_prompt_answered', {
    satisfaction_answer: liked ? 'positive' : 'negative',
    trigger_context,
  });
}

export function onNpsAnswer(score: number, trigger_context: TriggerContext): void {
  // The free-text comment, if any, never goes into a property.
  track('nps_answered', { nps_score: Math.round(score), trigger_context });
}
```

Sent from the answer handler. The question shown and ignored sends nothing. A change in how often
or when the question is asked goes in the plan's `setup_changes`: it moves `declared_satisfaction`.

## Review prompt

```ts
// src/features/feedback/review.ts
import * as StoreReview from 'expo-store-review';
import { track } from '@/analytics';

/** Called from a moment the app chose (after the aha moment, after a positive event), never a button. */
export async function askForReview(trigger_context: 'post_aha_moment' | 'post_positive_event' | 'day_7' | 'day_30'): Promise<void> {
  if (!(await StoreReview.isAvailableAsync())) return;
  track('review_prompt_triggered', { trigger_context }); // the app asked; the store decides
  await StoreReview.requestReview();
}
```

Never conditioned on a positive satisfaction answer. A "rate the app" button in the settings opens
the store page and sends nothing.

## Sharing and invitations

```ts
// src/features/sharing/share.ts
import { Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { track } from '@/analytics';

/** Sent when the share starts: the platforms do not all say whether it went through. */
export async function shareRun(run: Run): Promise<void> {
  track('content_shared', { content_type: 'run', share_method: 'share_sheet' });
  await Share.share({ message: runSummary(run), url: runUrl(run) });
}

/** The "Share the app" button AREA expects in every app: the link to the store page is enough. */
export async function shareApp(): Promise<void> {
  track('invite_shared', { share_method: 'share_sheet' });
  await Share.share({ message: STORE_URL });
}

export async function copyInviteLink(link: string): Promise<void> {
  await Clipboard.setStringAsync(link);
  track('invite_shared', { share_method: 'link_copied' });
}

export async function shareInvite(link: string): Promise<void> {
  track('invite_shared', { share_method: 'share_sheet' });
  await Share.share({ message: inviteText(link) });
}
```

`content_type` comes from the plan's `closed_lists.content_type`. Opening the invite screen sends
nothing, and neither does exporting one's own data. One share sends one event: content whose link
carries a referral code stays `content_shared`. An invitation to a shared space or a challenge sends
`invite_shared` when its link also invites the person to install the app, `feature_used` otherwise.

## Referral

```ts
// src/features/referral/apply.ts
import { track } from '@/analytics';

export async function applyReferralCode(code: string, referral_source: 'code' | 'link'): Promise<void> {
  await api.referrals.apply(code); // the server attaches the referral to the account
  track('referral_code_applied', { referral_source });
}
```

`reward_received` is sent where the reward is granted, often the server, with `reward_reason` and
`reward_type`, never an amount.

## Identity: sign-in and sign-out

```ts
// src/features/auth/session.ts
import { identify, reset } from '@/analytics';

export async function signIn(credentials: Credentials): Promise<void> {
  const session = await auth.signIn(credentials); // confirmed by the authentication system
  identify(session.user.id); // an internal id, never the email
}

/** Read again when consent is given (onConsentGranted). */
export function currentUserId(): string | null {
  return auth.currentSession()?.user.id ?? null;
}

/** The sign-out action, the transition, is the only place that resets. */
export async function signOut(): Promise<void> {
  await auth.signOut();
  reset();
}
```

Never reset from an auth listener on the "no session" state: it is the state of every anonymous user
at launch, and each launch would become a new user.

## Environment at runtime, and internal users

```ts
// src/analytics/environment.ts
import { Platform } from 'react-native';
import { readIosAppEnvironment } from '@/native/app-environment'; // a small native module of the app
import { storage } from './storage';

type Environment = 'production' | 'staging' | 'development';

let environment: Environment = __DEV__ ? 'development' : 'production';

/** Reads where the install comes from, once at start-up. */
export async function refreshEnvironment(): Promise<void> {
  if (__DEV__) return;
  if (Platform.OS === 'ios') {
    // StoreKit's app transaction says sandbox for a distributed test build, production for the store.
    // A read that fails says nothing: keep the last answer, or a real customer would leave the KPIs.
    const answer = await readIosAppEnvironment().catch(() => null);
    if (answer) storage.set('analytics.store_environment', answer);
    const known = answer ?? storage.getString('analytics.store_environment') ?? 'production';
    environment = known === 'production' ? 'production' : 'staging';
  } else if (storage.getBoolean('analytics.tester')) {
    environment = 'staging'; // an explicit setting the testers turn on
  }
}

export function detectEnvironment(): Environment {
  return environment;
}

/** Set from the install by a hidden setting, not only when a team account signs in. */
export function isInternalInstall(): boolean {
  return storage.getBoolean('analytics.internal') ?? false;
}
```

The hidden setting (a long press on the version number, a debug menu) writes the flag and calls
`syncProperties()`. A build-time variable is not a substitute: the store release is the tested
binary, promoted without a rebuild.

## Common properties kept current

Call `syncProperties()` after anything that changes a property it reads: a plan change after a
purchase or a server update, a permission answered, the internal flag toggled, a sign-in or a
sign-out (the adapter already does it for those two), and on every return to the foreground.
