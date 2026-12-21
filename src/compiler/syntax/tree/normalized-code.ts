/**
 * A node's normalized code: the source text it and everything under it cover (its extent), with
 * comments and layout taken out, a space kept only where it parts two words. What identifies code
 * across builds is spelled from it (docs/arch/architecture.md, "Persisted indexes have durable
 * keys"): a nested function's key when its type doesn't tell it apart (§6.1), and later a
 * function's fingerprint and the positions inside it.
 *
 * - Reformatting counts for nothing, and neither does how the compiler's tree holds the code, which
 *   may change from one release to the next. Rejected: the tree's nodes (a field renamed would
 *   re-key what users keep), the formatter and scanning the text again, which only the compiler's
 *   front may.
 * - **Text is kept verbatim**: a string literal, a template's text and a regex literal are values,
 *   not layout, so two pieces of code apart only in their whitespace stay apart.
 * - A space is kept between two identifiers' characters (the scanner's `isIdentifierPart`), which a
 *   reformat never joins; any other is layout.
 * - A comment is taken out whole, so the code on both sides of it meets: `a/*x*\/b` reads `ab`.
 * - An inner node's span in the normalized text (`spanOf`) runs from the first character kept at
 *   or after its extent's start to the last one kept before its end, so two nodes starting
 *   together (`f(x)`, `f(x).y`) stay apart.
 */

import { SequenceMemo } from '../../../foundation/structures/memo/index.ts';
import type { Span } from '../../../foundation/text/span.ts';
import { isIdentifierPart } from '../tokens/lexical/characters.ts';
import type { SyntaxNode, SyntaxTree } from './index.ts';
import { extentIn, nodesUnder } from './traversal.ts';

/** A node's normalized code, and where each node under it stands in it (the banner). */
export interface NormalizedCode {
  readonly text: string;
  /** `inner`'s span in `text`; `inner` stands under the node the code is of. */
  readonly spanOf: (inner: SyntaxNode) => Span;
}

/** `node`'s normalized code in `tree` (the banner), computed once per node. */
export function normalizedCode(tree: SyntaxTree, node: SyntaxNode): NormalizedCode {
  return codes.get([tree, node], () => {
    const extent = extentIn(tree, node);
    const { text, keptBefore } = normalized(tree, node, extent);
    return {
      text,
      spanOf: (inner) => {
        const { start, end } = extentIn(tree, inner);
        return { start: keptBefore(start), end: keptBefore(end) };
      },
    };
  });
}

const codes = new SequenceMemo<SyntaxTree | SyntaxNode, NormalizedCode>();

const layout = /\s/u;

/**
 * The normalized text of `extent`, and how many of its characters stand before each offset of
 * the source in it: a space kept counts as standing where the word after it starts.
 */
function normalized(
  tree: SyntaxTree,
  node: SyntaxNode,
  extent: Span,
): { readonly text: string; readonly keptBefore: (offset: number) => number } {
  const source = tree.source.text;
  const verbatim = verbatimCover(tree, node, extent);
  const origins: number[] = [];
  let text = '';
  let pendingSpace = false;
  for (const at of offsetsOutsideComments(tree, extent)) {
    const character = source[at] ?? '';
    if (layout.test(character) && !verbatim(at)) {
      // A run of layout is one space at most, kept only between two identifiers' characters.
      pendingSpace ||= isIdentifierPart(text.at(-1));
    } else {
      if (pendingSpace && isIdentifierPart(character)) {
        text += ' ';
        origins.push(at);
      }
      pendingSpace = false;
      text += character;
      origins.push(at);
    }
  }
  return { text, keptBefore: (offset) => firstAtOrAfter(origins, offset) };
}

/**
 * Whether an offset of `extent`, ascending from call to call, stands in text kept verbatim: a
 * string literal, a template's text or a regex literal under `node`.
 */
function verbatimCover(
  tree: SyntaxTree,
  node: SyntaxNode,
  extent: Span,
): (offset: number) => boolean {
  const texts = nodesUnder(tree, node)
    .filter((each) => each.kind === 'StringLiteral' || each.kind === 'TemplateText')
    .map((each) => extentIn(tree, each));
  const regexes = tree.regexes
    .map(({ span }) => span)
    .filter((span) => span.start >= extent.start && span.end <= extent.end);
  const spans = [...texts, ...regexes].toSorted((first, second) => first.start - second.start);
  let next = 0;
  return (offset) => {
    while ((spans[next]?.end ?? Number.POSITIVE_INFINITY) <= offset) {
      next += 1;
    }
    const span = spans[next];
    return span !== undefined && offset >= span.start;
  };
}

/** The offsets of `extent` outside the comments lying wholly inside it, ascending. */
function* offsetsOutsideComments(tree: SyntaxTree, extent: Span): Generator<number> {
  const comments = tree.comments
    .map(({ span }) => span)
    .filter((span) => span.start >= extent.start && span.end <= extent.end)
    .toSorted((first, second) => first.start - second.start);
  let at = extent.start;
  for (const comment of comments) {
    for (; at < comment.start; at += 1) {
      yield at;
    }
    at = Math.max(at, comment.end);
  }
  for (; at < extent.end; at += 1) {
    yield at;
  }
}

/** How many of the ascending `sorted` are below `value`. */
function firstAtOrAfter(sorted: readonly number[], value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((sorted[middle] ?? value) < value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}
