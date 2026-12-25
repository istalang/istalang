/**
 * Elements the value written chooses what writes (§10.2): several `op_setIndex` functions take the
 * container and the key, each its own type of value, as a column takes a value or an expression.
 *
 * - An assignment to one alone is the call it stands for, `op_setIndex(x, "k", v)`: its value is an
 *   argument like any overloaded call's, so whatever a call takes there (`[]`, a `struct{…}`, a
 *   branching value) it takes. Rejected: guiding the value by the union of what the functions take,
 *   which types `if flag: 1 else: 2` as that union, and so as a value for none of them. The call is
 *   recorded where every element's writing is, as the element's `write`, and the assignment's one
 *   part is its value, which being an argument fitted already.
 * - One a value taken apart goes to in part, `(x.a, x.b) = pair`, has no argument written, so it is
 *   chosen by the part's type.
 */

import { operatorFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { Assignment } from '../../../syntax/statements/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { EndElement } from '../../contexts/body/unit-records.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { elementTakenFor, runsAtOnce } from '../../resolution/calls/collection-functions.ts';
import { makesWrite } from '../../resolution/calls/element-writes.ts';
import { resolveCall, type WrittenArgument } from '../../resolution/calls/resolve/index.ts';
import { topLevelCandidates } from '../../resolution/choosing/candidates.ts';
import { unionOf } from '../../types/algebra/index.ts';
import { isPlaceholder } from '../../types/inference/variables.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import { writtenLiteral } from '../../types/written/written-literals.ts';
import { writtenArgument } from '../expressions/calls/call-arguments.ts';
import { stoppedOperation } from '../expressions/stopped-operations.ts';

/**
 * Checks `node`, `x.k = v` or `x[k] = v`, writing `element`, its one target `written`, alone, as the
 * call it stands for.
 */
export function writeByCall(
  context: BodyContext,
  node: Assignment,
  { node: written, element }: { readonly node: Expression; readonly element: EndElement },
): void {
  const { container, key } = element;
  const { target } = element.node;
  const keyNode = element.node.kind === 'Index' ? element.node.index : element.node.member;
  context.scopes.isolated(() => {
    const value = writtenArgument(context, node.value, undefined);
    const stopped =
      value.type === undefined
        ? undefined
        : stoppedOperation(context, node, [
            { node: target, type: container },
            { node: node.value, type: value.type },
          ]);
    if (stopped !== undefined) {
      return stopped;
    }
    return resolveCall(context, {
      site: element.node,
      role: 'write',
      name: operatorFunctions.setIndex,
      candidates: topLevelCandidates(context.checker, context.module, operatorFunctions.setIndex, [
        container,
        key,
      ]),
      arguments: [
        { node: target, type: container, passing: 'receiver' },
        {
          node: keyNode,
          type: key,
          passing: 'value',
          literal: writtenLiteral(unparenthesized(keyNode)),
        },
        value,
      ],
      typeArguments: undefined,
      expected: undefined,
      form: 'call',
      hint: () => refusedValue(context, element, value, node.value.span),
    });
  });
  const call = context.implicit.of(element.node, 'write');
  if (call !== undefined) {
    const type = context.typeOf(node.value);
    context.variables.recordAssigned(node, [{ target: written, path: [], type, fits: [] }]);
  }
  runsAtOnce(context, call, element.node.span);
  context.narrowing.changedWithin(element.node);
}

/** A part of a value going to an element: its type, the expression giving it, if one, and where. */
interface WrittenPart {
  readonly type: Type;
  readonly node: Expression | undefined;
  readonly at: AnchoredSpan;
}

/**
 * The type `element` takes `part` as, the call writing it made: what the function it chooses takes;
 * the error type after a report.
 */
export function partPlace(context: BodyContext, element: EndElement, part: WrittenPart): Type {
  const type = elementTakenFor(context, element, part);
  if (type === undefined) {
    context.report(refusedValue(context, element, part, part.at));
    return errorType;
  }
  return makesWrite(context, element, type) ? type : errorType;
}

/** That no `op_setIndex` writes a value to `element`: what they take, or that it fits several. */
function refusedValue(
  context: BodyContext,
  { container, key, types }: EndElement,
  value: Pick<WrittenArgument, 'type' | 'literal'>,
  at: AnchoredSpan,
) {
  const { checker } = context;
  const type = value.literal ?? value.type;
  const either = unionOf(types, checker.typeRules);
  if (type === undefined || isPlaceholder(type) || checker.fitOf(type, either) !== undefined) {
    const given = [container, key].map(typeText);
    const written = type === undefined || isPlaceholder(type) ? '_' : typeText(type);
    return checkerDiagnostics.noMatchingOverload(
      at,
      operatorFunctions.setIndex,
      [...given, written].join(', '),
    );
  }
  return checkerDiagnostics.typeMismatch(at, typeText(either), typeText(type));
}
