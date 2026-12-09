/**
 * Building one kind of value: a tuple, a struct, a variant, an array, a closure, a handle, an extern
 * value.
 *
 * - **The one home of each composite's layout** as code builds it: TypeScript and compiled code
 *   alike (codegen/instructions/index.ts calls these through the run), so a layout changes here
 *   alone.
 * - A builder takes the array it is given as the value's own, copying nothing: its caller made it.
 */

import type { ClosureOf, CompositeValue, ExternValue, Value } from './values.ts';

type Composite<Kind extends CompositeValue['kind']> = Extract<CompositeValue, { kind: Kind }>;

/** A tuple of `elements`. */
export function tupleValue(elements: Value[]): Composite<'tuple'> {
  return { kind: 'tuple', elements };
}

/** A value of struct entry `type`, holding `fields` in its declared order. */
export function structValue(type: number, fields: Value[]): Composite<'struct'> {
  return { kind: 'struct', type, fields };
}

/** Variant `variant` of enum entry `type`, holding `fields`. */
export function variantValue(type: number, variant: number, fields: Value[]): Composite<'variant'> {
  return { kind: 'variant', type, variant, fields };
}

/** An array of `elements`. */
export function arrayValue(elements: Value[]): Composite<'array'> {
  return { kind: 'array', elements };
}

/**
 * A closure of entry `entry` carrying `captures`, and `dictionary`, its instance's, where the entry
 * is shared.
 */
export function closureValue(
  entry: number,
  captures: Value[],
  dictionary?: number,
): ClosureOf<Value> {
  return dictionary === undefined
    ? { kind: 'closure', function: entry, captures }
    : { kind: 'closure', function: entry, captures, dictionary };
}

/** A value of extern type entry `type`, holding `payload`. */
export function externValue(type: number, payload: unknown): ExternValue {
  return { kind: 'extern', type, payload };
}

/** A handle to heap object `object`. */
export function handleTo(object: number): Value {
  return { kind: 'handle', object };
}
