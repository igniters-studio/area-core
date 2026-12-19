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

/** Groups the findings of the object_verb rule, the one whose message repeats the vocabulary. */
export function groupFindings(findings: readonly Finding[]): FindingGroup[] {
  const same = (f: Finding) => f.check === 'names' && f.code === 'object_verb' && f.severity === 'error';
  const names = findings.filter(same).map((f) => f.subject ?? f.message);
  if (names.length < 2) return [...findings];
  const first = findings.findIndex(same);
  return findings.flatMap((f, i): FindingGroup[] => {
    if (!same(f)) return [f];
    return i === first ? [{ severity: f.severity, check: f.check, code: f.code, message: say('name_grammar_group', { count: names.length, verbs: VERBS }), names }] : [];
  });
}
