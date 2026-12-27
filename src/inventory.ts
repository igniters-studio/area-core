/**
 * The deterministic part of an inventory, written by `scan --inventory`: the stack, the events of
 * the catalog with their status, the screens, the SDK imports, and the mechanics the plan declares
 * or a call proves. What needs reading the code (surfaces, semantics, Foundations) stays empty or null, for the
 * area-audit skill to fill, and so does the model of the agent that fills it (`agent.model`).
 */
import type { NamedEvent } from './check-names.ts';
import { tryGit } from './git.ts';
import type { Mapping } from './mapping.ts';
import { mechanicStates } from './mvt.ts';
import type { Project } from './project.ts';
import { AREA_VERSION } from './registry.ts';
import { appNameOf } from './scan.ts';
import type { ScanResult } from './scan.ts';
import { SCHEMA_VERSION } from './schemas.ts';
import type { Inventory } from './types.ts';
import { VERSION } from './version.ts';

function repositoryOf(root: string): string | undefined {
  const url = tryGit(root, ['remote', 'get-url', 'origin'])?.trim();
  const match = url?.match(/[:/]([^/:]+\/[^/]+?)(\.git)?$/);
  return match?.[1];
}

export function inventorySkeleton(project: Project, named: readonly NamedEvent[], mapping: Mapping, scanned: ScanResult, now = new Date()): Inventory {
  const { root, plan, context, catalog } = project;
  const commit = tryGit(root, ['rev-parse', '--short=12', 'HEAD'])?.trim() || 'uncommitted';
  const branch = tryGit(root, ['branch', '--show-current'])?.trim();
  const repository = repositoryOf(root);
  const params = new Map((catalog?.events ?? []).map((e) => [e.name, e.params]));
  const screenFill = mapping.fills.get('screen_viewed');
  const emitted = screenFill?.params.get('screen_name')?.values ?? [];

  return {
    version: SCHEMA_VERSION,
    generated_at: now.toISOString(),
    tool: { name: 'area-core', version: VERSION },
    area_version: AREA_VERSION,
    ...(plan ? { aha_version: plan.aha_moment.aha_version } : {}),
    // The agent that completes the inventory names its model here: the score it gives is indicative.
    agent: { model: null },
    app: {
      ...((context?.app.name ?? appNameOf(root)) ? { name: (context?.app.name ?? appNameOf(root))! } : {}),
      ...(repository ? { repository } : {}),
      ...(branch ? { branch } : {}),
      commit,
      stack: scanned.stack,
    },
    // Neither an event in the catalog nor its absence is an observation: null, never a guess written as a fact.
    mechanics: mechanicStates(mapping, plan, undefined, scanned.mechanics).map((s) => ({
      id: s.id,
      present: s.source === 'inferred' ? null : s.present,
      evidence: [...(s.evidence ?? [])],
      ...(s.source === 'inferred' ? { note: s.present ? 'its events are in the catalog, not yet checked as sent' : 'not declared in the plan, no event in the catalog, no call the scan knows' } : {}),
    })),
    // An extracted catalog says where each event is sent from, and which ones no code reaches.
    events: named.map((e) => ({
      name: e.name,
      status: e.status,
      fills: e.fills,
      defined_at: catalog?.extraction?.sources?.[e.name] ?? [],
      sent: catalog?.extraction?.unreferenced?.includes(e.name) ? false : null,
      properties: (params.get(e.name) ?? []).map((p) => p.name),
      surfaces: [],
    })),
    screens: { declared: [...new Set(scanned.screens.map((s) => s.route))], emitted: [...new Set(emitted)] },
    sdk_imports: scanned.sdkImports,
    foundations: {
      identity: { accounts: null, identifies_from_auth: null, links_previous_id: null, uses_email: null, resets: [] },
      common_properties: null,
      consent: { gate: { present: null }, bypasses: [] },
      test_data: { environment_property: null, separate_projects: null, detected_at_runtime: null, is_internal: null },
    },
    divergences: [],
  };
}
