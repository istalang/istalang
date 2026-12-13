/**
 * The one form a list of a summary takes, and equality over it: each item once, in its key's order,
 * so two summaries saying alike compare alike (summary.ts, given-value.ts).
 */

import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import { sameItems } from '../../../../../foundation/structures/equality.ts';

/** `items` once each, in their keys' order: the one form a list of a summary takes. */
export function canonical<Item>(
  items: readonly Item[],
  key: (item: Item) => string,
): readonly Item[] {
  const keyed = new Map(items.map((item) => [key(item), item] as const));
  return [...keyed.keys()].sort(compareOrdered).map((each) => keyed.get(each) as Item);
}

/** Whether two lists in their canonical form (`canonical`) hold alike items. */
export const sameBy = <Item>(key: (item: Item) => string) =>
  sameItems<Item>((first, second) => key(first) === key(second));
