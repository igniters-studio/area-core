/**
 * area-core is agnostic: no product of the studio that built it enters the repo, by name or path.
 * Fails when `git grep -i` finds one of the names below in a tracked or staged file. The names are
 * spelled in pieces so that this file does not match itself.
 */
import { spawnSync } from 'node:child_process';

const NAMES = [['super', 'track'].join('')];

let found = false;
for (const name of NAMES) {
  const grep = spawnSync('git', ['grep', '-n', '-i', '--cached', '-I', '-e', name], { encoding: 'utf8' });
  if (grep.status === 0) {
    found = true;
    process.stderr.write(`✘ "${name}" appears in the repo:\n${grep.stdout}`);
  } else if (grep.status !== 1) {
    process.stderr.write(`✘ git grep failed: ${grep.stderr}`);
    process.exit(2);
  }
}
if (found) process.exit(1);
console.log(`✔ none of ${NAMES.length} reserved name(s) appears in the repo`);
