# Provider: Firebase Analytics (GA4)

Read this only if the app uses `@react-native-firebase/analytics`. It says how Firebase receives
what the adapter sends: screen views, properties, identity, reset, sessions, consent, the debug
view. It holds no event list: events and properties come from AREA's registry, names from AREA's
naming rules (`get_naming_rules`, `check_name`).

Sources, to check again against the installed version:

- Native references: `FirebaseAnalytics` (Android) and `FIRAnalytics` (iOS) on firebase.google.com.
- React Native Firebase, "Analytics usage", and the package's source (`lib/modular`,
  `lib/types/analytics`).
- GA4 collection limits, and the GA4 BigQuery export schema, on support.google.com.

## Concepts

| Adapter concept | In Firebase |
| --- | --- |
| Screen view | The event `screen_view` (`screen_name`, `screen_class`), sent by the provider implementation. The plan still says `screen_viewed` |
| Common and user properties | User properties: `setUserProperties`, string values only. Not default event parameters |
| Identity | `setUserId(analytics, id)` |
| Reset | `setUserId(analytics, null)` then `resetAnalyticsData(analytics)` |
| Sessions | `session_start` and `user_engagement`, automatic once collection is on |
| Consent, second layer | `analytics_auto_collection_enabled: false`, then `setAnalyticsCollectionEnabled`; `setConsent` for Google's consent mode |
| Real-time view | DebugView |

Use the modular API (`getAnalytics()`, then `logEvent(getAnalytics(), …)`). The namespaced API
(`analytics().logEvent(…)`) is kept for compatibility only.

## Screen views: `screen_view`, not `screen_viewed`

Firebase's native reference names `screen_view` as the event for manual screen views. The provider
implementation translates the adapter's `screen(screenName)` into
`logEvent(analytics, 'screen_view', { screen_name, screen_class })`.

- `logScreenView()` only wraps that call and is marked deprecated in recent versions: call
  `logEvent` directly.
- AREA allows it: the sending layer may translate `screen_viewed` into a tool's native screen
  event. The plan and the catalog know one name, `screen_viewed`. In the data, the same concept
  arrives as `screen_view`: neither a gap nor a rename.
- `screen_view` is a reserved name everywhere else: only the provider implementation writes it.
  `area-core scan` flags it anywhere outside the adapter.
- Turn off automatic screen reporting (below), or Firebase also sends its own `screen_view` for
  native view controllers and activities, which match nothing in the app.

## Properties go to user properties

The common and user properties describe the user's state (tier, trial, team flag, environment,
permissions, the language chosen in the app). In Firebase they are user properties:

1. They describe the user, not the event.
2. They do not use the budget of 25 parameters per event.
3. They still break every event down: the BigQuery export carries, on each event's row, the user
   properties set at that time.

Limits: 25 user properties, names up to 24 characters, values up to 36. Keep values short: a tier
fits, free text does not.

`setDefaultEventParameters` is for event context, data that qualifies events rather than the user.
None of AREA's common properties needs it.

### Do not send what GA4 already records

GA4 records several device and app defaults on every event. Sending them again as user properties
wastes the budget of 25:

| Property | GA4 column | Send it? |
| --- | --- | --- |
| `app_version` | `app_info.version` | No |
| `platform` | `platform` | No |
| `os_version` (an app property) | `device.operating_system_version` | No |
| `app_build` (an app property) | none: `app_info` carries no build number | Yes |
| `app_language` (an app property) | `device.language` is the device's language | Yes, if the app lets the user pick another |

The filter lives in the Firebase provider implementation, not in the plan: the plan and the mirror
rule do not change, and another provider still receives everything.

## Value types: no booleans

The native references accept strings, longs and doubles for event parameters, and strings only for
user properties. The JavaScript types accept anything, so a boolean reaches the native layer and is
not reported as AREA defines it.

The plan keeps booleans: that is the contract, the same for every provider. The Firebase provider
implementation converts each boolean to `'true'` or `'false'` before sending, for event parameters
and user properties alike. One place, the choke point, never the callers.

`null` or `undefined`: the key is left out of event parameters; for a user property, `null` clears
it. Objects and arrays are outside the contract.

## Limits

| Item | Limit |
| --- | --- |
| Event name | 40 characters, letters, digits and underscores, starting with a letter |
| Parameter name | 40 characters, same rules |
| Parameter value (string) | 100 characters |
| Parameters per event | 25 |
| Distinct event names | 500 per app user |
| User properties | 25; name 24 characters; value 36 characters |

These are AREA's limits too, except the 500 distinct names. Reserved names and prefixes are in
AREA's naming rules and apply to the whole plan, whatever the provider.

## Automatic collection and screen reporting

Two settings in `firebase.json`:

```json
{
  "react-native": {
    "analytics_auto_collection_enabled": false,
    "google_analytics_automatic_screen_reporting_enabled": false
  }
}
```

- `analytics_auto_collection_enabled: false`: nothing is collected until the app calls
  `setAnalyticsCollectionEnabled(getAnalytics(), true)`.
- `google_analytics_automatic_screen_reporting_enabled: false`: no automatic `screen_view`.

### Consent, the second layer

The adapter's gate stays the rule: it blocks the app's calls. Firebase also sends events on its own
(`first_open`, `session_start`, `user_engagement`), which the adapter never sees. Hence the second
layer:

- `analytics_auto_collection_enabled: false`: nothing at start-up;
- `setAnalyticsCollectionEnabled(analytics, true)` on grant, `false` on withdrawal;
- `setConsent(analytics, { analytics_storage, ad_storage, ad_user_data, ad_personalization })`
  for Google's consent mode, if the app falls under it.

Without the first setting, Firebase sends its automatic events before the user answers: an event
before consent, sent by the SDK instead of the app.

## Sessions

There is no switch like a "track automatic events" flag: once collection is on, Firebase sends
`session_start` and `user_engagement` itself (both reserved names). Sessions exist, defined by the
SDK (`setSessionTimeoutDuration` sets the timeout). AREA does not build a KPI on them: retention
and engagement read `core_action_completed` and `app_opened`.

## Reset

- `setUserId(analytics, null)` detaches the user identifier.
- `resetAnalyticsData(analytics)` clears the analytics data on the device and resets the app
  instance id.

Neither documents its effect on user properties: the sync point sets them all again after every
identify and reset.

A new app instance id is a new user for GA4. A reset at launch for a user who is not signed in
makes every launch a new user ([patterns.md](../patterns.md#reset-on-sign-out-only)).

## The configuration reaches the build

Firebase needs native configuration files: `GoogleService-Info.plist` (iOS) and
`google-services.json` (Android), referenced in the Expo config (`ios.googleServicesFile`,
`android.googleServicesFile`). When they are ignored by git, a cloud build only gets them from the
build service's file secrets. See [verification.md](../verification.md#the-providers-configuration-reaches-the-release-build).

## DebugView

Firebase batches events and sends them later: do not wait for them in the standard reports. Turn on
debug mode on the test device, then follow DebugView in the Firebase console:

- iOS: the launch argument `-FIRDebugEnabled` in the Xcode scheme;
- Android: `adb shell setprop debug.firebase.analytics.app <package_name>`.

## Provider implementation, an example

For the provider interface of [adapter.md](../adapter.md). Path and names are examples.

```ts
// src/analytics/provider.ts
import {
  getAnalytics,
  logEvent,
  resetAnalyticsData,
  setAnalyticsCollectionEnabled,
  setUserId,
  setUserProperties,
} from '@react-native-firebase/analytics';
import type { Provider } from './index';

type FirebaseValue = string | number;

/** Recorded by GA4 on every event (app_info.version, platform, device.operating_system_version). */
const RECORDED_BY_GA4: readonly string[] = ['app_version', 'platform', 'os_version'];

/** Firebase takes strings and numbers. Booleans are converted here, once. */
function toValue(value: unknown): FirebaseValue | undefined {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string' || typeof value === 'number') return value;
  return undefined;
}

function toParams(properties: Record<string, unknown>): Record<string, FirebaseValue> {
  const params: Record<string, FirebaseValue> = {};
  for (const [key, value] of Object.entries(properties)) {
    const converted = toValue(value);
    if (converted !== undefined) params[key] = converted;
  }
  return params;
}

function toUserProperties(properties: Record<string, unknown>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (RECORDED_BY_GA4.includes(key)) continue;
    const converted = toValue(value);
    out[key] = converted === undefined ? null : String(converted);
  }
  return out;
}

export function createProvider(): Provider {
  const analytics = getAnalytics();
  const report = (error: unknown) => console.warn('[analytics]', error); // analytics never crashes the app

  return {
    track(event, properties) {
      logEvent(analytics, event, toParams(properties)).catch(report);
    },
    screen(screenName) {
      // screen_view, Firebase's screen event; the plan says screen_viewed
      logEvent(analytics, 'screen_view', { screen_name: screenName, screen_class: screenName }).catch(report);
    },
    identify(userId) {
      setUserId(analytics, userId).catch(report);
    },
    setProperties(properties) {
      const props = toUserProperties(properties);
      if (Object.keys(props).length > 0) setUserProperties(analytics, props).catch(report);
    },
    reset() {
      // sign-out or consent withdrawal only, never at launch
      setUserId(analytics, null).catch(report);
      resetAnalyticsData(analytics).catch(report);
    },
    setCollectionEnabled(enabled) {
      // the second consent layer; assumes analytics_auto_collection_enabled: false
      setAnalyticsCollectionEnabled(analytics, enabled).catch(report);
    },
  };
}
```
