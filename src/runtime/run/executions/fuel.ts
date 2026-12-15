/**
 * A run's fuel (§14, *Budgets*; host/binding.ts `Budget`): what one step of it may still spend.
 *
 * - **What spends it.** Compiled code spends a unit as each entry starts running, a call or a frame
 *   resumed, and as control reaches an instruction a later one jumps back to, so every loop and every
 *   recursion pays per turn (codegen/control/fuel.ts). A native spends one unit per call, plus what
 *   it declared its work costs in the elements it walks or makes (natives/costs.ts). The language's
 *   own walks spend too: joining strings (`concat`), `==` and a map key's hashing per step they walk
 *   (the run's `ValueSemantics.charging`), a copy per part.
 * - **One check, budgeted or not.** Compiled code decrements `left` and calls `ranOut` once it falls
 *   below zero. Without a budget `ranOut` hands out another chunk, so a budgeted run executes the
 *   same check as an unbudgeted one, the same decrement and compare of a small integer. Measured
 *   against the code without fuel (`npm run bench`, 2026-12-15, interleaved runs on one machine): the
 *   Int loop 750–774 hz against 749–771, the holders' churn 6.5–6.7 against 6.4, a change of the
 *   supplier form 1117–1137 against 1101–1133, so within the benchmarks' noise.
 * - **Refilled per step** by the world driving the run (host/durable-world.ts), at a segment's start
 *   or a live run's drive, so a segment run again spends exactly what its first run spent.
 * - Out of fuel, the step panics where its code stands (§12): a panicked segment commits nothing.
 */

import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { Panic } from '../../natives/panic.ts';

/** What a step over its budget panics with (§14). */
export const overBudget = 'A step ran longer than its budget allows.';

/**
 * What an unbudgeted run counts down before taking another chunk: under 2^30, so `left` stays a
 * small integer the engine decrements in place.
 */
const chunk = 0x3f_ff_ff_ff;

export class Fuel {
  /** Units left before `ranOut` is called; compiled code decrements it in place. */
  left: number;
  /** The units a step may spend; none without a budget. */
  readonly #limit: number | undefined;

  constructor(limit: number | undefined) {
    this.#limit = limit;
    this.left = limit ?? chunk;
  }

  /** A step starts: the whole budget is left again. */
  refill(): void {
    this.left = this.#limit ?? chunk;
  }

  /** Called once `left` fell below zero: another chunk without a budget, else the step's panic. */
  readonly ranOut = (): void => {
    if (this.#limit === undefined) {
      this.left = chunk;
      return;
    }
    throw new Panic(overBudget);
  };

  /**
   * The built-in `+` of two strings, spending the shorter one's UTF-16 units: an engine joins them
   * without copying either, but what a step builds then grows by no more than it spent, so joining
   * a string to itself over and over (`repeat`'s doubling) pays for what it makes, while appending a
   * little to a long one pays only for the little.
   *   - Rejected: the units of the whole result, which makes appending in a loop quadratic.
   */
  readonly concat = (first: string, second: string): string => {
    this.spend(Math.min(first.length, second.length));
    return first + second;
  };

  /** Spends `units`, as a native's work does; a negative count, which would refund, is a bug. */
  readonly spend = (units: number): void => {
    if (units < 0) {
      unreachable(`Fuel spent ${units} units.`);
    }
    this.left -= units;
    if (this.left < 0) {
      this.ranOut();
    }
  };
}
