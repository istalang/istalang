/**
 * The projects a language server serves (proposal 18, §13.2): one per package root, each with its
 * own workspace and documents, as a nested package's modules are no modules of the package holding
 * its folder (`/pkg` names each package's own). A document belongs to the nearest package root
 * above its file, where a vendored or linked copy's folder belongs to the package that links it;
 * to the workspace folder's package where no manifest is above it; and a document that is no file
 * (a std module, an unsaved buffer) to the workspace folder's. A project is made when a document
 * first asks for it, and kept for the server's life.
 *
 * A copy's folder holds a manifest of its own, which on disk alone reads as a package root. Which
 * package links it is what an enclosing root's layout says (editorView), so each root above the
 * nearest is asked, nearest first, whether its loader serves the file as one of its copies'
 * modules (file-loader.ts `fileModuleOf`): the same answer the loader gives the program.
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageOfModule } from '../../compiler/program/module-ids.ts';
import { rootCopy } from '../../foundation/language/names/package-paths.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { fileModuleOf } from '../../project/file-loader.ts';
import { manifestRootOf } from '../../project/package-root.ts';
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

/** The projects of a server whose workspace folder's package is at `root`. */
export function servedProjects(root: string): ServedProjects {
  const byRoot = new Map<string, ServedProject>();
  const projectAt = (packageRoot: string) =>
    memo(byRoot, packageRoot, () => {
      const workspace = new Workspace(projectProgramLoader(packageRoot));
      return { workspace, documents: projectDocuments(packageRoot, () => workspace.openTexts) };
    });
  /** Whether the package at `packageRoot` serves `file` as a module of one of its copies. */
  const servesAsCopy = (packageRoot: string, file: string) => {
    const { files, packages } = editorView(packageRoot, projectAt(packageRoot).workspace.openTexts);
    const found = fileModuleOf(file, { root: packageRoot, cwd: packageRoot, packages }, files);
    return typeof found !== 'string' && packageOfModule(found.id) !== rootCopy;
  };
  /** The root of the package the file `file` belongs to; undefined where no manifest is above it. */
  const packageRootOfFile = (file: string) => {
    const nearest = manifestRootOf(dirname(file));
    for (
      let enclosing = nearest === undefined ? undefined : enclosingRootOf(nearest);
      enclosing !== undefined;
      enclosing = enclosingRootOf(enclosing)
    ) {
      if (servesAsCopy(enclosing, file)) {
        return enclosing;
      }
    }
    return nearest;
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

/** The nearest package root strictly above the package root `packageRoot`; undefined for none. */
function enclosingRootOf(packageRoot: string): string | undefined {
  const parent = dirname(packageRoot);
  return parent === packageRoot ? undefined : manifestRootOf(parent);
}
