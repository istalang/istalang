/**
 * The lists every construct prints its parts in (formatter.md, Style), and with item-lines.ts (the
 * items of a block, one per line) the only places the formatter breaks a line inside a construct:
 * - lists in brackets, `()`, `[]` and a struct literal's `{}`, and field lists in braces: on one
 *   line, separated by `, `, when they fit, else one item per line. A comma marks the split before an
 *   operator-shaped item. A line break
 *   between two items separates them as `,` does (spec §2.1). Every item starts with a token that
 *   starts an item on a new line, so the broken list reads back as the one printed.
 * - type arguments and parameters in `<>`: on one line, else one item per line, broken only by an
 *   own-line comment inside (`angled`).
 * Everywhere else a line break would end the construct, so nothing else here breaks a line.
 */

import { builders, utils } from 'prettier/doc';
import { needsLeadingComma } from '../../compiler/parser/parse.ts';
import type { SyntaxNode } from '../../compiler/syntax/tree/index.ts';
import { extentIn } from '../../compiler/syntax/tree/traversal.ts';
import type { Printer } from '../printer.ts';
import { setsApartAnnotatedField } from './item-lines.ts';
import { firstCodeText } from './printed-text.ts';

const { breakParent, conditionalGroup, group, hardline, ifBreak, indent, join, line, softline } =
  builders;

/**
 * `items` between `open` and `close`, comma-separated. The comments `owner` holds inside it, which
 * have no item before them, print after `open`.
 */
export function bracketed(
  printer: Printer,
  owner: SyntaxNode,
  [open, close]: readonly [string, string],
  items: readonly SyntaxNode[],
): builders.Doc {
  const inside = printer.dangling(owner);
  return commaList(printer, items, { open, close, inside, trailingComma: '' });
}

/**
 * A tuple's elements in parentheses, of a value, a type or a pattern: one element keeps its comma,
 * broken or not, since without it `(x)` only groups `x`.
 */
export function tupleList(
  printer: Printer,
  owner: SyntaxNode,
  elements: readonly SyntaxNode[],
): builders.Doc {
  const trailingComma = elements.length === 1 ? ',' : '';
  const inside = printer.dangling(owner);
  return commaList(printer, elements, { open: '(', close: ')', inside, trailingComma });
}

/** A broken list keeps a comma before an operator-shaped item that would read as a continuation with a space. */
function commaItems(printer: Printer, items: readonly SyntaxNode[]): builders.Doc {
  return items.map((item, index) => {
    const doc = printer.print(item);
    if (index === 0) {
      return doc;
    }
    const first = firstCodeText(doc);
    const comma = first !== undefined && needsLeadingComma(first) ? ',' : ifBreak('', ',');
    // An annotated field's annotations break the list and stand above it, a blank line before them.
    const previous = items[index - 1];
    const blank = previous !== undefined && setsApartAnnotatedField(previous, item);
    return [comma, line, blank ? hardline : '', doc];
  });
}

/**
 * What a comma list stands between, the comments printed right after `open`, and what follows its
 * last item.
 */
interface ListEnds {
  readonly open: builders.Doc;
  readonly close: builders.Doc;
  readonly inside: builders.Doc;
  readonly trailingComma: string;
  /** Broken even when the items fit on one line. */
  readonly perLine?: boolean;
}

/** `items` comma-separated between `ends`: on one line when they fit, else one per line. */
export function commaList(
  printer: Printer,
  items: readonly SyntaxNode[],
  { open, close, inside, trailingComma, perLine = false }: ListEnds,
): builders.Doc {
  if (items.length === 0) {
    return inside === '' ? [open, close] : group([open, indent(inside), softline, close]);
  }
  return group(
    [open, indent([inside, softline, commaItems(printer, items)]), trailingComma, softline, close],
    { shouldBreak: perLine },
  );
}

/**
 * One item between `open` and `close` that only enclose it, as parentheses group and brackets
 * index: never a trailing comma, which would make a tuple of it.
 */
export function enclosed(
  printer: Printer,
  owner: SyntaxNode,
  brackets: readonly [string, string],
  inner: SyntaxNode,
): builders.Doc {
  return enclosedDoc(printer, owner, brackets, printer.print(inner));
}

/** A name a module or a type qualifies, its parts printed joined by `.`, never broken. */
export function qualified(printer: Printer, path: readonly SyntaxNode[]): builders.Doc {
  return builders.join(
    '.',
    path.map((name) => printer.print(name)),
  );
}

/**
 * `inner`, printed already, between `open` and `close`, as `enclosed` prints one item: for what
 * stands inside as several nodes, as `any(A & B)`'s traits do.
 */
export function enclosedDoc(
  printer: Printer,
  owner: SyntaxNode,
  brackets: readonly [string, string],
  inner: builders.Doc,
): builders.Doc {
  return bracketLayout(brackets, [printer.dangling(owner), softline, inner]);
}

/**
 * `inner` in parentheses the formatter adds, laid out as `enclosed` lays out written ones, so the
 * text it prints formats again unchanged.
 */
export function parenthesized(inner: builders.Doc): builders.Doc {
  return bracketLayout(['(', ')'], [softline, inner]);
}

/** `inside` between `open` and `close`, indented when the group breaks. */
function bracketLayout(
  [open, close]: readonly [string, string],
  inside: builders.Doc,
): builders.Doc {
  return group([open, indent(inside), softline, close]);
}

/** Fields in braces: `{ a: Int, b: Int }` on one line, else one field per line with no `,`. */
export function fieldList(
  printer: Printer,
  owner: SyntaxNode,
  fields: readonly SyntaxNode[],
): builders.Doc {
  const inside = printer.dangling(owner);
  if (fields.length === 0) {
    return inside === '' ? '{}' : group(['{', indent(inside), softline, '}']);
  }
  return group(['{', indent([inside, line, commaItems(printer, fields)]), line, '}']);
}

/**
 * Type arguments or parameters, `<A, B>`, on one line however long, broken only by an own-line
 * comment before or after an item. None is left to their owner (../comments/comment-placement.ts).
 */
export function angled(printer: Printer, items: readonly SyntaxNode[]): builders.Doc {
  if (items.length === 0) {
    return '';
  }
  if (items.some((item) => hasOwnLineCommentAround(printer, item))) {
    return commaList(printer, items, { open: '<', close: '>', inside: '', trailingComma: '' });
  }
  return [
    '<',
    join(
      ', ',
      items.map((item) => printer.print(item)),
    ),
    '>',
  ];
}

/**
 * Whether an own-line comment is placed before or after `item`, outside it: one inside it breaks
 * the brackets holding it there, if any.
 */
function hasOwnLineCommentAround(printer: Printer, item: SyntaxNode): boolean {
  const around = printer.extentOf(item);
  const own = extentIn(printer.tree, item);
  return [
    { start: around.start, end: own.start },
    { start: own.end, end: around.end },
  ].some((span) => printer.commentsIn(span).some((comment) => comment.ownLine));
}

/**
 * `before`, `last` and `after` on one line when they fit. Else `last` hugged: broken inside its own
 * brackets with its first line still after `before`, as `fn tests(): [` or `test("…", fn(): {`
 * keep their opening bracket, when that line fits. Else `expanded`. A `last` that breaks anyway
 * breaks the groups around, which a conditional group would otherwise keep from it.
 */
export function hugging(
  [before, last, after]: readonly [builders.Doc, builders.Doc, builders.Doc],
  expanded: builders.Doc,
): builders.Doc {
  return [
    utils.willBreak(last) ? breakParent : '',
    conditionalGroup([
      [before, last, after],
      [before, group(last, { shouldBreak: true }), after],
      expanded,
    ]),
  ];
}
