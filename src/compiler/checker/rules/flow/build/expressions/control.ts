/**
 * Control (§11.1; `await` and `select` are waits.ts's):
 *
 * - `if`: each condition runs where the ones before failed, then its body or the next condition;
 *   without an `else` it gives `Unit` on every path, its bodies run for what they do, whatever they
 *   give (a value only where it is written as a statement, which checking held it to); a
 *   condition checking decided, or its instantiation does (`FlowBuilder.decided`), runs alone,
 *   ruling its body out when false and every later branch when true. A branch is a scope its
 *   condition binds into, ended on both of its paths. `match` tests each case's pattern and guard
 *   in turn, a failing guard ending the case's scope.
 * - `??` runs its right side only sometimes, as `and` and `or` do (logic.ts). Postfix `?` on an optional uses
 *   the same presence branch as `??` and returns none on absence. On a Result it reads the Ok
 *   payload or returns an Err of the enclosing result type, converting its payload (§12).
 * - A comparison its operands' types decide is that constant, its operands still run; any other is
 *   the built-in `==`, or what the `op_compare`, the `includes` or a recording type's function
 *   checking made gives, related or negated.
 *
 * A construct giving a value gives it through a temporary each path copies its value into.
 */

import type { If } from '../../../../../syntax/expressions/control/index.ts';
import type { Is, Match } from '../../../../../syntax/expressions/control/match.ts';
import { casesOf } from '../../../../../syntax/expressions/control/match.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import {
  type Comparison,
  isComparison,
} from '../../../../../syntax/expressions/operators/comparisons.ts';
import {
  type BinaryMeaning,
  binaryOperators,
  unaryOperators,
} from '../../../../../syntax/expressions/operators/index.ts';
import type { Binary, Unary } from '../../../../../syntax/expressions/operators/nodes.ts';
import type { Block } from '../../../../../syntax/statements/index.ts';
import type { SyntaxNode } from '../../../../../syntax/tree/index.ts';
import { unitForm } from '../../../../surface/declared/constants/literal-forms.ts';
import type { BlockId, ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { FlowBuilder } from '../builder/flow-builder.ts';
import { implicitCall, resolvedCall } from '../implicit-calls.ts';
import { matchPattern } from '../parts.ts';
import { presentOr } from './chains.ts';
import { logicFlow, notFlow } from './logic.ts';

export function ifFlow(builder: FlowBuilder, node: If): ValueId {
  const given = { result: builder.temporaryOf(node), end: builder.newBlock() };
  const otherwise = node.elseClause?.body;
  const giveUnit = () => builder.compute(given.result, node, { kind: 'constant', form: unitForm });
  // Past a condition always true, no branch is reached.
  const always = node.branches.findIndex((branch) => builder.decided(branch.condition) === true);
  const reached = always < 0 ? node.branches : node.branches.slice(0, always + 1);
  for (const branch of reached) {
    if (builder.decided(branch.condition) === false) {
      builder.expression(branch.condition);
    } else {
      guarded(builder, {
        scope: branch,
        condition: branch.condition,
        body: () => {
          if (otherwise === undefined) {
            effectBlock(builder, branch.body);
            giveUnit();
          } else {
            valueInto(builder, given.result, branch.body);
          }
        },
        leave: () => builder.end({ kind: 'goto', to: given.end }),
      });
    }
  }
  if (always >= 0) {
    // A condition always true never fails, so nothing runs past it: no `else`, no `Unit`.
    builder.end({ kind: 'stop' });
  } else if (otherwise !== undefined && builder.decided(otherwise) !== false) {
    giveInto(builder, given, otherwise);
  } else {
    giveUnit();
    builder.end({ kind: 'goto', to: given.end });
  }
  builder.resumeIn(given.end);
  return given.result;
}

/** A body run for what it does, a loop's or a statement `if`'s: every statement, in its scope. */
export function effectBlock(builder: FlowBuilder, node: Block): void {
  builder.scopes.inScope(node, () => {
    for (const statement of node.statements) {
      builder.statement(statement);
    }
  });
}

/**
 * A scope entered through a condition that may not hold (§7.1, §16): an `if`'s branch, a `while`'s
 * pass, a guarded case.
 */
interface Guarded {
  readonly scope: SyntaxNode;
  /** What runs in the scope before the condition: a case's pattern. */
  readonly before?: () => void;
  readonly condition: Expression;
  /** What runs where the condition holds, after its temporaries are released. */
  readonly body: () => void;
  /** Where the body goes once its scope has ended. */
  readonly leave: () => void;
}

/**
 * Builds `guarded`, going on where its condition fails: there, the scope's variables so far and
 * the condition's temporaries are released, as they are before the body where it holds.
 */
export function guarded(
  builder: FlowBuilder,
  { scope, before, condition, body, leave }: Guarded,
): void {
  const otherwise = builder.newBlock();
  builder.scopes.inScope(scope, () => {
    before?.();
    const { result: value, made: header } = builder.claimedIn(() => builder.expression(condition));
    const [holds, fails] = builder.branch({ kind: 'condition', value }) as [BlockId, BlockId];
    builder.resumeIn(fails);
    builder.scopes.leave(condition, header);
    builder.end({ kind: 'goto', to: otherwise });
    builder.resumeIn(holds);
    builder.scopes.releaseMade(header, condition);
    body();
  });
  leave();
  builder.resumeIn(otherwise);
}

/**
 * Each case not ruled out, in turn: its pattern tested and bound, then its guard; where they hold,
 * the subject's temporaries are released and its body gives the `match`'s value.
 */
export function matchFlow(builder: FlowBuilder, node: Match): ValueId {
  const { result: subject, made: header } = builder.claimedIn(() =>
    builder.expression(node.subject),
  );
  const given = { result: builder.temporaryOf(node), end: builder.newBlock() };
  const cases = casesOf(node).filter((each) => builder.decided(each.body) !== false);
  for (const each of cases) {
    const failed = builder.newBlock();
    const tested = () => matchPattern(builder, each.pattern, subject, failed);
    const body = () => {
      builder.scopes.releaseMade(header, node.subject);
      valueInto(builder, given.result, each.body);
    };
    const leave = () => builder.end({ kind: 'goto', to: given.end });
    if (each.guard === undefined) {
      builder.scopes.inScope(each, () => {
        tested();
        body();
      });
      leave();
    } else {
      guarded(builder, { scope: each, before: tested, condition: each.guard, body, leave });
      builder.end({ kind: 'goto', to: failed });
    }
    builder.resumeIn(failed);
  }
  builder.end({ kind: 'stop' });
  builder.resumeIn(given.end);
  return given.result;
}

/** `x is P`: whether `x` matches `P`, `false` where its type rules the match out (§11.1). */
export function isFlow(builder: FlowBuilder, node: Is): ValueId {
  const subject = builder.expression(node.subject);
  const result = builder.temporaryOf(node);
  const holds = (value: boolean) =>
    builder.compute(result, node, { kind: 'constant', form: { kind: 'primitive', value } });
  if (builder.decided(node) === false) {
    return holds(false);
  }
  const failed = builder.newBlock();
  const end = builder.newBlock();
  matchPattern(builder, node.pattern, subject, failed);
  holds(true);
  builder.end({ kind: 'goto', to: end });
  builder.resumeIn(failed);
  holds(false);
  builder.continueIn(end);
  return result;
}

export function binaryFlow(builder: FlowBuilder, node: Binary): ValueId {
  const { meaning }: { readonly meaning: BinaryMeaning } = binaryOperators[node.operator];
  if (meaning.kind === 'coalesce') {
    return nullishFlow(builder, node);
  }
  if (meaning.kind === 'logic') {
    return logicFlow(builder, node, meaning.rightWhen);
  }
  const left = builder.expression(node.left);
  const result = builder.temporaryOf(node);
  const right = builder.expression(node.right);
  if (!isComparison(node)) {
    const call = builder.body.resolved.get(node);
    return resolvedCall(builder, call, { site: node, passed: [left, right], into: result });
  }
  const decided = builder.decided(node);
  if (decided === undefined) {
    compared(builder, node, [left, right], result);
  } else {
    builder.compute(result, node, {
      kind: 'constant',
      form: { kind: 'primitive', value: decided },
    });
  }
  return result;
}

/** `not x` is the language's own, but on a recorded value; any other operator is its call. */
export function unaryFlow(builder: FlowBuilder, node: Unary): ValueId {
  if (unaryOperators[node.operator].meaning.kind === 'negation') {
    return notFlow(builder, node);
  }
  const operand = builder.expression(node.operand);
  return resolvedCall(builder, builder.body.resolved.get(node), {
    site: node,
    passed: [operand],
    into: builder.temporaryOf(node),
  });
}

/**
 * What `node` gives, into `result`: the built-in `==`, `!=` negated; whether the `includes`
 * checking made at its right operand, which takes the collection first, gives true, negated for
 * `not in`; whether the `op_compare` made there gives a result in its relation; or what the function
 * its recording operand (`receiver`) calls gives, that operand first.
 */
function compared(
  builder: FlowBuilder,
  node: Comparison,
  [left, right]: readonly [ValueId, ValueId],
  result: ValueId,
): void {
  const { meaning } = binaryOperators[node.operator];
  const recorded = builder.body.resolved.get(node);
  if (recorded !== undefined) {
    const passed = recorded.receiver === node.right ? [right, left] : [left, right];
    negatedInto(builder, node, result, (into) =>
      resolvedCall(builder, recorded, { site: node, passed, into }),
    );
  } else if (meaning.kind === 'equality') {
    builder.compute(result, node, { kind: 'equal', negated: meaning.negated }, [left, right]);
  } else if (meaning.kind === 'membership') {
    const site = node.right;
    negatedInto(builder, node, result, (into) =>
      implicitCall(builder, 'includes', { site, passed: [right, left], into }),
    );
  } else if (meaning.kind === 'order') {
    const comparison = implicitCall(builder, 'compare', {
      site: node.right,
      passed: [left, right],
    });
    builder.compute(result, node, { kind: 'order', relation: meaning.relation }, [comparison]);
  }
}

/** What `asked` gives, into `result`; for `!=` and `not in`, `not` of it. */
function negatedInto(
  builder: FlowBuilder,
  node: Comparison,
  result: ValueId,
  asked: (into: ValueId | undefined) => ValueId,
): void {
  const { meaning } = binaryOperators[node.operator];
  if (!('negated' in meaning && meaning.negated)) {
    asked(result);
    return;
  }
  const given = asked(undefined);
  if (builder.body.implicitCallOf(node, 'not') === undefined) {
    builder.compute(result, node, { kind: 'not' }, [given]);
  } else {
    implicitCall(builder, 'not', { site: node, passed: [given], into: result });
  }
}

/** Branch before applying the left producer's fit: only the unwrapped value is constructed. */
function nullishFlow(builder: FlowBuilder, node: Binary): ValueId {
  const whole = builder.unfitted(node.left);
  const result = builder.temporaryOf(node);
  const join = builder.newBlock();
  const fitted = builder.body.fitsAt(node.left);
  const steps = fitted === 'misfit' ? [] : fitted;
  const [first] = steps;
  const inside = first === undefined ? result : builder.temporary(node.left, first.from);
  presentOr(builder, whole, { site: node, tested: node.left, into: inside }, () => {
    const right = builder.expression(node.right);
    builder.emit({ op: 'copy', site: node, into: result, from: right, fit: undefined });
    builder.end({ kind: 'goto', to: join });
  });
  if (first !== undefined) {
    const value = builder.converted(node.left, inside, steps);
    builder.emit({ op: 'copy', site: node, into: result, from: value, fit: undefined });
  }
  builder.continueIn(join);
  return result;
}

/** Where a construct's paths give their value: its result, and the block they meet at. */
export interface Given {
  readonly result: ValueId;
  readonly end: BlockId;
}

/** `body`'s value copied into `result`. */
export function valueInto(builder: FlowBuilder, result: ValueId, body: Block): void {
  const value = builder.block(body);
  builder.emit({ op: 'copy', site: body, into: result, from: value, fit: undefined });
}

/** `body`'s value given as the construct's, then on to where its paths meet. */
export function giveInto(builder: FlowBuilder, given: Given, body: Block): void {
  valueInto(builder, given.result, body);
  builder.end({ kind: 'goto', to: given.end });
}
