/**
 * Where a condition stands for a type (proposal 22, Rules 3, 5 and 7): a nested position of a
 * condition or a case's pattern (a type argument, a tuple's item, a function type's part, a struct
 * type's entry), where a keyword condition (`ConditionType`), a trait, a shape or `_` is a condition
 * on the part standing there; elsewhere a type is expected. Where `_` is that unnamed type rather
 * than a name has one home (`readsAsUnnamed`), which the binder and the checker both ask.
 */

import type { SyntaxTree } from '../tree/index.ts';
import type { NodeOf } from '../tree/node.ts';
import { parentOf } from '../tree/traversal.ts';
import { atNestedPosition, bareReadingOf, type ConditionNode } from './conditions.ts';
import type { TypeNode } from './index.ts';

/** Whether `node` is `_` where a type stands: the unnamed type a condition's judge finds (Rule 2). */
export function isUnnamedType(node: TypeNode): boolean {
  const [only, ...others] = node.kind === 'NamedType' ? node.path : [];
  return (
    node.kind === 'NamedType' &&
    others.length === 0 &&
    node.typeArguments.length === 0 &&
    only?.text === '_'
  );
}

/**
 * Whether `node` is `_` read as the unnamed type a condition's judge finds (proposal 22, Rule 2): at
 * a nested position of a condition, or as a bare part a site reads as a condition (`T: _`, a shape's
 * `x: _`, a struct type's `y: _` inside a condition), so no name is read.
 */
export function readsAsUnnamed(tree: SyntaxTree, node: TypeNode): boolean {
  if (!isUnnamedType(node)) {
    return false;
  }
  const part = parentOf(tree, node);
  return (
    atNestedPosition(tree, node) ||
    (part?.kind === 'ConditionPart' &&
      part.relation === undefined &&
      bareReadingOf(tree, part) !== 'type')
  );
}

/**
 * `within Int?`, `exactly String`, `extends C` or `in U` where a type stands: a condition on the
 * type at that position (proposal 22, Rules 3 and 7: every type position of a condition or a case's
 * pattern takes one, `Box<within Int?>`). Written anywhere else it is a compile error.
 */
export interface ConditionType extends NodeOf<'ConditionType'> {
  readonly condition: ConditionNode;
}
