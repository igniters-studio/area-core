/**
 * One area-core per app: the command line that runs, the area-core plugin installed for the app,
 * and the exact devDependency of its package.json move apart on their own (Renovate bumps the
 * dependency, `claude plugin update` the plugin), and the plugin's skills run the app's own
 * command line when it has one. A skill written for one version would then run another. This
 * compares them and says how to align them; it never fails a check, and it reads nothing it
 * cannot find (no plugin installed, as in CI, means nothing to compare).
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { Finding } from './types.ts';
import { VERSION } from './version.ts';

export const PACKAGE = '@igniters/area-core';
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** Claude Code's record of its installed plugins (format 2): one list of installs per `<plugin>@<marketplace>`. */
interface InstalledPlugins {
  plugins?: Record<string, { scope?: string; projectPath?: string; version?: string }[]>;
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return undefined;
  }
}

function samePath(a: string, b: string): boolean {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return false;
  }
}

/**
 * The versions of the area-core plugin installed for the app at root: installed for the user, or
 * for this project. Claude Code keeps its config in CLAUDE_CONFIG_DIR, else ~/.claude. A disabled
 * install still counts: whether it is enabled lives in settings files of several scopes, which this
 * does not read; the warning says that a disabled plugin does not matter.
 */
export function pluginVersions(root: string, env: NodeJS.ProcessEnv = process.env, home: string = homedir()): string[] {
  return [...new Set(pluginInstalls(root, env, home).map((i) => i.version))];
}

/** The installs behind pluginVersions, each with its `<plugin>@<marketplace>` id, the one `claude plugin update` takes. */
function pluginInstalls(root: string, env: NodeJS.ProcessEnv, home: string): { id: string; version: string }[] {
  const config = env.CLAUDE_CONFIG_DIR || join(home, '.claude');
  const file = join(config, 'plugins', 'installed_plugins.json');
  if (!existsSync(file)) return [];
  const installed = readJson(file) as InstalledPlugins | undefined;
  const found: { id: string; version: string }[] = [];
  for (const [id, installs] of Object.entries(installed?.plugins ?? {})) {
    if (id.split('@')[0] !== 'area-core' || !Array.isArray(installs)) continue;
    for (const install of installs) {
      if (typeof install?.version !== 'string' || !SEMVER.test(install.version)) continue;
      const applies = install.scope === 'user' || (typeof install.projectPath === 'string' && samePath(install.projectPath, root));
      if (applies) found.push({ id, version: install.version });
    }
  }
  return found;
}

/** The exact version of area-core the app's package.json declares; undefined for none, or for a range. */
export function declaredVersion(root: string): string | undefined {
  const pkg = readJson(join(root, 'package.json')) as Record<string, Record<string, string> | undefined> | undefined;
  const spec = pkg?.devDependencies?.[PACKAGE] ?? pkg?.dependencies?.[PACKAGE];
  const exact = spec?.replace(/^=/, '');
  return exact && SEMVER.test(exact) ? exact : undefined;
}

/** A warning when the command line, the plugin and the devDependency do not name one version. */
export function alignmentFindings(root: string, env: NodeJS.ProcessEnv = process.env, home: string = homedir()): Finding[] {
  const plugins = pluginVersions(root, env, home);
  const declared = declaredVersion(root);
  const all = new Set([VERSION, ...plugins, ...(declared ? [declared] : [])]);
  if (all.size === 1) return [];
  const parts = [
    `this command line is ${VERSION}`,
    ...plugins.map((v) => `the area-core plugin is ${v}`),
    ...(declared ? [`package.json pins ${PACKAGE} ${declared}`] : []),
  ];
  const plugin = plugins[0];
  const id = pluginInstalls(root, env, home).find((i) => i.version === plugin)?.id;
  // `claude plugin update` installs the latest version, never a chosen one: the devDependency follows the plugin.
  const fix = plugin
    ? `either pin the devDependency on the plugin's version (${PACKAGE}@${plugin}), or update the plugin (claude plugin update ${id}) then pin the devDependency on the version it installs. A plugin disabled in Claude Code runs no skill: its version then does not matter`
    : `run the version the app pins`;
  return [
    {
      severity: 'warning',
      check: 'version',
      code: 'versions_differ',
      subject: PACKAGE,
      message: `area-core versions differ for this app: ${parts.join(', ')}. The plugin's skills follow their own version and run the app's command line: align them, ${fix}.`,
    },
  ];
}
