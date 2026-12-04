/**
 * One version everywhere: the npm package's. The plugin, the marketplace, the version line of each
 * README, the changelog and every pinned `@igniters/area-core@<version>` in the repo (plugin,
 * skills, docs) must name it, or the plugin would call another version than the one released.
 * The README line also names the pinned AREA version. With `--tag <ref>`, the release tag too.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { tag: { type: 'string' } } });
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version: string = pkg.version;
const area: string = pkg.dependencies['area-framework'];
const problems: string[] = [];

const plugin = JSON.parse(readFileSync('plugin/.claude-plugin/plugin.json', 'utf8'));
if (plugin.version !== version) problems.push(`plugin/.claude-plugin/plugin.json version is ${plugin.version}`);
const marketplace = JSON.parse(readFileSync('.claude-plugin/marketplace.json', 'utf8'));
if (marketplace.metadata?.version !== version) problems.push(`.claude-plugin/marketplace.json metadata.version is ${marketplace.metadata?.version}`);
if (values.tag !== undefined && values.tag !== `v${version}`) problems.push(`the tag is ${values.tag}`);

// The version line under each README's title: `v<version>` · AREA `<area>`.
for (const readme of ['README.md', 'README.fr.md']) {
  const line = /^`v([^`]+)` · AREA `([^`]+)`/m.exec(readFileSync(readme, 'utf8'));
  if (!line) problems.push(`${readme} has no version line (\`v<version>\` · AREA \`<version>\`)`);
  else {
    if (line[1] !== version) problems.push(`${readme} version line names v${line[1]}`);
    if (line[2] !== area) problems.push(`${readme} version line names AREA ${line[2]}, the package pins ${area}`);
  }
}

// The changelog section the release publishes as its notes, read as release.yml reads it: from its
// heading to the next heading or the link references. It must say something: the release job runs
// after npm publish, too late to fail on empty notes.
const changelog = readFileSync('CHANGELOG.md', 'utf8').split('\n');
const heading = changelog.findIndex((l) => l.startsWith(`## [${version}] - `));
if (heading === -1) problems.push(`CHANGELOG.md has no section "## [${version}] - <date>"`);
else {
  const next = changelog.findIndex((l, i) => i > heading && (l.startsWith('## [') || (l.startsWith('[') && l.includes(']: '))));
  const notes = changelog.slice(heading + 1, next === -1 ? undefined : next);
  if (!notes.some((l) => l.trim())) problems.push(`CHANGELOG.md section ${version} has no notes`);
}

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
console.log(`✔ ${version} everywhere: package, plugin, marketplace, READMEs (AREA ${area}), changelog and ${pins} pinned commands${values.tag ? `, tag ${values.tag}` : ''}`);
