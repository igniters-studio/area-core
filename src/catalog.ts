/**
 * `catalog`: the event catalog, extracted from the code without understanding it.
 *
 * 1. **Sinks.** The calls of a known analytics SDK (`mixpanel.track`, `analytics().logEvent`,
 *    `posthog.capture`…), and the calls given with `--sink`.
 * 2. **Wrappers.** A function that passes one of its parameters as the event name to a sink becomes
 *    a sink in turn (`trackEvent(name, props)` → `mixpanel.track(name, props)`), to a fixed point,
 *    across files: relative imports, re-exports and the aliases of tsconfig.json.
 * 3. **Sites.** Every other call of a sink is a place that sends an event. Its name is resolved
 *    statically: a literal, a constant, the member of a constant object map, an enum member. What
 *    cannot be resolved is listed with its place, never guessed.
 *
 * The properties come from the object passed with the name: its keys, and the values seen when the
 * code fixes them. A site in a helper that no code calls makes the event `unreferenced`: defined,
 * never sent. Every result is a hint for the audit, which reads the code.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';

import { parse } from '@babel/parser';
import type { ParserPlugin } from '@babel/parser';
import type { Node } from '@babel/types';

import { codeFiles } from './scan.ts';
import type { Catalog, CatalogEvent, CatalogParam, Location } from './types.ts';

// ─── Sinks ───────────────────────────────────────────────────────────────────────

interface SdkSink {
  readonly provider: string;
  /** Methods of an instance or a default export: `mixpanel.track(name, props)`. Value: the index of the name. */
  readonly methods: Readonly<Record<string, number>>;
  /** Named exports called directly: `logEvent(analytics, name, props)`. */
  readonly named?: Readonly<Record<string, number>>;
}

/** The analytics SDKs whose calls send an event. The properties follow the name. */
export const SDK_SINKS: Readonly<Record<string, SdkSink>> = {
  '@react-native-firebase/analytics': { provider: 'firebase', methods: { logEvent: 0 }, named: { logEvent: 1 } },
  'firebase/analytics': { provider: 'firebase', methods: {}, named: { logEvent: 1 } },
  'expo-firebase-analytics': { provider: 'firebase', methods: { logEvent: 0 }, named: { logEvent: 0 } },
  'mixpanel-react-native': { provider: 'mixpanel', methods: { track: 0 } },
  'mixpanel-browser': { provider: 'mixpanel', methods: { track: 0 } },
  '@amplitude/analytics-react-native': { provider: 'amplitude', methods: { track: 0, logEvent: 0 }, named: { track: 0, logEvent: 0 } },
  '@amplitude/analytics-browser': { provider: 'amplitude', methods: { track: 0, logEvent: 0 }, named: { track: 0, logEvent: 0 } },
  '@amplitude/react-native': { provider: 'amplitude', methods: { logEvent: 0 } },
  'posthog-react-native': { provider: 'posthog', methods: { capture: 0 } },
  'posthog-js': { provider: 'posthog', methods: { capture: 0 } },
  '@segment/analytics-react-native': { provider: 'segment', methods: { track: 0 } },
  '@segment/analytics-next': { provider: 'segment', methods: { track: 0 } },
};

function sdkOf(spec: string): string | undefined {
  return Object.keys(SDK_SINKS).find((p) => spec === p || spec.startsWith(`${p}/`));
}

// ─── Results ─────────────────────────────────────────────────────────────────────

export interface Unresolved extends Location {
  readonly reason: 'name' | 'properties';
  /** The expression that could not be read, as written. */
  readonly code: string;
}

export interface ProviderStats {
  found: number;
  resolved: number;
  unresolved: number;
}

export interface CatalogStats {
  readonly files: number;
  readonly unparsed: string[];
  readonly calls: ProviderStats;
  readonly providers: Record<string, ProviderStats>;
  readonly wrappers: number;
  readonly events: number;
  readonly unreferenced: number;
}

/** What `area-core catalog` writes beside the events: where each one comes from, and what it could not read. */
export interface Extraction {
  tool: string;
  /** The --sink the catalog was extracted with: `catalog --check` reuses them. */
  sinks?: string[];
  sources: Record<string, Location[]>;
  unreferenced: string[];
  unresolved: Unresolved[];
  /** Properties whose type the code never shows: written as string, a guess for the audit to check. */
  untyped: Record<string, string[]>;
  /** Properties sent with different types by different calls: the type written is one of them. */
  mixed: Record<string, string[]>;
}

export interface ExtractResult {
  readonly catalog: Catalog & { extraction: Extraction };
  readonly stats: CatalogStats;
  /** Calls that look like tracking but go through something area-core could not follow. */
  readonly unfollowed: (Location & { callee: string })[];
}

export interface ExtractOptions {
  /** Extra sinks: `tracker.send`, `sendAnalytics`. The name is the first argument, the properties the second. */
  readonly sinks?: readonly string[];
  /** The tool's name and version, for the record. */
  readonly tool?: string;
}

// ─── Modules ─────────────────────────────────────────────────────────────────────

type AnyNode = Node & Record<string, any>;

interface FnInfo {
  readonly id: string;
  readonly file: string;
  readonly name: string;
  readonly node: AnyNode;
  readonly defaultExport: boolean;
}

type ImportRef = { readonly kind: 'file'; readonly file: string; readonly name: string } | { readonly kind: 'package'; readonly pkg: string; readonly name: string };

interface Module {
  readonly file: string;
  readonly ast: AnyNode;
  readonly imports: Map<string, ImportRef>;
  readonly exports: Map<string, string>;
  readonly reexports: Map<string, { file: string; name: string }>;
  readonly stars: string[];
  readonly functions: Map<string, FnInfo>;
  readonly objects: Map<string, AnyNode>;
  /** Objects a module variable holds that the code reassigns: their methods count, not their values. */
  readonly mutable: Set<string>;
  readonly classes: Set<string>;
  /** For each class: the interfaces it implements and the class it extends. */
  readonly supers: Map<string, string[]>;
  /** For each class: the type its properties are declared with, by name (`provider: IAnalyticsProvider`). */
  readonly classTypes: Map<string, Map<string, string>>;
  readonly instances: Map<string, string>;
  readonly consts: Map<string, AnyNode>;
  readonly enums: Map<string, Map<string, string | number>>;
  readonly types: Map<string, AnyNode>;
  readonly sdks: Set<string>;
}

type Binding =
  | { kind: 'function'; fn: FnInfo }
  /** fixed: its values can be read as constants (no code reassigns it). */
  | { kind: 'object'; file: string; name: string; node: AnyNode; fixed: boolean }
  | { kind: 'class'; file: string; name: string }
  | { kind: 'instance'; file: string; className: string }
  | { kind: 'const'; file: string; node: AnyNode }
  | { kind: 'enum'; file: string; members: Map<string, string | number> }
  | { kind: 'type'; file: string; node: AnyNode }
  | { kind: 'namespace'; file: string }
  | { kind: 'package'; pkg: string; name: string };

const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
const PLATFORMS = ['', '.native', '.ios', '.android', '.web'];

const unwrap = (node: AnyNode | null | undefined): AnyNode | undefined => {
  let n = node ?? undefined;
  while (n && ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'ParenthesizedExpression', 'TypeCastExpression'].includes(n.type)) n = n.expression;
  return n;
};

const isFunction = (n: AnyNode | undefined): boolean =>
  !!n && ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod'].includes(n.type);

const keyName = (key: AnyNode, computed: boolean): string | undefined => {
  if (!computed && key.type === 'Identifier') return key.name;
  if (key.type === 'StringLiteral') return key.value;
  if (key.type === 'NumericLiteral') return String(key.value);
  return undefined;
};

const memberProp = (n: AnyNode): string | undefined => keyName(n.property, n.computed);
const isMember = (n: AnyNode | undefined): boolean => !!n && (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression');
const isCall = (n: AnyNode | undefined): boolean => !!n && (n.type === 'CallExpression' || n.type === 'OptionalCallExpression');

/** A JSON file with comments and trailing commas, as tsconfig.json allows. undefined: unreadable. */
function readJsonc(file: string): Record<string, any> | undefined {
  try {
    const text = readFileSync(file, 'utf8');
    let out = '';
    let inString = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i]!;
      if (inString) {
        out += c;
        if (c === '\\') out += text[++i] ?? '';
        else if (c === '"') inString = false;
      } else if (c === '"') {
        inString = true;
        out += c;
      } else if (c === '/' && text[i + 1] === '/') {
        while (i < text.length && text[i] !== '\n') i++;
        out += '\n';
      } else if (c === '/' && text[i + 1] === '*') {
        i += 2;
        while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
        i++;
      } else out += c;
    }
    return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
  } catch {
    return undefined;
  }
}

/** The file an `extends` of tsconfig.json names: a path, or a package's config in node_modules. */
function extendedConfig(spec: string, dir: string, root: string): string | undefined {
  const bases = spec.startsWith('.') || isAbsolute(spec) ? [resolve(dir, spec)] : [join(dir, 'node_modules', spec), join(root, 'node_modules', spec)];
  for (const base of bases) {
    for (const file of [base, `${base}.json`, join(base, 'tsconfig.json')]) if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return undefined;
}

/**
 * The path aliases of tsconfig.json, its `extends` followed as TypeScript does: the nearest `paths`
 * wins, read from the `baseUrl` in force, else from the folder of the file that declares them.
 */
function aliasesOf(root: string): { pattern: string; targets: string[] }[] {
  let paths: { value: Record<string, string[]>; dir: string } | undefined;
  let baseUrl: { value: string; dir: string } | undefined;
  const seen = new Set<string>();
  const visit = (file: string, depth: number) => {
    if (depth > 10 || seen.has(file)) return;
    seen.add(file);
    const config = readJsonc(file);
    if (!config) return;
    const options = config.compilerOptions ?? {};
    if (!paths && options.paths && typeof options.paths === 'object') paths = { value: options.paths, dir: dirname(file) };
    if (!baseUrl && typeof options.baseUrl === 'string') baseUrl = { value: options.baseUrl, dir: dirname(file) };
    // Of several configs extended, the last one wins: read it first.
    const parents = [config.extends].flat().filter((x): x is string => typeof x === 'string').reverse();
    for (const parent of parents) {
      const found = extendedConfig(parent, dirname(file), root);
      if (found) visit(found, depth + 1);
    }
  };
  const own = join(root, 'tsconfig.json');
  if (existsSync(own)) visit(own, 0);
  const aliases: { pattern: string; targets: string[] }[] = [];
  if (paths) {
    const base = baseUrl ? resolve(baseUrl.dir, baseUrl.value) : paths.dir;
    for (const [pattern, targets] of Object.entries(paths.value)) {
      if (!Array.isArray(targets)) continue;
      aliases.push({ pattern, targets: targets.filter((t) => typeof t === 'string').map((t) => relative(root, resolve(base, t)).split(sep).join('/')) });
    }
  }
  // The usual aliases of Expo and React Native apps, when no tsconfig.json names any.
  if (!aliases.length) aliases.push({ pattern: '@/*', targets: ['*', 'src/*'] }, { pattern: '~/*', targets: ['*', 'src/*'] });
  return aliases;
}

class Program {
  readonly modules = new Map<string, Module>();
  readonly unparsed: string[] = [];
  /** The classes behind a type name: the class itself, its subclasses, the classes that implement it. */
  readonly implementers = new Map<string, { file: string; cls: string }[]>();
  readonly root: string;
  private readonly files: Set<string>;
  private readonly aliases: { pattern: string; targets: string[] }[];

  constructor(root: string) {
    this.root = root;
    const files = codeFiles(root).filter((f) => !f.endsWith('.d.ts'));
    this.files = new Set(files);
    this.aliases = aliasesOf(root);
    for (const file of files) {
      const ast = this.parseFile(file);
      if (ast) this.modules.set(file, this.index(file, ast));
      else this.unparsed.push(file);
    }
    for (const m of this.modules.values()) {
      for (const [cls, supers] of m.supers) {
        for (const type of [cls, ...supers]) this.implementers.set(type, [...(this.implementers.get(type) ?? []), { file: m.file, cls }]);
      }
    }
  }

  private parseFile(file: string): AnyNode | undefined {
    const text = readFileSync(join(this.root, file), 'utf8');
    const ts = /\.tsx?$/.test(file);
    const plugins: ParserPlugin[] = ts ? (file.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript']) : ['jsx'];
    for (const sourceType of ['module', 'script'] as const) {
      try {
        return parse(text, { sourceType, plugins, errorRecovery: true }).program as AnyNode;
      } catch {
        // try the next source type
      }
    }
    return undefined;
  }

  private findFile(path: string): string | undefined {
    const p = posix.normalize(path);
    if (this.files.has(p)) return p;
    for (const platform of PLATFORMS) {
      for (const ext of EXTENSIONS) {
        if (this.files.has(`${p}${platform}${ext}`)) return `${p}${platform}${ext}`;
        if (this.files.has(`${p}/index${platform}${ext}`)) return `${p}/index${platform}${ext}`;
      }
    }
    // `./x.js` written for `./x.ts`
    const bare = p.replace(/\.(m|c)?jsx?$/, '');
    return bare !== p ? this.findFile(bare) : undefined;
  }

  /** Where an import leads: a file of the app, or a package. undefined: a file it cannot find. */
  resolveImport(from: string, spec: string): ImportRef | undefined {
    if (spec.startsWith('.')) {
      const file = this.findFile(posix.join(posix.dirname(from), spec));
      return file ? { kind: 'file', file, name: '' } : undefined;
    }
    for (const { pattern, targets } of this.aliases) {
      const star = pattern.indexOf('*');
      const matches = star < 0 ? spec === pattern : spec.startsWith(pattern.slice(0, star)) && spec.endsWith(pattern.slice(star + 1));
      if (!matches) continue;
      const rest = star < 0 ? '' : spec.slice(star, spec.length - (pattern.length - star - 1));
      for (const target of targets) {
        const file = this.findFile(target.replace('*', rest));
        if (file) return { kind: 'file', file, name: '' };
      }
    }
    if (/^[@a-z]/i.test(spec)) return { kind: 'package', pkg: spec, name: '' };
    return undefined;
  }

  private index(file: string, ast: AnyNode): Module {
    const m: Module = {
      file,
      ast,
      imports: new Map(),
      exports: new Map(),
      reexports: new Map(),
      stars: [],
      functions: new Map(),
      objects: new Map(),
      mutable: new Set(),
      classes: new Set(),
      supers: new Map(),
      classTypes: new Map(),
      instances: new Map(),
      consts: new Map(),
      enums: new Map(),
      types: new Map(),
      sdks: new Set(),
    };
    const again = reassigned(ast);
    const addFn = (name: string, node: AnyNode, defaultExport = false) => m.functions.set(name, { id: `${file}#${name}`, file, name, node, defaultExport });
    const addObject = (name: string, node: AnyNode) => {
      m.objects.set(name, node);
      for (const p of node.properties ?? []) {
        if (p.type === 'ObjectMethod' && p.kind === 'method') {
          const key = keyName(p.key, p.computed);
          if (key) addFn(`${name}.${key}`, p);
        } else if (p.type === 'ObjectProperty') {
          const key = keyName(p.key, p.computed);
          const value = unwrap(p.value);
          if (key && isFunction(value)) addFn(`${name}.${key}`, value!);
        }
      }
    };
    const addClass = (name: string, node: AnyNode) => {
      m.classes.add(name);
      const typeName = (t: AnyNode | undefined) => (t?.type === 'TSTypeReference' && t.typeName.type === 'Identifier' ? (t.typeName.name as string) : undefined);
      const supers = [...(node.implements ?? []).map((i: AnyNode) => (i.expression ?? i.id)?.name), node.superClass?.type === 'Identifier' ? node.superClass.name : undefined];
      m.supers.set(name, supers.filter((x): x is string => typeof x === 'string'));
      const types = new Map<string, string>();
      for (const member of node.body?.body ?? []) {
        if (member.type === 'ClassProperty') {
          const key = keyName(member.key, member.computed);
          const value = unwrap(member.value);
          const type = typeName(member.typeAnnotation?.typeAnnotation) ?? (value?.type === 'NewExpression' && value.callee.type === 'Identifier' ? value.callee.name : undefined);
          if (key && type) types.set(key, type);
        } else if (member.type === 'ClassMethod' && member.kind === 'constructor') {
          for (const param of member.params) {
            const p = param.type === 'TSParameterProperty' ? param.parameter : undefined;
            const id = p?.type === 'AssignmentPattern' ? p.left : p;
            const type = typeName(id?.typeAnnotation?.typeAnnotation);
            if (id?.type === 'Identifier' && type) types.set(id.name, type);
          }
        }
      }
      m.classTypes.set(name, types);
      for (const member of node.body?.body ?? []) {
        if ((member.type === 'ClassMethod' && member.kind === 'method') || member.type === 'ClassPrivateMethod') {
          const key = keyName(member.key, member.computed);
          if (key) addFn(`${name}.${key}`, member);
        } else if (member.type === 'ClassProperty') {
          const key = keyName(member.key, member.computed);
          const value = unwrap(member.value);
          if (key && isFunction(value)) addFn(`${name}.${key}`, value!);
        }
      }
    };
    const declare = (decl: AnyNode, exported: boolean) => {
      switch (decl.type) {
        case 'FunctionDeclaration':
        case 'TSDeclareFunction':
          if (decl.id) {
            addFn(decl.id.name, decl);
            if (exported) m.exports.set(decl.id.name, decl.id.name);
          }
          break;
        case 'ClassDeclaration':
          if (decl.id) {
            addClass(decl.id.name, decl);
            if (exported) m.exports.set(decl.id.name, decl.id.name);
          }
          break;
        case 'VariableDeclaration':
          for (const d of decl.declarations) {
            if (d.id.type !== 'Identifier') continue;
            const name = d.id.name;
            if (exported) m.exports.set(name, name);
            const init = unwrap(d.init);
            if (!init) continue;
            // A module variable the code reassigns has no fixed value (its functions and class still count).
            const fixedValue = decl.kind === 'const' || !again.has(name);
            if (isFunction(init)) addFn(name, init);
            else if (init.type === 'ObjectExpression') {
              addObject(name, init);
              if (fixedValue) m.consts.set(name, init);
              else m.mutable.add(name);
            } else if (init.type === 'NewExpression' && init.callee.type === 'Identifier') m.instances.set(name, init.callee.name);
            else if (init.type === 'ClassExpression') addClass(name, init);
            else if (fixedValue) m.consts.set(name, init);
          }
          break;
        case 'TSEnumDeclaration': {
          const members = new Map<string, string | number>();
          let next = 0;
          for (const member of decl.body?.members ?? decl.members ?? []) {
            const key = keyName(member.id, false);
            const init = unwrap(member.initializer);
            if (init?.type === 'StringLiteral') members.set(key!, init.value);
            else if (init?.type === 'NumericLiteral') members.set(key!, (next = init.value + 1) - 1);
            else if (!init) members.set(key!, next++);
          }
          m.enums.set(decl.id.name, members);
          if (exported) m.exports.set(decl.id.name, decl.id.name);
          break;
        }
        case 'TSInterfaceDeclaration':
          m.types.set(decl.id.name, { type: 'TSTypeLiteral', members: decl.body.body } as AnyNode);
          if (exported) m.exports.set(decl.id.name, decl.id.name);
          break;
        case 'TSTypeAliasDeclaration':
          m.types.set(decl.id.name, decl.typeAnnotation);
          if (exported) m.exports.set(decl.id.name, decl.id.name);
          break;
        default:
          break;
      }
    };
    for (const stmt of ast.body as AnyNode[]) {
      switch (stmt.type) {
        case 'ImportDeclaration': {
          const target = this.resolveImport(file, stmt.source.value);
          const sdk = sdkOf(stmt.source.value);
          if (sdk) m.sdks.add(sdk);
          if (!target) break;
          for (const s of stmt.specifiers) {
            const name = s.type === 'ImportDefaultSpecifier' ? 'default' : s.type === 'ImportNamespaceSpecifier' ? '*' : keyName(s.imported, false)!;
            m.imports.set(s.local.name, target.kind === 'file' ? { kind: 'file', file: target.file, name } : { kind: 'package', pkg: target.pkg, name });
          }
          break;
        }
        case 'ExportNamedDeclaration':
          if (stmt.declaration) declare(stmt.declaration, true);
          else if (stmt.source) {
            const target = this.resolveImport(file, stmt.source.value);
            if (target?.kind !== 'file') break;
            for (const s of stmt.specifiers) {
              const exported = keyName(s.exported, false)!;
              m.reexports.set(exported, { file: target.file, name: s.type === 'ExportNamespaceSpecifier' ? '*' : keyName((s as AnyNode).local, false)! });
            }
          } else {
            for (const s of stmt.specifiers) m.exports.set(keyName(s.exported, false)!, (s as AnyNode).local.name);
          }
          break;
        case 'ExportAllDeclaration': {
          const target = this.resolveImport(file, stmt.source.value);
          if (target?.kind === 'file') {
            if (stmt.exported) m.reexports.set(keyName(stmt.exported, false)!, { file: target.file, name: '*' });
            else m.stars.push(target.file);
          }
          break;
        }
        case 'ExportDefaultDeclaration': {
          const decl = unwrap(stmt.declaration)!;
          if (decl.type === 'Identifier') m.exports.set('default', decl.name);
          else if ((decl.type === 'FunctionDeclaration' || decl.type === 'ClassDeclaration') && decl.id) {
            declare(decl, false);
            m.exports.set('default', decl.id.name);
            const fn = m.functions.get(decl.id.name);
            if (fn) m.functions.set(decl.id.name, { ...fn, defaultExport: true });
          } else if (isFunction(decl)) {
            addFn('default', decl, true);
            m.exports.set('default', 'default');
          } else if (decl.type === 'ClassDeclaration') {
            addClass('default', decl);
            m.exports.set('default', 'default');
          } else if (decl.type === 'ObjectExpression') {
            addObject('default', decl);
            m.consts.set('default', decl);
            m.exports.set('default', 'default');
          }
          break;
        }
        default:
          declare(stmt, false);
      }
    }
    return m;
  }

  /** What a name of a module stands for, followed through imports and re-exports. */
  binding(file: string, name: string, depth = 0): Binding | undefined {
    const m = this.modules.get(file);
    if (!m || depth > 20) return undefined;
    const fn = m.functions.get(name);
    if (fn) return { kind: 'function', fn };
    if (m.classes.has(name)) return { kind: 'class', file, name };
    if (m.objects.has(name)) return { kind: 'object', file, name, node: m.objects.get(name)!, fixed: !m.mutable.has(name) };
    if (m.instances.has(name)) return { kind: 'instance', file, className: m.instances.get(name)! };
    if (m.enums.has(name)) return { kind: 'enum', file, members: m.enums.get(name)! };
    if (m.consts.has(name)) return { kind: 'const', file, node: m.consts.get(name)! };
    if (m.types.has(name)) return { kind: 'type', file, node: m.types.get(name)! };
    const imported = m.imports.get(name);
    if (imported?.kind === 'package') return { kind: 'package', pkg: imported.pkg, name: imported.name };
    if (imported?.kind === 'file') return imported.name === '*' ? { kind: 'namespace', file: imported.file } : this.exported(imported.file, imported.name, depth + 1);
    return undefined;
  }

  /** What a module exports under a name. */
  exported(file: string, name: string, depth = 0): Binding | undefined {
    const m = this.modules.get(file);
    if (!m || depth > 20) return undefined;
    const local = m.exports.get(name);
    if (local !== undefined) return this.binding(file, local, depth + 1);
    const re = m.reexports.get(name);
    if (re) return re.name === '*' ? { kind: 'namespace', file: re.file } : this.exported(re.file, re.name, depth + 1);
    for (const star of m.stars) {
      const found = this.exported(star, name, depth + 1);
      if (found) return found;
    }
    return undefined;
  }

  /** The member `prop` of a binding: an object's method, a class's method, a namespace's export. */
  member(b: Binding | undefined, prop: string): Binding | undefined {
    if (!b) return undefined;
    switch (b.kind) {
      case 'object':
      case 'class': {
        const fn = this.modules.get(b.file)?.functions.get(`${b.name}.${prop}`);
        return fn ? { kind: 'function', fn } : undefined;
      }
      case 'instance': {
        const cls = this.binding(b.file, b.className);
        return cls?.kind === 'class' ? this.member(cls, prop) : undefined;
      }
      case 'namespace':
        return this.exported(b.file, prop);
      default:
        return undefined;
    }
  }
}

// ─── Scopes and calls ────────────────────────────────────────────────────────────

interface Param {
  readonly name: string;
  readonly type?: AnyNode;
  readonly optional: boolean;
  /** A destructured parameter: the names it binds, each typed by its key in the parameter's type. */
  readonly fields?: Param[];
}

const binds = (p: Param, name: string) => p.name === name || !!p.fields?.some((f) => f.name === name);

interface Scope {
  /** The registered function this scope belongs to, when it is one. */
  readonly fn?: FnInfo;
  /** The function node, for the assignments a body makes to its locals. */
  readonly node?: AnyNode;
  readonly params: Param[];
  readonly locals: Map<string, AnyNode>;
}

/** What a name means where it is read: the innermost parameter or local that binds it (scope 0 is the file's). */
function scopedName(name: string, scopes: readonly Scope[]): { at: number; param?: Param; local?: AnyNode } | undefined {
  for (let i = scopes.length - 1; i >= 1; i--) {
    const s = scopes[i]!;
    // A local first: one that shadows a parameter has an unknown value (see walk).
    const local = s.locals.get(name);
    if (local) return { at: i, local };
    const param = s.params.find((p) => p.name === name) ?? s.params.flatMap((p) => p.fields ?? []).find((f) => f.name === name);
    if (param) return { at: i, param };
  }
  return undefined;
}

interface Call {
  readonly file: string;
  readonly node: AnyNode;
  readonly scopes: readonly Scope[];
  /** The innermost registered function around the call. */
  readonly enclosing?: FnInfo;
}

function paramsOf(fn: AnyNode): Param[] {
  return (fn.params ?? []).flatMap((p: AnyNode): Param[] => {
    if (p.type === 'TSParameterProperty') p = p.parameter;
    if (p.type === 'Identifier' && p.name !== 'this') return [{ name: p.name, type: p.typeAnnotation?.typeAnnotation, optional: !!p.optional }];
    if (p.type === 'AssignmentPattern' && p.left.type === 'Identifier') return [{ name: p.left.name, type: p.left.typeAnnotation?.typeAnnotation, optional: true }];
    if (p.type === 'RestElement' && p.argument.type === 'Identifier') return [{ name: p.argument.name, optional: true }];
    const pattern = p.type === 'AssignmentPattern' ? p.left : p;
    if (pattern.type === 'ObjectPattern') {
      // `({ plan }: { plan: Plan })`: plan is typed by the member of the annotation, read later.
      const container = pattern.typeAnnotation?.typeAnnotation;
      const fields = pattern.properties.flatMap((prop: AnyNode): Param[] => {
        const key = prop.type === 'ObjectProperty' ? keyName(prop.key, prop.computed) : undefined;
        const target = prop.type === 'ObjectProperty' ? (prop.value.type === 'AssignmentPattern' ? prop.value.left : prop.value) : undefined;
        if (!key || target?.type !== 'Identifier') return [];
        return [{ name: target.name, type: container ? ({ type: 'MemberOfType', container, key } as unknown as AnyNode) : undefined, optional: prop.value.type === 'AssignmentPattern' }];
      });
      return [{ name: '', optional: false, fields }];
    }
    return [{ name: '', optional: false }]; // a parameter it cannot read keeps its place
  });
}

/** A local whose value the code does not fix: reassigned, declared twice, a loop variable, destructured. */
const UNKNOWN_VALUE = { type: 'UnknownValue' } as unknown as AnyNode;

/** The names a node assigns to (`x = …`, `x += …`, `x++`, `[x, y] = …`, `for (x of …)`), nested functions included. */
function reassigned(node: AnyNode): Set<string> {
  const names = new Set<string>();
  const targets = (n: AnyNode | null | undefined): void => {
    if (!n) return;
    if (n.type === 'Identifier') names.add(n.name);
    else if (n.type === 'ArrayPattern') n.elements.forEach(targets);
    else if (n.type === 'ObjectPattern') n.properties.forEach((p: AnyNode) => targets(p.type === 'RestElement' ? p.argument : p.value));
    else if (n.type === 'AssignmentPattern') targets(n.left);
    else if (n.type === 'RestElement') targets(n.argument);
  };
  const visit = (n: AnyNode) => {
    if (n.type === 'AssignmentExpression') targets(unwrap(n.left));
    else if (n.type === 'UpdateExpression') targets(unwrap(n.argument));
    // `for (x of list)`, without a declaration, assigns x at each turn.
    else if ((n.type === 'ForOfStatement' || n.type === 'ForInStatement') && n.left.type !== 'VariableDeclaration') targets(unwrap(n.left));
    for (const k of Object.keys(n)) {
      if (SKIPPED_KEYS.has(k)) continue;
      const v = n[k];
      if (Array.isArray(v)) {
        for (const child of v) if (child && typeof child.type === 'string') visit(child);
      } else if (v && typeof v.type === 'string') visit(v);
    }
  };
  visit(node);
  return names;
}

/** The names a pattern declares. */
function declared(id: AnyNode | null | undefined, out: string[] = []): string[] {
  if (!id) return out;
  if (id.type === 'Identifier') out.push(id.name);
  else if (id.type === 'ArrayPattern') for (const e of id.elements) declared(e, out);
  else if (id.type === 'ObjectPattern') for (const p of id.properties) declared(p.type === 'RestElement' ? p.argument : p.value, out);
  else if (id.type === 'AssignmentPattern') declared(id.left, out);
  else if (id.type === 'RestElement') declared(id.argument, out);
  return out;
}

/**
 * The variables a function declares, in any block of its body but not in nested functions. A value
 * is kept only when the code fixes it: a `const`, or a `let` never reassigned, declared once.
 */
function localsOf(fn: AnyNode): Map<string, AnyNode> {
  const locals = new Map<string, AnyNode>();
  if (fn.body?.type !== 'BlockStatement') return locals;
  const again = reassigned(fn.body);
  const seen = new Set<string>();
  const visit = (node: AnyNode) => {
    if (isFunction(node)) return;
    if (node.type === 'VariableDeclaration') {
      for (const d of node.declarations) {
        for (const name of declared(d.id)) {
          const fixedValue = d.id.type === 'Identifier' && d.init && !seen.has(name) && (node.kind === 'const' || !again.has(name));
          locals.set(name, fixedValue ? (d.init as AnyNode) : UNKNOWN_VALUE);
          seen.add(name);
        }
      }
    }
    for (const k of Object.keys(node)) {
      if (SKIPPED_KEYS.has(k)) continue;
      const v = node[k];
      if (Array.isArray(v)) {
        for (const child of v) if (child && typeof child.type === 'string') visit(child);
      } else if (v && typeof v.type === 'string') visit(v);
    }
  };
  for (const stmt of fn.body.body) visit(stmt);
  return locals;
}

const SKIPPED_KEYS = new Set(['loc', 'start', 'end', 'range', 'extra', 'leadingComments', 'trailingComments', 'innerComments', 'comments', 'typeAnnotation', 'typeParameters', 'typeArguments', 'returnType', 'superTypeParameters', 'superTypeArguments', 'predicate']);
const VALUE_TS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'TSEnumDeclaration', 'TSExportAssignment', 'TSParameterProperty', 'TSInstantiationExpression']);

/** An Identifier that names a value it uses, not one it declares or a property key. */
function isReference(parent: AnyNode | undefined, key: string): boolean {
  if (!parent) return true;
  switch (parent.type) {
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      return key !== 'property' || parent.computed;
    case 'ObjectProperty':
    case 'ClassProperty':
      return key !== 'key' || parent.computed;
    case 'ObjectMethod':
    case 'ClassMethod':
    case 'ClassPrivateMethod':
      return key === 'key' ? parent.computed : false;
    case 'VariableDeclarator':
      return key !== 'id';
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
    case 'ClassDeclaration':
    case 'ClassExpression':
      return key !== 'id' && key !== 'params';
    case 'LabeledStatement':
    case 'BreakStatement':
    case 'ContinueStatement':
      return false;
    case 'CatchClause':
      return key !== 'param';
    case 'AssignmentPattern':
      return key !== 'left';
    default:
      return true;
  }
}

function calleeText(callee: AnyNode | undefined): string {
  const c = unwrap(callee);
  if (!c) return '?';
  if (c.type === 'Identifier') return c.name;
  if (c.type === 'ThisExpression') return 'this';
  if (isMember(c)) return `${calleeText(c.object)}.${memberProp(c) ?? '[…]'}`;
  if (isCall(c)) return `${calleeText(c.callee)}()`;
  return '…';
}

// ─── Extraction ──────────────────────────────────────────────────────────────────

interface Spec {
  readonly nameArg: number;
  readonly propsArg?: number;
  /** Properties the wrapper adds to every event. */
  readonly extra: PropObservation[];
  readonly providers: Set<string>;
}

interface PropObservation {
  readonly name: string;
  readonly types: Set<CatalogParam['type']>;
  /** The values seen, or undefined when one is not fixed by the code. */
  readonly values?: Set<string | number>;
  readonly optional: boolean;
  /** Set before an object spread it could not read, which may replace it. */
  readonly overridable?: boolean;
}

/** The properties a call sends. incomplete: some come from an object it could not read (`...base`). */
type Props = PropObservation[] & { incomplete?: boolean };
const incomplete = (props: PropObservation[]): Props => Object.assign(props, { incomplete: true });

interface Value {
  readonly types: Set<CatalogParam['type']>;
  readonly values?: Set<string | number>;
}

const UNKNOWN: Value = { types: new Set() };
const MAX_VALUES = 100;

class Extractor {
  readonly calls: Call[] = [];
  /** References to each registered function: the function they come from, or 'top'. */
  readonly refs = new Map<string, Set<string>>();
  readonly specs = new Map<string, Spec>();
  /** Wrappers' calls whose own properties it could not read in full, with the expression: listed once each. */
  readonly partial: { call: Call; node: AnyNode }[] = [];
  readonly program: Program;
  readonly sinks: readonly string[];
  private readonly fnOfNode = new Map<AnyNode, FnInfo>();

  constructor(program: Program, sinks: readonly string[]) {
    this.program = program;
    this.sinks = sinks;
    for (const m of program.modules.values()) this.walk(m);
  }

  private walk(m: Module) {
    for (const fn of m.functions.values()) this.fnOfNode.set(fn.node, fn);
    const top: Scope = { params: [], locals: new Map() };
    const visit = (node: AnyNode, parent: AnyNode | undefined, key: string, scopes: Scope[], enclosing: FnInfo | undefined) => {
      if (node.type.startsWith('TS') && !VALUE_TS.has(node.type)) return;
      if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration' || (node.type === 'ExportNamedDeclaration' && !node.declaration)) return;
      let inner = scopes;
      let innerFn = enclosing;
      if (isFunction(node)) {
        const fn = this.fnOfNode.get(node);
        const params = paramsOf(node);
        const locals = localsOf(node);
        // `function f(kind) { if (c) { const kind = 'x'; … } }`: which one a read means depends on
        // the block it is in, which the scope does not track, so the name has no known value.
        for (const name of locals.keys()) if (params.some((p) => binds(p, name))) locals.set(name, UNKNOWN_VALUE);
        inner = [...scopes, { fn, node, params, locals }];
        if (fn) innerFn = fn;
      }
      if (node.type === 'Identifier' && isReference(parent, key)) this.reference(m, node.name, undefined, scopes, enclosing);
      if (isMember(node) && unwrap(node.object)?.type === 'Identifier') {
        const prop = memberProp(node);
        if (prop) this.reference(m, unwrap(node.object)!.name, prop, scopes, enclosing);
      }
      if (isCall(node)) this.calls.push({ file: m.file, node, scopes, enclosing });
      for (const k of Object.keys(node)) {
        if (SKIPPED_KEYS.has(k)) continue;
        const v = node[k];
        if (Array.isArray(v)) {
          for (const child of v) if (child && typeof child.type === 'string') visit(child, node, k, inner, innerFn);
        } else if (v && typeof v.type === 'string') visit(v, node, k, inner, innerFn);
      }
    };
    for (const stmt of m.ast.body) visit(stmt, undefined, 'body', [top], undefined);
  }

  private shadowed(scopes: readonly Scope[], name: string): boolean {
    return scopes.slice(1).some((s) => s.locals.has(name) || s.params.some((p) => binds(p, name)));
  }

  private reference(m: Module, name: string, prop: string | undefined, scopes: readonly Scope[], from: FnInfo | undefined) {
    if (this.shadowed(scopes, name)) return;
    let b = this.program.binding(m.file, name);
    if (prop !== undefined) b = this.program.member(b, prop);
    if (b?.kind !== 'function' || b.fn === from) return;
    const set = this.refs.get(b.fn.id) ?? new Set<string>();
    set.add(from?.id ?? 'top');
    this.refs.set(b.fn.id, set);
  }

  /** What a call calls: a sink of an SDK or of --sink, a function of the app, or nothing known. */
  classify(call: Call): { sink?: Spec; fn?: FnInfo } {
    const callee = unwrap(call.node.callee);
    if (!callee) return {};
    const text = calleeText(callee);
    const custom = this.sinks.find((s) => text === s || text.endsWith(`.${s}`));
    if (custom) return { sink: { nameArg: 0, propsArg: 1, extra: [], providers: new Set([`--sink ${custom}`]) } };
    const m = this.program.modules.get(call.file)!;
    if (callee.type === 'Identifier') {
      if (this.shadowed(call.scopes, callee.name)) return {};
      const b = this.program.binding(call.file, callee.name);
      if (b?.kind === 'function') return { fn: b.fn };
      if (b?.kind === 'package') {
        const sdk = sdkOf(b.pkg);
        const index = sdk ? SDK_SINKS[sdk]!.named?.[b.name] : undefined;
        if (index !== undefined) return { sink: { nameArg: index, propsArg: index + 1, extra: [], providers: new Set([SDK_SINKS[sdk!]!.provider]) } };
      }
      return {};
    }
    if (!isMember(callee)) return {};
    const prop = memberProp(callee);
    if (!prop) return {};
    const object = unwrap(callee.object);
    if (object?.type === 'Identifier' && !this.shadowed(call.scopes, object.name)) {
      const b = this.program.binding(call.file, object.name);
      const target = this.program.member(b, prop);
      if (target?.kind === 'function') return { fn: target.fn };
      if (b?.kind === 'package') {
        const sdk = sdkOf(b.pkg);
        const index = sdk ? SDK_SINKS[sdk]!.methods[prop] ?? (b.name === '*' ? SDK_SINKS[sdk]!.named?.[prop] : undefined) : undefined;
        if (index !== undefined) return { sink: { nameArg: index, propsArg: index + 1, extra: [], providers: new Set([SDK_SINKS[sdk!]!.provider]) } };
      }
    }
    // `this.provider.track(…)`: a property typed by an interface or a class follows every class
    // behind that type (`MixpanelProvider implements IAnalyticsProvider`).
    if (isMember(object) && unwrap(object!.object)?.type === 'ThisExpression' && call.enclosing) {
      const field = memberProp(object!);
      const type = field ? m.classTypes.get(call.enclosing.name.split('.')[0]!)?.get(field) : undefined;
      const specs = type ? (this.program.implementers.get(type) ?? []).flatMap((c) => this.specs.get(`${c.file}#${c.cls}.${prop}`) ?? []) : [];
      if (specs.length) return { sink: { ...specs[0]!, providers: new Set(specs.flatMap((sp) => [...sp.providers])) } };
    }
    // An instance of the SDK, in a file that imports it: `mixpanel.track`, `analytics().logEvent`.
    for (const sdk of m.sdks) {
      const index = SDK_SINKS[sdk]!.methods[prop];
      if (index !== undefined) return { sink: { nameArg: index, propsArg: index + 1, extra: [], providers: new Set([SDK_SINKS[sdk]!.provider]) } };
    }
    return {};
  }

  /** The spec a call sends through: the sink's, or the wrapper's. */
  specOf(call: Call): Spec | undefined {
    const { sink, fn } = this.classify(call);
    return sink ?? (fn ? this.specs.get(fn.id) : undefined);
  }

  /** The registered function whose parameter an identifier is, with its index. */
  paramOf(scopes: readonly Scope[], name: string): { fn?: FnInfo; index: number; param: Param } | 'local' | undefined {
    for (let i = scopes.length - 1; i >= 1; i--) {
      const s = scopes[i]!;
      if (s.locals.has(name)) return 'local';
      const index = s.params.findIndex((p) => binds(p, name));
      // A destructured name is not a positional parameter: no wrapper passes it as is.
      if (index >= 0) return s.params[index]!.name === name ? { fn: s.fn, index, param: s.params[index]! } : 'local';
    }
    return undefined;
  }

  /** Grows the wrappers to a fixed point. */
  findWrappers() {
    for (let changed = true; changed; ) {
      changed = false;
      for (const call of this.calls) {
        const spec = this.specOf(call);
        if (!spec) continue;
        const nameExpr = unwrap(call.node.arguments[spec.nameArg]);
        if (nameExpr?.type !== 'Identifier') continue;
        const p = this.paramOf(call.scopes, nameExpr.name);
        if (!p || p === 'local' || !p.fn || p.fn !== call.enclosing) continue;
        const props = this.propsArgOf(call, spec);
        const existing = this.specs.get(p.fn.id);
        if (existing) {
          const before = existing.providers.size;
          for (const provider of spec.providers) existing.providers.add(provider);
          if (existing.providers.size !== before) changed = true;
          continue;
        }
        this.specs.set(p.fn.id, { nameArg: p.index, propsArg: props.index, extra: props.extra, providers: new Set(spec.providers) });
        if (props.unread) this.partial.push({ call, node: props.unread });
        changed = true;
      }
    }
  }

  /** How a wrapper passes its properties on: the parameter, and the properties it adds. */
  private propsArgOf(call: Call, spec: Spec): { index?: number; extra: PropObservation[]; unread?: AnyNode } {
    const expr = spec.propsArg === undefined ? undefined : unwrap(call.node.arguments[spec.propsArg]);
    if (!expr) return { extra: [...spec.extra] };
    const asParam = (e: AnyNode | undefined) => {
      const u = unwrap(e);
      if (u?.type !== 'Identifier') return undefined;
      const p = this.paramOf(call.scopes, u.name);
      return p && p !== 'local' && p.fn === call.enclosing ? p.index : undefined;
    };
    const direct = asParam(expr);
    if (direct !== undefined) return { index: direct, extra: [...spec.extra] };
    if (expr.type === 'ObjectExpression') {
      const spread = expr.properties.find((p: AnyNode) => p.type === 'SpreadElement' && asParam(p.argument) !== undefined);
      if (spread) {
        const rest = { ...expr, properties: expr.properties.filter((p: AnyNode) => p !== spread) };
        const own = this.props(rest, call.file, call.scopes);
        return { index: asParam((spread as AnyNode).argument), extra: [...spec.extra, ...(own ?? [])], unread: !own || own.incomplete ? expr : undefined };
      }
    }
    // The properties the wrapper sends are not its parameter: what it adds is all it sends.
    const own = this.props(expr, call.file, call.scopes);
    return { extra: [...spec.extra, ...(own ?? [])], unread: !own || own.incomplete ? expr : undefined };
  }

  // ── Static values ──

  /** The strings an expression can only be, or undefined. */
  strings(expr: AnyNode | undefined, file: string, scopes: readonly Scope[] = [], depth = 0): string[] | undefined {
    const e = unwrap(expr);
    if (!e || depth > 30) return undefined;
    switch (e.type) {
      case 'StringLiteral':
        return [e.value];
      case 'NumericLiteral':
        return [String(e.value)];
      case 'TemplateLiteral': {
        let out = [''];
        for (let i = 0; i < e.quasis.length; i++) {
          out = out.map((s) => s + (e.quasis[i].value.cooked ?? ''));
          if (i < e.expressions.length) {
            const part = this.strings(e.expressions[i], file, scopes, depth + 1);
            if (!part) return undefined;
            out = out.flatMap((s) => part.map((p) => s + p));
            if (out.length > MAX_VALUES) return undefined;
          }
        }
        return out;
      }
      case 'ConditionalExpression': {
        const a = this.strings(e.consequent, file, scopes, depth + 1);
        const b = this.strings(e.alternate, file, scopes, depth + 1);
        return a && b ? [...new Set([...a, ...b])] : undefined;
      }
      case 'BinaryExpression': {
        if (e.operator !== '+') return undefined;
        const a = this.strings(e.left, file, scopes, depth + 1);
        const b = this.strings(e.right, file, scopes, depth + 1);
        return a && b && a.length * b.length <= MAX_VALUES ? a.flatMap((x) => b.map((y) => x + y)) : undefined;
      }
      case 'Identifier': {
        const local = this.localValue(scopes, e.name);
        if (local === 'param') return undefined;
        if (local) return this.strings(local.node, file, local.scopes, depth + 1);
        const b = this.program.binding(file, e.name);
        return b?.kind === 'const' ? this.strings(b.node, b.file, [], depth + 1) : undefined;
      }
      case 'MemberExpression':
      case 'OptionalMemberExpression': {
        const prop = e.computed ? this.strings(e.property, file, scopes, depth + 1) : [memberProp(e)!];
        if (!prop) return undefined;
        const out = new Set<string>();
        for (const p of prop) {
          const v = this.memberValue(e.object, p, file, scopes, depth + 1);
          if (v === undefined) return undefined;
          for (const s of v) out.add(String(s));
        }
        return [...out];
      }
      default:
        return undefined;
    }
  }

  private localValue(scopes: readonly Scope[], name: string): { node: AnyNode; scopes: readonly Scope[] } | 'param' | undefined {
    for (let i = scopes.length - 1; i >= 1; i--) {
      const s = scopes[i]!;
      const local = s.locals.get(name);
      if (local) return { node: local, scopes: scopes.slice(0, i + 1) };
      if (s.params.some((p) => binds(p, name))) return 'param';
    }
    return undefined;
  }

  /** The values of `object.prop`, when the object is a constant map, an enum or a namespace. */
  private memberValue(object: AnyNode, prop: string, file: string, scopes: readonly Scope[], depth: number): (string | number)[] | undefined {
    const target = this.objectOf(object, file, scopes, depth + 1);
    if (!target) return undefined;
    if (target.kind === 'enum') {
      const v = target.members.get(prop);
      return v === undefined ? undefined : [v];
    }
    if (target.kind === 'namespace') {
      const b = this.program.exported(target.file, prop);
      return b?.kind === 'const' ? this.strings(b.node, b.file, [], depth + 1) : undefined;
    }
    const value = this.propertyOf(target.node, prop, target.file, depth + 1);
    return value ? this.strings(value.node, value.file, [], depth + 1) : undefined;
  }

  /** The value of a key in an object literal, spreads of constant objects included. */
  private propertyOf(obj: AnyNode, prop: string, file: string, depth: number): { node: AnyNode; file: string } | undefined {
    if (depth > 30) return undefined;
    for (const p of [...obj.properties].reverse()) {
      if (p.type === 'ObjectProperty' && keyName(p.key, p.computed) === prop) return { node: p.value, file };
      if (p.type === 'SpreadElement') {
        const inner = this.objectOf(p.argument, file, [], depth + 1);
        if (inner?.kind === 'object') {
          const found = this.propertyOf(inner.node, prop, inner.file, depth + 1);
          if (found) return found;
        }
      }
    }
    return undefined;
  }

  /** The constant object, enum or namespace an expression stands for. */
  private objectOf(expr: AnyNode, file: string, scopes: readonly Scope[], depth: number): { kind: 'object'; node: AnyNode; file: string } | { kind: 'enum'; members: Map<string, string | number> } | { kind: 'namespace'; file: string } | undefined {
    const e = unwrap(expr);
    if (!e || depth > 30) return undefined;
    if (e.type === 'ObjectExpression') return { kind: 'object', node: e, file };
    if (e.type === 'Identifier') {
      const local = this.localValue(scopes, e.name);
      if (local === 'param') return undefined;
      if (local) return this.objectOf(local.node, file, local.scopes, depth + 1);
      const b = this.program.binding(file, e.name);
      if ((b?.kind === 'object' && b.fixed) || b?.kind === 'const') return this.objectOf(b.node, b.file, [], depth + 1);
      if (b?.kind === 'enum') return { kind: 'enum', members: b.members };
      if (b?.kind === 'namespace') return { kind: 'namespace', file: b.file };
      return undefined;
    }
    if (isMember(e)) {
      const prop = memberProp(e);
      const outer = prop ? this.objectOf(e.object, file, scopes, depth + 1) : undefined;
      if (outer?.kind === 'object') {
        const value = this.propertyOf(outer.node, prop!, outer.file, depth + 1);
        return value ? this.objectOf(value.node, value.file, [], depth + 1) : undefined;
      }
      if (outer?.kind === 'namespace') {
        const b = this.program.exported(outer.file, prop!);
        if ((b?.kind === 'object' && b.fixed) || b?.kind === 'const') return this.objectOf(b.node, b.file, [], depth + 1);
        if (b?.kind === 'enum') return { kind: 'enum', members: b.members };
      }
    }
    return undefined;
  }

  /** The type and values a property can take. */
  value(expr: AnyNode | undefined, file: string, scopes: readonly Scope[], depth = 0): Value {
    const e = unwrap(expr);
    if (!e || depth > 30) return UNKNOWN;
    const fixed = (type: CatalogParam['type'], ...values: (string | number)[]): Value => ({ types: new Set([type]), values: new Set(values) });
    switch (e.type) {
      case 'StringLiteral':
        return fixed('string', e.value);
      case 'NumericLiteral':
        return fixed('number', e.value);
      case 'BooleanLiteral':
        return { types: new Set(['boolean']) };
      case 'TemplateLiteral': {
        const s = this.strings(e, file, scopes, depth + 1);
        return s ? fixed('string', ...s) : { types: new Set(['string']) };
      }
      case 'UnaryExpression':
        if (e.operator === '!') return { types: new Set(['boolean']) };
        if (e.operator === '-' || e.operator === '+') return e.argument.type === 'NumericLiteral' ? fixed('number', e.operator === '-' ? -e.argument.value : e.argument.value) : { types: new Set(['number']) };
        if (e.operator === 'typeof') return { types: new Set(['string']) };
        return UNKNOWN;
      case 'BinaryExpression':
        if (['==', '===', '!=', '!==', '<', '>', '<=', '>=', 'in', 'instanceof'].includes(e.operator)) return { types: new Set(['boolean']) };
        if (e.operator === '+') {
          const s = this.strings(e, file, scopes, depth + 1);
          if (s) return fixed('string', ...s);
          const l = this.value(e.left, file, scopes, depth + 1);
          const r = this.value(e.right, file, scopes, depth + 1);
          return { types: new Set(l.types.has('string') || r.types.has('string') ? ['string'] : l.types.has('number') && r.types.has('number') ? ['number'] : []) };
        }
        return { types: new Set(['number']) };
      case 'ConditionalExpression':
      case 'LogicalExpression': {
        const a = this.value(e.type === 'ConditionalExpression' ? e.consequent : e.left, file, scopes, depth + 1);
        const b = this.value(e.type === 'ConditionalExpression' ? e.alternate : e.right, file, scopes, depth + 1);
        // `a ?? b`, `a || b`: a can be anything when it is not nullish; keep its type, not its values.
        const values = e.type === 'ConditionalExpression' && a.values && b.values ? new Set([...a.values, ...b.values]) : undefined;
        return { types: new Set([...a.types, ...b.types]), values };
      }
      case 'CallExpression':
      case 'OptionalCallExpression': {
        const callee = unwrap(e.callee);
        if (callee?.type === 'Identifier') {
          if (callee.name === 'String') return { types: new Set(['string']) };
          if (callee.name === 'Number' || callee.name === 'parseInt' || callee.name === 'parseFloat') return { types: new Set(['number']) };
          if (callee.name === 'Boolean') return { types: new Set(['boolean']) };
        }
        if (isMember(callee)) {
          const m = memberProp(callee!);
          if (m === 'toString' || m === 'toISOString' || m === 'toLowerCase' || m === 'toUpperCase' || m === 'trim' || m === 'join' || m === 'toFixed') return { types: new Set(['string']) };
          if (m === 'includes' || m === 'some' || m === 'every' || m === 'startsWith' || m === 'endsWith' || m === 'has') return { types: new Set(['boolean']) };
          if (m === 'indexOf' || m === 'getTime' || m === 'round' || m === 'floor' || m === 'ceil' || m === 'max' || m === 'min' || m === 'now') return { types: new Set(['number']) };
        }
        return UNKNOWN;
      }
      case 'Identifier': {
        if (e.name === 'undefined') return UNKNOWN;
        const found = scopedName(e.name, scopes);
        if (found?.param) return found.param.type ? this.typeValue(found.param.type, file, depth + 1) : UNKNOWN;
        if (found?.local) return this.value(found.local, file, scopes.slice(0, found.at + 1), depth + 1);
        const b = this.program.binding(file, e.name);
        return b?.kind === 'const' ? this.value(b.node, b.file, [], depth + 1) : UNKNOWN;
      }
      case 'MemberExpression':
      case 'OptionalMemberExpression': {
        const s = this.strings(e, file, scopes, depth + 1);
        if (s) return fixed('string', ...s);
        const prop = memberProp(e);
        if (prop === 'length' || prop === 'size') return { types: new Set(['number']) };
        // options.kind, where options is a parameter typed by an object type: the member's type.
        const object = unwrap(e.object);
        if (prop && object?.type === 'Identifier') {
          const type = scopedName(object.name, scopes)?.param?.type;
          if (type) return this.memberType(type, prop, file, depth + 1);
        }
        return UNKNOWN;
      }
      default:
        return UNKNOWN;
    }
  }

  /** The type and values a TypeScript type allows. */
  typeValue(type: AnyNode | undefined, file: string, depth = 0): Value {
    if (!type || depth > 30) return UNKNOWN;
    const synthetic = type as unknown as { type: string; container: AnyNode; key: string };
    if (synthetic.type === 'MemberOfType') return this.memberType(synthetic.container, synthetic.key, file, depth + 1);
    switch (type.type) {
      case 'TSStringKeyword':
        return { types: new Set(['string']) };
      case 'TSNumberKeyword':
        return { types: new Set(['number']) };
      case 'TSBooleanKeyword':
        return { types: new Set(['boolean']) };
      case 'TSLiteralType': {
        const lit = type.literal;
        if (lit.type === 'StringLiteral') return { types: new Set(['string']), values: new Set([lit.value]) };
        if (lit.type === 'NumericLiteral') return { types: new Set(['number']), values: new Set([lit.value]) };
        if (lit.type === 'BooleanLiteral') return { types: new Set(['boolean']) };
        if (lit.type === 'TemplateLiteral' && !lit.expressions?.length) return { types: new Set(['string']), values: new Set([lit.quasis[0].value.cooked ?? '']) };
        return { types: new Set(['string']) };
      }
      case 'TSParenthesizedType':
        return this.typeValue(type.typeAnnotation, file, depth + 1);
      case 'TSUnionType': {
        const parts = type.types.filter((t: AnyNode) => t.type !== 'TSUndefinedKeyword' && t.type !== 'TSNullKeyword').map((t: AnyNode) => this.typeValue(t, file, depth + 1));
        if (!parts.length) return UNKNOWN;
        const types = new Set(parts.flatMap((p: Value) => [...p.types]));
        const values = parts.every((p: Value) => p.values) ? new Set(parts.flatMap((p: Value) => [...p.values!])) : undefined;
        return { types: types as Set<CatalogParam['type']>, values: values as Set<string | number> | undefined };
      }
      case 'TSTypeReference': {
        if (type.typeName.type !== 'Identifier') return UNKNOWN;
        const b = this.program.binding(file, type.typeName.name);
        if (b?.kind === 'type') return this.typeValue(b.node, b.file, depth + 1);
        if (b?.kind === 'enum') {
          const values = [...b.members.values()];
          return { types: new Set(values.every((v) => typeof v === 'number') ? ['number'] : ['string']), values: new Set(values) };
        }
        return UNKNOWN;
      }
      case 'TSIndexedAccessType': {
        // (typeof LIST)[number] and (typeof MAP)[keyof typeof MAP]: the values of a constant.
        let obj = type.objectType;
        while (obj.type === 'TSParenthesizedType') obj = obj.typeAnnotation;
        if (obj.type !== 'TSTypeQuery' || obj.exprName.type !== 'Identifier') return UNKNOWN;
        const b = this.program.binding(file, obj.exprName.name);
        const init = b?.kind === 'const' || (b?.kind === 'object' && b.fixed) ? unwrap(b.node) : undefined;
        if (!init || !b || !('file' in b)) return UNKNOWN;
        const items = init.type === 'ArrayExpression' ? init.elements : init.type === 'ObjectExpression' ? init.properties.map((p: AnyNode) => (p.type === 'ObjectProperty' ? p.value : undefined)) : [];
        const values = new Set<string | number>();
        for (const item of items) {
          const s = this.strings(item ?? undefined, b.file, [], depth + 1);
          if (!s) return { types: new Set(['string']) };
          for (const v of s) values.add(v);
        }
        return values.size ? { types: new Set(['string']), values } : UNKNOWN;
      }
      default:
        return UNKNOWN;
    }
  }

  /** The type of one member of an object type: a literal type, an alias, an interface, an intersection. */
  private memberType(container: AnyNode, key: string, file: string, depth: number): Value {
    if (depth > 30) return UNKNOWN;
    switch (container.type) {
      case 'TSTypeLiteral':
        for (const member of container.members) {
          if (member.type === 'TSPropertySignature' && keyName(member.key, member.computed) === key) return this.typeValue(member.typeAnnotation?.typeAnnotation, file, depth + 1);
        }
        return UNKNOWN;
      case 'TSParenthesizedType':
        return this.memberType(container.typeAnnotation, key, file, depth + 1);
      case 'TSUnionType':
        // Options | undefined: the member of the object part.
        for (const part of container.types) {
          if (part.type === 'TSUndefinedKeyword' || part.type === 'TSNullKeyword') continue;
          const v = this.memberType(part, key, file, depth + 1);
          if (v.types.size) return v;
        }
        return UNKNOWN;
      case 'TSIntersectionType':
        for (const part of container.types) {
          const v = this.memberType(part, key, file, depth + 1);
          if (v.types.size) return v;
        }
        return UNKNOWN;
      case 'TSTypeReference': {
        if (container.typeName.type !== 'Identifier') return UNKNOWN;
        const b = this.program.binding(file, container.typeName.name);
        return b?.kind === 'type' ? this.memberType(b.node, key, b.file, depth + 1) : UNKNOWN;
      }
      default:
        return UNKNOWN;
    }
  }

  /** The properties of an object passed with an event name. undefined: they cannot be read. */
  props(expr: AnyNode | undefined, file: string, scopes: readonly Scope[], depth = 0, optional = false): Props | undefined {
    const e = unwrap(expr);
    if (!e || (e.type === 'Identifier' && e.name === 'undefined')) return [];
    if (depth > 30) return undefined;
    if (e.type === 'ObjectExpression') {
      let out: PropObservation[] = [];
      let readable = true;
      // An object it cannot read may replace any key set before it.
      const unreadableSpread = () => {
        readable = false;
        out = out.map((o) => ({ ...o, overridable: true }));
      };
      for (const p of e.properties) {
        if (p.type === 'ObjectProperty') {
          const key = p.computed ? this.strings(p.key, file, scopes, depth + 1)?.[0] : keyName(p.key, false);
          if (!key) {
            unreadableSpread(); // a computed key it cannot read may be any key
            continue;
          }
          const value = unwrap(p.value);
          const isUndefined = value?.type === 'Identifier' && value.name === 'undefined';
          const v = this.value(p.value, file, scopes, depth + 1);
          out.push({ name: key, types: v.types, values: v.values, optional: optional || isUndefined });
        } else if (p.type === 'SpreadElement') {
          const arg = unwrap(p.argument);
          if (arg?.type === 'ConditionalExpression' || arg?.type === 'LogicalExpression') {
            const branches = arg.type === 'ConditionalExpression' ? [arg.consequent, arg.alternate] : [arg.right];
            for (const branch of branches) {
              const inner = this.props(branch, file, scopes, depth + 1, true);
              if (!inner || inner.incomplete) unreadableSpread();
              if (inner) out.push(...inner);
            }
            continue;
          }
          const inner = this.props(arg, file, scopes, depth + 1, optional);
          if (!inner || inner.incomplete) unreadableSpread();
          if (inner) out.push(...inner);
        }
      }
      // The keys it could read are kept; the call is listed so the audit reads the rest.
      return readable ? out : incomplete(out);
    }
    if (e.type === 'Identifier') {
      // A local object, filled in place: `const p = { screen }; if (c) p.category = c;`
      const local = this.localValue(scopes, e.name);
      if (local && local !== 'param' && unwrap(local.node)?.type === 'ObjectExpression') {
        const own = this.props(local.node, file, local.scopes, depth + 1, optional);
        const owner = local.scopes.at(-1)?.node;
        if (!own || !owner) return own;
        const all: Props = [...own, ...this.assigned(owner, e.name, file, local.scopes, depth + 1)];
        return own.incomplete ? incomplete(all) : all;
      }
    }
    if (e.type === 'Identifier' || isMember(e)) {
      const obj = this.objectOf(e, file, scopes, depth + 1);
      if (obj?.kind === 'object') return this.props(obj.node, obj.file, [], depth + 1, optional);
    }
    return undefined;
  }

  /** The properties a function body adds to a local object: `name.key = value`, each optional. */
  private assigned(fn: AnyNode, name: string, file: string, scopes: readonly Scope[], depth: number): PropObservation[] {
    const out: PropObservation[] = [];
    const visit = (node: AnyNode) => {
      if (node !== fn && isFunction(node)) return;
      const left = node.type === 'AssignmentExpression' && node.operator === '=' ? (node.left as AnyNode) : undefined;
      if (left && isMember(left) && unwrap(left.object)?.type === 'Identifier' && unwrap(left.object)!.name === name) {
        const key = memberProp(left);
        if (key) {
          const v = this.value((node as AnyNode).right, file, scopes, depth + 1);
          out.push({ name: key, types: v.types, values: v.values, optional: true });
        }
      }
      for (const k of Object.keys(node)) {
        if (SKIPPED_KEYS.has(k)) continue;
        const v = node[k];
        if (Array.isArray(v)) {
          for (const child of v) if (child && typeof child.type === 'string') visit(child);
        } else if (v && typeof v.type === 'string') visit(v);
      }
    };
    visit(fn);
    return out;
  }
}

/** The location of a node, from the app's root. */
const at = (file: string, node: AnyNode): Location => ({ file, line: node.loc?.start.line });

const TRACKING_NAME = /^(track|logEvent|capture$|sendEvent|logAnalytics|analyticsEvent)/i;

/** Extracts the event catalog from an app's code. */
export function extractCatalog(root: string, options: ExtractOptions = {}): ExtractResult {
  const program = new Program(root);
  const x = new Extractor(program, options.sinks ?? []);
  x.findWrappers();

  interface Site {
    readonly call: Call;
    readonly names: string[];
    readonly props?: PropObservation[];
    /** Some properties come from an object it could not read: they may hold any key and value. */
    readonly incomplete?: boolean;
  }
  const sites: Site[] = [];
  const unresolved: Unresolved[] = [];
  const unfollowed: ExtractResult['unfollowed'] = [];
  const providers: Record<string, ProviderStats> = {};
  const calls: ProviderStats = { found: 0, resolved: 0, unresolved: 0 };
  const source = (call: Call, node: AnyNode) => {
    const text = readFileSync(join(root, call.file), 'utf8');
    return text.slice(node.start ?? 0, node.end ?? 0).replace(/\s+/g, ' ').slice(0, 160);
  };

  for (const call of x.calls) {
    const { sink, fn } = x.classify(call);
    const spec = sink ?? (fn ? x.specs.get(fn.id) : undefined);
    if (!spec) {
      // Not a sink and not a function of the app: does it look like tracking?
      const callee = unwrap(call.node.callee);
      const name = callee?.type === 'Identifier' ? callee.name : isMember(callee) ? memberProp(callee!) : undefined;
      const first = unwrap(call.node.arguments[0]);
      if (!fn && name && TRACKING_NAME.test(name) && first && x.strings(first, call.file, call.scopes)?.every((n) => /[a-z]/i.test(n))) {
        unfollowed.push({ ...at(call.file, call.node), callee: calleeText(callee) });
      }
      continue;
    }
    const nameNode = call.node.arguments[spec.nameArg];
    const nameExpr = unwrap(nameNode);
    if (nameExpr?.type === 'Identifier') {
      const p = x.paramOf(call.scopes, nameExpr.name);
      if (p && p !== 'local' && p.fn && p.fn === call.enclosing && x.specs.has(p.fn.id)) continue; // inside a wrapper
    }
    const provider = [...spec.providers].sort().join('+');
    const stats = (providers[provider] ??= { found: 0, resolved: 0, unresolved: 0 });
    stats.found++;
    calls.found++;
    const names = nameNode?.type === 'SpreadElement' ? undefined : x.strings(nameNode, call.file, call.scopes);
    if (!names?.length) {
      stats.unresolved++;
      calls.unresolved++;
      unresolved.push({ ...at(call.file, call.node), reason: 'name', code: nameNode ? source(call, nameNode) : '(no name)' });
      continue;
    }
    stats.resolved++;
    calls.resolved++;
    const propsNode = spec.propsArg === undefined ? undefined : call.node.arguments[spec.propsArg];
    const own = x.props(propsNode, call.file, call.scopes);
    if (!own || own.incomplete) unresolved.push({ ...at(call.file, call.node), reason: 'properties', code: source(call, propsNode) });
    sites.push({ call, names, props: own ? [...spec.extra, ...own] : undefined, incomplete: own?.incomplete });
  }

  // A wrapper that adds properties it cannot read: listed once, at the wrapper.
  for (const { call, node } of x.partial) unresolved.push({ ...at(call.file, call.node), reason: 'properties', code: source(call, node) });

  // Helpers no code calls: candidates are named functions that are not components nor default exports.
  const candidates = new Set<string>();
  for (const m of program.modules.values()) {
    for (const fn of m.functions.values()) {
      const base = fn.name.split('.').at(-1)!;
      if (!fn.defaultExport && !/^[A-Z]/.test(fn.name) && !/^use[A-Z]/.test(base) && fn.name !== 'default') candidates.add(fn.id);
    }
  }
  const alive = new Set<string>();
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of candidates) {
      if (alive.has(id)) continue;
      const from = x.refs.get(id);
      if (from && [...from].some((f) => f === 'top' || !candidates.has(f) || alive.has(f))) {
        alive.add(id);
        changed = true;
      }
    }
  }
  const dead = (call: Call) => !!call.enclosing && candidates.has(call.enclosing.id) && !alive.has(call.enclosing.id);

  // Merge the sites into events.
  const byName = new Map<string, Site[]>();
  for (const site of sites) for (const name of site.names) byName.set(name, [...(byName.get(name) ?? []), site]);
  const events: CatalogEvent[] = [];
  const sources: Record<string, Location[]> = {};
  const unreferenced: string[] = [];
  const untyped: Record<string, string[]> = {};
  const mixed: Record<string, string[]> = {};
  for (const [name, list] of [...byName].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    sources[name] = list.map((s) => at(s.call.file, s.call.node));
    if (list.every((s) => dead(s.call))) unreferenced.push(name);
    const readable = list.filter((s) => s.props);
    const keys = [...new Set(readable.flatMap((s) => s.props!.map((p) => p.name)))].sort();
    const params: CatalogParam[] = keys.map((key) => {
      const seen = readable.flatMap((s) => s.props!.filter((p) => p.name === key));
      const required = readable.length === list.length && readable.every((s) => s.props!.some((p) => p.name === key && !p.optional));
      const types = new Set(seen.flatMap((p) => [...p.types]));
      if (types.size === 0) (untyped[name] ??= []).push(key);
      if (types.size > 1) (mixed[name] ??= []).push(key);
      const type: CatalogParam['type'] = types.size === 1 ? [...types][0]! : types.has('string') || types.size === 0 ? 'string' : 'number';
      // Only strings form a closed list: a number seen in the code does not close a count or a rating.
      // A call that spreads an object it could not read may send any value for a key it does not set after it.
      const fixedBy = (s: Site) => !s.incomplete || s.props!.some((p) => p.name === key && !p.overridable);
      const closed = type === 'string' && seen.length > 0 && readable.length === list.length && readable.every(fixedBy) && seen.every((p) => p.values);
      const values = closed ? [...new Set(seen.flatMap((p) => [...p.values!]))].filter((v) => typeof v === 'string') : [];
      const param: CatalogParam = { name: key, type, required };
      if (closed && values.length) param.enum = values.sort((a, b) => (String(a) < String(b) ? -1 : 1));
      return param;
    });
    events.push({ name, params });
  }

  const catalog = {
    $comment: 'Extracted from the code by `area-core catalog`. Do not edit it: run the command again.',
    version: 1 as const,
    events,
    extraction: { tool: options.tool ?? 'area-core', ...(options.sinks?.length ? { sinks: [...options.sinks] } : {}), sources, unreferenced, untyped, mixed, unresolved: unresolved.sort((a, b) => (a.file === b.file ? (a.line ?? 0) - (b.line ?? 0) : a.file < b.file ? -1 : 1)) },
  };
  return {
    catalog,
    stats: { files: program.modules.size + program.unparsed.length, unparsed: program.unparsed, calls, providers, wrappers: x.specs.size, events: events.length, unreferenced: unreferenced.length },
    unfollowed,
  };
}

/** Two catalogs define the same events: the extraction record and the comment do not count. */
export function sameEvents(a: Catalog, b: Catalog): { added: string[]; removed: string[]; changed: string[] } {
  // What a property is, whatever the order of its keys and of its values.
  const shape = (p: CatalogParam) => [p.name, p.type, p.required, p.enum ? [...p.enum].map(String).sort() : null];
  const index = (c: Catalog) => new Map(c.events.map((e) => [e.name, JSON.stringify([...e.params].sort((x, y) => (x.name < y.name ? -1 : 1)).map(shape))]));
  const ia = index(a);
  const ib = index(b);
  return {
    added: [...ib.keys()].filter((k) => !ia.has(k)),
    removed: [...ia.keys()].filter((k) => !ib.has(k)),
    changed: [...ib.keys()].filter((k) => ia.has(k) && ia.get(k) !== ib.get(k)),
  };
}

