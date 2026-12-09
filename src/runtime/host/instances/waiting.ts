/**
 * Where an instance waits (§18): each parked execution's function, the waypoint the program named
 * there, if any, and the source of its await. A host inspecting an instance reads its last commit;
 * a commit that fails names the await it would have committed at.
 */

import type { Label } from '../../../definition/operands.ts';
import { parkAt } from '../../../definition/tables/functions.ts';
import type { WaitingPoint } from '../../instance-state.ts';
import {
  locationOf,
  type Traced,
  type TracedFrame,
  tracedFrameOf,
} from '../../run/compiled/traces.ts';
import type { Resident, WorldProgram } from './resident.ts';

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
  const entry = program.tables.functions[index];
  const frame = entry?.kind === 'code' ? entry.frame : undefined;
  const park = frame === undefined || at === undefined ? undefined : parkAt(frame, at);
  if (entry?.kind !== 'code' || park === undefined || at === undefined) {
    return undefined;
  }
  const traced = tracedOf(program);
  return {
    waypoint: park.waypoint,
    location: locationOf(traced, entry.module, traced.debug?.functions[index]?.offsets[at]),
    frame: tracedFrameOf(traced, index, at),
  };
}

/** Where each of `resident`'s parked executions waits, as it last committed. */
export function waitingAt(resident: Resident): readonly WaitingPoint[] {
  if (resident.committed === undefined) {
    return [];
  }
  const { objects, live } = resident.committed;
  const executions = new Map(
    objects.flatMap((object) => (object.kind === 'execution' ? [[object.id, object]] : [])),
  );
  return live.flatMap((id) => {
    const execution = executions.get(id);
    const at = execution?.parked === true ? parkedAt(resident.program, execution) : undefined;
    return at === undefined ? [] : [{ waypoint: at.waypoint, location: at.location }];
  });
}
