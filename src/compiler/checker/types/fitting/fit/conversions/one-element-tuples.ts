/**
 * The conversion between a one-element tuple and its element (§4.5): a value made one where one of
 * it is expected, or taken out where its element is. It stays at the top of a fit, never a part
 * of one, else `Array<(T,)>` and `Array<T>` would fit each other (../index.ts).
 *
 * A lone literal type's value, or a struct key's, is its base's at run time (§4.3, §5.2), so the
 * element relates as its base too where it doesn't as itself: `3` goes into `(Int,)` keeping its type `3`, which a difference
 * then tests (`(Int,) - (0,)`, §4.3).
 */

import type { Type } from '../../../type/index.ts';
import { literalBaseOf } from '../../../type/literals.ts';
import { singleElement, tupleType } from '../../../type/tuples.ts';

/**
 * How `found` converts to `expected` between a one-element tuple and its element (§4.5): made one
 * where one of it is expected, or taken out where its element is; undefined when neither.
 */
export function singleConversion(
  found: Type,
  expected: Type,
  exact: (expected: Type, found: Type) => boolean,
): 'tupled' | 'untupled' | undefined {
  const holds = (place: Type, value: Type) => {
    const base = literalBaseOf(value);
    return exact(place, value) || (base !== undefined && exact(place, base));
  };
  const element = singleElement(expected);
  if (element !== undefined && holds(element, found)) {
    return 'tupled';
  }
  const inside = singleElement(found);
  return inside !== undefined && holds(expected, inside) ? 'untupled' : undefined;
}

/**
 * What a value of `value` being built is where `guide` is expected (§4.5), as an element of a tuple
 * being built is at the top of its own fit: where `guide` is a one-element tuple the value goes
 * into only tupled, the value tupled, its literal type kept, so `1` where an `(Int,)` is is a `(1,)`;
 * undefined for any other.
 */
export function tupledFor(
  value: Type,
  guide: Type,
  fits: (value: Type, expected: Type) => boolean,
): Type | undefined {
  const element = singleElement(guide);
  return element !== undefined && singleElement(value) === undefined && fits(value, element)
    ? tupleType([value])
    : undefined;
}
