/**
 * What the text of a String literal offers: the String literals a value expected there may be
 * (§4.3), a key naming a field among them (§5.2 Key types), written without their quotes, which the
 * literal around the cursor already has. They come from the one source of expected literals
 * (expected.ts), as a value's place offers them quoted.
 */

import type { StringLiteral } from '../../../../compiler/syntax/expressions/literals/literals.ts';
import { rawStringDelimiter } from '../../../../compiler/syntax/tokens/index.ts';
import type { SyntaxTree } from '../../../../compiler/syntax/tree/index.ts';
import { spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Candidate } from '../candidate.ts';
import type { Cursor } from '../cursor.ts';
import { expectedLiterals } from '../expected.ts';
import type { Place } from '../place.ts';
import type { ParsedPlace } from '../placeholder/index.ts';

export function offerStringText(cursor: Cursor, place: Place): readonly Candidate[] {
  return expectedLiterals(cursor, place).flatMap((candidate) => {
    const { subject } = candidate;
    return subject.kind === 'literal' && typeof subject.type.value === 'string'
      ? [{ ...candidate, name: subject.type.value }]
      : [];
  });
}

/** Where the text of `literal` in `tree` starts: right after its quote, or a raw String's `"""`. */
export function literalTextStart(tree: SyntaxTree, literal: StringLiteral): number {
  const { start } = spanIn(tree, literal.span);
  return (
    start + (tree.source.text.startsWith(rawStringDelimiter, start) ? rawStringDelimiter.length : 1)
  );
}

/** Where the text a String literal's place offers starts: its literal's text, the whole of it. */
export function stringTextStart(
  _cursor: Cursor,
  { parsed }: Extract<ParsedPlace, { readonly kind: 'stringText' }>,
): number {
  const literal = parsed.chain.at(-1);
  return literal?.kind === 'StringLiteral'
    ? literalTextStart(parsed.tree, literal)
    : unreachable('a String literal place holds no String literal');
}
