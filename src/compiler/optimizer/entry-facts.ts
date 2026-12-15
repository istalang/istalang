/**
 * What every transformation of the optimizer reads of one code entry, derived once per version of
 * the entry (each edit makes a new one), never kept beside it: its register facts, whatever their
 * types (definition/analysis/register-facts.ts: reads and writes, pinned registers, writers, what
 * is live after each instruction), and what its types add.
 *
 * - **An observable register** owns values that may reach a disposable: when it lets go is when a
 *   disposal runs (§16), so its definition and release are never moved or deleted.
 */

import { borrowSources, borrowsFrom } from '../../definition/analysis/borrows.ts';
import { owningIn } from '../../definition/analysis/forward.ts';
import { type RegisterFacts, registerFactsOf } from '../../definition/analysis/register-facts.ts';
import type { Register } from '../../definition/operands.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { reachesDisposable } from '../../definition/tables/type-facts.ts';
import type { RunType } from '../../definition/tables/types.ts';
import { memo } from '../../foundation/structures/memo/index.ts';

export interface EntryFacts extends RegisterFacts {
  readonly owning: (register: Register) => boolean;
  readonly observable: (register: Register) => boolean;
  /** Whether `register` is `owner`, or borrows from its value at any depth (definition/analysis/borrows.ts). */
  readonly borrowsFrom: (register: Register, owner: Register) => boolean;
}

// By types first: lowering reuses a std entry's object across programs, whose type tables differ.
const factsOf = new WeakMap<readonly RunType[], WeakMap<CodeFunction, EntryFacts>>();

/** The facts of `code`, its types `types`. */
export function entryFacts(code: CodeFunction, types: readonly RunType[]): EntryFacts {
  const byCode = memo(factsOf, types, () => new WeakMap<CodeFunction, EntryFacts>());
  return memo(byCode, code, () => {
    const owning = owningIn(code, types);
    const sources = borrowSources(code);
    return {
      ...registerFactsOf(code),
      owning,
      observable: (register) => {
        const entry = code.registers[register];
        return entry !== undefined && owning(register) && reachesDisposable(types, entry.type);
      },
      borrowsFrom: (register, owner) => borrowsFrom(register, owner, sources),
    };
  });
}
