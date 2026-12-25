/**
 * Why a function value doesn't fit the function type expected of it, where one reason alone keeps
 * it out and a report can name it: what a closure captures beyond the sendability expected
 * (misfits/captured-sends.ts), or a field its context needs that the expected type's context
 * doesn't give (§6.1, §6.4), as a function inferring its own from its body may. Each reports at the
 * value, naming it where it is written as a name; any other misfit is left to the plain one
 * (types/fitting/fit/index.ts).
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { memberTaken } from '../../../types/fitting/expected/member-taken.ts';
import { contextUnfilled } from '../../../types/fitting/fit/conversions/contexts.ts';
import { mentionsAnyOf } from '../../../types/parts/type-parts.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { functionType } from '../../../types/type/functions/function-types.ts';
import type { FunctionType, OpenKey, Type } from '../../../types/type/index.ts';
import type { Misfit } from '../../choosing/binding/call-arguments.ts';
import { explainedCaptures } from './captured-sends.ts';

/**
 * The type a value was expected as, with the type parameters in it the call taking the value found
 * nothing for (`Misfit`); none where it is known whole.
 */
type Expectation = Pick<Misfit, 'expected'> & Partial<Pick<Misfit, 'unfound'>>;

/**
 * Reports why the function value `node`, of type `found`, doesn't fit `expected`, where its
 * captures or its context alone are why (the banner); whether it did.
 */
export function explainedFunctionValue(
  context: BodyContext,
  node: Expression,
  found: Type,
  expectation: Expectation,
): boolean {
  return (
    explainedCaptures(context, node, expectation.expected) ||
    explainedContext(context, node, found, expectation)
  );
}

/**
 * Reports each field of `found`'s context `expected`'s doesn't give, where those alone misfit;
 * a union expected is its function member `found` would fit but for its context (§4.2).
 */
function explainedContext(
  context: BodyContext,
  node: Expression,
  found: Type,
  { expected, unfound }: Expectation,
): boolean {
  if (found.kind !== 'function') {
    return false;
  }
  const fits = (from: Type, to: Type) => context.checker.fitOf(from, to) !== undefined;
  const open = unfound?.() ?? new Set<OpenKey>();
  // Taking the expected context, it would fit: only then is its own why.
  const fitsButContext = (to: Type) =>
    to.kind === 'function' && fits(withContextOf(found, to, open), to);
  const taken = memberTaken(expected, fitsButContext);
  if (taken.kind !== 'function' || !fitsButContext(taken)) {
    return false;
  }
  const unfilled = contextUnfilled(found.context, taken.context, fits) ?? [];
  const value = nameOf(node);
  for (const { name, type } of unfilled) {
    context.report(
      checkerDiagnostics.contextValueMisfit(
        node.span,
        value,
        name,
        typeText(type),
        typeText(taken),
      ),
    );
  }
  return unfilled.length > 0;
}

/**
 * `found` were its context `expected`'s, and each part of `expected` mentioning an `unfound`
 * parameter as expected: what a call hasn't inferred is no part of why its argument doesn't fit.
 */
function withContextOf(
  found: FunctionType,
  expected: FunctionType,
  unfound: ReadonlySet<OpenKey>,
): FunctionType {
  const part = (own: Type, wanted: Type) => (mentionsAnyOf(wanted, unfound) ? wanted : own);
  return functionType({
    ...found,
    context: expected.context,
    mark: part(found.mark, expected.mark),
    send: part(found.send, expected.send),
    parameters: found.parameters.map((slot, index) => ({
      ...slot,
      type: part(slot.type, expected.parameters[index]?.type ?? slot.type),
    })),
    result: part(found.result, expected.result),
  });
}

/** How a report names the value `node`: the name it is written as, quoted, else as a function. */
function nameOf(node: Expression): string {
  const name = node.kind === 'MemberAccess' ? node.member : node;
  return name.kind === 'Identifier' ? `'${name.text}'` : 'This function';
}
