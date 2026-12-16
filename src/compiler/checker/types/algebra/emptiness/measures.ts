/**
 * The size of a question (proposal 21, Rule 2, design 3.5): how many distinct types its types are
 * built from, at any depth, and how deep they nest. This input check is independent of search
 * order. After it admits a question, descriptor growth and the work of deciding its clauses
 * have their own limits (descriptors.ts, emptiness.ts).
 *
 * - A recursive type is built from its graph's parts (../../type/type-children.ts), which hold no
 *   recursive type, so the measure ends.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { typeKeys } from '../../identity/type-keys/index.ts';
import type { Type } from '../../type/index.ts';
import { typeChildren } from '../../type/type-children.ts';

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

/** Whether a question over `types` is within the input size limit. */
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
