/**
 * What a native's own work costs (§14, *Budgets*; run/executions/fuel.ts): a unit per element it
 * walks or makes, beyond the unit its call costs. A native spends before walking what its arguments
 * give, so a step over budget panics before the work; what it makes of a size known only once made
 * (a slice, a match's groups) it spends as it gives it, no more than it walked to make it.
 */

import type { NativeContext } from './index.ts';

/**
 * `items`, after spending a unit per element of it (an array's items, a string's UTF-16 units),
 * which the native is about to walk or has just made.
 */
export function spending<Items extends string | readonly unknown[]>(
  context: Pick<NativeContext, 'spend'>,
  items: Items,
): Items {
  context.spend(items.length);
  return items;
}
