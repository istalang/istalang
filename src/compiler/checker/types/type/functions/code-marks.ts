/**
 * What a function type's mark slot holds (proposal 23, Rule 1), its one representation: the
 * printer and function types sit beneath the marks of code (../../marks/), so the marks are built
 * and read here alone, and every other module asks these questions of them rather than reading the
 * type. A mark is a type within the prelude's `Persistence`: `Never`, the empty mark of unmarked
 * code, one of the two kinds, the unit types `Live` and `Ista`, or a mark variable.
 *
 * A kind is built from its prelude declaration, but recognized by that declaration's name, as the
 * printer recognizes `Future` (../../text/function-spellings.ts): the printer has no program to look
 * the declaration up in, and no module may reuse a prelude name (§13.1).
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import {
  type CodeMode,
  type Persistence,
  persistences,
} from '../../../../../foundation/language/well-known/marks.ts';
import type { Type } from '../index.ts';
import { isPrimitive, neverType } from '../primitives.ts';
import type { TypeRules } from '../type-rules.ts';
import { hasPreludeName } from '../well-known.ts';

/** The mark of unmarked code and function types (proposal 23, Rule 1): `Never`, holding no kind. */
export const simpleMark: Type = neverType;

/** The kind `persistence`, one of the two, as a type. */
export function kindType(
  rules: Pick<TypeRules, 'wellKnownBareType'>,
  persistence: Persistence,
): Type {
  return rules.wellKnownBareType(wellKnown[persistence]);
}

/** Whether `mark` is the simple mark, which code of every mark may call. */
export function isSimpleMark(mark: Type): boolean {
  return isPrimitive(mark, 'Never');
}

/** Which of the two kinds `mark` is; undefined for the simple mark, or a mark variable. */
export function persistenceOf(mark: Type): Persistence | undefined {
  return persistences.find((each) => hasPreludeName(mark, wellKnown[each]));
}

/** Whether `mark` is concrete: simple or one of the two kinds, no mark variable. */
export function isConcreteMark(mark: Type): boolean {
  return concreteModeOf(mark) !== undefined;
}

/** The mode code of mark `mark` runs in; undefined for a mark variable. */
export function concreteModeOf(mark: Type): CodeMode | undefined {
  return isSimpleMark(mark) ? 'simple' : persistenceOf(mark);
}
