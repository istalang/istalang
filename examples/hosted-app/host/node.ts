/**
 * An app's build on disk, as a Node host reads it (build.ts), made by the `ista` on PATH as npm
 * scripts and tests run it.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LiveProgram } from 'istalang/live';
import { type Build, buildOf } from './build.ts';

/** Builds the app in the package folder `app` into `out`, as `app.js` and `app.json`. */
export function buildApp(app: string, out: string): void {
  mkdirSync(out, { recursive: true });
  const args = ['build', 'app.ista', '--out', join(out, 'app.js')];
  const run = spawnSync('ista', [...args, '--interface', join(out, 'app.json'), '--const', 'app'], {
    cwd: app,
    encoding: 'utf8',
  });
  if (run.status !== 0) {
    throw new Error(`ista ${args.join(' ')} ended ${run.status}: ${run.stderr}`);
  }
}

/** The build `buildApp` wrote into `folder`. */
export async function loadBuild(folder: string): Promise<Build> {
  const module = (await import(pathToFileURL(join(folder, 'app.js')).href)) as {
    readonly default: LiveProgram;
  };
  return buildOf(module.default, JSON.parse(readFileSync(join(folder, 'app.json'), 'utf8')));
}
