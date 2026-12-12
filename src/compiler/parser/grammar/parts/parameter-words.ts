/**
 * Parameter words (§6.1, §6.4): `mut`, `esc` or both, before a parameter's name or a function
 * type's item, in any order (syntax/tokens/words/parameter-words.ts).
 *
 * Both are contextual, so a word is one only where what follows can be what it modifies on its line:
 * a name, a keyword starting a type or a pattern (`fn`, `struct`), `...`, `&`, or a `(`, `{` or `[`
 * set apart by a space. A parameter or a type named `mut` stays one: `fn f(mut)`, `fn f(mut: Int)`,
 * `fn(mut) -> R`, and `mut(a)` and `mut{a}`, which call or brace it. A repeated word costs one
 * diagnostic, and the node keeps what the words mean.
 */

import { isParameterWord } from '../../../syntax/tokens/words/parameter-words.ts';
import type { ParameterWords } from '../../../syntax/types/passed-types.ts';
import type { CursorKind } from '../../cursor/index.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import type { Parser } from '../../parser.ts';

/** What a word's next token may be, on its line, for the word to modify it (the banner). */
const modified: ReadonlySet<CursorKind> = new Set([
  'identifier',
  'fn',
  'async',
  'struct',
  '...',
  '&',
]);

/** What a word's next token may be when a space sets it apart (the banner). */
const modifiedApart: ReadonlySet<CursorKind> = new Set(['(', '{', '[']);

/** The words starting at the cursor, read; undefined, reading nothing, where none starts. */
export function parseParameterWords(parser: Parser): ParameterWords | undefined {
  if (!wordAt(parser)) {
    return undefined;
  }
  const { cursor } = parser;
  const { start } = cursor.token.span;
  const written = new Set<string>();
  while (wordAt(parser)) {
    const token = cursor.advance();
    const word = parser.textOf(token);
    if (written.has(word)) {
      parser.report(parserDiagnostics.repeatedParameterWord(token.span, word));
    }
    written.add(word);
  }
  return {
    kind: 'ParameterWords',
    span: parser.spanFrom(start),
    mut: written.has('mut'),
    esc: written.has('esc'),
  };
}

/** Whether a parameter word modifying what follows it stands at the cursor (the banner). */
function wordAt(parser: Parser): boolean {
  const { cursor } = parser;
  if (!(cursor.at('identifier') && isParameterWord(parser.textOf(cursor.token)))) {
    return false;
  }
  const next = cursor.peek(1);
  if (cursor.startsLineInList(1)) {
    return false;
  }
  return (
    modified.has(next.kind) ||
    (modifiedApart.has(next.kind) && next.span.start > cursor.token.span.end)
  );
}
