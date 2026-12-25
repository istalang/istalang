/**
 * The seam every construct's printer works through (formatter.md, Decisions). A printer gets the
 * node narrowed to its kind and returns a Prettier doc; it prints each child through `print`, which
 * dispatches on the child's kind and wraps it in the comments placed on it, so no construct knows
 * another's printer and no comment can be skipped by printing a child some other way.
 *
 * The one implementation is the formatter's entry (format.ts), which owns the table of printers.
 */

import type { builders } from 'prettier/doc';
import type { SyntaxNode, SyntaxTree } from '../compiler/syntax/tree/index.ts';
import type { Identifier } from '../compiler/syntax/tree/node.ts';
import type { AnyGroupings } from '../compiler/syntax/types/any-types.ts';
import type { CanonicalConditions } from '../compiler/syntax/types/canonical-conditions.ts';
import type { Handlers } from '../foundation/structures/kind-table.ts';
import type { Span } from '../foundation/text/span.ts';
import type { PlacedComment } from './comments/comments.ts';

/**
 * What checking knows that printing a module uses: its maps refer to identifiers and type nodes in
 * the original syntax tree, and the module's path is what its relative imports are simplified from.
 */
export interface FormattingFacts {
  readonly anyGroupings: AnyGroupings;
  /** Where conditions differ from their canonical form; written as they are when absent. */
  readonly conditions?: CanonicalConditions;
  readonly replacements?: ReadonlyMap<Identifier, string>;
  /** The canonical path of the module printed. */
  readonly module?: string;
}

export interface Printer {
  /** The tree printed, which holds its text and its functions' bodies. */
  readonly tree: SyntaxTree;
  /** The width the lines printed keep within (layout/widths.ts). */
  readonly width: number;
  /**
   * Whether the text printed keeps the lines the source wrote: a blank line between items,
   * entries sharing a line, an item's `- key: value`, a template spanning lines copied. The
   * canonical text does; normalized code (normalized-code.ts), which layout must not change,
   * keeps none, printing each the one way it would without them.
   */
  readonly keepsWrittenLines: boolean;
  /**
   * Whether the text printed holds what a head asserts of its type, its `implements` clause
   * (§8.2): a condition only the clause's own check reads. The canonical text does; normalized
   * code, which says what code is across builds, leaves it out.
   */
  readonly printsAssertions: boolean;
  readonly facts: FormattingFacts;
  /** `node` printed by its kind's printer, with the comments placed before and after it. */
  readonly print: (node: SyntaxNode) => builders.Doc;
  /**
   * What stands before and after `node` printed (`print`), for a printer printing `node`'s parts
   * where it prints its parent's, as an operator run joins its left operands: nothing in the
   * canonical text, the marks of where it stands in normalized code (normalized-code.ts).
   */
  readonly opening: (node: SyntaxNode) => builders.Doc;
  readonly closing: (node: SyntaxNode) => builders.Doc;
  /** `doc`, printed in place of `node`'s own printer, with `node`'s comments around it. */
  readonly withComments: (node: SyntaxNode, doc: builders.Doc) => builders.Doc;
  /**
   * `node`'s comments before it, and after it, the doc printed last before them `after`, apart:
   * for a printer that puts them around different parts, as merging imports does.
   */
  readonly leadingOf: (node: SyntaxNode) => builders.Doc;
  readonly trailingOf: (node: SyntaxNode, after: builders.Doc) => builders.Doc;
  /** The comments left to `node`'s own printer, printed where it puts them; '' for none. */
  readonly dangling: (node: SyntaxNode) => builders.Doc;
  /**
   * The comments left to `node`'s own printer, each on a line of its own and the line after them
   * started: for a printer that moves what they were written after, as merging imports does.
   */
  readonly danglingAbove: (node: SyntaxNode) => builders.Doc;
  /** Whether `node` has comments left to its own printer, asked without printing them. */
  readonly hasDangling: (node: SyntaxNode) => boolean;
  /**
   * The comments the formatter places on nodes whose text `span` holds, in text order: where a
   * comment stands, as opposed to which node it was placed on.
   */
  readonly commentsIn: (span: Span) => readonly PlacedComment[];
  /** `node`'s span widened to the comments printed before and after it. */
  readonly extentOf: (node: SyntaxNode) => Span;
  /**
   * Whether `node` stands in brackets, where a line break may stand anywhere (layout/brackets.ts).
   */
  readonly inBrackets: (node: SyntaxNode) => boolean;
}

/** One printer per kind of `Node`. */
export type Printers<Node extends SyntaxNode> = Handlers<Printer, Node, [], builders.Doc>;
