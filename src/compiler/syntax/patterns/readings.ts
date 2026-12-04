/**
 * Reading patterns: their heads, whether one takes a value apart, and the names its targets bind.
 */

import { type Handlers, handlerOf } from '../../../foundation/structures/kind-table.ts';
import type { Identifier, Invalid } from '../tree/node.ts';
import type { NamedType } from '../types/index.ts';
import type { NamePattern, Pattern, PatternPart, WildcardPattern } from './index.ts';
import type { StructPattern, VariantCallPattern } from './structs.ts';

/** A part of a declaration's or loop's target that takes a value: a name, or `_`. */
type TargetLeaf = Identifier | WildcardPattern;
// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.

const targetLeafHandlers: Handlers<undefined, Pattern | PatternPart, [], readonly TargetLeaf[]> = {
  NamePattern: (_, node) => (node.path.length === 1 ? node.path : []),
  BindFieldPattern: (_, node) => [node.alias ?? node.field],
  AsPattern: (_, node) => [...targetLeaves(node.pattern), node.name],
  NestedFieldPattern: (_, node) => targetLeaves(node.pattern),
  ParenthesizedPattern: (_, node) => targetLeaves(node.pattern),
  TuplePattern: (_, node) => node.elements.flatMap(targetLeaves),
  StructPattern: (_, node) =>
    [...node.fields, ...(node.rest === undefined ? [] : [node.rest])].flatMap(targetLeaves),
  VariantCallPattern: (_, node) => node.arguments.flatMap(targetLeaves),
  NamedPatternArgument: (_, node) => targetLeaves(node.pattern),
  OtherFieldsPattern: () => [],
  // Every alternative binds the first's names (§11.3).
  OrPattern: (_, node) =>
    node.alternatives[0] === undefined ? [] : targetLeaves(node.alternatives[0]),
  ArrayPattern: (_, node) => node.elements.flatMap(targetLeaves),
  RestPattern: (_, node) => [node.target],
  RangePattern: () => [],
  AnyPattern: () => [],
  WildcardPattern: (_, node) => [node],
  LiteralPattern: () => [],
  CompareFieldPattern: () => [],
  Missing: () => [],
  Invalid: () => [],
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

function targetLeaves(node: Pattern | PatternPart | Invalid): readonly TargetLeaf[] {
  return handlerOf(targetLeafHandlers, node)(undefined, node);
}

/** A pattern naming a type or variant: a name, or one taking it apart, in braces or as a call. */
export type HeadedPattern = NamePattern | StructPattern | VariantCallPattern;

/** Whether `node` takes apart what its head names, in braces or as a call (`patternHead`). */
export function isTakingApart<Node extends { readonly kind: string }>(
  node: Node,
): node is Extract<Node, { readonly kind: 'StructPattern' | 'VariantCallPattern' }> {
  return node.kind === 'StructPattern' || node.kind === 'VariantCallPattern';
}

/**
 * The name `node` names a type or variant by, with any type arguments: a name pattern itself, or
 * a struct or call pattern's head; undefined for any other.
 */
export function patternHead(node: Pattern | PatternPart): NamePattern | NamedType | undefined {
  switch (node.kind) {
    case 'NamePattern':
      return node;
    case 'StructPattern':
      return node.type;
    case 'VariantCallPattern':
      return node.callee;
    default:
      return undefined;
  }
}

/** `node` without the parentheses around it. */
export function unparenthesizedPattern(node: Pattern): Pattern {
  return node.kind === 'ParenthesizedPattern' ? unparenthesizedPattern(node.pattern) : node;
}

/** Whether `node` matches literals only: a literal (`none`, `true` included), or `|` of them. */
export function matchesLiteralsOnly(node: Pattern): boolean {
  const inner = unparenthesizedPattern(node);
  return (
    inner.kind === 'LiteralPattern' ||
    (inner.kind === 'OrPattern' && inner.alternatives.every(matchesLiteralsOnly))
  );
}

/**
 * The names a declaration's or loop's target binds, in source order. There, unlike in a `match`
 * case, a bare name always binds whatever its case; a qualified one refers, so it binds nothing.
 */
export function targetNames(node: Pattern | PatternPart | Invalid): readonly Identifier[] {
  return targetLeaves(node).filter((leaf): leaf is Identifier => leaf.kind === 'Identifier');
}
