/**
 * Where a shortfall (types/type/conditions/shortfalls.ts) stands: the shortfalls it nests, each
 * with the type it was judged of, read in one place for every reader walking them, the search's
 * depth bound (../witnesses/witness-outcomes.ts `endlessIn`) and the reporting rule for an error
 * (`fallsShortAtError`).
 */

import { mentionsError } from '../../../types/parts/type-parts.ts';
import type { Shortfall } from '../../../types/type/conditions/shortfalls.ts';
import type { Type } from '../../../types/type/index.ts';

/** A shortfall `shortfall` nests, and the type it was judged of: undefined for the same subject. */
export interface NestedShortfall {
  readonly of: Type | undefined;
  readonly lacks: Shortfall;
}

/**
 * The shortfalls `shortfall` nests: an `or`'s, each alternative judged of the same subject; a
 * field's entry, of the field's type; an associated type's requirement, of that type.
 */
export function nestedShortfalls(shortfall: Shortfall): readonly NestedShortfall[] {
  switch (shortfall.kind) {
    case 'noAlternative':
      return shortfall.each.map(({ lacks }) => ({ of: undefined, lacks }));
    case 'entry':
    case 'associated':
      return [{ of: shortfall.type, lacks: shortfall.lacks }];
    default:
      return [];
  }
}

/**
 * Whether `subject` falls short, as `shortfall` says, at a type that mentions the error type: the
 * subject itself, a part a trait was asked of, or a nested part such as a field. Such a lack
 * follows from an error reported where it was made, so it is reported no more.
 */
export function fallsShortAtError(subject: Type, shortfall: Shortfall): boolean {
  return (
    mentionsError(subject) ||
    (shortfall.kind === 'unmetTrait' && mentionsError(shortfall.type)) ||
    nestedShortfalls(shortfall).some(({ of, lacks }) => fallsShortAtError(of ?? subject, lacks))
  );
}
