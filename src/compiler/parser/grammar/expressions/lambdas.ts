/**
 * Lambdas (§6.4).
 *
 * After `fn`, the next two tokens decide the form:
 * - `(` starts the parameter list
 * - a name and `(` is a named lambda, whose name is visible only in its own body
 * - a name alone is the single untyped parameter of `fn x: x > 0`
 * The body is one expression, so inside a call it ends at the next `,` or `)` without any special
 * rule. Several statements need a block expression.
 */

import type { DeclaredLambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import { headForms } from '../../../syntax/tokens/words/head-forms.ts';
import { qualifiersOf } from '../../../syntax/tokens/words/qualifiers.ts';
import type { Invalid } from '../../../syntax/tree/node.ts';
import type { Parser } from '../../parser.ts';
import { parseParameters, parseSignatureTail } from '../parts/functions.ts';
import { parseHead } from '../parts/heads.ts';
import { contextPlace, implicitContext } from '../parts/implicit-contexts.ts';

/** A lambda, starting at its head. */
export function parseLambda(parser: Parser): DeclaredLambda {
  const { cursor } = parser;
  const { start } = cursor.token.span;
  const qualifiers = qualifiersOf(parseHead(parser, headForms.lambda));
  const named = cursor.at('identifier') && cursor.kindAt(1) === '(';
  const name = named ? parser.identifier() : undefined;
  const parameters = parseLambdaParameters(parser);
  // A lambda reads its named function's `__caller`, as a local function does.
  const place = contextPlace(parser, { isExtern: false, isLocal: true });
  const tail = parseSignatureTail(parser);
  parser.expect(':');
  const body = parser.expression();
  const span = parser.spanFrom(start);
  const context = implicitContext(parser, place, { using: tail.using, body });
  return {
    kind: 'Lambda',
    span,
    form: 'declared',
    qualifiers,
    name,
    parameters,
    context,
    ...tail,
    body,
  };
}

function parseLambdaParameters(parser: Parser): readonly (Parameter | Invalid)[] {
  const { cursor } = parser;
  if (cursor.at('(')) {
    return parseParameters(parser);
  }
  if (!cursor.at('identifier')) {
    parser.reportExpected("'(' or a parameter name");
    return [];
  }
  const name = parser.identifier();
  return [
    {
      kind: 'Parameter',
      span: name.span,
      words: undefined,
      isRest: false,
      isImplicit: false,
      name,
      pattern: undefined,
      type: undefined,
      defaultValue: undefined,
    },
  ];
}
