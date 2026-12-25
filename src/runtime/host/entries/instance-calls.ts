/**
 * What a host asks of one instance (§17.1): retry or terminate it once it panicked, inspect it,
 * read its program. Retrying and terminating read the instance from the store into a world of the
 * call's own, which runs it alone (entry-worlds.ts); inspecting and reading its program read its
 * last commit only, running nothing; waking one is activating it (activation.ts).
 *
 * - Retrying or terminating says where the instance stands after (`Advanced`): waiting,
 *   finished with its outcome, panicked or terminated, with the instances it spawned and the log
 *   records its committed segments wrote, which go to that call rather than the host's reports.
 * - A retry runs the failed segment again from the instance as it stood before it, at the time it
 *   started (§12), the call that started it included: its spawn's, or a call into it.
 * - Terminating ends even an instance the running program can't stand for (instances/residents.ts).
 * - Inspecting reads its last commit only, as does asking which program committed it, which
 *   answers for an instance no deployed program can stand for too.
 * - Each call that runs code runs on a turn of its own (apart-calls.ts), so calls on one instance
 *   run one after another, and a refusal rejects.
 */

import type { Advanced, Inspection } from '../../instance-state.ts';
import { Refusal } from '../../refusal.ts';
import type { HostEntry } from '../binding.ts';
import type { DurableWorld } from '../durable-world.ts';
import { restart, terminate } from '../instances/recovery.ts';
import type { Resident } from '../instances/resident.ts';
import { type Residents, storedSnapshot, unknownInstance } from '../instances/residents.ts';
import type { PersistedStatus, Snapshot } from '../instances/snapshot/format.ts';
import { calledApart } from './apart-calls.ts';
import type { EntryWorlds } from './entry-worlds.ts';
import { type DeployedProgram, deployed } from './programs.ts';
import { advancedOf, committedInspection } from './standing.ts';

export interface InstanceCalls {
  readonly retry: (instance: string, entry?: HostEntry) => Promise<Advanced>;
  readonly terminate: (instance: string, entry?: HostEntry) => Promise<Advanced>;
  readonly inspect: (instance: string) => Inspection;
  readonly programOf: (instance: string) => DeployedProgram;
  /** The hash of the program that committed `instance` last, whether or not one deployed runs it. */
  readonly committedBy: (instance: string) => string;
}

/** The calls a host makes on the instances of `entryWorlds`'s runtime, each in a world of its own. */
export function instanceCalls(entryWorlds: EntryWorlds): InstanceCalls {
  const committed = (instance: string): Snapshot =>
    storedSnapshot(entryWorlds.binding.store, instance) ?? throwing(unknownInstance(instance));
  /** Advances the panicked instance `read` gives as `recover` does, in a world of the call's own. */
  const recovered =
    (
      read: (residents: Residents, instance: string) => Resident | undefined,
      recover: (world: DurableWorld, resident: Resident, status: Panicked) => void,
    ) =>
    (instance: string, entry: HostEntry = {}) =>
      calledApart(() => {
        const { world, logs } = entryWorlds.instanceWorld(instance, entry);
        const resident = read(world.residents, instance) ?? throwing(unknownInstance(instance));
        recover(world, resident, panicked(resident));
        world.drain();
        return advancedOf(world, resident, logs);
      });
  return {
    retry: recovered((residents, instance) => residents.held(instance), retried),
    terminate: recovered(
      (residents, instance) => residents.heldToEnd(instance),
      (world, resident, { message, trace }) =>
        terminate(resident, { message, trace }, world.recovery),
    ),
    inspect: (instance) => {
      const { program, snapshot } = entryWorlds.programs.read(committed(instance));
      return committedInspection(program, snapshot);
    },
    programOf: (instance) =>
      deployed(entryWorlds, entryWorlds.programs.runs(committed(instance).definition)),
    committedBy: (instance) => committed(instance).definition,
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
