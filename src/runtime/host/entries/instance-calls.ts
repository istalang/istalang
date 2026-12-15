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

import type { Advanced, Inspection } from '../../instance-state.ts';
import { Refusal } from '../../refusal.ts';
import type { HostExterns } from '../boundary/host-natives.ts';
import type { DurableWorld } from '../durable-world.ts';
import { restart, terminate } from '../instances/recovery.ts';
import type { Resident } from '../instances/resident.ts';
import { unknownInstance } from '../instances/residents.ts';
import type { PersistedStatus } from '../instances/snapshot/format.ts';
import { type Snapshot, snapshotFormat } from '../instances/snapshot/format.ts';
import { hostTurn } from './host-turns.ts';
import type { Hosting } from './hosting.ts';
import { type DeployedProgram, deployed } from './programs.ts';
import { advancedOf, committedInspection } from './standing.ts';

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
  const committed = (instance: string): Snapshot => {
    const text = hosting.binding.store.readSnapshot(instance);
    if (text === undefined) {
      throw unknownInstance(instance);
    }
    return snapshotFormat.read(text);
  };
  /** Advances the panicked `instance` as `recover` does, in a world of the call's own. */
  const recovered =
    (recover: (world: DurableWorld, resident: Resident, status: Panicked) => void) =>
    (instance: string, { externs }: HostEntry = {}) =>
      hostTurn(() => {
        const { world, logs } = hosting.instanceWorld(instance, { externs });
        const resident = world.residents.held(instance) ?? throwing(unknownInstance(instance));
        recover(world, resident, panicked(resident));
        world.drain();
        return advancedOf(world, instance, logs);
      });
  const programOf = (snapshot: Snapshot) => hosting.bind(snapshot.definition);
  return {
    retry: recovered(retried),
    terminate: recovered((world, resident, { message, trace }) =>
      terminate(resident, { message, trace }, world.recovery),
    ),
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

/** `refusal`, thrown where an expression stands. */
function throwing(refusal: Refusal): never {
  throw refusal;
}
