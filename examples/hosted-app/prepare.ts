/**
 * `npm run hosted-app:prepare [-- <folder>]`: builds the leave app into `build/`
 * (bridge/program/node.ts), which the page, the backend and the scenario load, or into `<folder>`, as
 * a test builds its own. Runs the `ista` the package installs, in the app's package.
 *
 * Two builds of `leave/app.ista` (bridge/program/world.ts `buildOf` reads them): the whole
 * program, every function a host may start kept, and its wiring, whose interface exports the constants a host reads
 * with their start keys: views.ista's `doors`, the bridge's, and the app's `app`, the platform's. A
 * build naming constants keeps only their functions as starts, so one build can't be both.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { buildFolder } from './bridge/program/node.ts';

const out = argv[2] ?? buildFolder;
const built = (name: string) => [
  '--out',
  join(out, `${name}.js`),
  '--interface',
  join(out, `${name}.json`),
];
mkdirSync(out, { recursive: true });
for (const args of [
  ['build', 'app.ista', ...built('whole')],
  ['build', 'app.ista', ...built('wiring'), '--const', 'app', '--const', 'doors'],
]) {
  const run = spawnSync('ista', args, {
    cwd: join(import.meta.dirname, 'leave'),
    stdio: 'inherit',
  });
  if (run.status !== 0) {
    throw new Error(`ista ${args.join(' ')} ended ${run.status}`);
  }
}
