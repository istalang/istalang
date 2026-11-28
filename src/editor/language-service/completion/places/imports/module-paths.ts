/**
 * The module paths an import's path may go on with (§13.1), one segment at a time: the modules in
 * the folder written so far, and the folders holding more, named with their `/`, so a folder never
 * reads as a module of its name and accepting one goes on to the modules inside. Text out of the
 * path syntax (foundation/language/names/import-paths.ts) goes on with nothing.
 *
 * - The folder written is resolved as the import's path will be, against the importing module, so
 *   it is a canonical path (`/pkg/billing`, `/std`), and what lies in it is read off the canonical
 *   paths of the modules there could be: the program's, since the editor loads every project file,
 *   and the std modules an import may name. A path relative to a module no path names (an editor's
 *   unsaved buffer) has no folder.
 * - Before any `/`, a path can only start: `./` and `../` from the importer's folder, or an
 *   absolute path from a root, which `/` alone lists.
 * - `testing` is a test module's alone (§18).
 */

import {
  isStdModuleId,
  type ModuleId,
  stdModuleId,
} from '../../../../../compiler/program/module-ids.ts';
import { programModule } from '../../../../../compiler/program/modules.ts';
import {
  importPathOf,
  resolvedImportPath,
} from '../../../../../foundation/language/names/import-paths.ts';
import { languageModules } from '../../../../../foundation/language/well-known/index.ts';
import type { Candidate } from '../../candidate.ts';
import type { Cursor } from '../../cursor.ts';

/** What a path can start with, each a folder to go on in. */
const pathStarts = ['./', '../', '/'] as const;

/** The paths going on from `written`, the path's text before the cursor. */
export function modulePathsAt(cursor: Cursor, written: string): readonly Candidate[] {
  const slash = written.lastIndexOf('/');
  if (slash === -1) {
    return pathStarts.map((name) => ({ name, subject: { kind: 'modulePath', to: 'folder' } }));
  }
  const folder = folderOf(written.slice(0, slash + 1), cursor.module);
  if (folder === undefined) {
    return [];
  }
  const segments = new Map<string, Candidate>();
  for (const path of modulePaths(cursor)) {
    if (path.length > folder.length && folder.every((name, index) => path[index] === name)) {
      const to = path.length === folder.length + 1 ? 'module' : 'folder';
      const segment = path[folder.length] ?? '';
      const name = to === 'module' ? segment : `${segment}/`;
      segments.set(name, { name, subject: { kind: 'modulePath', to } });
    }
  }
  return [...segments.values()];
}

const { testing } = languageModules;

/**
 * The segments of the canonical path of the folder `text` writes, a path ending in `/`, in the
 * module `importer`; `undefined` for one no folder is.
 */
function folderOf(text: string, importer: ModuleId): readonly string[] | undefined {
  const path = importPathOf(text);
  return path === undefined ? undefined : resolvedImportPath(importer, path)?.segments;
}

/** The canonical paths, as segments, of the modules the cursor's module may import. */
function modulePaths({
  checker: { program },
  module,
  stdModules,
}: Cursor): readonly (readonly string[])[] {
  const isTest = programModule(program, module).isTest === true;
  const std = stdModules.filter((name) => isTest || name !== testing).map(stdModuleId);
  // A module no path names (an unsaved buffer) is spelled by its URI, which starts with no `/`.
  const own = [...program.modules.keys()].filter(
    (id) => id !== module && id.startsWith('/') && !isStdModuleId(id),
  );
  return [...own, ...std].flatMap((id) => {
    const path = importPathOf(id);
    return path === undefined ? [] : [path.segments];
  });
}
