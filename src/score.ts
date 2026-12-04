/**
 * `score`: the deterministic part of the diagnostic. The verdict of each expected AREA event, the
 * Foundations as the audit observed them, the verdict of every KPI by AREA's rules, and the score:
 * Minimum Viable Tracking covered, and each pillar's reference KPI.
 *
 * From the catalog and the plan alone, the verdicts hold for what they can see: the Foundations,
 * the surfaces and the semantics of each event come from an audit's inventory, and the diagnostic
 * says what it could not check (`unchecked`).
 */
import type { NamedEvent } from './check-names.ts';
import { propertyFindings } from './check-plan.ts';
import type { Mapping } from './mapping.ts';
import { expectations, mechanicStates } from './mvt.ts';
import type { Expectation, MechanicState } from './mvt.ts';
import { AREA_VERSION, areaEvent, areaKpis, eventProperties, PILLARS, registry } from './registry.ts';
import type { Kpi, Pillar } from './registry.ts';
import { SCHEMA_VERSION } from './schemas.ts';
import type { AppContext, Catalog, CatalogEventEntry, Diagnostic, EventVerdict, Finding, Inventory, KpiVerdict, Location, Plan, Projection } from './types.ts';
import { VERSION } from './version.ts';

export interface ScoreInput {
  readonly mapping: Mapping;
  readonly named: readonly NamedEvent[];
  readonly plan?: Plan;
  readonly context?: AppContext;
  readonly inventory?: Inventory;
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
  if (!x.expected) return { ...base, verdict: 'not_applicable', reason: x.reason ?? 'not expected' };
  if (!fill) return { ...base, verdict: 'missing', reason: event.layer === 'core' ? 'a core event the app does not send' : `required by the ${event.mechanic} mechanic, not sent` };

  const seen = input.inventory?.events.find((e) => e.name === fill.appEvent);
  if (seen?.sent === false) {
    return { ...base, verdict: 'missing', reason: `${fill.appEvent} is defined but no code sends it` };
  }
  // Surface counts hold whatever the verdict, so a wrong event keeps them too.
  const surfaces = (seen?.surfaces ?? []).filter((s) => !s.non_user);
  const covered = surfaces.filter((s) => s.emits).length;
  const counts = surfaces.length ? { surfaces_covered: covered, surfaces_expected: surfaces.length } : {};
  const issue = seen?.semantic_issues?.[0];
  if (issue) {
    const where = issue.location.line ? `${issue.location.file}:${issue.location.line}` : issue.location.file;
    return { ...base, verdict: 'wrong', reason: `${issue.kind.replaceAll('_', ' ')} at ${where}${issue.note ? `: ${issue.note}` : ''}`, ...counts };
  }
  const wrongValues = propertyFindings(fill, input.plan).filter((f) => f.code === 'value_outside_closed_list' || f.code === 'property_type');
  if (wrongValues.length) return { ...base, verdict: 'wrong', reason: wrongValues.map((f) => f.message.replace(/^[^:]+: /, '')).join('; ') };
  const missing = eventProperties(event).filter((p) => p.required && !fill.params.has(p.name)).map((p) => p.name);
  if (missing.length) return { ...base, verdict: 'incomplete', reason: `required properties missing: ${missing.join(', ')}`, missing_properties: missing };

  if (surfaces.length) {
    if (covered < surfaces.length) {
      const gaps = surfaces.filter((s) => !s.emits).map((s) => s.location.file);
      return { ...base, verdict: 'coverage_gap', reason: `not sent from ${surfaces.length - covered} of ${surfaces.length} surfaces: ${gaps.join(', ')}`, ...counts };
    }
    return { ...base, ...counts };
  }
  return base;
}

function foundation(id: FoundationEntry['id'], findings: string[], unknown: string[], missing: boolean, evidence: Location[] = []): FoundationEntry {
  const verdict: FoundationEntry['verdict'] = missing ? 'missing' : findings.length ? 'incomplete' : unknown.length ? 'unchecked' : 'met';
  const all = [...findings, ...unknown.map((u) => `not observed: ${u}`)];
  return { id, verdict, findings: all, ...(evidence.length ? { evidence } : {}) };
}

function foundations(input: ScoreInput, states: readonly MechanicState[]): FoundationEntry[] {
  const inv = input.inventory;
  if (!inv) {
    return (['identity', 'common_properties', 'consent', 'test_data'] as const).map((id) => ({
      id,
      verdict: 'unchecked' as const,
      findings: ['no inventory: run the area-audit skill'],
    }));
  }
  const f = inv.foundations;

  const identity: string[] = [];
  const identityUnknown: string[] = [];
  if (f.identity.uses_email === true) identity.push('the user is identified by an email');
  if (f.identity.uses_email === null) identityUnknown.push('whether an email serves as identifier');
  if (f.identity.identifies_from_auth === false) identity.push('the user id does not come from the authentication system');
  if (f.identity.identifies_from_auth === null) identityUnknown.push('where the user id comes from');
  if (f.identity.links_previous_id === false) identity.push('a changed identifier is not linked to the previous one');
  if (f.identity.identifies_from_auth === true && !f.identity.resets.some((r) => r.trigger === 'sign_out')) {
    identity.push('the identity is not reset on sign-out');
  }

  const common: string[] = [];
  const commonUnknown: string[] = [];
  const set = new Map((f.common_properties ?? []).map((p) => [p.name, p]));
  const required = ['app_version', 'platform', 'environment'];
  const tiers = input.context?.business_model?.paid_tiers ?? input.plan?.closed_lists?.user_plan;
  if (tiers && tiers.length > 1) required.push('user_plan');
  if (input.context?.business_model?.trial) required.push('is_trial');
  if (f.common_properties === null) commonUnknown.push('the common properties');
  else {
    for (const name of required) {
      const p = set.get(name);
      if (!p) common.push(`${name} is not set on events`);
      else if (!p.has_setter && registry.properties.properties.find((x) => x.name === name)?.scope === 'user') {
        common.push(`${name} is never updated when the state changes`);
      }
    }
  }
  const commonMissing = f.common_properties !== null && ['app_version', 'platform', 'environment'].every((n) => !set.has(n));

  const consent: string[] = [];
  const consentRequired = states.find((s) => s.id === 'consent')?.present ?? false;
  let consentMissing = false;
  const consentUnknown: string[] = [];
  if (consentRequired) {
    if (f.consent.gate.present === null) consentUnknown.push('the consent gate');
    if (f.consent.gate.present === false) consentMissing = true;
    if (f.consent.gate.present && f.consent.gate.closed_by_default === false) consent.push('the consent gate is open by default');
    if (f.consent.gate.queues_before_consent) consent.push('events before consent are queued; they must be dropped');
    for (const b of f.consent.bypasses) consent.push(`sends before consent (${b.kind.replaceAll('_', ' ')}) at ${b.location.file}`);
  }

  const test: string[] = [];
  const testUnknown: string[] = [];
  const t = f.test_data;
  if (t.environment_property === false) test.push('test builds and production data are not separated (no environment property or project per environment)');
  if (t.environment_property === null) testUnknown.push('how test data is separated');
  if (t.detected_at_runtime === false) test.push('the environment is set at build time: a TestFlight build sends as production');
  if (t.detected_at_runtime === null) testUnknown.push('how the environment is detected');
  if (t.is_internal === false) test.push('the team is not flagged with is_internal');
  if (t.is_internal === null) testUnknown.push('whether the team is flagged with is_internal');

  return [
    foundation('identity', identity, identityUnknown, false, f.identity.resets.map((r) => r.location)),
    foundation('common_properties', common, commonUnknown, commonMissing, (f.common_properties ?? []).flatMap((p) => (p.location ? [p.location] : []))),
    foundation('consent', consent, consentUnknown, consentMissing, [...(f.consent.gate.location ? [f.consent.gate.location] : []), ...f.consent.bypasses.map((b) => b.location)]),
    foundation('test_data', test, testUnknown, t.environment_property === false && t.detected_at_runtime === false),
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
    const reason = `the app has none of these mechanics: ${any.join(', ')}`;
    return { verdict: kpi.reference ? 'not_measurable' : 'not_applicable', reasons: [reason] };
  }

  // An input from a mechanic the app does not have is an alternative, not a requirement
  // (advocacy_intent_rate reads a satisfaction question, an NPS or an invitation).
  const needed = kpi.inputs.filter((name) => {
    const mechanic = areaEvent(name)?.mechanic;
    return !mechanic || present.has(mechanic);
  });
  const skipped = needed.map((name) => byEvent.get(name)).filter((e) => e?.verdict === 'not_applicable');
  if (skipped.length) return { verdict: 'not_applicable', reasons: skipped.map((e) => `${e!.event}: ${e!.reason}`) };

  const absent = needed.filter((name) => byEvent.get(name)?.verdict === 'missing');
  if (absent.length) return { verdict: 'not_measurable', reasons: absent.map((name) => `${name} is not sent`) };

  const reasons: string[] = [];
  if (!input.plan) {
    if (needed.includes('aha_moment_reached')) reasons.push('no plan: the aha moment and its aha_version are not written down');
    if (needed.includes('core_action_completed')) reasons.push('no plan: the core action is not written down');
  }
  for (const property of kpi.requires_properties ?? []) {
    for (const name of needed) {
      const event = areaEvent(name)!;
      if (!eventProperties(event).some((p) => p.name === property)) continue;
      const fill = input.mapping.fills.get(name);
      if (fill && !fill.params.has(property)) reasons.push(`${fill.appEvent} does not carry ${property}`);
    }
  }
  // A missing required property makes partial only the KPIs that need it (requires_properties, above).
  for (const name of needed) {
    const entry = byEvent.get(name)!;
    if (entry.verdict === 'coverage_gap' || entry.verdict === 'wrong') reasons.push(`${name}: ${entry.reason}`);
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
  const states = mechanicStates(input.mapping, input.plan, input.inventory);
  const events = expectations(states).map((x) => eventVerdict(x, input));
  const byEvent = new Map(events.map((e) => [e.event, e]));
  const found = foundations(input, states);
  const broken = found.filter((f) => f.verdict === 'incomplete' || f.verdict === 'missing').map((f) => `Foundations: ${f.id.replace('_', ' ')} ${f.verdict}`);

  const kpis = areaKpis.map((kpi) => ({
    id: kpi.id,
    pillar: kpi.pillar as Pillar,
    reference: kpi.reference === true,
    ...kpiVerdict(kpi, states, byEvent, input, broken),
    ...(kpi.volume ? { volume: kpi.volume } : {}),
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

const optional = <K extends string, V>(key: K, value: V | undefined) => (value === undefined ? {} : ({ [key]: value } as Record<K, V>));

export function score(input: ScoreInput): Diagnostic {
  const today = compute(input);
  const { states, events, kpis, found } = today;
  const unchecked: Diagnostic['unchecked'] = [];
  if (!input.plan) unchecked.push('plan');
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
    foundations: found,
    score: today.score,
    mechanics: states.map((s) => ({ id: s.id, ...(s.pillar ? { pillar: s.pillar } : {}), present: s.present, source: s.source })),
    events,
    kpis,
    app_events: input.named
      .filter((e) => e.status === 'app_defined' || e.status === 'error')
      .map((e) => ({ name: e.name, status: e.status as 'app_defined' | 'error', question: input.plan?.app_events?.[e.name]?.question ?? null })),
    ...optional('catalog_events', catalogEvents(input)),
    ...optional('extraction', extractionOf(input.catalog)),
    ...optional('projection', projection(input, today)),
    findings: [...(input.findings ?? [])].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]),
  };
}

export type { EventVerdict };
