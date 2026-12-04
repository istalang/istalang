/**
 * What braces become once the old spellings go (proposal 22, decision 32), read from the syntax
 * alone, so both condition passes agree on it before and after the meaning flips.
 *
 * - A site assigns braces their kind: a condition (a binder's, an `infer`'s, a case's pattern, an
 *   `extends` or `is` operand, an `any(…)`, a shape's body) a shape; a type (a field, a parameter,
 *   an alias body, a `within`, `exactly` or `in` operand) a struct type. Nested braces, type
 *   arguments included, inherit the nearest site's kind, and `struct` switches to a struct type.
 * - An old struct constraint, `struct { … }` after `is` or at a case's top, becomes a shape: the
 *   pass drops its `struct`, so braces under it inherit a shape.
 */

import type { SyntaxNode, SyntaxTree } from '../../../../src/compiler/syntax/tree/index.ts';
import { parentOf } from '../../../../src/compiler/syntax/tree/traversal.ts';
import type {
  ConditionPartNode,
  FieldsNode,
} from '../../../../src/compiler/syntax/types/conditions.ts';

type Kind = 'structType' | 'shape';

/** Nodes a site's kind passes through to the braces they hold. */
const passing = new Set<SyntaxNode['kind']>([
  'NamedType',
  'OptionalType',
  'TupleType',
  'ParenthesizedType',
  'FunctionType',
  'ReferenceType',
  'UnionType',
  'MeetType',
  'DifferenceType',
  'IndexedType',
  'KeyofType',
  'InferType',
  'Condition',
]);

/** Relations whose operand is a type, so braces there are a struct type. */
const typeOperands = new Set<ConditionPartNode['relation']>(['within', 'exactly', 'in']);

/** Whether `node` is an old struct constraint: `struct` braces, or bare `struct`, read the old way. */
export function isOldConstraint(tree: SyntaxTree, node: FieldsNode): boolean {
  return node.isStruct && oldSiteOf(tree, node);
}

/** What `node` is once the old spellings are gone. */
export function newKindOf(tree: SyntaxTree, node: FieldsNode): Kind {
  if (isOldConstraint(tree, node)) {
    return 'shape';
  }
  return node.isStruct ? 'structType' : siteKindOf(tree, node);
}

/** The kind the nearest site above `node` assigns. */
function siteKindOf(tree: SyntaxTree, node: SyntaxNode): Kind {
  const holder = parentOf(tree, node);
  if (holder === undefined) {
    return 'structType';
  }
  switch (holder.kind) {
    case 'ShapeDeclaration':
    case 'AnyType':
      return 'shape';
    case 'Fields':
      return newKindOf(tree, holder);
    case 'FieldEntry':
      return siteKindOf(tree, holder);
    case 'ConditionPart':
      return typeOperands.has(holder.relation) ? 'structType' : siteKindOf(tree, holder);
    case 'TypeBinder':
      return holder.condition === node ? 'shape' : 'structType';
    case 'TypeCase':
      return holder.pattern === node ? 'shape' : 'structType';
    default:
      return passing.has(holder.kind) ? siteKindOf(tree, holder) : 'structType';
  }
}

/** Whether `node` stands where the old reading holds: after `is`, or at a case's top. */
function oldSiteOf(tree: SyntaxTree, node: SyntaxNode): boolean {
  const holder = parentOf(tree, node);
  if (holder === undefined) {
    return false;
  }
  if (holder.kind === 'ConditionPart') {
    return holder.relation === 'is' || (holder.relation === undefined && isCaseTop(tree, holder));
  }
  return holder.kind === 'MeetType' || holder.kind === 'ParenthesizedType'
    ? oldSiteOf(tree, holder)
    : false;
}

/** Whether `part` is a case's whole pattern. */
export function isCaseTop(tree: SyntaxTree, part: ConditionPartNode): boolean {
  const condition = parentOf(tree, part);
  return condition !== undefined && parentOf(tree, condition)?.kind === 'TypeCase';
}
