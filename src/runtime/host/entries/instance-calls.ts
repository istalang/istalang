/**
 * What a host asks of one instance (§17.1): retry or terminate it once it panicked, inspect it, read
 * its program. Retrying and terminating read the instance from the store into a world of the
 * call's own, which runs it alone (hosting.ts); inspecting and reading its program read its last
 * commit only, running nothing; waking one is activating it (activation.ts).
 *
 * - Retrying or terminating says where the instance stands after (`Advanced`): waiting,
 *   finished with its outcome, panicked or terminated, with the instances it spawned and the log
 *   records its committed segments wrote, which go to that call rather than the host's reports.
 * - A retry runs the failed segment again from the instance as it stood before it, at the time it
 *   started (§12), the call that started it included: its spawn's, or a call into it.
 * - Inspecting reads its last commit only.
 * - Each call that runs code runs on a turn of its own (host-turns.ts), so calls on one instance
 *   run one after another, and a refusal rejects.
 */

import type { Advanced, Inspection, LogRecord } from '../../instance-state.ts';
import { Refusal } from '../../refusal.ts';
import type { HostExterns } from '../boundary/host-natives.ts';
import type { DurableWorld } from '../durable-world.ts';
import { restart, terminate } from '../instances/recovery.ts';
import type { Resident } from '../instances/resident.ts';
import type { PersistedStatus } from '../instances/snapshot/format.ts';
import { type Snapshot, snapshotFormat } from '../instances/snapshot/format.ts';
import { hostTurn } from './host-turns.ts';
import type { Hosting } from './hosting.ts';
import { type DeployedProgram, deployed } from './programs.ts';
import { committedInspection, stateOf } from './standing.ts';

export interface InstanceCalls {
  readonly retry: (instance: string, entry?: HostEntry) => Promise<Advanced>;
  readonly terminate: (instance: string, entry?: HostEntry) => Promise<Advanced>;
  readonly inspect: (instance: string) => Inspection;
  readonly programOf: (instance: string) => DeployedProgram;
}

/** What a host binds a call running an instance's code to: its externs. */
interface HostEntry {
  readonly externs?: HostExterns;
}

/** The calls a host makes on the instances of `hosting`'s runtime, each in a world of its own. */
export function instanceCalls(hosting: Hosting): InstanceCalls {
  const residentIn = (world: DurableWorld, instance: string): Resident => {
    const resident = world.residents.held(instance);
    if (resident === undefined) {
      throw new Refusal('unknownInstance', `The store holds no instance '${instance}'.`);
    }
    return resident;
  };
  const committed = (instance: string): Snapshot => {
    const text = hosting.binding.store.readSnapshot(instance);
    if (text === undefined) {
      throw new Refusal('unknownInstance', `The store holds no instance '${instance}'.`);
    }
    return snapshotFormat.read(text);
  };
  const programOf = (snapshot: Snapshot) => hosting.bind(snapshot.definition);
  return {
    retry: (instance, { externs } = {}) =>
      hostTurn(() => {
        const world = hosting.world({ externs, scope: instance });
        const resident = residentIn(world, instance);
        const status = panicked(resident);
        return advanced(world, resident, () => retried(world, resident, status));
      }),
    terminate: (instance, { externs } = {}) =>
      hostTurn(() => {
        const world = hosting.world({ externs, scope: instance });
        const resident = residentIn(world, instance);
        const { message, trace } = panicked(resident);
        return advanced(world, resident, () =>
          terminate(resident, { message, trace }, world.recovery),
        );
      }),
    inspect: (instance) => {
      const snapshot = committed(instance);
      return committedInspection(programOf(snapshot), snapshot);
    },
    programOf: (instance) => deployed(hosting, programOf(committed(instance))),
  };
}

type Panicked = Extract<PersistedStatus, { kind: 'panicked' }>;

function panicked(resident: Resident): Panicked {
  if (resident.status.kind !== 'panicked') {
    throw new Refusal('notPanicked', `'${resident.name}' hasn't panicked.`);
  }
  return resident.status;
}

/** Runs `resident`'s failed segment again, from where it stood before it (§12). */
function retried(world: DurableWorld, resident: Resident, status: Panicked): void {
  restart(resident, world.recovery);
  const { replay } = status;
  if (replay !== undefined) {
    resident.feed(resident.replayed(replay), status.segmentStartedAt, replay);
  }
  resident.wake(status.segmentStartedAt);
}

/** Advances `resident` as `advance` does, its log records and spawns its host's to read. */
function advanced(world: DurableWorld, resident: Resident, advance: () => void): Advanced {
  const logs: LogRecord[] = [];
  resident.heardBy = (records) => logs.push(...records);
  resident.spawned = [];
  try {
    advance();
    world.drain();
  } finally {
    resident.heardBy = undefined;
  }
  return { state: stateOf(resident), spawned: resident.spawned.splice(0), logs };
}
