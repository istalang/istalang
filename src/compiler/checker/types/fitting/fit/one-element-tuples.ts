/**
 * The conversion between a one-element tuple and its element (§4.5): a value made one where one of
 * it is expected, or taken out where its element is. It stays at the top of a fit, never a part
 * of one, else `Array<(T,)>` and `Array<T>` would fit each other (index.ts).
 */

import type { Type } from '../../type/index.ts';

/**
 * How `found` converts to `expected` between a one-element tuple and its element (§4.5): made one
 * where one of it is expected, or taken out where its element is; undefined when neither.
 */
export function singleConversion(
  found: Type,
  expected: Type,
  exact: (expected: Type, found: Type) => boolean,
): 'tupled' | 'untupled' | undefined {
  const element = singleElement(expected);
  if (element !== undefined && exact(element, found)) {
    return 'tupled';
  }
  const inside = singleElement(found);
  return inside !== undefined && exact(expected, inside) ? 'untupled' : undefined;
}

/** The element of a one-element tuple type; undefined for any other type. */
export function singleElement(type: Type): Type | undefined {
  return type.kind === 'tuple' && type.elements.length === 1 ? type.elements[0] : undefined;
}
