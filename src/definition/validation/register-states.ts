/**
 * What the paths reaching a point of a code entry may have left each register as, for the ownership
 * verifier (./ownership.ts): a set of registers per way of leaving one, as bits, since an analysis
 * keeps these for every instruction, and an entry may have hundreds of registers. A register is in
 * one set per way some path leaves it, so paths join by union.
 */

import { TypedFastBitSet } from 'typedfastbitset';
import { joinBits } from '../../foundation/structures/collections/bits.ts';
import type { Register } from '../operands.ts';

/**
 * What a path may leave a register as: empty (never written, or let go of), owning, moved out of,
 * or ended (let go of at its last use).
 */
export type Leaving = 'empty' | 'owning' | 'moved' | 'ended';

const leavings: readonly Leaving[] = ['empty', 'owning', 'moved', 'ended'];

export class RegisterStates {
  readonly #left: Readonly<Record<Leaving, TypedFastBitSet>>;

  private constructor(left: Readonly<Record<Leaving, TypedFastBitSet>>) {
    this.#left = left;
  }

  /** The states of `count` registers on one path, left empty but those of `owning`. */
  static startingWith(count: number, owning: Iterable<Register>): RegisterStates {
    const empty = new TypedFastBitSet();
    empty.addRange(0, count);
    const states = new RegisterStates({
      empty,
      owning: new TypedFastBitSet(),
      moved: new TypedFastBitSet(),
      ended: new TypedFastBitSet(),
    });
    for (const register of owning) {
      states.leave(register, 'owning');
    }
    return states;
  }

  clone(): RegisterStates {
    const { empty, owning, moved, ended } = this.#left;
    return new RegisterStates({
      empty: empty.clone(),
      owning: owning.clone(),
      moved: moved.clone(),
      ended: ended.clone(),
    });
  }

  /** Whether some path may leave `register` as `left`. */
  may(register: Register, left: Leaving): boolean {
    return this.#left[left].has(register);
  }

  /** The registers some path may leave owning. */
  owning(): readonly Register[] {
    return this.#left.owning.array();
  }

  /** The registers every path leaves owning. */
  owningOnEvery(): readonly Register[] {
    const { owning, empty, moved, ended } = this.#left;
    return owning.new_difference(empty).difference(moved).difference(ended).array();
  }

  /** Every path leaves `register` as `left` from here on. */
  leave(register: Register, left: Leaving): void {
    for (const each of leavings) {
      const registers = this.#left[each];
      if (each === left) {
        registers.add(register);
      } else if (registers.has(register)) {
        registers.remove(register);
      }
    }
  }

  /** These with what the paths of `arriving` leave too; these very states where that adds nothing. */
  joinedWith(arriving: RegisterStates): RegisterStates {
    if (leavings.every((each) => arriving.#left[each].difference_size(this.#left[each]) === 0)) {
      return this;
    }
    const joined = this.clone();
    for (const each of leavings) {
      joinBits(joined.#left[each], arriving.#left[each]);
    }
    return joined;
  }
}
