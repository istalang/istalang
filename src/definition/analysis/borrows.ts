/**
 * What a borrowed register borrows from, the one walk of borrow chains: both code verifiers
 * (../validation/ownership.ts, ../validation/lends.ts) and the optimizer (compiler/optimizer/) read
 * it of a code entry, and lowering's last-use moves (compiler/lowering/functions/code/) of the code
 * it is writing, before a code entry exists: a part's value, a place's root, what a lend refers
 * into, at any depth of borrows of borrows.
 *
 * - Sources are noted one instruction at a time (`noteBorrow`), so code being written keeps them as
 *   it grows, and a code entry's are its instructions' noted in order (`borrowSources`).
 * - A register written by several instructions borrows from each one's source.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import type { Instruction } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';

/** What each borrowed register borrows from. */
export type BorrowSources = ReadonlyMap<Register, readonly Register[]>;

/** Notes in `sources` what `instruction` borrows from, where the register it writes `isBorrowed`. */
export function noteBorrow(
  sources: Map<Register, Register[]>,
  instruction: Instruction,
  isBorrowed: (register: Register) => boolean,
): void {
  const source = borrowSourceOf(instruction);
  if (source !== undefined && isBorrowed(source.dst)) {
    memo(sources, source.dst, () => []).push(source.from);
  }
}

/**
 * What each borrowed register of `code` borrows from, as the instructions writing it say. A
 * parameter, a capture and what the run lends (the closure, the call, a transient's cell) borrow
 * from the caller, which holds them throughout.
 */
export function borrowSources(code: CodeFunction): BorrowSources {
  const sources = new Map<Register, Register[]>();
  const isBorrowed = (register: Register) => code.registers[register]?.borrowed === true;
  for (const instruction of code.instructions) {
    noteBorrow(sources, instruction, isBorrowed);
  }
  return sources;
}

/** Whether `register` is `source`, or borrows from it at any depth. */
export function borrowsFrom(register: Register, source: Register, sources: BorrowSources): boolean {
  if (register === source) {
    return true;
  }
  for (const each of reachedFrom(register, sources)) {
    if (each === source) {
      return true;
    }
  }
  return false;
}

/**
 * The owning registers `register` borrows from, at any depth of borrows of borrows, each once;
 * none for an owning one. `tracked` says which registers own.
 */
export function ownersOf(
  register: Register,
  sources: BorrowSources,
  tracked: (register: Register) => boolean,
): readonly Register[] {
  return [...reachedFrom(register, sources)].filter(tracked);
}

/**
 * Every register `register` borrows from at any depth, each once, in the order reached. An owning
 * register is never borrowed, so it has no sources and the walk ends there.
 */
function* reachedFrom(register: Register, sources: BorrowSources): Generator<Register> {
  const reached = new Set<Register>();
  const pending = [...(sources.get(register) ?? [])];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!reached.has(next)) {
      reached.add(next);
      yield next;
      pending.push(...(sources.get(next) ?? []));
    }
  }
}

/**
 * What `subject` borrows from where it writes a register that may borrow: the value a part is read
 * out of, or a place's root; undefined for any other instruction. Its `dst` borrows only where its
 * register is borrowed (a `load` may make another holder instead).
 */
function borrowSourceOf(
  subject: Instruction,
): { readonly dst: Register; readonly from: Register } | undefined {
  switch (subject.kind) {
    case 'tupleItem':
    case 'structField':
    case 'variantField':
      return { dst: subject.dst, from: subject.src };
    case 'load':
    case 'reference':
      return { dst: subject.dst, from: subject.place.root.register };
    case 'lend':
      return { dst: subject.into, from: subject.place.root.register };
    default:
      return undefined;
  }
}
