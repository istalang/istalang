/**
 * A comment may stand at the end of any line or on a line of its own between any two, and the
 * formatter prints it (formatter.md, Acceptance 1–3): every corpus file and spec example, given one
 * more comment, formats to text that parses to the same tree with the same comments and formats to
 * itself again. An end-of-line comment stays one, and an own-line comment stays one.
 *
 * A line a comment can't be added to is one where `#` would not start a comment or would change
 * the code: inside a literal spanning lines, a docstring, or between a header and the lines that
 * continue it. Such a variant is no variant of its input: its tree or its other comments differ, so
 * it is skipped.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseText } from '../../compiler/parser/parse.test-kit.ts';
import type { SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import {
  addsOnlyComment,
  type CommentedInput,
  commentedInputs,
  roundTripOf,
  withComment,
} from '../format.test-kit.ts';
import { describeComment } from './comments.ts';

/** Each comment of `tree` in text order: whether it stands on a line of its own. */
function ownLines(tree: SyntaxTree): readonly boolean[] {
  return tree.comments.map((comment) => describeComment(tree.source, comment).ownLine);
}

/** How many comments of `tree` stand on lines of their own, and how many end a line. */
function kindsOf(tree: SyntaxTree): { readonly ownLine: number; readonly endOfLine: number } {
  const own = ownLines(tree).filter(Boolean).length;
  return { ownLine: own, endOfLine: tree.comments.length - own };
}

const wideBracedBody =
  'ista async fn relatesContravariantReceiverAndAny() -> Int:\n  { const a, b, c = chosen(); a.a + b.a * 10 + c.a * 100 }';

/** Comments the corpus places nowhere, each of which once went unprinted or moved. */
const examples: [CommentedInput][] = [
  [
    {
      text: 'fn makeConfig() -> Config:\n  return\n    retries: 4\n    region: "us"\n',
      addition: { line: 2, indent: 0 },
    },
  ],
  [{ text: 'shape A\n', addition: { line: 1, indent: 0 } }],
  [
    {
      text: 'struct Cell { pair: (Int,\n  Cell) }\nfn f(): 0\n',
      addition: { line: 1, indent: undefined },
    },
  ],
  [{ text: 'fn f() -> Array<Int>:\n  [1, 2]\n', addition: { line: 1, indent: 0 } }],
  [{ text: 'fn f() -> Int:\n  g()\n', addition: { line: 1, indent: 4 } }],
  // A body of one braced block too wide for its line, the comment after it at the body's depth:
  // the block kept its braces on the first format and dropped them on the second.
  [{ text: `${wideBracedBody}\n`, addition: { line: 2, indent: 2 } }],
  // The same beside a comment ending the block's line: the two after the block, and one ending
  // the header's line, which sent the block's own to a line of its own.
  [{ text: `${wideBracedBody} # c\n`, addition: { line: 2, indent: 2 } }],
  [{ text: `${wideBracedBody} # c\n`, addition: { line: 0, indent: undefined } }],
  // After an `else` body, at a depth between the `else` and its body: the first format kept the
  // `else` on a line of its own, the second joined it.
  [
    {
      text: 'const label: String = if amount > 50_000:\n    "large"\nelse:\n    "normal"\n',
      addition: { line: 4, indent: 2 },
    },
  ],
];

describe('a comment added anywhere a comment may stand', () => {
  it('is printed once, where it stood, by a format that formats to itself', () => {
    fc.assert(
      fc.property(commentedInputs, ({ text, addition }) => {
        fc.pre(addsOnlyComment(text, addition));
        const variant = withComment(text, addition);
        const { actual, expected, reparsed } = roundTripOf(variant);
        expect(actual).toEqual(expected);
        expect(kindsOf(reparsed)).toEqual(kindsOf(parseText(variant)));
      }),
      { numRuns: 400, examples },
    );
  });
});
