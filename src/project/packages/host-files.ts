/**
 * The JavaScript modules a manifest's programs list as their hosts (§13.2 `Program.hosts`): each is
 * named by its path as an import of the manifest names one, through the root's mounts, with its
 * extension, since a folder may hold a host in more than one language beside an `.ista` file.
 *
 * - A host is a file of the root package or of one in the root's own repository (`Source.Path`). A
 *   package fetched from Git vendors, hashes and trusts Istalang source alone (§13.2), so none of
 *   its JavaScript is there to run; nor is a file in the folder of another package nested in one a
 *   file of its own (../package-root.ts), which is to be linked first.
 * - Finding a file loads nothing: checking a manifest says whether it is there, and only `ista run`
 *   loads what the program it runs lists (cli/hosts/program-hosts.ts).
 */

import { importedPlace, importPathOf } from '../../foundation/language/names/import-paths.ts';
import type { CopyPath } from '../../foundation/language/names/package-paths.ts';
import type { NoHost } from '../../packages/schema/manifest-check.ts';
import { fileAt, type ProjectPlace } from '../file-loader.ts';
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
  place: ProjectPlace,
  files: ProjectFiles,
): HostFile | NoHost {
  const written = importPathOf(path);
  if (written?.kind !== 'absolute') {
    return 'missingHost';
  }
  const named = importedPlace(written, rootManifest, place.packages.mounts);
  const at = named === undefined ? undefined : fileAt(named, place);
  if (named === undefined || at === undefined) {
    return 'unlinkedHost';
  }
  const { file, folder, copy } = at;
  if (copy?.source === 'git') {
    return 'gitHost';
  }
  if (!files.isFile(file)) {
    return 'missingHost';
  }
  return packageFileOf(file, folder, holdsManifestIn(files)) === 'nested'
    ? 'nestedHost'
    : { file, copy: named.copy };
}
