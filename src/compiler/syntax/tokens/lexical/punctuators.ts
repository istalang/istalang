/**
 * The punctuators, and their longest-match lookup.
 *
 * The lookup table is derived from the punctuator list, so adding a punctuator to it is enough. A
 * glued `>=`, `>>` or `>>=` is scanned as one token and split by the parser's cursor where `>`
 * closes type arguments.
 */

export const punctuators = [
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  ':',
  ';',
  '.',
  '..',
  '..=',
  '...',
  '?',
  '?.',
  '??',
  '+',
  '-',
  '*',
  '/',
  '//',
  '%',
  '**',
  '|',
  '^',
  '~',
  '<<',
  '>>',
  '!',
  '=',
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  '+=',
  '-=',
  '*=',
  '/=',
  '//=',
  '%=',
  '**=',
  '&=',
  '|=',
  '^=',
  '<<=',
  '>>=',
  '->',
  '?->',
  '&',
  '@',
] as const;

export type Punctuator = (typeof punctuators)[number];

const candidatesByFirstChar: ReadonlyMap<string, readonly Punctuator[]> = Map.groupBy(
  [...punctuators].sort((left, right) => right.length - left.length),
  (punctuator) => punctuator.charAt(0),
);

/** The longest punctuator starting at `offset`, if any. */
export function matchPunctuator(text: string, offset: number): Punctuator | undefined {
  const candidates = candidatesByFirstChar.get(text.charAt(offset));
  return candidates?.find((punctuator) => text.startsWith(punctuator, offset));
}
