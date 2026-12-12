/**
 * A copy out of a register at its last use made a move (proposal 25B, rule 3; code-writer.ts
 * `movedAtLastUse`): the last `copy` out of it in the straight code just written, which no path
 * joins and nothing reads it or a borrow of it after, is its last holder, so moving spares a hold
 * and its let-go. What each borrowed register borrows from, a part's value or a place's root, is
 * noted as code is written, so a borrow read after the copy keeps it one.
 */

import { endsBlock, operandsOf } from '../../../../definition/instructions/instruction.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { Written, WrittenInstruction } from './written-code.ts';

export class LastUseMoves {
  /** What each borrowed register borrows from. */
  readonly #borrowedFrom = new Map<Register, Register>();

  /** Notes what `instruction`, just written, borrows from, where its register `isBorrowed`. */
  noted(instruction: WrittenInstruction, isBorrowed: (register: Register) => boolean): void {
    const source = borrowSourceOf(instruction);
    if (source !== undefined && isBorrowed(source.dst)) {
      this.#borrowedFrom.set(source.dst, source.from);
    }
  }

  /** Where in `code` the copy out of `register` to make a move is (the banner); undefined where none. */
  copyToMove(code: readonly Written[], register: Register): number | undefined {
    for (let at = code.length - 1; at >= 0; at -= 1) {
      const written = code[at] as Written;
      if ('placed' in written || endsBlock(written) || operandsOf(written).labels.length > 0) {
        return undefined;
      }
      if (written.kind === 'copy' && written.src === register) {
        return at;
      }
      const { read, written: writes } = operandsOf(written);
      if (writes.includes(register) || read.some((each) => this.#borrowsOf(each, register))) {
        return undefined;
      }
    }
    return undefined;
  }

  /** Whether `register` is `source`, or a borrow of it at any depth. */
  #borrowsOf(register: Register, source: Register): boolean {
    for (
      let at: Register | undefined = register;
      at !== undefined;
      at = this.#borrowedFrom.get(at)
    ) {
      if (at === source) {
        return true;
      }
    }
    return false;
  }
}

/** The borrowed register `instruction` writes, and what it borrows from: a part's value, a place's root. */
function borrowSourceOf(
  instruction: WrittenInstruction,
): { readonly dst: Register; readonly from: Register } | undefined {
  switch (instruction.kind) {
    case 'tupleItem':
    case 'structField':
    case 'variantField':
      return { dst: instruction.dst, from: instruction.src };
    case 'load':
    case 'reference':
      return { dst: instruction.dst, from: instruction.place.root.register };
    default:
      return undefined;
  }
}
