import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';

import { handle, serve } from '../src/mcp.ts';

type Result = { result?: any; error?: { code: number; message: string } };
const call = (name: string, args: Record<string, unknown> = {}) =>
  handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) as Result;
const json = (r: Result) => JSON.parse(r.result.content[0].text);

test('initialize: the version the client asks for when supported, the latest otherwise', () => {
  const asked = handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) as Result;
  assert.equal(asked.result.protocolVersion, '2025-06-18');
  assert.equal(asked.result.serverInfo.name, 'area-core');
  const unknown = handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }) as Result;
  assert.equal(unknown.result.protocolVersion, '2025-11-25');
});

test('tools/list: six tools, all read-only', () => {
  const tools = (handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) as Result).result.tools;
  assert.deepEqual(tools.map((t: { name: string }) => t.name), ['get_framework', 'get_naming_rules', 'check_name', 'candidate_events', 'get_entry', 'check_model']);
  for (const t of tools) assert.equal(t.annotations.readOnlyHint, true);
});

test('get_framework: the overview, then a section', () => {
  const overview = json(call('get_framework'));
  assert.equal(overview.area_version, '0.4.1');
  assert.deepEqual(overview.core_events, ['app_opened', 'aha_moment_reached', 'core_action_completed']);
  assert.equal(json(call('get_framework', { section: 'kpis' })).kpis.length > 10, true);
});

test('check_name: an event and a property', () => {
  assert.deepEqual(json(call('check_name', { name: 'run_saved', kind: 'event' })).complies, false);
  const ok = json(call('check_name', { name: 'run_completed', kind: 'event' }));
  assert.deepEqual([ok.complies, ok.defined_by_area], [true, false]);
  assert.equal(json(call('check_name', { name: 'app_opened', kind: 'event' })).defined_by_area, true);
  assert.equal(json(call('check_name', { name: 'premium', kind: 'property', type: 'boolean' })).issues[0].rule, 'boolean_prefix');
});

test('candidate_events: the core and the events of the mechanics, with the KPIs they serve', () => {
  const r = json(call('candidate_events', { mechanics: ['onboarding', 'telepathy'] }));
  assert.deepEqual(r.events.map((e: { name: string }) => e.name), [
    'app_opened',
    'aha_moment_reached',
    'core_action_completed',
    'onboarding_started',
    'onboarding_step_completed',
    'onboarding_completed',
  ]);
  assert.ok(r.kpis_served.some((k: { id: string }) => k.id === 'onboarding_completion_rate'));
  assert.deepEqual(r.unknown_mechanics, ['telepathy']);
});

test('initialize: the instructions say which models area-core validated, none yet', () => {
  const { instructions } = (handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) as Result).result;
  assert.match(instructions, /plan: none yet; audit: none yet; fix: none yet/);
  assert.match(instructions, /Call check_model with your model id/);
  assert.match(instructions, /never blocks/);
});

test('check_model: a model absent from the list gets a warning, never a refusal', () => {
  const r = call('check_model', { model: 'unlisted-model-7', task: 'audit' });
  assert.equal(r.result.isError, false);
  const { model, tasks } = json(r);
  assert.equal(model, 'unlisted-model-7');
  assert.deepEqual(tasks.map((t: { task: string; validated: boolean; recommended: string[] }) => [t.task, t.validated, t.recommended]), [['audit', false, []]]);
  assert.match(tasks[0].message, /unlisted-model-7 is not validated either/);
  assert.equal(json(call('check_model')).tasks.length, 3, 'every task by default');
  assert.equal(call('check_model', { task: 'deploy' }).result.isError, true);
});

test('get_entry, and errors', () => {
  assert.equal(json(call('get_entry', { kind: 'kpi', id: 'core_retention' })).pillar, 'retention');
  assert.equal(call('get_entry', { kind: 'event', id: 'nothing' }).result.isError, true);
  assert.equal(call('no_such_tool').error?.code, -32602);
  assert.equal((handle({ jsonrpc: '2.0', id: 3, method: 'resources/list' }) as Result).error?.code, -32601);
  assert.equal(handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), undefined);
});

test('serve: one JSON message per line, a parse error answered', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const done = serve(input, output);
  input.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
  input.write('not json\n');
  input.end();
  await done;
  const lines = output.read().toString().trim().split('\n').map((l: string) => JSON.parse(l));
  assert.deepEqual(lines, [
    { jsonrpc: '2.0', id: 1, result: {} },
    { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } },
  ]);
});
