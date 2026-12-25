/**
 * Items of a block, one per line, keeping one blank line where the source had any (formatter.md,
 * Style): the one place the formatter breaks a line between a block's items.
 *
 * A field with annotations is set apart by a blank line from the field before it, in a block or a
 * list, its annotations standing above it (§5.5), so a field's annotations read as its own and
 * never as the end of the field above.
 */

import { builders } from 'prettier/doc';
import type { SyntaxNode } from '../../compiler/syntax/tree/index.ts';
import { childrenOf, extentIn } from '../../compiler/syntax/tree/traversal.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { lineEndAt, startsLine } from '../../foundation/text/line-map.ts';
import { hasBlankLine } from '../comments/comments.ts';
import type { Printer } from '../printer.ts';

const { group, hardline, hardlineWithoutBreakParent, ifBreak } = builders;

/** How `itemLines` prints its first item and breaks between two. */
interface ItemLayout {
  /** The first item, printed already. */
  readonly first?: builders.Doc;
  /** The line break between two items: a hard line, or one that breaks no group around. */
  readonly newline?: builders.Doc;
}

/**
 * Items one per line, with one blank line where the source had one or more between them, and
 * after a declaration with a body or members printed on several lines (`spacedDeclaration`).
 */
export function itemLines(
  printer: Printer,
  items: readonly SyntaxNode[],
  { first, newline = hardline }: ItemLayout = {},
): builders.Doc {
  return items.map((item, index) => {
    const previous = items[index - 1];
    if (previous === undefined) {
      return first ?? printer.print(item);
    }
    const blank =
      blankBetween(printer, previous, item) || setsApartAnnotatedField(previous, item)
        ? newline
        : blankAfter(previous);
    return [newline, blank, printer.print(item)];
  });
}

/** Declarations a blank line follows once printed on several lines. */
const spacedKinds: ReadonlySet<SyntaxNode['kind']> = new Set([
  'FunctionDeclaration',
  'StructDeclaration',
  'SharedStructDeclaration',
  'ExternStructDeclaration',
  'ShapeDeclaration',
  'EnumDeclaration',
  'TraitDeclaration',
]);

const spacingGroups = new WeakMap<SyntaxNode, symbol>();

function spacingGroupOf(node: SyntaxNode): symbol {
  return memo(spacingGroups, node, () => Symbol(node.kind));
}

/**
 * `doc`, `node`'s, as one group, which breaks exactly when `node` takes several lines, so the item
 * after it knows (`itemLines`): a group around a whole item changes none of the choices inside it.
 */
export function spacedDeclaration(node: SyntaxNode, doc: builders.Doc): builders.Doc {
  return group(doc, { id: spacingGroupOf(node) });
}

/** A blank line after `node` when it is a declaration printed on several lines; else nothing. */
function blankAfter(node: SyntaxNode): builders.Doc {
  // A line only the broken declaration prints, which mustn't break the groups around.
  return spacedKinds.has(node.kind)
    ? ifBreak(hardlineWithoutBreakParent, '', { groupId: spacingGroupOf(node) })
    : '';
}

/** Whether `item` is a field with annotations, which a list never holds on one line. */
function isAnnotatedField(item: SyntaxNode): boolean {
  return item.kind === 'DeclaredField' && (item.annotations?.length ?? 0) > 0;
}

/**
 * Whether a blank line stands between `previous` and `item` as an annotated field and the field
 * before it: never after a docstring or another kind of member, which no field precedes.
 */
export function setsApartAnnotatedField(previous: SyntaxNode, item: SyntaxNode): boolean {
  return previous.kind === 'DeclaredField' && isAnnotatedField(item);
}

/**
 * Whether the source has a blank line between two items, their comments included, where the
 * printed text keeps the written lines (`Printer.keepsWrittenLines`).
 */
export function blankBetween(printer: Printer, first: SyntaxNode, second: SyntaxNode): boolean {
  const { text } = printer.tree.source;
  return (
    printer.keepsWrittenLines &&
    hasBlankLine(text, printer.extentOf(first).end, printer.extentOf(second).start)
  );
}

/** Whether comments are printed before or after `node`, which a run around it must keep apart. */
export function hasComments(printer: Printer, node: SyntaxNode): boolean {
  const withComments = printer.extentOf(node);
  const extent = extentIn(printer.tree, node);
  return withComments.start !== extent.start || withComments.end !== extent.end;
}

/**
 * Whether a comment is written in `node`'s own lines: inside the text it and everything under it
 * cover, or at the end of the line its last item ends, where that item stands on a line of its
 * own: the comment belongs to that item, whichever node it was placed on, and a compressed form
 * would part the two. A comment after `node`'s closing bracket follows the bracket, and belongs to
 * `node` whole.
 */
export function holdsComments(printer: Printer, node: SyntaxNode): boolean {
  const extent = extentIn(printer.tree, node);
  if (printer.commentsIn(extent).length > 0) {
    return true;
  }
  const lineEnd = lineEndAt(printer.tree.source.text, extent.end);
  return (
    endsWithItemLine(printer, node) &&
    printer.commentsIn({ start: extent.end, end: lineEnd }).length > 0
  );
}

/**
 * Whether `node` ends with an item standing on a line of its own, where line breaks count. One
 * starting a line in brackets doesn't: the break before it means nothing, so what the formatter
 * prints can't depend on it.
 */
function endsWithItemLine(printer: Printer, node: SyntaxNode): boolean {
  const { tree } = printer;
  const { end } = extentIn(tree, node);
  for (
    let last = childrenOf(tree, node).at(-1);
    last !== undefined && extentIn(tree, last).end === end;
    last = childrenOf(tree, last).at(-1)
  ) {
    if (startsLine(tree.source.text, extentIn(tree, last).start) && !printer.inBrackets(last)) {
      return true;
    }
  }
  return false;
}

/**
 * Whether `items` of `node` keep the lines they stand on whatever their width: a comment in their
 * lines, on one of them, a blank line between two, or an annotated field has no place on one line.
 */
export function keepsItsLines(
  printer: Printer,
  node: SyntaxNode,
  items: readonly SyntaxNode[],
): boolean {
  return (
    holdsComments(printer, node) ||
    items.some((item) => hasComments(printer, item) || isAnnotatedField(item)) ||
    items.some((item, index) => index > 0 && blankBetween(printer, items[index - 1] ?? item, item))
  );
}
