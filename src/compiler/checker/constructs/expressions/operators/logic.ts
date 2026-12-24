/**
 * `and`, `or` and `not` (§10.2), as their sides are.
 *
 * - On a `Bool` they are the language's own, giving a `Bool`: they short-circuit, so they are never
 *   calls. The right side of `and` runs where its left holds, of `or` where it fails, and each reads
 *   the facts that teaches (proposal 19, Rule 2): its outcomes are its sides' composed. A right side
 *   that records is given where it runs, so the whole is a `Bool` or that.
 * - On a recorded value (resolution/choosing/members/recording-types.ts) each calls the function
 *   its type declares, `and` and `or` computing both sides, neither teaching a fact.
 * - A left side that may be either, `flag or c`, does as the one it is when the program runs.
 *
 * Rejected: turning `flag or c` into `c or flag`, so its function decides. It computes `c` where
 * `flag` says it has no meaning, so `team == none or it.teamId == team` couldn't read `team` as
 * present.
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Binary, Unary } from '../../../../syntax/expressions/operators/nodes.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { Facts, Outcomes } from '../../../contexts/narrowing-facts.ts';
import { isRecording } from '../../../resolution/choosing/members/recording-types.ts';
import { unionOf } from '../../../types/algebra/index.ts';
import { membersOf, type Type } from '../../../types/type/index.ts';
import { baseOf } from '../../../types/type/literals.ts';
import { boolType, errorType, isPrimitive } from '../../../types/type/primitives.ts';
import { checkedCondition } from '../../narrowing/index.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { operandType, resolveRecorded } from './operator-calls.ts';
import { refuseUnmatchedNames } from './unmatched-names.ts';

/** `not x`: of a `Bool`, or of a recorded value, or of one that may be either, as the one it is. */
export function checkNot(context: BodyContext, node: Unary, expected: Type | undefined): Type {
  const { narrowing } = context;
  const { outcomes, type, recorded } = checkSide(context, node.operand);
  if (recorded?.always !== true) {
    narrowing.recordOutcomes(node, { whenTrue: outcomes.whenFalse, whenFalse: outcomes.whenTrue });
  }
  if (recorded === undefined) {
    context.decisions.testAs(node, checkedCondition(node.operand, context.sugars), true);
    return decidedType(context, [type], expected);
  }
  const operand = { node: node.operand, type: recorded.type };
  const called = resolveRecorded(context, { site: node, operands: [operand], expected });
  return recorded.always ? called : eitherOf(context, [type, called]);
}

/**
 * The recording type a side of `and`, `or` or `not` holds, and whether it is always of it, rather
 * than a `Bool` at times, as `flag or c` is; undefined for a side of any other type.
 */
interface RecordedSide {
  readonly type: Type;
  readonly always: boolean;
}

function recordedSide(checker: CheckerContext, type: Type): RecordedSide | undefined {
  const members = membersOf(type);
  const others = members.filter((member) => !isPrimitive(baseOf(member), 'Bool'));
  const [recorded] = others;
  return recorded !== undefined && others.length === 1 && isRecording(checker, recorded)
    ? { type: recorded, always: members.length === 1 }
    : undefined;
}

/** A side of `and`, `or` or `not`, checked: what it teaches, its type, and what of it records. */
interface LogicSide {
  readonly outcomes: Outcomes;
  readonly type: Type;
  readonly recorded: RecordedSide | undefined;
}

/** Checks `side`, which must give a `Bool`, a recorded value, or either. */
function checkSide(context: BodyContext, side: Expression): LogicSide {
  let type: Type = boolType;
  const outcomes = context.narrowing.outcomes(side, () => {
    type = context.expression(side, boolType);
  });
  const recorded = recordedSide(context.checker, type);
  if (recorded === undefined) {
    context.fit(type, boolType, side);
  }
  return { outcomes, type, recorded };
}

/**
 * `node`, `and` where `all`, else `or`, by its left side (§10.2): a `Bool` decides whether the right
 * one runs, giving its value; a recorded value calls its function on both; one that may be either
 * does as the one it is.
 *
 * What a side teaches where it may record is what holds where its value isn't false (`whenTrue`),
 * and where it isn't true (`whenFalse`): where the right side of `and`, and of `or`, runs. So one
 * composition serves both, a recorded value's own teaching nothing.
 */
export function checkLogic(
  context: BodyContext,
  node: Binary,
  { all, expected }: { readonly all: boolean; readonly expected: Type | undefined },
): Type {
  const { narrowing } = context;
  const left = checkSide(context, node.left);
  if (all) {
    refuseUnmatchedNames(context, node);
  }
  const runsRight = all ? left.outcomes.whenTrue : left.outcomes.whenFalse;
  if (left.recorded !== undefined) {
    const { always } = left.recorded;
    const given = { node, left, recorded: left.recorded, expected: always ? expected : undefined };
    const { result, end } = narrowing.flow(runsRight, () => checkRecordedLogic(context, given));
    // A recorded value's right side always runs, teaching nothing; a `Bool`'s may not have run.
    const passed = (skipped: Facts) => (always ? end : narrowing.join([skipped, end]));
    narrowing.recordOutcomes(node, {
      whenTrue: all ? end : passed(left.outcomes.whenTrue),
      whenFalse: all ? passed(left.outcomes.whenFalse) : end,
    });
    return result;
  }
  const right = narrowing.within(runsRight, () => checkSide(context, node.right));
  narrowing.recordOutcomes(node, joinedOutcomes(narrowing, all, left.outcomes, right.outcomes));
  if (right.recorded !== undefined) {
    // A left side that is no `Bool` was reported, so what the whole gives is explained.
    const misfit = context.checker.fitOf(left.type, boolType) === undefined;
    return misfit || left.type.kind === 'error' ? errorType : eitherOf(context, [right.type]);
  }
  context.decisions.testJoined(
    node,
    [checkedCondition(node.left, context.sugars), checkedCondition(node.right, context.sugars)],
    all,
  );
  return decidedType(context, [left.type, right.type], expected);
}

/**
 * What `and`, `or` or `not` deciding on `sides` gives: a `Bool`; or the error type, where a side is
 * a mistake reported and no `Bool` is expected, since it was meant to record (`it.nmae == "x"`).
 */
function decidedType(
  context: BodyContext,
  sides: readonly Type[],
  expected: Type | undefined,
): Type {
  const meantRecorded =
    sides.some(({ kind }) => kind === 'error') &&
    expected !== undefined &&
    context.checker.fitOf(boolType, expected) === undefined;
  return meantRecorded ? errorType : boolType;
}

/** An `and` or `or` whose left side holds a recorded value, being checked. */
interface RecordedLogic {
  readonly node: Binary;
  readonly left: LogicSide;
  readonly recorded: RecordedSide;
  readonly expected: Type | undefined;
}

/**
 * What `node` gives where its left side is, or may be, a recorded value: its function called on
 * both, or, where the left is a `Bool` leaving it to the right side, that side's value.
 */
function checkRecordedLogic(
  context: BodyContext,
  { node, left, recorded, expected }: RecordedLogic,
): Type {
  const right = { node: node.right, type: operandType(context, node.right, node) };
  const operands = [{ node: node.left, type: recorded.type }, right] as const;
  const stopped = stoppedOperation(context, node, operands);
  if (stopped !== undefined && (recorded.always || stopped.kind === 'error')) {
    return stopped;
  }
  const called = resolveRecorded(context, { site: node, operands, expected });
  if (recorded.always || called.kind === 'error') {
    return called;
  }
  if (recordedSide(context.checker, right.type) === undefined) {
    context.fit(right.type, boolType, node.right);
  }
  return eitherOf(context, [left.type, right.type, called]);
}

/** What `and` (`all`) or `or` teaches, of what its sides do: `and` holds where both hold. */
function joinedOutcomes(
  narrowing: Pick<BodyContext['narrowing'], 'join'>,
  all: boolean,
  left: Outcomes,
  right: Outcomes,
): Outcomes {
  return all
    ? { whenTrue: right.whenTrue, whenFalse: narrowing.join([left.whenFalse, right.whenFalse]) }
    : { whenTrue: narrowing.join([left.whenTrue, right.whenTrue]), whenFalse: right.whenFalse };
}
/** The type of a value of one of `types`, or a `Bool`, which `and`, `or` and `not` give (§10.2). */
function eitherOf(context: BodyContext, types: readonly Type[]): Type {
  return unionOf([boolType, ...types], context.checker.typeRules);
}
