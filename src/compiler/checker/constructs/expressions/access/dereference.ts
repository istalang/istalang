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
 *   decision 38); `*x` alone stays one shared struct's, its value a place written whole.
 */

import { chainStepOf } from '../../../../syntax/expressions/access/chains.ts';
import type { Dereference } from '../../../../syntax/expressions/access/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { unionOfEach } from '../../../types/algebra/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { outerLayoutOf } from '../../../types/type/computed-types.ts';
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
    ? valuesBehind(context, handle)
    : context.checker.sharedValueOf(handle);
  if (sharedValue !== undefined) {
    return sharedValue;
  }
  const inside = isLink ? insideOptional(node.span, handle, '->') : undefined;
  context.report(inside ?? checkerDiagnostics.notShared(node.span, typeText(handle)));
  return undefined;
}

/**
 * The value behind `handle`, a shared struct, or the union of those behind each member of a union
 * of them (the banner); undefined for another type.
 */
function valuesBehind(context: BodyContext, handle: Type): Type | undefined {
  const { checker } = context;
  const laidOut = outerLayoutOf(handle);
  if (laidOut.kind !== 'union') {
    return checker.sharedValueOf(handle);
  }
  return unionOfEach(laidOut.members, checker.sharedValueOf, checker.typeRules);
}
