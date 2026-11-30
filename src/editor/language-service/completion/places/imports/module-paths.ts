/**
 * The module paths an import's path may go on with (§13.1), one segment at a time: the modules in
 * the folder written so far, and the folders holding more, named with their `/`, so a folder never
 * reads as a module of its name and accepting one goes on to the modules inside. Text out of the
 * path syntax (foundation/language/names/import-paths.ts) goes on with nothing.
 *
 * - The folder written is resolved as the import's path will be, against the importing module and
 *   through its package's mounts (the program's), so it is a place in a package copy
 *   (`/pkg/billing`, `/std`, `/lib/forms`), and what lies in it is read off the places of the
 *   modules there could be: the program's, since the editor loads every project file, and the std
 *   modules an import may name. A path relative to a module no path names (an editor's unsaved
 *   buffer) has no folder.
 * - Before any `/`, a path can only start: `./` and `../` from the importer's folder, or an
 *   absolute path from a root. `/` lists the roots, `pkg/` and `std/` and those the importer's
 *   package mounts under, and a mount's root alone (`/lib/`) the names mounted there.
 * - `testing` is a test module's alone (§18), and a module internal to a package (`_`, proposal 18)
 *   that package's alone.
 */

import {
  isStdModuleId,
  type ModuleId,
  packageOfModule,
  stdModuleId,
} from '../../../../../compiler/program/module-ids.ts';
import {
  inOnePackage,
  isInternalModule,
  programModule,
} from '../../../../../compiler/program/modules.ts';
import type { Program } from '../../../../../compiler/program/program.ts';
import {
  fixedRootOf,
  type ImportPath,
  importPathOf,
  type ModulePlace,
  modulePlaceOf,
  placeOfImport,
  resolvedImportPath,
} from '../../../../../foundation/language/names/import-paths.ts';
import { type Mount, mountParts } from '../../../../../foundation/language/names/package-paths.ts';
import { packageRoot, stdRoot } from '../../../../../foundation/language/names/path-segments.ts';
import { languageModules } from '../../../../../foundation/language/well-known/index.ts';
import type { Candidate } from '../../candidate.ts';
import type { Cursor } from '../../cursor.ts';

/** What a path can start with, each a folder to go on in. */
const pathStarts = ['./', '../', '/'] as const;

/** The paths going on from `written`, the path's text before the cursor. */
export function modulePathsAt(cursor: Cursor, written: string): readonly Candidate[] {
  const segment = segmentStart(written);
  if (segment === 0) {
    return pathStarts.map((name) => next(name, 'folder'));
  }
  const folder = importPathOf(written.slice(0, segment));
  if (folder === undefined) {
    return [];
  }
  const [root, ...below] = folder.kind === 'absolute' ? folder.segments : [];
  if (folder.kind === 'absolute' && root === undefined) {
    return rootsFor(cursor);
  }
  if (root !== undefined && below.length === 0 && fixedRootOf(root) === undefined) {
    return mountedUnder(cursor.checker.program, cursor.module, root);
  }
  const place = placeOf(cursor.checker.program, cursor.module, folder);
  return place === undefined ? [] : inFolder(place, importablePlaces(cursor));
}

/**
 * Where the segment being written starts in `written`, the path's text before the cursor: after
 * its last `/`; before any, the path's start, as what a path starts with is offered whole.
 */
export function segmentStart(written: string): number {
  return written.lastIndexOf('/') + 1;
}

function next(name: string, to: 'module' | 'folder'): Candidate {
  return { name, subject: { kind: 'modulePath', to } };
}

/** The mounts `importer`'s package links (`/lib/forms`). */
function mountsOf(program: Program, importer: ModuleId): readonly Mount[] {
  return [...(program.mounts.get(packageOfModule(importer))?.keys() ?? [])];
}

/** What `/` goes on with: the fixed roots holding importable modules, then the mounts' roots. */
function rootsFor(cursor: Cursor): readonly Candidate[] {
  const own = packageOfModule(cursor.module);
  const places = importablePlaces(cursor);
  const roots = [
    ...(places.some(({ copy }) => copy === own) ? [packageRoot] : []),
    ...(places.some(({ copy }) => copy === stdRoot) ? [stdRoot] : []),
    ...mountsOf(cursor.checker.program, cursor.module).map((mount) => `/${mountParts(mount).root}`),
  ];
  return [...new Set(roots)].map((root) => next(`${root.slice(1)}/`, 'folder'));
}

/** The names `importer`'s package mounts under `root`, each a folder of a copy's modules. */
function mountedUnder(program: Program, importer: ModuleId, root: string): readonly Candidate[] {
  return mountsOf(program, importer).flatMap((mount) => {
    const parts = mountParts(mount);
    return parts.root === root ? [next(`${parts.name}/`, 'folder')] : [];
  });
}

/**
 * The place of `folder`, a folder an import writes in the module `importer`, through its
 * package's mounts; `undefined` for one no folder is.
 */
function placeOf(
  program: Program,
  importer: ModuleId,
  folder: ImportPath,
): ModulePlace | undefined {
  const target = resolvedImportPath(importer, folder);
  return target === undefined ? undefined : placeOfImport(target, program.mounts);
}

/** What the modules at `places` go on with from `folder`, by one segment, each name once. */
function inFolder(folder: ModulePlace, places: readonly ModulePlace[]): readonly Candidate[] {
  const found = new Map<string, Candidate>();
  for (const { copy, path } of places) {
    const inside =
      copy === folder.copy &&
      path.length > folder.path.length &&
      folder.path.every((name, index) => path[index] === name);
    if (inside) {
      const segment = path[folder.path.length] ?? '';
      const candidate =
        path.length === folder.path.length + 1
          ? next(segment, 'module')
          : next(`${segment}/`, 'folder');
      found.set(candidate.name, candidate);
    }
  }
  return [...found.values()];
}

const { testing } = languageModules;

/** The places of the modules the cursor's module may import. */
function importablePlaces({
  checker: { program },
  module,
  stdModules,
}: Cursor): readonly ModulePlace[] {
  const isTest = programModule(program, module).isTest === true;
  const std = stdModules.filter((name) => isTest || name !== testing).map(stdModuleId);
  const own = [...program.modules.keys()].filter((id) => id !== module && !isStdModuleId(id));
  const visible = (id: ModuleId) => !isInternalModule(id) || inOnePackage(module, id);
  return [...own, ...std].filter(visible).flatMap((id) => {
    const place = modulePlaceOf(id);
    return place === undefined ? [] : [place];
  });
}
