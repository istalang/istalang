/**
 * Operators as calls (§10.2): `a + b` calls `op_add(a, b)`. Which function an operator calls is its
 * entry's in syntax/expressions/operators/index.ts; the orderings and `in`, which call `op_compare`
 * and `includes`, are the language's implicit calls (resolution/applying/implicit.ts).
 *
 * An operator's function is found like any call's: by its name where the operator is written, the
 * prelude's included, which declares the operators on primitives as externs; through the modules
 * of the operands' types (§13.1); and among the requirements of the type parameters the operands
 * mention (§8.2).
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { type Expression, unparenthesized } from '../../../../syntax/expressions/index.ts';
import type {
  CallingBinaryOperator,
  CallingUnaryOperator,
} from '../../../../syntax/expressions/operators/calling.ts';
import type { ComparisonOperator } from '../../../../syntax/expressions/operators/comparisons.ts';
import {
  type BinaryOperator,
  type BinaryOperatorEntry,
  binaryOperators,
  type RecordingFunction,
  type UnaryOperator,
  unaryOperators,
} from '../../../../syntax/expressions/operators/index.ts';
import type { Binary, Unary } from '../../../../syntax/expressions/operators/nodes.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { resolveCall } from '../../../resolution/calls/resolve/index.ts';
import { topLevelCandidates } from '../../../resolution/choosing/candidates.ts';
import { recordingCandidates } from '../../../resolution/choosing/members/recording-types.ts';
import type { ResolvedSite } from '../../../surface/calls/call-sites.ts';
import type { Type } from '../../../types/type/index.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';

/** An operator a call site applies: as it is written, and the function it calls (§10.2). */
interface AppliedOperator {
  readonly spelling: BinaryOperator | UnaryOperator;
  readonly function: string;
}

/** What a binary operator that calls a function applies. */
export function binaryApplied(operator: CallingBinaryOperator): AppliedOperator {
  return applied(operator, binaryOperators[operator].meaning);
}

/** What a prefix operator that calls a function applies. */
export function unaryApplied(operator: CallingUnaryOperator): AppliedOperator {
  return applied(operator, unaryOperators[operator].meaning);
}

/** What `spelling` applies, given the function its meaning calls. */
export function applied(
  spelling: AppliedOperator['spelling'],
  meaning: { readonly function: string },
): AppliedOperator {
  return { spelling, function: meaning.function };
}

/** An operand: the expression written, and its type. */
export interface Operand {
  readonly node: Expression;
  readonly type: Type;
}

/** An operator applied: where, what it applies, to which operands, and what it is expected to give. */
interface OperatorCall {
  readonly site: ResolvedSite;
  readonly operator: AppliedOperator;
  readonly operands: readonly Operand[];
  readonly expected?: Type | undefined;
}

/**
 * Resolves `call`, recording it, its result advised by the type expected of it as a call's is; its
 * result type, or the error type after reporting that no single function takes its operands.
 */
export function resolveOperator(
  context: BodyContext,
  { site, operator, operands, expected }: OperatorCall,
): Type {
  const types = operands.map(({ type }) => type);
  return resolveCall(context, {
    site,
    name: operator.spelling,
    candidates: topLevelCandidates(context.checker, context.module, operator.function, types),
    arguments: operands.map((operand) => ({ ...operand, passing: 'value' })),
    typeArguments: undefined,
    expected,
    form: 'operator',
  });
}

/** An operator a recording type gives its meaning, and its operands, that type's first. */
interface RecordedCall {
  readonly site: Binary | Unary;
  /** The operator calling the function; `site`'s own, but for a comparison read from its right. */
  readonly operator?: ComparisonOperator;
  readonly operands: readonly [Operand, ...Operand[]];
  readonly expected?: Type | undefined;
}

/**
 * Resolves the function by which its first operand's recording type gives `site` its meaning
 * (§10.2), chosen among those the type's module declares for it alone, and records it with that
 * operand as its receiver, which tells a comparison read from its right (`3 == c`) from one read
 * from its left; its result type, or the error type after a report.
 */
export function resolveRecorded(
  context: BodyContext,
  { site, operator, operands, expected }: RecordedCall,
): Type {
  const [recording] = operands;
  const name =
    site.kind === 'Unary'
      ? unaryOperators.not.recordedBy
      : recordedFunctionOf(operator ?? site.operator);
  return resolveCall(context, {
    site,
    name: site.operator,
    candidates: recordingCandidates(context.checker, recording.type, name),
    // A literal is read as one, as `==` reads it: `status == "sent"` for a `status` of literals.
    arguments: operands.map((operand) => ({
      ...operand,
      passing: 'value',
      literal: writtenLiteral(unparenthesized(operand.node)),
    })),
    typeArguments: undefined,
    expected,
    form: 'operator',
    receiver: recording.node,
  });
}

/** The function a recording type gives `operator` its meaning by, a comparison, `and` or `or`. */
function recordedFunctionOf(operator: BinaryOperator): RecordingFunction {
  const { recordedBy }: BinaryOperatorEntry = binaryOperators[operator];
  return recordedBy ?? unreachable(`'${operator}' records nothing.`);
}

/**
 * An operand of `operation`, read settled: checked with no scope current, what it still holds open
 * settled now as a choice made now at `operation`, which chooses by it, as a local's by its uses, so
 * the operator it calls can be chosen (`add(twice(x), x)`, 5380), while the call the operator is
 * joins the scope around it (wiring/body/scopes/scope-protocol.ts).
 */
export function operandType(
  context: BodyContext,
  operand: Expression,
  operation: Expression,
): Type {
  return context.settled(operand, undefined, operation);
}
