/**
 * A node's normalized code: the source text it and everything under it cover (its extent), with
 * comments and layout taken out but where the code begins each line, and how deep a block that
 * line stands in. What identifies code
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
 * - **Lines and blocks count**, as they do to the parser: a line is a line break and its depth,
 *   the levels of indentation open (`levelOf`), never its width, so moving a statement out of a
 *   block, or onto the line before, reads as other code. Reflowing an expression across lines
 *   does too: a fingerprint refuses, never mistakes, changed code.
 * - Within a line, a space is kept between two identifiers' characters (the scanner's
 *   `isIdentifierPart`), which a reformat never joins; any other is layout.
 * - A comment is taken out whole, and a line holding nothing else with it.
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

/** Where layout kept stands, past the code before it and short of the code it leads to. */
const beforeCode = 0.5;

/**
 * The normalized text of `extent`, and how many of its characters stand before each offset of
 * the source in it: a space or a line kept stands just before the code after it.
 */
function normalized(
  tree: SyntaxTree,
  node: SyntaxNode,
  extent: Span,
): { readonly text: string; readonly keptBefore: (offset: number) => number } {
  const source = tree.source.text;
  const verbatim = verbatimCover(tree, node, extent);
  const writing = new NormalizedWriting(
    extent.start - (source.lastIndexOf('\n', extent.start - 1) + 1),
  );
  for (const at of offsetsOutsideComments(tree, extent)) {
    const character = source[at] ?? '';
    if (verbatim(at) || !layout.test(character)) {
      writing.code(character, at);
    } else {
      writing.layout(character);
    }
  }
  const { text, origins } = writing;
  return { text, keptBefore: (offset) => firstAtOrAfter(origins, offset) };
}

/** Normalized text as it is written, character by character, with where each came from. */
class NormalizedWriting {
  text = '';
  readonly origins: number[] = [];
  /** The indentation levels open, the first the column the code starts at (`levelOf`). */
  readonly #levels: number[];
  /** How far the line being read is indented, until its first character; none past it. */
  #column: number | undefined;
  #pendingSpace = false;

  constructor(startColumn: number) {
    this.#levels = [startColumn];
  }

  /** A character of code, kept, after the line or space layout before it leaves. */
  code(character: string, at: number): void {
    // Layout kept stands just before the code it leads to, so no node starting there holds it.
    if (this.#column !== undefined) {
      this.#keep(`\n${'\t'.repeat(levelOf(this.#levels, this.#column) - 1)}`, at - beforeCode);
    } else if (this.#pendingSpace && isIdentifierPart(character)) {
      this.#keep(' ', at - beforeCode);
    }
    this.#column = undefined;
    this.#pendingSpace = false;
    this.#keep(character, at);
  }

  /** A character of layout: a line break, a line's indentation, or one within a line. */
  layout(character: string): void {
    if (character === '\n') {
      this.#column = 0;
    } else if (this.#column === undefined) {
      // A run of layout within a line is one space at most, kept only between two identifiers.
      this.#pendingSpace ||= isIdentifierPart(this.text.at(-1));
    } else {
      this.#column += character === '\r' ? 0 : 1;
    }
  }

  #keep(kept: string, at: number): void {
    this.text += kept;
    for (const _ of kept) {
      this.origins.push(at);
    }
  }
}

/**
 * The block depth of a line indented `column` deep, the indentation `levels` open before it
 * updated: a deeper line opens a level, a shallower one closes those deeper than it, as the
 * scanner reads layout, so the width of an indent counts for nothing.
 */
function levelOf(levels: number[], column: number): number {
  while ((levels.at(-1) ?? -1) > column) {
    levels.pop();
  }
  if ((levels.at(-1) ?? -1) < column) {
    levels.push(column);
  }
  return levels.length;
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
