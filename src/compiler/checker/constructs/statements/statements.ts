/**
 * Statements and blocks (§7.1, §10.1): one handler per statement kind, each giving the statement's
 * type, and the rule that makes a block an expression.
 *
 * A block's value is its last statement's: an expression statement has its expression's type,
 * `return`, `break` and `continue` have `Never`, and any other statement `Unit` (§11.1). Only the
 * last statement's expression sees the type the block is expected to have, and only it joins the
 * constraint scope the block stands in (wiring/body/scopes/constraint-scope/index.ts); every other
 * statement is checked on its own.
 *
 * A statement of type `Never` never completes, so what follows it runs nowhere (proposal 19,
 * Rule 2): it is still checked, reading the facts it had, but no route through it joins others.
 */

import type { Handlers } from '../../../../foundation/structures/kind-table.ts';
import type { Block, Statement } from '../../../syntax/statements/index.ts';
import type { Invalid } from '../../../syntax/tree/node.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkDiscarded, checkDrop } from '../../rules/disposal/must-use.ts';
import { statementPlace } from '../../surface/declared/annotations/checked-annotation.ts';
import type { Type } from '../../types/type/index.ts';
import { isPrimitive, neverType, unitType } from '../../types/type/primitives.ts';
import { checkLocalFunction } from '../closures/nested-functions.ts';
import { checkFunctionHeader } from '../declarations/functions/function-aliases.ts';
import { unreachable } from '../narrowing/facts.ts';
import { checkAssignment } from './assignments.ts';
import { checkFieldLoop, checkFor, checkLoopExit, checkWhile } from './loops.ts';
import { checkVariableDeclaration } from './variables.ts';

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const statementHandlers: Handlers<
  BodyContext,
  Statement | Invalid,
  [Type | undefined],
  Type
> = {
  ExpressionStatement: (context, node, expected) =>
    context.expression(node.expression, expected, 'statement'),
  VariableDeclaration: (context, node) => {
    checkVariableDeclaration(context, node);
    return unitType;
  },
  Assignment: (context, node) => {
    checkAssignment(context, node);
    return unitType;
  },
  Return: (context, node) => {
    context.returns.check(context, node);
    return neverType;
  },
  Break: checkLoopExit,
  Continue: checkLoopExit,
  While: checkWhile,
  FunctionDeclaration: (context, node) => {
    checkFunctionHeader(context.checker, context.module, node, 'local');
    return checkLocalFunction(context, node);
  },
  For: checkFor,
  FieldLoop: checkFieldLoop,
  Drop: checkDrop,
  Invalid: () => unitType,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** How a block's value is used: as the block's own, or discarded, as a loop's body discards it. */
type BlockUse =
  | { readonly kind: 'value'; readonly expected: Type | undefined }
  | { readonly kind: 'effect' };

/**
 * The type of `block`: that of its last statement, which alone sees the expected type. Every other
 * statement's value is discarded, and so is the last one's when the block runs for its effects.
 */
export function checkBlock(context: BodyContext, block: Block, use: BlockUse): Type {
  const resume =
    use.kind === 'value' && block.statements.length > 1 && context.scopes.isOpen
      ? context.scopes.here()
      : undefined;
  let type: Type = unitType;
  block.statements.forEach((statement, index) => {
    const isValue = use.kind === 'value' && index === block.statements.length - 1;
    if (isValue) {
      const tail = () => checkTail(context, statement, use.expected);
      type = resume === undefined ? tail() : resume(tail);
    } else {
      type = context.statement(statement);
      checkDiscarded(context, statement, type);
    }
    if (isPrimitive(type, 'Never')) {
      context.narrowing.advance(unreachable(context.narrowing.current));
    }
  });
  return type;
}

/**
 * A value block's last statement: an expression statement's expression as a part of the value the
 * block gives, joining the constraint scope it stands in (`BodyContext.part`); any other as a
 * statement.
 */
function checkTail(
  context: BodyContext,
  node: Statement | Invalid,
  expected: Type | undefined,
): Type {
  if (node.kind !== 'ExpressionStatement') {
    return context.statement(node, expected);
  }
  context.checker.annotations.of(context.module, node, statementPlace(node));
  return context.part(node.expression, expected, 'statement');
}
