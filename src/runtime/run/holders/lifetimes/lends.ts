/**
 * The lends running now (§7.3; proposal 25B, rule 7): references to an element, a slot its
 * container can move or remove, each holding the containers on its path while its call runs: those
 * below the lend it was made from, which holds the ones above.
 *
 * - **Holds make a missed write visible.** A write the checker didn't foresee finds a held
 *   container shared and copies it, or replaces it outright, so the live path from the lend's cell
 *   no longer reaches it: that breaks every lend holding it, and every access through a broken
 *   lend, or one made from it, and its end, panic rather than write into a slot that moved or into
 *   an orphaned copy. Each check is the lend's own flag and its outer lends', never a walk.
 * - **A write through a reference doesn't count the lends' holds** on the nodes strictly above that
 *   reference's slot: they are its own path, or a sibling's sharing it (`f(&s.a[0], &s.b)`).
 *   Holds on its slot's value and below count, so a write to a lent element's container through a
 *   reference to the container itself copies it, and breaks the lend.
 * - **Such a write copying a held node** (another holder, a `clone`, shares it) moves every running
 *   lend's hold to the copy, which the live path now reaches.
 * - **Which lends hold a node** is indexed by node, kept by this module alone as lends begin, end
 *   and move, so a write asks it at no cost of how deep lends nest.
 * - **Lends nest strictly**, the innermost ending first, and none is active at a wait (the checker
 *   lends to no async call), so a snapshot never meets one.
 */

import type { CompositeValue, Value } from '../../../../definition/values/values.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Panic } from '../../../natives/panic.ts';
import { Lend } from '../../objects/lend.ts';

/** The panic of a lent place that changed under its call (§7.3). */
export const lentPlaceChanged =
  'An element passed by `&` was moved, removed or replaced while its call held it.';

/** How the lends hold their containers: the run's counting (index.ts). */
export interface LendHolders {
  readonly hold: (value: Value) => void;
  readonly letGo: (...values: Value[]) => void;
}

export class Lends {
  readonly #active: Lend[] = [];
  /** The running lends holding each node, once per hold. */
  readonly #holding = new WeakMap<CompositeValue, Lend[]>();
  /** The lends a write the checker missed broke, copying or replacing a container one holds. */
  readonly #broken = new WeakSet<Lend>();
  readonly #holders: LendHolders;

  constructor(holders: LendHolders) {
    this.#holders = holders;
  }

  /** Whether a lend is running: none is at a wait, so a snapshot asserts it. */
  get isEmpty(): boolean {
    return this.#active.length === 0;
  }

  /** A lend holding `containers`, made from `outer`'s place or none, innermost of those running. */
  begin(containers: readonly CompositeValue[], outer: Lend | undefined): Lend {
    const lend = new Lend([...containers], outer);
    for (const container of containers) {
      this.#holders.hold(container);
      this.#indexed(container).push(lend);
    }
    this.#active.push(lend);
    return lend;
  }

  /** Ends `lend`, the innermost running, letting go of its holds: first panicking where it broke (`check`). */
  end(lend: Lend): void {
    this.check(lend);
    if (this.#active.at(-1) !== lend) {
      unreachable('A lend ends before one started inside it.');
    }
    this.#ended(this.#active.length - 1);
  }

  /** Ends those of `lends` still running, innermost first and unchecked, as a panic unwinds past them. */
  unwound(lends: readonly Lend[]): void {
    for (let at = this.#active.length - 1; at >= 0; at -= 1) {
      if (lends.includes(this.#active[at] as Lend)) {
        this.#ended(at);
      }
    }
  }

  /** How many holds the running lends have on `node`. */
  holdsOn(node: Value): number {
    return isHeld(node) ? (this.#holding.get(node)?.length ?? 0) : 0;
  }

  /** Moves every running lend's hold on `node` to `copy`, which a write through a reference above made of it. */
  movedTo(node: CompositeValue, copy: CompositeValue): void {
    const lends = this.#holding.get(node) ?? [];
    this.#holding.delete(node);
    for (const lend of lends) {
      lend.held[lend.held.indexOf(node)] = copy;
      this.#indexed(copy).push(lend);
    }
  }

  /**
   * Breaks every running lend holding `node`, which a write the checker missed copied or replaced,
   * and every running lend made from a broken one, whose path goes through it.
   */
  broke(node: Value): void {
    const lends = isHeld(node) ? (this.#holding.get(node) ?? []) : [];
    if (lends.length === 0) {
      return;
    }
    for (const lend of lends) {
      this.#broken.add(lend);
    }
    // The stack runs outermost first, so one pass reaches every lend made from a broken one.
    for (const lend of this.#active) {
      if (lend.outer !== undefined && this.#broken.has(lend.outer)) {
        this.#broken.add(lend);
      }
    }
  }

  /** Panics where `lend`, or a lend it was made from, broke. */
  check(lend: Lend): void {
    if (this.#broken.has(lend)) {
      throw new Panic(lentPlaceChanged);
    }
  }

  /** Takes the running lend at `at` off the stack, letting go of its holds. */
  #ended(at: number): void {
    const [lend] = this.#active.splice(at, 1);
    for (const container of lend?.held ?? []) {
      const lends = this.#holding.get(container) ?? [];
      lends.splice(lends.indexOf(lend as Lend), 1);
    }
    this.#holders.letGo(...(lend?.held ?? []));
  }

  /** The lends holding `node`, made for it if none does yet. */
  #indexed(node: CompositeValue): Lend[] {
    return memo(this.#holding, node, () => []);
  }
}

/** Whether `value` is a node a lend may hold. */
function isHeld(value: Value): value is CompositeValue {
  return typeof value === 'object' && value !== null;
}
