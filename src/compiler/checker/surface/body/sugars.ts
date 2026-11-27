/** A body's sugars as checked: each sugar and the core expression it stands for, and the children a checked node runs. */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import { fieldChildrenOf, nestsFunction } from '../../../syntax/tree/traversal.ts';

/**
 * The kinds of node checking desugars (checker/constructs/desugaring/): a sugar is checked as the
 * core tree it means where it is written, and every later phase reads that tree in its place
 * (`coreOf`), never the sugar; tools reading a position and the formatter keep the written one.
 */
const sugarKinds = [
  'ChainedComparison',
  'IndentedValue',
  'IsNot',
  'Range',
  'RegexLiteral',
  'TemplateLiteral',
  'Unwrap',
] as const;

export type SugarKind = (typeof sugarKinds)[number];

/** A written node checking desugars. */
export type Sugar = Extract<Expression, { readonly kind: SugarKind }>;

/** An expression of the core language: any but a sugar, which only checking reads. */
export type CoreExpression = Exclude<Expression, Sugar>;

export function isSugar(node: Expression): node is Sugar {
  return (sugarKinds as readonly string[]).includes(node.kind);
}

/** The children of `node` as checked: a sugar's, the core tree it was checked as (`coreOf`). */
export function checkedChildrenOf(
  node: SyntaxNode,
  coreOf: (node: Expression) => CoreExpression | undefined,
): readonly SyntaxNode[] {
  const core = isSugar(node as Expression) ? coreOf(node as Expression) : undefined;
  return core === undefined ? fieldChildrenOf(node) : [core];
}

/**
 * The children of `node` as checked that run where it stands (`bodyChildrenOf`), so a walk over a
 * checked body meets only core code, and never code that runs later.
 */
export function childrenRunning(
  node: SyntaxNode,
  coreOf: (node: Expression) => CoreExpression | undefined,
): readonly SyntaxNode[] {
  return nestsFunction(node) ? [] : checkedChildrenOf(node, coreOf);
}
