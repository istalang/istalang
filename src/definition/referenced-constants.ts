/**
 * A Definition holds only the constants it references (docs/arch/definition.md, "Names"). Lowering
 * interns a constant whenever an entry it writes reads one, and an entry written again, once an
 * `any` type it read has grown, may intern a value its final writing no longer reads; the
 * optimizer's dead code removes `constant` instructions too. Both leave constants nothing refers
 * to, which would make a Definition depend on how it was reached rather than on what it holds.
 *
 * - References are found by walking the tables' schema (references.ts), never by knowing which
 *   instructions or dictionary items name a constant.
 * - A constant's value refers to no other constant, so the constants table itself is not walked.
 */

import { unreachable } from '../foundation/structures/unreachable.ts';
import { referencesIn, renumbered } from './references.ts';
import { type Definition, tables } from './tables/index.ts';

/** `definition` with every constant nothing refers to dropped, the rest renumbered in order. */
export function withReferencedConstants(definition: Definition): Definition {
  const referenced = new Set(
    referencesIn(tables, { ...definition, constants: [] }, ['constant']).map(({ id }) => id),
  );
  if (referenced.size === definition.constants.length) {
    return definition;
  }
  const kept = [...referenced].sort((a, b) => a - b);
  const landing = new Map(kept.map((old, at) => [old, at]));
  const moved = renumbered(
    tables,
    { ...definition, constants: [] },
    { constant: (old) => landing.get(old) ?? unreachable(`Constant ${String(old)} was not kept.`) },
  );
  // Filtered, not looked up: a constant's value may be `null`.
  return { ...moved, constants: definition.constants.filter((_, at) => referenced.has(at)) };
}
