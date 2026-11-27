/**
 * The built-in types every program has (§4.1), as values of the type model (type/index.ts): each
 * primitive by its name, and tuples. A tuple is built through `tupleType`, which makes the empty
 * one the primitive `Unit` (§4.5), so `()` and `Unit` are one type wherever either is written, and
 * `tupleElements` reads `Unit` back as no elements. A literal's base is a primitive too
 * (`literalBase`, `baseOf`): mapping a literal to its primitive is representation, not a rule.
 */

import type { PrimitiveName } from '../../../../foundation/language/primitives.ts';
import type { ErrorType, PrimitiveType, Type } from './index.ts';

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
