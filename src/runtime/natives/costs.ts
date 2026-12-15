/**
 * What a native's own work costs (§14, *Budgets*; run/executions/fuel.ts), declared beside it in its
 * natives table, so the runtime charges it in one place (run/externs.ts `bindNatives`) and a native
 * can't be left walking free: a std native with no declaration fails the natives sweep
 * (stdlib/natives.test.ts).
 *
 * - Every call costs a unit. A native walking an argument whole costs a unit per UTF-16 unit, item
 *   or entry of it, spent before it walks it, so a step over budget panics before the work; one
 *   making its result costs a unit per element of what it gives, spent as it gives it.
 * - A native whose work is known only inside it (a search stopping at its match) spends for itself
 *   through `NativeContext.spend`.
 * - A host's externs and a test's mocks declare nothing: a call of one costs its unit, and its work is
 *   the host's.
 */

import { type CompositeValue, isComposite, type Value } from '../../definition/values/values.ts';
import type { Native } from './index.ts';

/** A native's declared cost beyond its call's unit; empty for a native doing a fixed amount of work. */
export interface NativeCost {
  /** The arguments, by position, it walks whole. */
  readonly walks?: readonly number[];
  /** Whether it spends a unit per element of what it gives. */
  readonly makes?: boolean;
  /**
   * Whether it spends for itself, through `NativeContext.spend`: a declaration for its reader and
   * the natives sweep, which `bindNatives` charges nothing more for.
   */
  readonly spendsItself?: boolean;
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

/** What `native` declared it costs; undefined for one declaring nothing. */
export function costOf(native: Native<never>): NativeCost | undefined {
  return (native as Partial<Declared<Native<never>>>).cost;
}

/** The elements a native walks or makes of `value`: a string's UTF-16 units, an array's items, a map's entries. */
export function elementsIn(value: Value | undefined): number {
  if (typeof value === 'string') {
    return value.length;
  }
  if (value === undefined || !isComposite(value)) {
    return 0;
  }
  return sizeOfComposite(value);
}

function sizeOfComposite(value: CompositeValue): number {
  if (value.kind === 'map') {
    return value.entries.length;
  }
  return value.kind === 'array' ? value.elements.length : 0;
}
