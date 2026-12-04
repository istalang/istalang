/**
 * Conditions written at the nested positions of a condition (proposal 22, Rules 3, 5 and 7): a type
 * argument, a tuple's item, a function type's parameter or result, or a struct type's entry, inside a
 * condition or a case's pattern (`atNestedPosition`). A type stands there as itself (`Box<Int?>`,
 * compared by its position's variance); a condition stands for the type there: a keyword one
 * (`Box<within Int?>`), a trait or a shape (`Box<Comparable>`, `Box<{ id: Int }>`), `_`, or a struct
 * type's entry other than a type (`y: exactly Int?`).
 *
 * - Each is an anonymous `infer` variable: a type parameter keyed by the node writing it
 *   (`NestedCondition`), made once per node, so every resolution of the node names one parameter.
 *   The condition's judge binds it as it binds `infer` (resolution/meets/), and a body knows it by
 *   its condition.
 * - A condition owns the nested ones written in its own operands, none inside another one, an
 *   `infer`'s condition or a shape's entry, each of which owns its own
 *   (type-parameters/conditions/nested-ownership.ts).
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { Bindings } from '../../../../binder/bindings.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { SyntaxTree } from '../../../../syntax/tree/index.ts';
import {
  atNestedPosition,
  bareOperandOf,
  type ConditionNode,
} from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { isUnnamedType } from '../../../../syntax/types/nested-positions.ts';
import { unparenthesizedType } from '../../../../syntax/types/readings.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { NestedCondition } from '../../type/index.ts';
import { operandKindOf } from './operand-kinds.ts';

/** Where a written node is read: its module, its tree, and what its names are bound to. */
export interface WrittenIn {
  readonly bindings: Bindings;
  readonly tree: SyntaxTree;
  readonly module: ModuleId;
}

/** Where `module`'s written nodes are read, for `checker`. */
export function writtenInOf(checker: CheckerContext, module: ModuleId): WrittenIn {
  return { bindings: checker.bindings, tree: checker.inputs.treeOf(module), module };
}

const keys = new WeakMap<TypeNode | ConditionNode, NestedCondition>();

/** The variable `node` writes at a nested position of a condition; undefined where it writes a type. */
export function nestedConditionAt(
  written: WrittenIn,
  node: TypeNode | ConditionNode,
): NestedCondition | undefined {
  if (!(atNestedPosition(written.tree, node) && writesNestedCondition(written, node))) {
    return undefined;
  }
  return memo(keys, node, () => ({ kind: 'NestedCondition', node, module: written.module }));
}

/** Whether `node`, at a nested position, writes a condition rather than a type (the banner). */
function writesNestedCondition(written: WrittenIn, node: TypeNode | ConditionNode): boolean {
  if (node.kind !== 'Condition') {
    return writesCondition(written, node);
  }
  const operand = bareOperandOf(node);
  return operand === undefined || writesCondition(written, operand);
}

/** Whether a type node writes a condition: a keyword one, `_`, or a trait or a shape, through joins. */
function writesCondition(written: WrittenIn, node: TypeNode): boolean {
  if (node.kind === 'ConditionType' || isUnnamedType(node)) {
    return true;
  }
  return namesCondition(written, node);
}

/** Whether some part of `node`, through `&`, `|` and `?`, names a trait or a shape. */
export function namesCondition(written: WrittenIn, node: TypeNode): boolean {
  const inner = unparenthesizedType(node);
  switch (inner.kind) {
    case 'MeetType':
      return inner.parts.some((part) => namesCondition(written, part));
    case 'UnionType':
      return inner.members.some((member) => namesCondition(written, member));
    case 'OptionalType':
      return namesCondition(written, inner.inner);
    default: {
      const kind = operandKindOf(written.bindings, written.tree, written.module, inner);
      return kind === 'trait' || kind === 'shape';
    }
  }
}
