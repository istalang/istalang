/**
 * Where a project's package copies are (proposal 18): for each copy of a dependency the root's
 * package graph holds, the folder its files are in, the mounts each copy's manifest links, and the
 * name and version that tell two copies of one package apart in a message. The root package's own
 * copy, `/pkg`, is the project root, which a project's place gives; a project with no manifest, or
 * no links, has no copies beyond it.
 *
 * - The layout is data, read off the root's manifest, its lockfile and the vendored folders
 *   (layout-reading.ts); what loads a module through it is the file loader's. A dependency's copy
 *   serves exactly its vendored files (vendor/package-files.ts), the set its hash states, so a
 *   test module or a stray file in its folder is no module of it.
 * - Several copies may share one folder (vendoring by content), so a file's module is the copy the
 *   lock lists first among those whose folder holds it most closely (`copyHolding`).
 */

import { isAbsolute, relative, sep } from 'node:path';
import type { PackageIdentity } from '../../compiler/program/program.ts';
import { noMounts, type PackageMounts } from '../../foundation/language/names/import-paths.ts';
import { type CopyPath, rootCopy } from '../../foundation/language/names/package-paths.ts';
import type { Pinned } from '../../packages/lock.ts';
import type { Problem } from '../../packages/schema/data-decoding.ts';

/** Where a dependency's copy lies: its folder, and the files of it the vendored set holds. */
export interface CopyFolder {
  readonly folder: string;
  /** Whether it is a folder of the root's repository, or one fetched from Git. */
  readonly source: Pinned['kind'];
  /** Its vendored files' `/`-separated paths (vendor/package-files.ts), which alone it serves. */
  readonly files: ReadonlySet<string>;
}

/** The package copies of a project beyond its root's own. */
export interface PackageLayout {
  /** Where each dependency's copy lies, by copy path, in the lock's order. */
  readonly copies: ReadonlyMap<CopyPath, CopyFolder>;
  /** The mounts each copy's manifest links, the root's (`/pkg`) included. */
  readonly mounts: PackageMounts;
  /** The package each copy is a copy of, by copy path, the root's included. */
  readonly identities: ReadonlyMap<CopyPath, PackageIdentity>;
  /** What is wrong with the packages, as problems of the root's manifest. */
  readonly problems: readonly Problem[];
}

/** The layout of a project with no dependencies. */
export const noPackages: PackageLayout = {
  copies: new Map(),
  mounts: noMounts,
  identities: new Map(),
  problems: [],
};

/**
 * The copy whose folder holds `file` most closely, among the root's own at `root` and `layout`'s,
 * the first in the lock's order where several share one, and the file's path from there; undefined
 * for a file under none.
 */
export function copyHolding(
  file: string,
  root: string,
  layout: PackageLayout,
): { readonly copy: CopyPath; readonly folder: string; readonly path: string } | undefined {
  let held: { readonly copy: CopyPath; readonly folder: string; readonly path: string } | undefined;
  const folders = [...layout.copies].map(([copy, { folder }]) => [copy, folder] as const);
  for (const [copy, folder] of [[rootCopy, root] as const, ...folders]) {
    const path = relative(folder, file);
    const inside =
      path !== '' && !path.startsWith(`..${sep}`) && path !== '..' && !isAbsolute(path);
    if (inside && (held === undefined || folder.length > held.folder.length)) {
      held = { copy, folder, path };
    }
  }
  return held;
}
