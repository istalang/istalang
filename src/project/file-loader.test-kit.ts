/**
 * Module ids of files tests know to be modules, so a test names its file and fails loudly, rather
 * than handing on an id that isn't there, when the file is outside the root or no path can name it.
 */

import type { ModuleId } from '../compiler/program/module-ids.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import { moduleIdOfFile } from './file-loader.ts';
import { noPackages } from './packages/package-layout.ts';

/** The id of the module in `file`, an absolute path, of the project at `root`. */
export function moduleIdIn(file: string, root: string): ModuleId {
  return (
    moduleIdOfFile(file, { root, cwd: root, packages: noPackages }) ??
    unreachable(`${file} is no module of the project at ${root}.`)
  );
}
