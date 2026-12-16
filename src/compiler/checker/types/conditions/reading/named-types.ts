/**
 * The types a condition names, at any depth (./entry-rows.ts `conditionsWithin`): what asks whether
 * a condition mentions a type parameter, a variable or an error reads them here, of a whole
 * condition or of one alternative.
 */

import type { Alternative, Condition } from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';
import { conditionsNestedIn, conditionsWithin } from './entry-rows.ts';

/** Every type `condition` names, at any depth: its relations' types and its traits' arguments. */
export function typesNamedBy(condition: Condition): readonly Type[] {
  return conditionsWithin(condition).flatMap(({ alternatives }) =>
    alternatives.flatMap(ownTypesOf),
  );
}

/** Every type `alternative` names, at any depth, as `typesNamedBy` reads a condition's. */
export function typesNamedIn(alternative: Alternative): readonly Type[] {
  return [...ownTypesOf(alternative), ...conditionsNestedIn(alternative).flatMap(typesNamedBy)];
}

/** The types `alternative` names itself: its relations' types and its traits' arguments. */
function ownTypesOf(alternative: Alternative): readonly Type[] {
  return 'rest' in alternative
    ? [alternative.exactly]
    : [
        ...[alternative.memberOf, alternative.within, alternative.exactly].filter(
          (type) => type !== undefined,
        ),
        ...alternative.traits.flatMap((trait) => trait.arguments),
      ];
}
