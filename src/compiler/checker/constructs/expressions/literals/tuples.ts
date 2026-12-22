/**
 * Tuples (§4.5): `(a, b)` builds one, `()` is `Unit`, and `t.0` reads an element by position,
 * also as a link of an optional chain (access/optionals.ts), of the tuple the value is laid out as:
 * a value of `(Int, Int) - (0, 0)` is a pair, and one of `(Int, Int) & T` too (proposal 21, Rule 6;
 * §4.2, types/algebra/layout.ts `laidOutElementsOf`).
 *
 * An expected tuple of the same size guides each element, and an element that fits its guide,
 * by the implicit wrap into `T?` included (§4.2), takes the guide's type: `(1, none)` is an
 * `(Int?, Int?)` where one is expected. Whether the whole fits is the receiver's to judge, as for
 * any value, so an element that doesn't fit keeps its own type. Where no tuple of its size is
 * expected, a one-element tuple's element is built where the type expected is, which the
 * conversion to its element meets (§4.5), only guiding it: `(1,)` keeps `1` for an `Int - 0`
 * (§4.3). A literal element no guide types stays open in the scope inferring, as a branch's value
 * does (constructs/agreement/placeholders.ts `freshPartOf`), settled by what the whole goes into
 * (fitting/fit/literal-advice.ts). A tuple holding an element a call decides (§8.1) is decided with it; one whose elements each have a type of their own is built as
 * the parameter's type where they fit it and its own type doesn't (§6.2).
 */

import type { Tuple, TupleElement } from '../../../../syntax/expressions/literals/tuples.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { laidOutElementsOf } from '../../../types/algebra/layout.ts';
import { expectedTuple } from '../../../types/fitting/expected/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType, unitType } from '../../../types/type/primitives.ts';
import { tupleType } from '../../../types/type/tuples.ts';
import { insideOptional } from '../access/inside-optional.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { builtItem } from './built-item.ts';

export function checkTuple(context: BodyContext, node: Tuple, expected: Type | undefined): Type {
  if (node.elements.length === 0) {
    return unitType;
  }
  const { length } = node.elements;
  const guides = expectedTuple(expected, length);
  const untupledInto = guides === undefined && node.elements.length === 1 ? expected : undefined;
  return tupleType(
    node.elements.map((element, index) =>
      untupledInto === undefined
        ? builtItem(context, element, guides?.[index])
        : context.part(element, untupledInto),
    ),
  );
}

export function checkTupleElement(context: BodyContext, node: TupleElement): Type {
  const target = context.chains.target(context, node);
  const stopped = stoppedOperation(context, node, [{ node: node.target, type: target }]);
  if (stopped !== undefined) {
    return stopped;
  }
  const elements = laidOutElementsOf(target, context.checker.typeRules);
  if (elements === undefined) {
    context.report(
      insideOptional(node.target.span, target, '.') ??
        checkerDiagnostics.notTuple(node.target.span, typeText(target)),
    );
    return errorType;
  }
  const element = elements[node.element];
  if (element === undefined) {
    const text = typeText(tupleType(elements));
    context.report(checkerDiagnostics.noTupleElement(node.span, text, node.element));
    return errorType;
  }
  // As the tests known to hold here narrow it (proposal 19, Rule 2).
  return context.narrowing.readPartAs(node, element);
}
