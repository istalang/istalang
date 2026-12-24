/**
 * Why a closure doesn't fit where a sendable or inert function is taken (§6.4, §17.1): it captures
 * a value that sendability doesn't allow (types/traits/derived/sendability.ts). Where a closure, a
 * lambda or a local `fn` named, doesn't fit the expected function type only for its sendability,
 * each capture of a type beyond the expected one is reported where the function first uses it,
 * rather than the two function types. A captured `let` is its cell, which no sendable function
 * captures: where the value it holds would be capturable, it is reported with the `const` copying
 * it (§17.1).
 */

import { localFunctionOf } from '../../../../binder/entities/variables.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import { tailExpressionOf } from '../../../../syntax/statements/readings.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { NestedFunction } from '../../../surface/body/checked-function.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { isCapturableBy } from '../../../types/traits/derived/sendability.ts';
import { modifiersOf } from '../../../types/type/functions/function-qualifiers.ts';
import { functionType } from '../../../types/type/functions/function-types.ts';
import type { FunctionType, Type } from '../../../types/type/index.ts';
import { cellTypeOf } from '../../../types/type/well-known.ts';

/**
 * Reports each value the closure `node` captures beyond the sendability of `expected`, a sendable
 * or inert function; whether that explained why it doesn't fit there.
 */
export function explainedCaptures(context: BodyContext, node: Expression, expected: Type): boolean {
  const closure = closureOf(context, node);
  const sendability = expected.kind === 'function' ? modifiersOf(expected).send : undefined;
  if (closure === undefined || expected.kind !== 'function' || sendability === undefined) {
    return false;
  }
  const checked = context.functions.checkedOf(closure);
  // Only where its captures are why: of the expected sendability, it would fit.
  if (checked === undefined || !fitsWithSendabilityOf(context, checked.type, expected)) {
    return false;
  }
  const { checker } = context;
  const beyond = checked.captures.filter(({ entity, type }) => {
    const shared = context.variables.isChangeable(entity) ? cellTypeOf(checker, type) : type;
    return type.kind !== 'error' && !isCapturableBy(checker, shared, expected.send);
  });
  for (const { entity, site, type } of beyond) {
    // A `let` whose value it could capture copied is one a `const` before it copies (§6.4, §17.1).
    context.report(
      isCapturableBy(checker, type, expected.send)
        ? checkerDiagnostics.sharedLetSent(site.span, sendability, entity.name.text)
        : checkerDiagnostics.captureBeyondSendability(site.span, sendability, typeText(type)),
    );
  }
  return beyond.length > 0;
}

/**
 * Whether a function of type `found` would fit `expected` were it of its sendability, its
 * parameters and mark judged: what it gives is left out, since an overload not taken expects of it
 * what its type arguments, never inferred, make it.
 */
function fitsWithSendabilityOf(
  context: BodyContext,
  found: FunctionType,
  expected: FunctionType,
): boolean {
  const resent = functionType({ ...found, send: expected.send, result: expected.result });
  return context.checker.fitOf(resent, expected) !== undefined;
}

/** The closure `node` gives as written: a lambda, or the local `fn` a name denotes. */
function closureOf(context: BodyContext, node: Expression): NestedFunction | undefined {
  const value = valueIn(node);
  if (value?.kind === 'Lambda') {
    return value;
  }
  const entity = value?.kind === 'Identifier' ? context.entityOf(value) : undefined;
  return entity?.kind === 'variable' ? localFunctionOf(entity) : undefined;
}

/** What `node` gives as written: itself, or a block expression's value (§10.1). */
function valueIn(node: Expression): Expression | undefined {
  const value = unparenthesized(node);
  if (value.kind !== 'BlockExpression') {
    return value;
  }
  const tail = tailExpressionOf(value.block);
  return tail === undefined ? undefined : valueIn(tail);
}
