# Provider: Mixpanel

Read this only if the app uses `mixpanel-react-native`. It says how Mixpanel receives what the
adapter sends: screen views, properties, identity, reset, sessions, consent, the real-time view. It
holds no event list: events and properties come from AREA's registry, names from AREA's naming
rules (`get_naming_rules`, `check_name`).

The signatures below come from `mixpanel-react-native` (its `index.d.ts`): check them against the
installed version rather than copying them from here.

## Concepts

| Adapter concept | In Mixpanel |
| --- | --- |
| Screen view | No dedicated call: `track('screen_viewed', { screen_name })`. The event's literal name is AREA's |
| Common and user properties | Super properties: `registerSuperProperties({ … })`, attached to every later event |
| Profile properties | People properties: `getPeople().set({ … })`, on the profile, not on events |
| Identity | `identify(distinctId)` |
| Reset | `reset()`: clears the super properties and generates a new distinct id |
| Sessions | `trackAutomaticEvents`, the constructor's second argument |
| Consent, second layer | `init(optOutTrackingDefault)`, then `optInTracking()` and `optOutTracking()` |
| Real-time view | Live View, or the Events view filtered on your device |

## Properties: super properties, and a copy on the profile

AREA's common properties and user properties go out as super properties, so every event carries
the values of its time. User-scope properties (`user_plan`, `is_trial`, `is_internal`) can also be
copied onto the profile with `getPeople().set`, for profile-based cohorts. The sync point sends
both.

## Sessions: one flag decides what is measurable

`trackAutomaticEvents` is the SDK's largest implicit choice. With `false`, no session events, so no
session length or frequency. With `true`, sessions defined by the SDK, not by the product.

AREA measures retention on `core_action_completed` and engagement on `core_action_completed` and
`app_opened`: `false` is enough for every AREA KPI. Decide explicitly and write it in a comment next
to the constructor; never describe a report that assumes sessions the app does not capture. If the
product really needs sessions, define them yourself as app events, with a question in the plan.

## JavaScript mode and native mode

In JavaScript mode (`useNative = false`, the constructor's third argument, for instance in Expo Go
or a build without the native module), Mixpanel does not capture the app defaults
(`$app_version_string`…): sending `app_version` as a super property is then required, not redundant.
The system (`$os`) depends on the version of the SDK: 3.3.0 adds it to each event in this mode too. Read
`getMetaData` in the installed package, and send `platform` when it is not there. Check which mode the
app runs in.

## Identity and reset

- `identify(userId)` after the authentication system confirms the sign-in. How the anonymous
  history joins the identified user depends on the project's identity merge setting: check it once.
- `reset()` clears the super properties and the distinct id. The sync point sets the properties
  again right after. People properties stay on the old profile; the new distinct id starts without
  them.
- A reset at launch for a user who is not signed in makes every launch a new user
  ([patterns.md](../patterns.md#reset-on-sign-out-only)).

## Consent, the second layer

The adapter's gate stays the rule. Mixpanel adds an SDK-side opt-out that also covers what the SDK
would send on its own (automatic events when `trackAutomaticEvents` is `true`):

- `init(true)`: the SDK starts opted out (`optOutTrackingDefault`);
- `optInTracking()` on grant, `optOutTracking()` on withdrawal.

## The token reaches the build

In development, the project token often comes from a local `.env`, ignored by git. A cloud build
only gets it from the build service's secrets or environment variables (an `EXPO_PUBLIC_` variable
is inlined at build time). See
[verification.md](../verification.md#the-providers-configuration-reaches-the-release-build): a
missing token gives zero events and zero errors.

## Provider implementation, an example

For the provider interface of [adapter.md](../adapter.md). Path and names are examples.

```ts
// src/analytics/provider.ts
import { Mixpanel } from 'mixpanel-react-native';
import type { Provider } from './index';

/**
 * false: no automatic session events. AREA's KPIs read core_action_completed and app_opened, not
 * sessions. Set it to true only if the plan asks a question that needs the SDK's sessions.
 */
const trackAutomaticEvents = false;

const USER_SCOPE = ['user_plan', 'is_trial', 'is_internal'];

export function createProvider(token: string): Provider {
  const mixpanel = new Mixpanel(token, trackAutomaticEvents);
  void mixpanel.init(true); // optOutTrackingDefault: the SDK starts off, the gate opens it

  return {
    track(event, properties) {
      mixpanel.track(event, properties);
    },
    screen(screenName) {
      mixpanel.track('screen_viewed', { screen_name: screenName });
    },
    identify(userId) {
      void mixpanel.identify(userId);
    },
    setProperties(properties) {
      mixpanel.registerSuperProperties(properties);
      const profile = Object.fromEntries(Object.entries(properties).filter(([key]) => USER_SCOPE.includes(key)));
      if (Object.keys(profile).length > 0) mixpanel.getPeople().set(profile);
    },
    reset() {
      // sign-out or consent withdrawal only, never at launch
      mixpanel.reset();
    },
    setCollectionEnabled(enabled) {
      if (enabled) mixpanel.optInTracking();
      else mixpanel.optOutTracking();
    },
  };
}
```

The token comes from configuration, never from the source: `createProvider(token)` is called by
the start-up code with the value the build received.
