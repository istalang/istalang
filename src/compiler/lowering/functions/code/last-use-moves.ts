/**
 * A copy out of a register at its last use made a move (proposal 25B, rule 3; code-writer.ts
 * `movedAtLastUse`): the last `copy` out of it in the straight code just written, which no path
 * joins and nothing reads it or a borrow of it after, is its last holder, so moving spares a hold
 * and its let-go. What each borrowed register borrows from, a part's value or a place's root, is
 * noted as code is written (definition/analysis/borrows.ts, the one walk of borrow chains), so a
 * borrow read after the copy keeps it one.
 *
 * The one rewrite of code written (code-writer.ts): a register read twice in one operation
 * (`f(x, x)`, `[x, x]`) is copied at each take, and only once the operation is written is it known
 * which copy was the last. A field loop's passes whose copies were made moves unalike compare
 * unalike, so such a loop is written pass by pass, not re-rolled (flow/field-loops/).
 */

import { borrowsFrom, noteBorrow } from '../../../../definition/analysis/borrows.ts';
import { endsBlock, operandsOf } from '../../../../definition/instructions/instruction.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { Written, WrittenInstruction } from './written-code.ts';

export class LastUseMoves {
  /** What each borrowed register borrows from. */
  readonly #borrowedFrom = new Map<Register, Register[]>();

  /** Notes what `instruction`, just written, borrows from, where its register `isBorrowed`. */
  noted(instruction: WrittenInstruction, isBorrowed: (register: Register) => boolean): void {
    noteBorrow(this.#borrowedFrom, instruction, isBorrowed);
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
      if (
        writes.includes(register) ||
        read.some((each) => borrowsFrom(each, register, this.#borrowedFrom))
      ) {
        return undefined;
      }
    }
    return undefined;
  }
}
