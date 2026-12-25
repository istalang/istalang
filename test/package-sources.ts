/**
 * The package's exports as the sources they are built from, for the quick project, which builds
 * nothing: an example or the site imports the package by its name, as its users do, and in a quick
 * test that name would otherwise be whatever an earlier build left in `dist/`, or nothing. The slow
 * project keeps the name's own meaning, the build it has just made.
 *
 * Derived from package.json's `exports`, so a new export needs no line here.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** One subpath of package.json's `exports`: its declarations and its JavaScript, under `dist/`. */
interface PackageExport {
  readonly types: string;
  readonly default: string;
}

interface Manifest {
  readonly name: string;
  readonly exports: Readonly<Record<string, PackageExport>>;
}

/** One name vitest resolves elsewhere (its `alias`). */
interface Alias {
  readonly find: RegExp;
  readonly replacement: string;
}

/** The package's folder. */
export const packageRoot = new URL('../', import.meta.url);

/** package.json's name and `exports`, the one reading of them for tests. */
export function packageManifest(): Manifest {
  return JSON.parse(readFileSync(new URL('package.json', packageRoot), 'utf8')) as Manifest;
}

const builtModule = /^\.\/dist\/(?<module>.*)\.js$/u;

/** Each `<package>/<export>` resolved to its source module under `src/`. */
export function packageSources(): readonly Alias[] {
  const { name, exports } = packageManifest();
  return Object.entries(exports).map(([subpath, { default: built }]) => {
    const module = builtModule.exec(built)?.groups?.module;
    if (module === undefined) {
      throw new Error(`package.json's export ${subpath} is no module of dist/: ${built}`);
    }
    return {
      find: new RegExp(`^${name}${subpath.slice(1)}$`, 'u'),
      replacement: fileURLToPath(new URL(`src/${module}.ts`, packageRoot)),
    };
  });
}
