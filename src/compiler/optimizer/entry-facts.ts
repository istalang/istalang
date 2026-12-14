/**
 * What every transformation of the optimizer reads of one code entry, derived once per version of
 * the entry (each edit makes a new one), never kept beside it.
 *
 * - **Reads and writes are `operandsOf`'s,** the one classification: a let-go and a `return`'s
 *   `releasing` read what they name, so a register a later let-go still names is live. A write that
 *   jumps when it finds a value (`taken`) is no write going on, so liveness keeps what it found live.
 * - **Pinned registers** take part in no transformation: a lend's reference and a transient's cell,
 *   which the run keeps by register; what a write that may not happen writes (`taken`) or a `park`
 *   resumes into; and what the instruction a `given` skips to writes, whose position traces read
 *   (codegen/program-debug.ts `bodyStart`), so it is never deleted.
 * - **An observable register** owns values that may reach a disposable: when it lets go is when a
 *   disposal runs (§16), so its definition and release are never moved or deleted.
 */

import { borrowSources, ownersOf } from '../../definition/analysis/borrows.ts';
import { owningIn } from '../../definition/analysis/forward.ts';
import { liveBefore, type RegisterUses } from '../../definition/analysis/liveness.ts';
import { effectOf } from '../../definition/instructions/effects.ts';
import {
  type Instruction,
  operandsOf,
  successorsOf,
} from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import {
  type CodeFunction,
  lendRegistersOf,
  transientRegistersOf,
} from '../../definition/tables/functions.ts';
import { reachesDisposable } from '../../definition/tables/type-facts.ts';
import type { RunType } from '../../definition/tables/types.ts';
import { memo } from '../../foundation/structures/memo/index.ts';

export interface EntryFacts {
  readonly code: CodeFunction;
  /** How many registers the call and the closure give: parameters, then captures. */
  readonly given: number;
  readonly owning: (register: Register) => boolean;
  readonly pinned: ReadonlySet<Register>;
  readonly observable: (register: Register) => boolean;
  /** The registers some path from just after instruction `at` reads before writing them. */
  readonly liveAfter: (at: number) => ReadonlySet<Register>;
  /** The positions writing each register. */
  readonly writers: (register: Register) => readonly number[];
  /** Whether a label names position `at`: control may enter it other than from the one before. */
  readonly labelled: (at: number) => boolean;
  /** Whether `register` borrows from `owner`'s value, at any depth (definition/analysis/borrows.ts). */
  readonly borrowsFrom: (register: Register, owner: Register) => boolean;
}

// By types first: lowering reuses a std entry's object across programs, whose type tables differ.
const factsOf = new WeakMap<readonly RunType[], WeakMap<CodeFunction, EntryFacts>>();

/** The facts of `code`, its types `types`. */
export function entryFacts(code: CodeFunction, types: readonly RunType[]): EntryFacts {
  const byCode = memo(factsOf, types, () => new WeakMap<CodeFunction, EntryFacts>());
  return memo(byCode, code, () => {
    const owning = owningIn(code, types);
    const live = liveBefore(code, usesOf(code));
    const sources = borrowSources(code);
    const writers = new Map<Register, number[]>();
    const labels = new Set<number>();
    code.instructions.forEach((subject, at) => {
      for (const register of operandsOf(subject).written) {
        writers.set(register, [...(writers.get(register) ?? []), at]);
      }
      for (const label of operandsOf(subject).labels) {
        labels.add(label);
      }
    });
    return {
      code,
      given: code.parameters.length + code.captures,
      owning,
      pinned: pinnedOf(code),
      observable: (register) => {
        const entry = code.registers[register];
        return entry !== undefined && owning(register) && reachesDisposable(types, entry.type);
      },
      liveAfter: (at) => {
        const subject = code.instructions[at];
        const found = new Set<Register>();
        for (const next of subject === undefined ? [] : successorsOf(subject, at)) {
          for (const register of live[next] ?? []) {
            found.add(register);
          }
        }
        return found;
      },
      writers: (register) => writers.get(register) ?? [],
      labelled: (at) => labels.has(at),
      borrowsFrom: (register, owner) => ownersOf(register, sources, owning).includes(owner),
    };
  });
}

/** What each instruction of `code` reads and writes, as liveness counts them (the banner). */
function usesOf(code: CodeFunction): RegisterUses {
  const at = (position: number) => code.instructions[position] ?? { kind: 'unreachable' as const };
  return {
    reads: (position) => operandsOf(at(position)).read,
    writes: (position) => {
      const subject = at(position);
      const onJump = effectOf(code, subject).taken?.owned ?? [];
      return operandsOf(subject).written.filter((register) => !onJump.includes(register));
    },
  };
}

/** The registers of `code` no transformation touches (the banner). */
function pinnedOf(code: CodeFunction): ReadonlySet<Register> {
  return new Set<Register>([
    ...lendRegistersOf(code),
    ...transientRegistersOf(code),
    ...code.instructions.flatMap((subject) => pinnedBy(code, subject)),
  ]);
}

/**
 * The registers `subject` pins: what it writes where the write may not happen or a resume writes
 * it, and, for a `given`, what the instruction it skips to writes.
 */
function pinnedBy(code: CodeFunction, subject: Instruction): readonly Register[] {
  if (subject.kind === 'given') {
    const skippedTo = code.instructions[subject.target];
    return skippedTo === undefined ? [] : operandsOf(skippedTo).written;
  }
  const writesMaybe = effectOf(code, subject).taken !== undefined || subject.kind === 'park';
  return writesMaybe ? operandsOf(subject).written : [];
}
