/**
 * The toolchain's own files, under its root: two levels up from this module, in `src` and in
 * `dist` alike. There stand its npm manifest (toolchain-version.ts) and, in a checkout of the
 * toolchain, the sources of its std modules (`src/stdlib/<name>/<name>.ista`, as
 * stdlib/std-sources.ts imports them), which a project naming one loads as that std module rather
 * than as a file of its own (project.ts): its externs are natives, and the prelude it may be is
 * no second prelude.
 *
 * A std source is told by its place in the running toolchain's checkout, never by its text, which
 * a std developer edits: another checkout's `src/stdlib` is not this toolchain's std. Its place is
 * compared as the system resolves it, through links and in the case the disk spells it, as Node
 * resolves this module's own place.
 */

import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceExtension } from '../foundation/language/names/source-files.ts';
import { type StdModuleName, stdModuleSources } from '../stdlib/std-sources.ts';

const toolchainRoot = fileURLToPath(new URL('../../', import.meta.url));

/** The path of the toolchain's file at `path`, relative to its root. */
export function toolchainFile(path: string): string {
  return join(toolchainRoot, path);
}

let stdModulesBySource: ReadonlyMap<string, StdModuleName> | undefined;

/** Each std module by its source's resolved path, resolved on first use: importing reads no disk. */
function stdModulesBySourceOnDisk(): ReadonlyMap<string, StdModuleName> {
  stdModulesBySource ??= stdModulesUnder(realpathSync.native(toolchainRoot));
  return stdModulesBySource;
}

function stdModulesUnder(root: string): ReadonlyMap<string, StdModuleName> {
  return new Map(
    (Object.keys(stdModuleSources) as StdModuleName[]).map((name) => [
      join(root, 'src', 'stdlib', name, `${name}${sourceExtension}`),
      name,
    ]),
  );
}

/**
 * The std module whose source is the file at the absolute path `file`; none for any other file,
 * and for one the disk doesn't hold, such as an editor's unsaved buffer.
 */
export function stdModuleSourcedAt(file: string): StdModuleName | undefined {
  const resolved = resolvedOnDisk(file);
  return resolved === undefined ? undefined : stdModulesBySourceOnDisk().get(resolved);
}

function resolvedOnDisk(file: string): string | undefined {
  try {
    return realpathSync.native(file);
  } catch {
    // Nothing there to resolve: no std source, which is a file of the checkout.
    return undefined;
  }
}
