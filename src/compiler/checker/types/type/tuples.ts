/**
 * Tuple types. A tuple is built through `tupleType`, which makes the empty one the primitive `Unit`
 * (§4.5), so `()` and `Unit` are one type wherever either is written, and `tupleElements` reads
 * `Unit` back as no elements. A tuple standing for a function's arguments keeps how each item is
 * passed (§6.4, §8.1), only where one isn't plain by value, so a tuple of values has one form.
 */

import { type Passing, plainValue } from './functions/passing.ts';
import type { Type } from './index.ts';
import { isPrimitive, unitType } from './primitives.ts';

/**
 * The tuple of `elements`, each passed as `passings` says, plain by value where it says nothing:
 * `Unit` for none, the empty tuple (§4.5).
 */
export function tupleType(elements: readonly Type[], passings?: readonly Passing[]): Type {
  if (elements.length === 0) {
    return unitType;
  }
  const passed = elements.map((_, index) => passings?.[index] ?? plainValue);
  return passed.every((passing) => passing === plainValue)
    ? { kind: 'tuple', elements }
    : { kind: 'tuple', elements, passings: passed };
}

/** How each item of the tuple `type` is passed: plain by value unless it stands for arguments. */
export function tuplePassings(type: Type): readonly Passing[] {
  const elements = tupleElements(type) ?? [];
  return elements.map((_, index) =>
    type.kind === 'tuple' ? (type.passings?.[index] ?? plainValue) : plainValue,
  );
}

/** The elements of a tuple type, none of `Unit`; undefined for any other type. */
export function tupleElements(type: Type): readonly Type[] | undefined {
  if (type.kind === 'tuple') {
    return type.elements;
  }
  return isPrimitive(type, 'Unit') ? [] : undefined;
}

/** The element of a one-element tuple type; undefined for any other type. */
export function singleElement(type: Type): Type | undefined {
  return type.kind === 'tuple' && type.elements.length === 1 ? type.elements[0] : undefined;
}
