/**
 * An app's build on disk (build.ts), made by the `ista` on PATH, as npm scripts and tests run it.
 */

import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import type { LiveProgram } from 'istalang/live';
import type { Build } from './build.ts';

const execute = promisify(execFile);

/** Builds the app in the package folder `app` into `out`, as `app.js`. */
export async function buildApp(app: string, out: string): Promise<void> {
  mkdirSync(out, { recursive: true });
  await execute('ista', ['build', 'app.ista', '--out', join(out, 'app.js')], { cwd: app });
}

/** The build `buildApp` wrote into `folder`. */
export async function loadBuild(folder: string): Promise<Build> {
  const module = (await import(pathToFileURL(join(folder, 'app.js')).href)) as {
    readonly default: LiveProgram;
  };
  return { program: module.default };
}
