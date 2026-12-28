# The mechanics, one by one

A mechanic is a feature an app may or may not have. When it is present, its events become
required; when it is absent, it asks for nothing and the audit counts no gap. One exception:
`referral`, sharing the app itself, which AREA expects in every app. The plan declares
every mechanic of the registry, present or not, with a `note` that gives the evidence.

This page says how to decide, in a React Native / Expo codebase, and what goes wrong. It does not
list events' properties or closed lists: read them in the registry (`get_framework` section
`mechanics`, then `candidate_events` with the present mechanics). The mechanics below are AREA
0.5.0's; if the registry lists another one, the registry wins and this page is out of date.

## How to decide

- **Present means the app does it, not that it could.** A dependency in `package.json` without a
  call site is not a mechanic. A screen that does it with no dependency is one. Look for the
  dependency **and** the code that executes it, and note both in the `note`.
- **Turned off by a flag is absent, for now.** Code behind a feature flag that is off in the released app runs for
  nobody: `present: false`, with a `note` that names the flag, to change with it. `scan` lists the call all the same.
- **Count, then read every match.** Search the call sites of each API below with `grep -rn`,
  `wc -l` first, then read all of them. One call site found does not prove there is only one.
- **The code decides what exists; the owner decides what the code cannot show.** A push sent by a
  server outside the repo, a referral program planned for next month, the regions where the app is
  distributed: ask. A divergence between the answer and the code goes in the report.
- **Skips are for conditions, not for convenience.** Only an event whose registry entry has a
  `condition` can be skipped, and only when that condition does not hold for this app. In AREA
  0.5.0 those are the onboarding steps and the two referral steps (code, link); the registry says
  which. An unwanted event of a present mechanic is not skipped: the mechanic is present, so it
  is required.
- **The pillars all stay.** Advocacy is measurable only when the app lets users share it
  (`referral`). A satisfaction question, an NPS or content sharing are not enough. AREA expects
  this one in every app: without it, Advocacy is "not measurable" and `invite_shared` counts as
  missing in Minimum Viable Tracking. What is missing is the feature: report it with what is enough
  (a "Share the app" button that sends the link to the store page), never invent the event, and
  never declare the mechanic present to save the point.

- **Presence is a fact, following is a choice.** `present` says what the app does. The owner's wish to
  follow it or not never changes `present`. Two mechanics carry a choice in AREA's own definition,
  and only these two: `navigation`, present when the owner analyzes flows screen by screen, and
  `features`, whose adoption the owner follows or not (`followed: false`). Everything else the app has
  is owed its events. What each refusal changes: "Facts and choices" in the skill.

## Traps that apply to every mechanic

- **An event fires on the outcome, not before it.** The question answered, not the question shown;
  the share started, not the invite screen opened; the permission's answer, not the request.
  Firing early makes the KPI partial.
- **Cancel, dismiss and fail are three things.** `cancelled`: the user abandons a flow they started.
  `dismissed`: the user closes what the app presented. `failed`: a technical or external error.
  Mixing them destroys the one measure each was for. If the code cannot tell two of them apart,
  send neither rather than a wrong one, and say so.
- **Non-user paths do not count.** A sync, an import, a restore, a migration, an object the server
  creates: each moves data, and none is the user doing the outcome. Check that these paths do not run
  through the function you plan to instrument. One case differs, for the core action only: an outcome
  the app produces for the user ([Automatic outcomes](#automatic-outcomes)).
- **UI presented by a third-party SDK has no route.** A survey, a feedback widget or a hosted flow
  shown by an SDK is invisible to screen tracking. Plan the event in the wrapper the app calls to
  present it, and read the result the SDK returns; never ignore that result.
- **Surfaces are not only screens.** A widget, a notification action, a share extension, an App
  Intent or a shortcut, the server: each one that completes the outcome must send the event.
  Instrumenting the shared function that executes the action covers them by construction; a list
  of callers never proves it is complete.

## Automatic outcomes

An app can produce the outcome of its core action on its own: a running app that detects runs and
records them. Leaving these out makes a loyal user look inactive; sending them at each opening turns
retention into a measure of openings. An automatic outcome is a type of the core action only when
**all three** conditions hold (AREA, Engagement, "Automatic outcomes"):

1. **It delivers the value the user set up**: they turned the automation on, or chose its settings. When the app
   sets it by default and the user can change it, the code cannot settle it: ask the owner whether it is the
   user's setting.
2. **It has its own `core_action_type`** (`run_detected`), separate from the types the user completes
   themselves. Add it to `core_action.types`.
3. **It is sent when the user sees new results in the open app**, once for all the results they
   discover at that moment. Never from the background, never when nothing is new.

If one condition fails, the event is not sent for it. A sync, an import, a restore or a migration
alone never counts, whatever the conditions. With an automatic type, the core usage rate and core
retention are also read by `core_action_type`: they tell the users who act from those who only come to
see the results. Say so to the owner, and note it in `core_action.description`.

## consent — Consent required (Foundations)

- **Present when** regulation requires consent for audience measurement where the app is
  distributed. The code cannot tell where the app is distributed: ask the owner, and write the
  answer in the `note` (present or absent).
- **Signals:** a consent screen or sheet, a consent-management library, a persisted consent flag,
  a gate in the analytics adapter.
- **Plan:** `analytics_consent_granted`, sent just after consent is given and after the first
  `app_opened` that consent unblocks (that one carries `is_first_launch: true`). A refusal is never
  sent.
- **Traps:** iOS App Tracking Transparency is not analytics consent; it is a permission
  (`permission_type` `app_tracking`, under `permissions`). A gate that queues events until consent
  is wrong: events before consent are dropped. Third-party SDKs that send their own events must
  follow the same choice.

## onboarding — Onboarding (Activation)

- **Present when** a first-run flow stands between install and the app: welcome screens, a
  profile or goal setup, a sign-up wall shown before the app.
- **Signals:** an Expo Router group such as `app/(onboarding)/`, a "has completed onboarding" flag
  in storage, a stepper or pager component, a redirect in the root layout.
- **Conditional:** `onboarding_step_completed` requires several steps. A one-screen onboarding
  skips it, with why.
- **Closed list:** `step_name`, the steps in their canonical order. `onboarding_version` names the
  flow (`v1`, `v2`): bump it when the flow changes, to compare the two.
- **Traps:** a branching flow (new or returning user, optional screens) keeps one ordered list of
  steps; `step_index` is the position in that list, `step_total` its length, and variant screens
  are not steps. A step fires on every exit, skip paths included, or the funnel shows a phantom
  drop. A step the user did not see (a screen bypassed for some users) never fires. The end of
  onboarding is never the aha moment. `onboarding_started` goes out when the user starts the flow,
  once: not each time its first screen mounts, nor for a user who signs in from it.

## permissions — Permissions (Activation)

- **Present when** the app asks for a system permission: notifications, location, camera,
  microphone, contacts, photos, health data, app tracking.
- **Signals:** the request calls, not the dependencies: `requestPermissionsAsync` and friends in
  `expo-notifications`, `expo-location`, `expo-camera`, `expo-media-library`, `expo-contacts`,
  `expo-tracking-transparency`, a health-data library. Also a third-party SDK that requests a
  permission on its own at init.
- **Plan:** both the grant and the denial, with `permission_type` from AREA's closed list, and the
  scope when the platform exposes one (limited photos, approximate location, provisional
  notifications).
- **Traps:** reading a status (`getPermissionsAsync`) is not a grant; only the answer to a request
  is. On Android, after two refusals the system denies without a dialog: the denial is still sent.
  A permission type outside AREA's list is a finding to report, not a value to invent.

## navigation — Navigation (Engagement)

- **Present when** the app analyzes its flows screen by screen, which is the owner's choice: every
  app has screens. No reference KPI needs it: AREA measures activity with `app_opened`. Ask the owner
  when the code does not settle it, and when they decline, say in the `note` that it is a choice.
- **Signals:** screen views already sent (`npx area-core scan` lists the ones written by hand), a
  navigation-state listener in the root layout.
- **Closed list:** `screen_name`, from the screens the app declares (`scan` lists the Expo Router
  screens). Group dynamic routes under one name; never put an identifier in a screen name.
- **Traps:** an app that already sends screen views has the mechanic: declaring it absent makes
  `check plan` warn. Screen views are sent from one place (the navigation container or the root
  layout), not by hand in each screen. A `*_viewed` event that duplicates a screen view counts
  twice: plan its removal.

## features — Features beyond the core action (Engagement)

- **Present when** the app has features distinct from its core action: an export, a planner, a
  search, a goal setting. The code says so, not the owner.
- **Followed or not** is the owner's choice. Propose the features worth following, with one reason
  each, and "none of them" as an answer. If they follow none, write `present: true`,
  `followed: false` and a `note` (who, when, why): `feature_used` leaves the score, and
  `feature_adoption_rate` is not applicable. Never `present: false`: that would say the app has no
  such feature. If a goal or an objective names one of these features, say that nothing will measure it.
- **Signals:** the product's feature list in the sources, then the functions that run each
  feature in the code.
- **Closed list:** `feature_name`, the features the owner wants to follow, validated with them.
  When the app has a paid offer, `feature_used` also carries `user_plan`, a copy of the user property
  at the time of use.
- **Traps:** `feature_used` fires when the feature is used, never when its screen is displayed. The
  core action is not a feature. A list of every button is not a feature list: each entry needs a
  reason to follow its adoption.

## notifications — Notifications (Retention)

- **Present when** the app sends local or push notifications.
- **Signals:** `scheduleNotificationAsync` (local), push-token registration
  (`getExpoPushTokenAsync`, `getDevicePushTokenAsync`, a messaging SDK), the response listeners
  (`addNotificationResponseReceivedListener`, `getLastNotificationResponseAsync`). A push sent by a
  server outside the repo: ask the owner.
- **Plan:** `notification_opened` when the user taps a notification, with its type and its
  delivery (local or push). The code or the server that creates the notification puts the type in
  its payload, so the app can read it on open: plan that change where the notifications are
  created, server included.
- **Traps:** receiving a notification in the foreground is not opening it. A tap that launches the
  app from a cold start is read through the last-response API, not the listener: missing it is a
  coverage gap. The `app_opened` of that return carries `entry_point` `notification`.

## deep_links — Incoming links (Retention)

- **Present when** a link given out outside the app opens it: on a website, in an email, a social
  post, a QR code.
- **Signals:** associated domains (iOS) or intent filters on a web address (Android), a link to the
  app in what its site or its server sends, code that reads the campaign or the content of an
  incoming link. Expo Router opens links without app code, so look in the config too, not only for a
  call site.
- **Not enough alone:** a `scheme` in `app.json`. Expo Router requires one, and project templates write
  it. Sign-in returns, the app's own widgets and its notifications use it, and none of them is an
  external link. An `expo-linking` listener that only serves those does not prove the mechanic either.
  With nothing else, ask the owner whether they give out links that open the app. Until they say so,
  the mechanic is absent, and the `note` says what was found and what was searched.
- **Plan:** `deep_link_opened`, with the link's source from AREA's closed list.
- **Traps:** a referral link sends `referral_link_opened` instead, and a notification that opens a
  link sends `notification_opened`: the same return is never counted twice. A cold start
  (`getInitialURL`) and a warm open (the `url` listener) are two paths; both send it.

## satisfaction_prompt — Satisfaction question (Advocacy)

- **Present when** the app asks users whether they like it, in its own UI or through a survey SDK.
- **Plan:** `satisfaction_prompt_answered` when the user answers, with the answer and the moment
  the app chose (`trigger_context`). How often the question is asked moves
  `declared_satisfaction`: record any change in `setup_changes`.
- **Traps:** firing when the question is shown makes the KPI partial. The review prompt is never
  conditioned on a positive answer: Google Play forbids asking any question before or during it. A free-text
  comment is never sent.

## nps — NPS (Advocacy)

- **Present when** the app asks for a 0 to 10 recommendation score.
- **Plan:** `nps_answered` when the score is given, with the moment the app chose. A survey shown
  by a third-party SDK is planned in the wrapper that presents it, from its result.
- **Traps:** firing on display; sending the comment that often follows the score (free text).

## review_prompt — Review prompt (Advocacy)

- **Present when** the app calls the store's review prompt: `expo-store-review`
  (`requestReview`), an in-app review library. Called only from a button, the mechanic is still present, and its
  event is wrong until the app chooses the moment.
- **Plan:** `review_prompt_triggered` when the app calls it, with the moment chosen. The store
  decides whether to show it: the event never means a rating was left.
- **Traps:** a "Rate the app" button that calls the prompt is a defect to report (the store may
  show nothing); such a button should open the store page, which is not this mechanic. Never
  conditioned on a satisfaction answer.

## referral — App sharing, invitation or referral (Advocacy)

- **Present when** users can share the app itself: a "Share the app" button, an invitation, a
  referral code, a referral link. Expected in every app: the reference KPI of Advocacy,
  `recommendation_rate`, counts it. When it is absent, say so to the owner and propose the button.
- **Signals:** a share call with the app's link or its store page, an invite screen, a referral
  code field, a deferred-link or attribution SDK.
- **Conditional:** `referral_code_applied` requires a referral code or link;
  `referral_link_opened` requires referral links (which must survive the install, through a
  deferred link). A "Share the app" button or an invitation without either skips both, with why. `invite_shared` is always
  required when the mechanic is present.
- **Traps:** `invite_shared` fires when the share starts (share sheet opened, link copied), and
  counts even if abandoned. Attaching a code may happen on the server: plan where it is sent
  from. Inviting someone to a shared space or a challenge is `invite_shared` only when the link
  also invites them to install the app; otherwise it is a feature (`feature_used`). Moving the
  place where the app offers the share moves the KPI: record it in `setup_changes`.

## content_sharing — Content sharing (Advocacy)

- **Present when** users can share content from the app: a result, a photo, a product.
- **Signals:** `Share.share` from React Native, `expo-sharing` (`shareAsync`), a share library,
  "copy link" actions.
- **Closed list:** `content_type`, the kinds of content shared.
- **Plan:** `content_shared` when the share starts, with the means (share sheet, link copied,
  in-app). Platforms do not all say whether a share went through: the start is what is measured
  everywhere.
- **Traps:** sharing the app itself is `invite_shared`, and content whose link carries a referral
  code stays `content_shared`, never both. Exporting one's own data (a backup, an account export)
  is not a share. Firing on the share result rather than the start breaks the comparison between
  platforms.

## co_creation — Co-creation (Advocacy)

- **Present when** users can suggest a feature, vote on a roadmap or send feedback in the app,
  natively or through a feedback widget.
- **Plan:** `co_creation_contributed` with the kind of contribution, from the wrapper that
  presents the widget and its result when it is a third-party UI.
- **Traps:** reading the roadmap or a changelog is not contributing. The feedback text is never
  sent.

## rewards — Rewards (Advocacy)

- **Present when** the app grants rewards: a discount, a free period, credit, points.
- **Plan:** `reward_received`, with why and what kind. It may be sent by the server that grants
  the reward: plan it there.
- **Traps:** a reward granted without an event leaves the program unmeasured. The amount is never
  sent.
