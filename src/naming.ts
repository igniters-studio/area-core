/**
 * Naming rules of AREA (`naming.yaml`): pattern, lengths, the object_verb grammar and its closed
 * vocabulary of verbs, reserved names and prefixes, and the property rules a name alone can show.
 */
import { registry } from './registry.ts';

export interface NameIssue {
  /** Stable code of the broken rule. */
  readonly rule: string;
  readonly message: string;
}

const naming = registry.naming;
const verbs = Object.keys(naming.events.verbs);

function reservedIssue(name: string, reserved: { readonly prefixes: readonly string[]; readonly names: readonly string[] }) {
  if (reserved.names.includes(name)) return { rule: 'reserved_name', message: `"${name}" is reserved by the analytics tools` };
  const prefix = reserved.prefixes.find((p) => name.startsWith(p));
  if (prefix) return { rule: 'reserved_prefix', message: `"${name}" starts with the reserved prefix "${prefix}"` };
  return undefined;
}

/** Checks an event name against the naming rules. An empty list means the name complies. */
export function checkEventName(name: string): NameIssue[] {
  const issues: NameIssue[] = [];
  const rules = naming.events;
  if (!new RegExp(rules.pattern).test(name)) {
    issues.push({ rule: 'pattern', message: `"${name}" does not match ${rules.pattern} (lowercase snake_case)` });
  }
  if (name.length > rules.max_length) {
    issues.push({ rule: 'max_length', message: `"${name}" has ${name.length} characters, more than ${rules.max_length}` });
  }
  const reserved = reservedIssue(name, naming.reserved.event_names);
  if (reserved) issues.push(reserved);
  const parts = name.split('_').filter(Boolean);
  const verb = parts.at(-1) ?? '';
  if (parts.length < 2 || !verbs.includes(verb)) {
    issues.push({
      rule: 'object_verb',
      message: `"${name}" does not end with an object then a verb of the vocabulary (${verbs.join(', ')})`,
    });
  }
  return issues;
}

export type PropertyScope = 'event' | 'user';

/** Checks a property name, and its type when known (a boolean must start with is_ or has_). */
export function checkPropertyName(name: string, scope: PropertyScope = 'event', type?: string): NameIssue[] {
  const issues: NameIssue[] = [];
  const rules = naming.properties;
  if (!new RegExp(rules.pattern).test(name)) {
    issues.push({ rule: 'pattern', message: `"${name}" does not match ${rules.pattern} (lowercase snake_case)` });
  }
  const max = scope === 'user' ? rules.max_length.user_property : rules.max_length.event_property;
  if (name.length > max) {
    issues.push({ rule: 'max_length', message: `"${name}" has ${name.length} characters, more than ${max} for a ${scope} property` });
  }
  const reserved = reservedIssue(name, scope === 'user' ? naming.reserved.user_properties : naming.reserved.event_properties);
  if (reserved) issues.push(reserved);
  const prefixes = rules.rules.boolean.prefix;
  if (type === 'boolean' && !prefixes.some((p) => name.startsWith(p))) {
    issues.push({ rule: 'boolean_prefix', message: `boolean "${name}" does not start with ${prefixes.join(' or ')}` });
  }
  return issues;
}

/** Checks a value of a closed list against the maximum value length. */
export function checkValue(value: string, scope: PropertyScope = 'event'): NameIssue[] {
  const max = scope === 'user' ? naming.properties.max_value_length.user_property : naming.properties.max_value_length.event_property;
  return value.length > max
    ? [{ rule: 'max_value_length', message: `value "${value}" has ${value.length} characters, more than ${max}` }]
    : [];
}

export const MAX_PROPERTIES_PER_EVENT: number = naming.properties.max_per_event;
