/**
 * Finite values (§5.2): no value may hold another value of its own type by value, directly or
 * through other structs, tuples and anonymous structs, since every value must end. Inside a union,
 * such as an optional, or a collection, a value may be absent, so the chain ends there; so does an
 * enum, an extern type, a shared struct (a handle, §5.4) or a type not known yet.
 *
 * The same rule holds a struct declaration's values and a recursive type's (§4.6), whatever it
 * unfolds to: a struct declaration is reached by its declaration, whatever its arguments, and a
 * recursive type by its type key, which what it unfolds to shares, so one holding itself through
 * what it unfolds to is found either way. What a value holds is the one walk over it
 * (value-walk.ts), going on only where a value holds its parts by value.
 */

import type { StructDeclaration } from '../../../syntax/declarations/structs.ts';
import { typeKeys } from '../identity/type-keys/index.ts';
import type { FieldMember, Type } from '../type/index.ts';
import type { RecursiveType } from '../type/recursive-types.ts';
import { foldValue, type HeldReader, heldView } from './value-walk.ts';

/** What a value must never hold by value: a struct declaration's values, or a recursive type's. */
type SelfHolding = StructDeclaration | RecursiveType;

/** Whether a value of `type` holds a value of `target` by value, at any depth. */
export function holdsItself(reader: HeldReader, type: Type, target: SelfHolding): boolean {
  return foldValue<boolean>(heldView(reader), type, {
    again: (part) => isTarget(part, target),
    own: (part) => isTarget(part, target),
    join: (first, second) => first || second,
    enters: holdsByValue,
    settled: (holds) => holds,
  });
}

/** The first of `fields` whose type makes a value of `target` hold another; undefined for none. */
export function selfHoldingField(
  reader: HeldReader,
  fields: readonly FieldMember[],
  target: SelfHolding,
): FieldMember | undefined {
  return fields.find((field) => holdsItself(reader, field.type, target));
}

/** Whether a value of `part` holds its parts by value, so a chain of values goes on through it. */
function holdsByValue(part: Type): boolean {
  switch (part.kind) {
    case 'tuple':
    case 'anonymous':
    case 'recursive':
    case 'meet':
    case 'difference':
      return true;
    case 'nominal':
      return part.entity.declaration.kind === 'StructDeclaration';
    default:
      return false;
  }
}

/** Whether `part` is `target`'s: a type of its struct declaration, or the recursive type by key. */
function isTarget(part: Type, target: SelfHolding): boolean {
  if (part.kind === 'nominal') {
    return part.entity.declaration === target;
  }
  return (
    target.kind === 'recursive' &&
    (part.kind === 'recursive' || part.kind === 'anonymous') &&
    typeKeys.typeKey(part) === typeKeys.typeKey(target)
  );
}
