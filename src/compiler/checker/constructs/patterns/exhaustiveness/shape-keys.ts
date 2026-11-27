/** The keys a shape's constructors are named by: a struct's and a tuple's, a variant's or literal's name, a length; and how two compare. */

/** The key of the one constructor of a struct value, and of a tuple. */
export const structKey = 'struct';
export const tupleKey = 'tuple';

/** The key of an array constructor: its item count, or that count and longer when `orMore`. */
interface LengthKey {
  readonly length: number;
  readonly orMore: boolean;
}

/** Tells constructors of one type apart: a named constructor, or an array length. */
export type ConstructorKey = NamedKey | LengthKey;

/** The key of a constructor no length is: a name, or a literal's value (`LiteralKey`). */
export type NamedKey = string | LiteralKey;

/** The key of a literal's one constructor: its value, compared as a value is. */
export interface LiteralKey {
  readonly literal: string | bigint | boolean;
}

/** The key of the constructor of arrays of `length` items, or `length` and more when `orMore`. */
export function lengthKey(length: number, orMore = false): LengthKey {
  return { length, orMore };
}

/** Whether two constructor keys name the same constructor. */
export function sameConstructorKey(left: ConstructorKey, right: ConstructorKey): boolean {
  if (typeof left === 'string' || typeof right === 'string') {
    return left === right;
  }
  if ('literal' in left || 'literal' in right) {
    return 'literal' in left && 'literal' in right && left.literal === right.literal;
  }
  return left.length === right.length && left.orMore === right.orMore;
}

/** One constructor of a type, with its arguments' types. */
export interface ConstructorOf<T, Key extends ConstructorKey = NamedKey> {
  readonly key: Key;
  readonly arguments: readonly T[];
}

/**
 * The constructors of a type; for an array type, its item type, since its constructors are lengths;
 * undefined when no finite set of them makes up its values.
 */
export type Signature<T> = (
  type: T,
) => readonly ConstructorOf<T>[] | { readonly items: T } | undefined;
