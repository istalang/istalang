/**
 * The JavaScript modules a manifest's programs list as their hosts (§13.2 `Program.hosts`): each is
 * named by its path as an import of the manifest names one, through the root's mounts, with its
 * extension, since a folder may hold a host in more than one language beside an `.ista` file.
 *
 * - A host is a file of the root package or of one in the root's own repository (`Source.Path`). A
 *   package fetched from Git vendors, hashes and trusts Istalang source alone (§13.2), so none of
 *   its JavaScript is there to run; nor is a file in the folder of another package nested in one,
 *   `vendor/` included, one of its own (../package-root.ts).
 * - Finding a file loads nothing: checking a manifest says whether it is there, and only `ista run`
 *   loads what the program it runs lists (cli/host-module.ts).
 */

import { join } from 'node:path';
import {
  importPathOf,
  placeOfImport,
  resolvedImportPath,
} from '../../foundation/language/names/import-paths.ts';
import { type CopyPath, rootCopy, stdCopy } from '../../foundation/language/names/package-paths.ts';
import type { NoHost } from '../../packages/schema/manifest-check.ts';
import type { ProjectPlace } from '../file-loader.ts';
import { holdsManifestIn, packageFileOf, rootManifest } from '../package-root.ts';
import type { ProjectFiles } from '../project-files.ts';

/** A host module's file, and the package copy it belongs to, whose names its externs' keys use. */
export interface HostFile {
  readonly file: string;
  readonly copy: CopyPath;
}

/** The file of the host the root's manifest names `path`, of the project at `place`; or why none is. */
export function hostFileOf(
  path: string,
  { root, packages }: Pick<ProjectPlace, 'root' | 'packages'>,
  files: ProjectFiles,
): HostFile | NoHost {
  const written = importPathOf(path);
  const target =
    written?.kind === 'absolute' ? resolvedImportPath(rootManifest, written) : undefined;
  if (target === undefined || (target.kind === 'place' && target.copy === stdCopy)) {
    return 'missingHost';
  }
  const at = placeOfImport(target, packages.mounts);
  if (at === undefined) {
    return 'unlinkedHost';
  }
  const copy = packages.copies.get(at.copy);
  if (copy?.source === 'git') {
    return 'gitHost';
  }
  const folder = at.copy === rootCopy ? root : copy?.folder;
  if (folder === undefined) {
    return 'unlinkedHost';
  }
  const file = join(folder, ...at.path);
  return files.isFile(file) && packageFileOf(file, folder, holdsManifestIn(files)) === 'own'
    ? { file, copy: at.copy }
    : 'missingHost';
}
