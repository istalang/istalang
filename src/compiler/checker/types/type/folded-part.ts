/**
 * The part a property of values folds a meet or a difference as (proposal 21, Rule 6, "what they
 * hold"): a value of `A & B` has both types, so the guarantees of either, and a value of `A - P`
 * has `A`'s. One home, so the properties' folds (../properties/, ../traits/, the JSON forms) agree.
 *
 * - A meet stands where a part can't reduce, a type parameter's or a computed type's, so the part
 *   stating what its values are is the first that isn't opaque; with none, its first.
 */

import { isOpaque } from './computed-types.ts';
import type { DifferenceType, MeetType, Type } from './index.ts';

/** The part `type` folds as, as the banner says. */
export function foldedPart(type: MeetType | DifferenceType): Type {
  if (type.kind === 'difference') {
    return type.of;
  }
  const [first] = type.parts;
  return type.parts.find((part) => !isOpaque(part)) ?? first ?? type;
}
