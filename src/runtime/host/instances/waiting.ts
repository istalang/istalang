/**
 * Where an instance waits (§18): each parked execution's function, the waypoint the program named
 * there, if any, and the source of its await. A host inspecting an instance reads its last commit;
 * a commit that fails names the await it would have committed at.
 */

import type { Label } from '../../../definition/operands.ts';
import { parkAt } from '../../../definition/tables/functions.ts';
import type { Definition } from '../../../definition/tables/index.ts';
import type { WaitingPoint } from '../../instance-state.ts';
import { locationOf, type TracedFrame, tracedFrameOf } from '../../run/compiled/traces.ts';
import type { Resident } from './resident.ts';

/** Where a frame parked at the `park` labeled `at` waits; undefined before it first parks. */
export function parkedAt(
  definition: Definition,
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
  const entry = definition.functions[index];
  if (entry?.kind !== 'code' || at === undefined) {
    return undefined;
  }
  const park = parkAt(entry, at);
  return park === undefined
    ? undefined
    : {
        waypoint: park.waypoint,
        location: locationOf(definition, entry.module, park.span?.start),
        frame: tracedFrameOf(entry, at),
      };
}

/** Where each of `resident`'s parked executions waits, as it last committed. */
export function waitingAt(resident: Resident): readonly WaitingPoint[] {
  if (resident.committed === undefined) {
    return [];
  }
  const { definition } = resident.program;
  const { objects, live } = resident.committed;
  const executions = new Map(
    objects.flatMap((object) => (object.kind === 'execution' ? [[object.id, object]] : [])),
  );
  return live.flatMap((id) => {
    const execution = executions.get(id);
    const at = execution?.parked === true ? parkedAt(definition, execution) : undefined;
    return at === undefined ? [] : [{ waypoint: at.waypoint, location: at.location }];
  });
}
