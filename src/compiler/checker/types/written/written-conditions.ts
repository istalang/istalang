/**
 * How the checker reads a written condition until one resolver reads conditions whole: as the member
 * bound (`in U`) and the bounds (`is A & B`) binders, a shape's entries and type `match` patterns
 * wrote before a condition was one node. Whether braces are a shape stays `fieldsKindOf`'s, the one
 * rule, read through the tree they are written in.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { SyntaxTree } from '../../../syntax/tree/index.ts';
import {
  bareOperandOf,
  type ConditionNode,
  type FieldEntry,
  type FieldsNode,
  fieldsKindOf,
  partsOf,
} from '../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';

/** The union `binder` ranges over, `in U`; undefined for a binder with none. */
export function writtenMemberOf(binder: TypeBinder): TypeNode | undefined {
  return partsOf(binder.condition).find((part) => part.relation === 'in')?.operand;
}

/** What `condition` writes after `is`, each operand as written; none for no `is`. */
export function writtenBounds(condition: ConditionNode | undefined): readonly TypeNode[] {
  return partsOf(condition).flatMap((part) => (part.relation === 'extends' ? [part.operand] : []));
}

/** Every operand `condition` writes, whatever its relation: what a recursion or standing walks. */
export function writtenOperands(condition: ConditionNode): readonly TypeNode[] {
  return partsOf(condition).map((part) => part.operand);
}

/** A shape entry's `: T`; undefined for an entry written with `is` bounds instead. */
export function writtenEntryType(entry: FieldEntry): TypeNode | undefined {
  return bareOperandOf(entry.condition);
}

/** `node` as a shape where `tree` reads it as one (`fieldsKindOf`); undefined for anything else. */
export function writtenShape(tree: SyntaxTree, node: TypeNode): FieldsNode | undefined {
  return node.kind === 'Fields' && fieldsKindOf(tree, node) === 'shape' ? node : undefined;
}

/** What a type `match` case's pattern matches: the one bare operand the parser reads there. */
export function writtenPattern(pattern: ConditionNode): TypeNode {
  return bareOperandOf(pattern) ?? unreachable('A case pattern is one bare operand.');
}
