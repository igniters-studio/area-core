/**
 * `check plan`: the catalog against the tracking plan and the registry. Every expected event is
 * sent; every event AREA defines carries its required properties, with the right types and values
 * inside AREA's closed lists; the app's own closed lists and events are written in the plan.
 */
import { AREA_VERSION, areaEvent, areaMechanic, areaProperty, closedValues, eventProperties } from './registry.ts';
import { isOwnEvent } from './check-names.ts';
import type { NamedEvent } from './check-names.ts';
import type { Fill, Mapping } from './mapping.ts';
import { say } from './messages.ts';
import { expectations, FOLLOWED_BY_CHOICE, mechanicStates } from './mvt.ts';
import type { Finding, Plan } from './types.ts';

/** The app-defined AREA properties whose values form a closed list (versions are not lists). */
export function isAppList(property: string): boolean {
  const p = areaProperty(property);
  return p?.values === 'app_defined' && !property.endsWith('_version');
}

/** The closed list the plan writes for an app-defined property. */
export function planList(plan: Plan | undefined, property: string): string[] | undefined {
  if (property === 'core_action_type') return plan?.core_action.types;
  return plan?.closed_lists?.[property];
}

const TYPE_OF: Record<string, string[]> = {
  string: ['string'],
  enum: ['string'],
  boolean: ['boolean'],
  integer: ['integer', 'number'],
};

/** Property findings of one AREA event as the app fills it: required, type, values. */
export function propertyFindings(fill: Fill, plan?: Plan): Finding[] {
  const findings: Finding[] = [];
  const area = areaEvent(fill.area)!;
  const label = fill.status === 'legacy' ? say('legacy_label', { event: fill.appEvent, area: fill.area }) : fill.area;
  const add = (severity: Finding['severity'], code: string, property: string, message: string) =>
    findings.push({ severity, check: 'plan', code, subject: `${fill.appEvent}.${property}`, message: say('about', { subject: label, message }) });

  for (const { name, required } of eventProperties(area)) {
    const param = fill.params.get(name);
    if (!param) {
      if (required) add('error', 'required_property_missing', name, say('property_missing', { property: name }));
      continue;
    }
    const sent = param.appName === name ? name : say('sent_as', { sent: param.appName, area: name });
    if (required && !param.required) add('warning', 'property_optional_in_code', name, say('property_optional', { sent }));
    const property = areaProperty(name)!;
    if (!TYPE_OF[property.type]?.includes(param.type)) {
      add('error', 'property_type', name, say('property_type', { sent, type: param.type, expected: property.type }));
    }
    const values = closedValues(property);
    if (values) {
      if (!param.values) add('warning', 'closed_list_open_in_code', name, say('list_open_area', { sent, values: values.join(', ') }));
      for (const value of param.values ?? []) {
        if (!values.includes(value)) {
          add('error', 'value_outside_closed_list', name, say('value_outside', { sent, value, values: values.join(', ') }));
        }
      }
    } else if (isAppList(name)) {
      const list = planList(plan, name);
      if (plan && !list) add('warning', 'closed_list_undocumented', name, say('list_unwritten', { property: name }));
      if (list && !param.values) add('warning', 'closed_list_open_in_code', name, say('list_open_plan', { sent, values: list.join(', ') }));
      if (list && param.values) {
        const extra = param.values.filter((v) => !list.includes(v));
        const absent = list.filter((v) => !param.values!.includes(v));
        if (extra.length || absent.length) {
          const parts = [extra.length ? say('only_in_code', { values: extra.join(', ') }) : '', absent.length ? say('only_in_plan', { values: absent.join(', ') }) : ''].filter(Boolean);
          add('warning', 'closed_list_differs', name, say('list_differs', { sent, parts: parts.join('; ') }));
        }
      }
    }
  }
  return findings;
}

export function checkPlan(mapping: Mapping, named: readonly NamedEvent[], plan?: Plan): Finding[] {
  const findings: Finding[] = [];
  const add = (severity: Finding['severity'], code: string, subject: string, message: string) =>
    findings.push({ severity, check: 'plan', code, subject, message });

  if (!plan) {
    add('warning', 'no_plan', '.area/plan.yaml', say('no_plan'));
  } else {
    if (plan.area_version !== AREA_VERSION) {
      add('warning', 'area_version_differs', '.area/plan.yaml', say('area_version_differs', { plan: plan.area_version, area: AREA_VERSION }));
    }
    for (const [id, declared] of Object.entries(plan.mechanics)) {
      const mechanic = areaMechanic(id);
      if (!mechanic) {
        add('error', 'unknown_mechanic', id, say('unknown_mechanic', { id }));
        continue;
      }
      for (const event of Object.keys(declared.skip ?? {})) {
        const e = areaEvent(event);
        if (e?.mechanic !== id || !e.condition) {
          add('error', 'invalid_skip', `${id}.${event}`, say('invalid_skip', { event, id }));
        }
      }
      if (declared.followed === false && id !== FOLLOWED_BY_CHOICE) add('error', 'invalid_followed', id, say('invalid_followed', { id, only: FOLLOWED_BY_CHOICE }));
    }
  }

  const states = mechanicStates(mapping, plan);
  if (plan) {
    for (const state of states.filter((s) => s.source !== 'plan')) {
      add('warning', 'mechanic_undeclared', state.id, say(state.present ? 'mechanic_undeclared_sent' : 'mechanic_undeclared', { id: state.id }));
    }
  }

  // An event whose mechanic the plan denies has one finding: which of the two is wrong. Its
  // properties are checked once the plan says the app has the mechanic.
  const denied = new Set<string>();
  for (const x of expectations(states)) {
    const fill = mapping.fills.get(x.event.name);
    // The plan already says the app cannot share itself: a product gap to see, not code that
    // departs from the plan, so it does not fail the check.
    if (x.expected && x.absent && !fill) add('warning', 'app_sharing_absent', x.event.name, say('no_app_sharing'));
    if (x.expected && !x.absent && !fill) {
      const event = x.event.name;
      const why = x.event.layer === 'core' ? say('why_core') : say('why_mechanic', { id: x.event.mechanic! });
      const { condition } = x.event;
      add('error', 'event_missing', event, condition ? say('event_missing_condition', { event, why, condition }) : say('event_missing', { event, why }));
    }
    if (x.absent && fill) {
      denied.add(x.event.name);
      add('warning', 'mechanic_absent_but_sent', x.event.name, say('absent_but_sent', { event: fill.appEvent, id: x.event.mechanic! }));
    }
    if (x.unfollowed && fill) {
      denied.add(x.event.name);
      add('warning', 'mechanic_unfollowed_but_sent', x.event.name, say('unfollowed_but_sent', { event: fill.appEvent, id: x.event.mechanic! }));
    }
  }

  for (const fill of mapping.fills.values()) if (!denied.has(fill.area)) findings.push(...propertyFindings(fill, plan));

  if (plan) {
    // An own event the legacy list keeps still answers a question, or has no reason to be sent.
    const own = named.filter(isOwnEvent);
    for (const e of own) {
      if (!plan.app_events?.[e.name]) {
        add('warning', 'app_event_undocumented', e.name, say('app_event_undocumented', { event: e.name }));
      }
    }
    const sent = new Set(named.map((e) => e.name));
    for (const name of Object.keys(plan.app_events ?? {})) {
      if (!sent.has(name)) add('warning', 'app_event_not_sent', name, say('app_event_not_sent', { event: name }));
    }
  }
  return findings;
}
