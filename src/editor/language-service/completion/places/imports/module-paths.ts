/**
 * The module paths an import's path may go on with (§13.1), one name at a time: the modules in the
 * folder written so far, and the folders holding more, named with their `/`, so a folder never
 * reads as a module of its name and accepting one goes on to the modules inside. Text out of the
 * path syntax (foundation/language/names/import-paths.ts) goes on with nothing.
 *
 * A project module's id holds its path from the project root (module-ids.ts), so the folder is
 * found among the project's modules by that path: from the root, or for a relative path from the
 * importer's folder, which can't climb above the root, where no project module is. The editor loads
 * every project file into the program, so the program's modules are the project's; a module no
 * path names (an editor's unsaved buffer) is none, and has no folder to climb from.
 * Std modules have one-name paths and no folders; `testing` is a test module's alone (§18).
 */

import { type ModuleId, projectPathOf } from '../../../../../compiler/program/module-ids.ts';
import { programModule } from '../../../../../compiler/program/modules.ts';
import type { Program } from '../../../../../compiler/program/program.ts';
import { importPathOf } from '../../../../../foundation/language/names/import-paths.ts';
import { languageModules } from '../../../../../foundation/language/well-known/index.ts';
import type { Candidate } from '../../candidate.ts';
import type { Cursor } from '../../cursor.ts';

/** The paths going on from `written`, the path's text before the cursor. */
export function modulePathsAt(
  { checker: { program }, module, stdModules }: Cursor,
  written: string,
): readonly Candidate[] {
  const slash = written.lastIndexOf('/');
  const importer = programModule(program, module);
  const folder = slash === -1 ? [] : folderOf(written.slice(0, slash), projectPathOf(module));
  if (folder === undefined) {
    return [];
  }
  const segments = new Map<string, Candidate>();
  for (const path of projectPaths(program, module)) {
    if (path.length > folder.length && folder.every((name, index) => path[index] === name)) {
      const to = path.length === folder.length + 1 ? 'module' : 'folder';
      const segment = path[folder.length] ?? '';
      const name = to === 'module' ? segment : `${segment}/`;
      segments.set(name, { name, subject: { kind: 'modulePath', to } });
    }
  }
  const std = slash === -1 ? stdModules.filter((name) => importer.isTest || name !== testing) : [];
  return [
    ...std.map((name): Candidate => ({ name, subject: { kind: 'modulePath', to: 'module' } })),
    ...segments.values(),
  ];
}

const { testing } = languageModules;

/**
 * The names, from the project root, of the folder `text` writes in the module at `importer` from
 * the root; `undefined` for a relative path in a module no project path names.
 */
function folderOf(text: string, importer: string | undefined): readonly string[] | undefined {
  const path = importPathOf(text);
  if (path === undefined || path.climbs.length === 0) {
    return path?.names;
  }
  if (importer === undefined) {
    return undefined;
  }
  const folder = importer.split('/').slice(0, -1);
  for (const climb of path.climbs) {
    if (climb === '..' && folder.pop() === undefined) {
      return undefined;
    }
  }
  return [...folder, ...path.names];
}

/** The paths from the project root, as names, of the project's modules but `importer`. */
function projectPaths(program: Program, importer: ModuleId): readonly (readonly string[])[] {
  return [...program.modules.keys()].flatMap((id) => {
    const path = projectPathOf(id);
    return path === undefined || id === importer ? [] : [path.split('/')];
  });
}
