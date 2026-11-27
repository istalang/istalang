/**
 * Tuple types. A tuple is built through `tupleType`, which makes the empty one the primitive `Unit`
 * (§4.5), so `()` and `Unit` are one type wherever either is written, and `tupleElements` reads
 * `Unit` back as no elements.
 */

import type { Type } from './index.ts';
import { isPrimitive, unitType } from './primitives.ts';

/** The tuple of `elements`: `Unit` for none, the empty tuple (§4.5). */
export function tupleType(elements: readonly Type[]): Type {
  return elements.length === 0 ? unitType : { kind: 'tuple', elements };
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
