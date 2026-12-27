# Verification

A fix is done when its effect is observed, not when a command exits with 0. Read every output;
when the status and the effect disagree, the effect wins, and the gap is worth reporting.

## Before and after, with area-core

Run the same commands, with the same arguments, before touching the code and after:

```sh
npx area-core check                       # names, plan, legacy-closure
npx area-core score                       # MVT ratio, event verdicts, KPI verdicts per pillar
npx area-core score --inventory .area/audit/inventory.json   # when the audit left an inventory
```

Use `--json` to compare the two runs field by field. Never write the "after" over
`.area/audit/diagnostic.json` with `--out`: that file also holds the audit's summary, action plan
and answers, which `score` does not produce.

Exit codes: 0 no error, 1 errors found, 2 cannot run. An exit code of 1 is expected when the app
still has gaps outside your change: report them, do not hide them, and do not fix them unasked.

**What to show.** For each event you touched, its verdict before and after (`missing`,
`incomplete`, `coverage_gap`, `wrong`, then `correct`). For each pillar, the verdict of its
reference KPI and the counts of the others. The MVT ratio (`correct` over `expected`). Every
finding the change added or removed. A verdict that did not move gets its reason: a Foundation
still incomplete, a surface the inventory still records as silent, a product decision pending.

**When the "after" does not move**, look in this order:

1. The catalog: `check` and `score` read it, not the code. Was it regenerated, or edited by hand
   when the audit wrote it?
2. The plan: is the mechanic declared present, the closed list written, the app event documented?
3. The inventory: Foundations and surface verdicts come from it. Update the entries your change
   made false (facts only, with their new locations), then
   `npx area-core validate .area/audit/inventory.json`. If you leave it, say those verdicts are
   stale until the next audit.
4. The legacy mapping: a property the legacy entry renames must be sent under the app's name.

## The files you changed

```sh
npx area-core validate .area/plan.yaml
npx area-core validate .area/audit/inventory.json   # if you updated it
npx area-core check legacy-closure                  # must show no addition: this skill never adds one
```

`check legacy-closure` reads the git history of `.area/legacy.yaml` since `adopted_at`. A changed
header or an added own event is an error, any other addition is flagged for review, a removal is a
warning, and a shallow clone cannot be checked.

## Changed screens

```sh
npx area-core scan --changed
```

It lists the screens of the uncommitted change that add an interaction (a press handler, a link, a
navigation call) with no tracking call anywhere in the file. It reads files, not meaning:

- A screen whose outcome is now sent from a shared executor stays listed. Name the executor and
  its line in the report.
- A screen that only navigates or changes local UI state needs no event. Say so.
- A tracking call anywhere in the file hides the screen, even if it tracks something else.

## The app's own checks

The app's type check, lint and tests, with its own commands. The adapter's types are the first
line of defense: a wrong property name, a value outside a closed list, a missing required property,
or an AREA event sent next to the legacy event that fills it fails the type check when the adapter
is typed from `area-framework types`.

## Runtime, in the provider's debug view

Static checks say what the code declares. Only a device says what leaves it. Use the provider's
real-time view ([providers/](providers/)) on a development build with the provider configured:

1. **Each changed event arrives**, with its properties and values, and the common properties
   attached.
2. **Each surface sends it**: the screen, the widget, the notification action, the extension.
   A surface you could not run is reported as not verified.
3. **Consent refused** (fresh install, refuse): use the app, trigger the actions. Nothing arrives.
   Then accept: `app_opened` with `is_first_launch: true` arrives first, then
   `analytics_consent_granted`, then only later events, never the earlier ones.
4. **Stable identity**: without signing in, relaunch the app twice. One user, one anonymous
   identifier. A new user per launch means a reset outside sign-out.
5. **`app_opened`**: `is_first_launch` true only on the first send after a fresh install, false
   on the next launch and after an update; `entry_point` right when the app opens from a
   notification, a link or a widget; nothing when the system starts the app in the background.
6. **`aha_moment_reached`** arrives when the current hypothesis is met, with the right
   `aha_version`.
7. **Environment**: a distributed test build sends `environment: staging`, a local build
   `development`; a team device carries `is_internal: true`.

If you cannot run the app, say which of these steps are not verified. Never report them as done.

## The provider's configuration reaches the release build

A development build proves nothing about the release. In development, the provider's key or native
configuration files often come from local files that are ignored by git, and a cloud build service
never receives them. The release build then gets them only from the build service's secrets or
environment variables, file variables included.

When they are missing, nothing says so if the adapter's only warning sits behind `__DEV__`: zero
events, zero errors, and the data looks merely low.

- Check, before a release build, that the build service resolves the provider's configuration for
  the release profile.
- Do not rely on a fallback (a value in the app config) without checking that it is actually set.
- Make a missing configuration loud in release: report it to the app's error tracking, never only
  in a development warning.
