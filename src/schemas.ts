/**
 * The JSON Schemas of area-core's files (schemas/*.schema.json) and their validation. The schemas
 * ship with the package, next to dist/, so the same path works from src/ and from dist/.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import type { ErrorObject, ValidateFunction } from 'ajv';

import { diagnosticIssues } from './diagnostic.ts';
import type { Diagnostic } from './types.ts';

// ajv and ajv-formats are CommonJS: createRequire keeps their default export without interop flags.
const require = createRequire(import.meta.url);
const Ajv = require('ajv') as typeof import('ajv').default;
const addFormats = require('ajv-formats') as typeof import('ajv-formats').default;

export const SCHEMA_NAMES = ['catalog', 'plan', 'context', 'inventory', 'diagnostic'] as const;
export type SchemaName = (typeof SCHEMA_NAMES)[number];

/** The version of the plan, context, inventory and diagnostic schemas this package writes and reads. */
export const SCHEMA_VERSION = '0.6.0';

export const SCHEMAS_DIR = fileURLToPath(new URL('../schemas/', import.meta.url));

const validators = new Map<SchemaName, ValidateFunction>();

function validator(name: SchemaName): ValidateFunction {
  let validate = validators.get(name);
  if (!validate) {
    const ajv = new Ajv({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
    addFormats(ajv);
    validate = ajv.compile(JSON.parse(readFileSync(`${SCHEMAS_DIR}${name}.schema.json`, 'utf8')));
    validators.set(name, validate);
  }
  return validate;
}

function describe(error: ErrorObject): string {
  const where = error.instancePath || '/';
  const extra =
    error.keyword === 'additionalProperties'
      ? ` (${String((error.params as { additionalProperty?: string }).additionalProperty)})`
      : error.keyword === 'enum'
        ? ` (${((error.params as { allowedValues?: unknown[] }).allowedValues ?? []).join(', ')})`
        : '';
  return `${where} ${error.message ?? 'is invalid'}${extra}`;
}

/** Validates a parsed document against one of the schemas. An empty list means it is valid. */
export function validateAgainst(name: SchemaName, data: unknown): string[] {
  const validate = validator(name);
  if (!validate(data)) return (validate.errors ?? []).filter((e) => e.keyword !== 'if').map(describe);
  return name === 'diagnostic' ? diagnosticIssues(data as Diagnostic) : [];
}

/** The schema a file follows, from its name: plan.yaml, inventory.json, diagnostic.json… */
export function schemaForFile(path: string): SchemaName | undefined {
  const base = path.split(/[\\/]/).at(-1) ?? '';
  return SCHEMA_NAMES.find((name) => base === `${name}.json` || base === `${name}.yaml` || base === `${name}.yml` || base.endsWith(`-${name}.json`) || base.endsWith(`.${name}.json`));
}
