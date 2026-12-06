/**
 * What a function type's kind slot holds (proposal 23, Rule 1), its one representation: the
 * printer and function types sit beneath the marks of code (../../marks/), so the kinds are built
 * and read here alone, and every other module asks these questions of them rather than reading the
 * type. A kind is a type within the prelude's `Persistence`: `Never`, the kind of unmarked code,
 * one of the two kinds, the unit types `Live` and `Ista`, or a kind variable.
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
import type { Checker } from '../../../check.ts';
import type { Type } from '../index.ts';
import { isPrimitive, neverType } from '../primitives.ts';
import { wellKnownOf } from '../well-known.ts';

/** The kind of unmarked code and function types (proposal 23, Rule 1): `Never`. */
export const simpleKind: Type = neverType;

/** The kind `persistence`, one of the two, as a type. */
export function kindType(checker: Pick<Checker, 'wellKnownType'>, persistence: Persistence): Type {
  return wellKnownOf(checker, wellKnown[persistence]);
}

/** Whether `kind` is the simple kind, which code of every kind may call. */
export function isSimpleKind(kind: Type): boolean {
  return isPrimitive(kind, 'Never');
}

/** Which of the two kinds `kind` is; undefined for the simple kind, or a kind variable. */
export function persistenceOf(kind: Type): Persistence | undefined {
  return kind.kind === 'nominal' && kind.entity.declaration.kind === 'ExternStructDeclaration'
    ? persistences.find((each) => kind.entity.declaration.name.text === wellKnown[each].name)
    : undefined;
}

/** Whether `kind` is concrete: simple or one of the two, no kind variable. */
export function isConcreteKind(kind: Type): boolean {
  return concreteModeOf(kind) !== undefined;
}

/** The mode code of kind `kind` runs in; undefined for a kind variable. */
export function concreteModeOf(kind: Type): CodeMode | undefined {
  return isSimpleKind(kind) ? 'simple' : persistenceOf(kind);
}
