/**
 * The program an editor sees: the whole project, as `ista check` loads it, with the editor's open
 * documents over their files. An open document counts as a root too, so a file not saved yet, or
 * one outside the project, is still checked.
 *
 * - An unsaved buffer (VS Code's `untitled:` documents) is a root of its own, a module no file
 *   holds and no import path names (identified by its URI): its imports name modules from the
 *   project root, as it has no folder to climb from.
 * - Any other document that isn't a file (a std module shown read-only) is left to the features
 *   that need no program, as the program holds that module under its own id already.
 *
 * - The project's packages are laid out by its files as the editor has them (`editorView`): its
 *   manifest and lockfile, open or not, decide them, and they place every open document, a
 *   dependency's vendored file among them. That view is derived once per set of open texts, which
 *   the program and the documents (locations.ts) both read, so they never disagree.
 *
 * Sources are found again on every build, so files made or deleted outside the editor are seen at
 * the next edit.
 */

import type { ModuleId } from '../../compiler/program/module-ids.ts';
import type { LocatedModule } from '../../compiler/program/program.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { fileOfModule, type ProjectPlace } from '../../project/file-loader.ts';
import { packageLayoutOf } from '../../project/packages/layout-reading.ts';
import { noPackages, type PackageLayout } from '../../project/packages/package-layout.ts';
import { loadProject } from '../../project/project.ts';
import { overlaidFiles, type ProjectFiles } from '../../project/project-files.ts';
import { findProjectSources } from '../../project/sources.ts';
import type { OpenTexts, ProgramLoader } from '../language-service/workspace.ts';

/** The project's files as the editor has them, and the packages they lay out. */
interface EditorView {
  readonly files: ProjectFiles;
  readonly packages: PackageLayout;
  /** The files the open documents stand for. */
  readonly openFiles: readonly string[];
}

/** Each set of open texts' view, by project root: the texts are replaced, never changed, on an edit. */
const views = new WeakMap<OpenTexts, Map<string, EditorView>>();

/**
 * The project at `root` as the editor has it, `open` laid over its files. The root package's own
 * documents are placed first, as they alone can change which packages there are; the packages
 * those files lay out then place every document.
 */
export function editorView(root: string, open: OpenTexts): EditorView {
  const byRoot = memo(views, open, () => new Map<string, EditorView>());
  return memo(byRoot, root, () => {
    const own = openFilesOf(open, { root, cwd: root, packages: noPackages });
    const packages = packageLayoutOf(root, overlaidFiles(own));
    const texts = openFilesOf(open, { root, cwd: root, packages });
    return { files: overlaidFiles(texts), packages, openFiles: [...texts.keys()] };
  });
}

/** The open texts that `place` puts in files, by file. */
function openFilesOf(open: OpenTexts, place: ProjectPlace): ReadonlyMap<string, string> {
  return new Map(
    [...open].flatMap(([module, text]) => {
      const file = fileOfModule(module, place);
      return file === undefined ? [] : [[file, text] as const];
    }),
  );
}

/** The loader of the project at `root`. */
export function projectProgramLoader(root: string): ProgramLoader {
  return (open, previous) => {
    const { files, packages, openFiles } = editorView(root, open);
    const roots = [...findProjectSources(root), ...openFiles];
    return loadProject(root, roots, {
      files,
      packages,
      previous,
      buffers: unsavedBuffers(open),
    }).program;
  };
}

/** The scheme of an editor's documents not saved to a file yet. */
const unsavedScheme = 'untitled:';

/** The open documents that are unsaved buffers, as modules of their own. */
function unsavedBuffers(open: OpenTexts): readonly LocatedModule[] {
  return [...open].flatMap(([id, text]) =>
    id.startsWith(unsavedScheme) ? [buffer(id, text)] : [],
  );
}

function buffer(id: ModuleId, text: string): LocatedModule {
  return { id, label: id, read: () => text };
}
