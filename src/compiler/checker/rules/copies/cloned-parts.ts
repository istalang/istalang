/**
 * A write opening what a part of its variable holds, where that part was assigned what a `clone`
 * gave (proposal 25B, rule 3: "a copy takes its node's cause"): `v.left = clone(base)` then
 * `v.left.rows[0].push(0)` copies `v.left`'s node for the `clone`, and each part on the way down
 * the copy shares, so the write pays a copy the source asked for.
 *
 * - **The part** is matched by its steps (fields, variant fields, tuple elements) from the
 *   variable down; an element or a key is matched by no position, since two reads of `xs[0]` are
 *   two values, so a write under an element assigned a `clone` still asks for one of its own.
 * - **The assignment** runs before the write on some path, and no whole write of the variable runs
 *   between on the flow's reckoning of runs (`runsBefore`), which may count one that doesn't: the
 *   rule then asks for nothing it should ask for, which the test build's check catches.
 */

import type { Operation, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import type { FlowPosition } from '../../surface/flow/uses.ts';
import type { CopyFlow } from './flow-facts.ts';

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
        opened.some((place) => isUnder(place, written.place))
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

/** Whether `place` lies at or under `part`, a part named by its steps (the banner). */
function isUnder(place: Place, part: Place): boolean {
  return (
    part.path.length > 0 &&
    part.path.length <= place.path.length &&
    part.path.every((each, index) => {
      const other = place.path[index]?.part;
      return (
        each.part.kind === 'step' &&
        other?.kind === 'step' &&
        JSON.stringify(each.part.step) === JSON.stringify(other.step)
      );
    })
  );
}
