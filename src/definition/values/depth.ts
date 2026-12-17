/**
 * How deep a value is, and how deep one may persist (§14).
 *
 * A value persists only up to `maximumDepth` levels deep (§14): the JSON and zod codecs recurse on
 * the host's stack. Walks over values in memory keep stacks of their own, so a deeper value lives
 * within a segment; the runtime refuses to commit one (runtime/host/instances/snapshot/write.ts).
 */

import { pushAll } from '../../foundation/structures/collections/stack.ts';
import { type CompositeValue, childValues, isComposite, type Value } from './values.ts';

/**
 * How deep a persisted value may nest: well within what the codecs read and write on the host's
 * stack (measured: past 600 levels), and deeper than workflow data needs.
 */
export const maximumDepth = 256;

/**
 * How deep `candidate` nests: 0 for a primitive, one more than its deepest part for a composite.
 */
export function depthOf(candidate: Value): number {
  return isComposite(candidate) ? compositeDepthOf(candidate) : 0;
}

/** Why `value` can't persist, nesting deeper than `maximumDepth`; undefined where it can. */
export function tooDeepToPersist(value: Value): string | undefined {
  const depth = depthOf(value);
  return depth > maximumDepth
    ? `A value nests ${depth} levels deep, deeper than the ${maximumDepth} an instance can persist.`
    : undefined;
}

/**
 * Each composite's depth, derived once and kept until the runtime changes the composite in place
 * (`forgetDepth`), so a value walked before is free: its parts are never listed again.
 */
const depths = new WeakMap<CompositeValue, number>();

/** Forgets `composite`'s depth, once it changed in place (`Lifetimes.owned`). */
export function forgetDepth(composite: CompositeValue): void {
  depths.delete(composite);
}

function compositeDepthOf(candidate: CompositeValue): number {
  const pending: CompositeValue[] = [candidate];
  for (let top = pending.at(-1); top !== undefined; top = pending.at(-1)) {
    const parts = depths.has(top) ? [] : childValues(top).filter(isComposite);
    const unknown = parts.filter((part) => !depths.has(part));
    if (unknown.length > 0) {
      pushAll(pending, unknown);
    } else {
      pending.pop();
      depths.set(top, depths.get(top) ?? depthOver(parts));
    }
  }
  return depths.get(candidate) ?? 0;
}

/** The depth of a composite whose composite `parts` have their depths known already. */
function depthOver(parts: readonly CompositeValue[]): number {
  return 1 + parts.reduce((deepest, part) => Math.max(deepest, depths.get(part) ?? 0), 0);
}
