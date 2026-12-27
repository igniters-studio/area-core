# The analytics adapter

What the app's analytics layer must guarantee before area-fix adds an event to it, whatever its
implementation. If the app already has one, extend it until it meets this contract; if it has
none, create one where the project keeps its shared code. Method names and paths below are
examples; the guarantees are not. List the adapter's folder under `adapter` in `.area/plan.yaml`:
`area-core scan` then flags any SDK import outside it.

## 1. Two interfaces

**App side**, what screens, hooks and services call:

| Function | Role |
| --- | --- |
| `track(event, properties)` | Typed per event: the name picks the properties it requires. This is what the app calls |
| `screen(screenName)` | The screen view, for the navigation mechanic, called from one navigation listener. The literal event name belongs to the provider side |
| `identify(userId)` | The user identifier from the authentication system, after it confirmed the sign-in |
| `syncProperties()` | Re-reads the common and user properties from their sources and sets them all |
| `setConsent(granted)` / `hasConsent()` | Opens or closes the gate; says whether it is open, whatever the reason |
| `reset()` | Erases the identity and what was handed to the SDK. Sign-out and consent withdrawal only |

**Provider side**, the only interface the adapter knows: `track`, `screen`, `identify`,
`setProperties`, `reset`, and optionally `setCollectionEnabled` (the SDK's own collection switch).
One implementation per provider ([providers/](providers/)). Changing provider changes that file and
nothing else.

## 2. One way out

- Everything that reaches the provider goes through the adapter: events, screen views, identity,
  properties. Only the provider implementation imports the SDK.
- An adapter not initialized yet ignores the call, and says so in development.
- This is the choke point: a list of callers can never be proven complete, a single way out covers
  every caller by construction.

## 3. The consent gate

When regulations require consent for audience measurement:

- The gate lives in the adapter, nowhere else. No call site checks consent.
- Closed by default. At start-up it takes the stored choice; with no choice, it stays closed.
- Before consent, calls are dropped, never queued: no event, screen view, identity or property is
  kept to be sent later.
- On grant: only later calls go out, the properties are set again by `syncProperties()`, then the
  first `app_opened` the gate held back is sent, then `analytics_consent_granted`
  ([integration-examples.md](integration-examples.md#app_opened-and-consent)).
- On withdrawal: the gate closes at once and `reset()` erases what the SDK holds.
- `reset()` is not gated: it sends nothing, it erases.
- The SDK's own collection switch is a second layer for what the SDK sends by itself (sessions,
  automatic events). It never replaces the gate, which is the only thing that sees the app's calls.

When the app ships where no consent is required, the plan says so (`mechanics.consent.present:
false`, with a note) and the gate stays open from start-up.

## 4. Common and user properties

- AREA's Foundations set the minimum (`app_version`, `platform`, `environment`, and as user
  properties `user_plan`, `is_trial` and `is_internal` when they apply). Read their scope and
  values with `get_entry` or `get_framework` (section `properties`).
- One sync point, idempotent: `syncProperties()` reads each property from its source and sets
  them all. It runs at start-up, after `identify`, after `reset`, on consent grant, when a state it
  describes changes (a purchase, a sign-in, a permission answered), and when the app comes back to
  the foreground (a permission changed in the system settings).
- Mirror rule: every property the plan or the catalog lists has a source in the sync point, and
  every source in the sync point has its entry.
- `user_plan` carries the tier, `is_trial` the status on that tier: never `trial` as a tier.
- `environment` is detected at runtime, never at build time: a distributed test build is the same
  binary as the store one ([patterns.md](patterns.md#environment-and-internal-users)).
- `is_internal` is set from the install (a hidden setting, a dedicated build), not only when a
  team account signs in.

## 5. Identity

- The user identifier comes from the authentication system, once it confirmed the sign-in. Never
  an email, never a name.
- An `identify` made before consent is dropped, like any call. Call it again when consent is given, with
  the user of the current session: otherwise someone already signed in stays anonymous until their next
  sign-in.
- When the identifier changes (anonymous to signed in), the provider is told so the journey before
  stays with the same user: `identify` is enough for most providers, some need an explicit alias.
- `reset()` runs on the transition from signed in to signed out (the sign-out action), never on the
  "no session" state at launch: that state is every anonymous user's first launch, and a reset
  there makes each launch a new user ([patterns.md](patterns.md#reset-on-sign-out-only)).
- Extensions (widget, share extension, watch) use the same identifier, shared through an App Group
  on iOS.

## 6. A thin adapter, in TypeScript

```ts
// src/analytics/index.ts (example path)
import type { AppEventName, AppPropertiesOf } from './area.gen'; // npx area-framework types --out src/analytics/area.gen.ts
import { currentProperties } from './properties';

/** The plan's closed lists, as types. Keep them equal to .area/plan.yaml. */
export type Lists = {
  core_action_type: 'run' | 'walk';
  screen_name: 'home' | 'history' | 'run_detail' | 'settings';
  content_type: 'run';
};

/** The app's own events: app_events in the plan, each answering a question written there. */
type OwnEvents = {
  goal_reached: { goal_type: 'distance' | 'frequency' };
};

type Events = { [E in AppEventName]: AppPropertiesOf<E, Lists> } & OwnEvents;
export type EventName = keyof Events;

export interface Provider {
  track(event: string, properties: Record<string, unknown>): void;
  screen(screenName: string): void;
  identify(userId: string): void;
  setProperties(properties: Record<string, unknown>): void;
  reset(): void;
  setCollectionEnabled?(enabled: boolean): void;
}

let provider: Provider | null = null;
let consent = false;

export function init(implementation: Provider, storedConsent: boolean): void {
  provider = implementation;
  provider.setCollectionEnabled?.(storedConsent);
  consent = storedConsent;
  if (consent) syncProperties();
}

function open(): boolean {
  if (!provider) {
    if (__DEV__) console.warn('[analytics] called before init');
    return false;
  }
  return consent;
}

export function hasConsent(): boolean {
  return provider !== null && consent;
}

export function track<E extends EventName>(event: E, properties: Events[E]): void {
  if (!open()) return; // before consent: dropped, never queued
  provider!.track(event, properties as Record<string, unknown>);
}

export function screen(screenName: Lists['screen_name']): void {
  if (!open()) return;
  provider!.screen(screenName);
}

export function syncProperties(): void {
  if (!open()) return;
  provider!.setProperties(currentProperties());
}

export function identify(userId: string): void {
  if (!open()) return;
  provider!.identify(userId);
  syncProperties();
}

export function reset(): void {
  provider?.reset(); // not gated: it erases, it sends nothing
  syncProperties();
}

export function setConsent(granted: boolean): void {
  if (granted === consent) return;
  consent = granted;
  provider?.setCollectionEnabled?.(granted);
  if (granted) syncProperties();
  else provider?.reset();
}
```

```ts
// src/analytics/properties.ts (example path): the sources of the sync point
import * as Application from 'expo-application';
import { Platform } from 'react-native';
import { detectEnvironment, isInternalInstall } from './environment';
import { getCurrentPlan } from '@/features/account/plan'; // the app's own source

export function currentProperties(): Record<string, unknown> {
  return {
    app_version: Application.nativeApplicationVersion ?? 'unknown',
    platform: Platform.OS, // 'ios' | 'android'
    environment: detectEnvironment(), // read at runtime
    is_internal: isInternalInstall(),
    user_plan: getCurrentPlan(), // only if the app has a paid offer
  };
}
```

The generated `area.gen.ts` types every AREA event and the legacy names that replace those they
fill. Without `area-framework` in the app, write the same thing by hand: one type per event, its
required properties required, its closed lists as literal unions. A loose
`track(name: string, properties: object)` is only the escape hatch under the typed one.

A legacy event that lacks a required property: the generated type carries only the properties its
entry maps. Add the missing one, under AREA's name, by intersecting the event's type in `Events`,
not by editing `.area/legacy.yaml`.

An own event of the list (`own: true`): AREA does not know its properties, so the generated type accepts
any. Type them by hand in `Events`, with what the code sends today.

## 7. What the audit checks

1. No SDK call outside the adapter (`area-core scan` lists the imports).
2. The gate exists in the adapter, closed by default, with no queue.
3. Nothing goes out before consent: no event at initialization, no property set before the grant,
   no call that bypasses the adapter, no SDK that sends by itself before the grant.
4. `reset()` runs only on sign-out and consent withdrawal.
5. The mirror rule holds both ways.
6. Screen views go through the screen primitive, never as a hand-written `screen_view`.
7. The provider's configuration reaches the release build ([verification.md](verification.md)).
