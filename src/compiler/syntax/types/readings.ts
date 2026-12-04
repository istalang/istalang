/**
 * Reading written types: their levels, a type without its parentheses, and which kinds are
 * written types.
 */

import type { Invalid, Missing } from '../tree/node.ts';
import type { NamedType, RestType, TypeNode } from './index.ts';

/**
 * The levels type operators bind at, loosest first (§4.2): `|`, `&`, `-`, then the postfix `?`,
 * `.Name` and `[K]`. A bare `keyof` or `any` binds tighter than all but the postfix ones.
 */
export const typeLevels = ['union', 'meet', 'difference', 'postfix'] as const;

export type TypeLevel = (typeof typeLevels)[number];

/** `node` without the parentheses around it, which only group: `(A)` is `A`. */
export function unparenthesizedType(node: TypeNode): TypeNode {
  return node.kind === 'ParenthesizedType' ? unparenthesizedType(node.inner) : node;
}

/** A node that writes a type, or a function type's rest: what a type position holds. */
type WrittenType = Exclude<TypeNode, Missing | Invalid> | RestType;
// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.

const writtenTypeKinds = {
  NamedType: true,
  OptionalType: true,
  TupleType: true,
  ParenthesizedType: true,
  FunctionType: true,
  RestType: true,
  Fields: true,
  ReferenceType: true,
  AnyType: true,
  UnionType: true,
  MeetType: true,
  DifferenceType: true,
  LiteralType: true,
  MemberType: true,
  IndexedType: true,
  KeyofType: true,
  InferType: true,
  ConditionType: true,
} as const satisfies Record<WrittenType['kind'], true>;
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** Whether `node` writes a type, or a function type's rest; a missing or invalid one doesn't. */
export function isWrittenType(node: { readonly kind: string }): node is WrittenType {
  return Object.hasOwn(writtenTypeKinds, node.kind);
}

/** A named type's path as written, its names joined by `.`: `Self.Mode`. */
export function namedTypeText({ path }: Pick<NamedType, 'path'>): string {
  return path.map((name) => name.text).join('.');
}
