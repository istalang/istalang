/**
 * The package's exports as the sources they are built from, for the quick project, which builds
 * nothing: an example or the site imports the package by its name, as its users do, and in a quick
 * test that name would otherwise be whatever an earlier build left in `dist/`, or nothing. The slow
 * project keeps the name's own meaning, the build it has just made.
 *
 * Derived from package.json's `exports`, so a new export needs no line here.
 */

import { fileURLToPath } from 'node:url';
import { exportSources, packageManifest, packageRoot } from '../scripts/package-exports.ts';

/** One name vitest resolves elsewhere (its `alias`). */
interface Alias {
  readonly find: RegExp;
  readonly replacement: string;
}

/** Each `<package>/<export>` resolved to its source module under `src/`. */
export function packageSources(): readonly Alias[] {
  const { name } = packageManifest();
  return [...exportSources()].map(([subpath, source]) => ({
    find: new RegExp(`^${name}${subpath.slice(1)}$`, 'u'),
    replacement: fileURLToPath(new URL(source, packageRoot)),
  }));
}
