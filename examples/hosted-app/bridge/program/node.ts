/**
 * An app's build on disk: `buildApp` writes one (two `ista build`s of the app's `app.ista`, which
 * world.ts `buildOf` reads), `hosted-app:prepare` the leave app's into the example's gitignored
 * `build/` (prepare.ts), which a Node host loads; the page bundles the same files (page.ts).
 *
 * The whole program keeps every function a host may start; the wiring's interface exports the
 * app's `app` constant (contract/app.ista) with its start keys. A build naming constants keeps only
 * their functions as starts, so one build can't be both. It runs the `ista` on PATH: the package's,
 * as npm scripts and tests run.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LiveProgram } from 'istalang/live';
import { type Build, buildOf } from './world.ts';

/** Where `hosted-app:prepare` writes the build. */
export const buildFolder = join(import.meta.dirname, '../../build');

/** Builds the app whose package is `app` (holding its `app.ista`) into `out`. */
export function buildApp(app: string, out: string): void {
  const built = (name: string) => [
    '--out',
    join(out, `${name}.js`),
    '--interface',
    join(out, `${name}.json`),
  ];
  mkdirSync(out, { recursive: true });
  for (const args of [
    ['build', 'app.ista', ...built('whole')],
    ['build', 'app.ista', ...built('wiring'), '--const', 'app'],
  ]) {
    const run = spawnSync('ista', args, { cwd: app, encoding: 'utf8' });
    if (run.status !== 0) {
      throw new Error(`ista ${args.join(' ')} ended ${run.status}: ${run.stderr}`);
    }
  }
}

/** The build in `folder`, its program imported from there. */
export async function loadBuild(folder: string): Promise<Build> {
  const read = (name: string): unknown => JSON.parse(readFileSync(join(folder, name), 'utf8'));
  const program = (await import(pathToFileURL(join(folder, 'whole.js')).href)) as {
    readonly default: LiveProgram;
  };
  return buildOf(program.default, read('whole.json'), read('wiring.json'));
}
