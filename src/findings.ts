/**
 * Findings as a person reads them: many names that break the same rule make one entry, with the
 * rule said once. `--json` and the diagnostic keep one finding per name.
 */
import { say } from './messages.ts';
import { VERBS } from './naming.ts';
import type { Finding } from './types.ts';

export interface FindingGroup extends Pick<Finding, 'severity' | 'check' | 'code' | 'message'> {
  /** The names the message speaks of, when it groups several findings. */
  readonly names?: string[];
}

/** The rules one app often breaks many times, each with the message that says it once. */
const GROUPED: Record<string, (count: number) => string> = {
  'error names object_verb': (count) => say('name_grammar_group', { count, verbs: VERBS }),
  'warning plan app_event_undocumented': (count) => say('app_event_undocumented_group', { count }),
};

/** Groups the findings of each of those rules at the place of its first one. */
export function groupFindings(findings: readonly Finding[]): FindingGroup[] {
  const rule = (f: Finding) => `${f.severity} ${f.check} ${f.code}`;
  const byRule = new Map<string, Finding[]>();
  for (const f of findings) if (GROUPED[rule(f)]) byRule.set(rule(f), [...(byRule.get(rule(f)) ?? []), f]);
  return findings.flatMap((f): FindingGroup[] => {
    const same = byRule.get(rule(f)) ?? [];
    if (same.length < 2) return [f];
    if (same[0] !== f) return [];
    return [{ severity: f.severity, check: f.check, code: f.code, message: GROUPED[rule(f)]!(same.length), names: same.map((x) => x.subject ?? x.message) }];
  });
}
