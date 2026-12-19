/**
 * What a mark is and admits (proposal 23, Rules 1–4): what a function type's mark slot and a
 * future's `K` hold. A mark is a set of kinds, a type within the prelude's `Persistence`: `Never`,
 * an unmarked function's, which either kind may call, `Live` or `Ista`, or a mark variable, a type
 * whose bounds hold it within `Persistence` (`M: Persistence`, `K in Persistence`,
 * `type Mode in Persistence`). A mark admits the marks within it, as the algebra says
 * (`isWithin`); whether one holds both kinds is read of its members here (Rule 3).
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { openTypeBoundOf, unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { isSimpleMark, persistenceOf, simpleMark } from '../type/functions/code-marks.ts';
import { membersOf, parameterType, type Type } from '../type/index.ts';
import type { TypeRules } from '../type/type-rules.ts';

/** What knowing a mark variable asks of the checker: the bounds of open types. */
export interface MarkLookup {
  readonly typeRules: Pick<TypeRules, 'openBoundOf'>;
}

/**
 * Whether the mark `mark` holds both kinds (Rule 3): two kinds or mark variables among its members
 * (`Persistence`, `M | Live`, `M | N`); a lone mark variable stands for one kind.
 */
export function holdsBothKinds(mark: Type): boolean {
  return membersOf(mark).length > 1;
}

/**
 * Whether the mark `mark` is one of the two kinds: `Live`, `Ista`, or a mark variable standing for
 * one (`K in Persistence`, or an associated type `type Mode in Persistence`).
 */
export function isOneKind(lookup: MarkLookup, mark: Type): boolean {
  const union = persistenceOf(mark) === undefined ? unionStoodFor(mark, lookup.typeRules) : mark;
  return union !== undefined && holdsOnlyKinds(union);
}

/** Whether `type` is a mark variable: an open type its bounds hold within `Persistence`. */
export function isMarkVariable(lookup: MarkLookup, type: Type): boolean {
  const bound = openTypeBoundOf(type, lookup.typeRules);
  return bound !== undefined && holdsOnlyKinds(bound);
}

/** Whether `parameter` stands for a mark (`isMarkVariable`). */
export function isMarkParameter(lookup: MarkLookup, parameter: TypeBinder): boolean {
  return isMarkVariable(lookup, parameterType(parameter));
}

/** Whether `type` is a union of kinds, `Live`, `Ista` or both, and nothing else. */
export function holdsOnlyKinds(type: Type): boolean {
  const members = membersOf(type);
  return members.length > 0 && members.every((member) => persistenceOf(member) !== undefined);
}

/**
 * The one kind values of `types` hold together, `Never` for none; undefined where they hold both
 * kinds, which the data rule refuses (rules/kinds/data-kinds.ts).
 */
export function oneKindHeldBy(
  checker: Pick<CheckerContext, 'valueKindsOf'>,
  types: readonly Type[],
): Type | undefined {
  const kinds = types.flatMap((type) => membersOf(checker.valueKindsOf(type)));
  const [first = simpleMark, ...others] = distinctItems(
    kinds.filter((kind) => !isSimpleMark(kind)),
    sameNormalForm,
  );
  return others.length > 0 ? undefined : first;
}
