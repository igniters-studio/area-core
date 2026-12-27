# Getting started

This guide takes an app from no AREA at all to a tracking plan, a first score, and checks that keep it right. It covers a new app and an existing one; an app that already tracks can take the [short path in four steps](#an-existing-app-in-four-steps). The [AREA Framework](https://github.com/igniters-studio/area-framework) itself is not explained here: read its README first if the four pillars, the core action and the aha moment are new to you.

## 1. Install

In the app's repo, as a development dependency pinned to an exact version, so every machine and the CI run the same checks against the same version of AREA. Use the app's own package manager:

| | npm | Yarn | pnpm | Bun |
| --- | --- | --- | --- | --- |
| Add it | `npm i -D -E @igniters/area-core` | `yarn add -D -E @igniters/area-core` | `pnpm add -D -E @igniters/area-core` | `bun add -d --exact @igniters/area-core` |
| Run it | `npx area-core …` | `yarn area-core …` | `pnpm exec area-core …` | `bunx area-core …` |
| Run once, without adding it | `npx --yes @igniters/area-core@0.8.0 …` | `yarn dlx @igniters/area-core@0.8.0 …` | `pnpm dlx @igniters/area-core@0.8.0 …` | `bunx @igniters/area-core@0.8.0 …` |

Then check it: `area-core --version` prints `area-core <version> (AREA 0.5.0)`. The examples of these guides write `npx area-core`: use the form of your package manager.

**Install it before any `npx area-core`.** The package is `@igniters/area-core`; `area-core` is only the name of its command. Without the package in the app, `npx area-core` looks on npm for a package named `area-core`, which is not ours: it answers 404. To try it without installing, use the full name, on the line "Run once" above.

In Claude Code, add the plugin too. It does not depend on the app's package manager: it calls the command line through `npx`, which comes with Node. It brings the three skills, the MCP server and the optional warning on changed screens:

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

Install it at project scope. At user scope, the plugin would also load in repos that are not apps.

- **You had already added the marketplace?** `marketplace add` then answers that it is already on disk, and keeps the copy it has, which may be old. Update it, then the plugin, and restart Claude Code:

  ```bash
  claude plugin marketplace update area-core
  claude plugin update area-core@area-core
  ```

- **The option `analytics_guard`,** which the installation mentions, is on by default and needs no answer. At the end of a turn, it warns when a changed screen adds an interaction without any tracking call. It never blocks and sends nothing. To turn it off, set it to `false` in the plugin's options (`/plugin` in Claude Code).

## 2. Give the checks an event catalog

The checks read the events from a catalog that the code generates, never from a list kept by hand. The format is a JSON file, described in [files.md](files.md#the-event-catalog).

- **No generator?** `npx area-core catalog` extracts `.area/catalog.json` from the code. It follows the calls of the analytics SDK through the app's own functions. Read its summary, then [cli.md](cli.md#catalog).
- If your events are typed in one place (a union of names, a map of definitions), a short script can export them. The `area-plan` skill proposes one when the app has none, see [skills.md](skills.md#area-plan).
- Point the plan to the catalog: set `catalog: <path>` in `.area/plan.yaml`. Until the plan exists, pass `--catalog <path>` to each command.

## 3. Write the tracking plan

The plan, `.area/plan.yaml`, says what the app tracks and why:

- the goal of each pillar;
- the core action and the aha moment;
- the windows;
- which of AREA's mechanics the app has;
- the app's own closed lists and events.

The quickest way is the `area-plan` skill. In Claude Code, ask:

> Write the AREA tracking plan of this app from docs/PRD.md.

It reads the sources you put in `.area/sources/` (a PRD, notes) and the code. It asks you only what neither can tell, such as the core action, the aha moment and the goals. Then it writes `.area/context.yaml` and `.area/plan.yaml`, and ends with a first score.

To write the plan by hand, start from the [commented example](../schemas/examples/plan.yaml). Then check it:

```bash
npx area-core validate .area/plan.yaml
```

### An existing app: the legacy list

An app that already sends events never renames them. Renaming would cut every series its dashboards read. Instead, at adoption, it lists them once in `.area/legacy.yaml`: each existing event, the AREA event it fills, and how its properties and values map to AREA's; or `own: true` for an event of your own that fills none. The `area-audit` skill proposes this list in `.area/legacy.draft.yaml`; `area-plan` goes through it with you, event by event, writes `.area/legacy.yaml` and deletes the draft. Without a draft, `area-plan` writes the list in the same run as the plan.

From then on:

- a legacy event counts as the AREA event it fills, in every check and in the score;
- an event of your own (`own: true`) keeps its name and its properties, and `check` no longer reports them;
- the list closes on its `adopted_at` date. Every new event follows AREA's names, and `area-core check legacy-closure` proves it from the file's git history.

## 4. Check and score

```bash
npx area-core check     # naming, plan, legacy list: exit 1 on an error
npx area-core score     # what the tracking can measure, pillar by pillar
```

`check` lists the errors to fix: an event that breaks the naming, a required event or property missing, a value outside AREA's lists. `score` gives each pillar the verdict of its reference KPI: measurable, partial or not measurable. The full rules are in [scoring.md](scoring.md).

From the catalog and the plan alone, `score` cannot see three things, and says so under `unchecked`:

- the Foundations: identity, common properties, consent, test data;
- the surfaces: is the event sent from every place the action happens?
- the semantics: does the event fire at the right moment?

Without a plan, it also lists `mechanics`: those that neither the catalog nor a call in the code shows are not known, and their events stay out of the score.

The audit covers them.

## 5. Audit

The `area-audit` skill reads the code where a program cannot: it follows each action to every surface that runs it, and checks the four Foundations. Ask:

> Audit the tracking of this app.

Ask it in **normal mode, not in plan mode**: the audit runs commands and writes files under `.area/`, which plan mode refuses.

**No need to connect your analytics tool.** The audit reads the code. Connecting the tool (its MCP server, or its debug view open next to the app) is optional. It adds the one thing the code cannot show: which events really arrive, and with which properties. The skill offers it at the end, as a runtime check. It does not change how the score is computed.

It writes two files, and renders the second as a page:

- `.area/audit/inventory.json`: the facts;
- `.area/audit/diagnostic.json`: the verdicts, the score, an ordered action plan, answers to the questions in `context.yaml`, and the audit's notes;
- `.area/audit/report.html`: the same, as a self-contained page to open in a browser (`area-core report`).

The page opens on the score, what it means, and the action plan: one line per item, each with its number (`A1`, `A2`…). The details are folded below. `area-core report` prints the same numbered list in the terminal.

Next to the total, Minimum Viable Tracking says what the rest is made of. "0 of 13" can be thirteen missing events, or thirteen events that are sent and each lack one property: the work is not the same.

Its score is indicative: it starts from what your agent read in the code. The page says so, and names the agent's model.

It never changes the app's code.

## 6. Fix, then keep it right

The `area-fix` skill applies one item of the action plan at a time, or instruments a feature you just built:

> Fix A4 of the audit.
> Instrument the new sharing feature.

`A4` is the number the report shows. An item keeps its number from one audit to the next, as long as it is not done.

Each fix ends with `check` and `score`, before and after. Then two habits keep the tracking right:

- **In CI**, run `npx area-core check`. It fails the build on an error. See [cli.md](cli.md#in-ci).
- **In Claude Code**, the plugin's Stop hook warns at the end of a turn when a changed screen adds interaction without any tracking call. It never blocks. The plugin option `analytics_guard` turns it off.

## An existing app, in four steps

An app that already tracks usually sends most of what AREA expects, under its own names. Scored as it is, those events count as missing. This path proposes the mapping first, shows what it would change, and renames nothing.

**Before you start,** install the package in the app and the plugin in Claude Code, as in [step 1](#1-install). With npm:

```bash
npm i -D -E @igniters/area-core
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

Without the first line, `npx area-core` answers with a 404 from npm.

1. **The catalog**, extracted from the code when the app has no generator:

   ```bash
   npx area-core catalog
   ```

2. **The audit maps the existing events.** In Claude Code, in normal mode and not in plan mode, ask *"Audit the tracking of this app"*. The `area-audit` skill reads the code and writes `.area/legacy.draft.yaml`: for each event the app sends, the AREA event it would fill, by role and never by name, with the reason in a comment. An event that fills none, and whose name or property does not follow AREA, is proposed with `own: true`: it keeps its name.
3. **The score shows today and with the mapping.**

   ```bash
   npx area-core score
   npx area-core report   # the same, as a page: .area/audit/report.html
   ```

   Below today's verdicts, `score` prints those the app would get with the draft, and the AREA events still missing even with it. The page shows both side by side, and lists your events against AREA ([cli.md](cli.md#the-projection)).
4. **`area-plan` validates the mapping.** Ask *"Write the AREA tracking plan of this app"*. The skill goes through the draft with you, event by event. An event of your own is kept as it is, or removed if it answers no question: you never have to rename it. The skill then writes `.area/legacy.yaml` with today as its adoption date, and deletes the draft. From then on, the mapped events count as the AREA events they fill, `check names` accepts your own, and the list is closed.

Then fix what is still missing with `area-fix`, as in [step 6](#6-fix-then-keep-it-right).

## Where things are

| You want to | Read |
| --- | --- |
| Every command, option and output | [cli.md](cli.md) |
| What each skill does, asks and writes | [skills.md](skills.md) |
| The files in `.area/` | [files.md](files.md) |
| How a verdict is decided | [scoring.md](scoring.md) |
| The MCP server and its tools | [mcp.md](mcp.md) |
