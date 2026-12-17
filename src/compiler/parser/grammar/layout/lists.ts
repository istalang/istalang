/**
 * Bracketed constructs and lists.
 *
 * Every bracketed construct in the grammar goes through `parseEnclosed`, a list through `parseList`
 * (or, for braces whose lines matter, `parseEnclosedIn`), so trailing commas (§2.1), line-break
 * rules (§2.1) and recovery (recovery.ts) behave the same everywhere. A caller names only the
 * opener; its closer comes from `openers` (../../../syntax/tokens/lexical/brackets.ts). The closer
 * is consumed inside the construct's own region, so a closer on a line of its own still closes it.
 * A list's items are separated by `,` or by a line break where item-breaks.ts says one separates
 * them; blocks, whose items line breaks separate by their columns, are layout's (index.ts).
 */

import {
  type BracketOpener,
  type Opener,
  openers,
} from '../../../syntax/tokens/lexical/brackets.ts';
import type { Invalid } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CursorKind } from '../../cursor/index.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import type { Parser } from '../../parser.ts';
import { breakSeparatesItems, itemBreak, noItemOpeners } from './item-breaks.ts';
import { atRegionEnd, describeCloser, skipUnexpected } from './recovery.ts';

export interface Enclosed<Value> {
  readonly value: Value;
  /** From the opener to the closer, or to the last token read if the closer is missing. */
  readonly span: AnchoredSpan;
}

interface CommaSeparated<Item> {
  readonly items: readonly (Item | Invalid)[];
  /** Whether any comma was written, which tells `(x,)` from `(x)`; a line break doesn't. */
  readonly separated: boolean;
}

type DelimitedList<Item> = CommaSeparated<Item> & { readonly span: AnchoredSpan };

/**
 * Parses `opener`, whatever `parseInner` reads, and the matching closer; the cursor must be at
 * `opener`. Anything left before the closer is reported and skipped.
 */
export function parseEnclosed<Value>(
  parser: Parser,
  opener: BracketOpener,
  parseInner: () => Value,
): Enclosed<Value> {
  return parseEnclosedIn(
    parser,
    opener,
    (parse) => parser.cursor.within(opener, parse),
    parseInner,
  );
}

/**
 * Parses `opener`, a list `parseInner` reads, and the matching closer, as `parseEnclosed` does: a
 * line break may separate the list's items (grammar/layout/item-breaks.ts).
 */
export function parseList<Value>(
  parser: Parser,
  opener: Opener,
  parseInner: () => Value,
): Enclosed<Value> {
  return parseEnclosedIn(
    parser,
    opener,
    (parse) => parser.cursor.withinList(opener, parse),
    parseInner,
  );
}

/**
 * `opener`, whatever `parseInner` reads, and the matching closer, inside the region `enter` opens
 * (../../cursor/regions.ts): a bracket's, a list's, or the line-sensitive one of a block in braces.
 */
export function parseEnclosedIn<Value>(
  parser: Parser,
  opener: Opener,
  enter: (parse: () => Value) => Value,
  parseInner: () => Value,
): Enclosed<Value> {
  const { cursor } = parser;
  const openerToken = cursor.advance();
  const { closer } = openers[opener];
  const value = enter(() => {
    const reported = parser.diagnostics.length;
    const result = parseInner();
    if (!atRegionEnd(parser)) {
      skipUnexpected(parser, reported, `'${closer}'`, () => cursor.at(closer));
    }
    if (cursor.eat(closer) === undefined) {
      parser.report(parserDiagnostics.unclosedBracket(openerToken.span, opener, closer));
      parser.noteBroken();
    }
    return result;
  });
  return { value, span: parser.spanFrom(openerToken.span.start) };
}

/** `opener item, item, … closer`; the cursor must be at `opener`. */
export function parseDelimited<Item>(
  parser: Parser,
  opener: Opener,
  parseItem: () => Item,
  itemOpeners?: ReadonlySet<CursorKind>,
): DelimitedList<Item> {
  const { value, span } = parseList(parser, opener, () =>
    parseCommaSeparated(parser, parseItem, itemOpeners),
  );
  return { ...value, span };
}

/** How `parseGroup` builds what it parsed: a tuple, or a group around one item. */
interface GroupShapes<Item, Node> {
  readonly tuple: (span: AnchoredSpan, elements: readonly (Item | Invalid)[]) => Node;
  readonly grouped: (span: AnchoredSpan, item: Item | Invalid) => Node;
}

/**
 * `(…)` of `parseItem`s: one item and no comma groups it, anything else, `()` and `(x,)` included,
 * is a tuple (§4.5). Expressions, patterns and types all read parentheses this way.
 */
export function parseGroup<Item, Node>(
  parser: Parser,
  parseItem: () => Item,
  shapes: GroupShapes<Item, Node>,
): Node {
  const list = parseDelimited(parser, '(', parseItem);
  const [only] = list.items;
  return list.items.length === 1 && !list.separated && only !== undefined
    ? shapes.grouped(list.span, only)
    : shapes.tuple(list.span, list.items);
}

/**
 * `item, item, …` up to the current region's closer, inside `parseList`: a `,`, or a line break
 * that separates two items (grammar/layout/item-breaks.ts), stands between two. `itemOpeners` are
 * the tokens only this list's items start with, which start one on a new line whatever follows
 * them.
 */
export function parseCommaSeparated<Item>(
  parser: Parser,
  parseItem: () => Item,
  itemOpeners: ReadonlySet<CursorKind> = noItemOpeners,
): CommaSeparated<Item> {
  const { cursor } = parser;
  const items: (Item | Invalid)[] = [];
  let separated = false;
  while (!atRegionEnd(parser)) {
    const before = cursor.index;
    const reported = parser.diagnostics.length;
    cursor.startListItem();
    items.push(parseItem());
    if (!(atListSeparator(parser, itemOpeners) || atRegionEnd(parser))) {
      const expected = `',', a line break or ${describeCloser(cursor.closer)}`;
      items.push(
        ...skipUnexpected(parser, reported, expected, () => atListSeparator(parser, itemOpeners)),
      );
    }
    const separator = takeListSeparator(parser, itemOpeners);
    if (separator === undefined || cursor.index === before) {
      break;
    }
    separated ||= separator === ',';
  }
  return { items, separated };
}

/**
 * Whether a list's separator comes next: a `,`, a `;` read as one, or a line break separating two
 * items.
 */
function atListSeparator(parser: Parser, itemOpeners: ReadonlySet<CursorKind>): boolean {
  const { cursor } = parser;
  return cursor.at(',') || cursor.at(';') || breakSeparatesItems(parser, 0, itemOpeners);
}

/**
 * Takes the separator next, if any: a `,`, a `;` in its place, reported once (`;` separates only
 * statements, §2.1), or a line break separating two items, which leaves nothing to consume.
 */
function takeListSeparator(
  parser: Parser,
  itemOpeners: ReadonlySet<CursorKind>,
): ',' | 'lineBreak' | undefined {
  const { cursor } = parser;
  const semicolon = cursor.eat(';');
  if (semicolon !== undefined) {
    parser.report(parserDiagnostics.semicolonBetweenItems(semicolon.span));
    return ',';
  }
  if (cursor.eat(',') !== undefined) {
    return ',';
  }
  const boundary = itemBreak(parser, 0, itemOpeners);
  if (boundary === 'misindented') {
    const operator = cursor.advance();
    parser.report(parserDiagnostics.operatorIndent(operator.span, operator.kind));
  }
  return boundary === 'continuation' ? undefined : 'lineBreak';
}
