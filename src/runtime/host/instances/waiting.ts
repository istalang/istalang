/**
 * Where an instance waits (§18): each parked execution's function, the waypoint the program named
 * there, if any, and the source of its await. A host inspecting an instance reads its last commit;
 * a commit that fails names the await it would have committed at.
 */

import type { Label } from '../../../definition/operands.ts';
import { parkAt } from '../../../definition/tables/functions.ts';
import { frameOf } from '../../../definition/tables/run-tables.ts';
import type { WaitingPoint } from '../../instance-state.ts';
import {
  instructionLocation,
  type Traced,
  type TracedFrame,
  tracedFrameOf,
} from '../../run/compiled/traces.ts';
import type { WorldProgram } from '../program.ts';

/** What tracing reads of `program`: its tables and its code's debug information. */
export function tracedOf({ tables, code }: WorldProgram): Traced {
  return { tables, debug: code.debug };
}

/** Where a frame parked at the `park` labeled `at` waits; undefined before it first parks. */
export function parkedAt(
  program: WorldProgram,
  {
    function: index,
    parkedAt: at,
  }: { readonly function: number; readonly parkedAt: Label | undefined },
):
  | (WaitingPoint & {
      /** The frame as a trace names it, where the build keeps names. */
      readonly frame: TracedFrame | undefined;
    })
  | undefined {
  const frame = at === undefined ? undefined : frameOf(program.tables, index);
  const park = frame === undefined || at === undefined ? undefined : parkAt(frame, at);
  if (park === undefined || at === undefined) {
    return undefined;
  }
  const traced = tracedOf(program);
  return {
    waypoint: park.waypoint,
    location: instructionLocation(traced, index, at),
    frame: tracedFrameOf(traced, index, at),
  };
}
