/**
 * The app's build on disk, which `hosted-app:prepare` writes (prepare.ts) into the example's
 * gitignored `build/` and a Node host loads (world.ts `Build`). The page imports the same files at
 * bundle time instead.
 *
 * Two builds of `leave/app.ista` (world.ts `buildOf` reads them): the whole program, every function a
 * host may start kept, and its wiring, whose interface exports the `app` and `doors` constants with
 * their start keys. A build naming the constants keeps only their functions as starts, so one build
 * can't be both.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LiveProgram } from 'istalang/live';
import { type Build, buildOf } from '../world.ts';

/** The app's package, which every `ista build` runs in. */
export const appFolder = join(import.meta.dirname, '../../leave');

/** Where `hosted-app:prepare` writes the build. */
export const buildFolder = join(import.meta.dirname, '../../build');

/** The `ista` arguments of each build, writing into `out`. */
export const buildRuns = (out: string): readonly (readonly string[])[] => [
  ['build', 'app.ista', '--out', join(out, 'whole.js'), '--interface', join(out, 'whole.json')],
  [
    'build',
    'app.ista',
    '--out',
    join(out, 'wiring.js'),
    '--interface',
    join(out, 'wiring.json'),
    '--const',
    'app',
    '--const',
    'doors',
  ],
];

const interfaceIn = (folder: string, name: string): unknown =>
  JSON.parse(readFileSync(join(folder, name), 'utf8'));

/** The build in `folder`, its program imported from there. */
export async function loadBuild(folder: string): Promise<Build> {
  const module = (await import(pathToFileURL(join(folder, 'whole.js')).href)) as {
    readonly default: LiveProgram;
  };
  return buildOf(
    module.default,
    interfaceIn(folder, 'whole.json'),
    interfaceIn(folder, 'wiring.json'),
  );
}
