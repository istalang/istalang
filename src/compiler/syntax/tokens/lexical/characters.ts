/**
 * Character classes of the lexical grammar (spec §2.1).
 *
 * Identifiers are ASCII-only in v0.1 (§2.1), so every class is a comparison on one UTF-16 unit.
 * Unicode appears only inside strings and comments, which the scanner copies without classifying.
 * The functions take `string | undefined` so that callers can pass `text[i]` past the end of input
 * and get `false` instead of a special case.
 */

import { lineBreakLength } from '../../../../foundation/text/line-map.ts';
import { isKeyword } from '../words/keywords.ts';

/** Whitespace between tokens. Line breaks are handled separately (see lineBreakLength). */
export function isInlineWhitespace(char: string | undefined): boolean {
  return char === ' ' || char === '\t';
}

export function isDecimalDigit(char: string | undefined): boolean {
  return char !== undefined && char >= '0' && char <= '9';
}

export function isHexDigit(char: string | undefined): boolean {
  return (
    isDecimalDigit(char) ||
    (char !== undefined && ((char >= 'a' && char <= 'f') || (char >= 'A' && char <= 'F')))
  );
}

function isAsciiLetter(char: string | undefined): boolean {
  return char !== undefined && ((char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z'));
}

export function isIdentifierStart(char: string | undefined): boolean {
  return char === '_' || isAsciiLetter(char);
}

export function isIdentifierPart(char: string | undefined): boolean {
  return isIdentifierStart(char) || isDecimalDigit(char);
}

export function isQuote(char: string | undefined): boolean {
  return char === '"' || char === "'";
}

/** Each lexical suffix ends at the first character outside its own alphabet. */
function runEnd(
  takes: (character: string | undefined) => boolean,
): (text: string, offset: number) => number {
  return (text, offset) => {
    let end = offset;
    while (takes(text[end])) {
      end += 1;
    }
    return end;
  };
}

export const identifierRunEnd = runEnd(isIdentifierPart);
export const letterRunEnd = runEnd(isAsciiLetter);

/** Whether `text` scans as one name and nothing else: an identifier that is no keyword. */
export function spellsName(text: string): boolean {
  return (
    isIdentifierStart(text[0]) && identifierRunEnd(text, 0) === text.length && !isKeyword(text)
  );
}

/** Whether a line break or the end of the text stands at `offset`. */
export function endsLine(text: string, offset: number): boolean {
  return offset >= text.length || lineBreakLength(text, offset) > 0;
}
