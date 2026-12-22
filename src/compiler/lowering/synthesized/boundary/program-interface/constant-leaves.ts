/**
 * The leaves of the values a program's interface exports (constant-export.ts), as the build's side
 * program writes them (synthesized/side-programs/side-calls.ts): one call per leaf, its codec (its
 * type's, or its field's own) writing the leaf's value, so each leaf's JSON is its codec's,
 * whatever their count, and no part's JSON is spelled twice.
 */

import { closeCall } from '../../../calls/closed-calls.ts';
import type { Lowering } from '../../../context.ts';
import type { SideAnchor, SideRequest } from '../../side-programs/side-calls.ts';
import { codecCall } from '../codec-calls.ts';
import type { ConstantLeaf } from './constant-export.ts';

/** The side calls writing each of `leaves`, standing at `anchor`. */
export function leavesRequest(
  { checker }: Pick<Lowering, 'checker'>,
  anchor: SideAnchor,
  leaves: readonly ConstantLeaf[],
): SideRequest {
  return {
    anchor,
    calls: leaves.map((leaf) => ({
      callee:
        leaf.codec === undefined
          ? codecCall(checker, undefined, leaf.type, 'write')
          : closeCall(leaf.codec, undefined, checker),
      arguments: [{ form: leaf.form, type: leaf.type }],
      reads: 'json',
    })),
  };
}
