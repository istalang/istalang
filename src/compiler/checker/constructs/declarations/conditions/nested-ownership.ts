/**
 * The conditions written at nested positions (types/written/names/nested-conditions.ts) a condition
 * owns, each its own variable: those in its own operands, none inside another one, an `infer`'s
 * condition or a shape's entry, each of which owns its own, nor in an `in`'s union, where one is a
 * mistake (5148): a member union mentions earlier parameters only (§8.1).
 */

import type { SyntaxNode, SyntaxTree } from '../../../../syntax/tree/index.ts';
import { fieldChildrenOf } from '../../../../syntax/tree/traversal.ts';
import { type ConditionNode, fieldsKindOf } from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { isWrittenType } from '../../../../syntax/types/readings.ts';
import type { NestedCondition } from '../../../types/type/index.ts';
import { nestedConditionAt } from '../../../types/written/names/nested-conditions.ts';
import type { WrittenIn } from '../../../types/written/names/written-in.ts';

/** The nested conditions `node` holds that its own condition owns (the banner), in written order. */
export function nestedConditionsIn(
  written: WrittenIn,
  node: SyntaxNode,
): readonly NestedCondition[] {
  if (isMemberUnionPart(node)) {
    return [];
  }
  return fieldChildrenOf(node).flatMap((child) => {
    const key = isPositionNode(child) ? nestedConditionAt(written, child) : undefined;
    if (key !== undefined) {
      return [key];
    }
    return ownsNothing(written.tree, child) ? [] : nestedConditionsIn(written, child);
  });
}

/** Whether `node` owns the nested conditions under it apart (the banner). */
function ownsNothing(tree: SyntaxTree, node: SyntaxNode): boolean {
  switch (node.kind) {
    case 'InferType':
      return true;
    case 'Fields':
      return fieldsKindOf(tree, node) === 'shape';
    default:
      return false;
  }
}

/** Whether `node` is an `in` part, whose union owns no nested condition (the banner). */
function isMemberUnionPart(node: SyntaxNode): boolean {
  return node.kind === 'ConditionPart' && node.relation === 'in';
}

function isPositionNode(node: SyntaxNode): node is TypeNode | ConditionNode {
  return node.kind === 'Condition' || (isWrittenType(node) && node.kind !== 'RestType');
}
