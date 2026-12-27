/**
 * `score`: the deterministic part of the diagnostic. The verdict of each expected AREA event, the
 * Foundations as the audit observed them, the verdict of every KPI by AREA's rules, and the score:
 * Minimum Viable Tracking covered, and each pillar's reference KPI.
 *
 * From the catalog and the plan alone, the verdicts hold for what they can see: the Foundations,
 * the surfaces and the semantics of each event come from an audit's inventory, and the diagnostic
 * says what it could not check (`unchecked`).
 *
 * The verdicts are computed without a model either way. With an inventory, which a coding agent
 * wrote by reading the code, the score is indicative: the diagnostic names the agent's model
 * (`agent`).
 */
import { isOwnEvent } from './check-names.ts';
import type { NamedEvent } from './check-names.ts';
import { propertyFindings } from './check-plan.ts';
import type { Fill, Mapping } from './mapping.ts';
import { say } from './messages.ts';
import { expectations, mechanicStates } from './mvt.ts';
import type { Expectation, MechanicSignal, MechanicState } from './mvt.ts';
import { AREA_VERSION, areaEvent, areaKpis, eventProperties, PILLARS, registry } from './registry.ts';
import type { Kpi, Pillar } from './registry.ts';
import { at } from './scan.ts';
import { SCHEMA_VERSION } from './schemas.ts';
import type { AppContext, Catalog, CatalogEventEntry, Diagnostic, EventVerdict, Finding, Inventory, KpiVerdict, Location, Plan, Projection } from './types.ts';
import { VERSION } from './version.ts';

export interface ScoreInput {
  readonly mapping: Mapping;
  readonly named: readonly NamedEvent[];
  readonly plan?: Plan;
  readonly context?: AppContext;
  readonly inventory?: Inventory;
  /** The mechanics the code shows (`scan`), for those neither the plan nor the inventory settles. */
  readonly signals?: readonly MechanicSignal[];
  /** Findings of the checks, carried into the diagnostic. */
  readonly findings?: readonly Finding[];
  /** The catalog: lists its events and what its extraction could not read. */
  readonly catalog?: Catalog;
  /** A proposed legacy list, mapped and named with it: the diagnostic adds the score it would give. */
  readonly projected?: { readonly path: string; readonly mapping: Mapping; readonly named: readonly NamedEvent[] };
  /** For reproducible output in tests. */
  readonly now?: Date;
}

type EventEntry = Diagnostic['events'][number];
type FoundationEntry = Diagnostic['foundations'][number];

const observed = (fill: Fill, input: ScoreInput) => input.inventory?.events.find((e) => e.name === fill.appEvent);

/**
 * The issues that make the event wrong. KPIs read the first aha_moment_reached of each user, so AREA
 * says that a repeated one does no harm: a duplicate of it is not one.
 */
const issuesOf = (fill: Fill, input: ScoreInput) =>
  (observed(fill, input)?.semantic_issues ?? []).filter((i) => !(fill.area === 'aha_moment_reached' && i.kind === 'duplicate'));

function issueReason(issue: ReturnType<typeof issuesOf>[number]): string {
  const kind = issue.kind.replaceAll('_', ' ');
  const where = at(issue.location);
  return issue.note ? say('issue_note', { kind, where, note: issue.note }) : say('issue', { kind, where });
}

const wrongValues = (fill: Fill, input: ScoreInput) =>
  propertyFindings(fill, input.plan).filter((f) => f.code === 'value_outside_closed_list' || f.code === 'property_type');

/** The surfaces where a user makes the action: a sync or an import is not one. */
const surfacesOf = (fill: Fill, input: ScoreInput) => (observed(fill, input)?.surfaces ?? []).filter((s) => !s.non_user);

function gapReason(fill: Fill, input: ScoreInput): string {
  const surfaces = surfacesOf(fill, input);
  const gaps = surfaces.filter((s) => !s.emits).map((s) => s.location.file);
  return say('surfaces_missing', { gaps: gaps.length, total: surfaces.length, files: gaps.join(', ') });
}

function eventVerdict(x: Expectation, input: ScoreInput): EventEntry {
  const { event } = x;
  const fill = input.mapping.fills.get(event.name);
  const base: EventEntry = {
    event: event.name,
    app_event: fill?.appEvent ?? null,
    ...(fill ? { status: fill.status } : {}),
    layer: event.layer,
    ...(x.pillar ? { pillar: x.pillar } : {}),
    ...(event.mechanic ? { mechanic: event.mechanic } : {}),
    verdict: 'correct',
  };
  if (!x.expected) return { ...base, verdict: 'not_applicable', reason: x.reason ?? say('not_expected') };
  // The plan or the audit says the app cannot do it: an event defined all the same proves nothing,
  // and `check plan` reports the contradiction.
  if (x.absent) return { ...base, verdict: 'missing', reason: say('no_app_sharing') };
  if (!fill) {
    const mechanic = event.mechanic ?? '';
    const reason = event.layer === 'core' ? say('core_not_sent') : x.seen ? say('mechanic_not_sent_seen', { mechanic, where: at(x.seen) }) : say('mechanic_not_sent', { mechanic });
    return { ...base, verdict: 'missing', reason };
  }

  const seen = observed(fill, input);
  if (seen?.sent === false) {
    return { ...base, verdict: 'missing', reason: say('defined_not_sent', { event: fill.appEvent }) };
  }
  // Surface counts hold whatever the verdict: the KPIs read them on a wrong or incomplete event too.
  const surfaces = surfacesOf(fill, input);
  const covered = surfaces.filter((s) => s.emits).length;
  const counts = surfaces.length ? { surfaces_covered: covered, surfaces_expected: surfaces.length } : {};
  const issue = issuesOf(fill, input)[0];
  if (issue) return { ...base, verdict: 'wrong', reason: issueReason(issue), ...counts };
  const values = wrongValues(fill, input);
  if (values.length) return { ...base, verdict: 'wrong', reason: values.map((f) => f.message.replace(/^[^:]+: /, '')).join('; '), ...counts };
  const missing = eventProperties(event).filter((p) => p.required && !fill.params.has(p.name)).map((p) => p.name);
  if (missing.length) return { ...base, verdict: 'incomplete', reason: say('properties_missing', { names: missing.join(', ') }), missing_properties: missing, ...counts };

  if (covered < surfaces.length) return { ...base, verdict: 'coverage_gap', reason: gapReason(fill, input), ...counts };
  return { ...base, ...counts };
}

function foundation(id: FoundationEntry['id'], findings: string[], unknown: string[], missing: boolean, evidence: Location[] = []): FoundationEntry {
  const verdict: FoundationEntry['verdict'] = missing ? 'missing' : findings.length ? 'incomplete' : unknown.length ? 'unchecked' : 'met';
  const all = [...findings, ...unknown.map((what) => say('not_observed', { what }))];
  return { id, verdict, findings: all, ...(evidence.length ? { evidence } : {}) };
}

function foundations(input: ScoreInput, states: readonly MechanicState[]): FoundationEntry[] {
  const inv = input.inventory;
  if (!inv) {
    return (['identity', 'common_properties', 'consent', 'test_data'] as const).map((id) => ({
      id,
      verdict: 'unchecked' as const,
      findings: [say('no_inventory')],
    }));
  }
  const f = inv.foundations;

  const identity: string[] = [];
  const identityUnknown: string[] = [];
  if (f.identity.uses_email === true) identity.push(say('identity_email'));
  if (f.identity.uses_email === null) identityUnknown.push(say('identity_email_unknown'));
  // Without accounts, the analytics tool's anonymous id is the right one, and nothing changes or resets it.
  const accounts = f.identity.accounts !== false;
  if (accounts && f.identity.identifies_from_auth === false) identity.push(say('identity_auth'));
  if (accounts && f.identity.identifies_from_auth === null) identityUnknown.push(say('identity_auth_unknown'));
  if (accounts && f.identity.links_previous_id === false) identity.push(say('identity_link'));
  if (accounts && f.identity.identifies_from_auth === true && !f.identity.resets.some((r) => r.trigger === 'sign_out')) {
    identity.push(say('identity_reset'));
  }

  const common: string[] = [];
  const commonUnknown: string[] = [];
  const set = new Map((f.common_properties ?? []).map((p) => [p.name, p]));
  // One project per environment separates the data better than the property, which then has no use.
  const separate = f.test_data.separate_projects === true;
  const minimum = ['app_version', 'platform', ...(separate ? [] : ['environment'])];
  const required = [...minimum];
  const tiers = input.context?.business_model?.paid_tiers ?? input.plan?.closed_lists?.user_plan;
  if (tiers && tiers.length > 1) required.push('user_plan');
  if (input.context?.business_model?.trial) required.push('is_trial');
  if (f.common_properties === null) commonUnknown.push(say('common_unknown'));
  else {
    for (const name of required) {
      const p = set.get(name);
      if (!p) common.push(say('common_unset', { property: name }));
      else if (!p.has_setter && registry.properties.properties.find((x) => x.name === name)?.scope === 'user') {
        common.push(say('common_stale', { property: name }));
      }
    }
  }
  const commonMissing = f.common_properties !== null && minimum.every((n) => !set.has(n));

  const consent: string[] = [];
  const consentUnknown: string[] = [];
  const consentRequired = states.find((s) => s.id === 'consent')?.present ?? null;
  const { gate, bypasses } = f.consent;
  const consentMissing = consentRequired === true && gate.present === false;
  // Not required, by the plan: nothing to grade. Not known: a gate the app has is graded all the
  // same, and without one the Foundation stays unchecked, never met.
  if (consentRequired === null && !gate.present) consentUnknown.push(say('consent_required_unknown'));
  if (consentRequired !== false && gate.present === null) consentUnknown.push(say('consent_gate_unknown'));
  if (consentRequired || (consentRequired === null && gate.present)) {
    if (gate.present && gate.closed_by_default === false) consent.push(say('consent_open'));
    if (gate.queues_before_consent) consent.push(say('consent_queued'));
    for (const b of bypasses) consent.push(say('consent_bypass', { kind: b.kind.replaceAll('_', ' '), file: b.location.file }));
  }

  const test: string[] = [];
  const testUnknown: string[] = [];
  const t = f.test_data;
  if (!separate && t.environment_property === false) test.push(say('test_separation'));
  if (!separate && t.environment_property === null) testUnknown.push(say('test_separation_unknown'));
  if (t.detected_at_runtime === false) test.push(say('test_build_time'));
  if (t.detected_at_runtime === null) testUnknown.push(say('test_build_time_unknown'));
  if (t.is_internal === false) test.push(say('test_internal'));
  if (t.is_internal === null) testUnknown.push(say('test_internal_unknown'));

  return [
    foundation('identity', identity, identityUnknown, false, f.identity.resets.map((r) => r.location)),
    foundation('common_properties', common, commonUnknown, commonMissing, (f.common_properties ?? []).flatMap((p) => (p.location ? [p.location] : []))),
    foundation('consent', consent, consentUnknown, consentMissing, [...(f.consent.gate.location ? [f.consent.gate.location] : []), ...f.consent.bypasses.map((b) => b.location)]),
    foundation('test_data', test, testUnknown, !separate && t.environment_property === false && t.detected_at_runtime === false),
  ];
}

function kpiVerdict(
  kpi: Kpi,
  states: readonly MechanicState[],
  byEvent: ReadonlyMap<string, EventEntry>,
  input: ScoreInput,
  foundationsBroken: string[],
): { verdict: KpiVerdict; reasons: string[] } {
  const present = new Set(states.filter((s) => s.present).map((s) => s.id));
  const any = kpi.requires_mechanics?.any_of;
  if (any && !any.some((m) => present.has(m))) {
    const unknown = states.some((s) => any.includes(s.id) && s.present === null);
    const mechanics = any.join(', ');
    // AREA expects every app to let users share it: the reason says what to add.
    const absent = kpi.reference && any.includes('referral') ? say('no_app_sharing') : say('kpi_no_mechanic', { mechanics });
    const reason = unknown ? say('kpi_unknown_mechanic', { mechanics }) : absent;
    return { verdict: kpi.reference ? 'not_measurable' : 'not_applicable', reasons: [reason] };
  }

  // An input from a mechanic the app does not have is an alternative, not a requirement. No KPI of
  // AREA 0.5.0 has one: each KPI needs a single mechanic at most.
  const needed = kpi.inputs.filter((name) => {
    const mechanic = areaEvent(name)?.mechanic;
    return !mechanic || present.has(mechanic);
  });
  const skipped = needed.map((name) => byEvent.get(name)).filter((e) => e?.verdict === 'not_applicable');
  if (skipped.length) return { verdict: 'not_applicable', reasons: skipped.map((e) => say('about', { subject: e!.event, message: e!.reason! })) };

  const absent = needed.filter((name) => byEvent.get(name)?.verdict === 'missing');
  if (absent.length) return { verdict: 'not_measurable', reasons: absent.map((event) => say('kpi_not_sent', { event })) };

  const reasons: string[] = [];
  if (!input.plan) {
    if (needed.includes('aha_moment_reached')) reasons.push(say('kpi_no_aha'));
    if (needed.includes('core_action_completed')) reasons.push(say('kpi_no_core'));
  }
  for (const property of kpi.requires_properties ?? []) {
    for (const name of needed) {
      const event = areaEvent(name)!;
      if (!eventProperties(event).some((p) => p.name === property)) continue;
      const fill = input.mapping.fills.get(name);
      if (fill && !fill.params.has(property)) reasons.push(say('kpi_property', { event: fill.appEvent, property }));
    }
  }
  // A property that is missing or wrong makes partial only the KPIs that need it (requires_properties).
  // An event sent at the wrong moment, or not from every surface, does for each KPI that reads it.
  const reads = (event: string, property: string) => (kpi.requires_properties ?? []).includes(property) && eventProperties(areaEvent(event)!).some((p) => p.name === property);
  for (const name of needed) {
    const entry = byEvent.get(name)!;
    const fill = input.mapping.fills.get(name)!;
    // An issue names the property under AREA's name or the app's.
    const areaName = (property: string) => [...fill.params].find(([, p]) => p.appName === property)?.[0] ?? property;
    // A name nobody knows excuses no KPI: the issue then holds for the whole event.
    const known = (property: string) => fill.params.has(property) || eventProperties(areaEvent(name)!).some((p) => p.name === property);
    for (const issue of issuesOf(fill, input)) {
      const property = issue.property && areaName(issue.property);
      if (!property || !known(property) || reads(name, property)) reasons.push(say('about', { subject: name, message: issueReason(issue) }));
    }
    for (const f of wrongValues(fill, input)) if (reads(name, f.subject!.slice(fill.appEvent.length + 1))) reasons.push(f.message);
    const { surfaces_covered: covered, surfaces_expected: total } = entry;
    if (covered !== undefined && total !== undefined && covered < total) reasons.push(say('about', { subject: name, message: gapReason(fill, input) }));
  }
  reasons.push(...foundationsBroken);
  return { verdict: reasons.length ? 'partial' : 'measurable', reasons: [...new Set(reasons)] };
}

const SEVERITY_ORDER = { error: 0, warning: 1, review: 2 } as const;

interface Computed {
  readonly states: MechanicState[];
  readonly events: EventEntry[];
  readonly kpis: Diagnostic['kpis'];
  readonly found: FoundationEntry[];
  readonly score: Diagnostic['score'];
}

function compute(input: ScoreInput): Computed {
  const states = mechanicStates(input.mapping, input.plan, input.inventory, input.signals);
  const events = expectations(states).map((x) => eventVerdict(x, input));
  const byEvent = new Map(events.map((e) => [e.event, e]));
  const found = foundations(input, states);
  const broken = found.filter((f) => f.verdict === 'incomplete' || f.verdict === 'missing').map((f) => say(f.verdict === 'missing' ? 'kpi_foundation_missing' : 'kpi_foundation_incomplete', { name: f.id.replace('_', ' ') }));

  const installs = input.inventory?.foundations.identity.accounts === false;
  const kpis = areaKpis.map((kpi) => ({
    id: kpi.id,
    pillar: kpi.pillar as Pillar,
    reference: kpi.reference === true,
    ...kpiVerdict(kpi, states, byEvent, input, broken),
    ...(kpi.volume ? { volume: kpi.volume } : {}),
    ...(installs ? { counts: 'installs' as const } : {}),
  }));

  const pillars = Object.fromEntries(
    PILLARS.map((pillar) => {
      const reference = registry.pillars.pillars.find((p) => p.id === pillar)!.reference_kpi;
      const mine = kpis.filter((k) => k.pillar === pillar);
      const count = (v: KpiVerdict) => mine.filter((k) => k.verdict === v).length;
      const verdict = kpis.find((k) => k.id === reference)!.verdict as Exclude<KpiVerdict, 'not_applicable'>;
      return [pillar, { reference_kpi: reference, verdict, measurable: count('measurable'), partial: count('partial'), not_measurable: count('not_measurable'), not_applicable: count('not_applicable') }];
    }),
  ) as Diagnostic['score']['pillars'];

  const expected = events.filter((e) => e.verdict !== 'not_applicable');
  const mvt = { correct: expected.filter((e) => e.verdict === 'correct').length, expected: expected.length };
  return { states, events, kpis, found, score: { mvt, pillars } };
}

function catalogEvents(input: ScoreInput): CatalogEventEntry[] | undefined {
  if (!input.catalog) return undefined;
  const unreferenced = new Set(input.catalog.extraction?.unreferenced ?? []);
  const proposed = new Map((input.projected?.named ?? []).filter((e) => e.status === 'legacy').map((e) => [e.name, e.fills]));
  return input.named.map((e) => {
    const fills = e.status === 'area' || e.status === 'legacy' ? e.fills : (proposed.get(e.name) ?? null);
    const status = e.status !== 'area' && e.status !== 'legacy' && proposed.has(e.name) ? 'proposed' : e.status;
    return { name: e.name, status, fills, ...(unreferenced.has(e.name) ? { unreferenced: true } : {}) };
  });
}

function projection(input: ScoreInput, today: Computed): Projection | undefined {
  if (!input.projected) return undefined;
  const p = compute({ ...input, mapping: input.projected.mapping, named: input.projected.named });
  const now = new Map(today.kpis.map((k) => [k.id, k.verdict]));
  return {
    legacy: input.projected.path,
    score: p.score,
    kpis: p.kpis.filter((k) => now.get(k.id) !== k.verdict).map((k) => ({ id: k.id, pillar: k.pillar, reference: k.reference, verdict: now.get(k.id)!, projected: k.verdict })),
    missing: p.events.filter((e) => e.verdict === 'missing').map((e) => e.event),
  };
}

function extractionOf(catalog: Catalog | undefined): Diagnostic['extraction'] {
  const x = catalog?.extraction;
  if (!x) return undefined;
  return {
    ...(x.tool ? { tool: x.tool } : {}),
    unresolved: x.unresolved?.length ?? 0,
    unreferenced: x.unreferenced?.length ?? 0,
    untyped: Object.values(x.untyped ?? {}).reduce((n, props) => n + props.length, 0),
  };
}

/** The model of the agent that wrote the inventory, as the inventory names it. */
function agentOf(inventory: Inventory): NonNullable<Diagnostic['agent']> {
  const model = inventory.agent?.model?.trim();
  return { model: model ? model : null };
}

const optional = <K extends string, V>(key: K, value: V | undefined) => (value === undefined ? {} : ({ [key]: value } as Record<K, V>));

export function score(input: ScoreInput): Diagnostic {
  const today = compute(input);
  const { states, events, kpis, found } = today;
  const unchecked: Diagnostic['unchecked'] = [];
  if (!input.plan) unchecked.push('plan');
  if (states.some((s) => s.present === null)) unchecked.push('mechanics');
  if (!input.inventory) unchecked.push('foundations', 'surfaces', 'semantics');

  const inv = input.inventory;
  return {
    version: SCHEMA_VERSION,
    generated_at: (input.now ?? new Date()).toISOString(),
    tool: { name: 'area-core', version: VERSION },
    area_version: AREA_VERSION,
    ...(input.plan && input.plan.area_version !== AREA_VERSION ? { plan_area_version: input.plan.area_version } : {}),
    ...(input.plan ? { aha_version: input.plan.aha_moment.aha_version } : {}),
    basis: inv ? 'inventory' : 'catalog',
    unchecked,
    ...(inv ? { inventory: { version: inv.version, commit: inv.app.commit, ...(inv.app.branch ? { branch: inv.app.branch } : {}) } } : {}),
    ...(inv ? { agent: agentOf(inv) } : {}),
    foundations: found,
    score: today.score,
    mechanics: states.map((s) => ({ id: s.id, ...(s.pillar ? { pillar: s.pillar } : {}), present: s.present, ...(s.unfollowed === undefined ? {} : { followed: false as const }), source: s.source, ...(s.evidence?.length ? { evidence: [...s.evidence] } : {}) })),
    events,
    kpis,
    app_events: input.named
      .filter(isOwnEvent)
      .map((e) => ({ name: e.name, status: e.status as Diagnostic['app_events'][number]['status'], question: input.plan?.app_events?.[e.name]?.question ?? null })),
    ...optional('catalog_events', catalogEvents(input)),
    ...optional('extraction', extractionOf(input.catalog)),
    ...optional('projection', projection(input, today)),
    findings: [...(input.findings ?? [])].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]),
  };
}

export type { EventVerdict };
