/**
 * The app's build on disk, which `hosted-app:prepare` writes (prepare.ts) into the example's
 * gitignored `build/` and a Node host loads (world.ts `buildOf`); the page bundles the same files
 * (page.ts).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LiveProgram } from 'istalang/live';
import { type Build, buildOf } from './world.ts';

/** Where `hosted-app:prepare` writes the build. */
export const buildFolder = join(import.meta.dirname, '../../build');

/** The build in `folder`, its program imported from there. */
export async function loadBuild(folder: string): Promise<Build> {
  const read = (name: string): unknown => JSON.parse(readFileSync(join(folder, name), 'utf8'));
  const program = (await import(pathToFileURL(join(folder, 'whole.js')).href)) as {
    readonly default: LiveProgram;
  };
  return buildOf(program.default, read('whole.json'), read('wiring.json'));
}
