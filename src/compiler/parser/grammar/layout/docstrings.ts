/**
 * Docstrings (§2.3): a standalone triple-quoted line in a documented position.
 *
 * Where a docstring may stand is layout's to decide (index.ts): first in a declaration's indented
 * body or a module, or on the line right after a declaration without one. The field is set only
 * when there is a docstring, so a declaration without one has no `doc` at all.
 */

import type { Docstring, Documented } from '../../../syntax/declarations/index.ts';
import type { Parser } from '../../parser.ts';

/** What was parsed for a declaration or module, and the docstring that came with it, if any. */
export interface WithDocstring<Value> {
  readonly value: Value;
  readonly doc: Docstring | undefined;
}

/** Reads a standalone triple quote at the current token. */
export function parseDocstring(parser: Parser): Docstring | undefined {
  const { cursor } = parser;
  const { token } = cursor;
  if (token.kind !== 'rawString') {
    return undefined;
  }
  const next = cursor.peek(1);
  if (next.kind !== 'lineBreak' && next.kind !== 'end' && !next.firstOnLine) {
    return undefined;
  }
  cursor.advance();
  return { kind: 'Docstring', span: parser.anchor(token.span), value: token.value };
}

/** The `doc` field of a declaration documented by `doc`, if any. */
export function documentedBy(doc: Docstring | undefined): Documented {
  return doc === undefined ? {} : { doc };
}
