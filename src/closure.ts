/**
 * `check legacy-closure`: the legacy list closes on `adopted_at`, and its git history proves it.
 * The reference is the list as committed on or before `adopted_at`. Since then, its header must not
 * change, and AREA allows two additions. The old names of entries it renamed: it does not publish
 * its renames as data, so an addition is flagged for review, neither accepted nor refused. And once,
 * for a list closed before AREA 0.5.0, the own events the app already sent. An own event is never the
 * old name of an AREA entry: added to a list closed since, it is an error.
 * A missing history (a shallow clone) fails the check: it never passes silently.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LEGACY_FILE } from 'area-framework';
import type { LegacyList, LegacyProperty } from 'area-framework';
import { parse } from 'yaml';

import { tryGit } from './git.ts';
import { say } from './messages.ts';
import type { Finding } from './types.ts';

const rule = say('rename_rule');

function finding(severity: Finding['severity'], code: string, subject: string, message: string): Finding {
  return { severity, check: 'legacy_closure', code, subject, message };
}

function propertyAs(p: LegacyProperty): string {
  return typeof p === 'string' ? p : p.as;
}

function values(p: LegacyProperty): Record<string, string> {
  return typeof p === 'string' ? {} : (p.values ?? {});
}

/** Whether the list closed under an AREA that had no own events (before 0.5.0). */
function closedWithoutOwn(list: LegacyList): boolean {
  const [major = 0, minor = 0] = String(list.area_version).split('.').map(Number);
  return major === 0 && minor < 5;
}

/** The own events of a list that `before` does not have. */
function ownAdded(before: LegacyList, list: LegacyList | undefined): string[] {
  const old = before.events ?? {};
  return Object.entries(list?.events ?? {}).filter(([name, entry]) => entry?.own && !old[name]).map(([name]) => name);
}

/**
 * Compares the list as it closed with the list today. `ownBatch`: the own events of the one addition
 * AREA allows to a list closed before 0.5.0. Default: all those added.
 */
export function compareLegacy(before: LegacyList, now: LegacyList, adoptedAt: string, ownBatch: readonly string[] = ownAdded(before, now)): Finding[] {
  const findings: Finding[] = [];
  if (before.area_version !== now.area_version) {
    findings.push(finding('error', 'area_version_changed', 'area_version', say('closure_area_version', { before: before.area_version, now: now.area_version })));
  }
  if (before.adopted_at !== now.adopted_at) {
    findings.push(finding('error', 'adopted_at_changed', 'adopted_at', say('closure_adopted_at', { before: before.adopted_at, now: now.adopted_at, before2: before.adopted_at })));
  }
  const old = before.events ?? {};
  const cur = now.events ?? {};
  const batch = closedWithoutOwn(before) ? ownAdded(before, now).filter((name) => ownBatch.includes(name)) : [];
  if (batch.length) {
    findings.push(finding('review', 'own_events_added', LEGACY_FILE, say('closure_own_batch', { date: adoptedAt, events: batch.join(', ') })));
  }
  for (const [name, entry] of Object.entries(cur)) {
    const was = old[name];
    if (!was && entry?.own) {
      if (batch.includes(name)) continue;
      findings.push(
        closedWithoutOwn(before)
          ? finding('review', 'own_event_added_again', name, say('closure_own_again', { subject: name }))
          : finding('error', 'own_event_added', name, say('closure_own_closed', { subject: name, date: adoptedAt })),
      );
      continue;
    }
    if (!was) {
      findings.push(finding('review', 'event_added', name, say('closure_added', { subject: name, date: adoptedAt, rule })));
      continue;
    }
    // An empty entry: AREA's validator refuses it, there is nothing to compare.
    if (!entry) continue;
    if (was.as !== entry.as) {
      const message = entry.own
        ? say('closure_now_own', { subject: name, before: was.as ?? '', rule })
        : was.own
          ? say('closure_now_fills', { subject: name, now: entry.as, rule })
          : say('closure_target', { subject: name, now: entry.as, before: was.as, rule });
      findings.push(finding('review', 'event_target_changed', name, message));
    }
    const oldProps = was.properties ?? {};
    for (const [prop, mapped] of Object.entries(entry.properties ?? {})) {
      const previous = oldProps[prop];
      if (!previous) {
        findings.push(finding('review', 'property_added', `${name}.${prop}`, say('closure_added', { subject: `${name}.${prop}`, date: adoptedAt, rule })));
        continue;
      }
      if (propertyAs(previous) !== propertyAs(mapped)) {
        findings.push(finding('review', 'property_target_changed', `${name}.${prop}`, say('closure_target', { subject: `${name}.${prop}`, now: propertyAs(mapped), before: propertyAs(previous), rule })));
      }
      const oldValues = values(previous);
      for (const [value, as] of Object.entries(values(mapped))) {
        if (!(value in oldValues)) {
          findings.push(finding('review', 'value_added', `${name}.${prop}.${value}`, say('closure_value_added', { value, subject: `${name}.${prop}`, date: adoptedAt, rule })));
        } else if (oldValues[value] !== as) {
          findings.push(finding('review', 'value_target_changed', `${name}.${prop}.${value}`, say('closure_value_target', { value, subject: `${name}.${prop}`, now: as, before: oldValues[value]!, rule })));
        }
      }
      for (const value of Object.keys(oldValues)) {
        if (!(value in values(mapped))) {
          findings.push(finding('warning', 'value_removed', `${name}.${prop}.${value}`, say('closure_value_removed', { value, subject: `${name}.${prop}` })));
        }
      }
    }
    for (const prop of Object.keys(oldProps)) {
      if (!(prop in (entry.properties ?? {}))) {
        findings.push(finding('warning', 'property_removed', `${name}.${prop}`, say('closure_property_removed', { subject: `${name}.${prop}` })));
      }
    }
  }
  for (const name of Object.keys(old)) {
    if (!(name in cur)) {
      findings.push(finding('warning', 'event_removed', name, say('closure_event_removed', { event: name })));
    }
  }
  return findings;
}

export interface ClosureResult {
  readonly findings: Finding[];
  /** The commit the list is compared with. */
  readonly reference?: { readonly commit: string; readonly date: string };
}

/** Checks the closure of the legacy list of the app at `root`. `today` is injectable for tests. */
export function checkLegacyClosure(root: string, file: string = LEGACY_FILE, today: string = new Date().toISOString().slice(0, 10)): ClosureResult {
  if (!existsSync(join(root, file))) return { findings: [] };
  let now: LegacyList;
  try {
    now = parse(readFileSync(join(root, file), 'utf8')) as LegacyList;
  } catch (error) {
    return { findings: [finding('error', 'unreadable_file', file, say('unparsed', { file, error: (error as Error).message.split('\n')[0]! }))] };
  }

  if (tryGit(root, ['rev-parse', '--show-toplevel']) === undefined) {
    return { findings: [finding('error', 'no_history', file, say('closure_no_git', { root, file }))] };
  }
  if (tryGit(root, ['rev-parse', '--is-shallow-repository'])?.trim() === 'true') {
    return {
      findings: [finding('error', 'shallow_history', file, say('closure_shallow', { file }))],
    };
  }

  const log = (tryGit(root, ['log', '--format=%H%x09%cs', '--', file]) ?? '').trim();
  const commits = log ? log.split('\n').map((line) => { const [commit, date] = line.split('\t'); return { commit: commit!, date: date! }; }) : [];
  if (commits.length === 0) {
    const closed = typeof now.adopted_at === 'string' && now.adopted_at < today;
    return {
      findings: [
        closed
          ? finding('error', 'not_committed', file, say('closure_uncommitted', { file, date: now.adopted_at }))
          : finding('warning', 'not_committed', file, say('closure_to_commit', { file, date: now.adopted_at })),
      ],
    };
  }

  // The first committed version says when the list closed: a later edit of adopted_at cannot move it.
  const first = commits.at(-1)!;
  const firstList = parse(tryGit(root, ['show', `${first.commit}:./${file}`]) ?? '') as LegacyList;
  const adoptedAt = String(firstList?.adopted_at ?? now.adopted_at);
  if (adoptedAt >= today) return { findings: [] };

  const findings: Finding[] = [];
  let reference = commits.find((c) => c.date <= adoptedAt);
  if (!reference) {
    reference = first;
    findings.push(finding('review', 'committed_after_adoption', file, say('closure_late', { file, date: first.date, adopted: adoptedAt })));
  }
  const at = (commit: string) => parse(tryGit(root, ['show', `${commit}:./${file}`]) ?? '') as LegacyList;
  const before = at(reference.commit);
  findings.push(...compareLegacy(before, now, adoptedAt, firstOwnBatch(before, commits.slice(0, commits.indexOf(reference)).reverse(), at)));
  return { findings, reference };
}

/** The own events of the first commit that added some after the list closed; undefined when none did yet. */
function firstOwnBatch(before: LegacyList, later: readonly { readonly commit: string }[], at: (commit: string) => LegacyList): string[] | undefined {
  for (const { commit } of later) {
    let list: LegacyList;
    try {
      list = at(commit);
    } catch {
      continue; // A version that does not parse: the next one says what it became.
    }
    const added = ownAdded(before, list);
    if (added.length) return added;
  }
  return undefined;
}
