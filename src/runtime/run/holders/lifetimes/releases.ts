/**
 * One holder more or fewer of a value (index.ts `Lifetimes`): a run object counts its own, a node
 * its own on itself (node-counts.ts), and a node losing its last holder lets go of its parts in
 * turn, walked without recursion, each node told to a test build's copy causes (copy-causes.ts).
 */

import type { CompositeValue, Value } from '../../../../definition/values/values.ts';
import { RunObject } from '../../objects/run-object.ts';
import type { CopyCauses } from './copy-causes.ts';
import { heldOnce, isNode, releasedParts } from './node-counts.ts';

/**
 * Lets go of `value` into `zeros`: a node losing its last holder lets go of its parts. Each node
 * losing a holder is told to `causes`, a test build's.
 */
export function released(
  first: Value | undefined,
  zeros: RunObject[],
  causes: CopyCauses | undefined,
): void {
  if (first instanceof RunObject) {
    releaseObject(first, zeros);
    return;
  }
  // Most let-gos leave their node held by another: no walk, nothing allocated.
  const parts = isNode(first) ? releasedNode(first, causes) : [];
  if (parts.length === 0) {
    return;
  }
  const pending: Value[] = [];
  pushParts(pending, parts);
  for (let value = pending.pop(); value !== undefined; value = pending.pop()) {
    if (value instanceof RunObject) {
      releaseObject(value, zeros);
    } else if (isNode(value)) {
      pushParts(pending, releasedNode(value, causes));
    }
  }
}

/** One holder fewer of `node` (`releasedParts`), told to `causes`, a test build's. */
function releasedNode(node: CompositeValue, causes: CopyCauses | undefined): readonly Value[] {
  const parts = releasedParts(node);
  causes?.released(node);
  return parts;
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
  if (value instanceof RunObject) {
    if (value.counted && !value.disposed) {
      value.count += 1;
    }
  } else if (isNode(value)) {
    heldOnce(value);
  }
}

/** Lets go of `object`, a counted one into `zeros` once it loses its last holder. */
function releaseObject(object: RunObject, zeros: RunObject[]): void {
  if (object.counted && object.count > 0) {
    object.count -= 1;
    if (object.count === 0) {
      zeros.push(object);
    }
  }
}
