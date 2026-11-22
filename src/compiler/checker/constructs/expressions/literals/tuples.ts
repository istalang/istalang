/**
 * Tuples (§4.5): `(a, b)` builds one, `()` is `Unit`, and `t.0` reads an element by position,
 * also as a link of an optional chain (access/optionals.ts), of the tuple the value is laid out as:
 * a value of `(Int, Int) - (0, 0)` is a pair, and one of `(Int, Int) & T` too (proposal 21, Rule 6;
 * §4.2, types/traits/fields/field-reads.ts `laidOutTupleOf`).
 *
 * An expected tuple of the same size guides each element, and an element that fits its guide,
 * by the implicit wrap into `T?` included (§4.2), takes the guide's type: `(1, none)` is an
 * `(Int?, Int?)` where one is expected. Whether the whole fits is the receiver's to judge, as for
 * any value, so an element that doesn't fit keeps its own type. Where no tuple of its size is
 * expected, a one-element tuple's element is built where the type expected is, which the
 * conversion to its element meets (§4.5), only guiding it: `(1,)` keeps `1` for an `Int - 0`
 * (§4.3). One written of literals alone where a difference over a tuple is expected is guided by
 * its own literals, kept, the whole then tested (`(1, 2)` for a `(Int, Int) - (0, 0)`); an element
 * is never guided by what the difference takes out, which no one element of it must avoid. A tuple
 * holding an element a call
 * decides (§8.1) is decided with it; one whose elements each have a type of their own is built as
 * the parameter's type where they fit it and its own type doesn't (§6.2).
 */

import type { Tuple, TupleElement } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { insideOptional } from '../../../resolution/calls/inside-optional.ts';
import { stoppedOperation } from '../../../resolution/calls/stopped-operations.ts';
import { expectedTuple, takesTupleDifference } from '../../../types/fitting/expected.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { laidOutTupleOf } from '../../../types/traits/fields/field-reads.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType, tupleType, unitType } from '../../../types/type/primitives.ts';
import { elementLiteralsOf } from '../../../types/written/written-literals.ts';

export function checkTuple(context: BodyContext, node: Tuple, expected: Type | undefined): Type {
  if (node.elements.length === 0) {
    return unitType;
  }
  const { length } = node.elements;
  const literals = elementLiteralsOf(node);
  const guides =
    literals !== undefined && takesTupleDifference(expected, length)
      ? literals
      : expectedTuple(expected, length);
  const untupledInto = guides === undefined && node.elements.length === 1 ? expected : undefined;
  return tupleType(
    node.elements.map((element, index) => {
      const guide = guides?.[index];
      const type = context.part(element, guide ?? untupledInto);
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
  );
}

export function checkTupleElement(context: BodyContext, node: TupleElement): Type {
  const target = context.chains.target(context, node);
  const stopped = stoppedOperation(context, node, [{ node: node.target, type: target }]);
  if (stopped !== undefined) {
    return stopped;
  }
  const tuple = laidOutTupleOf(target, context.checker.typeRules);
  if (tuple === undefined) {
    context.report(
      insideOptional(node.target.span, target, '.') ??
        checkerDiagnostics.notTuple(node.target.span, typeText(target)),
    );
    return errorType;
  }
  const element = tuple.elements[node.element];
  if (element === undefined) {
    const text = typeText(tuple);
    context.report(checkerDiagnostics.noTupleElement(node.span, text, node.element));
    return errorType;
  }
  return element;
}
