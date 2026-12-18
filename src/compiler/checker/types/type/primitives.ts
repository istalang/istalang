/**
 * The built-in types every program has (§4.1), as values of the type model (type/index.ts): each
 * primitive by its name, with its constructor and predicate. Literals (literals.ts) and tuples
 * (tuples.ts), which map onto primitives, are representation beside it.
 */

import type { PrimitiveName } from '../../../../foundation/language/primitives.ts';
import type { ErrorType } from './error-type.ts';
import type { PrimitiveType, Type } from './index.ts';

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
