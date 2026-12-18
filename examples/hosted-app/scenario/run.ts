/**
 * `npm run hosted-app:scenario`: plays the scenario over the build `hosted-app:prepare` wrote, on
 * the runtime the package installs (this checkout's, built), its tabs reaching the server
 * in-process, printing each step as console.log would, to stdout.
 */

import { stdout } from 'node:process';
import { format } from 'node:util';
import { buildFolder, loadBuild } from '../host/server/build-folder.ts';
import { inProcess, scenario, scenarioWorld } from './scenario.ts';

await scenario(inProcess(scenarioWorld(await loadBuild(buildFolder))), (...parts) => {
  stdout.write(`${format(...parts)}\n`);
});
