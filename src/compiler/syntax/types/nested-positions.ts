/**
 * Where a condition stands for a type (proposal 22, Rules 3, 5 and 7): a nested position of a
 * condition or a case's pattern (a type argument, a tuple's item, a function type's part, a struct
 * type's entry), where a keyword condition (`ConditionType`), a trait, a shape or `_` is a condition
 * on the part standing there; elsewhere a type is expected.
 */

import type { NodeOf } from '../tree/node.ts';
import type { ConditionNode } from './conditions.ts';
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
 * `within Int?`, `exactly String`, `extends C` or `in U` where a type stands: a condition on the
 * type at that position (proposal 22, Rules 3 and 7: every type position of a condition or a case's
 * pattern takes one, `Box<within Int?>`). Written anywhere else it is a compile error.
 */
export interface ConditionType extends NodeOf<'ConditionType'> {
  readonly condition: ConditionNode;
}
