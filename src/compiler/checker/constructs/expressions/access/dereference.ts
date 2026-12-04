/**
 * `*x` (§10.2): the value behind the handle `x`. It is built in, as reading a field is, so it
 * resolves no call: lowering reads the handle's cell. `x->f` is `(*x).f`. `*x` is a place too:
 * written whole (`*x = v`) or in part (`x->f = v`), it is written as any place reached through a
 * pair of reads and writes is (resolution/calls/places.ts). The `x->` of `x->f` is a link of an
 * optional chain, as `.f` is, and `x?->` reads through an optional (optionals.ts); `*x` ends a
 * chain, as a prefix operator does.
 *
 * - `x->` on a union of shared structs reads behind whichever the value is, the union of their
 *   values, so `x->id` reads a field every member names, as `.` does on a union (proposal 22
 *   decision 38), and on an open type, behind its bound's, as `.` reads its bound's fields;
 *   `*x` alone stays one shared struct's, its value a place written whole.
 */

import { chainStepOf } from '../../../../syntax/expressions/access/chains.ts';
import type { Dereference } from '../../../../syntax/expressions/access/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { closedOf } from '../../../types/properties/closed-types.ts';
import { valuesBehind } from '../../../types/properties/handles.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { insideOptional } from './inside-optional.ts';

export function checkDereference(context: BodyContext, node: Dereference): Type {
  const isLink = chainStepOf(node) !== undefined;
  const handle = isLink ? context.chains.target(context, node) : context.expression(node.operand);
  return (
    stoppedOperation(context, node, [{ node: node.operand, type: handle }]) ??
    valueBehind(context, node, handle, isLink) ??
    errorType
  );
}

/** The value behind `handle`, which `node` reads through; undefined after a report. */
function valueBehind(
  context: BodyContext,
  node: Dereference,
  handle: Type,
  isLink: boolean,
): Type | undefined {
  const sharedValue = isLink
    ? valuesThrough(context, handle)
    : context.checker.sharedValueOf(handle);
  if (sharedValue !== undefined) {
    return sharedValue;
  }
  const inside = isLink ? insideOptional(node.span, handle, '->') : undefined;
  context.report(inside ?? checkerDiagnostics.notShared(node.span, typeText(handle)));
  return undefined;
}

/**
 * The value behind `handle`, or behind the closed type an open one is within, narrowed or not (the
 * banner); undefined for another type.
 */
function valuesThrough(context: BodyContext, handle: Type): Type | undefined {
  const { checker } = context;
  return valuesBehind(checker, closedOf(handle, checker.typeRules));
}
