import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkNames } from '../src/check-names.ts';
import { mapCatalog } from '../src/mapping.ts';
import { loadProject } from '../src/project.ts';
import type { Catalog } from '../src/types.ts';

export const RUNLOG = fileURLToPath(new URL('./fixtures/runlog/', import.meta.url));
export const ROOT = fileURLToPath(new URL('../', import.meta.url));

export function runlog() {
  const project = loadProject(RUNLOG);
  const catalog = project.catalog!;
  const named = checkNames(catalog, project.legacy);
  const mapping = mapCatalog(catalog, project.legacy);
  return { project, catalog, named, mapping };
}

export function catalogOf(...events: Catalog['events']): Catalog {
  return { version: 1, events };
}

/** A fresh git repository in a temporary folder. */
export function tempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'area-core-'));
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  return dir;
}

export function git(cwd: string, args: string[], env: Record<string, string> = {}): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Commits everything at a given date (committer and author). */
export function commitAt(cwd: string, date: string, message: string) {
  git(cwd, ['add', '-A']);
  git(cwd, ['commit', '-q', '-m', message], { GIT_COMMITTER_DATE: `${date}T12:00:00Z`, GIT_AUTHOR_DATE: `${date}T12:00:00Z` });
}
