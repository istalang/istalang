/**
 * The packages a program holds as data leaving the compiler, one shape for the interface a build
 * writes (definition/formats/interface.ts) and for `ista run`, which bind a linked package's externs
 * by it (runtime/host/boundary/mounted-externs.ts).
 */

import type { ProgramInterface } from '../../definition/formats/interface.ts';
import type { Program } from './program.ts';

/** Each package `program` holds, by its canonical path, with where each of its own mounts leads. */
export function heldPackages({
  packages,
  mounts,
}: Pick<Program, 'packages' | 'mounts'>): ProgramInterface['packages'] {
  return Object.fromEntries(
    [...packages].map(([copy, { name, version }]) => [
      copy,
      { name, version, links: Object.fromEntries(mounts.get(copy) ?? []) },
    ]),
  );
}
