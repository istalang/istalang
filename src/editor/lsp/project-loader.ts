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
 *   dependency's vendored file among them. The program and the documents (locations.ts) both read
 *   that view, so they never disagree. Its layout is read again only when the root's manifest or
 *   lockfile reads otherwise, which every view asks, as nothing else moves a package: `ista
 *   vendor` rewrites the lockfile, and what else changes in `vendor/` is `ista verify`'s to find.
 *
 * Sources are found again on every build, so files made or deleted outside the editor are seen at
 * the next edit; a file's text is read again only once its file changes (`changeKeyedDiskFiles`),
 * so a build reads only what moved on disk, and reuses the tree of every file left alike.
 */

import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import type { LocatedModule } from '../../compiler/program/program.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { fileOfModule, type ProjectPlace } from '../../project/file-loader.ts';
import { lockFileName, manifestFileName } from '../../project/package-root.ts';
import { packageLayoutOf } from '../../project/packages/layout-reading.ts';
import { noPackages, type PackageLayout } from '../../project/packages/package-layout.ts';
import { loadProject } from '../../project/project.ts';
import { diskFiles, overlaidFiles, type ProjectFiles } from '../../project/project-files.ts';
import { findProjectSources } from '../../project/sources.ts';
import type { OpenTexts, ProgramLoader } from '../language-service/workspace.ts';

/** The project's files as the editor has them, and the packages they lay out. */
interface EditorView {
  readonly files: ProjectFiles;
  readonly packages: PackageLayout;
  /** The files the open documents stand for. */
  readonly openFiles: readonly string[];
}

/**
 * The files on disk, each read again only once it changes, as its inode, size and modification
 * and change times say, so a file left alike gives back the very text it gave before, whose tree
 * a build then reuses at a glance: reading the files nobody has open at every keystroke cost most
 * of a build.
 */
function changeKeyedDiskFiles(): ProjectFiles {
  const texts = new Map<string, { readonly key: string; readonly text: string }>();
  return {
    isFile: diskFiles.isFile,
    read: (path) => {
      const { ino, size, mtimeNs, ctimeNs } = statSync(path, { bigint: true });
      const key = `${ino} ${size} ${mtimeNs} ${ctimeNs}`;
      const kept = texts.get(path);
      if (kept?.key === key) {
        return kept.text;
      }
      const text = diskFiles.read(path);
      texts.set(path, { key, text });
      return text;
    },
  };
}

/** The disk as every editor view reads it: a file's text is read again only once it changes. */
const disk = changeKeyedDiskFiles();

/** The root package's own open texts, by set of open texts and root: they place no copy's. */
const ownTexts = new WeakMap<OpenTexts, Map<string, ReadonlyMap<string, string>>>();

/** Each set of open texts' view, by root, then the layout placing it: both are replaced, never changed. */
const views = new WeakMap<OpenTexts, Map<string, WeakMap<PackageLayout, EditorView>>>();

/**
 * The project at `root` as the editor has it, `open` laid over its files. The root package's own
 * documents are placed first, as they alone can change which packages there are; the packages
 * those files lay out (kept while its manifest and lockfile read alike) then place every document.
 */
export function editorView(root: string, open: OpenTexts): EditorView {
  const byRoot = memo(ownTexts, open, () => new Map<string, ReadonlyMap<string, string>>());
  const own = memo(byRoot, root, () =>
    openFilesOf(open, { root, cwd: root, packages: noPackages }),
  );
  const packages = layoutOf(root, overlaidFiles(own, disk));
  const byRootOfView = memo(
    views,
    open,
    () => new Map<string, WeakMap<PackageLayout, EditorView>>(),
  );
  const byLayout = memo(byRootOfView, root, () => new WeakMap<PackageLayout, EditorView>());
  return memo(byLayout, packages, () => {
    const texts = openFilesOf(open, { root, cwd: root, packages });
    return { files: overlaidFiles(texts, disk), packages, openFiles: [...texts.keys()] };
  });
}

/** Each root's layout, with the texts of the manifest and lockfile it was read from. */
const layouts = new Map<string, { readonly texts: string; readonly packages: PackageLayout }>();

/** The packages `files` lay out at `root`, read again only when its manifest or lockfile changes. */
function layoutOf(root: string, files: ProjectFiles): PackageLayout {
  const texts = layoutTextsOf(root, files);
  const kept = layouts.get(root);
  if (kept?.texts === texts) {
    return kept.packages;
  }
  const packages = packageLayoutOf(root, files);
  layouts.set(root, { texts, packages });
  return packages;
}

/**
 * What decides the packages at `root`, as `files` hold it: its manifest's and lockfile's texts,
 * one string, so two readings lay out alike when they are equal.
 */
function layoutTextsOf(root: string, files: ProjectFiles): string {
  return [manifestFileName, lockFileName]
    .map((name) => join(root, name))
    .map((file) => (files.isFile(file) ? files.read(file) : '\0none'))
    .join('\0');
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
