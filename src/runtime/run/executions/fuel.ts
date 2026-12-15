/**
 * A run's fuel (§14, *Budgets*; host/binding.ts `Budget`): what one step of it may still spend.
 *
 * - **What spends it.** Compiled code spends a unit as each entry starts running, a call or a frame
 *   resumed, and as control reaches an instruction a later one jumps back to, so every loop and every
 *   recursion pays per turn (codegen/control/fuel.ts). A native spends one unit per call, plus what its own
 *   work costs in the elements it walks or makes (`NativeContext.spend`).
 * - **One check, budgeted or not.** Compiled code decrements `left` and calls `ranOut` once it falls
 *   below zero. Without a budget `ranOut` hands out another chunk, so unbudgeted code pays the same
 *   decrement and compare of a small integer and nothing more.
 * - **Refilled per step** by the world driving the run (host/durable-world.ts), at a segment's start
 *   or a live run's drive, so a segment run again spends exactly what its first run spent.
 * - Out of fuel, the step panics where its code stands (§12): a panicked segment commits nothing.
 */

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

  /** Spends `units`, as a native's work does. */
  readonly spend = (units: number): void => {
    this.left -= units;
    if (this.left < 0) {
      this.ranOut();
    }
  };
}
