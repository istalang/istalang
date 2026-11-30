/**
 * What an indented value builds (§3.2), read off its entries alone, never the type it is built as,
 * so the parser reports what doesn't fit it and checking builds it (checker/constructs/desugaring/
 * indented-values.ts) by one rule.
 *
 * - The first entry deciding a form decides it: an item, an array; a quoted key, a map; a name, a
 *   shorthand or a struct comprehension, a struct. A value of spreads alone, and any below `T:`, is
 *   a struct.
 * - Each form holds its own entries, and the others are left out of what it builds: an array its
 *   items; a map its quoted keys and spreads; a struct its names, shorthands, spreads and struct
 *   comprehension.
 */

import type { Spread } from '../collections.ts';
import type { Expression } from '../index.ts';
import { isItemsLiteral, unparenthesized } from '../index.ts';
import type { StructLiteral } from '../structs/index.ts';
import type { IndentedEntry, IndentedItem, IndentedValue, QuotedEntry } from './index.ts';

/** What an indented value builds. */
export type LiteralForm = 'struct' | 'map' | 'array';

/** What `value` builds: what its first deciding entry says, a struct below `T:`. */
export function formOf(value: IndentedValue): LiteralForm {
  if (value.type !== undefined) {
    return 'struct';
  }
  const deciding = value.entries.find(
    (entry) => entry.kind !== 'Spread' && entry.kind !== 'Invalid',
  );
  switch (deciding?.kind) {
    case 'IndentedItem':
      return 'array';
    case 'QuotedEntry':
      return 'map';
    default:
      return 'struct';
  }
}

/**
 * Whether `value` holds no entry and names no type: no block stood below its line, which the parser
 * reported, so it builds nothing. Tools still read it, as the value being written there.
 */
export function isBlockMissing(value: IndentedValue): boolean {
  return value.type === undefined && value.entries.length === 0;
}

/** The entries `value` holds that what it builds leaves out, for the parser to report. */
export function entriesLeftOut(value: IndentedValue): readonly IndentedEntry[] {
  const holds = holdsOf[formOf(value)];
  return value.entries.filter((entry) => entry.kind !== 'Invalid' && !holds(entry));
}

/** An entry a struct literal holds as an item, as it was written. */
type StructItem = Extract<IndentedEntry, StructLiteral['items'][number]>;

/** Whether a struct holds `entry`: a name, a shorthand, a spread or a struct comprehension. */
function isStructItem(entry: IndentedEntry): entry is StructItem {
  return (
    entry.kind === 'FieldInitializer' ||
    entry.kind === 'Spread' ||
    entry.kind === 'StructComprehension' ||
    entry.kind === 'Invalid'
  );
}

/** Whether a map holds `entry`: a quoted key or a spread. */
export function isMapItem(entry: IndentedEntry): entry is QuotedEntry | Spread {
  return entry.kind === 'QuotedEntry' || entry.kind === 'Spread';
}

/** Whether an array holds `entry`: an item. */
export function isArrayItem(entry: IndentedEntry): entry is IndentedItem {
  return entry.kind === 'IndentedItem';
}

const holdsOf: Record<LiteralForm, (entry: IndentedEntry) => boolean> = {
  struct: isStructItem,
  map: isMapItem,
  array: isArrayItem,
};

/** The struct entries an indented literal contributes after §3.2 selects its form. */
export function structItemsOf(node: IndentedValue): StructLiteral['items'] {
  return node.entries.filter(isStructItem);
}

/** The fields of a fresh anonymous value in either §3.2 spelling, including in parentheses. */
export function freshStructItems(expression: Expression): StructLiteral['items'] | undefined {
  const node = unparenthesized(expression);
  if (!isItemsLiteral(node)) {
    return undefined;
  }
  if (node.kind === 'StructLiteral') {
    return node.items;
  }
  return node.kind === 'IndentedValue' && formOf(node) === 'struct'
    ? structItemsOf(node)
    : undefined;
}
