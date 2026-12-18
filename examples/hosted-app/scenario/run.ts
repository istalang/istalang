/**
 * `npm run hosted-app:scenario`: plays the scenario over the build `hosted-app:prepare` wrote, on
 * the runtime the package installs (this checkout's, built), printing each step as console.log
 * would, to stdout.
 */

import { stdout } from 'node:process';
import { format } from 'node:util';
import { buildFolder, loadBuild } from '../host/server/build-folder.ts';
import { scenario, scenarioWorld } from './scenario.ts';

await scenario(scenarioWorld(await loadBuild(buildFolder)), (...parts) => {
  stdout.write(`${format(...parts)}\n`);
});
