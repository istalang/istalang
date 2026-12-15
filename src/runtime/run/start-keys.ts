/**
 * Which start a function value is (`runtime.keyOf`, §19.2): the key (§17.3) of the start whose target runs
 * the same body, read off the value, never off its static type, so a function stored in a field of
 * a wider function type keeps its identity.
 *
 * - A function value widened to a wider function type is its pair's wrapping entry capturing the
 *   value (definition/tables/functions.ts `wrapping`), so the wrappers are seen through.
 * - Only a closure capturing nothing is a start's: a capturing one carries values no key names.
 * - A start's target and the value's entry are compared by body, as `==` compares closures
 *   (`bodyOf`): the entry a function value of a function runs may be the one computing the
 *   parameters its type leaves out, the same body.
 * - Derived from the run tables alone, memoized by them.
 */

import type { FunctionId } from '../../definition/table-ids.ts';
import { bodyOf } from '../../definition/tables/functions.ts';
import type { RunTables } from '../../definition/tables/run-tables.ts';
import { isComposite, type Value } from '../../definition/values/values.ts';
import { memo } from '../../foundation/structures/memo/index.ts';

/** The key of the start `value` is, through the wrappers widening it; undefined for none. */
export function startKeyOf(tables: RunTables, value: Value): string | undefined {
  if (!(isComposite(value) && value.kind === 'closure')) {
    return undefined;
  }
  const [inner] = value.captures;
  const entry = tables.functions[value.function];
  if (entry?.kind === 'code' && entry.wrapping === true) {
    return inner === undefined ? undefined : startKeyOf(tables, inner);
  }
  return inner === undefined
    ? keysByBody(tables).get(bodyOf(tables.functions, value.function))
    : undefined;
}

const keysByBodies = new WeakMap<RunTables, ReadonlyMap<FunctionId, string>>();

/** Each start's key by the body its target runs. */
function keysByBody(tables: RunTables): ReadonlyMap<FunctionId, string> {
  return memo(
    keysByBodies,
    tables,
    () => new Map(tables.starts.map(({ key, target }) => [bodyOf(tables.functions, target), key])),
  );
}
