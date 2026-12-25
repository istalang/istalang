/**
 * Which node each comment prints with (formatter.md, Decisions). The tree keeps comments as a flat
 * list of spans with no owner, so the formatter gives each one a node, as Prettier does: it finds
 * the innermost node enclosing the comment, and that node's children just before and after it.
 *
 * A comment printed before a node needs a line to start there when it is own-line, and the printer
 * starts lines only between items: after `,`, `;`, an opening bracket (a type list's `<` among them,
 * told from a comparison's by the tree), a header's `:` before its body, or an item before. So an own-line comment:
 * - leads the following child when a line may start before it and nothing but comments stands
 *   between them, and it stands no deeper than that child's line;
 * - otherwise closes the deepest list of items ending just before it that it lines up with (a body,
 *   a declaration's members, a `match`'s cases), printing after its last item, so a comment written
 *   at the end of a body stays in it, and in a body of one braced block closes that block's items
 *   (`lastOfBracedBody`);
 * - otherwise, deeper than the following child and closing no list, leads that child all the same
 *   where a line may start before it, or else trails the preceding child: trailing it where the
 *   comment could lead would print it at the following child's depth, which the next format reads
 *   as leading, so the text would format twice to two texts;
 * - otherwise, right after an opening bracket, is left to the node owning the bracket (dangling),
 *   which prints it inside;
 * - otherwise leads the innermost construct around it that a line may start before: in
 *   `[await\n # c\n f()]`, the `await`.
 * An own-line comment heading the module, before its first item, leads the module itself, so it
 * stays at the top whichever item the formatter prints first (imports.ts).
 * An end-of-line comment prints at the end of its line, wherever its node stands, so it trails the
 * preceding child, or leads the following one, or after an opening bracket is left to its owner. A
 * comment right after a header's `:`, before the body or docstring opening on the next line, is
 * left to that body, which prints it before the line break, so it stays on the header's line
 * instead of trailing a parameter list and breaking it.
 *
 * A child counts as preceding a comment only with no opening bracket, `<` included, between them:
 * `g( # note` belongs to the call's arguments, not to `g`, or whether the arguments break would
 * depend on where the comment went.
 */

import type { Comment } from '../../compiler/syntax/tokens/index.ts';
import type { SyntaxNode, SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import { childrenOf, extentIn, parentOf } from '../../compiler/syntax/tree/traversal.ts';
import { typeListOf } from '../../compiler/syntax/types/readings.ts';
import { lineEndAt, startsLine } from '../../foundation/text/line-map.ts';
import { encloses } from '../../foundation/text/span.ts';
import { bracedBlockOf } from '../layout/bodies.ts';
import {
  type CommentsOf,
  columnOf,
  describeComment,
  type PlacedComment,
  whitespaceStart,
} from './comments.ts';

type Slot = keyof CommentsOf;

type Placement = readonly [SyntaxNode, Slot];

interface MutableComments {
  readonly leading: PlacedComment[];
  readonly trailing: PlacedComment[];
  readonly dangling: PlacedComment[];
}

/** A comment's surroundings: the nodes enclosing it, root first, and the innermost's children. */
interface Surroundings {
  readonly path: readonly [SyntaxNode, ...SyntaxNode[]];
  readonly enclosing: SyntaxNode;
  readonly preceding: SyntaxNode | undefined;
  readonly following: SyntaxNode | undefined;
}

/** What placing reads: the tree, and where each of its comments ending at an offset starts. */
interface Source {
  readonly tree: SyntaxTree;
  readonly commentStarts: ReadonlyMap<number, number>;
}

/** Each node's comments, for every comment of `tree` outside the spans `isCopied` accepts. */
export function placeComments(
  tree: SyntaxTree,
  isCopied: (comment: Comment) => boolean,
): ReadonlyMap<SyntaxNode, CommentsOf> {
  const context: Source = {
    tree,
    commentStarts: new Map(tree.comments.map(({ span }) => [span.end, span.start])),
  };
  const placement = new Map<SyntaxNode, MutableComments>();
  for (const comment of tree.comments.filter((each) => !isCopied(each))) {
    const placed = describeComment(tree.source, comment);
    const [node, slot] = placeOne(context, surroundingsOf(tree, placed), placed);
    const comments = placement.get(node) ?? { leading: [], trailing: [], dangling: [] };
    if (slot === 'trailing') {
      comments.trailing.push(...takeTrailingAfter(tree, placement, node));
    }
    comments[slot].push(placed);
    placement.set(node, comments);
  }
  return placement;
}

function surroundingsOf(tree: SyntaxTree, comment: PlacedComment): Surroundings {
  const path: [SyntaxNode, ...SyntaxNode[]] = [tree.root];
  for (
    let inner = childrenOf(tree, tree.root).find(encloserOf(tree, comment));
    inner !== undefined;
    inner = childrenOf(tree, inner).find(encloserOf(tree, comment))
  ) {
    path.push(inner);
  }
  const enclosing = path.at(-1) ?? tree.root;
  const children = childrenOf(tree, enclosing);
  const before = children.findLast((child) => extentIn(tree, child).end <= comment.span.start);
  const following = children.find((child) => extentIn(tree, child).start >= comment.span.end);
  const opened =
    before !== undefined &&
    (opensBetween(tree.source.text, extentIn(tree, before).end, comment.span.start) ||
      opensAngled(enclosing, following));
  return { path, enclosing, preceding: opened ? undefined : before, following };
}

/** Whether `following`, a child of `enclosing`, is the first in `<…>`: a comment before it follows `<`. */
function opensAngled(enclosing: SyntaxNode, following: SyntaxNode | undefined): boolean {
  return following !== undefined && typeListOf(enclosing)[0] === following;
}

/** Whether a node of `tree` holds `comment` in the text it and its descendants cover. */
function encloserOf(tree: SyntaxTree, comment: PlacedComment): (node: SyntaxNode) => boolean {
  return (node) => encloses(extentIn(tree, node), comment.span);
}

function placeOne(context: Source, around: Surroundings, comment: PlacedComment): Placement {
  return comment.ownLine
    ? ownLinePlace(context, around, comment)
    : endOfLinePlace(context, around, comment);
}

function endOfLinePlace(
  context: Source,
  { enclosing, preceding, following }: Surroundings,
  comment: PlacedComment,
): Placement {
  const before = tokenBefore(context, comment.span.start);
  const opensBody = following?.kind === 'Block' || following?.kind === 'Docstring';
  if (following !== undefined && opensBody && before === ':') {
    return [following, 'dangling'];
  }
  if (preceding !== undefined) {
    return [preceding, 'trailing'];
  }
  if (following !== undefined && !opener.test(before)) {
    return [following, 'leading'];
  }
  return [enclosing, 'dangling'];
}

function ownLinePlace(context: Source, around: Surroundings, comment: PlacedComment): Placement {
  const { tree } = context;
  const { source } = tree;
  const { path, enclosing, preceding, following } = around;
  if (comment.span.end <= bannerEnd(tree)) {
    return [tree.root, 'leading'];
  }
  const column = columnOf(source, comment.span.start);
  const leads =
    following !== undefined &&
    onlyCommentsBetween(source.text, comment.span.end, extentIn(tree, following).start) &&
    lineMayStartBefore(context, enclosing, comment.span.start, following);
  if (leads && column <= columnOf(source, extentIn(tree, following).start)) {
    return [firstItemOf(tree, following), 'leading'];
  }
  const closed = preceding === undefined ? undefined : closedItem(tree, preceding, column);
  // A list standing no deeper than the following child, as an `if`'s clauses do beside the next
  // statement, is closed by no comment that could lead that child: printed at the list's depth,
  // it would be read as leading it.
  const closes =
    closed !== undefined &&
    !(
      leads &&
      columnOf(source, extentIn(tree, closed).start) <=
        columnOf(source, extentIn(tree, following).start)
    );
  if (closes) {
    return [lastOfBracedBody(tree, closed) ?? closed, 'trailing'];
  }
  if (leads) {
    return [firstItemOf(tree, following), 'leading'];
  }
  if (preceding !== undefined) {
    return [preceding, 'trailing'];
  }
  if (opener.test(tokenBefore(context, comment.span.start))) {
    return [enclosing, 'dangling'];
  }
  return leadingConstruct(context, path);
}

/**
 * Where `tree`'s banner ends: the comments before its first item, or every comment of a module of
 * none. They lead the module (banner), and `# disable-ista-formatter` among them keeps the module
 * as written (../format.ts).
 */
export function bannerEnd(tree: SyntaxTree): number {
  const [first] = childrenOf(tree, tree.root);
  return first === undefined ? tree.source.text.length : extentIn(tree, first).start;
}

/** The innermost construct of `path` that a line may start before, which the comment then leads. */
function leadingConstruct(context: Source, path: Surroundings['path']): Placement {
  for (let depth = path.length - 1; depth > 0; depth -= 1) {
    const [parent, node] = [path[depth - 1], path[depth]];
    if (
      parent !== undefined &&
      node !== undefined &&
      lineMayStartBefore(context, parent, extentIn(context.tree, node).start, node)
    ) {
      return [node, 'leading'];
    }
  }
  // The root encloses only comments: a module of nothing else.
  return [path[0], 'leading'];
}

/** Nodes whose items stand one per line at one column: bodies, members, cases and clauses. */
const itemLists: ReadonlySet<SyntaxNode['kind']> = new Set([
  'Block',
  'StructDeclaration',
  'SharedStructDeclaration',
  'ExternStructDeclaration',
  'EnumDeclaration',
  'TraitDeclaration',
  'Match',
  'Select',
  'If',
]);

/**
 * Whether `node`'s items stand one per line at one column: an item list's, or the entries of braces
 * broken over lines, held as a struct declaration holds its fields.
 */
function holdsItemList(node: SyntaxNode): boolean {
  return itemLists.has(node.kind) || node.kind === 'Fields';
}

/**
 * What a comment before `node` leads: braces' indented layout (`data:` over its fields) has no
 * opening bracket to print the comment after, so it leads the first field, inside the braces the
 * printer writes.
 */
function firstItemOf(tree: SyntaxTree, node: SyntaxNode): SyntaxNode {
  if (opensIndentedValue(node)) {
    return node.entries[0] ?? node;
  }
  const fields = indentedFieldsOpening(tree, node);
  return (fields === undefined ? undefined : childrenOf(tree, fields)[0]) ?? node;
}

/**
 * The fields in braces' indented layout that `node` opens with, if any: a field's condition is
 * the braces themselves, a condition of one part, all starting where `node` does. Braces written
 * as `{` or `struct {` are no indented layout.
 */
function indentedFieldsOpening(tree: SyntaxTree, node: SyntaxNode): SyntaxNode | undefined {
  const { start } = extentIn(tree, node);
  for (
    let each: SyntaxNode | undefined = node;
    each !== undefined && extentIn(tree, each).start === start;
    [each] = childrenOf(tree, each)
  ) {
    if (each.kind === 'Fields') {
      return each.isStruct || opener.test(tree.source.text[start] ?? '') ? undefined : each;
    }
  }
  return undefined;
}

/** Whether `node` is an indented value with no type before it: its entries open the lines below. */
function opensIndentedValue(
  node: SyntaxNode,
): node is Extract<SyntaxNode, { kind: 'IndentedValue' }> {
  return node.kind === 'IndentedValue' && node.type === undefined;
}

const itemSeparators: ReadonlySet<string> = new Set([',', ';', '(', '[', '{']);

/**
 * Whether the printer may start a line before `following`, a child of `enclosing`, at `offset`:
 * after a separator or an opening bracket, `<` among them, after a `:` opening a body or a list of
 * items, or after an item.
 */
function lineMayStartBefore(
  context: Source,
  enclosing: SyntaxNode,
  offset: number,
  following: SyntaxNode,
): boolean {
  const previous = previousTokenEnd(context, offset);
  if (previous <= extentIn(context.tree, enclosing).start) {
    return true;
  }
  if (opensAngled(enclosing, following) || opensIndentedValue(following)) {
    return true;
  }
  const token = tokenBefore(context, offset);
  if (token === ':') {
    return (
      following.kind === 'Block' ||
      following.kind === 'Docstring' ||
      indentedFieldsOpening(context.tree, following) !== undefined ||
      holdsItemList(enclosing)
    );
  }
  return (
    itemSeparators.has(token) ||
    childrenOf(context.tree, enclosing).some(
      (child) => extentIn(context.tree, child).end === previous,
    )
  );
}

/** Where the last token before `offset` ends, past whitespace and comments. */
function previousTokenEnd({ tree, commentStarts }: Source, offset: number): number {
  const { text } = tree.source;
  let end = whitespaceStart(text, offset);
  for (let start = commentStarts.get(end); start !== undefined; start = commentStarts.get(end)) {
    end = whitespaceStart(text, start);
  }
  return end;
}

/** The last character of the token before `offset`, past whitespace and comments. */
function tokenBefore(context: Source, offset: number): string {
  return context.tree.source.text[previousTokenEnd(context, offset) - 1] ?? '';
}

/**
 * The deepest item ending `node`, of a list whose items stand on lines of their own, that stands no
 * deeper than `column`: the list a comment at that column, after `node`, was written to close.
 */
function closedItem(tree: SyntaxTree, node: SyntaxNode, column: number): SyntaxNode | undefined {
  const { source } = tree;
  let found: SyntaxNode | undefined;
  for (
    let [owner, last] = [node, childrenOf(tree, node).at(-1)];
    last !== undefined;
    [owner, last] = [last, childrenOf(tree, last).at(-1)]
  ) {
    const offset = extentIn(tree, last).start;
    const start = columnOf(source, offset);
    if (holdsItemList(owner) && startsLine(source.text, offset) && start <= column) {
      found = last;
    }
  }
  return found;
}

/**
 * The last item of the braced block `item` is, where it is its body's one item: a body of one braced
 * block is that block's items, whose braces a broken one drops (layout/bodies.ts), so a comment
 * closing the body closes them. Trailing the block instead, it would keep the braces and print past
 * the body, where the next format finds no reason to keep them.
 */
function lastOfBracedBody(tree: SyntaxTree, item: SyntaxNode): SyntaxNode | undefined {
  const body = parentOf(tree, item);
  const { text } = tree.source;
  const { end } = extentIn(tree, item);
  // A comment ending the line of its `}` keeps the braces (layout/bodies.ts `keepsBraces`), and
  // then a comment after the block stands after it.
  const keepsBraces = tree.comments.some(
    ({ span }) => span.start >= end && span.start <= lineEndAt(text, end),
  );
  return body?.kind === 'Block' && body.statements.length === 1 && !keepsBraces
    ? bracedBlockOf(item)?.block.statements.at(-1)
    : undefined;
}

/**
 * The trailing comments of `node`'s ancestors that stand after it, taken from them in order: a
 * comment closing a list after `node` trails `node`, so those before it must too, or they would
 * print after it.
 */
function takeTrailingAfter(
  tree: SyntaxTree,
  placement: ReadonlyMap<SyntaxNode, MutableComments>,
  node: SyntaxNode,
): readonly PlacedComment[] {
  const taken: PlacedComment[] = [];
  const extent = extentIn(tree, node);
  for (const [ancestor, { trailing }] of placement) {
    if (ancestor !== node && encloses(extentIn(tree, ancestor), extent)) {
      const after = trailing.filter((comment) => comment.span.start >= extent.end);
      taken.push(...after);
      trailing.splice(
        0,
        trailing.length,
        ...trailing.filter((comment) => !after.includes(comment)),
      );
    }
  }
  return taken.toSorted((first, second) => first.span.start - second.span.start);
}

const opener = /[([{]/u;
const commentText = /#[^\r\n]*/gu;

/** `text` between `start` and `end` without its comments. */
function codeBetween(text: string, start: number, end: number): string {
  return text.slice(start, end).replaceAll(commentText, '');
}

/** Whether an opening bracket stands between `start` and `end`. */
function opensBetween(text: string, start: number, end: number): boolean {
  return opener.test(codeBetween(text, start, end));
}

function onlyCommentsBetween(text: string, start: number, end: number): boolean {
  return codeBetween(text, start, end).trim() === '';
}
