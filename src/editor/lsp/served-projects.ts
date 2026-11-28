/**
 * The projects a language server serves (proposal 18, §13.2): one per package root, each with its
 * own workspace and documents, as a nested package's modules are no modules of the package holding
 * its folder (`/pkg` names each package's own). A document belongs to the package of the nearest
 * manifest above its file, or to the workspace folder's package where none is; a document that is
 * no file (a std module, an unsaved buffer) belongs to the workspace folder's. A project is made
 * when a document first asks for it, and kept for the server's life.
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { memo } from '../../foundation/structures/memo/index.ts';
import { manifestRootOf } from '../../project/package-root.ts';
import { Workspace } from '../language-service/workspace.ts';
import { projectDocuments, type ServedProject } from './locations.ts';
import { projectProgramLoader } from './project-loader.ts';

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
  return {
    of: (uri) => projectAt(packageRootOfDocument(uri) ?? root),
    all: () => [...byRoot.values()],
  };
}

/** The root of the nearest manifest above the file `uri` names; undefined for none, or no file. */
function packageRootOfDocument(uri: string): string | undefined {
  const url = URL.parse(uri);
  return url?.protocol === 'file:' ? manifestRootOf(dirname(fileURLToPath(url))) : undefined;
}
