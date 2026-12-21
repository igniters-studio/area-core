/**
 * `area-core mcp`: a read-only MCP server over stdio. It serves the AREA registry pinned in this
 * version of area-core and its naming check: no file, no network, nothing written. The reasoning
 * (which mechanics a feature has, what to name its events) stays with the agent. It also says which
 * models area-core recommends for each task, and warns an agent whose model is not among them,
 * without refusing anything.
 *
 * The protocol is small enough to speak directly (JSON-RPC 2.0, one message per line), which keeps
 * the server free of dependencies.
 */
import { createInterface } from 'node:readline';

import { MODEL_TASKS, modelStatus, recommendedModels } from './models.ts';
import type { ModelTask } from './models.ts';
import { checkEventName, checkPropertyName } from './naming.ts';
import type { PropertyScope } from './naming.ts';
import {
  AREA_VERSION,
  areaEvent,
  areaEvents,
  areaKpis,
  areaMechanic,
  areaMechanics,
  areaProperty,
  coreEvents,
  eventProperties,
  pillarOf,
  registry,
} from './registry.ts';
import type { AreaEvent } from './registry.ts';
import { VERSION } from './version.ts';

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

interface Tool {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly run: (args: Record<string, unknown>) => unknown;
}

function describeEvent(e: AreaEvent) {
  return {
    name: e.name,
    layer: e.layer,
    ...(pillarOf(e) ? { pillar: pillarOf(e) } : {}),
    ...(e.mechanic ? { mechanic: e.mechanic } : {}),
    ...(e.role ? { role: true } : {}),
    when: e.when,
    ...(e.condition ? { condition: e.condition } : {}),
    properties: eventProperties(e).map(({ name, required }) => {
      const p = areaProperty(name)!;
      return { name, required, type: p.type, ...(p.values ? { values: p.values } : {}), ...(p.range ? { range: p.range } : {}) };
    }),
    kpis: areaKpis.filter((k) => k.inputs.includes(e.name)).map((k) => k.id),
    ...(e.notes ? { notes: e.notes } : {}),
  };
}

const SECTIONS = ['overview', 'pillars', 'mechanics', 'events', 'properties', 'kpis'] as const;

function framework(section: string) {
  switch (section) {
    case 'pillars':
      return registry.pillars.pillars;
    case 'mechanics':
      return areaMechanics.map((m) => ({ ...m, events: areaEvents.filter((e) => e.mechanic === m.id).map((e) => e.name) }));
    case 'events':
      return areaEvents.map(describeEvent);
    case 'properties':
      return registry.properties.properties;
    case 'kpis':
      return { definitions: registry.kpis.definitions, kpis: areaKpis };
    default:
      return {
        area_version: AREA_VERSION,
        rule: 'Every event exists because a KPI needs it. Minimum Viable Tracking has three layers: the Foundations, the core events every app sends, and the events of the mechanics the app has.',
        pillars: registry.pillars.pillars.map((p) => ({ id: p.id, name: p.name, question: p.question, reference_kpi: p.reference_kpi })),
        core_events: coreEvents.map((e) => e.name),
        mechanics: areaMechanics.map((m) => ({ id: m.id, name: m.name, ...(m.layer ? { layer: m.layer } : { pillar: m.pillar }), description: m.description })),
        sections: SECTIONS,
      };
  }
}

/** The models area-core recommends, said in the server's instructions. */
function modelAdvice(): string {
  const lines = MODEL_TASKS.map((task) => `${task}: ${recommendedModels(task).join(', ') || 'none yet'}`);
  const none = MODEL_TASKS.every((task) => !recommendedModels(task).length);
  return `Models validated by area-core's evals, per task (${lines.join('; ')}).${none ? ' None is validated until the evals of the skills are in place: use the most capable model you have.' : ''} Call check_model with your model id before planning, auditing or fixing, and tell the developer what it says. It never blocks.`;
}

const TOOLS: Tool[] = [
  {
    name: 'get_framework',
    title: 'Read the AREA Framework',
    description:
      'The AREA Framework pinned in this server: its four pillars with their question and reference KPI, the core events, the mechanics and their events, the properties with their closed lists, and the KPIs with their inputs and verdict rules. Start with the overview, then read a section.',
    inputSchema: {
      type: 'object',
      properties: { section: { type: 'string', enum: [...SECTIONS], description: 'Default: overview.' } },
      additionalProperties: false,
    },
    run: (args) => framework(String(args.section ?? 'overview')),
  },
  {
    name: 'get_naming_rules',
    title: 'Read the AREA naming rules',
    description:
      'How AREA names events and properties: the object_verb grammar and its closed vocabulary of verbs, patterns and lengths, reserved names and prefixes of the analytics tools, the property rules, and how an app keeps the events it already sent (the legacy list).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: () => {
      const n = registry.naming;
      return { area_version: AREA_VERSION, events: n.events, properties: n.properties, reserved: n.reserved, legacy_events: n.legacy_events };
    },
  },
  {
    name: 'check_name',
    title: 'Check an event or property name',
    description:
      'Checks a name against the AREA naming rules. For an event: pattern, length, object_verb grammar with a verb of the vocabulary, reserved names. For a property: pattern, length for its scope, reserved names, and the is_/has_ prefix of a boolean. Says whether AREA already defines the name.',
    inputSchema: {
      type: 'object',
      required: ['name', 'kind'],
      properties: {
        name: { type: 'string' },
        kind: { type: 'string', enum: ['event', 'property'] },
        scope: { type: 'string', enum: ['event', 'user'], description: 'For a property. Default: event.' },
        type: { type: 'string', enum: ['string', 'boolean', 'integer', 'number'], description: 'For a property, to check the boolean prefix.' },
      },
      additionalProperties: false,
    },
    run: (args) => {
      const name = String(args.name ?? '');
      if (args.kind === 'property') {
        const defined = areaProperty(name);
        const issues = defined ? [] : checkPropertyName(name, (args.scope as PropertyScope) ?? 'event', args.type as string | undefined);
        return { name, kind: 'property', defined_by_area: Boolean(defined), complies: issues.length === 0, issues };
      }
      const defined = areaEvent(name);
      const issues = defined ? [] : checkEventName(name);
      return { name, kind: 'event', defined_by_area: Boolean(defined), complies: issues.length === 0, issues };
    },
  },
  {
    name: 'candidate_events',
    title: 'Events a feature needs, from its mechanics',
    description:
      'Given the AREA mechanics a feature or an app has (onboarding, permissions, notifications, referral…), returns the events they make required, with their properties, closed lists, conditions and the KPIs they serve; the core events are included unless asked otherwise. Deciding which mechanics are present is the agent’s job: read get_framework first.',
    inputSchema: {
      type: 'object',
      required: ['mechanics'],
      properties: {
        mechanics: { type: 'array', items: { type: 'string' } },
        include_core: { type: 'boolean', description: 'Default: true.' },
      },
      additionalProperties: false,
    },
    run: (args) => {
      const ids = Array.isArray(args.mechanics) ? args.mechanics.map(String) : [];
      const unknown = ids.filter((id) => !areaMechanic(id));
      const events = [...(args.include_core === false ? [] : coreEvents), ...areaEvents.filter((e) => e.mechanic && ids.includes(e.mechanic))];
      const names = new Set(events.map((e) => e.name));
      const kpis = areaKpis.filter((k) => k.inputs.every((i) => names.has(i)) && (!k.requires_mechanics || k.requires_mechanics.any_of.some((m) => ids.includes(m))));
      return {
        area_version: AREA_VERSION,
        events: events.map(describeEvent),
        kpis_served: kpis.map((k) => ({ id: k.id, pillar: k.pillar, reference: k.reference === true })),
        ...(unknown.length ? { unknown_mechanics: unknown, known_mechanics: areaMechanics.map((m) => m.id) } : {}),
      };
    },
  },
  {
    name: 'get_entry',
    title: 'Read one AREA entry',
    description: 'One entry of the AREA registry, in full: an event, a property, a KPI, a mechanic or a pillar, by its id.',
    inputSchema: {
      type: 'object',
      required: ['kind', 'id'],
      properties: { kind: { type: 'string', enum: ['event', 'property', 'kpi', 'mechanic', 'pillar'] }, id: { type: 'string' } },
      additionalProperties: false,
    },
    run: (args) => {
      const id = String(args.id ?? '');
      const entry =
        args.kind === 'event'
          ? areaEvent(id) && describeEvent(areaEvent(id)!)
          : args.kind === 'property'
            ? areaProperty(id)
            : args.kind === 'kpi'
              ? areaKpis.find((k) => k.id === id)
              : args.kind === 'mechanic'
                ? areaMechanic(id)
                : registry.pillars.pillars.find((p) => p.id === id);
      if (!entry) throw new Error(`AREA ${AREA_VERSION} has no ${String(args.kind)} "${id}"`);
      return entry;
    },
  },
  {
    name: 'check_model',
    title: 'Check the agent’s model',
    description:
      'Whether a model is among those area-core validated, by the evals of its skills, for a task: writing the tracking plan (plan), auditing (audit), fixing (fix). Returns the models recommended for each task and a message to tell the developer. It guides and never blocks: a skill runs the same with any model. A score that starts from an audit is indicative whatever the model.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Your model id, as you name it (for example the id your API takes). Leave it out if you cannot tell.' },
        task: { type: 'string', enum: [...MODEL_TASKS], description: 'Default: all three.' },
      },
      additionalProperties: false,
    },
    run: (args) => {
      const model = typeof args.model === 'string' ? args.model : undefined;
      if (args.task !== undefined && !(MODEL_TASKS as readonly unknown[]).includes(args.task)) throw new Error(`unknown task "${String(args.task)}": ${MODEL_TASKS.join(', ')}`);
      const tasks = args.task ? [args.task as ModelTask] : [...MODEL_TASKS];
      return { model: model?.trim() || null, tasks: tasks.map((task) => modelStatus(model, task)) };
    },
  },
];

type Json = Record<string, unknown>;

/** Handles one JSON-RPC message; returns the response, or undefined for a notification. */
export function handle(message: Json): Json | undefined {
  const id = message.id as string | number | null | undefined;
  const isRequest = id !== undefined && id !== null;
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id, result });
  const fail = (code: number, text: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: text } });
  const params = (message.params ?? {}) as Json;

  switch (message.method) {
    case 'initialize': {
      const asked = String(params.protocolVersion ?? '');
      return reply({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'area-core', title: 'AREA Framework', version: VERSION },
        instructions: `Read-only access to the AREA Framework ${AREA_VERSION}, the tracking framework for mobile apps: pillars, mechanics, events, properties, KPIs and naming rules. Use get_framework first, candidate_events to plan a feature's tracking, check_name before naming an event. ${modelAdvice()}`,
      });
    }
    case 'ping':
      return isRequest ? reply({}) : undefined;
    case 'tools/list':
      return reply({
        tools: TOOLS.map(({ name, title, description, inputSchema }) => ({
          name,
          title,
          description,
          inputSchema,
          annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        })),
      });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return fail(-32602, `unknown tool: ${String(params.name)}`);
      try {
        const result = tool.run((params.arguments ?? {}) as Record<string, unknown>);
        return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], isError: false });
      } catch (error) {
        return reply({ content: [{ type: 'text', text: (error as Error).message }], isError: true });
      }
    }
    default:
      return isRequest ? fail(-32601, `method not found: ${String(message.method)}`) : undefined;
  }
}

export function serve(input: NodeJS.ReadableStream = process.stdin, output: NodeJS.WritableStream = process.stdout): Promise<void> {
  const lines = createInterface({ input, crlfDelay: Infinity });
  const send = (response: Json) => output.write(`${JSON.stringify(response)}\n`);
  lines.on('line', (line) => {
    if (!line.trim()) return;
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
      return;
    }
    const batch = Array.isArray(message) ? message : [message];
    for (const m of batch) {
      const response = typeof m === 'object' && m !== null ? handle(m as Json) : { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } };
      if (response) send(response);
    }
  });
  return new Promise((resolve) => lines.on('close', () => resolve()));
}
