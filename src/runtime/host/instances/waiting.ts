/**
 * Where an instance waits (§18): each parked execution's function, the waypoint the program named
 * there, if any, and the source of its await. A host inspecting an instance reads its last commit;
 * a commit that fails names the await it would have committed at.
 */

import type { Label } from '../../../definition/operands.ts';
import { parkAt } from '../../../definition/tables/functions.ts';
import { frameOf } from '../../../definition/tables/run-tables.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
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

/** Where instruction `pc` of function `index` stands, as `locationOf` says it. */
function instructionLocation(program: Traced, index: number, pc: number): string {
  const entry = program.tables.functions[index];
  const module =
    entry?.kind === 'code' ? entry.module : unreachable(`Entry ${String(index)} is no code entry.`);
  return locationOf(program, module, program.debug?.functions[index]?.offsets[pc]);
}
