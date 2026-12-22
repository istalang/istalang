/**
 * A chain of comparisons, `a < b <= c` (§10.2), is its links joined by `and`, each operand computed
 * once, in order, and none after a link that fails:
 * `{ const a' = a; const b' = b; a' < b' and { const c' = c; b' <= c' and c' < d } }`.
 *
 * - Each link is a comparison of its own, checked, decided and lowered as one written alone, so a
 *   chain has no rule of its own; an operand shared by two links is a constant each reads, but a
 *   literal or `none`, which computes nothing, each reads as written, so `t == 5 == w` takes `5` as
 *   the literal `==` takes against a type it doesn't fit (constructs/patterns/equality.ts).
 * - The last operand is read once, so it is compared where it is written, held in no constant.
 * - A link stands where its operands are written, so what is reported of it points at them.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { ChainingOperator } from '../../../syntax/expressions/operators/comparisons.ts';
import type { Binary, ChainedComparison } from '../../../syntax/expressions/operators/nodes.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import { spanAcross } from '../../../syntax/tree/positions.ts';
import { type Origin, synthesized } from '../../contexts/synthesized.ts';
import type { CoreExpression } from '../../surface/body/sugars.ts';
import { isWrittenLiteralOrNone } from '../../types/written/written-literals.ts';
import { afterConstants, type HeldConstant, heldConstant } from './core-nodes.ts';
import type { Desugar } from './index.ts';

/** A chain being desugared, and what its core's nodes are built as. */
interface Linking {
  readonly chain: ChainedComparison;
  readonly origin: Origin;
}

export const chainedComparisons: Desugar<ChainedComparison> = {
  core: (_context, chain) => {
    const linking = { chain, origin: { sugar: chain, role: 'link' } };
    const first = held(operandAt(chain, 0), linking.origin);
    return linksFrom(linking, 0, first.read, first.declarations);
  },
  wording: {},
};

/**
 * The links of `chain` from the one at `index` on, its left operand read as `left`, computed after
 * `constants`: that link, and when it holds, the rest.
 */
function linksFrom(
  linking: Linking,
  index: number,
  left: Expression,
  constants: readonly VariableDeclaration[],
): CoreExpression {
  const { chain, origin } = linking;
  const operator = chain.operators[index] ?? unreachable('A link has an operator.');
  const operand = operandAt(chain, index + 1);
  if (index === chain.operators.length - 1) {
    const last = link(origin, left, operator, operand);
    return withConstants(linking, constants, last);
  }
  const right = held(operand, origin);
  const holds = link(origin, left, operator, right.read);
  const rest = linksFrom(linking, index + 1, right.readAgain(), []);
  const both = link(origin, holds, 'and', rest);
  return withConstants(linking, [...constants, ...right.declarations], both);
}

/** An operand two links read, and the constants computing it first, if it computes anything. */
interface HeldOperand {
  readonly declarations: readonly VariableDeclaration[];
  /** Its first read. */
  readonly read: Expression;
  /** A later read, a node of its own. */
  readonly readAgain: () => Expression;
}

/**
 * `operand`, held for the links reading it: a literal or `none` read as written, then as a copy of
 * it; any other in a constant.
 */
function held(operand: Expression, origin: Origin): HeldOperand {
  if (isWrittenLiteralOrNone(operand)) {
    return { declarations: [], read: operand, readAgain: () => copied(operand, origin) };
  }
  const constant: HeldConstant = heldConstant(operand, operand.span, origin);
  return {
    declarations: [constant.declaration],
    read: constant.read(origin),
    readAgain: () => constant.read(origin),
  };
}

/** A copy of `literal`, a negated one's operand copied too, so no node is read twice. */
function copied(literal: Expression, origin: Origin): Expression {
  const standing = { ...origin, standsFor: literal };
  return literal.kind === 'Unary'
    ? synthesized(standing, { ...literal, operand: copied(literal.operand, origin) })
    : synthesized(standing, { ...literal });
}

/** `value` computed after `constants`, in a block from the first of them to `chain`'s end. */
function withConstants(
  { chain, origin }: Linking,
  constants: readonly VariableDeclaration[],
  value: CoreExpression,
): CoreExpression {
  const [first] = constants;
  return first === undefined
    ? value
    : afterConstants(constants, value, spanAcross(first.span, chain.span), origin);
}

/** `left operator right`, standing where its operands are written. */
function link(
  origin: Origin,
  left: Expression,
  operator: ChainingOperator | 'and',
  right: Expression,
): Binary {
  return synthesized(origin, {
    kind: 'Binary',
    span: spanAcross(left.span, right.span),
    left,
    operator,
    right,
  });
}

function operandAt(chain: ChainedComparison, index: number): Expression {
  return chain.operands[index] ?? unreachable('A chain has one more operand than operators.');
}
