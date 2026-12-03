import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { parse } from 'yaml';

import { schemaForFile, validateAgainst } from '../src/schemas.ts';
import type { SchemaName } from '../src/schemas.ts';
import { ROOT } from './helpers.ts';

const EXAMPLES = join(ROOT, 'schemas/examples');
const read = (file: string) => {
  const text = readFileSync(join(EXAMPLES, file), 'utf8');
  return file.endsWith('.json') ? JSON.parse(text) : parse(text);
};

test('every example matches its schema', () => {
  const files = readdirSync(EXAMPLES).filter((f) => f !== 'legacy.yaml');
  assert.deepEqual(files.map((f) => schemaForFile(f)).sort(), ['catalog', 'context', 'diagnostic', 'inventory', 'plan']);
  for (const file of files) assert.deepEqual(validateAgainst(schemaForFile(file)!, read(file)), [], file);
});

// What each schema must refuse: a change to its valid example that the method forbids.
const REFUSALS: [SchemaName, string, string, (d: any) => void][] = [
  ['diagnostic', 'diagnostic.json', 'a missing pillar', (d) => delete d.score.pillars.retention],
  ['diagnostic', 'diagnostic.json', 'a pillar outside AREA', (d) => (d.score.pillars.acquisition = d.score.pillars.activation)],
  ['diagnostic', 'diagnostic.json', 'a merged score', (d) => (d.score.total = 3)],
  ['diagnostic', 'diagnostic.json', 'a gap without a reason', (d) => delete d.events.find((e: any) => e.verdict === 'missing').reason],
  ['diagnostic', 'diagnostic.json', 'a KPI verdict outside AREA', (d) => (d.kpis[0].verdict = 'good')],
  ['diagnostic', 'diagnostic.json', 'three Foundations', (d) => d.foundations.pop()],
  ['inventory', 'inventory.json', 'an unknown event status', (d) => (d.events[0].status = 'canonical')],
  ['inventory', 'inventory.json', 'a version that is not semver', (d) => (d.version = '0.1')],
  ['inventory', 'inventory.json', 'another tool', (d) => (d.tool.name = 'other-tool')],
  ['plan', 'plan.yaml', 'a plan without its core action', (d) => delete d.core_action],
  ['plan', 'plan.yaml', 'an empty skip reason', (d) => (d.mechanics.onboarding.skip.onboarding_step_completed = '')],
  ['context', 'context.yaml', 'an unknown platform', (d) => (d.app.platform = 'web')],
  ['catalog', 'catalog.json', 'a parameter without its type', (d) => delete d.events[0].params[0].type],
];

for (const [schema, file, why, change] of REFUSALS) {
  test(`${schema} refuses ${why}`, () => {
    const document = read(file);
    change(document);
    assert.notDeepEqual(validateAgainst(schema, document), []);
  });
}

test('the TypeScript types accept every example', () => {
  const TYPES: Record<string, string> = { catalog: 'Catalog', context: 'AppContext', diagnostic: 'Diagnostic', inventory: 'Inventory', plan: 'Plan' };
  const work = mkdtempSync(join(tmpdir(), 'area-core-types-'));
  try {
    const files = Object.entries(TYPES).map(([name, type]) => {
      const file = join(work, `${name}.check.ts`);
      const ext = name === 'plan' || name === 'context' ? 'yaml' : 'json';
      const example = JSON.stringify(read(`${name}.${ext}`), null, 2);
      writeFileSync(file, `import type { ${type} } from '${join(ROOT, 'src/types.ts')}';\nexport const example = ${example} satisfies ${type};\n`);
      return file;
    });
    const tsc = spawnSync(join(ROOT, 'node_modules/.bin/tsc'), ['--noEmit', '--strict', '--target', 'es2022', '--module', 'nodenext', '--moduleResolution', 'nodenext', '--allowImportingTsExtensions', '--skipLibCheck', ...files], { encoding: 'utf8', cwd: work });
    assert.equal(tsc.status, 0, tsc.stdout || tsc.stderr);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
