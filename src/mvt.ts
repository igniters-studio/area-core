/**
 * Minimum Viable Tracking: which mechanics the app has, and so which AREA events it must send.
 * The core always; `analytics_consent_granted` when consent is required; the events of each present
 * mechanic, except an event whose condition does not hold (skipped in the plan, with why).
 */
import type { Mapping } from './mapping.ts';
import { areaEvents, areaMechanic, areaMechanics, pillarOf } from './registry.ts';
import type { AreaEvent, Pillar } from './registry.ts';
import type { Inventory, Plan } from './types.ts';

export interface MechanicState {
  readonly id: string;
  readonly pillar?: Pillar;
  readonly present: boolean;
  readonly source: 'plan' | 'inventory' | 'inferred';
  readonly skip: Readonly<Record<string, string>>;
}

/** Presence of each AREA mechanic: the plan decides, then the audit's inventory, then the catalog's events. */
export function mechanicStates(mapping: Mapping, plan?: Plan, inventory?: Inventory): MechanicState[] {
  return areaMechanics.map((m) => {
    const pillar = m.pillar as Pillar | undefined;
    const declared = plan?.mechanics[m.id];
    if (declared) return { id: m.id, pillar, present: declared.present, source: 'plan', skip: declared.skip ?? {} };
    const observed = inventory?.mechanics.find((x) => x.id === m.id);
    if (observed) return { id: m.id, pillar, present: observed.present, source: 'inventory', skip: {} };
    const present = areaEvents.some((e) => e.mechanic === m.id && mapping.fills.has(e.name));
    return { id: m.id, pillar, present, source: 'inferred', skip: {} };
  });
}

export interface Expectation {
  readonly event: AreaEvent;
  readonly layer: AreaEvent['layer'];
  readonly pillar?: Pillar;
  readonly expected: boolean;
  /** Why it is not expected. */
  readonly reason?: string;
}

export function expectations(states: readonly MechanicState[]): Expectation[] {
  const byId = new Map(states.map((s) => [s.id, s]));
  return areaEvents.map((event) => {
    const base = { event, layer: event.layer, pillar: pillarOf(event) };
    if (!event.mechanic) return { ...base, expected: true };
    const state = byId.get(event.mechanic);
    const name = areaMechanic(event.mechanic)?.name ?? event.mechanic;
    if (!state?.present) return { ...base, expected: false, reason: `the app has no ${name.toLowerCase()} mechanic` };
    const skipped = state.skip[event.name];
    if (skipped) return { ...base, expected: false, reason: `skipped in the plan: ${skipped}` };
    return { ...base, expected: true };
  });
}
