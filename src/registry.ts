/**
 * The AREA registry, read from the pinned `area-framework` package: never a copy. Lookups by name,
 * and the few derived facts every check needs (which mechanic an event belongs to, which events
 * a mechanic makes required).
 */
import { AREA_VERSION, registry } from 'area-framework';
import type { Event, Kpi, Mechanic, Property, Registry } from 'area-framework';

export { AREA_VERSION, registry };
export type { Event as AreaEvent, Kpi, Mechanic, Property as AreaProperty, Registry };

export const PILLARS = ['activation', 'retention', 'engagement', 'advocacy'] as const;
export type Pillar = (typeof PILLARS)[number];

const reg: Registry = registry;
const events = new Map<string, Event>(reg.events.events.map((e) => [e.name, e]));
const properties = new Map<string, Property>(reg.properties.properties.map((p) => [p.name, p]));
const mechanics = new Map<string, Mechanic>(reg.mechanics.mechanics.map((m) => [m.id, m]));

export const areaEvents: readonly Event[] = reg.events.events;
export const areaProperties: readonly Property[] = reg.properties.properties;
export const areaMechanics: readonly Mechanic[] = reg.mechanics.mechanics;
export const areaKpis: readonly Kpi[] = reg.kpis.kpis;

export const areaEvent = (name: string): Event | undefined => events.get(name);
export const areaProperty = (name: string): Property | undefined => properties.get(name);
export const areaMechanic = (id: string): Mechanic | undefined => mechanics.get(id);

/** The core events: the roles every app fills. */
export const coreEvents: readonly Event[] = areaEvents.filter((e) => e.layer === 'core');

/** The events a mechanic brings, `analytics_consent_granted` included for `consent`. */
export const eventsOfMechanic = (id: string): Event[] => areaEvents.filter((e) => e.mechanic === id);

/** The properties an event carries, required first. */
export function eventProperties(e: Event): { name: string; required: boolean }[] {
  return [
    ...(e.properties?.required ?? []).map((name) => ({ name, required: true })),
    ...(e.properties?.optional ?? []).map((name) => ({ name, required: false })),
  ];
}

/** The closed list of a property, or undefined for a free value or an app-defined list. */
export function closedValues(p: Property): readonly string[] | undefined {
  return Array.isArray(p.values) ? (p.values as readonly string[]) : undefined;
}

/** The pillar an event serves: its own, its mechanic's, or none (core `app_opened`, Foundations). */
export function pillarOf(e: Event): Pillar | undefined {
  const pillar = e.pillar ?? (e.mechanic ? areaMechanic(e.mechanic)?.pillar : undefined);
  return pillar as Pillar | undefined;
}
