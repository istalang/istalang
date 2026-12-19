/**
 * Recognizing the well-known types (foundation/language/well-known/index.ts) in checked types:
 * whether a type is, say, a `Future<T>` or an `Array<T>`, and with which type arguments. A type is
 * recognized by its declaration's entity, the one the prelude or `time` declares, so a program's
 * own `Array` would be a different type. A prelude declaration the printer must recognize, having
 * no program at hand, is recognized by its name everywhere (`hasPreludeName`), which no module may
 * reuse (§13.1): `Future`, and the kinds and `Send` atoms (code-marks.ts, function-qualifiers.ts),
 * so each has one recognizer.
 */

import {
  type WellKnownDeclaration,
  wellKnown,
} from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { NominalType, Type } from './index.ts';
import { errorType } from './primitives.ts';
import { unfolded } from './recursive-types.ts';
import type { Trait } from './traits/trait.ts';

/**
 * The type arguments of `type` when it is the well-known `declaration`, such as `[T]` for an
 * `Array<T>`, a recursive alias read as what it unfolds to; undefined for any other type, and in a
 * program without the declaring module.
 */
export function wellKnownArguments(
  checker: Pick<Checker, 'wellKnownType'>,
  declaration: WellKnownDeclaration,
  type: Type,
): readonly Type[] | undefined {
  const known = checker.wellKnownType(declaration);
  const own = unfolded(type);
  if (own.kind !== 'nominal' || own.entity !== known?.entity) {
    return undefined;
  }
  return own.arguments;
}

/** Whether `type` is the prelude's extern struct `declaration`, known by its name (the banner). */
export function hasPreludeName(
  type: Type,
  declaration: WellKnownDeclaration & { readonly role: 'prelude' },
): boolean {
  return (
    type.kind === 'nominal' &&
    type.entity.declaration.kind === 'ExternStructDeclaration' &&
    type.entity.declaration.name.text === declaration.name
  );
}

/** The success and error payloads of a prelude `Result` (§12). */
export function resultPartsOf(
  checker: Pick<Checker, 'wellKnownType'>,
  type: Type | undefined,
): { readonly ok: Type; readonly err: Type } | undefined {
  const [ok, err] = (type && wellKnownArguments(checker, wellKnown.result, type)) ?? [];
  return ok === undefined || err === undefined ? undefined : { ok, err };
}

/** The well-known `declaration` with `typeArguments`; the error type without its module. */
export function wellKnownOf(
  checker: Pick<Checker, 'wellKnownType'>,
  declaration: WellKnownDeclaration,
  typeArguments: readonly Type[] = [],
): Type {
  return checker.wellKnownType(declaration, typeArguments) ?? errorType;
}

/**
 * The type the well-known `declaration`'s bare name stands for: an alias's aliased type, else its
 * own with no type arguments (`wellKnownOf` instantiates one); the error type without its module.
 */
export function wellKnownBareType(
  checker: Pick<Checker, 'wellKnownType' | 'wellKnownEntity' | 'aliasedType'>,
  declaration: WellKnownDeclaration,
): Type {
  const entity = checker.wellKnownEntity(declaration);
  return entity?.kind === 'type' && entity.declaration.kind === 'TypeAliasDeclaration'
    ? checker.aliasedType(entity.declaration)
    : wellKnownOf(checker, declaration);
}

/** `_Cell<T>`, what a variable passed by `&` or shared with a closure lives in. */
export function cellTypeOf(checker: Pick<Checker, 'wellKnownType'>, type: Type): NominalType {
  const cell = checker.wellKnownType(wellKnown.cell, [type]);
  if (cell === undefined) {
    unreachable(
      "A variable needs a cell (passed by '&' or shared with a closure) in a program without a prelude.",
    );
  }
  return cell;
}

/** `Array<T>`, what an array literal or comprehension builds; the error type without a prelude. */
export function arrayOf(checker: Pick<Checker, 'wellKnownType'>, element: Type): Type {
  return wellKnownOf(checker, wellKnown.array, [element]);
}

/** `T` when `type` is `Array<T>`; undefined for any other type. */
export function arrayElement(
  checker: Pick<Checker, 'wellKnownType'>,
  type: Type,
): Type | undefined {
  return wellKnownArguments(checker, wellKnown.array, type)?.[0];
}

/**
 * The type of the value indexing a `container` with a `key` reaches, where that is one of the values
 * it holds, a slot that is a place of its own (§7.3, §10.2; proposal 25B, rule 7): an `Array`'s item
 * at an index that is no `Range`, or a `Map`'s value at any key. Undefined for a slice, a value its
 * `op_index` computes, and for any other container's element, a user's `Indexable` or a type
 * parameter's: neither is a place.
 */
export function elementSlotOf(
  checker: Pick<Checker, 'wellKnownType'>,
  container: Type,
  key: Type,
): Type | undefined {
  const [, value] = wellKnownArguments(checker, wellKnown.map, container) ?? [];
  if (value !== undefined) {
    return value;
  }
  return wellKnownArguments(checker, wellKnown.range, key) === undefined
    ? arrayElement(checker, container)
    : undefined;
}

/** Whether `trait` is the well-known trait `declaration` names. */
export function isWellKnownTrait(
  checker: CheckerContext,
  trait: Trait,
  declaration: WellKnownDeclaration,
): boolean {
  const entity = checker.wellKnownEntity(declaration);
  return entity?.kind === 'type' && entity.declaration === trait;
}
