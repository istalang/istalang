/**
 * Which start a function value is (`runtime.keyOf`, §19.2): the key (§17.3) of the start whose target runs
 * the same body, read off the value, never off its static type, so a function stored in a field of
 * a wider function type keeps its identity.
 *
 * - A function value widened to a wider function type is its pair's wrapping entry capturing the
 *   value (definition/tables/functions.ts `wrapping`), so the wrappers are seen through.
 * - Only a closure capturing nothing is a start's: a capturing one carries values no key names.
 * - A start's target and the value are compared as instances, never by body as `==` compares
 *   closures (`bodyOf`): instances of one generic function share a body, and only the instance a
 *   start names is that start's (§17.3). Instances whose code folded to one entry are told apart by
 *   their dictionaries; those folded with none are one.
 * - Derived from the run tables alone, memoized by them.
 */

import {
  type InstanceReference,
  instanceRunning,
} from '../../definition/tables/instance-reference.ts';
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
    ? keysByTarget(tables).get(targetKey(instanceRunning(value.function, value.dictionary)))
    : undefined;
}

const keysByTargets = new WeakMap<RunTables, ReadonlyMap<string, string>>();

/** Each start's key by the instance it targets (`targetKey`). */
function keysByTarget(tables: RunTables): ReadonlyMap<string, string> {
  return memo(
    keysByTargets,
    tables,
    () => new Map(tables.starts.map(({ key, target }) => [targetKey(target), key])),
  );
}

/** What tells an instance apart: its entry, or its dictionary where the entry is shared. */
function targetKey(instance: InstanceReference): string {
  return instance.kind === 'entry'
    ? `entry ${instance.function}`
    : `instance ${instance.dictionary}`;
}
