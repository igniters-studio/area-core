# Runtime check: confirm the events arrive

Reading the code says what should be sent. Only the analytics tool's debug view says what arrives.
This check is optional and manual: the owner (or the agent, with a simulator) drives the app while
the debug view is open. It needs no build service: a local development build is enough.

## Build the app locally

Analytics SDKs with native code do not run in Expo Go: use a development build.

```bash
npx expo run:ios                       # builds and runs on the iOS simulator (needs Xcode)
npx expo run:android                   # builds and runs on an emulator or a plugged device (needs Android Studio)
npx expo run:ios --device              # on a plugged iPhone
```

Then the release configuration, which is what users get (see the last section):

```bash
npx expo run:ios --configuration Release
npx expo run:android --variant release
```

A bare React Native app uses `npx react-native run-ios` / `run-android` the same way.

## Open the debug view

Most tools batch events and send them late: never wait for them in the standard reports.

| Tool | Live view | How to turn it on for the test device |
| --- | --- | --- |
| Firebase Analytics | DebugView | iOS: launch argument `-FIRDebugEnabled` in the Xcode scheme (Run, Arguments); Android: `adb shell setprop debug.firebase.analytics.app <package>` (`.none.` to turn it off) |
| Mixpanel | the live events view | nothing to turn on; filter on the test device's id |
| Amplitude | User Look-Up | nothing to turn on; look up the test device's user |
| PostHog | the live events of Activity | nothing to turn on |
| Segment | the source's Debugger | nothing to turn on |

Names change from one version of a tool to the next: look for the live or debug view. The
adapter's own log in development (one line per event) helps too, but proves nothing about delivery.

Test from a device and build that send `environment: development`, and flag the device with
`is_internal: true` if the app allows it: the test must not reach the production KPIs.

## The checklist

Expected names, properties and values come from the registry (MCP server `get_entry`) and the plan,
never from memory. Take the surfaces from the inventory: each one is a path to drive.

1. **Every event arrives** with the right properties, values inside the closed lists, the common
   properties attached, and the expected user id.
2. **Consent**, when the plan requires it. Fresh install, refuse: navigate, do the core action:
   **nothing** arrives. Then accept: first `app_opened` with `is_first_launch: true`, then
   `analytics_consent_granted` with `consent_source`, then only what happens next. Nothing from
   before consent shows up later. Withdraw consent in the settings: sending stops at once.
3. **Identity.** Without signing in, relaunch the app twice: still **one** user. A new user at each
   launch means a reset outside sign-out. Sign in: the id is the authentication system's, and the
   anonymous journey before it belongs to the same user. Sign out, sign in with another account:
   the second account inherits nothing from the first.
4. **`app_opened`**: `is_first_launch` true only on the first send after a fresh install, false on
   the next launch and after an update (install the previous version, then update over it).
   `entry_point` matches what opened the app: open it from a notification, a link, a widget. When the
   system can start the app in the background, kill it and wake it that way (a silent push, a background
   task): nothing arrives until the user opens it.
5. **`aha_moment_reached`** fires when the plan's aha moment is reached, with its `aha_version`. It
   may fire more than once: that is not a defect.
6. **The core action** (`core_action_completed`, or the event that plays its role) arrives on every
   completion, the first included, from **every** surface of the inventory: screen, widget,
   notification action, extension. A non-user path (an import, a sync, a restore) sends nothing.
   An automatic type is sent once when the app shows new results, and not when nothing is new.
7. **Each present mechanic**, one pass per event: grant **and** deny each permission (on Android,
   after two denials the system answers without a dialog: `permission_denied` is still sent); open
   a notification with the app killed, in the background, and already in the foreground; open a deep
   link with the app killed and in the background; answer the satisfaction question (the answer is
   sent, not the display).
8. **Environment.** The local build sends `development`. A TestFlight or internal-testing build
   must send `staging`: if none was tested, write "not checked".
9. **The configuration reaches the release build** (below).

## The configuration must reach the release build

A development build often reads the analytics configuration (a key, the native config files) from
local files that git ignores. A release build made elsewhere (a CI or a cloud build service) only
gets the committed files and the secrets configured in that service. When the configuration is
missing, the SDK usually stays silent: no event, no error, and a warning at most behind `__DEV__`,
which a release build never shows.

- Build the release configuration locally (above) from a clean clone, or read the resolved
  environment of the build service, and check the configuration is there.
- A fallback (`app.json` `extra`, a default key) proves nothing until you check it is filled.
- A missing configuration must fail loudly in release (an error reported to the crash tool, a native
  log), not with a development-only warning. If it does not, that is an action plan item.

## Recording the result

Record each step in a note of the diagnostic titled "Runtime check": passed, failed, or not run,
with what was seen. A failure is a fact the reading missed: add it to the inventory (a surface with
`emits: false`, a semantic issue), then score again, add the summary, action plan and questions
again, and validate.
