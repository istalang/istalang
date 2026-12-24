/**
 * The std parsed once for every program a process builds. Sharing goes through `buildProgram`'s own
 * `previous`, so a caller sees it, and one needing std trees of its own asks for them.
 */

import { buildProgram, type Program } from '../compiler/program/program.ts';
import { stdEnvironment } from './stdlib-loader.ts';

/** A program of the std modules every program loads and nothing else, parsed anew. */
export function stdAlone(): Program {
  return buildProgram({ roots: [], ...stdEnvironment() });
}

let parsedStd: Program | undefined;

/**
 * `stdAlone`, parsed once per process: the `previous` of a program with none of its own, whose std
 * trees it shares. A process builds several, a package's manifest, its lockfile and its modules.
 */
export function stdBase(): Program {
  parsedStd ??= stdAlone();
  return parsedStd;
}
