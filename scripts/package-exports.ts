/**
 * package.json's `exports`, read once for what derives from them: the build's entries
 * (tsdown.config.ts), the quick tier's sources for the package's name (test/package-sources.ts) and
 * the test of what the package ships (test/exports.slow.test.ts). A new export is a line of
 * package.json and nothing else.
 */

import { readFileSync } from 'node:fs';

/** One subpath of package.json's `exports`: its declarations and its JavaScript, under `dist/`. */
interface PackageExport {
  readonly types: string;
  readonly default: string;
}

interface Manifest {
  readonly name: string;
  readonly exports: Readonly<Record<string, PackageExport>>;
}

/** The package's folder. */
export const packageRoot = new URL('../', import.meta.url);

/** package.json's name and `exports`. */
export function packageManifest(): Manifest {
  return JSON.parse(readFileSync(new URL('package.json', packageRoot), 'utf8')) as Manifest;
}

const builtModule = /^\.\/dist\/(?<module>.*)\.js$/u;

/** The source each export is built from, `src/…` from the package's folder, by its subpath. */
export function exportSources(): ReadonlyMap<string, string> {
  return new Map(
    Object.entries(packageManifest().exports).map(([subpath, { default: built }]) => {
      const module = builtModule.exec(built)?.groups?.module;
      if (module === undefined) {
        throw new Error(`package.json's export ${subpath} is no module of dist/: ${built}`);
      }
      return [subpath, `src/${module}.ts`];
    }),
  );
}
