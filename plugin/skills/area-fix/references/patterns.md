# Patterns and traps

What makes an event wrong rather than missing. A wrong event is worse than none: it looks like
data. Each rule below comes from tracking that shipped and had to be fixed.

## Where the call goes

| Event | Where to send it |
| --- | --- |
| `app_opened` | In the adapter's start-up module: on the first `active` state of the process, then on each return from the background. Never because the code starts to run: the system also starts the app in the background, with no user. `entry_point` is noted by the handler that brought the app up (notification, link, widget, shortcut) |
| `analytics_consent_granted` | Right after the grant, after the `app_opened` the grant unblocks |
| `core_action_completed` | In the code that executes the core action, after it succeeds, so every surface sends |
| `aha_moment_reached` | Where the current hypothesis is met, usually right after the core action that meets it |
| `onboarding_started`, `onboarding_step_completed`, `onboarding_completed` | In the onboarding flow's own state: on start (once, when the user starts it, not at each display of its first screen), on every exit of each step (skip included), on the end |
| `permission_granted`, `permission_denied` | In the one function that requests permissions, on the system's answer |
| `feature_used` | In the function that runs the feature, on success |
| `screen_viewed` | One navigation listener, never in each screen |
| `notification_opened` | The notification response listener |
| `deep_link_opened` | The incoming link handler, after telling a referral link apart |
| `satisfaction_prompt_answered`, `nps_answered` | The answer handler, never the display |
| `review_prompt_triggered` | Right before the call to the store's review API, from a moment the app chose |
| `invite_shared`, `content_shared` | When the share starts: the share sheet opens, the link is copied, the in-app share is sent |
| `referral_code_applied` | When the server confirms the code is attached to the account |
| `reward_received` | Where the reward is granted, often the server |

For every other event, read its `when` with `get_entry` and send it from the code that makes that
moment happen.

## The executor, not the button

An event describes an outcome: what the user got, or what the app did. The button is one of
several ways in, and the tap says nothing about the result.

- Find the function that executes the action (the save, the mutation, the store action, the native
  call) and send after its success. Every caller then sends, including those you did not list.
- A button whose action resolves later (a request, a system dialog, a share sheet, a purchase
  flow, a navigation that may be cancelled) never sends the outcome from its `onPress`.
- When the executor is shared by surfaces that need a different property value (`trigger_context`),
  pass the value in as an argument of the executor, never as a second event. `entry_point` is not one
  of them: it says what opened the app, on `app_opened` only, not where an action started.

## Every surface

On mobile, an action rarely has one door. For each action, list:

- the app's screens that call it;
- a home screen widget, interactive or not;
- a notification action (a button on the notification itself);
- a shortcut, an App Intent, a Siri or assistant action;
- a share extension, a watch app, a car or TV surface.

Search for the executor's callers and the native entry points that reach it: count them, then
read them all. A surface that runs its own copy of the action (native code in an extension) needs
its own call: a native mirror of the adapter that sends the same event name and properties, with
the identifier and consent state the app shares through an App Group on iOS. If it cannot respect
consent, it sends nothing.

Paths the user does not trigger are not user actions: a background sync, a restore, an import from
a health store, a data migration. They send no `core_action_completed`, or the core usage rate
counts the sync job as a user. A launch by the system in the background is one of them: it sends no
`app_opened`.

## Moments that are not outcomes

- **The display is not the answer.** A satisfaction question sends when the user answers, with the
  answer. A question shown and ignored sends nothing.
- **A mounted screen is not an action.** An effect that sends when a screen mounts sends again each
  time the user comes back to it, and for everyone who passes through, whatever they do next: a
  welcome screen also shows to a user who signs in. Send from the handler of the action. When the
  display is what the event means (an offer shown), send it once the screen is really shown, not
  before the call that presents it.
- **The invite screen is not the invitation.** `invite_shared` sends when the share starts, not
  when the screen opens.
- **Triggered is not shown.** The store decides whether its review dialog appears, and never says
  whether a rating was left. `review_prompt_triggered` means the app asked, nothing more. It is
  never conditioned on a positive answer to a satisfaction question, and never sent from a "rate
  the app" button: that button opens the store page.
- **Failed, cancelled, dismissed are three things.** `failed` is a technical or external error,
  `cancelled` is the user abandoning a flow they had started, `dismissed` is the user closing what
  the app presented. Wire each one to the signal that says it, never `cancelled` on a sheet's
  `onDismiss`. When the SDK does not expose the signal, send nothing: an admitted hole is better
  than a false metric.
- **A deferred result is not a failure.** A flow that waits on someone else (a parental approval, a
  pending payment, a server queue) sends neither success nor failure until the result arrives.

## Never a step the user did not see

A flow that skips a screen for some users (already signed in, permission already granted, a step
not relevant to them) must not send that step. A step sent without a view makes the funnel read a
passage that never happened. The flow itself still completes: `onboarding_completed` is sent.

The reverse holds too: a step sends on all of its exits, including "skip" and "later". Otherwise
the funnel shows a drop-off that is not there.

For a branching onboarding, keep one ordered registry of canonical steps: `step_index` is the
position in it, `step_total` its size, and variant screens do not send a step. Write that choice
down. Every step carries `onboarding_version`. No duration per step: the time between two events
is computed in the tool.

## Screen views and features

- `screen_viewed` is sent from one navigation listener, through the adapter's screen primitive.
  A provider with a native screen event receives it under that name from the provider side
  ([providers/](providers/)).
- An app event named `*_viewed` that duplicates a screen view counts the same thing twice: replace
  it with the screen view.
- `feature_used` sends when the feature runs, not when its screen is shown, and carries a
  `feature_name` from the plan's closed list.

## The core action and the aha moment

- `core_action_completed` sends on every completion, the first one included, from every surface,
  with a `core_action_type` from `core_action.types`.
- If an event the app already sends plays the role (listed in `.area/legacy.yaml`), it keeps its
  name and plays the role. Never send `core_action_completed` next to it.
- `aha_moment_reached` sends when the current hypothesis is met, with its `aha_version`. It may
  send more than once: the KPI reads the first. No persisted flag is needed.
- In an app that adopts AREA, it is sent only to users who entered after the switch: the aha moment
  of earlier users is not rebuilt. Their first core action after the switch is not their aha.
- An outcome the app produces on its own (a run it detects) counts only when the user set it up, under
  its own `core_action_type`, and is sent when they see new results in the open app, once for all of
  them. Never from the background, never when nothing is new.
- A new definition of the aha moment is the owner's decision, with a new `aha_version` and the old
  one moved to the plan's `history`.

## UI presented by a third-party SDK

A screen a third-party SDK presents (a hosted sign-in, a feedback web view, a vendor's modal) has
no route and no component of the app. Instrument the one wrapper every presentation goes through,
with its context as a required argument, and never throw away the result it returns.

Such SDKs often return one aggregated result (done, closed, error). Map it value by value: "closed"
is usually a dismiss, not a cancel of a started flow, and "error" is a failure only if something
had started. Write the chosen mapping in the report.

## Common properties stay current

- A user property is set again every time its state changes, not only at launch.
- Some providers erase global properties on reset, others do not say. Assume nothing: the sync
  point sets them all again after every `identify` and `reset`, and on consent grant (what was set
  before consent was dropped by the gate).
- A property that describes a permission or a device state is updated when the user answers in the
  app, and read again when the app comes back to the foreground, since it can change in the system
  settings.
- What the SDK collects by itself varies with the provider and its mode. Sending `app_version` and
  `platform` explicitly is the only guarantee, except where the provider documents that it collects
  them ([providers/](providers/)).

## Consent at the choke point

The gate lives in the adapter ([adapter.md](adapter.md#3-the-consent-gate)). When reviewing a fix,
look where an event before consent hides: a direct SDK call, an event sent at initialization, a
gate open by default, a property set before the grant, an SDK that sends by itself.

iOS App Tracking Transparency is a permission (`permission_type: "app_tracking"`), not analytics
consent, and never replaces it.

## Reset on sign-out only

A reset erases the identity and gives the install a new anonymous identifier. Called at launch for
a user who is not signed in, it makes every launch a new user: acquisition inflated, retention
collapsed, funnels cut at each restart, with no error anywhere.

The usual cause is an auth listener that resets on the "no session" state, which is the initial
state of every anonymous user. Reset on the transition (the sign-out action) and on consent
withdrawal, nowhere else. When reviewing, find every call to `reset`: count them first, then read
each one and the event that triggers it.

## Environment and internal users

`environment` is `production`, `staging` (distributed test builds) or `development` (local builds,
simulators). The KPIs filter on `production`.

- `__DEV__` separates `development` from the rest. It does not separate a store test build from
  the store release: on iOS they are the same binary, promoted without a rebuild, so no build-time
  variable can tell them apart.
- Detect at runtime: on iOS, the sandbox receipt of a test build; on Android, the install source or
  an explicit setting. Check what your installer API returns for a testing track before relying on
  it: some tracks install through the same store as production.
- A variable fixed at build time classifies test builds as production, forces a rebuild for the
  release instead of promoting the tested binary, and splits version lines.
- The team is flagged with `is_internal` from the install (a hidden setting, a dedicated build):
  excluded from the KPIs without being removed from the data.
- For data collected before `environment` was reliable, the launch date stays a usable cut: before
  it, everything is test.

## Sessions

Depending on the provider, sessions are automatic, behind a flag, or absent. AREA measures
retention and engagement on `core_action_completed` and `app_opened`, not on sessions. Decide
explicitly what the provider captures, and never describe a report that assumes sessions the app
does not capture.

## Permissions, notifications and links

- Track grants and denials. On Android, after two denials the system denies without a dialog:
  `permission_denied` is still sent. Send `permission_scope` whenever the platform exposes one
  (limited photos, approximate location, provisional notifications, once only).
- `notification_type` is set in the payload by whoever creates the notification (the server, or the
  code that schedules a local one), so the app can read it on open. A notification tapped while the
  app is in the foreground still sends `notification_opened`.
- A notification that opens a link sends `notification_opened`, not `deep_link_opened`: the same
  return is not counted twice. A referral link sends `referral_link_opened` instead of
  `deep_link_opened`.
- An external value (a payload field, a link parameter) is mapped to the closed list in one place,
  with a default the list allows.
