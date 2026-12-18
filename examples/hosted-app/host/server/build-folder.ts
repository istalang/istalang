/**
 * The app's build on disk, which `hosted-app:prepare` writes (prepare.ts) into the example's
 * gitignored `build/` and a Node host loads (world.ts `Build`). The page imports the same files at
 * bundle time instead.
 *
 * Two builds of `leave/app.ista`: the whole program, every function a host may start kept, and its
 * wiring, whose interface exports the `app` and `doors` constants with their start keys. A build
 * naming the constants keeps only their functions as starts, so one build can't be both.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { LiveProgram } from 'istalang/live';
import type { AppSlots, Build, Doors } from '../world.ts';

/** The app's package, which every `ista build` runs in. */
export const appFolder = fileURLToPath(new URL('../../leave/', import.meta.url));

/** Where `hosted-app:prepare` writes the build. */
export const buildFolder = fileURLToPath(new URL('../../build/', import.meta.url));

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

/** What `ista build --interface` writes, as far as a host reads it. */
interface InterfaceFile {
  readonly body: {
    readonly externs: readonly { readonly key: string }[];
    readonly constants?: Readonly<Record<string, { readonly value: unknown }>>;
  };
}

/** The constants the wiring build exports (`--const app --const doors`), by qualified name. */
const wired = { app: '/pkg/app.app', doors: '/lib/appkit/views.doors' };

/** The constant `name` of `wiring`. */
function constantOf(wiring: InterfaceFile, name: string): unknown {
  const constant = wiring.body.constants?.[name];
  if (constant === undefined) {
    throw new Error(`The wiring build exports no constant ${name}.`);
  }
  return constant.value;
}

const interfaceIn = (folder: string, name: string) =>
  JSON.parse(readFileSync(join(folder, name), 'utf8')) as InterfaceFile;

/** The build in `folder`, its program imported from there. */
export async function loadBuild(folder: string): Promise<Build> {
  const module = (await import(pathToFileURL(join(folder, 'whole.js')).href)) as {
    readonly default: LiveProgram;
  };
  const wiring = interfaceIn(folder, 'wiring.json');
  return {
    live: module.default,
    externs: interfaceIn(folder, 'whole.json').body.externs.map(({ key }) => key),
    app: constantOf(wiring, wired.app) as AppSlots,
    doors: constantOf(wiring, wired.doors) as Doors,
  };
}
