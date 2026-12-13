/**
 * One holder more or fewer of a value (index.ts `Lifetimes`), counted on the value itself
 * (definition/values/builders.ts `addHolders`). A run object counts only while `counted` and not
 * disposed, and one losing its last holder goes to the round disposing it; a node losing its last
 * holder lets go of its parts in turn, walked without recursion.
 */

import { addHolders, holdersOf } from '../../../../definition/values/builders.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { RunObject } from '../../objects/run-object.ts';
import { isNode, releasedParts } from './node-counts.ts';

/** Lets go of `value` into `zeros`: a node losing its last holder lets go of its parts. */
export function released(first: Value | undefined, zeros: RunObject[]): void {
  if (first instanceof RunObject) {
    releaseObject(first, zeros);
    return;
  }
  // Most let-gos leave their node held by another: no walk, nothing allocated.
  const parts = isNode(first) ? releasedParts(first) : [];
  if (parts.length === 0) {
    return;
  }
  const pending: Value[] = [];
  pushParts(pending, parts);
  for (let value = pending.pop(); value !== undefined; value = pending.pop()) {
    if (value instanceof RunObject) {
      releaseObject(value, zeros);
    } else if (isNode(value)) {
      pushParts(pending, releasedParts(value));
    }
  }
}

/** Pushes the composite ones of `parts`: a primitive part has no holders to let go of. */
function pushParts(pending: Value[], parts: readonly Value[]): void {
  for (const part of parts) {
    if (typeof part === 'object' && part !== null) {
      pending.push(part);
    }
  }
}

/** Another holder of `value`; none of a disposed object, which nothing brings back (§16). */
export function holdOnce(value: Value | undefined): void {
  if ((value instanceof RunObject && value.counted && !value.disposed) || isNode(value)) {
    addHolders(value, 1);
  }
}

/** Lets go of `object`, a counted one into `zeros` once it loses its last holder. */
function releaseObject(object: RunObject, zeros: RunObject[]): void {
  if (object.counted && holdersOf(object) > 0 && addHolders(object, -1) === 0) {
    zeros.push(object);
  }
}
