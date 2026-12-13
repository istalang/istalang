/**
 * What every object of a run has (ir-first design, decision 6): an identity from its run's serial,
 * so a newer object has the greater id and disposal rounds go newest first, its holders' count (kept
 * as a node's is, definition/values/builders.ts `holdersOf`), and whether it was disposed: once,
 * for good, since a disposed value is held by nothing (§16).
 *
 * Every object compares by identity as a handle does (definition/values/equality.ts): its `kind`
 * is `handle` and its `object` its id. Its holders are counted only for what reaches a disposable
 * (holders/lifetimes/index.ts): a future and a host's resource always, a call's handle and a weak
 * reference never, a cell where its maker says.
 */

import { addHolders } from '../../../definition/values/builders.ts';

/**
 * What every object of a run has: its identity, whether its holders are counted and how many hold
 * it, and its end.
 */
export abstract class RunObject {
  readonly kind = 'handle';
  readonly object: number;
  /**
   * Whether its holders are counted: its type reaches a disposable (type-facts.ts `lifetimeOf`),
   * which each kind of object, or a cell's maker, knows as it is made.
   */
  readonly counted: boolean;
  /**
   * Whether its disposal began; no holder counts on it from then on (holders/lifetimes/index.ts).
   */
  disposed: boolean;

  constructor(id: number, counted: boolean) {
    this.object = id;
    this.counted = counted;
    this.disposed = false;
    // Held by none yet: the count's field reserved here, so every object keeps one shape.
    addHolders(this, 0);
  }
}
