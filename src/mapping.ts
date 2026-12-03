/**
 * How the app fills the AREA events: under their AREA names, or under the names of its legacy list
 * (.area/legacy.yaml), with each property and value translated to AREA's. Every later check reads
 * the app through this mapping, so a legacy event counts as the AREA entry it fills.
 */
import type { LegacyList, LegacyProperty } from 'area-framework';

import { areaEvent } from './registry.ts';
import type { Catalog, CatalogEvent, CatalogParam, Finding } from './types.ts';

export interface MappedParam {
  /** The name the app sends. */
  readonly appName: string;
  readonly type: CatalogParam['type'];
  readonly required: boolean;
  /** The closed list in the code, translated to AREA's values; undefined when the code leaves it open. */
  readonly values?: string[];
}

export interface Fill {
  /** The AREA event. */
  readonly area: string;
  /** The name the app sends. */
  readonly appEvent: string;
  readonly status: 'area' | 'legacy';
  /** Keyed by the AREA property name (or the app's own name, for a property AREA does not map). */
  readonly params: Map<string, MappedParam>;
}

export interface Mapping {
  /** Keyed by the AREA event. */
  readonly fills: Map<string, Fill>;
  /** The legacy entry of each app event the list names. */
  readonly legacyOf: Map<string, string>;
  readonly findings: Finding[];
}

function mapParam(param: CatalogParam, mapped: LegacyProperty | undefined): [string, MappedParam] {
  const as = typeof mapped === 'string' ? mapped : (mapped?.as ?? param.name);
  const table = typeof mapped === 'object' ? (mapped.values ?? {}) : {};
  const values = param.enum?.map((v) => table[String(v)] ?? String(v));
  return [as, { appName: param.name, type: param.type, required: param.required, values }];
}

function fillOf(event: CatalogEvent, status: Fill['status'], area: string, legacy?: LegacyList): Fill {
  const mapping = status === 'legacy' ? (legacy?.events?.[event.name]?.properties ?? {}) : {};
  return { area, appEvent: event.name, status, params: new Map(event.params.map((p) => mapParam(p, mapping[p.name]))) };
}

export function mapCatalog(catalog: Catalog, legacy?: LegacyList): Mapping {
  const fills = new Map<string, Fill>();
  const findings: Finding[] = [];
  const legacyOf = new Map<string, string>(Object.entries(legacy?.events ?? {}).map(([name, entry]) => [name, entry.as]));
  const sent = new Set(catalog.events.map((e) => e.name));

  for (const event of catalog.events) {
    const status = areaEvent(event.name) ? 'area' : legacyOf.has(event.name) ? 'legacy' : undefined;
    if (!status) continue;
    const area = status === 'area' ? event.name : legacyOf.get(event.name)!;
    const previous = fills.get(area);
    if (previous) {
      // counts_as: a legacy event counts as its AREA entry, and the app does not also send that entry.
      findings.push({
        severity: 'error',
        check: 'legacy',
        code: 'filled_twice',
        subject: area,
        message: `${area} is sent twice: as "${previous.appEvent}" and as "${event.name}". A legacy event replaces its AREA entry, the app does not send both.`,
      });
      continue;
    }
    fills.set(area, fillOf(event, status, area, legacy));
  }

  for (const name of legacyOf.keys()) {
    if (!sent.has(name)) {
      findings.push({
        severity: 'warning',
        check: 'legacy',
        code: 'legacy_not_sent',
        subject: name,
        message: `"${name}" is in the legacy list but not in the event catalog: the app no longer sends it, or the catalog misses it.`,
      });
    }
  }
  return { fills, legacyOf, findings };
}
