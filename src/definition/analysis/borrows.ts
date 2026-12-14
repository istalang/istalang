/**
 * What a borrowed register borrows from, which both code verifiers walk (../validation/ownership.ts,
 * ../validation/lends.ts) and the optimizer reads before moving a release (compiler/optimizer/): a
 * part's value, a place's root, what a lend refers into, at any depth of borrows of borrows.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import { borrowSourceOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';

/**
 * What each borrowed register of `code` borrows from, as the instructions writing it say: a part's
 * value, a place's root, what a lend refers into. A parameter, a capture and what the run lends
 * (the closure, the call, a transient's cell) borrow from the caller, which holds them throughout.
 */
export function borrowSources(code: CodeFunction): ReadonlyMap<Register, readonly Register[]> {
  const sources = new Map<Register, Register[]>();
  for (const instruction of code.instructions) {
    const source = borrowSourceOf(instruction);
    if (source !== undefined && code.registers[source.dst]?.borrowed === true) {
      memo(sources, source.dst, () => []).push(source.from);
    }
  }
  return sources;
}

/**
 * The owning registers `register` borrows from, at any depth of borrows of borrows, each once;
 * none for an owning one. `tracked` says which registers own.
 */
export function ownersOf(
  register: Register,
  sources: ReadonlyMap<Register, readonly Register[]>,
  tracked: (register: Register) => boolean,
): readonly Register[] {
  const owners = new Set<Register>();
  const seen = new Set<Register>();
  const pending = [...(sources.get(register) ?? [])];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!seen.has(next)) {
      seen.add(next);
      if (tracked(next)) {
        owners.add(next);
      } else {
        pending.push(...(sources.get(next) ?? []));
      }
    }
  }
  return [...owners];
}
