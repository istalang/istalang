/**
 * Whitespace where a line break means nothing, inside `()`, `[]`, `${}` and a struct literal's
 * `{}`, changes nothing the formatter prints (formatter.md, Acceptance 5).
 *
 * Some gaps there are left alone, each for a reason of its own:
 * - a gap holding a comment: a line break before it would make an end-of-line comment own-line
 *   (a gap elsewhere on a commented line is free, which the second property is about);
 * - a gap on the line a multi-line literal starts on: its copy moves with that line's indentation;
 * - inside `${}`, line breaks: they would make a single-line template a multi-line one, which is
 *   copied as written;
 * - inside a template one of whose values needs lines of its own, as an `if` in an `if`'s body does:
 *   the template is copied as written (expressions/literals.ts).
 * A variant whose tree changed is no variant of the input (an indented block nested in brackets
 * minds its columns), so it is skipped.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { scan } from '../compiler/parser/parse.ts';
import type { Token } from '../compiler/syntax/tokens/index.ts';
import type { SyntaxNode } from '../compiler/syntax/tree/index.ts';
import { extentIn, nodesUnder } from '../compiler/syntax/tree/traversal.ts';
import { dump } from '../compiler/syntax/tree/tree.test-kit.ts';
import { splitLines } from '../foundation/text/line-map.ts';
import { encloses, type Span } from '../foundation/text/span.ts';
import {
  addsOnlyComment,
  commentTexts,
  formattableInputs,
  withComment,
} from './format.test-kit.ts';
import { formatTree } from './format.ts';
import { opensBody } from './layout/bodies.ts';
import { nodesInBrackets } from './layout/brackets.ts';

interface Gap {
  readonly offset: number;
  readonly spacesOnly: boolean;
}

const lineBreak = /[\r\n]/u;

function gapsBetween(tokens: readonly Token[], spacesOnly: boolean): readonly (Gap & Span)[] {
  return tokens.slice(1).map((token, index) => ({
    start: tokens[index]?.span.end ?? token.span.start,
    end: token.span.start,
    offset: tokens[index]?.span.end ?? token.span.start,
    spacesOnly,
  }));
}

/** Whether `node` is a body that stands on lines of its own, never on its header's. */
function needsLines(node: SyntaxNode): boolean {
  return node.kind === 'Block' && (node.statements.length > 1 || node.statements.some(opensBody));
}

/** The gaps of `text` where whitespace may be added without changing what it says. */
function freeGaps(text: string): readonly Gap[] {
  const tree = parseText(text);
  const { tokens } = scan(tree.source);
  const inBrackets = nodesInBrackets(tree);
  const isFree = (node: SyntaxNode | undefined): boolean =>
    node !== undefined && inBrackets.has(node);
  // The deepest node starting or ending at an offset is the last of `nodesUnder`'s there, indexed
  // once: a search per gap is quadratic in a corpus file's size.
  const deepest = { start: new Map<number, SyntaxNode>(), end: new Map<number, SyntaxNode>() };
  for (const node of nodesUnder(tree, tree.root)) {
    const extent = extentIn(tree, node);
    deepest.start.set(extent.start, node);
    deepest.end.set(extent.end, node);
  }
  const deepestAt = (offset: number, edge: 'start' | 'end'): SyntaxNode | undefined =>
    deepest[edge].get(offset);
  const multiLineStarts = tokens
    .filter((token) => token.kind === 'template' || token.kind === 'rawString')
    .filter((token) => lineBreak.test(text.slice(token.span.start, token.span.end)))
    .map((token) => token.span.start);
  const copied = nodesUnder(tree, tree.root)
    .filter((node) => node.kind === 'TemplateLiteral')
    .filter(({ values }) => values.some((value) => nodesUnder(tree, value).some(needsLines)))
    .map((node) => extentIn(tree, node));
  const templateGaps = tokens.flatMap((token) =>
    token.kind === 'template' && !multiLineStarts.includes(token.span.start)
      ? token.values.flatMap((value) => gapsBetween(value.tokens, true))
      : [],
  );
  const bracketGaps = gapsBetween(
    tokens.filter((token) => token.kind !== 'end'),
    false,
  ).filter((gap) => isFree(deepestAt(gap.end, 'start')) || isFree(deepestAt(gap.start, 'end')));
  return [...bracketGaps, ...templateGaps].filter(
    (gap) =>
      !(
        text.slice(gap.start, gap.end).includes('#') ||
        tree.comments.some((comment) => encloses(gap, comment.span)) ||
        multiLineStarts.some(
          (start) => start >= gap.end && !lineBreak.test(text.slice(gap.end, start)),
        ) ||
        copied.some((template) => encloses(template, gap))
      ),
  );
}

const inputs = formattableInputs.filter(({ text }) => freeGaps(text).length > 0);

const whitespace = (spacesOnly: boolean): fc.Arbitrary<string> =>
  spacesOnly
    ? fc.integer({ min: 1, max: 3 }).map((count) => ' '.repeat(count))
    : fc.oneof(
        fc.integer({ min: 1, max: 3 }).map((count) => ' '.repeat(count)),
        fc.integer({ min: 0, max: 8 }).map((count) => `\n${' '.repeat(count)}`),
      );

/** `text` with whitespace added in some of its free gaps; `text` itself where it has none. */
const variantsOf = (text: string): fc.Arbitrary<{ text: string; variant: string }> => {
  const gaps = freeGaps(text);
  if (gaps.length === 0) {
    return fc.constant({ text, variant: text });
  }
  return fc
    .uniqueArray(fc.constantFrom(...gaps), { minLength: 1, maxLength: 6 })
    .chain((chosen) =>
      fc.tuple(...chosen.map((gap) => whitespace(gap.spacesOnly).map((added) => ({ gap, added })))),
    )
    .map((insertions) => ({
      text,
      variant: insertions
        .toSorted((first, second) => second.gap.offset - first.gap.offset)
        .reduce(
          (current, { gap, added }) =>
            current.slice(0, gap.offset) + added + current.slice(gap.offset),
          text,
        ),
    }));
};

const variants = fc.constantFrom(...inputs).chain(({ text }) => variantsOf(text));

/**
 * The same over a text with one more comment at the end of a line: where a comment prints, and
 * the form of what it follows, can't depend on a line break that means nothing either.
 */
const commentedVariants = fc
  .constantFrom(...inputs)
  .chain(({ text }) =>
    fc.nat({ max: splitLines(text).length - 1 }).map((line) => ({
      text,
      commented: withComment(text, { line, indent: undefined }),
    })),
  )
  .filter(({ text, commented }) => addsOnlyComment(parseText(text), parseText(commented)))
  .chain(({ commented }) => variantsOf(commented));

/** Whether `variant` says what `text` says: the same tree, and the same comments. */
function saysTheSame(text: string, variant: string): boolean {
  const original = parseText(text);
  const changed = parseText(variant);
  return (
    changed.diagnostics.length === 0 &&
    dump(changed, changed.root) === dump(original, original.root) &&
    commentTexts(changed).join('\n') === commentTexts(original).join('\n')
  );
}

describe('whitespace where line breaks mean nothing', () => {
  it('has no free gap in a template copied as written', () => {
    const template = '`${if f: if o: "x" else: "q"  else: "z"}`';
    const text = `fn t(f: Bool, o: Bool) -> String: ${template}\n`;
    const start = text.indexOf(template);
    expect(freeGaps(text).filter(({ offset }) => offset > start)).toEqual([]);
    expect(formatTree(parseText(text))).toContain(template);
  });

  it('changes nothing the formatter prints', () => {
    fc.assert(
      fc.property(variants, ({ text, variant }) => {
        fc.pre(saysTheSame(text, variant));
        // The formatter itself, which formats a module its banner keeps as written too.
        expect(formatTree(parseText(variant))).toBe(formatTree(parseText(text)));
      }),
      { numRuns: 300 },
    );
  });

  it('changes nothing the formatter prints around a comment ending a line', () => {
    const struct = 'struct Cell { pair: (Int, Cell) }  # c\nfn f(): 0\n';
    const body = 'fn main():\n  f(a, b) # c\n';
    fc.assert(
      fc.property(commentedVariants, ({ text, variant }) => {
        fc.pre(saysTheSame(text, variant));
        expect(formatTree(parseText(variant))).toBe(formatTree(parseText(text)));
      }),
      {
        numRuns: 300,
        examples: [
          [{ text: struct, variant: struct.replace('(Int, ', '(Int,\n  ') }],
          [{ text: body, variant: body.replace('(a, ', '(a,\n      ') }],
        ],
      },
    );
  });
});
