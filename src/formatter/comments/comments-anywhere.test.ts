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
import { splitLines } from '../../foundation/text/line-map.ts';
import {
  type AddedComment,
  addsOnlyComment,
  formattableInputs,
  roundTripOf,
  withComment,
} from '../format.test-kit.ts';
import { describeComment } from './comments.ts';

const indentOf = (line: string | undefined): number =>
  line === undefined ? 0 : line.length - line.trimStart().length;

/** Each comment of `tree` in text order: whether it stands on a line of its own. */
function ownLines(tree: SyntaxTree): readonly boolean[] {
  return tree.comments.map((comment) => describeComment(tree.source, comment).ownLine);
}

/** How many comments of `tree` stand on lines of their own, and how many end a line. */
function kindsOf(tree: SyntaxTree): { readonly ownLine: number; readonly endOfLine: number } {
  const own = ownLines(tree).filter(Boolean).length;
  return { ownLine: own, endOfLine: tree.comments.length - own };
}

const additions = fc.constantFrom(...formattableInputs).chain(({ name, text }) => {
  const lines = splitLines(text);
  return fc
    .nat({ max: Math.max(lines.length - 1, 0) })
    .chain((line) =>
      fc
        .constantFrom<number | undefined>(
          undefined,
          0,
          indentOf(lines[line]),
          indentOf(lines[line - 1]),
          indentOf(lines[line]) + 2,
        )
        .map((indent) => ({ name, text, addition: { line, indent } })),
    );
});

/** Comments the corpus places nowhere, each of which once went unprinted or moved. */
const examples: [{ name: string; text: string; addition: AddedComment }][] = [
  [{ name: 'a body-less shape', text: 'shape A\n', addition: { line: 1, indent: 0 } }],
  [
    {
      name: 'braces holding a broken list',
      text: 'struct Cell { pair: (Int,\n  Cell) }\nfn f(): 0\n',
      addition: { line: 1, indent: undefined },
    },
  ],
];

describe('a comment added anywhere a comment may stand', () => {
  it('is printed once, where it stood, by a format that formats to itself', () => {
    fc.assert(
      fc.property(additions, ({ text, addition }) => {
        const original = parseText(text);
        const variant = withComment(text, addition);
        const changed = parseText(variant);
        fc.pre(addsOnlyComment(original, changed));
        const { actual, expected, reparsed } = roundTripOf(variant);
        expect(actual).toEqual(expected);
        expect(kindsOf(reparsed)).toEqual(kindsOf(changed));
      }),
      { numRuns: 400, examples },
    );
  });
});
