/**
 * The instances a world holds (§14, §17.1): each resident by its name, made new or read back from the
 * store as its last commit says, and the ends watched of instances spawned but not yet made.
 *
 * - **Reading back.** An instance the world doesn't hold is read from the store with the program
 *   that runs it (../programs/known-programs.ts); one the store lacks is none. One read in
 *   another program than committed it is written so at once where it runs here, so what completing
 *   it did is done once, whatever the host's snapshot budget (§14), which its next segment's commit
 *   is held to, and its log records leave with it, as a segment's do; one read only for its end is
 *   left as it was, its outcome completed at each read, which so logs nothing.
 * - **Read to be terminated** (`heldToEnd`), one the running program can't stand for is read for how
 *   it panicked alone, so nothing blocks ending it; what it held isn't known, so isn't disposed.
 * - **Scope.** A scoped world runs one instance and those it spawns there, and reads any other only
 *   for its end (../durable-world.ts); any other world runs every one it holds.
 * - **Spawned, not yet made.** A spawn makes its child only as its parent's segment commits (§14),
 *   so a watch of it meanwhile waits here and is handed to the child as it is made. A watch of an
 *   instance neither held, stored nor being spawned is refused: a program names one only by having
 *   spawned it, so the store lost it, and waiting would hang for good.
 */

import type { LogRecord } from '../../instance-state.ts';
import { Refusal } from '../../refusal.ts';
import type { InstanceEnd } from '../../run/instances/instances.ts';
import type { Run } from '../../run/run.ts';
import type { InstanceStore } from '../../store.ts';
import type { WorldProgram } from '../programs/program.ts';
import { Resident, type ResidentMade } from './resident.ts';
import { type Snapshot, snapshotFormat } from './snapshot/format.ts';

/** A snapshot in the terms of the program running its instance. */
interface ReadBack {
  readonly program: WorldProgram;
  readonly committed: Snapshot;
  /** The log records completing it wrote. */
  readonly logs: readonly LogRecord[];
}

/** What the residents need of their world. */
export interface ResidentSeams {
  readonly store: InstanceStore;
  /** The program running the instance a snapshot is of, and the snapshot in its terms. */
  readonly read: (snapshot: Snapshot) => ReadBack;
  /** The same of an instance read only for how it ended (../programs/known-programs.ts). */
  readonly readEnd: (snapshot: Snapshot) => ReadBack;
  /** Told of the log records an instance's completing wrote, once its snapshot is. */
  readonly logged: (logs: readonly LogRecord[]) => void;
  /** A fresh run of a resident, read back as it last committed if it did. */
  readonly committedRun: (resident: Resident) => Run;
  /** Told of each resident made that hasn't ended, which begins a life (live-runs/open-runtimes.ts). */
  readonly began: (resident: Resident) => void;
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
  runs({ name }: Pick<Resident, 'name'>): boolean {
    return this.#scope?.has(name) ?? true;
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

  /** The instance `name` as `held` gives it, or, untranslatable, holding nothing (the banner). */
  heldToEnd(name: string): Resident | undefined {
    try {
      return this.held(name);
    } catch (error) {
      const snapshot = this.stored(name);
      if (!(error instanceof Refusal && error.reason === 'untranslatable' && snapshot)) {
        throw error;
      }
      const { program, committed } = this.#seams.readEnd(snapshot);
      return this.made({ name, program, committed });
    }
  }

  /** The instance `name`, read from the store, or undefined when the store lacks it. */
  load(name: string): Resident | undefined {
    const snapshot = this.stored(name);
    return snapshot === undefined ? undefined : this.loaded(name, snapshot);
  }

  /** The snapshot the store keeps of `name`, if any. */
  stored(name: string): Snapshot | undefined {
    return storedSnapshot(this.#seams.store, name);
  }

  /** The instance `name`, resident again as `snapshot`, the store's of it, says. */
  loaded(name: string, snapshot: Snapshot): Resident {
    const runsHere = this.runs({ name });
    const { read, readEnd, store, logged } = this.#seams;
    const { program, committed, logs } = runsHere ? read(snapshot) : readEnd(snapshot);
    if (runsHere && committed !== snapshot) {
      store.writeSnapshots(new Map([[name, snapshotFormat.write(committed)]]));
      logged(logs);
    }
    return this.made({ name, program, committed });
  }

  /** A resident `made`, which begins a life if it runs; the watches of it a spawn left handed over. */
  made(made: ResidentMade): Resident {
    const resident = new Resident(made, this.#seams.committedRun);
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

/** The snapshot `store` keeps of the instance `name`, if any. */
export function storedSnapshot(store: InstanceStore, name: string): Snapshot | undefined {
  const text = store.readSnapshot(name);
  return text === undefined ? undefined : snapshotFormat.read(text);
}

/** The refusal of a call naming an instance the store holds none of. */
export function unknownInstance(name: string): Refusal {
  return new Refusal('unknownInstance', `The store holds no instance '${name}'.`);
}
