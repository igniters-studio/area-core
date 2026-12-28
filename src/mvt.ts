/**
 * Minimum Viable Tracking: which mechanics the app has, and so which AREA events it must send.
 * The core always; `analytics_consent_granted` when consent is required; the events of each present
 * mechanic, except an event whose condition does not hold (skipped in the plan, with why).
 * Sharing the app is the one mechanic AREA expects in every app: an app known not to have it still
 * owes `invite_shared`, so it misses that event.
 *
 * A mechanic nothing shows is unknown (`present: null`), never absent: only the plan or the audit
 * can say the app does not have it.
 */
import type { Mapping } from './mapping.ts';
import { say } from './messages.ts';
import { areaEvents, areaMechanic, areaMechanics, pillarOf } from './registry.ts';
import type { AreaEvent, Pillar } from './registry.ts';
import type { Inventory, Location, Plan } from './types.ts';

export interface MechanicState {
  readonly id: string;
  readonly pillar?: Pillar;
  /** null: not known. */
  readonly present: boolean | null;
  readonly source: 'plan' | 'inventory' | 'code' | 'inferred';
  readonly skip: Readonly<Record<string, string>>;
  /** The app has it, and its owner chose not to follow it: why, from the plan. */
  readonly unfollowed?: string;
  /** Where the code shows it, from the inventory or the scan. */
  readonly evidence?: readonly Location[];
}

/**
 * The mechanic AREA expects in every app. The registry says so in the mechanic's description only,
 * not as data.
 */
const EXPECTED_MECHANIC = 'referral';

/**
 * The mechanic whose presence is a fact and whose follow-up is a choice: AREA counts the features
 * "whose adoption is worth following", which only the owner can judge.
 */
export const FOLLOWED_BY_CHOICE = 'features';

/** A call that runs a mechanic, read in the code by `scan`. */
export interface MechanicSignal {
  readonly id: string;
  readonly location: Location;
}

/**
 * Presence of each AREA mechanic: the plan decides, then the audit's inventory, then the calls the
 * scan read in the code, then the catalog's events. When none of them shows it, it is unknown.
 */
export function mechanicStates(mapping: Mapping, plan?: Plan, inventory?: Inventory, signals: readonly MechanicSignal[] = []): MechanicState[] {
  return areaMechanics.map((m) => {
    const base = { id: m.id, pillar: m.pillar as Pillar | undefined, skip: {} };
    const declared = plan?.mechanics[m.id];
    if (declared) return { ...base, present: declared.present, source: 'plan', skip: declared.skip ?? {}, ...(declared.present && declared.followed === false && m.id === FOLLOWED_BY_CHOICE ? { unfollowed: declared.note ?? '' } : {}) };
    const entry = inventory?.mechanics.find((x) => x.id === m.id);
    const observed = entry?.present ?? null;
    // The code cannot show that consent is not required: it depends on where the app is distributed.
    if (observed !== null && !(m.id === 'consent' && !observed)) return { ...base, present: observed, source: 'inventory', evidence: entry?.evidence };
    // A call read in the code proves more than an event's name in the catalog.
    const evidence = signals.filter((s) => s.id === m.id).map((s) => s.location);
    if (evidence.length) return { ...base, present: true, source: 'code', evidence };
    if (areaEvents.some((e) => e.mechanic === m.id && mapping.fills.has(e.name))) return { ...base, present: true, source: 'inferred' };
    return { ...base, present: null, source: 'inferred' };
  });
}

export interface Expectation {
  readonly event: AreaEvent;
  readonly layer: AreaEvent['layer'];
  readonly pillar?: Pillar;
  readonly expected: boolean;
  /** Why it is not expected, or for an expected event, that its mechanic is absent. */
  readonly reason?: string;
  /** Its mechanic is declared or observed absent (false when it is only unknown). */
  readonly absent?: boolean;
  /** The app has its mechanic, and the owner chose not to follow it. */
  readonly unfollowed?: boolean;
  /** Where the code shows its mechanic. */
  readonly seen?: Location;
}

export function expectations(states: readonly MechanicState[]): Expectation[] {
  const byId = new Map(states.map((s) => [s.id, s]));
  return areaEvents.map((event) => {
    const base = { event, layer: event.layer, pillar: pillarOf(event) };
    if (!event.mechanic) return { ...base, expected: true };
    const state = byId.get(event.mechanic);
    const mechanic = (areaMechanic(event.mechanic)?.name ?? event.mechanic).toLowerCase();
    if (state?.present === false) {
      const expected = event.mechanic === EXPECTED_MECHANIC && !event.condition;
      return { ...base, expected, absent: true, reason: say('mechanic_absent', { mechanic }) };
    }
    if (!state?.present) return { ...base, expected: false, reason: event.mechanic === 'consent' ? say('consent_unknown') : say('mechanic_unknown', { mechanic }) };
    if (state.unfollowed !== undefined) return { ...base, expected: false, unfollowed: true, reason: say('not_followed', { mechanic, why: state.unfollowed }) };
    const skipped = state.skip[event.name];
    if (skipped) return { ...base, expected: false, reason: say('skipped', { why: skipped }) };
    return { ...base, expected: true, ...(state.evidence?.[0] ? { seen: state.evidence[0] } : {}) };
  });
}
