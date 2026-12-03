/**
 * One version everywhere: the npm package's. The plugin, the marketplace and every pinned
 * `@igniters/area-core@<version>` in the repo (plugin, skills, docs) must name it, or the plugin
 * would call another version than the one released. With `--tag <ref>`, the release tag too.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { tag: { type: 'string' } } });
const version: string = JSON.parse(readFileSync('package.json', 'utf8')).version;
const problems: string[] = [];

const plugin = JSON.parse(readFileSync('plugin/.claude-plugin/plugin.json', 'utf8'));
if (plugin.version !== version) problems.push(`plugin/.claude-plugin/plugin.json version is ${plugin.version}`);
const marketplace = JSON.parse(readFileSync('.claude-plugin/marketplace.json', 'utf8'));
if (marketplace.metadata?.version !== version) problems.push(`.claude-plugin/marketplace.json metadata.version is ${marketplace.metadata?.version}`);
if (values.tag !== undefined && values.tag !== `v${version}`) problems.push(`the tag is ${values.tag}`);

// Every pinned version in the tracked files (the lockfile names the package by its workspace).
const grep = spawnSync('git', ['grep', '-n', '-I', '-o', '-E', '@igniters/area-core@[0-9]+\\.[0-9]+\\.[0-9]+[^ "`)]*', '--', '.', ':!yarn.lock'], { encoding: 'utf8' });
if (grep.status !== 0 && grep.status !== 1) {
  console.error(`✘ git grep failed: ${grep.stderr}`);
  process.exit(2);
}
let pins = 0;
for (const line of grep.stdout.split('\n').filter(Boolean)) {
  pins++;
  const pinned = line.slice(line.lastIndexOf('@') + 1);
  if (pinned !== version) problems.push(`${line.split(':').slice(0, 2).join(':')} pins ${pinned}`);
}

if (problems.length) {
  console.error(`✘ not every place names ${version}, the version of package.json:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`✔ ${version} everywhere: package, plugin, marketplace and ${pins} pinned commands${values.tag ? `, tag ${values.tag}` : ''}`);
