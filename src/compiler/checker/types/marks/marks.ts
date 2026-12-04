/**
 * What a mark is and admits (proposal 8, Rules 1–4): what a function type's mark slot and a
 * future's `K` hold. A mark is a literal of the prelude's `Mark`: `"live"` or `"ista"`, the two
 * kinds, `Persistence`'s members, or `"simple"`, an unmarked function's, which either kind may call;
 * a generic one's a mark parameter, as the checker knows one by what its union holds
 * (types/properties/qualifiers.ts).
 */

import { marks, persistences } from '../../../../foundation/language/well-known/marks.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { membersOf, standingTypeParameterOf, type Type } from '../type/index.ts';
import { markOrder, persistenceOf } from '../type/mark-orders.ts';
import type { TypeRules } from '../type/type-rules.ts';

/** Whether `mark` is `"simple"`, which code of every mark may call. */
export function isSimpleMark(mark: Type): boolean {
  return mark.kind === 'literal' && mark.value === 'simple';
}

/**
 * Whether a function of kind `callee` may be called, or fit, where code of kind `code` calls it
 * (proposal 8, Rules 2 and 4): by `Mark`'s order (../type/mark-orders.ts), the kinds compared by
 * `same`, which may infer them.
 */
export function kindAdmits(
  code: Type,
  callee: Type,
  same: (expected: Type, found: Type) => boolean,
): boolean {
  return markOrder.below(callee, code, same);
}

/**
 * Whether the kind `kind` is one of the two: `live`, `ista`, or a kind variable standing for one
 * (`K in Persistence`, or an associated type `type Mode in Persistence`).
 */
export function isOneKind(lookup: QualifierLookup, kind: Type): boolean {
  return (
    persistenceOf(kind) !== undefined ||
    standsForOneKindOf(lookup, standingTypeParameterOf(kind)) ||
    isBoundTo(lookup, kind, persistences)
  );
}

/**
 * Whether `type` is a mark variable: a mark parameter, `K in Persistence` or `M in Mark`, or an
 * associated type bounded to marks, `type Mode in Persistence` (§8.2).
 */
export function isMarkVariable(lookup: QualifierLookup, type: Type): boolean {
  return isMarkParameterOf(lookup, standingTypeParameterOf(type)) || isBoundTo(lookup, type, marks);
}

/** Whether `type` is an associated type bounded to one member of `members` (§8.2). */
function isBoundTo(lookup: QualifierLookup, type: Type, members: readonly string[]): boolean {
  const union = type.kind === 'associated' ? unionStoodFor(type, lookup.typeRules) : undefined;
  return (
    union !== undefined &&
    membersOf(union).every(
      (member) => member.kind === 'literal' && members.some((each) => each === member.value),
    )
  );
}

/** What knowing a qualifier parameter asks of the checker, which keeps each answer. */
export interface QualifierLookup {
  readonly typeRules: Pick<TypeRules, 'qualifierOf' | 'knownBoundsOf'>;
}

/** Whether `parameter`, if any, stands for a mark (`isMarkParameter`). */
function isMarkParameterOf(lookup: QualifierLookup, parameter: TypeBinder | undefined): boolean {
  return parameter !== undefined && isMarkParameter(lookup, parameter);
}

/** Whether `parameter`, if any, stands for one of the two kinds (`standsForOneKind`). */
function standsForOneKindOf(lookup: QualifierLookup, parameter: TypeBinder | undefined): boolean {
  return parameter !== undefined && standsForOneKind(lookup, parameter);
}

/** Whether `parameter` stands for a mark: `M in Mark`, `K in Persistence`, or a subset. */
export function isMarkParameter(lookup: QualifierLookup, parameter: TypeBinder): boolean {
  return lookup.typeRules.qualifierOf(parameter)?.order === markOrder;
}

/** Whether `parameter` stands for one of the two kinds: `K in Persistence`, or a subset. */
export function standsForOneKind(lookup: QualifierLookup, parameter: TypeBinder): boolean {
  const qualifier = lookup.typeRules.qualifierOf(parameter);
  return qualifier?.order === markOrder && !qualifier.mayBeBottom;
}
