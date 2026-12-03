/**
 * `scan`: what can be read from the code without understanding it. The stack, the screens Expo
 * Router declares, analytics SDK imports outside the adapter, and screen views written by hand.
 * With `changed`, the screens this change adds interaction to without any tracking call.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

import { git, tryGit } from './git.ts';
import type { Finding, Inventory, Location } from './types.ts';

export const SDK_PACKAGES: Readonly<Record<string, Inventory['app']['stack']['analytics_providers'][number]>> = {
  '@react-native-firebase/analytics': 'firebase',
  'mixpanel-react-native': 'mixpanel',
  '@amplitude/analytics-react-native': 'amplitude',
  'posthog-react-native': 'posthog',
  '@segment/analytics-react-native': 'segment',
};

const CODE = /\.(tsx?|jsx?|mjs|cjs)$/;
const IGNORED = /(^|\/)(node_modules|ios|android|dist|build|coverage|\.expo|\.git)\//;
const TEST = /(__tests__|__mocks__|\.test\.|\.spec\.|\.stories\.)/;
const IMPORT = /(?:\bfrom\s+|\brequire\(\s*|\bimport\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm;
const MANUAL_SCREEN_VIEW = /\blogScreenView\s*\(|['"]screen_view['"]/;

/** Interaction added by a change (tested against added lines only). */
const INTERACTION =
  /(onPress\s*=|onLongPress\s*=|onSubmit(Editing)?\s*=|onValueChange\s*=|<Pressable\b|TouchableOpacity|TouchableHighlight|<Button\b|<Link\b|router\.(push|replace|navigate)\b|navigation\.(navigate|push|replace)\b)/;
/** Any tracking call already present (tested against the whole file). */
const TRACKING =
  /(analytics\.(track|screen|identify|capture|logEvent)\b|\btrack[A-Z]?\w*\s*\(|\bscreen[A-Z]\w*\s*\(|useAnalytics\b|logEvent\s*\(|\.capture\s*\(|mixpanel\.|amplitude\.|posthog\.)/;

export interface PackageInfo {
  readonly dependencies: Record<string, string>;
}

function readPackage(dir: string): PackageInfo | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    return { dependencies: { ...pkg.devDependencies, ...pkg.peerDependencies, ...pkg.dependencies } };
  } catch {
    return undefined;
  }
}

/** The app's display name: Expo's `expo.name` in app.json, else the package name. */
export function appNameOf(root: string): string | undefined {
  try {
    const name = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))?.expo?.name;
    if (typeof name === 'string' && name) return name;
  } catch {
    // no app.json, or not an Expo one
  }
  try {
    const name = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))?.name;
    return typeof name === 'string' && name ? name : undefined;
  } catch {
    return undefined;
  }
}

export function stackOf(root: string): Inventory['app']['stack'] {
  const deps = readPackage(root)?.dependencies ?? {};
  const framework = deps.expo ? 'expo' : deps['react-native'] ? 'react-native' : 'other';
  const navigation = deps['expo-router'] ? 'expo-router' : deps['@react-navigation/native'] ? 'react-navigation' : framework === 'other' ? 'other' : 'none';
  const analytics_providers = [...new Set(Object.entries(SDK_PACKAGES).filter(([p]) => deps[p]).map(([, id]) => id))];
  return { framework, navigation, analytics_providers };
}

function walk(root: string, dir = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!IGNORED.test(`${path}/`)) out.push(...walk(root, path));
    } else out.push(path);
  }
  return out;
}

/** The code files of the app, from its root: tracked and untracked, ignored files left out. */
export function codeFiles(root: string): string[] {
  const listed = tryGit(root, ['-c', 'core.quotePath=false', 'ls-files', '-z', '-co', '--exclude-standard']);
  const files = listed !== undefined ? listed.split('\0').filter(Boolean) : walk(root);
  return files.filter((f) => CODE.test(f) && !IGNORED.test(f) && !TEST.test(f) && existsSync(join(root, f))).sort();
}

/** The Expo Router folder: src/app or app. */
export function routerDir(root: string): string | undefined {
  return ['src/app', 'app'].find((d) => existsSync(join(root, d)));
}

/** A screen file's route: groups dropped, index folded (`(tabs)/settings/index.tsx` → `/settings`). */
export function routeOf(file: string, dir: string, keepGroups = false): string | undefined {
  const rel = posix.relative(dir, file).replace(/\.(tsx?|jsx?)$/, '');
  const base = rel.split('/').at(-1)!;
  if (base.startsWith('_') || base.endsWith('+api') || ['+html', '+native-intent', '+middleware'].includes(base)) return undefined;
  const parts = rel.split('/').filter((p) => (keepGroups || !/^\(.*\)$/.test(p)) && p !== 'index');
  return `/${parts.join('/')}`;
}

export interface Screen {
  readonly route: string;
  readonly file: string;
}

export function screensOf(root: string, files: readonly string[]): Screen[] {
  const dir = routerDir(root);
  if (!dir) return [];
  const screens = files
    .filter((f) => f.startsWith(`${dir}/`) && /\.(tsx?|jsx?)$/.test(f))
    .flatMap((file) => {
      const route = routeOf(file, dir);
      return route ? [{ route, file }] : [];
    });
  // Two screens on one URL (a tab's stack in each group): their groups tell them apart.
  const shared = new Set(screens.map((s) => s.route).filter((r, i, all) => all.indexOf(r) !== i));
  return screens.map((s) => (shared.has(s.route) ? { ...s, route: routeOf(s.file, dir, true)! } : s));
}

/** The adapter: where the SDK may be imported. Default: under a folder named analytics. */
export function inAdapter(file: string, adapter?: readonly string[]): boolean {
  if (adapter?.length) return adapter.some((p) => file === p || file.startsWith(p.endsWith('/') ? p : `${p}/`));
  return /(^|\/)analytics\//.test(file);
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

export interface ScanResult {
  readonly stack: Inventory['app']['stack'];
  readonly screens: Screen[];
  readonly sdkImports: { package: string; location: Location }[];
  readonly manualScreenViews: Location[];
  readonly findings: Finding[];
}

export function scan(root: string, adapter?: readonly string[]): ScanResult {
  const files = codeFiles(root);
  const sdkImports: ScanResult['sdkImports'] = [];
  const manualScreenViews: Location[] = [];
  for (const file of files) {
    if (inAdapter(file, adapter)) continue;
    const text = readFileSync(join(root, file), 'utf8');
    for (const match of text.matchAll(IMPORT)) {
      const spec = match[1]!;
      const pkg = Object.keys(SDK_PACKAGES).find((p) => spec === p || spec.startsWith(`${p}/`));
      if (pkg) sdkImports.push({ package: pkg, location: { file, line: lineOf(text, match.index!) } });
    }
    const manual = MANUAL_SCREEN_VIEW.exec(text);
    if (manual) manualScreenViews.push({ file, line: lineOf(text, manual.index) });
  }
  const findings: Finding[] = [
    ...sdkImports.map(({ package: pkg, location }) => ({
      severity: 'warning' as const,
      check: 'scan' as const,
      code: 'sdk_outside_adapter',
      subject: location.file,
      message: `${location.file}:${location.line} imports ${pkg} outside the analytics adapter: every event should go through one place`,
      location,
    })),
    ...manualScreenViews.map((location) => ({
      severity: 'warning' as const,
      check: 'scan' as const,
      code: 'manual_screen_view',
      subject: location.file,
      message: `${location.file}:${location.line} sends a screen view by hand: screen_view is reserved by the analytics tools, and AREA's screen_viewed is sent from the navigation, in one place`,
      location,
    })),
  ];
  return { stack: stackOf(root), screens: screensOf(root, files), sdkImports, manualScreenViews, findings };
}

/** Lines each file adds since HEAD (paths from the repository root). null if git fails. */
function addedLines(top: string, paths: readonly string[]): Map<string, string> | null {
  let diff: string;
  try {
    diff = git(top, ['--literal-pathspecs', '-c', 'core.quotePath=false', 'diff', 'HEAD', '--unified=0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', '--', ...paths]);
  } catch {
    return null;
  }
  const added = new Map<string, string>();
  let current: string | null = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      const raw = line.slice(4).replace(/\t$/, '');
      let target = raw;
      if (raw.startsWith('"')) {
        try {
          target = JSON.parse(raw);
        } catch {
          target = '';
        }
      }
      current = target.startsWith('b/') ? target.slice(2) : null;
      if (current) added.set(current, '');
    } else if (current && line.startsWith('+')) {
      added.set(current, added.get(current) + line.slice(1) + '\n');
    }
  }
  return added;
}

/**
 * The screens of this change (uncommitted work) that add an interaction and contain no tracking
 * call. Paths from `root`. Screens: the Expo Router folder, or a screens/ or pages/ folder, or a
 * *Screen / *Page file.
 */
export function changedScreensWithoutTracking(root: string): string[] {
  const top = tryGit(root, ['rev-parse', '--show-toplevel'])?.trim();
  if (!top) return [];
  const prefix = tryGit(root, ['rev-parse', '--show-prefix'])?.trim() ?? '';
  const status = tryGit(root, ['status', '--porcelain', '-z', '-uall', '--', '.']);
  if (status === undefined) return [];
  const entries = status.split('\0').filter(Boolean);
  const changes: { status: string; repoPath: string }[] = [];
  for (let i = 0; i < entries.length; i++) {
    const code = entries[i]!.slice(0, 2);
    changes.push({ status: code, repoPath: entries[i]!.slice(3) });
    if (/[RC]/.test(code)) i++; // a rename or a copy is followed by its original path
  }
  const dir = routerDir(root);
  const isScreen = (file: string) =>
    /\.(tsx|ts|jsx|js)$/.test(file) &&
    !TEST.test(file) &&
    (dir ? file.startsWith(`${dir}/`) && routeOf(file, dir) !== undefined : /(^|\/)(screens?|pages?)\//i.test(file) || /(Screen|Page)\.(t|j)sx?$/.test(file));

  const candidates: { file: string; repoPath: string; content: string; untracked: boolean }[] = [];
  for (const { status: code, repoPath } of changes) {
    if (!repoPath.startsWith(prefix)) continue;
    const file = repoPath.slice(prefix.length);
    if (!isScreen(file)) continue;
    let content: string;
    try {
      content = readFileSync(join(top, repoPath), 'utf8');
    } catch {
      continue; // deleted
    }
    if (TRACKING.test(content)) continue;
    candidates.push({ file, repoPath, content, untracked: code.includes('?') });
  }
  const tracked = candidates.filter((c) => !c.untracked).map((c) => c.repoPath);
  const hasHead = tracked.length > 0 && tryGit(top, ['rev-parse', '--verify', '--quiet', 'HEAD']) !== undefined;
  const diffs = hasHead ? addedLines(top, tracked) : null;
  return candidates
    .filter(({ repoPath, content, untracked }) => (untracked || !hasHead ? INTERACTION.test(content) : INTERACTION.test(diffs?.get(repoPath) ?? '')))
    .map((c) => c.file);
}
