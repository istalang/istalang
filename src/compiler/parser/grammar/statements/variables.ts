/** A transient declaration shares its cell across nested calls; ordinary locals belong to their block. */

import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { Parser } from '../../parser.ts';
import { parseTargets } from '../parts/names.ts';
import { followsModifier } from '../word-parselets.ts';

/** `let …` or `const …`, starting at the keyword. */
export function parseVariable(parser: Parser): VariableDeclaration {
  const { start } = parser.cursor.token.span;
  return parseVariableAfter(parser, start, false);
}

/** Whether the `transient` at the cursor starts a transient variable: `transient let`. */
export function atTransient(parser: Parser): boolean {
  return followsModifier(parser, 'transient');
}

/** `transient let …`, starting at `transient`. */
export function parseTransientVariable(parser: Parser): VariableDeclaration {
  const { start } = parser.cursor.advance().span;
  return parseVariableAfter(parser, start, true);
}

function parseVariableAfter(
  parser: Parser,
  start: number,
  isTransient: boolean,
): VariableDeclaration {
  const { cursor } = parser;
  const isMutable = cursor.eat('let') !== undefined;
  if (!isMutable) {
    cursor.eat('const');
  }
  const targets = parseTargets(parser);
  const type = cursor.eat(':') === undefined ? undefined : parser.type();
  const initializer = parser.expect('=') === undefined ? parser.placeholder() : parser.value(start);
  const span = parser.spanFrom(start);
  return {
    kind: 'VariableDeclaration',
    span,
    isTransient,
    isMutable,
    targets,
    type,
    initializer,
  };
}
