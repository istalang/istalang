/**
 * The projects a language server serves (proposal 18, §13.2): one per package root, each with its
 * own workspace and documents, as a nested package's modules are no modules of the package holding
 * its folder (`/pkg` names each package's own). A document belongs to the nearest package root
 * above its file, where a vendored or linked copy's folder belongs to the package that links it;
 * to the workspace folder's package where no manifest is above it; and a document that is no file
 * (a std module, an unsaved buffer) to the workspace folder's. A project is made when a document
 * first belongs to it, and kept for the server's life.
 *
 * - A copy's folder holds a manifest of its own, which on disk alone reads as a package root. Which
 *   package links it is what that package's layout says (editorView), so each package root above
 *   the nearest is asked, nearest first, and then the workspace folder's, which a `Path` link may
 *   reach beside its tree (`../shared`), whether its loader serves the file as one of its copies'
 *   modules (file-loader.ts `fileModuleOf`): the same answer the loader gives the program.
 * - Asking makes no project: a root is read through its project's open texts where it has one,
 *   else through the disk alone. It is asked afresh for every request, as which roots lie above a
 *   file is the disk's to say, and each root's layout is kept by its manifest and lockfile anyway.
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageOfModule } from '../../compiler/program/module-ids.ts';
import { rootCopy } from '../../foundation/language/names/package-paths.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { fileModuleOf } from '../../project/file-loader.ts';
import { manifestRootOf } from '../../project/package-root.ts';
import type { ProjectOptions } from '../../project/project.ts';
import { Workspace } from '../language-service/workspace.ts';
import { projectDocuments, type ServedProject } from './locations.ts';
import { editorView, projectProgramLoader } from './project-loader.ts';

/** The projects of one server, each found by a document's URI. */
export interface ServedProjects {
  /** The project the document at `uri` belongs to. */
  readonly of: (uri: string) => ServedProject;
  /** Every project made so far. */
  readonly all: () => readonly ServedProject[];
}

/**
 * The projects of a server whose workspace folder's package is at `root`, their constants' calls
 * run on `sideRunner`, so the editor shows what a build reports of them.
 */
export function servedProjects(
  root: string,
  sideRunner?: ProjectOptions['sideRunner'],
): ServedProjects {
  const byRoot = new Map<string, ServedProject>();
  const projectAt = (packageRoot: string) =>
    memo(byRoot, packageRoot, () => {
      const workspace = new Workspace(projectProgramLoader(packageRoot, sideRunner));
      return { workspace, documents: projectDocuments(packageRoot, () => workspace.openTexts) };
    });
  /**
   * How the package at `packageRoot` is seen now, making no project for it: through its project's
   * open texts, else the disk alone, read afresh, as nothing keeps such a root's view.
   */
  const viewOf = (packageRoot: string) =>
    editorView(packageRoot, byRoot.get(packageRoot)?.workspace.openTexts ?? new Map());
  /** Whether the package at `packageRoot` serves `file` as a module of one of its copies. */
  const servesAsCopy = (packageRoot: string, file: string) => {
    const { files, packages } = viewOf(packageRoot);
    const found = fileModuleOf(file, { root: packageRoot, cwd: packageRoot, packages }, files);
    return typeof found !== 'string' && packageOfModule(found.id) !== rootCopy;
  };
  /** The root of the package `file` belongs to; undefined where no manifest is above it. */
  const packageRootOfFile = (file: string) => {
    const nearest = manifestRootOf(dirname(file));
    const enclosing = nearest === undefined ? [] : enclosingRootsOf(nearest);
    const linking = [...enclosing, ...(nearest === root || enclosing.includes(root) ? [] : [root])];
    return linking.find((each) => servesAsCopy(each, file)) ?? nearest;
  };
  return {
    of: (uri) => {
      const url = URL.parse(uri);
      const file = url?.protocol === 'file:' ? fileURLToPath(url) : undefined;
      return projectAt((file === undefined ? undefined : packageRootOfFile(file)) ?? root);
    },
    all: () => [...byRoot.values()],
  };
}

/** The package roots strictly above the package root `packageRoot`, nearest first. */
function enclosingRootsOf(packageRoot: string): readonly string[] {
  const roots: string[] = [];
  for (let current = packageRoot; ; ) {
    const parent = dirname(current);
    const enclosing = parent === current ? undefined : manifestRootOf(parent);
    if (enclosing === undefined) {
      return roots;
    }
    roots.push(enclosing);
    current = enclosing;
  }
}
