/**
 * What a panic unwinding through an entry's catch lets go of (`unwound`, entry.ts), and where a
 * register its value moved out of must be emptied (`readAfter`): a catch listing every register it
 * may let go of costs a `try` in most entries and an emptying after every move, which a release
 * build pays for in bytes.
 *
 * - **The catch lists a register** that may own its value where an instruction may panic
 *   (../definition/validation/ownership.ts `Effect.mayPanic`), and each lend's: an unwinding
 *   termination ends lends unchecked (../definition/validation/lends.ts). A register owning nothing
 *   at every such instruction leaves the catch, and an entry listing none needs no catch at all.
 * - **A moved-out register is emptied** only where some path after reads what it held as owning
 *   before something writes it again: the catch at an instruction that may panic, a let-go the
 *   codegen writes (one `emptyBefore` doesn't skip), or a `park`, which saves every register in
 *   its frame's record. The register a let-go or a lend's end empties is read the same way. Other
 *   reads of a moved-out register the verifier refuses (../definition/validation/ownership.ts).
 * - **Which registers hold what a let-go acts on** is the caller's to say (`releasable`): a plain
 *   value has no holder to drop.
 */

import { emptyBefore, mayOwning } from '../definition/analysis/empty-registers.ts';
import { successorsOf } from '../definition/instructions/instruction.ts';
import type { Register } from '../definition/operands.ts';
import { type CodeFunction, lendRegistersOf } from '../definition/tables/functions.ts';
import { owningIn } from '../definition/validation/forward.ts';
import { effectOf } from '../definition/validation/ownership.ts';

/** What a catch over `code` reads of its registers. */
export interface Unwinding {
  /** The registers a panic unwinding may find holding what it lets go of, in order. */
  readonly unwound: readonly Register[];
  /** Whether a path after instruction `at` reads what `register` held, before writing it again. */
  readonly readAfter: (at: number, register: Register) => boolean;
}

/** What unwinding through `code` reads, `releasable` saying which registers hold what a let-go drops. */
export function unwindingOf(
  code: CodeFunction,
  releasable: (register: Register) => boolean,
): Unwinding {
  const lends = lendRegistersOf(code);
  const unwound = unwoundRegisters(code, releasable, lends);
  const readBefore = readsBefore(code, { releasable, lends, unwound });
  return {
    unwound,
    readAfter: (at, register) => {
      const subject = code.instructions[at];
      return (
        subject !== undefined &&
        successorsOf(subject, at).some((next) => readBefore[next]?.has(register) === true)
      );
    },
  };
}

/** The registers the catch lists: each lend's, and each that may own where an instruction may panic. */
function unwoundRegisters(
  code: CodeFunction,
  releasable: (register: Register) => boolean,
  lends: ReadonlySet<Register>,
): readonly Register[] {
  const tracked = owningIn(code);
  const states = mayOwning(code);
  const panicking = code.instructions.flatMap((subject, at) =>
    states[at] !== undefined && effectOf(code, subject).mayPanic ? [states[at]] : [],
  );
  return code.registers.flatMap((_, register) =>
    lends.has(register) ||
    (releasable(register) &&
      tracked(register) &&
      panicking.some((state) => state[register] === true))
      ? [register]
      : [],
  );
}

/**
 * The registers whose value each instruction of `code` may find read, there or on some path after,
 * before a write: a backward analysis over its paths to a fixpoint, by position.
 */
function readsBefore(
  code: CodeFunction,
  context: {
    readonly releasable: (register: Register) => boolean;
    readonly lends: ReadonlySet<Register>;
    readonly unwound: readonly Register[];
  },
): readonly ReadonlySet<Register>[] {
  const reads = readsAt(code, context);
  const writes = code.instructions.map((subject) => {
    const { owned, borrowed } = effectOf(code, subject);
    return new Set([...owned, ...borrowed]);
  });
  const before: ReadonlySet<Register>[] = code.instructions.map(() => new Set());
  /** What instruction `at` finds read: its own reads, and what its successors do it doesn't write. */
  const readFrom = (at: number): ReadonlySet<Register> => {
    const subject = code.instructions[at];
    const found = new Set(reads[at]);
    for (const next of subject === undefined ? [] : successorsOf(subject, at)) {
      for (const register of before[next] ?? []) {
        if (writes[at]?.has(register) !== true) {
          found.add(register);
        }
      }
    }
    return found;
  };
  // What each finds read only grows, so a pass changing no size is the fixpoint.
  for (let changed = true; changed; ) {
    changed = false;
    for (let at = code.instructions.length - 1; at >= 0; at -= 1) {
      const found = readFrom(at);
      if (found.size !== before[at]?.size) {
        before[at] = found;
        changed = true;
      }
    }
  }
  return before;
}

/** What each instruction of `code` itself reads of what its registers hold, by position. */
function readsAt(
  code: CodeFunction,
  {
    releasable,
    lends,
    unwound,
  }: {
    readonly releasable: (register: Register) => boolean;
    readonly lends: ReadonlySet<Register>;
    readonly unwound: readonly Register[];
  },
): readonly (readonly Register[])[] {
  const states = mayOwning(code);
  const empty = emptyBefore(code);
  const saved = code.registers.flatMap((_, register) =>
    releasable(register) || lends.has(register) ? [register] : [],
  );
  return code.instructions.map((subject, at) => {
    if (states[at] === undefined) {
      return [];
    }
    if (subject.kind === 'park') {
      return saved;
    }
    const effect = effectOf(code, subject);
    const letGo = effect.letGo.filter((register) => releasable(register) && !empty(at, register));
    return effect.mayPanic ? [...new Set([...unwound, ...letGo])] : letGo;
  });
}
