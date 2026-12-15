/**
 * What a native's own work costs (§14, *Budgets*; run/executions/fuel.ts), declared beside it in its
 * natives table, so a native can't be left walking free: a std native with no declaration fails the
 * natives sweep (stdlib/natives.test.ts). One rule: its work is declared, or spent by what does it.
 *
 * - **Declared**, charged by the runtime as it calls the native (run/externs.ts `bindNatives`):
 *   every call costs a unit; a native walking an argument whole costs a unit per UTF-16 unit, item
 *   or entry of it, spent before it walks it, so a step over budget panics before the work; one
 *   making its result costs a unit per element of what it gives, spent as it gives it.
 * - **Spent by what does it** (`spentBy`), for work known only as it is done: by the native through
 *   `NativeContext.spend` (a search stopping at its match), or by its context, whose changes to a
 *   collection and whose `==` and map lookups spend as they walk (run/externs.ts `changesOf`,
 *   foundation/language/values `charging`).
 * - A host's externs and a test's mocks declare nothing: a call of one costs its unit, and its work is
 *   the host's.
 */

import { isComposite, type Value } from '../../definition/values/values.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Native } from './index.ts';

/** A native's declared cost beyond its call's unit; empty for a native doing a fixed amount of work. */
export interface NativeCost {
  /** The arguments, by position, it walks whole. */
  readonly walks?: readonly number[];
  /** Whether it spends a unit per element of what it gives. */
  readonly makes?: boolean;
  /**
   * What spends for the work it knows only as it does it: the native itself, or its context. A
   * declaration for its reader and the natives sweep, which `bindNatives` charges nothing more for.
   */
  readonly spentBy?: 'native' | 'context';
}

/** A native carrying its declared cost. */
type Declared<Declaring extends Native<never>> = Declaring & { readonly cost: NativeCost };

/** `native`, declared to cost `cost`. */
export function costs<Declaring extends Native<never>>(
  cost: NativeCost,
  native: Declaring,
): Declared<Declaring> {
  return Object.assign(native, { cost });
}

/** `native`, declared to do a fixed amount of work: its call's unit alone. */
export function fixed<Declaring extends Native<never>>(native: Declaring): Declared<Declaring> {
  return costs({}, native);
}

/** `native`, whose work its context spends for as it does it: its changes, `==` and map lookups. */
export function byContext<Declaring extends Native<never>>(native: Declaring): Declared<Declaring> {
  return costs({ spentBy: 'context' }, native);
}

/** What `native` declared it costs; undefined for one declaring nothing. */
export function costOf(native: Native<never>): NativeCost | undefined {
  return (native as Partial<Declared<Native<never>>>).cost;
}

/**
 * The elements a native walks or makes of `value`: a string's UTF-16 units, an array's items, a
 * map's entries. A native declares only these: any other would be charged nothing.
 */
export function elementsIn(value: Value | undefined): number {
  if (typeof value === 'string') {
    return value.length;
  }
  if (value !== undefined && isComposite(value)) {
    if (value.kind === 'map') {
      return value.entries.length;
    }
    if (value.kind === 'array') {
      return value.elements.length;
    }
  }
  return unreachable('A native declares it walks or makes what has no elements to count.');
}
