/**
 * The types of area-core's files. The JSON Schemas in schemas/ are the contract; these types follow
 * them, and the tests check that each example satisfies both.
 */

export type Pillar = 'activation' | 'retention' | 'engagement' | 'advocacy';

export interface Location {
  file: string;
  line?: number;
}

/** A finding of a check. `review`: something a person must look at, neither accepted nor refused. */
export interface Finding {
  severity: 'error' | 'warning' | 'review';
  check: 'names' | 'plan' | 'legacy' | 'legacy_closure' | 'scan' | 'version';
  code: string;
  subject?: string;
  message: string;
  location?: Location;
}

// ---- Event catalog (schemas/catalog.schema.json) ----

export interface CatalogParam {
  name: string;
  type: 'string' | 'number' | 'integer' | 'boolean';
  required: boolean;
  enum?: (string | number)[];
}

export interface CatalogEvent {
  name: string;
  params: CatalogParam[];
}

export interface Catalog {
  version: 1;
  events: CatalogEvent[];
  /** Written by `area-core catalog`: where each event is sent from, and what could not be read. */
  extraction?: {
    tool?: string;
    /** The --sink it was extracted with, reused by `catalog --check`. */
    sinks?: string[];
    sources?: Record<string, Location[]>;
    /** Events whose every call sits in a function no code calls: defined, never sent. */
    unreferenced?: string[];
    /** Properties whose type the code never shows: written as string, a guess. */
    untyped?: Record<string, string[]>;
    /** Properties sent with different types by different calls. */
    mixed?: Record<string, string[]>;
    unresolved?: (Location & { reason: 'name' | 'properties'; code: string })[];
  };
}

// ---- Tracking plan (schemas/plan.schema.json) ----

export interface PlanMechanic {
  present: boolean;
  /** `features` only: the app has them, and the owner chose not to follow their adoption (`note` says why). */
  followed?: boolean;
  note?: string;
  skip?: Record<string, string>;
}

export interface Plan {
  version: string;
  area_version: string;
  catalog?: string;
  adapter?: string[];
  goals?: Partial<Record<Pillar, string>>;
  core_action: { description: string; types: string[] };
  aha_moment: {
    description: string;
    aha_version: string;
    history?: { aha_version: string; description: string; until?: string }[];
  };
  windows?: {
    activation_days?: number;
    recommendation_days?: number;
    core_usage?: 'day' | 'week' | 'month';
    advocacy?: 'month' | 'quarter';
    retention_read_at?: string[];
    power_user_threshold?: string;
  };
  mechanics: Record<string, PlanMechanic>;
  closed_lists?: Record<string, string[]>;
  app_events?: Record<string, { question: string; kpi?: string }>;
  setup_changes?: { date: string; change: string; kpis?: string[] }[];
}

// ---- App context (schemas/context.schema.json) ----

/** A part of context.yaml, plan.yaml or legacy.yaml the owner validates. */
export type ValidatedPart =
  | 'app'
  | 'business_model'
  | 'objectives'
  | 'questions'
  | 'goals'
  | 'core_action'
  | 'aha_moment'
  | 'windows'
  | 'mechanics'
  | 'closed_lists'
  | 'app_events'
  | 'legacy';

export interface AppContext {
  version: string;
  app: {
    name: string;
    platform: 'ios' | 'android' | 'both';
    sector?: string;
    persona?: string;
    frequency?: 'daily' | 'weekly' | 'occasional';
  };
  business_model?: { summary?: string; paid_tiers?: string[]; trial?: boolean };
  objectives?: { id: string; text: string; pillar?: Pillar; kpi?: string; events?: string[] }[];
  questions?: { id: string; text: string }[];
  /** `validated`: what the owner reviewed; `by_owner` is true only when that is everything. */
  validation: { by_owner: boolean; date?: string; validated?: ValidatedPart[]; not_reviewed?: ValidatedPart[] };
  sources: { path: string; sha256: string }[];
}

// ---- Inventory (schemas/inventory.schema.json) ----

export type EventStatus = 'area' | 'legacy' | 'app_defined' | 'error';

export interface InventoryEvent {
  name: string;
  status: EventStatus;
  fills?: string | null;
  defined_at?: Location[];
  sent?: boolean | null;
  properties: string[];
  surfaces?: { action: string; location: Location; emits: boolean; non_user?: boolean }[];
  semantic_issues?: {
    kind: 'fires_before_outcome' | 'fires_on_non_user_path' | 'cancel_on_dismiss' | 'duplicate' | 'wrong_property_value' | 'other';
    location: Location;
    /** The property at fault, when the rest of the event is right: only the KPIs that read it suffer. */
    property?: string;
    note?: string;
  }[];
}

export interface Inventory {
  version: string;
  generated_at: string;
  tool: { name: 'area-core'; version: string };
  area_version: string;
  aha_version?: string;
  /** The coding agent that completed the inventory: its model, as it names itself (null: not said). */
  agent?: { model: string | null };
  app: {
    name?: string;
    repository?: string;
    branch?: string;
    commit: string;
    stack: {
      framework: 'expo' | 'react-native' | 'other';
      navigation: 'expo-router' | 'react-navigation' | 'other' | 'none';
      analytics_providers: ('firebase' | 'mixpanel' | 'amplitude' | 'posthog' | 'segment' | 'other')[];
    };
  };
  /** `present: null`: not observed, the score then reads the catalog and the code. */
  mechanics: { id: string; present: boolean | null; evidence?: Location[]; note?: string }[];
  events: InventoryEvent[];
  screens: { declared: string[]; emitted: string[] };
  sdk_imports?: { package: string; location: Location }[];
  foundations: {
    identity: {
      /** false: the app has no accounts. AREA does not penalize it: its KPIs count installs. */
      accounts?: boolean | null;
      identifies_from_auth: boolean | null;
      links_previous_id?: boolean | null;
      uses_email: boolean | null;
      resets: { location: Location; trigger: 'sign_out' | 'consent_withdrawn' | 'launch' | 'other' }[];
    };
    common_properties: { name: string; has_setter: boolean; location?: Location }[] | null;
    consent: {
      gate: { present: boolean | null; location?: Location; closed_by_default?: boolean; queues_before_consent?: boolean };
      bypasses: {
        kind: 'direct_sdk_call' | 'emits_at_init' | 'property_before_consent' | 'third_party_sdk' | 'other';
        location: Location;
      }[];
    };
    test_data: { environment_property: boolean | null; separate_projects?: boolean | null; detected_at_runtime: boolean | null; is_internal: boolean | null };
  };
  divergences?: { topic: string; plan_says: string; code_shows: string; evidence?: Location[] }[];
}

// ---- Diagnostic (schemas/diagnostic.schema.json) ----

/** `proposed`: mapped by the proposed legacy list only. */
export type CatalogEventStatus = EventStatus | 'proposed';

export interface CatalogEventEntry {
  name: string;
  status: CatalogEventStatus;
  /** The AREA event it fills (area, legacy) or would fill (proposed); null for the app's own events. */
  fills: string | null;
  /** Defined in a function no code calls (extraction.unreferenced). */
  unreferenced?: boolean;
}

export interface Projection {
  /** The legacy list projected, from the repo's root. */
  legacy: string;
  score: { mvt: { correct: number; expected: number }; pillars: Record<Pillar, PillarScore> };
  /** The KPIs whose verdict the list changes. */
  kpis: { id: string; pillar: Pillar; reference: boolean; verdict: KpiVerdict; projected: KpiVerdict }[];
  /** The expected AREA events still missing with the list: what the app really lacks. */
  missing: string[];
}

export type KpiVerdict = 'measurable' | 'partial' | 'not_measurable' | 'not_applicable';
export type EventVerdict = 'correct' | 'incomplete' | 'coverage_gap' | 'wrong' | 'missing' | 'not_applicable';
export type FoundationId = 'identity' | 'common_properties' | 'consent' | 'test_data';

export interface PillarScore {
  reference_kpi: string;
  verdict: Exclude<KpiVerdict, 'not_applicable'>;
  measurable: number;
  partial: number;
  not_measurable: number;
  not_applicable: number;
}

export interface Diagnostic {
  version: string;
  generated_at: string;
  tool: { name: 'area-core'; version: string };
  area_version: string;
  plan_area_version?: string;
  aha_version?: string;
  basis: 'catalog' | 'inventory';
  unchecked: ('plan' | 'mechanics' | 'foundations' | 'surfaces' | 'semantics')[];
  inventory?: { version: string; commit: string; branch?: string };
  /** With an inventory: the model of the agent that wrote it (null: not named). The score is then indicative. */
  agent?: { model: string | null };
  summary?: string;
  foundations: { id: FoundationId; verdict: 'met' | 'incomplete' | 'missing' | 'unchecked'; findings: string[]; evidence?: Location[] }[];
  score: { mvt: { correct: number; expected: number }; pillars: Record<Pillar, PillarScore> };
  mechanics: { id: string; pillar?: Pillar; present: boolean | null; followed?: false; source: 'plan' | 'inventory' | 'code' | 'inferred'; evidence?: Location[] }[];
  events: {
    event: string;
    app_event: string | null;
    status?: 'area' | 'legacy';
    layer: 'core' | 'foundations' | 'mechanic';
    pillar?: Pillar;
    mechanic?: string;
    verdict: EventVerdict;
    reason?: string;
    missing_properties?: string[];
    surfaces_covered?: number;
    surfaces_expected?: number;
  }[];
  kpis: { id: string; pillar: Pillar; reference: boolean; verdict: KpiVerdict; reasons: string[]; volume?: string; counts?: 'installs' }[];
  /** `legacy`: an own event the legacy list keeps under its name (`own: true`). */
  app_events: { name: string; status: 'legacy' | 'app_defined' | 'error'; question: string | null }[];
  /** Every event of the catalog, and how it stands against AREA. */
  catalog_events?: CatalogEventEntry[];
  /** When `area-core catalog` wrote the catalog: what it could not read. */
  extraction?: { tool?: string; unresolved: number; unreferenced: number; untyped: number };
  /** The score the proposed legacy list would give, while the owner has not validated it. */
  projection?: Projection;
  findings: Finding[];
  action_plan?: {
    /** Its number, A1, A2…, kept from one audit to the next. */
    id: string;
    rank: number;
    title: string;
    kind: 'foundation' | 'fix' | 'implement' | 'document';
    events?: string[];
    kpis?: string[];
    problem?: string;
    fix?: string;
    code?: string;
    agent_prompt?: string;
  }[];
  questions?: {
    id: string;
    text: string;
    kpis?: string[];
    events?: string[];
    verdict: 'answerable' | 'partial' | 'unanswerable';
    reason: string;
    unlocked_by?: string[];
  }[];
  notes?: { title: string; text: string }[];
}
