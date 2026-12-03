/**
 * `check plan`: the catalog against the tracking plan and the registry. Every expected event is
 * sent; every event AREA defines carries its required properties, with the right types and values
 * inside AREA's closed lists; the app's own closed lists and events are written in the plan.
 */
import { AREA_VERSION, areaEvent, areaMechanic, areaProperty, closedValues, eventProperties } from './registry.ts';
import type { NamedEvent } from './check-names.ts';
import type { Fill, Mapping } from './mapping.ts';
import { expectations, mechanicStates } from './mvt.ts';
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
  const label = fill.status === 'legacy' ? `${fill.appEvent} (legacy, fills ${fill.area})` : fill.area;
  const add = (severity: Finding['severity'], code: string, property: string, message: string) =>
    findings.push({ severity, check: 'plan', code, subject: `${fill.appEvent}.${property}`, message: `${label}: ${message}` });

  for (const { name, required } of eventProperties(area)) {
    const param = fill.params.get(name);
    if (!param) {
      if (required) add('error', 'required_property_missing', name, `required property ${name} is missing`);
      continue;
    }
    const sent = param.appName === name ? name : `${param.appName} (as ${name})`;
    if (required && !param.required) add('warning', 'property_optional_in_code', name, `${sent} is required by AREA but optional in the code`);
    const property = areaProperty(name)!;
    if (!TYPE_OF[property.type]?.includes(param.type)) {
      add('error', 'property_type', name, `${sent} is a ${param.type}, AREA defines a ${property.type}`);
    }
    const values = closedValues(property);
    if (values) {
      if (!param.values) add('warning', 'closed_list_open_in_code', name, `${sent} accepts any value; AREA closes it to ${values.join(', ')}`);
      for (const value of param.values ?? []) {
        if (!values.includes(value)) {
          add('error', 'value_outside_closed_list', name, `${sent} sends "${value}", outside AREA's list (${values.join(', ')})`);
        }
      }
    } else if (isAppList(name)) {
      const list = planList(plan, name);
      if (plan && !list) add('warning', 'closed_list_undocumented', name, `the plan writes no closed list for ${name}`);
      if (list && !param.values) add('warning', 'closed_list_open_in_code', name, `${sent} accepts any value; the plan closes it to ${list.join(', ')}`);
      if (list && param.values) {
        const extra = param.values.filter((v) => !list.includes(v));
        const absent = list.filter((v) => !param.values!.includes(v));
        if (extra.length || absent.length) {
          const parts = [extra.length ? `in the code only: ${extra.join(', ')}` : '', absent.length ? `in the plan only: ${absent.join(', ')}` : ''].filter(Boolean);
          add('warning', 'closed_list_differs', name, `${sent} differs from the plan's list (${parts.join('; ')})`);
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
    add('warning', 'no_plan', '.area/plan.yaml', 'no tracking plan (.area/plan.yaml): the core action and the aha moment are unknown, and mechanics come from the audit\'s inventory or, without one, from the events the catalog defines');
  } else {
    if (plan.area_version !== AREA_VERSION) {
      add('warning', 'area_version_differs', '.area/plan.yaml', `the plan follows AREA ${plan.area_version}; area-core checks against AREA ${AREA_VERSION}`);
    }
    for (const [id, declared] of Object.entries(plan.mechanics)) {
      const mechanic = areaMechanic(id);
      if (!mechanic) {
        add('error', 'unknown_mechanic', id, `the plan declares "${id}", which is not an AREA mechanic`);
        continue;
      }
      for (const event of Object.keys(declared.skip ?? {})) {
        const e = areaEvent(event);
        if (e?.mechanic !== id || !e.condition) {
          add('error', 'invalid_skip', `${id}.${event}`, `the plan skips "${event}", which is not a conditional event of ${id}; only an event with a condition can be skipped`);
        }
      }
    }
  }

  const states = mechanicStates(mapping, plan);
  if (plan) {
    for (const state of states.filter((s) => s.source !== 'plan')) {
      add('warning', 'mechanic_undeclared', state.id, `the plan does not say whether the app has the ${state.id} mechanic${state.present ? ' (its events are sent)' : ''}`);
    }
  }

  for (const x of expectations(states)) {
    const fill = mapping.fills.get(x.event.name);
    if (x.expected && !fill) {
      const why = x.event.layer === 'core' ? 'a core event' : `required by the ${x.event.mechanic} mechanic`;
      const condition = x.event.condition ? ` (condition: ${x.event.condition} Skip it in the plan if it does not hold.)` : '';
      add('error', 'event_missing', x.event.name, `${x.event.name} is not sent: ${why}${condition}`);
    }
    if (!x.expected && fill && x.reason?.startsWith('the app has no')) {
      add('warning', 'mechanic_absent_but_sent', x.event.name, `${fill.appEvent} is sent, but ${x.reason}: one of the two is wrong`);
    }
  }

  for (const fill of mapping.fills.values()) findings.push(...propertyFindings(fill, plan));

  if (plan) {
    const own = named.filter((e) => e.status === 'app_defined' || e.status === 'error');
    for (const e of own) {
      if (!plan.app_events?.[e.name]) {
        add('warning', 'app_event_undocumented', e.name, `${e.name} is the app's own event, and the plan writes no question it answers`);
      }
    }
    const sent = new Set(named.map((e) => e.name));
    for (const name of Object.keys(plan.app_events ?? {})) {
      if (!sent.has(name)) add('warning', 'app_event_not_sent', name, `the plan lists ${name}, which the catalog does not define`);
    }
  }
  return findings;
}
