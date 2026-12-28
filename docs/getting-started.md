# Getting started

🇬🇧 English · 🇫🇷 [Lire en français](fr/getting-started.md)

area-core checks an app's tracking against the [AREA Framework](https://github.com/igniters-studio/area-framework), and tells what it can measure. AREA itself is not explained here: read its README first if the four pillars, the core action and the aha moment are new to you.

## Where to start

Find your app in the table, then follow its path from top to bottom. You can skip the other one.

| Your app | Follow | You get |
| --- | --- | --- |
| **already sends events**, even a few (Mixpanel, Firebase, Amplitude…) | [1. Install](#1-install), then [2A. Your app already sends events](#2a-your-app-already-sends-events) | An audit of the tracking in place. Your events keep their names |
| **has no tracking yet** | [1. Install](#1-install), then [2B. Your app has no tracking yet](#2b-your-app-has-no-tracking-yet) | A tracking plan, then your first events |
| **has already been audited** | [3. Fix, then keep it right](#3-fix-then-keep-it-right) | The gaps fixed, one at a time |

### Time and tokens

- **The command line** answers in seconds and uses no tokens: it calls no model.
- **The skills** run in your coding agent, so they use your own tokens, or the limits of your subscription. On an app of about 340 code files, **an audit takes 10 to 20 minutes and 6 to 9 million tokens**. About 90% of them are the agent reading its own context again from the cache, which counts for much less than new tokens.

These figures come from four audits of one app that sends 73 events, with Claude Opus 5.6. Another model gives other figures. Expect more on a larger app, and with an agent that loads many plugins and connectors: it reads them again at every step.

## 1. Install

area-core comes in two parts, and the paths below use both:

- **a command line**, which lists the events, checks them and computes the score;
- **three skills for your coding agent** (Claude Code, Codex, Cursor…). Auditing the app, writing the plan and fixing a gap mean reading your code and asking you questions: your agent does it, and a skill is the instructions it follows.

### The command line

In the app's repo, with the app's own package manager:

| | Install | Run |
| --- | --- | --- |
| **npm** | `npm i -D -E @igniters/area-core` | `npx area-core` |
| **Yarn** | `yarn add -D -E @igniters/area-core` | `yarn area-core` |
| **pnpm** | `pnpm add -D -E @igniters/area-core` | `pnpm exec area-core` |
| **Bun** | `bun add -d --exact @igniters/area-core` | `bunx area-core` |

It is a development dependency pinned to an exact version, so every machine and the CI run the same checks against the same version of AREA.

The rest of these guides writes `npx area-core`: use the form of your package manager. Check the installation with `npx area-core --version`: it prints `area-core <version> (AREA 0.5.0)`.

### The skills, for your coding agent

Install them in the app's repo too. The command depends on your agent, not on your package manager.

**Claude Code**, as a plugin, kept to this repo by `--scope project`:

```bash
claude plugin marketplace add igniters-studio/area-core
claude plugin install area-core@area-core --scope project
```

**Codex, Cursor or another agent** that reads [Agent Skills](https://agentskills.io):

```bash
npx skills add igniters-studio/area-core
```

It installs them for the agent it detects. To choose, add its name: `-a codex`, `-a cursor`.

In both cases, your agent then has the same three skills: `area-audit`, `area-plan` and `area-fix`. You ask it in plain words, and the paths below give each sentence. The Claude Code plugin adds two extras: a server the agent reads AREA from, which other agents can [add too](mcp.md#configuration), and [a warning on changed screens](#3-fix-then-keep-it-right).

**No coding agent?** The command line works alone: it lists, checks and scores your events. You then [write the plan by hand](#the-tracking-plan), and do without the audit.

### If something looks off

- **`npx area-core` answers 404.** The package is not installed in the app. It is named `@igniters/area-core`; `area-core` is only its command, and npm has no package of ours under that name.
- **An older version is installed.** Recent versions of Yarn and pnpm hold back a package published less than a day ago. Run the install command again the next day.
- **Claude Code says the marketplace is "already on disk".** You had added it before, and it keeps its old copy. Update it, then the plugin, and restart Claude Code:

  ```bash
  claude plugin marketplace update area-core
  claude plugin update area-core@area-core
  ```

- **Commands are refused during an audit, in Claude Code's auto mode.** The message says that a hook changed the command. A tool such as [rtk](https://github.com/rtk-ai/rtk) rewrites shell commands to save tokens, after auto mode has reviewed them. Let the audit go on: the agent runs them again. To avoid most of these refusals with rtk, add this to its `config.toml`:

  ```toml
  [hooks]
  exclude_commands = ["cat", "ls", "grep"]
  ```

- **Claude Code mentions the option `analytics_guard`.** It needs no answer. It is the warning on changed screens, on by default ([below](#3-fix-then-keep-it-right)).

## 2A. Your app already sends events

Your app probably sends most of what AREA expects, under its own names. Scored as they are, those events would count as missing. This path first proposes which AREA event each one fills, then shows what that changes. It renames nothing.

### Step 1: list the events

```bash
npx area-core catalog
```

It extracts the events from the code into `.area/catalog.json`, and prints how many tracking calls it found and resolved. If the app already generates a list of its events, see [The event catalog](#the-event-catalog).

### Step 2: audit

Ask your agent, in **normal mode, not in plan mode**:

> Audit the tracking of this app.

The audit runs commands and writes files under `.area/`, which plan mode refuses. It never changes the app's code.

**No need to connect your analytics tool.** The audit reads the code. Connecting the tool (its MCP server, or its debug view open next to the app) is optional, and the skill offers it at the end. It adds the one thing the code cannot show: which events really arrive, and with which properties. It does not change how the score is computed.

You get:

- **the report**, `.area/audit/report.html`, to open in a browser. It opens on the score, what it means, and a numbered action plan (`A1`, `A2`…);
- **a proposed mapping**, `.area/legacy.draft.yaml`: for each event you send, the AREA event it would fill, by role and never by name, with the reason in a comment. An event that fills none, and whose name or property does not follow AREA, is proposed with `own: true`: it keeps its name.

### Step 3: read the score, today and with the mapping

Open the report, `.area/audit/report.html`. It shows each verdict today, next to the one the app would get with the mapping, then your events against AREA, and the AREA events still missing even with the mapping. To read the same score in the terminal:

```bash
npx area-core score --inventory .area/audit/inventory.json
```

**Without `--inventory`, the total is not the same**, for example 1 of 11 instead of 1 of 14. Neither is a mistake. `score` alone reads the list of your events, and nothing else in your app but a few calls: it does not know every mechanic the app has, so it expects fewer events. The audit read the code: it found those mechanics, and checked when and from where each event is sent. Go by the audit's score ([cli.md](cli.md#score)).

### Step 4: write the plan, and validate the mapping

Ask:

> Write the AREA tracking plan of this app.

The `area-plan` skill asks you only what the code cannot tell, such as the core action, the aha moment and the goals. Then it goes through the mapping with you, event by event. An event of your own is kept as it is, or removed if it answers no question: you never have to rename it.

You get `.area/plan.yaml`, the tracking plan, `.area/context.yaml`, what the code cannot show, and `.area/legacy.yaml`, the validated mapping, with today as its adoption date. The draft is deleted. From then on, the mapped events count as the AREA events they fill, `check names` accepts your own, and [the list is closed](#the-legacy-list).

**Next:** [fix what is still missing](#3-fix-then-keep-it-right).

## 2B. Your app has no tracking yet

You first decide what to measure, then send the events one at a time.

### Step 1: write the plan

If you have a PRD or notes, put them in `.area/sources/`, or name the file in your request. Ask your agent:

> Write the AREA tracking plan of this app from docs/PRD.md.

The `area-plan` skill reads these documents and the code. It asks you only what neither can tell, such as the core action, the aha moment and the goals.

You get `.area/plan.yaml`, the tracking plan, `.area/context.yaml`, what the code cannot show, and a first score. Every expected event is missing: that is normal at this point.

### Step 2: read what is missing

```bash
npx area-core catalog
npx area-core check
npx area-core score
```

`catalog` lists the events the code sends, none for now, and the two others read that list. `check` lists each event the plan expects and the code does not send. That is your to-do list. `score` says what each one would let you measure.

### Step 3: send the first events

Start with the three core events: `app_opened`, `core_action_completed` and `aha_moment_reached`. Every reference KPI needs at least one of them. Ask, one at a time:

> Send app_opened, which area-core check reports as missing.

The `area-fix` skill writes the call through a single analytics adapter, which it creates if the app has none, then runs `check` and `score` again. If the app has no analytics tool yet (Mixpanel, Firebase…), choose it first.

### Step 4: audit

Once the first events are sent, ask your agent, in **normal mode, not in plan mode**:

> Audit the tracking of this app.

The audit reads what `check` cannot: whether each event is sent from every place the action happens, at the right moment, and whether the four Foundations are in place. It needs no connection to your analytics tool, and never changes the app's code. You get a report to open in a browser, `.area/audit/report.html`, with a numbered action plan.

**Next:** [fix what it found](#3-fix-then-keep-it-right).

## 3. Fix, then keep it right

The `area-fix` skill applies one item of the action plan at a time, or instruments a feature you just built:

> Fix A4 of the audit.

> Instrument the new sharing feature.

`A4` is the number the report shows. `npx area-core report` prints the same numbered list in the terminal. An item keeps its number from one audit to the next, as long as it is not done.

Each fix ends with `check` and `score`, before and after. Then two habits keep the tracking right:

- **In CI**, run `npx area-core check`. It fails the build on an error. See [cli.md](cli.md#in-ci).
- **In Claude Code**, the plugin's [Stop hook](skills.md#the-stop-hook) warns at the end of a turn when a changed screen adds an interaction without any tracking call. It never blocks and sends nothing. To turn it off, set the option `analytics_guard` to `false` in the plugin's options (`/plugin` in Claude Code).

Audit again when the tracking has changed a lot.

## Go further

You do not need this section to follow a path. It explains what each one relies on.

### The event catalog

The checks read the events from a catalog that the code generates, never from a list kept by hand. The format is a JSON file, described in [files.md](files.md#the-event-catalog).

- **No generator?** `npx area-core catalog` extracts `.area/catalog.json` from the code. It follows the calls of the analytics SDK through the app's own functions. Read its summary, then [cli.md](cli.md#catalog).
- **Your events are typed in one place** (a union of names, a map of definitions)? A short script can export them. The `area-plan` skill proposes one when the app has none, see [skills.md](skills.md#area-plan).
- **The catalog is elsewhere?** Set `catalog: <path>` in `.area/plan.yaml`. Until the plan exists, pass `--catalog <path>` to each command.

### The tracking plan

The plan, `.area/plan.yaml`, says what the app tracks and why:

- the goal of each pillar;
- the core action and the aha moment;
- the windows;
- which of AREA's mechanics the app has;
- the app's own closed lists and events.

To write it by hand, start from the [commented example](../schemas/examples/plan.yaml). Then check it:

```bash
npx area-core validate .area/plan.yaml
```

### The legacy list

An app that already sends events never renames them. Renaming would cut every series its dashboards read. Instead, at adoption, it lists them once in `.area/legacy.yaml`: each existing event, the AREA event it fills, and how its properties and values map to AREA's; or `own: true` for an event of your own that fills none. The audit proposes this list, and `area-plan` validates it with you. Without the audit's draft, `area-plan` writes the list in the same run as the plan.

From then on:

- a legacy event counts as the AREA event it fills, in every check and in the score;
- an event of your own (`own: true`) keeps its name and its properties, and `check` no longer reports them;
- the list closes on its `adopted_at` date. Every new event follows AREA's names, and `area-core check legacy-closure` proves it from the file's git history.

### `check` and `score`

```bash
npx area-core check     # naming, plan, legacy list: exit 1 on an error
npx area-core score     # what the tracking can measure, pillar by pillar
```

`check` lists the errors to fix: an event that breaks the naming, a required event or property missing, a value outside AREA's lists. `score` gives each pillar the verdict of its reference KPI: measurable, partial or not measurable. The full rules are in [scoring.md](scoring.md).

Next to the total, Minimum Viable Tracking says what the rest is made of. "0 of 13" can be thirteen missing events, or thirteen events that are sent and each lack one property: the work is not the same.

From the catalog and the plan alone, `score` cannot see three things, and says so under `unchecked`:

- the Foundations: identity, common properties, consent, test data;
- the surfaces: is the event sent from every place the action happens?
- the semantics: does the event fire at the right moment?

Without a plan, it also lists `mechanics`: those that neither the catalog nor a call in the code shows are not known, and their events stay out of the score. Its total can then count fewer events than the audit's.

The audit covers them.

### What the audit writes

The `area-audit` skill reads the code where a program cannot: it follows each action to every surface that runs it, and checks the four Foundations. It writes two files, and renders the second as a page:

- `.area/audit/inventory.json`: the facts;
- `.area/audit/diagnostic.json`: the verdicts, the score, an ordered action plan, answers to the questions in `context.yaml`, and the audit's notes;
- `.area/audit/report.html`: the same, as a self-contained page (`area-core report`). The action plan has one line per item; the details are folded below.

Its score is indicative: it starts from what your agent read in the code. The page says so, and names the agent's model.

### Try it without installing

| | Run once |
| --- | --- |
| **npm** | `npx --yes @igniters/area-core@0.9.2 …` |
| **Yarn** (2 or later) | `yarn dlx @igniters/area-core@0.9.2 …` |
| **pnpm** | `pnpm dlx @igniters/area-core@0.9.2 …` |
| **Bun** | `bunx @igniters/area-core@0.9.2 …` |

### The other guides

| You want to | Read |
| --- | --- |
| Every command, option and output | [cli.md](cli.md) |
| What each skill does, asks and writes | [skills.md](skills.md) |
| The files in `.area/` | [files.md](files.md) |
| How a verdict is decided | [scoring.md](scoring.md) |
| The MCP server and its tools | [mcp.md](mcp.md) |
