/**
 * Building and narrowing one kind of value: the elements of an array, a map's value, a closure, a
 * handle and its target, an extern value.
 *
 * - **The one home of each composite's layout** as code builds it: TypeScript and compiled code
 *   alike (codegen/instructions.ts calls these through the run), so a layout changes here alone.
 * - A builder takes the array it is given as the value's own, copying nothing: its caller made it.
 */

import type { MapOf } from '../../foundation/language/values/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import {
  type ClosureOf,
  type CompositeValue,
  type ExternValue,
  isComposite,
  type Value,
} from './values.ts';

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

/** The elements of an array value; anything else is a bug in lowering or loading. */
export function elementsOf(candidate: Value | undefined): readonly Value[] {
  if (candidate === undefined || !isComposite(candidate) || candidate.kind !== 'array') {
    unreachable('Expected an array.');
  }
  return candidate.elements;
}

/** The map `candidate` is; anything else is a bug in lowering or loading. */
export function mapValueOf(candidate: Value | undefined): MapOf<Value> {
  if (candidate === undefined || !isComposite(candidate) || candidate.kind !== 'map') {
    unreachable('Expected a map.');
  }
  return candidate;
}

/** A value of extern type entry `type`, holding `payload`. */
export function externValue(type: number, payload: unknown): ExternValue {
  return { kind: 'extern', type, payload };
}

/** A handle to heap object `object`. */
export function handleTo(object: number): Value {
  return { kind: 'handle', object };
}

/** The heap object a handle names; undefined for any other value. */
export function handleTarget(candidate: Value | undefined): number | undefined {
  return candidate !== undefined && isComposite(candidate) && candidate.kind === 'handle'
    ? candidate.object
    : undefined;
}

/** The closure `candidate` is; undefined for any other value. */
export function closureOf(candidate: Value | undefined): ClosureOf<Value> | undefined {
  return candidate !== undefined && isComposite(candidate) && candidate.kind === 'closure'
    ? candidate
    : undefined;
}
