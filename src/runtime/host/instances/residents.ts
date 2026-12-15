/**
 * The instances a world holds (§14, §17.1): each resident by its name, made new or read back from the
 * store as its last commit says, and the ends watched of instances spawned but not yet made.
 *
 * - **Reading back.** An instance the world doesn't hold is read from the store with the program
 *   its snapshot names; one the store lacks is none.
 * - **Scope.** A scoped world runs one instance and those it spawns there, and reads any other only
 *   for its end (../durable-world.ts); any other world runs every one it holds.
 * - **Spawned, not yet made.** A spawn makes its child only as its parent's segment commits (§14),
 *   so a watch of it meanwhile waits here and is handed to the child as it is made. A watch of an
 *   instance neither held, stored nor being spawned is refused: a program names one only by having
 *   spawned it, so the store lost it, and waiting would hang for good.
 */

import { Refusal } from '../../refusal.ts';
import type { InstanceEnd } from '../../run/instances/instances.ts';
import type { HostCallInto, Invocation } from '../../run/instances/invocations.ts';
import type { Run } from '../../run/run.ts';
import type { InstanceStore } from '../../store.ts';
import { Resident, type ResidentMade, type WorldProgram } from './resident.ts';
import { type Snapshot, snapshotFormat } from './snapshot/format.ts';
import { restore } from './snapshot/restore.ts';

/** What the residents need of their world. */
export interface ResidentSeams {
  readonly store: InstanceStore;
  /** The program bound to a Definition's hash. */
  readonly bind: (hash: string) => WorldProgram;
  /** A fresh run of a resident. */
  readonly runOf: (resident: Resident) => Run;
  /** Told of each resident made that hasn't ended, which begins a life (live-runs/open-runtimes.ts). */
  readonly began: (resident: Resident) => void;
  /** The invocation of a host's call into a resident read back, answering it (host-answers.ts). */
  readonly hostInvocation: (resident: Resident, host: HostCallInto) => Invocation;
}

export class Residents {
  readonly #byName = new Map<string, Resident>();
  readonly #seams: ResidentSeams;
  /** What waits on the end of an instance spawned but not yet made, its parent's segment uncommitted. */
  readonly #awaitingSpawn = new Map<string, ((end: InstanceEnd) => void)[]>();
  /** The names of the instances the world runs, when scoped; it runs every one otherwise. */
  readonly #scope: Set<string> | undefined;

  constructor(seams: ResidentSeams, scope?: string) {
    this.#seams = seams;
    this.#scope = scope === undefined ? undefined : new Set([scope]);
  }

  /** Whether the world is scoped to one instance. */
  get scoped(): boolean {
    return this.#scope !== undefined;
  }

  /** Whether `resident` runs here, rather than being read only for its end. */
  runs(resident: Resident): boolean {
    return this.#scope?.has(resident.name) ?? true;
  }

  /** The residents that run here, in the order they were made. */
  running(): Resident[] {
    return [...this.#byName.values()].filter((resident) => this.runs(resident));
  }

  /** The instance `name`, spawned here, runs here too. */
  adopt(name: string): void {
    this.#scope?.add(name);
  }

  get(name: string): Resident | undefined {
    return this.#byName.get(name);
  }

  has(name: string): boolean {
    return this.#byName.has(name);
  }

  values(): MapIterator<Resident> {
    return this.#byName.values();
  }

  /** The instance `name`, held or read from the store; undefined when the store lacks it. */
  held(name: string): Resident | undefined {
    return this.#byName.get(name) ?? this.load(name);
  }

  /** The instance `name`, read from the store, or undefined when the store lacks it. */
  load(name: string): Resident | undefined {
    const snapshot = this.stored(name);
    return snapshot === undefined ? undefined : this.loaded(name, snapshot);
  }

  /** The snapshot the store keeps of `name`, if any. */
  stored(name: string): Snapshot | undefined {
    const text = this.#seams.store.readSnapshot(name);
    return text === undefined ? undefined : snapshotFormat.read(text);
  }

  /**
   * The instance `name`, resident again as `snapshot`, the store's of it, says: the host's calls
   * still running in it answered as any it makes is.
   */
  loaded(name: string, snapshot: Snapshot): Resident {
    const program = this.#seams.bind(snapshot.definition);
    const resident = this.made({ name, program, committed: snapshot });
    const hosts = snapshot.invocations.flatMap(({ future, host }) =>
      host === undefined ? [] : [[future, this.#seams.hostInvocation(resident, host)] as const],
    );
    // Kept as the calls its last commit was answering, which a segment run again reads back too.
    resident.answers = new Map(hosts);
    restore(resident.run, snapshot, resident.answers);
    return resident;
  }

  /** A resident `made`, which begins a life if it runs; the watches of it a spawn left handed over. */
  made(made: ResidentMade): Resident {
    const resident = new Resident(made, this.#seams.runOf);
    this.#byName.set(made.name, resident);
    resident.endWatchers.push(...(this.#awaitingSpawn.get(made.name) ?? []));
    this.#awaitingSpawn.delete(made.name);
    if (!resident.ended && this.runs(resident)) {
      this.#seams.began(resident);
    }
    return resident;
  }

  /** The instance `name` is spawned, made as its parent's segment commits. */
  spawning(name: string): void {
    this.#awaitingSpawn.set(name, this.#awaitingSpawn.get(name) ?? []);
  }

  /**
   * Has `told` told of the end of the instance `name`: at once if it ended, else as it ends, the
   * instance read from the store if need be, or made as its spawn commits; refused for one
   * neither held, stored nor being spawned.
   */
  watch(name: string, told: (end: InstanceEnd) => void): void {
    const watched = this.held(name);
    const ended = watched?.end;
    if (ended !== undefined) {
      told(ended);
    } else if (watched === undefined) {
      const awaiting = this.#awaitingSpawn.get(name);
      if (awaiting === undefined) {
        throw unknownInstance(name);
      }
      awaiting.push(told);
    } else {
      watched.endWatchers.push(told);
    }
  }
}

/** The refusal of a call naming an instance the store holds none of. */
export function unknownInstance(name: string): Refusal {
  return new Refusal('unknownInstance', `The store holds no instance '${name}'.`);
}
