/**
 * Where an instance stands (§17.1, runtime/instance-state.ts), as a host reads it: derived from its
 * last commit alone, its status, timers and end watches, so what a host is told is what a restarted
 * runtime would tell it, and reading it runs nothing. One spawned that hasn't run yet is ready.
 */

import { parkAt } from '../../../definition/tables/functions.ts';
import { frameOf } from '../../../definition/tables/run-tables.ts';
import type {
  Advanced,
  Inspection,
  InstanceState,
  LogRecord,
  WaitingPoint,
} from '../../instance-state.ts';
import {
  instructionLocation,
  type ParkedFrame,
  parkedFrameOf,
  type TracedFrame,
} from '../../run/compiled/traces.ts';
import type { DurableWorld } from '../durable-world.ts';
import type { Resident } from '../instances/resident.ts';
import type { Snapshot } from '../instances/snapshot/format.ts';
import { tracedOf, type WorldProgram } from '../program.ts';

/**
 * What a host call running `resident` in `world` did (`Advanced`): where it stands, the instances
 * it spawned there, and `logs`, the log records the call's world committed.
 */
export function advancedOf(
  world: DurableWorld,
  resident: Resident,
  logs: readonly LogRecord[],
): Advanced {
  const spawned = world.residents
    .running()
    .map(({ name }) => name)
    .filter((name) => name !== resident.name);
  return { state: stateOf(resident), spawned, logs };
}

/** Where `resident` stands, and where each of its executions waits, as it last committed. */
export function inspectionOf(resident: Resident): Inspection {
  return resident.unstarted
    ? { state: { kind: 'ready' }, waitingAt: [] }
    : committedInspection(resident.program, resident.committed);
}

/** Where `resident` stands, as it last committed. */
function stateOf(resident: Resident): InstanceState {
  return inspectionOf(resident).state;
}

/** Where the instance `committed`, a snapshot of `program`'s, stands and waits; ready uncommitted. */
export function committedInspection(
  program: WorldProgram,
  committed: Snapshot | undefined,
): Inspection {
  return { state: committedState(committed), waitingAt: waitingAt(program, committed) };
}

function committedState(committed: Snapshot | undefined): InstanceState {
  if (committed === undefined) {
    return { kind: 'ready' };
  }
  const { status, timers, watches } = committed;
  switch (status.kind) {
    case 'finished':
      return { kind: 'finished', outcome: status.outcome, encoded: status.encoded };
    case 'panicked':
    case 'terminated':
      return { kind: status.kind, message: status.message, trace: status.trace };
    default:
      return {
        kind: 'waiting',
        until: timers.reduce<bigint | undefined>(
          (earliest, { at }) => (earliest === undefined || at < earliest ? at : earliest),
          undefined,
        ),
        watching: watches.map(({ instance }) => instance),
      };
  }
}

/** Where each parked execution of the instance `committed`, a snapshot of `program`'s, waits. */
function waitingAt(
  program: WorldProgram,
  committed: Snapshot | undefined,
): readonly WaitingPoint[] {
  if (committed === undefined) {
    return [];
  }
  const { objects, live } = committed;
  const executions = new Map(
    objects.flatMap((object) => (object.kind === 'execution' ? [[object.id, object]] : [])),
  );
  return live.flatMap((id) => {
    const execution = executions.get(id);
    const at = execution?.parked === true ? parkedAt(program, execution) : undefined;
    return at === undefined ? [] : [{ waypoint: at.waypoint, location: at.location }];
  });
}

/** Where a frame parked at the `park` labeled `at` waits; undefined before it first parks. */
function parkedAt(
  program: WorldProgram,
  { function: index, parkedAt: at }: ParkedFrame,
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
    frame: parkedFrameOf(traced, { function: index, parkedAt: at }),
  };
}
