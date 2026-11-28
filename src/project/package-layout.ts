/**
 * Where a project's package copies are (proposal 18): for each copy of a dependency the root's
 * package graph holds, the folder its files are in, the mounts each copy's manifest links, and the
 * name and version that tell two copies of one package apart in a message. The root package's own
 * copy, `/pkg`, is the project root, which a project's place gives; a project with no manifest, or
 * no links, has no copies beyond it.
 *
 * - The layout is data, read off the root's manifest, its lockfile and the vendored manifests
 *   (layout-reading.ts); what loads a module through it is the file loader's.
 * - Several copies may share one folder (vendoring by content), so a file's module is the copy the
 *   lock lists first among those whose folder holds it most closely (`copyHolding`).
 */

import { isAbsolute, relative, sep } from 'node:path';
import { noMounts, type PackageMounts } from '../compiler/program/module-ids.ts';
import type { Problem } from '../packages/schema/data-decoding.ts';

/** The package copies of a project beyond its root's own. */
export interface PackageLayout {
  /** The folder of each dependency's copy, by copy path, in the lock's order. */
  readonly folders: ReadonlyMap<string, string>;
  /** The mounts each copy's manifest links, the root's (`/pkg`) included. */
  readonly mounts: PackageMounts;
  /** Each copy's package name and version (`github.com/owner/forms 1.7.0`), by copy path. */
  readonly labels: ReadonlyMap<string, string>;
  /** What is wrong with the packages, as problems of the root's manifest. */
  readonly problems: readonly Problem[];
}

/** The layout of a project with no dependencies. */
export const noPackages: PackageLayout = {
  folders: new Map(),
  mounts: noMounts,
  labels: new Map(),
  problems: [],
};

/**
 * The copy among `layout`'s, or `rootCopy` at `root`, whose folder holds `file` most closely, and
 * the file's path from there; undefined for a file under none.
 */
export function copyHolding(
  file: string,
  root: string,
  rootCopy: string,
  layout: PackageLayout,
): { readonly copy: string; readonly folder: string; readonly path: string } | undefined {
  let held: { readonly copy: string; readonly folder: string; readonly path: string } | undefined;
  for (const [copy, folder] of [[rootCopy, root] as const, ...layout.folders]) {
    const path = relative(folder, file);
    const inside =
      path !== '' && !path.startsWith(`..${sep}`) && path !== '..' && !isAbsolute(path);
    if (inside && (held === undefined || folder.length > held.folder.length)) {
      held = { copy, folder, path };
    }
  }
  return held;
}
