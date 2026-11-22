/**
 * The built-in types every program has (§4.1), as values of the type model (type/index.ts): each
 * primitive by its name, and tuples. A tuple is built through `tupleType`, which makes the empty
 * one the primitive `Unit` (§4.5), so `()` and `Unit` are one type wherever either is written, and
 * `tupleElements` reads `Unit` back as no elements. A literal's base is a primitive too
 * (`literalBase`, `baseOf`): mapping a literal to its primitive is representation, not a rule.
 */

import type { PrimitiveName } from '../../../../foundation/language/primitives.ts';
import type { Mark, Sendability } from '../../../../foundation/language/well-known/index.ts';
import type { ErrorType, LiteralType, LiteralValue, PrimitiveType, Type } from './index.ts';

/** The primitive type named `name`. */
export function primitiveType(name: PrimitiveName): PrimitiveType {
  return { kind: 'primitive', name };
}

export const intType = primitiveType('Int');

export const floatType = primitiveType('Float');

export const boolType = primitiveType('Bool');

export const stringType = primitiveType('String');

export const unitType = primitiveType('Unit');

export const neverType = primitiveType('Never');

export const noneType = primitiveType('None');

export const errorType: ErrorType = { kind: 'error' };

/**
 * Whether a value is expected to be of the error type, whose cause was reported already: a value
 * that needs an expected type to mean anything (`none`, a bare variant or generic struct without
 * fields, an empty collection, a function named among overloads, a lambda's untyped parameter)
 * reports nothing more.
 */
export function expectsError(expected: Type | undefined): boolean {
  return expected?.kind === 'error';
}

export function isPrimitive(type: Type, name: PrimitiveName): boolean {
  return type.kind === 'primitive' && type.name === name;
}

/** The tuple of `elements`: `Unit` for none, the empty tuple (§4.5). */
export function tupleType(elements: readonly Type[]): Type {
  return elements.length === 0 ? unitType : { kind: 'tuple', elements };
}

/** The elements of a tuple type, none of `Unit`; undefined for any other type. */
export function tupleElements(type: Type): readonly Type[] | undefined {
  if (type.kind === 'tuple') {
    return type.elements;
  }
  return isPrimitive(type, 'Unit') ? [] : undefined;
}

/** The element of a one-element tuple type; undefined for any other type. */
export function singleElement(type: Type): Type | undefined {
  return type.kind === 'tuple' && type.elements.length === 1 ? type.elements[0] : undefined;
}

/** The literal type of `value`. */
export function literalType(value: LiteralValue): LiteralType {
  return { kind: 'literal', value };
}

/** A literal type's value as source writes it, a string's quoted as JSON (§4.3). */
export function literalText(value: LiteralValue): string {
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

/** The mark `mark` (proposal 8, Rule 2) as a type: its `Mark` member, a literal. */
export function markType(mark: Mark): Type {
  return literalType(mark);
}

/** The sendability `sendability` (§6.4) as a type: its `Sendability` member, a literal. */
export function sendType(sendability: Sendability): Type {
  return literalType(sendability);
}

/**
 * Whether `type` is a literal type or `None`: a union's tag alone says such a member's value, which
 * lowering lays out holding nothing, and §10.2 takes such a side of `==` between unrelated types.
 */
export function isLiteralOrNone(type: Type): boolean {
  return type.kind === 'literal' || isPrimitive(type, 'None');
}

/**
 * Whether `type` is a literal type, or the keys of a struct not known yet, each instantiation a
 * String literal (§5.2).
 */
export function isLiteralLike(type: Type): boolean {
  return type.kind === 'literal' || type.kind === 'keys';
}

/** The base type of a literal of `value`: `Int`, `String` or `Bool`. */
export function literalBase(value: LiteralValue): LiteralBase {
  switch (typeof value) {
    case 'bigint':
      return 'Int';
    case 'string':
      return 'String';
    default:
      return 'Bool';
  }
}

/**
 * The type a value of `type` widens to without a literal type: a literal's base, `String` for the
 * keys of a struct not known yet, each a String literal (§5.2), else itself.
 */
export function baseOf(type: Type): Type {
  if (type.kind === 'keys') {
    return primitiveType('String');
  }
  return type.kind === 'literal' ? primitiveType(literalBase(type.value)) : type;
}

/** The primitive a literal's value is a value of. */
type LiteralBase = 'Int' | 'String' | 'Bool';

/**
 * Whether `type` holds one value by its form alone, reading no declaration, as building a union
 * may not: a literal, `None`, `Unit`, or a tuple or shape of these. Two such types of different keys
 * share no value and hold no other's.
 */
export function holdsOneValueByForm(type: Type): boolean {
  return holdsOneValueAs(type, () => false);
}

/**
 * Whether `type` holds one value, as `holdsOneValueByForm` says, a type no form tells deciding by
 * `ofLeaf`.
 */
export function holdsOneValueAs(type: Type, ofLeaf: (leaf: Type) => boolean): boolean {
  switch (type.kind) {
    case 'literal':
      return true;
    case 'primitive':
      return type.name === 'None' || type.name === 'Unit';
    case 'tuple':
      return type.elements.every((element) => holdsOneValueAs(element, ofLeaf));
    case 'anonymous':
      return type.fields.every((field) => holdsOneValueAs(field.type, ofLeaf));
    default:
      return ofLeaf(type);
  }
}
