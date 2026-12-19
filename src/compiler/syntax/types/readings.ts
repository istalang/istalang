/**
 * Reading written types: their levels, the one home of the grammar's precedence for a printer
 * deciding parentheses, a type without its parentheses, which kinds are written types, and which
 * types a node lists in `<…>`.
 */

import type { SyntaxNode } from '../tree/index.ts';
import type { Invalid, Missing } from '../tree/node.ts';
import type { InferType, NamedType, RestType, TypeNode } from './index.ts';

/**
 * The levels type operators bind at, loosest first (§4.2): `|`, `&`, `-`, then the postfix `?`,
 * `.Name` and `[K]`. A bare `keyof` or `any` binds tighter than all but the postfix ones.
 */
export const typeLevels = ['union', 'meet', 'difference', 'postfix'] as const;

export type TypeLevel = (typeof typeLevels)[number];

/** The level `node`'s own operator binds at as written: a type with none at `postfix`, tightest. */
export function typeLevelOf(node: TypeNode): TypeLevel {
  switch (node.kind) {
    case 'UnionType':
      return 'union';
    case 'MeetType':
      return 'meet';
    case 'DifferenceType':
      return 'difference';
    default:
      return 'postfix';
  }
}

/** Whether an operator of level `own` binds looser than one of `level`, needing parentheses there. */
export function bindsLooser(own: TypeLevel, level: TypeLevel): boolean {
  return typeLevels.indexOf(own) < typeLevels.indexOf(level);
}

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
  WordedType: true,
  AnyType: true,
  UnionType: true,
  MeetType: true,
  DifferenceType: true,
  LiteralType: true,
  MemberType: true,
  IndexedType: true,
  KeyofType: true,
  TypeofType: true,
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

/**
 * The types `node` lists between `<` and `>`: its type parameters, or its type arguments. Only the
 * tree tells that `<` from a comparison's.
 */
export function typeListOf(node: SyntaxNode): readonly SyntaxNode[] {
  if ('typeParameters' in node) {
    return node.typeParameters;
  }
  return 'typeArguments' in node ? node.typeArguments : [];
}

/** Whether `node` is `...infer A`, an `infer` binding a pack, its `...` written before `infer` (§4.6). */
export function isPackInfer(node: SyntaxNode | undefined): node is InferType {
  return node?.kind === 'InferType' && node.parameter.isPack;
}
