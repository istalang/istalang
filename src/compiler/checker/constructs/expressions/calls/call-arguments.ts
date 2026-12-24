/**
 * A call's arguments as written, as choosing takes them (§6.1, §8.1): each checked now, in the
 * call's constraint scope (wiring/body/scopes/constraint-scope/index.ts), which postpones one that
 * needs what the call expects of it to its placeholder.
 */

import type { CallArgument } from '../../../../syntax/expressions/calls/index.ts';
import type { Spread } from '../../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkChangedPlace } from '../../../resolution/calls/places.ts';
import type { WrittenArgument } from '../../../resolution/calls/resolve/index.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { arrayElement } from '../../../types/type/well-known.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { spreadArgumentType } from '../collections/collections.ts';

/**
 * An argument as written: `&x` passes the place `x`, checked as a place that may change; a spread,
 * its items, as an array literal's spread gives them (§3.1), or a pack's value, as it is (§8.1); any
 * other is a value, a literal with its literal type beside, which it has where its parameter
 * expects one (§4.3). A named argument is its value, named. One whose parameter's type is known before choosing, `known` (a function
 * value's, value-calls.ts; a spread's items' type), is checked against it.
 */
export function writtenArgument(
  context: BodyContext,
  argument: CallArgument,
  known: Type | undefined,
): WrittenArgument {
  switch (argument.kind) {
    case 'Spread':
      return spreadArgument(context, argument, known);
    case 'NamedArgument':
      return { ...valueArgument(context, argument.value, known), name: argument.name };
    default:
      return valueArgument(context, argument, known);
  }
}

/**
 * A spread argument: its items, which fit the rest parameter's element exactly. An array literal
 * spread joins the call's scope (design.md §4), its items its element, copied whole as built.
 */
function spreadArgument(
  context: BodyContext,
  argument: Spread,
  known: Type | undefined,
): WrittenArgument {
  const { expression } = argument;
  const joined =
    known === undefined && expression.kind === 'ArrayLiteral'
      ? context.expression(expression)
      : undefined;
  const items = joined === undefined ? undefined : arrayElement(context.checker, joined);
  if (items === undefined) {
    return {
      node: expression,
      passing: 'value',
      ...spreadArgumentType(context, argument, known),
      isSpread: true,
    };
  }
  context.iterations.record(argument, { kind: 'copied', item: items });
  return { node: expression, passing: 'value', type: items, isSpread: true };
}

/**
 * `place` passed by `&`: its type as it reads, and, where narrowing narrowed the variable it names,
 * its declared type, which the function chosen may take instead (proposal 19, Rule 2); applying the
 * call then passes it whole (resolution/applying/argument-fit.ts).
 */
function referencedPlace(
  context: BodyContext,
  place: Expression,
): Pick<WrittenArgument, 'type' | 'stored'> {
  const { type } = checkChangedPlace(context, place, 'referenced');
  return { type, stored: context.narrowing.narrowedFrom(place) };
}

function valueArgument(
  context: BodyContext,
  argument: Expression,
  known: Type | undefined,
): WrittenArgument {
  if (argument.kind === 'Reference') {
    return {
      node: argument,
      passing: 'reference',
      ...referencedPlace(context, argument.expression),
    };
  }
  const literal = writtenLiteral(unparenthesized(argument));
  if (known !== undefined) {
    const type = context.expression(argument, known);
    const producer = context.checker.producerOf(context.module, argument, type);
    // Reported here, as a literal's field is, so an argument beside one in error is still judged;
    // it then counts as the error type, so the call reports nothing more of it. One still open in
    // the call's scope is matched by the call, as any argument is.
    if (
      !context.scopes.holds(type) &&
      type.kind !== 'error' &&
      context.checker.fitValue(producer, known) === undefined
    ) {
      context.fit(type, known, argument);
      return { node: argument, passing: 'value', type: errorType, literal };
    }
    return { node: argument, passing: 'value', ...producer, literal };
  }
  // A literal is matched as one by the call (§4.3), so it needs no variable of the scope's.
  const type = literal === undefined ? context.expression(argument) : context.settled(argument);
  return {
    node: argument,
    passing: 'value',
    ...context.checker.producerOf(context.module, argument, type),
    literal,
  };
}
