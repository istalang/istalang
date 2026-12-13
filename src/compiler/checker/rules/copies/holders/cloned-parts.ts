/**
 * A write opening what a part of its variable holds, where that part was assigned what a `clone`
 * gave (proposal 25B, rule 3: "a copy takes its node's cause"): `v.left = clone(base)` then
 * `v.left.rows[0].push(0)` copies `v.left`'s node for the `clone`, and each part on the way down
 * the copy shares, so the write pays a copy the source asked for.
 *
 * - **The part** is matched as overlap reads places (surface/flow/place-overlap.ts): surely, by
 *   named steps from the variable down; an element is matched by no position, since two reads of
 *   `xs[0]` are two values, so a write under an element assigned a `clone` asks for one of its own.
 * - **The assignment** runs before the write on some path, and no whole write of the variable runs
 *   between on the flow's reckoning of runs (`runsBefore`), which may count one that doesn't: the
 *   rule then asks for nothing it should ask for, which the test build's check catches.
 */

import type { FlowFunction, Operation, Place, ValueId } from '../../../surface/flow/flow-ir.ts';
import { handlesApart, overlaps } from '../../../surface/flow/place-overlap.ts';
import type { FlowPosition } from '../../../surface/flow/uses.ts';
import { placePathOf } from '../../flow/place-paths.ts';
import type { CopyFlow } from '../flow-facts.ts';

/** Whether `operation` at `at` opens a part of `variable` a `clone`'s value was assigned to. */
export function opensClonedPart(
  copy: CopyFlow,
  operation: Operation,
  { variable, at }: { readonly variable: ValueId; readonly at: FlowPosition },
): boolean {
  const opened = placesOpened(operation).filter((place) => place.root === variable);
  return copy.flow.blocks.some(({ operations }) =>
    operations.some((written) => {
      if (
        written.op !== 'write' ||
        written.place.root !== variable ||
        !copy.fromClone(written.value)
      ) {
        return false;
      }
      const position = copy.positionOf(written);
      return (
        position !== undefined &&
        copy.runsBefore(position, at) &&
        opened.some((place) => isUnder(copy.flow, place, written.place))
      );
    }),
  );
}

/** The places `operation` writes into or passes by `&`. */
function placesOpened(operation: Operation): readonly Place[] {
  if (operation.op === 'write') {
    return [operation.place];
  }
  if (operation.op === 'call') {
    return operation.arguments.flatMap((argument) =>
      argument.kind === 'place' ? [argument.place] : [],
    );
  }
  return [];
}

/** Whether `place` lies at or under `part`, surely, as overlap reads places (the banner). */
function isUnder(flow: FlowFunction, place: Place, part: Place): boolean {
  const under = placePathOf(flow, place);
  const over = placePathOf(flow, part);
  return (
    over.steps.length > 0 &&
    over.steps.length <= under.steps.length &&
    overlaps(over, under, handlesApart) === 'must'
  );
}
