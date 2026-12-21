/**
 * Why a function value doesn't fit the function type expected of it, where one reason alone keeps
 * it out and a report can name it: what a closure captures beyond the sendability expected
 * (captured-sends.ts), or a field its context needs that the expected type's context doesn't give
 * (§6.1, §6.4), as a local function named only as a value, inferring its own, does
 * (constructs/declarations/functions/contexts/value-only-functions.ts). Each reports at the value, naming it where it is
 * written as a name; any other misfit is left to the plain one (types/fitting/fit/index.ts).
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { contextUnfilled } from '../../types/fitting/fit/conversions/contexts.ts';
import { typeText } from '../../types/text/type-text.ts';
import { functionType } from '../../types/type/functions/function-types.ts';
import type { Type } from '../../types/type/index.ts';
import { explainedCaptures } from './captured-sends.ts';

/**
 * Reports why the function value `node`, of type `found`, doesn't fit `expected`, where its
 * captures or its context alone are why (the banner); whether it did.
 */
export function explainedFunctionValue(
  context: BodyContext,
  node: Expression,
  found: Type,
  expected: Type,
): boolean {
  return (
    explainedCaptures(context, node, expected) || explainedContext(context, node, found, expected)
  );
}

/** Reports each field of `found`'s context `expected`'s doesn't give, where only those keep it out. */
function explainedContext(
  context: BodyContext,
  node: Expression,
  found: Type,
  expected: Type,
): boolean {
  const { checker } = context;
  if (found.kind !== 'function' || expected.kind !== 'function') {
    return false;
  }
  const fits = (from: Type, to: Type) => checker.fitOf(from, to) !== undefined;
  const unfilled = contextUnfilled(found.context, expected.context, fits) ?? [];
  // Only where its context is why: taking the expected one, it would fit.
  if (
    unfilled.length === 0 ||
    !fits(functionType({ ...found, context: expected.context }), expected)
  ) {
    return false;
  }
  const value = nameOf(node);
  for (const { name, type } of unfilled) {
    context.report(
      checkerDiagnostics.contextValueMisfit(
        node.span,
        value,
        name,
        typeText(type),
        typeText(expected),
      ),
    );
  }
  return true;
}

/** How a report names the value `node`: by the name it is written as, quoted, else as a function. */
function nameOf(node: Expression): string {
  const name = node.kind === 'MemberAccess' ? node.member : node;
  return name.kind === 'Identifier' ? `'${name.text}'` : 'This function';
}
