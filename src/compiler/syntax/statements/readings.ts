/**
 * Reading statements as the language means them (§7.1, §11.1, §16): a block's tail, which gives its
 * value, and the tails giving a branching expression's; the name a `drop` releases, what a construct
 * running over a struct's fields checks once per field, and whether a transient declaration leads
 * its function's body.
 */

import type { FieldComprehension } from '../expressions/collections.ts';
import { casesOf } from '../expressions/control/match.ts';
import type { Expression } from '../expressions/index.ts';
import { unparenthesized } from '../expressions/index.ts';
import type { StructComprehension } from '../expressions/structs/index.ts';
import type { SyntaxNode } from '../tree/index.ts';
import type { Identifier, NodeOf } from '../tree/node.ts';
import type { Block, Drop } from './index.ts';
import type { FieldLoop } from './loops.ts';

/** The name `drop` releases, parentheses seen through; undefined when it drops a value (§16). */
export function droppedName(node: Drop): Identifier | undefined {
  const value = unparenthesized(node.value);
  return value.kind === 'Identifier' ? value : undefined;
}

/**
 * A construct running over a struct's fields (§11.1): a field loop, an array or a struct
 * comprehension.
 */
export type OverFields = FieldLoop | FieldComprehension | StructComprehension;

export function isOverFields(node: { readonly kind: string }): node is OverFields {
  return overFieldsKinds.has(node.kind);
}

/**
 * What `node`'s passes check once per field, beside its header's key and value: a loop's or an
 * array comprehension's body, a struct comprehension's bracketed key and value.
 */
export function passedParts(node: OverFields): readonly (Block | Expression)[] {
  switch (node.kind) {
    case 'FieldLoop':
      return [node.body];
    case 'FieldComprehension':
      return [node.body];
    default:
      return [node.key, node.value];
  }
}

/**
 * The expression whose value is the block's (§10.1): its last statement's, when that is an
 * expression statement. A block ending in any other statement, or empty, has none, and is `Unit`
 * or `Never`.
 */
export function tailExpressionOf(block: Block): Expression | undefined {
  const last = block.statements.at(-1);
  return last?.kind === 'ExpressionStatement' ? last.expression : undefined;
}

/**
 * The tail expression of each branch of an `if` with an `else` or of a `match` (§10.1), undefined
 * for a branch with none; none for any other node, whose value no branch gives.
 */
export function branchTails(node: Expression): readonly (Expression | undefined)[] {
  const branching = unparenthesized(node);
  switch (branching.kind) {
    case 'If':
      return branching.elseClause === undefined
        ? []
        : [...branching.branches, branching.elseClause].map(({ body }) => tailExpressionOf(body));
    case 'Match':
      return casesOf(branching).map(({ body }) => tailExpressionOf(body));
    default:
      return [];
  }
}

/**
 * Where a block's value comes from, for a report about it: its tail expression, last statement, or
 * itself.
 */
export function tailNodeOf(block: Block): NodeOf<string> {
  return tailExpressionOf(block) ?? block.statements.at(-1) ?? block;
}

const overFieldsKinds: ReadonlySet<string> = new Set<OverFields['kind']>([
  'FieldLoop',
  'FieldComprehension',
  'StructComprehension',
]);

/**
 * Whether the statement first in `holders`, then the nodes holding it outward, stands where a
 * transient may (§7.1): in the block a declared function or a lambda runs, every statement before
 * it a transient declaration.
 */
export function leadsFunctionBody([node, block, holder, outer]: readonly SyntaxNode[]): boolean {
  if (node === undefined || block?.kind !== 'Block' || !runsAsBody(holder, outer)) {
    return false;
  }
  const statements: readonly SyntaxNode[] = block.statements;
  const before = block.statements.slice(0, statements.indexOf(node));
  return before.every((each) => each.kind === 'VariableDeclaration' && each.isTransient);
}

/**
 * Whether a block `holder` holds, itself held by `outer`, is the body a function runs: a declared
 * function's, the one block it holds, or a lambda's braces.
 */
function runsAsBody(holder: SyntaxNode | undefined, outer: SyntaxNode | undefined): boolean {
  if (holder?.kind === 'FunctionDeclaration') {
    return true;
  }
  return holder?.kind === 'BlockExpression' && outer?.kind === 'Lambda' && outer.body === holder;
}
