/**
 * `npm run hosted-app:prepare [-- <folder>]`: builds the leave app into `build/`
 * (host/server/build-folder.ts), which the page, the backend and the scenario load, or into
 * `<folder>`, as a test builds its own. Runs the `ista` the package installs.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { argv } from 'node:process';
import { appFolder, buildFolder, buildRuns } from './host/server/build-folder.ts';

const out = argv[2] ?? buildFolder;
mkdirSync(out, { recursive: true });
for (const args of buildRuns(out)) {
  const run = spawnSync('ista', args, { cwd: appFolder, stdio: 'inherit' });
  if (run.status !== 0) {
    throw new Error(`ista ${args.join(' ')} ended ${run.status}`);
  }
}
