/**
 * Where a completion request stands: the checked module, the offset, the character whose typing
 * asked (absent when the editor invoked completion), and the tokens right there, read once for
 * every place and provider; and the std modules the app ships, which an import may name though
 * the program holds only those it loaded.
 *
 * A name being written may still spell a keyword (`in` on the way to `includes`), so it counts as
 * a name whatever the scanner made of it.
 */

import type { Token } from '../../../compiler/syntax/tokens/index.ts';
import { isInlineWhitespace } from '../../../compiler/syntax/tokens/lexical/characters.ts';
import { isKeyword } from '../../../compiler/syntax/tokens/words/keywords.ts';
import type { SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import type { CheckedModule } from '../reading/checked-module.ts';
import { codeTokensOf } from '../reading/tokens.ts';

export interface Cursor extends CheckedModule {
  readonly offset: number;
  readonly trigger: string | undefined;
  /** The name the cursor is in or right after, if any. */
  readonly name: Token | undefined;
  /** The token before that name, or before the cursor when it writes none. */
  readonly before: Token | undefined;
  /** The names of the std modules an import may name, loaded or not. */
  readonly stdModules: readonly string[];
}

/**
 * The cursor at `offset` of `checked`, asked for by typing `trigger`, if any, where an import may
 * name `stdModules`.
 */
export function cursorAt(
  checked: CheckedModule,
  offset: number,
  trigger: string | undefined,
  stdModules: readonly string[],
): Cursor {
  const tokens = codeTokensOf(checked.tree);
  const last = tokens.findLastIndex(({ span }) => span.start < offset);
  const written = tokens[last];
  const isName =
    written !== undefined &&
    written.span.end >= offset &&
    (written.kind === 'identifier' || isKeyword(written.kind));
  return {
    ...checked,
    offset,
    trigger,
    name: isName ? written : undefined,
    before: isName ? tokens[last - 1] : written,
    stdModules,
  };
}

/** Where what the cursor writes starts: its name's start, or the cursor where it writes none. */
export function writingStart({ name, offset }: Pick<Cursor, 'name' | 'offset'>): number {
  return name?.span.start ?? offset;
}

/** The token right before what the cursor writes; undefined when space parts them. */
export function touchingBefore(cursor: Cursor): Token | undefined {
  const { before } = cursor;
  return before?.span.end === writingStart(cursor) ? before : undefined;
}

/**
 * The token before what the cursor writes when only spaces and tabs part them, so the cursor goes
 * on from it; undefined across a line break, a comment or a template's text, whose text and `${`
 * are no tokens of their own.
 */
export function adjoinsBefore(cursor: Cursor): Token | undefined {
  const { tree, before } = cursor;
  return before === undefined || adjoins(tree, before, writingStart(cursor)) ? before : undefined;
}

/** Whether only spaces and tabs part `token` from `offset` of `tree`'s text (`adjoinsBefore`). */
export function adjoins(tree: SyntaxTree, token: Token, offset: number): boolean {
  return [...tree.source.text.slice(token.span.end, offset)].every(isInlineWhitespace);
}
