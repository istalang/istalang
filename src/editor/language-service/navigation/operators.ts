/**
 * What an operator calls (§10.2), for going to its definition: `op_add` from a `+`, `op_compare` or
 * what a recording type declares from a `<`, `includes` from an `in`, `op_setIndex` from the `=` of an
 * assignment to an element. A built-in operator, a `==` comparing or an `and` deciding, calls nothing.
 *
 * - The operator is the token, not the expression: `a + b` is asked on its `+`.
 * - A `!=` or `not in` of recorded values calls a second function to negate what the first gave,
 *   which alone it reaches, being what the operator means.
 * - A chain's links are built, not written, so a link is told by the operands it stands between, as
 *   a comparison written alone is.
 */

import type { JoinedBody } from '../../../compiler/checker/surface/denotation.ts';
import { checkerOf } from '../../../compiler/compile.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import type { Program } from '../../../compiler/program/program.ts';
import type { Expression } from '../../../compiler/syntax/expressions/index.ts';
import { takesApartInto } from '../../../compiler/syntax/statements/targets.ts';
import type { SyntaxNode, SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import { sameSpan } from '../../../compiler/syntax/tree/span-order.ts';
import { extentIn, nodesAt } from '../../../compiler/syntax/tree/traversal.ts';
import type { Span } from '../../../foundation/text/span.ts';
import { codeTokensOf } from '../reading/tokens.ts';
import type { NamePlace } from './declarations.ts';

/** An operator written, and the names declaring the functions it calls. */
interface OperatorAt {
  readonly span: Span;
  readonly declarations: readonly NamePlace[];
}

type MadeCall = ReturnType<JoinedBody['madeCalls']>[number];

/** The operator at `offset` of `module`, or ending there, that calls a function; else undefined. */
export function operatorAt(
  program: Program,
  module: ModuleId,
  offset: number,
): OperatorAt | undefined {
  const tree = program.modules.get(module)?.tree;
  const operation = tree && operationAt(tree, offset);
  if (operation === undefined) {
    return undefined;
  }
  const { node, span, isItsCall } = operation;
  const checker = checkerOf(program);
  const made = checker.lookup.bodyHolding(module, node)?.madeCalls() ?? [];
  const called = new Set(made.filter(isItsCall).map(({ call }) => call.function));
  return called.size === 0
    ? undefined
    : {
        span,
        declarations: [...called].map((declaration) => ({
          module: checker.moduleOf(declaration),
          name: declaration.name,
        })),
      };
}

/** An operation, the span of the operator asked of, and which calls are that operator's. */
interface Operation {
  readonly node: SyntaxNode;
  readonly span: Span;
  readonly isItsCall: (made: MadeCall) => boolean;
}

/** The operation whose operator the cursor at `offset` is on, and which calls are that operator's. */
function operationAt(tree: SyntaxTree, offset: number): Operation | undefined {
  // Two tokens touch the cursor where they touch each other, as `-x`'s do, one of them the operator.
  const touching = codeTokensOf(tree).filter(
    ({ span }) => span.start <= offset && offset <= span.end,
  );
  return touching.flatMap(({ span }) => {
    const node = nodesAt(tree, span.start).at(-1);
    const isItsCall = node && callsOf(tree, node, span);
    return node === undefined || isItsCall === undefined ? [] : [{ node, span, isItsCall }];
  })[0];
}

/**
 * Which calls the operator at `token` makes, where `node`, the innermost node there, is an operation
 * it writes; undefined for any other node.
 */
function callsOf(
  tree: SyntaxTree,
  node: SyntaxNode,
  token: Span,
): Operation['isItsCall'] | undefined {
  switch (node.kind) {
    case 'Unary':
      return ({ site }) => site === node;
    case 'Assignment':
      return node.operator === '=' ? writing(node.targets) : ({ site }) => site === node;
    case 'Binary':
      return between(node.left, node.right);
    case 'ChainedComparison': {
      const after = node.operands.findIndex(
        (operand) => extentIn(tree, operand).start >= token.end,
      );
      const [left, right] = [node.operands[after - 1], node.operands[after]];
      return left && right && between(left, right);
    }
    default:
      return undefined;
  }
}

/** The calls writing the elements `targets` name, each of them or a target it takes apart into. */
function writing(targets: readonly Expression[]): Operation['isItsCall'] {
  return (made) =>
    made.kind === 'call' &&
    made.role === 'write' &&
    targets.some((target) => takesApartInto(target, made.site as Expression));
}

/** The calls of an operator between `left` and `right`: its own, or made at its right operand. */
function between(left: Expression, right: Expression): Operation['isItsCall'] {
  return (made) => {
    const role = made.kind === 'call' ? made.role : undefined;
    if (role === 'compare' || role === 'includes') {
      return sameSpan(made.site.span, right.span);
    }
    const site = made.site as SyntaxNode;
    return (
      role === undefined &&
      site.kind === 'Binary' &&
      sameSpan(site.left.span, left.span) &&
      sameSpan(site.right.span, right.span)
    );
  };
}
