/**
 * The size of a question (proposal 21, Rule 2, design 3.5): how many distinct types its types are
 * built from, at any depth, and how deep they nest. It is measured before the question runs, from
 * its types alone, so whether a question is past its budget never depends on the order its search
 * walks them in, on a cache, or on which declaration a run happened to key first.
 *
 * - A recursive type is built from its graph's parts (../type/type-children.ts), which hold no
 *   recursive type, so the measure ends.
 */

import { memo } from '../../../../foundation/structures/memo.ts';
import { typeKeys } from '../identity/type-keys.ts';
import type { Type } from '../type/index.ts';
import { typeChildren } from '../type/type-children.ts';

/** How many distinct types a question's types may be built from. */
const mostTypes = 20_000;

/** How deep a question's types may nest. */
const mostDepth = 100;

const depths = new WeakMap<Type, number>();

/** How deep `type` nests: one for a type built from no other. */
function depthOf(type: Type): number {
  return memo(depths, type, () =>
    typeChildren(type).reduce((deepest, child) => Math.max(deepest, depthOf(child) + 1), 1),
  );
}

/** Whether a question over `types` is within the budget (the banner). */
export function withinBudget(types: readonly Type[]): boolean {
  if (types.some((type) => depthOf(type) > mostDepth)) {
    return false;
  }
  const seen = new Set<string>();
  const waiting = [...types];
  for (let type = waiting.pop(); type !== undefined; type = waiting.pop()) {
    const key = typeKeys.typeKey(type);
    if (!seen.has(key)) {
      seen.add(key);
      if (seen.size > mostTypes) {
        return false;
      }
      waiting.push(...typeChildren(type));
    }
  }
  return true;
}
