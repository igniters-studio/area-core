/**
 * The files of an app's repo that area-core reads: the tracking plan, the context and the legacy
 * list under .area/, and the event catalog the code generates. Each file is validated as it is
 * read; a broken file becomes a finding, never a crash.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { LEGACY_FILE, validateLegacy } from 'area-framework';
import type { LegacyList } from 'area-framework';
import { parse } from 'yaml';

import { say } from './messages.ts';
import { registry } from './registry.ts';
import { validateAgainst } from './schemas.ts';
import type { SchemaName } from './schemas.ts';
import type { AppContext, Catalog, Finding, Plan } from './types.ts';

export const AREA_DIR = '.area';
export const PLAN_FILE = `${AREA_DIR}/plan.yaml`;
export const CONTEXT_FILE = `${AREA_DIR}/context.yaml`;
export const DEFAULT_CATALOG = `${AREA_DIR}/catalog.json`;
export const INVENTORY_FILE = `${AREA_DIR}/audit/inventory.json`;
export const DIAGNOSTIC_FILE = `${AREA_DIR}/audit/diagnostic.json`;
/** The legacy list the audit proposes, before the owner validates it into LEGACY_FILE. */
export const LEGACY_DRAFT_FILE = `${AREA_DIR}/legacy.draft.yaml`;
export { LEGACY_FILE };

export interface Project {
  readonly root: string;
  readonly plan?: Plan;
  readonly context?: AppContext;
  readonly legacy?: LegacyList;
  /**
   * The legacy list the score projects: the one passed with --legacy, else the audit's draft while
   * the app has no validated list. undefined when there is none, or when it is invalid.
   */
  readonly projected?: { readonly path: string; readonly legacy: LegacyList };
  readonly catalog?: Catalog;
  /** The catalog's path from the root, found or not. */
  readonly catalogPath: string;
  /** Problems met while reading the files. */
  readonly findings: Finding[];
}

/** Reads a YAML or JSON file. undefined when it does not exist. */
export function readDocument(path: string): { data?: unknown; error?: string } {
  if (!existsSync(path)) return {};
  try {
    const text = readFileSync(path, 'utf8');
    return { data: path.endsWith('.json') ? JSON.parse(text) : parse(text) };
  } catch (error) {
    return { error: `cannot be parsed: ${(error as Error).message.split('\n')[0]}` };
  }
}

function load<T>(root: string, file: string, schema: SchemaName, findings: Finding[]): T | undefined {
  const { data, error } = readDocument(join(root, file));
  if (error) {
    findings.push({ severity: 'error', check: 'plan', code: 'unreadable_file', subject: file, message: `${file} ${error}` });
    return undefined;
  }
  if (data === undefined) return undefined;
  const errors = validateAgainst(schema, data);
  for (const message of errors) {
    findings.push({ severity: 'error', check: 'plan', code: 'invalid_file', subject: file, message: `${file}: ${message}` });
  }
  return errors.length === 0 ? (data as T) : undefined;
}

export interface LoadOptions {
  /** The event catalog, from the root or absolute. Default: the plan's `catalog`, else .area/catalog.json. */
  readonly catalog?: string;
  /** A legacy list to project the score with, from the root or absolute. Default: LEGACY_DRAFT_FILE, when LEGACY_FILE does not exist. */
  readonly legacy?: string;
}

/** Reads a legacy list with AREA's own validator: the format belongs to AREA, area-core does not re-implement it. */
function loadLegacy(root: string, file: string, findings: Finding[], code: string, severity: Finding['severity'] = 'error'): LegacyList | undefined {
  const doc = readDocument(resolve(root, file));
  if (doc.error) {
    findings.push({ severity, check: 'legacy', code: 'unreadable_file', subject: file, message: `${file} ${doc.error}` });
    return undefined;
  }
  if (doc.data === undefined) return undefined;
  const result = validateLegacy(doc.data, registry);
  for (const message of result.errors) findings.push({ severity, check: 'legacy', code, subject: file, message: `${file}: ${message}` });
  for (const message of result.warnings) findings.push({ severity: 'warning', check: 'legacy', code: 'legacy_list_warning', subject: file, message: `${file}: ${message}` });
  return result.errors.length === 0 ? (doc.data as LegacyList) : undefined;
}

export function loadProject(root: string, options: LoadOptions = {}): Project {
  const findings: Finding[] = [];
  const plan = load<Plan>(root, PLAN_FILE, 'plan', findings);
  const context = load<AppContext>(root, CONTEXT_FILE, 'context', findings);

  const legacy = loadLegacy(root, LEGACY_FILE, findings, 'invalid_legacy_list');

  let projected: Project['projected'];
  const projectedFile = options.legacy ?? (legacy || existsSync(join(root, LEGACY_FILE)) ? undefined : LEGACY_DRAFT_FILE);
  if (projectedFile) {
    const path = relative(root, resolve(root, projectedFile)) || projectedFile;
    if (options.legacy && !existsSync(resolve(root, projectedFile))) {
      findings.push({ severity: 'error', check: 'legacy', code: 'unreadable_file', subject: path, message: say('not_found', { file: path }) });
    }
    // A draft is a proposal, not yet the app's: a broken one warns, and the score has no projection.
    const list = loadLegacy(root, path, findings, 'invalid_legacy_draft', options.legacy ? 'error' : 'warning');
    if (list) projected = { path, legacy: list };
  }

  const requested = options.catalog ?? plan?.catalog ?? DEFAULT_CATALOG;
  const catalogPath = relative(root, resolve(root, requested)) || requested;
  const catalog = load<Catalog>(root, catalogPath, 'catalog', findings);

  return { root, plan, context, legacy, projected, catalog, catalogPath, findings };
}
