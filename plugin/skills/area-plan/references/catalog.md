# The event catalog, and a generator to suggest

`area-core check` and `area-core score` do not parse the app's code: they read the **event
catalog**, a JSON file the code generates (`.area/catalog.json` by default, or the plan's
`catalog`). Without it they stop with exit code 2.

```json
{
  "version": 1,
  "events": [
    {
      "name": "core_action_completed",
      "params": [
        { "name": "core_action_type", "type": "string", "required": true, "enum": ["sowing", "watering", "harvesting"] }
      ]
    }
  ]
}
```

- `name`: the name the app sends, legacy names included.
- `params`: each property, its `type` (`string`, `number`, `integer`, `boolean`), whether the code
  always sends it (`required`), and its closed list (`enum`) when the code closes it.
- Extra keys are allowed and ignored. Validate with `npx area-core validate .area/catalog.json`.

The catalog must say what the code sends, and stay true when the code changes: that is why it is
generated, never written by hand.

## When the app already has one

Run it, then check the effect: the file's modification time changed, and its events are the ones
found in the code at step 2 of the skill. A generator that runs without error but writes a stale
file is worse than none.

## When the app has none: suggest, do not impose

Propose a generator to the owner, with what it costs (a small script, maybe a dev dependency) and
what it brings (checks that stay true at every commit, in CI too). The app's tracking stays as it
is: the generator reads whatever single source of event definitions the app has.

If the owner declines, derive the catalog from the code (every tracking call read, counted first),
and say in the report that it is derived by hand and goes stale at the next change.

### The pattern to suggest

One definition of the events, in the adapter folder, that both types the `track()` calls and
produces the catalog. A thin adapter, whatever the analytics SDK:

```ts
// src/features/analytics/events.ts: the single source of the app's events
export const EVENTS = {
  core_action_completed: {
    core_action_type: { type: 'string', required: true, enum: ['sowing', 'watering', 'harvesting'] },
  },
  aha_moment_reached: {
    aha_version: { type: 'string', required: true },
    core_action_type: { type: 'string', required: false, enum: ['sowing', 'watering', 'harvesting'] },
  },
  garden_plan_export_completed: {},
} as const;
```

```ts
// src/features/analytics/track.ts: the only module that imports the SDK
import { EVENTS } from './events';
import { send } from './provider'; // wraps the SDK's own call

type Spec = typeof EVENTS;
type Value<P> = P extends { enum: readonly (infer V)[] }
  ? V
  : P extends { type: 'boolean' }
    ? boolean
    : P extends { type: 'number' | 'integer' }
      ? number
      : string;
type RequiredParams<E extends keyof Spec> = { [K in keyof Spec[E] as Spec[E][K] extends { required: true } ? K : never]: Value<Spec[E][K]> };
type OptionalParams<E extends keyof Spec> = { [K in keyof Spec[E] as Spec[E][K] extends { required: true } ? never : K]?: Value<Spec[E][K]> };

export function track<E extends keyof Spec>(event: E, params: RequiredParams<E> & OptionalParams<E>): void {
  send(event, params);
}
```

```ts
// scripts/area-catalog.ts: writes .area/catalog.json from the same definition
import { mkdirSync, writeFileSync } from 'node:fs';
import { EVENTS } from '../src/features/analytics/events';

type Param = { type: string; required: boolean; enum?: readonly string[] };
const spec = EVENTS as Record<string, Record<string, Param>>;

const events = Object.entries(spec).map(([name, params]) => ({
  name,
  params: Object.entries(params).map(([param, p]) => ({
    name: param,
    type: p.type,
    required: p.required,
    ...(p.enum ? { enum: [...p.enum] } : {}),
  })),
}));

mkdirSync('.area', { recursive: true });
writeFileSync('.area/catalog.json', `${JSON.stringify({ version: 1, events }, null, 2)}\n`);
```

Wire it as a package script (`"area:catalog": "tsx scripts/area-catalog.ts"`, or whatever
TypeScript runner the repo already uses), and run it before `area-core check`: by hand, in a
pre-commit hook, in CI. Commit the generated file, so that a reviewer sees the catalog change with
the code.

Variants, when the app already has its own source:

- **Typed helpers** (`trackRunSaved(props)`): keep them, and make them call `track()` above, so
  that the definition stays in one place.
- **Validation schemas** (one schema per event in a validation library): generate the catalog from
  the schemas instead of a second definition.
- **AREA's types**: `npx area-framework types --out <file>` writes the AREA event names and the
  legacy names of `.area/legacy.yaml` as TypeScript types. The definition above can be checked
  against them (`satisfies`), so that a name outside AREA and the legacy list fails the build.

Whatever the variant, the rule is the same: one definition, read by the code and by the
generator, never two lists kept in sync by hand.
