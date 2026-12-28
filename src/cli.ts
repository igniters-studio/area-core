#!/usr/bin/env node
/**
 * The area-core command line. Exit codes: 0 when no check finds an error (warnings and items to
 * review do not fail), 1 when one does, 2 when the command cannot run (bad usage, missing input).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { LEGACY_FILE, validateLegacy } from 'area-framework';

import { extractCatalog, sameEvents } from './catalog.ts';
import { checkNames } from './check-names.ts';
import { checkPlan } from './check-plan.ts';
import { alignmentFindings } from './alignment.ts';
import { checkLegacyClosure } from './closure.ts';
import { mvtGaps, numberedActions, projectionMoves } from './diagnostic.ts';
import { groupFindings } from './findings.ts';
import { inventorySkeleton } from './inventory.ts';
import { mapCatalog, type Mapping } from './mapping.ts';
import { say } from './messages.ts';
import { serve } from './mcp.ts';
import { DEFAULT_CATALOG, DIAGNOSTIC_FILE, INVENTORY_FILE, LEGACY_DRAFT_FILE, loadProject, readDocument } from './project.ts';
import type { Project } from './project.ts';
import { AREA_VERSION, registry } from './registry.ts';
import { appNameOf, at, changedScreensWithoutTracking, scan } from './scan.ts';
import { renderReport, reportLang } from './report.ts';
import type { ReportLang } from './report.ts';
import { score } from './score.ts';
import { SCHEMA_NAMES, SCHEMAS_DIR, schemaForFile, validateAgainst } from './schemas.ts';
import type { SchemaName } from './schemas.ts';
import type { Catalog, Diagnostic, Finding, Inventory } from './types.ts';
import { VERSION } from './version.ts';

const HELP = `area-core ${VERSION} — the AREA Framework ${AREA_VERSION}, applied to an app's repo

Usage:
  area-core catalog                             Extract the event catalog from the code (.area/catalog.json)
  area-core catalog --check                     Fail when the catalog no longer matches the code
  area-core check [names|plan|legacy-closure]   Check the event catalog against AREA (all three by default)
  area-core score                               Score the tracking: Minimum Viable Tracking and KPI verdicts
  area-core validate <file>...                  Validate files against area-core's schemas (legacy.yaml: AREA's validator)
  area-core scan                                Read the code: stack, screens, SDK imports, manual screen views
  area-core scan --changed                      Changed screens that add interaction without tracking
  area-core report                              Render the diagnostic as a self-contained HTML page
  area-core mcp                                 Serve the AREA registry over MCP (stdio, read-only)

Options:
  --root <dir>          The app's repo (default: the current folder)
  --catalog <file>      The event catalog (default: the plan's catalog, else .area/catalog.json)
  --inventory <file>    score: an audit's inventory. scan: write the inventory skeleton there
  --legacy <file>       score: a proposed legacy list to project the score with
                        (default: .area/legacy.draft.yaml, while .area/legacy.yaml does not exist)
  --out <file>          catalog: the catalog (default .area/catalog.json). score: write the diagnostic there.
                        report: the page (default .area/audit/report.html)
  --sink <call>         catalog: a call that sends an event, name first, properties second (repeatable):
                        an in-house SDK or a function area-core does not follow, e.g. tracker.send
  --check               catalog: compare with the catalog on disk, write nothing
  --plan-optional       check: a repo with no .area/plan.yaml on purpose (a template): drop the no_plan
                        warning, and only it. Changes nothing when the plan exists
  --diagnostic <file>   report: the diagnostic to render (default .area/audit/diagnostic.json)
  --lang <en|fr>        report: the language of the page (default: that of the page it replaces, else en)
  --schema <name>       validate: ${SCHEMA_NAMES.join(', ')}
  --force               scan --inventory: overwrite an existing file
  --hook                scan --changed: output for a Claude Code Stop hook, never fails
  --json                Machine-readable output
  -v, --version         Print the version
  -h, --help            Print this help`;

class UsageError extends Error {}

const ICON = { error: '✘', warning: '!', review: '?' } as const;

function counts(findings: readonly Finding[]) {
  return {
    errors: findings.filter((f) => f.severity === 'error').length,
    warnings: findings.filter((f) => f.severity === 'warning').length,
    review: findings.filter((f) => f.severity === 'review').length,
  };
}

function printFindings(findings: readonly Finding[]) {
  for (const f of groupFindings(findings)) console.log(`${ICON[f.severity]} [${f.check}] ${f.message}${f.names ? `\n${f.names.map((n) => `    ${n}`).join('\n')}` : ''}`);
  const c = counts(findings);
  console.log(`\n${c.errors} error(s), ${c.warnings} warning(s), ${c.review} to review`);
}

function requireCatalog(project: Project) {
  if (!project.catalog) {
    const broken = project.findings.find((f) => f.subject === project.catalogPath);
    throw new UsageError(
      broken
        ? `the event catalog is invalid: ${broken.message}`
        : `no event catalog at ${project.catalogPath}: generate one from the code, then pass --catalog or set catalog in .area/plan.yaml`,
    );
  }
  return project.catalog;
}

function runChecks(project: Project, which: string) {
  const catalog = requireCatalog(project);
  const named = checkNames(catalog, project.legacy);
  const mapping = mapCatalog(catalog, project.legacy);
  const projected = project.projected && { path: project.projected.path, mapping: mapCatalog(catalog, project.projected.legacy) };
  const findings: Finding[] = [...project.findings];
  if (which === 'all' || which === 'names') findings.push(...named.findings, ...mapping.findings, ...projectedFindings(projected, mapping));
  if (which === 'all' || which === 'plan') findings.push(...checkPlan(mapping, named.events, project.plan));
  if (which === 'all' || which === 'legacy-closure') findings.push(...checkLegacyClosure(project.root).findings);
  if (which === 'all') findings.push(...alignmentFindings(project.root));
  return { named, mapping, projected, findings };
}

/**
 * What is wrong in the proposed list (a second fill, an event the app does not send), said as a
 * warning on that list: it is not the app's list yet, but its projection would count it wrong. Its
 * codes are its own (proposed_filled_twice…): a fix of the validated list's findings changes the
 * app's code, while these are settled with the owner when the list is validated.
 */
function projectedFindings(projected: { path: string; mapping: Mapping } | undefined, today: Mapping): Finding[] {
  if (!projected) return [];
  // A list given with --legacy may be the validated one: what today's mapping says already is not said twice.
  const known = new Set(today.findings.map((f) => `${f.code}\0${f.subject}\0${f.message}`));
  const status = say(projected.path === LEGACY_DRAFT_FILE ? 'status_draft' : 'status_projected');
  return projected.mapping.findings
    .filter((f) => !known.has(`${f.code}\0${f.subject}\0${f.message}`))
    .map((f) => ({ ...f, severity: 'warning', code: `proposed_${f.code}`, message: say('proposed', { file: projected.path, status, message: f.message }) }));
}

function check(args: { sub?: string; root: string; catalog?: string; planOptional: boolean; json: boolean }) {
  const which = args.sub ?? 'all';
  if (!['all', 'names', 'plan', 'legacy-closure'].includes(which)) throw new UsageError(`unknown check "${which}": names, plan or legacy-closure`);
  if (which === 'legacy-closure') {
    const result = checkLegacyClosure(args.root);
    if (args.json) console.log(JSON.stringify(result, null, 2));
    else {
      console.log(existsSync(join(args.root, LEGACY_FILE)) ? `${LEGACY_FILE}${result.reference ? `, compared with ${result.reference.commit.slice(0, 12)} (${result.reference.date})` : ''}` : `no ${LEGACY_FILE}: nothing to check`);
      printFindings(result.findings);
    }
    return counts(result.findings).errors ? 1 : 0;
  }
  const project = loadProject(args.root, { catalog: args.catalog });
  const { named, findings: all } = runChecks(project, which);
  // --plan-optional: a repo meant to have no plan (a template the apps are created from) says so
  // explicitly; that one warning goes, every other finding stays.
  const findings = args.planOptional ? all.filter((f) => f.code !== 'no_plan') : all;
  const order = { error: 0, warning: 1, review: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  if (args.json) {
    console.log(JSON.stringify({ area_version: AREA_VERSION, catalog: project.catalogPath, events: named.events, findings }, null, 2));
  } else {
    const by = (s: string) => named.events.filter((e) => e.status === s).length;
    console.log(`AREA ${AREA_VERSION} · ${project.catalogPath}: ${named.events.length} events (${by('area')} area, ${by('legacy')} legacy, ${by('app_defined')} app_defined, ${by('error')} error)\n`);
    printFindings(findings);
  }
  return counts(findings).errors ? 1 : 0;
}

function readInventory(root: string, file: string): Inventory {
  const { data, error } = readDocument(resolve(root, file));
  if (error) throw new UsageError(`${file} ${error}`);
  if (data === undefined) throw new UsageError(`no inventory at ${file}`);
  const errors = validateAgainst('inventory', data);
  if (errors.length) throw new UsageError(`${file} is not a valid inventory:\n  ${errors.join('\n  ')}`);
  return data as Inventory;
}

const VERDICT_LABEL = { measurable: 'measurable', partial: 'partial', not_measurable: 'not measurable', not_applicable: 'not applicable' } as const;
const EVENT_LABEL = { missing: 'missing', incomplete: 'incomplete', coverage_gap: 'with a coverage gap', wrong: 'wrong' } as const;

/** A score from an audit's inventory is indicative: a coding agent wrote the inventory. Said with its model. */
function printIndicative(d: Diagnostic) {
  if (d.basis !== 'inventory') return;
  console.log(`Indicative score: it starts from the audit's inventory, which a coding agent wrote (model: ${d.agent?.model ?? 'not named'}).`);
  console.log(`area-core computes the verdicts without a model; what the agent read in the code decides them.\n`);
}

/** Without --inventory, the total is not the audit's: say why, and how to read the audit's, with the paths given to this run. */
function printAuditHint({ root, catalog }: { root: string; catalog?: string }) {
  const inventory = join(root, INVENTORY_FILE);
  if (!existsSync(inventory)) return;
  console.log(`This score reads the event catalog, not the audit: its total can differ from the report's. The audit also knows`);
  console.log(`the mechanics it found in the code, and when and from where each event is sent. For the audit's score:`);
  const shown = (path: string) => relative(process.cwd(), path) || '.';
  const given = [...(root === process.cwd() ? [] : [`--root ${shown(root)}`]), ...(catalog ? [`--catalog ${shown(catalog)}`] : [])];
  console.log(`  ${['area-core score', ...given, `--inventory ${shown(inventory)}`].join(' ')}\n`);
}

function printScore(d: Diagnostic) {
  console.log(`AREA ${d.area_version} score · basis: ${d.basis}${d.unchecked.length ? ` · unchecked: ${d.unchecked.join(', ')}` : ''}\n`);
  printIndicative(d);
  const gaps = mvtGaps(d.events).map((g) => `${g.count} ${EVENT_LABEL[g.verdict]}`);
  console.log(`Minimum Viable Tracking: ${d.score.mvt.correct}/${d.score.mvt.expected} expected events correct${gaps.length ? ` (${gaps.join(', ')})` : ''}\n`);
  for (const pillar of ['activation', 'retention', 'engagement', 'advocacy'] as const) {
    const p = d.score.pillars[pillar];
    const name = registry.pillars.pillars.find((x) => x.id === pillar)!.name;
    console.log(`${name.padEnd(11)} ${p.reference_kpi.padEnd(22)} ${VERDICT_LABEL[p.verdict].padEnd(15)} (${p.measurable} measurable, ${p.partial} partial, ${p.not_measurable} not measurable, ${p.not_applicable} n/a)`);
  }
  if (d.kpis.some((k) => k.counts === 'installs')) console.log('\nThe app has no accounts: its KPIs count installs, not people, and retention is underestimated on each reinstall.');
  const unknown = d.mechanics.filter((m) => m.present === null).map((m) => m.id);
  if (unknown.length) console.log(`\nMechanics not known: ${unknown.join(', ')}\n  Their events are left out of the score. Say in .area/plan.yaml whether the app has them.`);
  console.log(`\nFoundations: ${d.foundations.map((f) => `${f.id.replace('_', ' ')} ${f.verdict}`).join(' · ')}`);
  const toFix = d.events.filter((e) => !['correct', 'not_applicable'].includes(e.verdict));
  if (toFix.length) {
    console.log('\nEvents to fix:');
    for (const e of toFix) console.log(`  ${e.event}${e.app_event && e.app_event !== e.event ? ` (as ${e.app_event})` : ''}: ${e.verdict.replace('_', ' ')}, ${e.reason}`);
  }
  const weak = d.kpis.filter((k) => k.verdict === 'partial' || k.verdict === 'not_measurable');
  if (weak.length) {
    console.log('\nKPIs not fully measurable:');
    for (const k of weak) console.log(`  ${k.id}${k.reference ? ' (reference)' : ''}: ${VERDICT_LABEL[k.verdict]}, ${k.reasons.join('; ')}`);
  }
  if (d.projection) printProjection(d);
  const c = counts(d.findings);
  console.log(`\nChecks: ${c.errors} error(s), ${c.warnings} warning(s), ${c.review} to review (area-core check for details)`);
}

function printProjection(d: Diagnostic) {
  const p = d.projection!;
  if (!projectionMoves(d)) return console.log(`\nWith ${p.legacy}, not yet validated: no verdict changes.${p.missing.length ? ` Still missing: ${p.missing.join(', ')}` : ''}`);
  console.log(`\nWith ${p.legacy}, not yet validated:`);
  console.log(`  Minimum Viable Tracking: ${d.score.mvt.correct}/${d.score.mvt.expected} → ${p.score.mvt.correct}/${p.score.mvt.expected}`);
  for (const pillar of ['activation', 'retention', 'engagement', 'advocacy'] as const) {
    const [now, then] = [d.score.pillars[pillar].verdict, p.score.pillars[pillar].verdict];
    if (now !== then) console.log(`  ${registry.pillars.pillars.find((x) => x.id === pillar)!.name}: ${VERDICT_LABEL[now]} → ${VERDICT_LABEL[then]}`);
  }
  const others = p.kpis.filter((k) => !k.reference);
  if (others.length) console.log(`  ${others.length} other KPI(s) change: ${others.map((k) => `${k.id} ${VERDICT_LABEL[k.verdict]} → ${VERDICT_LABEL[k.projected]}`).join('; ')}`);
  if (p.missing.length) console.log(`  Still missing: ${p.missing.join(', ')}`);
}

function scoreCommand(args: { root: string; catalog?: string; inventory?: string; legacy?: string; out?: string; json: boolean }) {
  const project = loadProject(args.root, { catalog: args.catalog, legacy: args.legacy });
  const { named, mapping, projected: draft, findings } = runChecks(project, 'all');
  const inventory = args.inventory ? readInventory(args.root, args.inventory) : undefined;
  const catalog = project.catalog!;
  const projected = draft && { ...draft, named: checkNames(catalog, project.projected!.legacy).events };
  const diagnostic = score({ mapping, named: named.events, plan: project.plan, context: project.context, inventory, signals: scan(args.root, project.plan?.adapter).mechanics, findings, catalog, projected });
  const errors = validateAgainst('diagnostic', diagnostic);
  if (errors.length) throw new Error(`area-core produced an invalid diagnostic (a bug):\n  ${errors.join('\n  ')}`);
  if (args.out) {
    const out = resolve(args.root, args.out);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(diagnostic, null, 2)}\n`);
  }
  if (args.json) console.log(JSON.stringify(diagnostic, null, 2));
  else {
    if (!args.inventory) printAuditHint(args);
    printScore(diagnostic);
    if (args.out) console.log(`\nDiagnostic written to ${args.out}`);
  }
  return 0;
}

function validateFiles(files: string[], schema?: string) {
  if (schema && !(SCHEMA_NAMES as readonly string[]).includes(schema)) throw new UsageError(`unknown schema "${schema}": ${SCHEMA_NAMES.join(', ')}`);
  if (files.length === 0) throw new UsageError('validate needs at least one file');
  let failed = 0;
  for (const file of files) {
    const { data, error } = readDocument(resolve(file));
    if (error || data === undefined) {
      failed++;
      console.log(`✘ ${file}: ${error ?? 'not found'}`);
      continue;
    }
    // A legacy list, validated or proposed: AREA's own validator.
    if (!schema && [basename(LEGACY_FILE), basename(LEGACY_DRAFT_FILE)].includes(basename(file))) {
      const result = validateLegacy(data, registry);
      for (const w of result.warnings) console.log(`! ${file}: ${w}`);
      if (result.errors.length) {
        failed++;
        console.log(`✘ ${file} (AREA ${AREA_VERSION} legacy list):\n  ${result.errors.join('\n  ')}`);
      } else console.log(`✔ ${file} (AREA ${AREA_VERSION} legacy list)`);
      continue;
    }
    const name = (schema as SchemaName | undefined) ?? schemaForFile(file);
    if (!name) {
      failed++;
      console.log(`✘ ${file}: cannot tell its schema from its name, pass --schema`);
      continue;
    }
    const errors = validateAgainst(name, data);
    if (errors.length) {
      failed++;
      console.log(`✘ ${file} (${name}):\n  ${errors.join('\n  ')}`);
    } else console.log(`✔ ${file} (${name})`);
  }
  return failed ? 1 : 0;
}

function validateExamples() {
  const dir = join(SCHEMAS_DIR, 'examples');
  const files = readdirSync(dir).map((f) => join(dir, f));
  return validateFiles(files);
}

function reportCommand(args: { root: string; diagnostic?: string; inventory?: string; out?: string; lang?: string }) {
  const out = args.out ?? join(args.root, '.area/audit/report.html');
  // Without --lang, the page keeps its language: the audit rendered it in the owner's.
  const lang = (args.lang ?? (existsSync(out) ? reportLang(readFileSync(out, 'utf8')) : undefined) ?? 'en') as ReportLang;
  if (lang !== 'en' && lang !== 'fr') throw new UsageError(`unknown language "${args.lang}": en or fr`);
  const file = args.diagnostic ?? join(args.root, DIAGNOSTIC_FILE);
  const { data, error } = readDocument(file);
  if (error) throw new UsageError(`${file} ${error}`);
  if (data === undefined) throw new UsageError(`no diagnostic at ${file}: run area-core score --out ${DIAGNOSTIC_FILE} first`);
  const errors = validateAgainst('diagnostic', data);
  if (errors.length) throw new UsageError(`${file} is not a valid diagnostic:\n  ${errors.join('\n  ')}`);
  // The app's name, for the title: the audit's inventory when there is one, else the context.
  const inventoryFile = args.inventory ?? join(args.root, INVENTORY_FILE);
  const inventory = args.inventory || existsSync(inventoryFile) ? readInventory(args.root, inventoryFile) : undefined;
  const appName = inventory?.app.name ?? loadProject(args.root).context?.app.name ?? appNameOf(args.root);
  const diagnostic = data as Diagnostic;
  const html = renderReport(diagnostic, { lang, appName, inventory, version: VERSION });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  const actions = numberedActions(diagnostic);
  if (actions.length) {
    const width = Math.max(...actions.map((a) => a.number.length));
    console.log(`Action plan, ${actions.length} item(s):\n${actions.map(({ number, action }) => `  ${number.padEnd(width)}  ${action.title}`).join('\n')}`);
    console.log(`To apply one, in Claude Code: "Fix ${actions[0]!.number} of the audit" (the area-fix skill).\n`);
  }
  console.log(`Report written to ${out}`);
  return 0;
}

function catalogCommand(args: { root: string; out?: string; sinks: string[]; check: boolean; json: boolean }) {
  const out = args.out ?? join(args.root, DEFAULT_CATALOG);
  const rel = relative(process.cwd(), out);
  const shown = rel && !rel.startsWith('..') ? rel : out;
  const extract = (sinks: string[]) => extractCatalog(args.root, { sinks, tool: `area-core ${VERSION}` });

  if (args.check) {
    const { data, error } = readDocument(out);
    if (error) throw new UsageError(`${shown} ${error}`);
    if (data === undefined) {
      if (args.json) console.log(JSON.stringify({ catalog: shown, up_to_date: false, missing: true }, null, 2));
      else console.log(`✘ no catalog at ${shown}: run area-core catalog`);
      return 1;
    }
    const invalid = validateAgainst('catalog', data);
    if (invalid.length) throw new UsageError(`${shown} is not a valid catalog:\n  ${invalid.join('\n  ')}`);
    // The --sink the catalog was extracted with, unless others are given.
    const sinks = args.sinks.length ? args.sinks : ((data as Catalog).extraction?.sinks ?? []);
    const { catalog } = extract(sinks);
    const diff = sameEvents(data as Catalog, catalog);
    const stale = diff.added.length + diff.removed.length + diff.changed.length;
    const withSinks = sinks.length ? `, with ${sinks.map((s) => `--sink ${s}`).join(' ')}` : '';
    if (args.json) console.log(JSON.stringify({ catalog: shown, up_to_date: stale === 0, sinks, ...diff }, null, 2));
    else if (stale === 0) console.log(`✔ ${shown} matches the code (${catalog.events.length} events${withSinks})`);
    else {
      console.log(`✘ ${shown} no longer matches the code: run area-core catalog${sinks.map((s) => ` --sink ${s}`).join('')}`);
      if (diff.added.length) console.log(`  new in the code: ${diff.added.join(', ')}`);
      if (diff.removed.length) console.log(`  gone from the code: ${diff.removed.join(', ')}`);
      if (diff.changed.length) console.log(`  properties changed: ${diff.changed.join(', ')}`);
    }
    return stale === 0 ? 0 : 1;
  }

  const { catalog, stats, unfollowed } = extract(args.sinks);
  const { unresolved } = catalog.extraction;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(catalog, null, 2)}\n`);
  if (args.json) {
    console.log(JSON.stringify({ catalog: shown, stats, unresolved, unfollowed }, null, 2));
    return 0;
  }
  const line = (s: { found: number; resolved: number; unresolved: number }) => `${s.found} found, ${s.resolved} resolved, ${s.unresolved} unresolved`;
  console.log(`area-core ${VERSION} catalog · ${stats.files} code files read${stats.unparsed.length ? ` (${stats.unparsed.length} could not be parsed)` : ''}`);
  console.log(`Tracking calls: ${line(stats.calls)}`);
  for (const [provider, s] of Object.entries(stats.providers).sort()) console.log(`  ${provider}: ${line(s)}`);
  console.log(`Wrappers followed: ${stats.wrappers}`);
  console.log(`Events: ${stats.events}, ${stats.unreferenced} of them defined in a function no code calls`);
  console.log(`Calls that look like tracking, not followed: ${unfollowed.length}`);
  console.log('(The lines above name no event and no file: they can be shared as they are.)');
  if (stats.calls.found === 0) {
    console.log('\nNo tracking call found. If the app sends its events through an SDK or a function area-core does not know, name it with --sink.');
  }
  if (unresolved.length) {
    console.log(`\nNot resolved (${unresolved.length}), listed in the catalog's extraction.unresolved:`);
    for (const u of unresolved) console.log(`  ${u.file}:${u.line ?? '?'}  ${u.reason === 'name' ? 'event name' : 'properties'}`);
  }
  if (unfollowed.length) {
    console.log(`\nLook like tracking, not followed (${unfollowed.length}): pass --sink <call> to follow them`);
    for (const u of unfollowed) console.log(`  ${u.file}:${u.line ?? '?'}  ${u.callee}`);
  }
  if (stats.unparsed.length) console.log(`\nNot parsed: ${stats.unparsed.join(', ')}`);
  console.log(`\nCatalog written to ${shown}`);
  const project = loadProject(args.root);
  if (project.plan?.catalog && resolve(args.root, project.plan.catalog) !== resolve(out)) {
    console.log(`The plan reads its catalog from ${project.plan.catalog}: pass --catalog ${shown} to the checks to use this one.`);
  }
  return 0;
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function scanCommand(args: { root: string; changed: boolean; hook: boolean; inventory?: string; force: boolean; catalog?: string; json: boolean }) {
  if (args.changed) {
    if (args.hook) {
      // A Stop hook: a warning at most, never a failure, never twice in a row.
      try {
        if (process.env.CLAUDE_PLUGIN_OPTION_ANALYTICS_GUARD === 'false') return 0;
        let input: { stop_hook_active?: boolean; cwd?: string } = {};
        try {
          input = JSON.parse((await readStdin()) || '{}');
        } catch {
          return 0;
        }
        if (input.stop_hook_active) return 0;
        const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || args.root;
        const flagged = changedScreensWithoutTracking(root);
        if (flagged.length) {
          const message = [
            'area-core: these changed screens add interaction without any tracking call:',
            ...flagged.map((f) => `  • ${f}`),
            'To instrument them: the area-fix skill. To turn this warning off: the analytics_guard option of the area-core plugin.',
          ].join('\n');
          console.log(JSON.stringify({ systemMessage: message }));
        }
      } catch {
        // never block the stop
      }
      return 0;
    }
    const flagged = changedScreensWithoutTracking(args.root);
    if (args.json) console.log(JSON.stringify({ screens: flagged }, null, 2));
    else console.log(flagged.length ? `Changed screens adding interaction without tracking:\n${flagged.map((f) => `  ${f}`).join('\n')}` : 'No changed screen adds interaction without tracking.');
    return 0;
  }

  const project = loadProject(args.root, { catalog: args.catalog });
  const result = scan(args.root, project.plan?.adapter);
  if (args.inventory) {
    const out = resolve(args.root, args.inventory);
    if (existsSync(out) && !args.force) throw new UsageError(`${args.inventory} exists: pass --force to overwrite it`);
    const catalog = requireCatalog(project);
    const named = checkNames(catalog, project.legacy);
    const inventory = inventorySkeleton(project, named.events, mapCatalog(catalog, project.legacy), result);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(inventory, null, 2)}\n`);
  }
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else {
    const s = result.stack;
    console.log(`Stack: ${s.framework}, ${s.navigation}, analytics: ${s.analytics_providers.join(', ') || 'none found'}`);
    if (result.mechanics.length) console.log(`Mechanics a call proves:\n${result.mechanics.map((m) => `  ${m.id.padEnd(30)} ${at(m.location)}`).join('\n')}`);
    console.log(`Screens: ${result.screens.length}${result.screens.length ? `\n${result.screens.map((x) => `  ${x.route.padEnd(30)} ${x.file}`).join('\n')}` : ''}`);
    if (result.findings.length) {
      console.log('');
      printFindings(result.findings);
    }
    if (args.inventory) console.log(`\nInventory skeleton written to ${args.inventory}: the area-audit skill completes it.`);
  }
  return 0;
}

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      root: { type: 'string' },
      catalog: { type: 'string' },
      inventory: { type: 'string' },
      legacy: { type: 'string' },
      out: { type: 'string' },
      diagnostic: { type: 'string' },
      lang: { type: 'string' },
      schema: { type: 'string' },
      sink: { type: 'string', multiple: true },
      check: { type: 'boolean', default: false },
      'plan-optional': { type: 'boolean', default: false },
      examples: { type: 'boolean', default: false },
      changed: { type: 'boolean', default: false },
      hook: { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      version: { type: 'boolean', short: 'v', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [command, ...rest] = positionals;
  if (values.version) {
    console.log(`area-core ${VERSION} (AREA ${AREA_VERSION})`);
    return 0;
  }
  if (values.help || !command) {
    console.log(HELP);
    return command || values.help ? 0 : 2;
  }
  const root = resolve(values.root ?? '.');
  // Paths given on the command line are read from the current folder, like any command line;
  // only the plan's own `catalog` is read from the app's root.
  const fromHere = (path?: string) => (path === undefined ? undefined : resolve(path));
  values.catalog = fromHere(values.catalog);
  values.inventory = fromHere(values.inventory);
  values.legacy = fromHere(values.legacy);
  values.out = fromHere(values.out);
  values.diagnostic = fromHere(values.diagnostic);
  switch (command) {
    case 'catalog':
      return catalogCommand({ root, out: values.out, sinks: values.sink ?? [], check: values.check, json: values.json });
    case 'check':
      return check({ sub: rest[0], root, catalog: values.catalog, planOptional: values['plan-optional'], json: values.json });
    case 'score':
      return scoreCommand({ root, catalog: values.catalog, inventory: values.inventory, legacy: values.legacy, out: values.out, json: values.json });
    case 'validate':
      if (values.examples) return validateExamples();
      if (rest[0] === 'legacy') return validateFiles([rest[1] ?? join(root, LEGACY_FILE)]);
      return validateFiles(rest, values.schema);
    case 'scan':
      return scanCommand({ root, changed: values.changed, hook: values.hook, inventory: values.inventory, force: values.force, catalog: values.catalog, json: values.json });
    case 'report':
      return reportCommand({ root, diagnostic: values.diagnostic, inventory: values.inventory, out: values.out, lang: values.lang });
    case 'mcp':
      await serve();
      return 0;
    default:
      throw new UsageError(`unknown command "${command}"\n\n${HELP}`);
  }
}

// Run only as the entry point (a bin link included), not when the tests import it.
function isEntry(): boolean {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntry()) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(`area-core: ${(error as Error).message}`);
      process.exitCode = error instanceof UsageError || (error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS') ? 2 : 1;
    },
  );
}
