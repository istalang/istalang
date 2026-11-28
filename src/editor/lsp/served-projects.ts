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
 *   else through the disk alone.
 * - The answer is kept per document while what decided it reads alike: the manifests and
 *   lockfiles of the roots asked, as layout-reading reads them.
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
import { editorView, layoutTextsOf, projectProgramLoader } from './project-loader.ts';

/** The projects of one server, each found by a document's URI. */
export interface ServedProjects {
  /** The project the document at `uri` belongs to. */
  readonly of: (uri: string) => ServedProject;
  /** Every project made so far. */
  readonly all: () => readonly ServedProject[];
}

/** Which package a file belongs to, and the roots whose manifests and lockfiles decided it. */
interface Belonging {
  readonly root: string | undefined;
  readonly asked: readonly string[];
  /** Their manifests' and lockfiles' texts when it was decided. */
  readonly texts: string;
}

/** The projects of a server whose workspace folder's package is at `root`. */
export function servedProjects(root: string): ServedProjects {
  const byRoot = new Map<string, ServedProject>();
  const projectAt = (packageRoot: string) =>
    memo(byRoot, packageRoot, () => {
      const workspace = new Workspace(projectProgramLoader(packageRoot));
      return { workspace, documents: projectDocuments(packageRoot, () => workspace.openTexts) };
    });
  /**
   * How the package at `packageRoot` is seen now, making no project for it: through its project's
   * open texts, else the disk alone, read afresh, as nothing keeps such a root's view.
   */
  const viewOf = (packageRoot: string) =>
    editorView(packageRoot, byRoot.get(packageRoot)?.workspace.openTexts ?? new Map());
  const textsOf = (roots: readonly string[]) =>
    roots.map((each) => layoutTextsOf(each, viewOf(each).files)).join('\0\0');
  /** Whether the package at `packageRoot` serves `file` as a module of one of its copies. */
  const servesAsCopy = (packageRoot: string, file: string) => {
    const { files, packages } = viewOf(packageRoot);
    const found = fileModuleOf(file, { root: packageRoot, cwd: packageRoot, packages }, files);
    return typeof found !== 'string' && packageOfModule(found.id) !== rootCopy;
  };
  const belongingOf = (file: string): Belonging => {
    const nearest = manifestRootOf(dirname(file));
    const enclosing = nearest === undefined ? [] : enclosingRootsOf(nearest);
    const linking = [...enclosing, ...(nearest === root || enclosing.includes(root) ? [] : [root])];
    const asked = [...(nearest === undefined ? [] : [nearest]), ...linking];
    const serving = linking.find((each) => servesAsCopy(each, file));
    return { root: serving ?? nearest, asked, texts: textsOf(asked) };
  };
  const belongings = new Map<string, Belonging>();
  /** The root of the package `file` belongs to, kept while the roots that decided it read alike. */
  const packageRootOfFile = (file: string) => {
    const kept = belongings.get(file);
    if (kept !== undefined && textsOf(kept.asked) === kept.texts) {
      return kept.root;
    }
    const belonging = belongingOf(file);
    belongings.set(file, belonging);
    return belonging.root;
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
