/**
 * The toolchain's own files, under its root: two levels up from this module, in `src` and in
 * `dist` alike. There stands its npm manifest (toolchain-version.ts).
 */

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const toolchainRoot = fileURLToPath(new URL('../../', import.meta.url));

/** The path of the toolchain's file at `path`, relative to its root. */
export function toolchainFile(path: string): string {
  return join(toolchainRoot, path);
}
