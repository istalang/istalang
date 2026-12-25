/**
 * The formatter's entry (formatter.md): a syntax tree to its canonical text, and the public API
 * `istalang/formatter` over text.
 *
 * The style has no options (2-space indent, width 100, and 66 for a line holding a compressed
 * form, layout/compact.ts); only code shown for reading, as a hover's, is printed narrower
 * (`formatTextWithin`). A tree with syntax diagnostics is refused:
 * the parser recovered from the errors by guesses, and printing a guess would rewrite the user's
 * code into something they didn't write.
 *
 * Printing goes through Prettier's doc printer (`prettier/doc`), which needs no parser or plugin:
 * each construct builds a doc of groups, indents and line breaks, and the printer chooses where
 * groups break to keep within the width. The table of printers is exhaustive by type, the binder's
 * pattern (foundation/structures/kind-table.ts), so a new node kind fails to compile until it
 * prints.
 *
 * A module whose banner, the comments before its first item, holds `# disable-ista-formatter` is
 * kept as written by what writes a module (`formatModule`, and through it `formatSource` and
 * `formatText`); `formatTree` still formats it, so tests keep reading its hand-written layout.
 *
 * A node's doc depends on the node alone, so each is printed once and kept: a construct offering
 * Prettier two layouts, as a hugged last argument does (layout/lists.ts `hugging`), shares the docs
 * of its parts between them, and nesting such constructs costs no more than printing each part
 * once.
 */

import { type builders, printer as docPrinter } from 'prettier/doc';
import { parseSource } from '../compiler/parser/parse.ts';
import type { SyntaxNode, SyntaxTree } from '../compiler/syntax/tree/index.ts';
import { spanIn } from '../compiler/syntax/tree/positions.ts';
import { childrenOf, extentIn } from '../compiler/syntax/tree/traversal.ts';
import { lastIndexAtMost } from '../foundation/structures/collections/sorted.ts';
import { handlerOf } from '../foundation/structures/kind-table.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import { createSourceText, type SourceText } from '../foundation/text/source-text.ts';
import { encloses, type Span, textOf } from '../foundation/text/span.ts';
import { bannerEnd, placeComments } from './comments/comment-placement.ts';
import {
  type CommentsOf,
  danglingDocs,
  leadingDocs,
  type PlacedComment,
  trailingDocs,
} from './comments/comments.ts';
import { declarationPrinters } from './declarations.ts';
import { branchPrinters } from './expressions/branches.ts';
import { collectionPrinters } from './expressions/collections.ts';
import { indentedValuePrinters } from './expressions/indented-values.ts';
import { expressionPrinters } from './expressions/index.ts';
import { isMultiLine, literalPrinters } from './expressions/literals.ts';
import { importPrinters } from './imports.ts';
import { nodesInBrackets } from './layout/brackets.ts';
import { placeholderFor, withCompactWidths, withoutPlaceholders } from './layout/compact.ts';
import { compactWidthOf, printWidth, tabWidth } from './layout/widths.ts';
import { patternPrinters } from './patterns.ts';
import type { FormattingFacts, Printer, Printers } from './printer.ts';
import { statementPrinters } from './statements.ts';
import { typePrinters } from './types.ts';

/**
 * An error node as written. The formatter refuses trees with syntax diagnostics, so only normalized
 * code prints one: a broken module's keys are still spelled from it, though it never compiles.
 */
const errorNode = (printer: Printer, node: SyntaxNode): builders.Doc =>
  textOf(printer.tree.source, spanIn(printer.tree, node.span));

const printers: Printers<SyntaxNode> = {
  ...declarationPrinters,
  ...importPrinters,
  ...statementPrinters,
  ...branchPrinters,
  ...collectionPrinters,
  ...expressionPrinters,
  ...indentedValuePrinters,
  ...literalPrinters,
  ...patternPrinters,
  ...typePrinters,
  // biome-ignore lint/style/useNamingConvention: the keys are the tree's node kinds.
  Identifier: (printer, node) => printer.facts.replacements?.get(node) ?? node.text,
  // biome-ignore lint/style/useNamingConvention: the keys are the tree's node kinds.
  Missing: errorNode,
  // biome-ignore lint/style/useNamingConvention: the keys are the tree's node kinds.
  Invalid: errorNode,
};

const noComments: CommentsOf = { leading: [], trailing: [], dangling: [] };

/** How a `TreePrinter` lays its text out: canonical text within a width, or normalized code. */
interface TreeLayout {
  readonly width: number;
  readonly facts: FormattingFacts;
  readonly keepsWrittenLines: boolean;
  readonly printsAssertions: boolean;
  /** What stands before and after each node printed (`Printer.opening`, `Printer.closing`). */
  readonly opening: (node: SyntaxNode) => builders.Doc;
  readonly closing: (node: SyntaxNode) => builders.Doc;
}

const nothing = (): builders.Doc => '';

class TreePrinter implements Printer {
  readonly tree: SyntaxTree;
  readonly width: number;
  readonly facts: FormattingFacts;
  readonly keepsWrittenLines: boolean;
  readonly printsAssertions: boolean;
  readonly opening: TreeLayout['opening'];
  readonly closing: TreeLayout['closing'];
  readonly #placement: ReadonlyMap<SyntaxNode, CommentsOf>;
  /** Every placed comment in text order, which `commentsIn` bisects: comments never overlap. */
  readonly #ordered: readonly PlacedComment[];
  readonly #inBrackets: ReadonlySet<SyntaxNode>;
  readonly #printed = new Set<PlacedComment>();
  readonly #docs = new Map<SyntaxNode, builders.Doc>();

  constructor(
    tree: SyntaxTree,
    placement: ReadonlyMap<SyntaxNode, CommentsOf>,
    layout: TreeLayout,
  ) {
    this.tree = tree;
    this.width = layout.width;
    this.facts = layout.facts;
    this.keepsWrittenLines = layout.keepsWrittenLines;
    this.printsAssertions = layout.printsAssertions;
    this.opening = layout.opening;
    this.closing = layout.closing;
    this.#placement = placement;
    this.#ordered = [...placement.values()]
      .flatMap(({ leading, trailing, dangling }) => [...leading, ...trailing, ...dangling])
      .toSorted((first, second) => first.span.start - second.span.start);
    this.#inBrackets = nodesInBrackets(tree);
  }

  print(node: SyntaxNode): builders.Doc {
    return memo(this.#docs, node, () =>
      this.withComments(
        node,
        handlerOf<Printer, SyntaxNode, [], builders.Doc>(printers, node)(this, node),
      ),
    );
  }

  withComments(node: SyntaxNode, doc: builders.Doc): builders.Doc {
    return [
      this.opening(node),
      this.leadingOf(node),
      doc,
      this.trailingOf(node, doc),
      this.closing(node),
    ];
  }

  leadingOf(node: SyntaxNode): builders.Doc {
    const { leading } = this.#commentsOf(node);
    this.#mark(leading);
    return leadingDocs(leading);
  }

  trailingOf(node: SyntaxNode, after: builders.Doc): builders.Doc {
    const { trailing } = this.#commentsOf(node);
    this.#mark(trailing);
    return trailingDocs(trailing, after);
  }

  dangling(node: SyntaxNode): builders.Doc {
    const { dangling } = this.#commentsOf(node);
    this.#mark(dangling);
    return danglingDocs(dangling);
  }

  danglingAbove(node: SyntaxNode): builders.Doc {
    const { dangling } = this.#commentsOf(node);
    this.#mark(dangling);
    return leadingDocs(dangling.map((comment) => ({ ...comment, ownLine: true })));
  }

  hasDangling(node: SyntaxNode): boolean {
    return this.#commentsOf(node).dangling.length > 0;
  }

  commentsIn({ start, end }: Span): readonly PlacedComment[] {
    const first = lastIndexAtMost(this.#ordered, (comment) => comment.span.start, start - 1) + 1;
    const last = lastIndexAtMost(this.#ordered, (comment) => comment.span.end, end);
    return this.#ordered.slice(first, last + 1);
  }

  extentOf(node: SyntaxNode): Span {
    const { leading, trailing } = this.#commentsOf(node);
    const extent = extentIn(this.tree, node);
    return {
      start: leading[0]?.span.start ?? extent.start,
      end: trailing.at(-1)?.span.end ?? extent.end,
    };
  }

  inBrackets(node: SyntaxNode): boolean {
    return this.#inBrackets.has(node);
  }

  /** Every placed comment no printer has printed: none, unless a printer misses one. */
  unprinted(): readonly PlacedComment[] {
    return this.#ordered.filter((comment) => !this.#printed.has(comment));
  }

  #commentsOf(node: SyntaxNode): CommentsOf {
    return this.#placement.get(node) ?? noComments;
  }

  #mark(comments: readonly PlacedComment[]): void {
    for (const comment of comments) {
      this.#printed.add(comment);
    }
  }
}

/** The spans of the literals printed as copies, whose comments are copied with them. */
function copiedSpans(tree: SyntaxTree, node: SyntaxNode): readonly Span[] {
  return isMultiLine(tree, node)
    ? [spanIn(tree, node.span)]
    : childrenOf(tree, node).flatMap((child) => copiedSpans(tree, child));
}

const disablingComment = '# disable-ista-formatter';

/** Whether `tree`'s banner, the comments before its first item, keeps it as written (banner). */
function isFormattingDisabled(tree: SyntaxTree): boolean {
  const end = bannerEnd(tree);
  return tree.comments.some(
    ({ span }) => span.end <= end && textOf(tree.source, span).trim() === disablingComment,
  );
}

/** What formatting knows of a tree nobody checked: no bare `any`'s grouping. */
const uncheckedFacts: FormattingFacts = { anyGroupings: new Map() };

/**
 * `tree`'s canonical text; undefined when it has syntax diagnostics, which are the reason. A bare
 * `any` whose grouping `facts` lacks keeps its names as written (§8.3).
 */
export function formatTree(
  tree: SyntaxTree,
  facts: FormattingFacts = uncheckedFacts,
): string | undefined {
  return formattedWithin(tree, printWidth, facts);
}

/** `tree` formatted with its lines kept within `width`; undefined with syntax diagnostics. */
function formattedWithin(
  tree: SyntaxTree,
  width: number,
  facts: FormattingFacts,
): string | undefined {
  if (tree.diagnostics.length > 0) {
    return undefined;
  }
  const copied = copiedSpans(tree, tree.root);
  const placement = placeComments(tree, (comment) =>
    copied.some((span) => encloses(span, comment.span)),
  );
  const printer = new TreePrinter(tree, placement, {
    width,
    facts,
    keepsWrittenLines: true,
    printsAssertions: true,
    opening: nothing,
    closing: nothing,
  });
  const doc = printer.print(tree.root);
  const [missed] = printer.unprinted();
  if (missed !== undefined) {
    unreachable(`No printer printed the comment at ${missed.span.start}: ${missed.text}`);
  }
  const placeholder = placeholderFor(tree.source.text);
  const reserve = placeholder.repeat(width - compactWidthOf(width));
  const printed = docPrinter.printDocToString(withCompactWidths(doc, reserve), {
    printWidth: width,
    tabWidth,
  });
  return withoutPlaceholders(printed.formatted, placeholder);
}

/**
 * `tree`'s printer for its normalized code (normalized-code.ts): no comments, no line kept as
 * written, no `implements` clause, any tree, broken or not, each node printed between its `opening` and `closing` marks.
 */
export function codePrinter(
  tree: SyntaxTree,
  marks: Pick<TreeLayout, 'opening' | 'closing'>,
): Printer {
  return new TreePrinter(tree, new Map(), {
    width: Number.POSITIVE_INFINITY,
    facts: uncheckedFacts,
    keepsWrittenLines: false,
    printsAssertions: false,
    ...marks,
  });
}

/**
 * `tree`'s text as `ista fmt` and editors write it: canonical, or as written when its banner
 * disables formatting; undefined when it has syntax diagnostics and formatting isn't disabled.
 */
export function formatModule(tree: SyntaxTree): string | undefined {
  return formatCheckedModule(tree, () => uncheckedFacts);
}

/** Print the original tree with its checked spellings. A disabled or malformed source needs no semantic lookup. */
export function formatCheckedModule(
  tree: SyntaxTree,
  checked: () => FormattingFacts,
): string | undefined {
  if (isFormattingDisabled(tree)) {
    return tree.source.text;
  }
  if (tree.diagnostics.length > 0) {
    return undefined;
  }
  return formattedWithin(tree, printWidth, checked());
}

/** What formatting a source gives: its tree, whose diagnostics say why `text` is undefined. */
export interface FormattedSource {
  readonly tree: SyntaxTree;
  readonly text: string | undefined;
}

/** `source` parsed and formatted as a module (`formatModule`). */
export function formatSource(source: SourceText): FormattedSource {
  const tree = parseSource(source);
  return { tree, text: formatModule(tree) };
}

/** `text` formatted as a module (`formatModule`); undefined when it has syntax errors. */
export function formatText(text: string): string | undefined {
  return formatSource(createSourceText('formatted.ista', text)).text;
}

/**
 * `text` formatted with its lines kept within `width`, for code shown to be read, as a hover's,
 * where a pane narrower than an editor shows it; undefined when it has syntax errors.
 */
export function formatTextWithin(text: string, width: number): string | undefined {
  const source = createSourceText('shown.ista', text);
  return formattedWithin(parseSource(source), width, uncheckedFacts);
}
