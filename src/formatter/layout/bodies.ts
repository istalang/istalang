/**
 * Bodies after a header's `:`, docstrings and annotations: how an item's parts stand on lines
 * (formatter.md, Style).
 *
 * A one-item body stays on its header's line when the line fits a compressed form's width
 * (compact.ts), which the caller's group decides, unless the item opens a body of its own outside
 * brackets: an `else` after it would then belong to it (spec §10.1, "Continuing a construct"). A
 * collection literal keeps its opening bracket on the header's line when it breaks, unless a
 * comment stands between the two; a struct
 * literal never does, moving to the next line whole. A body with a docstring is always indented, the
 * docstring first.
 *
 * A braced block stands on its header's line only while it fits there (compact.ts,
 * `bracedOrIndented`): a body on lines of its own needs no braces (§10.1), so a broken one drops
 * them and its items become the body. A comment or annotation before its `{` ends its own line, and
 * one after its `}` the brace's, so either keeps the braces as written.
 *
 * An item's annotations stand on lines of their own above it, wherever its line wrote them (§5.5):
 * the parser takes none after an item.
 */

import { builders } from 'prettier/doc';
import type { Docstring } from '../../compiler/syntax/declarations/index.ts';
import type { BlockExpression } from '../../compiler/syntax/expressions/index.ts';
import type { Annotatable } from '../../compiler/syntax/items.ts';
import type { Block } from '../../compiler/syntax/statements/index.ts';
import { rawStringDelimiter } from '../../compiler/syntax/tokens/index.ts';
import type { SyntaxNode, SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import { extentIn, fieldChildrenOf } from '../../compiler/syntax/tree/traversal.ts';
import { lineEndAt } from '../../foundation/text/line-map.ts';
import { huggedValue } from '../expressions/collections.ts';
import type { Printer } from '../printer.ts';
import { standingIn } from './brackets.ts';
import { bracedOrIndented } from './compact.ts';
import { blankBetween, hasComments, itemLines } from './item-lines.ts';
import { hugging, parenthesized } from './lists.ts';

const { hardline, ifBreak, indent, line } = builders;

/** Kinds that open a body of their own, which an `else` after them could continue. */
const bodyOpeners: ReadonlySet<SyntaxNode['kind']> = new Set([
  'If',
  'Match',
  'Select',
  'For',
  'FieldLoop',
  'While',
  'FunctionDeclaration',
]);

/**
 * The children of `node` that stand outside every delimiter of its own (brackets.ts), where an
 * `else` after it could continue a body they open. A function opens a body itself, so the body its
 * tree holds apart is never asked for.
 */
function undelimitedChildren(node: SyntaxNode): readonly SyntaxNode[] {
  return fieldChildrenOf(node).filter((child) => {
    const standing = standingIn(node, child);
    return standing === 'outside' || standing === 'lines';
  });
}

/** Whether `node` opens a body outside brackets, itself or through a part. */
export function opensBody(node: SyntaxNode): boolean {
  return bodyOpeners.has(node.kind) || undelimitedChildren(node).some(opensBody);
}

/** The braced block `statement` is, if it is one. */
export function bracedBlockOf(statement: SyntaxNode): BlockExpression | undefined {
  return statement.kind === 'ExpressionStatement' && statement.expression.kind === 'BlockExpression'
    ? statement.expression
    : undefined;
}

/**
 * The braced block `statement`, `block`'s one item, is, when its `{` is the first thing the body
 * prints. A comment or annotation before the brace ends its own line, so the body is indented then.
 */
function bracedItem(
  printer: Printer,
  block: Block,
  statement: SyntaxNode,
): BlockExpression | undefined {
  const braced = bracedBlockOf(statement);
  if (braced === undefined) {
    return undefined;
  }
  const brace = extentIn(printer.tree, braced).start;
  const first = [block, statement, braced].every((node) => printer.extentOf(node).start === brace);
  return first ? braced : undefined;
}

/**
 * `braced`, `statement`'s block, printed as `contents`: on the header's line where it fits, else
 * its items as the body, braces dropped. One item, or one opening a body, never stands in braces on
 * one line (§10.1), so those always drop them.
 */
function bracedBody(
  printer: Printer,
  statement: SyntaxNode,
  braced: BlockExpression,
  contents: builders.Doc,
): builders.Doc {
  const inner = braced.block;
  if (keepsBraces(printer, statement, braced)) {
    return [' ', contents];
  }
  if (inner.statements.length === 1 || inner.statements.some(opensBody)) {
    return body(printer, inner);
  }
  return bracedOrIndented({
    before: '',
    braced: [' ', contents],
    header: printer.dangling(inner),
    rows: (newline) =>
      printer.withComments(inner, itemLines(printer, inner.statements, { newline })),
  });
}

/**
 * Whether `braced` keeps its braces however it breaks: holding no item, which a body can't be; with
 * comments or an annotation placed on it, which print around its braces; or with a comment after
 * its `}`, which ends the brace's line and no other.
 */
function keepsBraces(printer: Printer, statement: SyntaxNode, braced: BlockExpression): boolean {
  const brace = extentIn(printer.tree, braced).end;
  return (
    braced.block.statements.length === 0 ||
    [statement, braced].some((node) => printer.extentOf(node).end > brace) ||
    endsLineWithComment(printer.tree, braced)
  );
}

/**
 * Whether a comment ends the line `braced` closes on, after its `}`: the one reason to keep its
 * braces that the tree and its comments say alone, so placing comments reads it too
 * (comments/comment-placement.ts) and the two never disagree on it.
 */
export function endsLineWithComment(tree: SyntaxTree, braced: SyntaxNode): boolean {
  const { end } = extentIn(tree, braced);
  const lineEnd = lineEndAt(tree.source.text, end);
  return tree.comments.some(({ span }) => span.start >= end && span.start <= lineEnd);
}

/**
 * `block` after its header's `:`, which the caller prints; the caller groups header and body, so a
 * comment ending the header's line breaks the body onto the next.
 */
export function body(
  printer: Printer,
  block: Block,
  contents = printer.print(block),
): builders.Doc {
  const [only, ...rest] = block.statements;
  const header = printer.dangling(block);
  if (only === undefined || rest.length > 0 || opensBody(only)) {
    return [header, indent([hardline, contents])];
  }
  const braced = bracedItem(printer, block, only);
  // A comment ending the header's line and braces that stay would share that line, `: { # c`,
  // and a comment after the `}` would wait for a line the first already took: the block stands
  // below then, as any item does.
  if (braced !== undefined && printer.hasDangling(block) && keepsBraces(printer, only, braced)) {
    return [header, indent([hardline, contents])];
  }
  if (braced !== undefined) {
    return [header, bracedBody(printer, only, braced, contents)];
  }
  const indented = indent([line, contents]);
  // A comment before the body stands between the header and the value, which then hugs nothing.
  return huggedValue(printer, only) === undefined || hasComments(printer, block)
    ? [header, indented]
    : [header, hugging([' ', contents, ''], indented)];
}

/** An indented body of `items`, `doc` first, after a header's `:` the caller prints. */
export function indentedBody(
  printer: Printer,
  doc: Docstring | undefined,
  items: readonly SyntaxNode[],
): builders.Doc {
  const parts = doc === undefined ? items : [doc, ...items];
  const header = doc === undefined ? '' : printer.dangling(doc);
  return [header, indent([hardline, itemLines(printer, parts)])];
}

/** A function's body after its `:`, with its docstring first when it has one. */
export function functionBody(
  printer: Printer,
  doc: Docstring | undefined,
  block: Block,
): builders.Doc {
  if (doc === undefined) {
    // On a broken header a bare raw-string value would occupy the documentation slot.
    const [first] = block.statements;
    if (
      first?.kind === 'ExpressionStatement' &&
      first.expression.kind === 'StringLiteral' &&
      (first.annotations?.length ?? 0) === 0 &&
      printer.tree.source.text.startsWith(
        rawStringDelimiter,
        extentIn(printer.tree, first.expression).start,
      )
    ) {
      const text = printer.print(first.expression);
      const guarded = printer.withComments(first, ifBreak(parenthesized(text), text));
      return body(
        printer,
        block,
        printer.withComments(block, itemLines(printer, block.statements, { first: guarded })),
      );
    }
    return body(printer, block);
  }
  const blank = blankBetween(printer, doc, block) ? hardline : '';
  return [
    printer.dangling(doc),
    indent([
      hardline,
      printer.print(doc),
      hardline,
      blank,
      printer.dangling(block),
      printer.print(block),
    ]),
  ];
}

/** A docstring on the line after a declaration that has no indented body, deeper than it (§2.3). */
export function docBelow(printer: Printer, doc: Docstring | undefined): builders.Doc {
  return doc === undefined ? '' : [printer.dangling(doc), indent([hardline, printer.print(doc)])];
}

/** `core`, the item without its annotations, below those of `node`, each on a line of its own. */
export function annotated(
  printer: Printer,
  node: SyntaxNode & Annotatable,
  core: builders.Doc,
): builders.Doc {
  return [
    (node.annotations ?? []).map((annotation) => [printer.print(annotation), hardline]),
    core,
  ];
}
