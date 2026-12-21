/**
 * A cell holds one value: a variable passed by `&` or captured (§7.3, §6.4), a transient's (§7.1),
 * or the struct behind a shared struct's handle (§5.4), whose declared `dispose` runs as it goes.
 */

import type { Value } from '../../../definition/values/values.ts';
import { RunObject } from './run-object.ts';

export class Cell extends RunObject {
  value: Value;
  /** Whether what it holds is counted (type-facts.ts `lifetimeOf`), so it lets go of it as it goes. */
  readonly valueCounted: boolean;
  /**
   * The shared struct it is the value of, by type entry, whose declared `dispose` (§16) runs as it
   * is let go of; absent for a variable's or a transient's cell, and for a type with no `dispose`
   * in a program that persists none (definition/analysis/instance-makers.ts).
   */
  readonly shared: number | undefined;

  /** A cell holding `value`, whose holders are counted when `counted`. */
  constructor(
    id: number,
    value: Value,
    { valueCounted, counted }: { readonly valueCounted: boolean; readonly counted: boolean },
    shared?: number,
  ) {
    super(id, counted);
    this.value = value;
    this.valueCounted = valueCounted;
    this.shared = shared;
  }
}
