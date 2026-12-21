/**
 * Literal types (§4.2): building one, its text, and whether a type is a literal. A literal's base
 * is a primitive (`literalBase`, `baseOf`): mapping a literal to its primitive is representation,
 * not a rule.
 */

import { opaqueKeysOf } from './computed/computed-types.ts';
import type { LiteralType, LiteralValue, Type } from './index.ts';
import { isPrimitive, primitiveType } from './primitives.ts';

/** The literal type of `value`. */
export function literalType(value: LiteralValue): LiteralType {
  return { kind: 'literal', value };
}

/** A literal type's value as source writes it, a string's quoted as JSON (§4.3). */
export function literalText(value: LiteralValue): string {
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

/**
 * Whether `type` is a literal type or `None`: a union's tag alone says such a member's value, which
 * lowering lays out holding nothing, and §10.2 takes such a side of `==` between unrelated types.
 */
export function isLiteralOrNone(type: Type): boolean {
  return type.kind === 'literal' || isPrimitive(type, 'None');
}

/**
 * Whether `type` is a literal type, or keys of a struct not known yet, each instantiation a String
 * literal (§5.2).
 */
export function isLiteralLike(type: Type): boolean {
  return type.kind === 'literal' || opaqueKeysOf(type) !== undefined;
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
 * The base a value of `type` is a value of at run time: a literal's, `String` for the keys of a
 * struct not known yet, each a String literal (§5.2); undefined for any other type, which is its
 * own.
 */
export function literalBaseOf(type: Type): Type | undefined {
  if (opaqueKeysOf(type) !== undefined) {
    return primitiveType('String');
  }
  return type.kind === 'literal' ? primitiveType(literalBase(type.value)) : undefined;
}

/** The type a value of `type` widens to without a literal type: its literal base, else itself. */
export function baseOf(type: Type): Type {
  return literalBaseOf(type) ?? type;
}

/** The primitive a literal's value is a value of. */
type LiteralBase = 'Int' | 'String' | 'Bool';

/** The field name a key of type `key` names: a String literal's value; undefined for others. */
export function keyName(key: Type): string | undefined {
  return key.kind === 'literal' && typeof key.value === 'string' ? key.value : undefined;
}
