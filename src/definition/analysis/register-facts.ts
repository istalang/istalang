/**
 * What a code entry's instructions say of its registers alone, whatever their types: what each
 * instruction reads and writes, which registers no transformation may touch, where each is
 * written, and what is live after each instruction. The optimizer (compiler/optimizer/entry-facts.ts)
 * and codegen's register names (codegen/registers/names.ts) both read these, so the rules a merge
 * and a shared name rest on are one.
 *
 * - **Reads and writes are `operandsOf`'s,** the one classification: a let-go and a `return`'s
 *   `releasing` read what they name, so a register a later let-go still names is live, and a slot
 *   read by pass reads its counter. A write that jumps when it finds a value (`taken`) is no write
 *   going on (../instructions/effects.ts `writtenGoingOn`), so liveness keeps what it found live.
 * - **Pinned registers** take part in no transformation and share no name: a lend's reference and a
 *   transient's cell, which the run keeps by register; what a write that may not happen writes
 *   (`taken`) or a `park` resumes into; and what the instruction a `given` skips to writes, whose
 *   position traces read (codegen/program-debug.ts `bodyStart`), so it is never deleted.
 * - Derived once per entry object (each edit makes a new one), never kept beside it.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import { effectOf, writtenGoingOn } from '../instructions/effects.ts';
import { type Instruction, operandsOf, successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import { type CodeFunction, lendRegistersOf, transientKeysOf } from '../tables/functions.ts';
import { liveBefore, type RegisterUses } from './liveness.ts';

export interface RegisterFacts {
  readonly code: CodeFunction;
  /** How many registers the call and the closure give: parameters, then captures. */
  readonly given: number;
  /** What each instruction reads and writes going on (the banner). */
  readonly uses: RegisterUses;
  readonly pinned: ReadonlySet<Register>;
  /** The registers some path from just after instruction `at` reads before writing them. */
  readonly liveAfter: (at: number) => ReadonlySet<Register>;
  /** The positions writing each register. */
  readonly writers: (register: Register) => readonly number[];
  /** Whether a label names position `at`: control may enter it other than from the one before. */
  readonly labelled: (at: number) => boolean;
}

const factsOf = new WeakMap<CodeFunction, RegisterFacts>();

/** The register facts of `code` (the banner). */
export function registerFactsOf(code: CodeFunction): RegisterFacts {
  return memo(factsOf, code, () => {
    const uses = usesOf(code);
    // Read of few of an entry's versions, and most of what its facts cost.
    let liveAfter: RegisterFacts['liveAfter'] | undefined;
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
      given: code.parameters.length + code.captures.length,
      uses,
      pinned: pinnedOf(code),
      liveAfter: (at) => {
        liveAfter ??= liveAfterIn(code, liveBefore(code, uses));
        return liveAfter(at);
      },
      writers: (register) => writers.get(register) ?? [],
      labelled: (at) => labels.has(at),
    };
  });
}

/**
 * What is live after each instruction of `code`, from what liveness finds `live` before each: the
 * union over where control goes from it. An analysis counting reads of its own (codegen's catches,
 * registers/unwinding.ts) passes its own `live`.
 */
export function liveAfterIn(
  code: CodeFunction,
  live: readonly ReadonlySet<Register>[],
): (at: number) => ReadonlySet<Register> {
  return (at) => {
    const subject = code.instructions[at];
    const found = new Set<Register>();
    for (const next of subject === undefined ? [] : successorsOf(subject, at)) {
      for (const register of live[next] ?? []) {
        found.add(register);
      }
    }
    return found;
  };
}

/**
 * The registers some write of `written` finds live after it, but the one at `except`: what one
 * register written while another is live must keep apart from it, as a merge or a shared name would
 * lose the other's value.
 */
export function liveAtWritesOf(
  facts: RegisterFacts,
  written: Register,
  except?: number,
): ReadonlySet<Register> {
  const found = new Set<Register>();
  for (const at of facts.writers(written)) {
    if (at !== except) {
      for (const other of facts.liveAfter(at)) {
        found.add(other);
      }
    }
  }
  found.delete(written);
  return found;
}

/** What each instruction of `code` reads and writes, as liveness counts them (the banner). */
function usesOf(code: CodeFunction): RegisterUses {
  const at = (position: number) => code.instructions[position] ?? { kind: 'unreachable' as const };
  return {
    reads: (position) => operandsOf(at(position)).read,
    writes: (position) => writtenGoingOn(code, at(position)),
  };
}

/** The registers of `code` no transformation touches (the banner). */
function pinnedOf(code: CodeFunction): ReadonlySet<Register> {
  return new Set<Register>([
    ...lendRegistersOf(code),
    ...transientKeysOf(code).keys(),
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
