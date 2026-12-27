/**
 * `check names`: every event of the catalog gets a status. An AREA event is `area`; an event of the
 * legacy list is `legacy`, whatever its name, whether it fills an AREA event (`as`) or is the app's
 * own (`own: true`); any other event is `app_defined` when its name complies with AREA's naming,
 * `error` otherwise. Properties are checked the same way.
 */
import type { LegacyList } from 'area-framework';

import { say } from './messages.ts';
import { checkEventName, checkPropertyName, checkValue, MAX_PROPERTIES_PER_EVENT } from './naming.ts';
import type { NameIssue } from './naming.ts';
import { areaEvent, areaProperty } from './registry.ts';
import type { Catalog, EventStatus, Finding } from './types.ts';

export interface NamedEvent {
  readonly name: string;
  readonly status: EventStatus;
  /** The AREA event it fills, for `area` and `legacy`; null for an own event of the legacy list. */
  readonly fills: string | null;
  /** Naming issues of the name itself: errors for `error`, information for `legacy`. */
  readonly issues: NameIssue[];
}

export interface NamesResult {
  readonly events: NamedEvent[];
  readonly findings: Finding[];
}

/** An event that fills no AREA event: the app's own, listed (`own: true`) or not. */
export const isOwnEvent = (e: Pick<NamedEvent, 'fills'>): boolean => e.fills === null;

export function checkNames(catalog: Catalog, legacy?: LegacyList): NamesResult {
  const findings: Finding[] = [];
  const legacyEvents = legacy?.events ?? {};
  const events: NamedEvent[] = [];
  const seen = new Set<string>();

  for (const event of catalog.events) {
    if (seen.has(event.name)) {
      findings.push({ severity: 'error', check: 'names', code: 'duplicate_event', subject: event.name, message: say('name_duplicate', { name: event.name }) });
      continue;
    }
    seen.add(event.name);

    const entry = legacyEvents[event.name];
    const issues = checkEventName(event.name);
    const status: EventStatus = areaEvent(event.name) ? 'area' : entry ? 'legacy' : issues.length === 0 ? 'app_defined' : 'error';
    events.push({ name: event.name, status, fills: status === 'area' ? event.name : (entry?.as ?? null), issues });

    for (const issue of status === 'error' ? issues : []) {
      findings.push({
        severity: 'error',
        check: 'names',
        code: issue.rule,
        subject: event.name,
        message: say('name_advice', { issue: issue.message }),
      });
    }

    if (event.params.length > MAX_PROPERTIES_PER_EVENT) {
      findings.push({
        severity: 'error',
        check: 'names',
        code: 'max_per_event',
        subject: event.name,
        message: say('name_too_many', { name: event.name, count: event.params.length, max: MAX_PROPERTIES_PER_EVENT }),
      });
    }

    // A legacy event keeps the names it sends: its properties are mapped or its own, not renamed.
    if (status === 'legacy') continue;
    for (const param of event.params) {
      const known = areaProperty(param.name);
      const propertyIssues = known ? [] : checkPropertyName(param.name, 'event', param.type);
      for (const issue of propertyIssues) {
        findings.push({ severity: 'error', check: 'names', code: issue.rule, subject: `${event.name}.${param.name}`, message: say('about', { subject: event.name, message: advised(status, issue.message) }) });
      }
      for (const value of param.enum ?? []) {
        for (const issue of checkValue(String(value))) {
          findings.push({ severity: 'error', check: 'names', code: issue.rule, subject: `${event.name}.${param.name}`, message: say('about', { subject: `${event.name}.${param.name}`, message: issue.message }) });
        }
      }
    }
  }
  return { events, findings };
}

/** The legacy list takes the whole event, properties included; not an event that carries an AREA name. */
function advised(status: EventStatus, issue: string): string {
  return status === 'area' ? issue : say('property_advice', { issue });
}
