/**
 * Tuples (§4.5): `(a, b)` builds one, `()` is `Unit`, and `t.0` reads an element by position,
 * also as a link of an optional chain (access/optionals.ts).
 *
 * An expected tuple of the same size guides each element, and an element that fits its guide,
 * by the implicit wrap into `T?` included (§4.2), takes the guide's type: `(1, none)` is an
 * `(Int?, Int?)` where one is expected. Whether the whole fits is the receiver's to judge, as for
 * any value, so an element that doesn't fit keeps its own type. A tuple holding an element a call
 * decides (§8.1) is decided with it; one whose elements each have a type of their own is built as
 * the parameter's type where they fit it and its own type doesn't (§6.2).
 */

import type { Tuple, TupleElement } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { insideOptional } from '../../../resolution/calls/inside-optional.ts';
import { stoppedOperation } from '../../../resolution/calls/stopped-operations.ts';
import { expectedTuple } from '../../../types/fitting/expected.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType, unitType } from '../../../types/type/primitives.ts';

export function checkTuple(context: BodyContext, node: Tuple, expected: Type | undefined): Type {
  if (node.elements.length === 0) {
    return unitType;
  }
  const guides = expectedTuple(expected, node.elements.length);
  return {
    kind: 'tuple',
    elements: node.elements.map((element, index) => {
      const guide = guides?.[index];
      const type = context.part(element, guide);
      // An element open in the constraint scope is fitted where the tuple is, once it settles.
      if (
        guide === undefined ||
        context.scopes.holds(type) ||
        context.scopes.holds(guide) ||
        context.checker.fitOf(type, guide) === undefined
      ) {
        return type;
      }
      context.fit(type, guide, element);
      return guide;
    }),
  };
}

export function checkTupleElement(context: BodyContext, node: TupleElement): Type {
  const type = context.chains.target(context, node);
  const stopped = stoppedOperation(context, node, [{ node: node.target, type }]);
  if (stopped !== undefined) {
    return stopped;
  }
  if (type.kind !== 'tuple') {
    context.report(
      insideOptional(node.target.span, type, '.') ??
        checkerDiagnostics.notTuple(node.target.span, typeText(type)),
    );
    return errorType;
  }
  const element = type.elements[node.element];
  if (element === undefined) {
    context.report(checkerDiagnostics.noTupleElement(node.span, typeText(type), node.element));
    return errorType;
  }
  return element;
}
