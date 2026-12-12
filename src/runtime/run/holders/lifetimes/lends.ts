/**
 * The lends running now (§7.3; proposal 25B, rule 7): references to an element, a slot its
 * container can move or remove, each holding every container on its path while its call runs.
 *
 * - **Holds make a missed write visible.** A write the checker didn't foresee finds a held
 *   container shared and copies it, so the live path from the lend's cell no longer reaches the
 *   node the lend holds: every access through the lend, and its end, checks that and panics,
 *   rather than letting the reference write into a slot that moved or into an orphaned copy.
 * - **A write through a reference doesn't count the lends' holds** on the nodes strictly above that
 *   reference's slot: they are its own path, or a sibling's sharing it (`f(&s.a[0], &s.b)`).
 *   Holds on its slot's value and below count, so a write to a lent element's container through a
 *   reference to the container itself copies it, and the lend sees that.
 * - **Such a write copying a held node** (another holder, a `clone`, shares it) moves every active
 *   lend's hold to the copy, which the live path now reaches.
 * - **Lends nest strictly**, the innermost ending first, and none is active at a wait (the checker
 *   lends to no async call), so a snapshot never meets one.
 */

import type { RuntimeValues } from '../../../../definition/values/equality.ts';
import type { CompositeValue, Value } from '../../../../definition/values/values.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Panic } from '../../../natives/panic.ts';
import type { Lend } from '../../objects/lend.ts';
import type { Step } from '../../objects/reference.ts';
import { partAt } from '../../objects/steps.ts';

/** The panic of a lent place that changed under its call (§7.3). */
export const lentPlaceChanged =
  'An element passed by `&` was moved, removed or replaced while its call held it.';

export class Lends {
  readonly #active: Lend[] = [];
  readonly #values: RuntimeValues;

  constructor(values: RuntimeValues) {
    this.#values = values;
  }

  /** Whether a lend is running: none is at a wait, so a snapshot asserts it. */
  get isEmpty(): boolean {
    return this.#active.length === 0;
  }

  /** Starts `lend`, innermost of those running. */
  begin(lend: Lend): void {
    this.#active.push(lend);
  }

  /** Ends `lend`, which must be the innermost running. */
  end(lend: Lend): void {
    if (this.#active.at(-1) !== lend) {
      unreachable('A lend ends before one started inside it.');
    }
    this.#active.pop();
  }

  /** Whether `lend` is running: an unwinding ends only those still running. */
  isActive(lend: Lend): boolean {
    return this.#active.includes(lend);
  }

  /** How many holds the running lends have on `node`. */
  holdsOn(node: Value): number {
    let holds = 0;
    for (const lend of this.#active) {
      for (const held of lend.held) {
        if (held === node) {
          holds += 1;
        }
      }
    }
    return holds;
  }

  /** Moves every running lend's hold on `node` to `copy`, which a write made of it. */
  movedTo(node: CompositeValue, copy: CompositeValue): void {
    for (const lend of this.#active) {
      lend.held.forEach((held, at) => {
        if (held === node) {
          lend.held[at] = copy;
        }
      });
    }
  }

  /**
   * Panics unless each node `lend` holds is the one the live path from `root`, its cell's value,
   * reaches along `path`.
   */
  check(lend: Lend, root: Value, path: readonly Step[]): void {
    let live = root;
    for (const [at, held] of lend.held.entries()) {
      const step = path[at];
      if (live !== held || step === undefined) {
        throw new Panic(lentPlaceChanged);
      }
      live = partAt(live, step, this.#values);
    }
  }
}
