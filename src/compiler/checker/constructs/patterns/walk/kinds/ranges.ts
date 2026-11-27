/**
 * Range patterns (§11.3): a range compares its `Int` part with each bound it has, through the
 * `op_compare` made at that bound, and acts as a guard for exhaustiveness; an empty range is reported.
 */

import { operatorFunctions } from '../../../../../../foundation/language/well-known/implicit-calls.ts';
import { signedNumberOf } from '../../../../../syntax/expressions/literals/numbers.ts';
import type { Relation } from '../../../../../syntax/expressions/operators/index.ts';
import type { LiteralPattern, RangePattern } from '../../../../../syntax/patterns/index.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { preludeCall } from '../../../../resolution/applying/implicit.ts';
import type { PatternTest } from '../../../../surface/patterns/checked-tests.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { intType, isPrimitive } from '../../../../types/type/primitives.ts';
import { guardShape } from '../../exhaustiveness/shape-forms.ts';
import type { Leaf } from '../outcomes/pattern-tests.ts';
import type { ValuePart } from '../taking/parts.ts';
import { shapedTake } from '../taking/takes.ts';
import type { Reporting } from '../taking/taking.ts';

/** The leaf of the range pattern `node` against `part`. */
export function rangeLeaf(walk: Reporting, node: RangePattern, part: ValuePart): Leaf | 'refused' {
  const { context } = walk;
  const bounds = [node.start, node.end].flatMap((bound) => (bound === undefined ? [] : [bound]));
  const types = bounds.map((bound) => context.expression(bound.value, intType));
  if (part.type.kind === 'error' || types.some((type) => type.kind === 'error')) {
    return 'refused';
  }
  const notInt = [part.type, ...types].find((type) => !isPrimitive(type, 'Int'));
  if (notInt !== undefined) {
    walk.report(checkerDiagnostics.notIntRangePattern(node.span, typeText(notInt)));
    return 'refused';
  }
  const [start, end] = [node.start, node.end].map((bound) => bound && intValueOf(bound));
  const empty =
    start !== undefined && end !== undefined && (node.isInclusive ? start > end : start >= end);
  if (empty) {
    walk.report(checkerDiagnostics.emptyRangePattern(node.span));
  }
  for (const bound of bounds) {
    preludeCall(context, {
      node: bound,
      role: 'compare',
      name: operatorFunctions.compare,
      arguments: [intType, intType],
    });
  }
  const test = (bound: LiteralPattern, relation: Relation): PatternTest => ({
    kind: 'compare',
    path: part.path,
    site: bound,
    value: { kind: 'expression', node: bound.value },
    relation,
  });
  const tests = [
    ...(node.start === undefined ? [] : [test(node.start, 'greaterOrEqual')]),
    ...(node.end === undefined ? [] : [test(node.end, node.isInclusive ? 'lessOrEqual' : 'less')]),
  ];
  return { tests, take: shapedTake(guardShape) };
}

/**
 * Whether `value` is inside the range `node` writes (proposal 21, B130): from its start, to its end
 * included or not, an end it leaves out unbounded.
 */
export function rangeHolds(node: RangePattern, value: bigint): boolean {
  const [start, end] = [node.start, node.end].map((bound) => bound && intValueOf(bound));
  const above = start === undefined || value >= start;
  const below = end === undefined || (node.isInclusive ? value <= end : value < end);
  return above && below;
}

/**
 * The int a range pattern's bound writes: a literal, negated or not (the parser allows no other).
 */
function intValueOf(bound: LiteralPattern): bigint | undefined {
  const number = signedNumberOf(bound.value);
  return number?.kind === 'integer' ? number.value : undefined;
}
