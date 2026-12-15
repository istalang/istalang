/**
 * What a runtime's worlds share (§17.3): its binding but for the externs, the programs it binds by
 * their identity, and the count of its live starts.
 *
 * - **A world per host entry.** Each call a host makes that runs code (a start, an activation, a
 *   retry or termination) runs in a world of its own over the shared store, bound to the externs
 *   that call gives: so a host binds each program's externs where it runs it, two releases of one
 *   app side by side included (§17.2), and nothing of one call's world outlives it but what it
 *   committed. Which entry runs an instance when is the host's to serialize (an activation's lease).
 * - **Live seeds** are counted across every world (live-runs/live-seeds.ts), so two starts under
 *   one name draw apart whichever worlds run them.
 */

import type { LogRecord } from '../../instance-state.ts';
import type { HostBinding } from '../binding.ts';
import type { HostExterns } from '../boundary/host-natives.ts';
import { DurableWorld } from '../durable-world.ts';
import type { WorldProgram } from '../instances/resident.ts';
import { LiveSeeds } from '../live-runs/live-seeds.ts';

/** How one host entry's world differs from the runtime's binding. */
export interface Entry {
  readonly externs?: HostExterns | undefined;
  /** The one instance it runs, with what it spawns there (../durable-world.ts `WorldOptions.scope`). */
  readonly scope?: string;
  /** What it binds instead of the runtime's: an activation's own store, budget and clock. */
  readonly binding?: Partial<Pick<HostBinding, 'store' | 'budget' | 'clock'>>;
}

/** The world of a host call running one instance, and the log records it committed. */
export interface InstanceWorld {
  readonly world: DurableWorld;
  readonly logs: readonly LogRecord[];
}

export class Hosting {
  readonly binding: HostBinding;
  /** The program a snapshot names by its identity. */
  readonly bind: (hash: string) => WorldProgram;
  readonly #liveSeeds = new LiveSeeds();

  constructor(binding: HostBinding, bind: (hash: string) => WorldProgram) {
    this.binding = binding;
    this.bind = bind;
  }

  /** The world of one host entry, bound as `entry` says. */
  world({ externs, scope, binding }: Entry = {}, reports = this.binding.reports): DurableWorld {
    const bound = { ...this.binding, ...binding, ...(reports === undefined ? {} : { reports }) };
    return new DurableWorld(bound, this.bind, {
      liveSeeds: this.#liveSeeds,
      externs,
      ...(scope === undefined ? {} : { scope }),
    });
  }

  /**
   * The world of a host call running the instance `instance` alone, with what it spawns there (an
   * activation, a retry, a termination): the log records it commits are the call's result, never
   * the host's reports, as is how it panicked (../entries/standing.ts `advancedOf`).
   */
  instanceWorld(instance: string, entry: Omit<Entry, 'scope'> = {}): InstanceWorld {
    const logs: LogRecord[] = [];
    const reports = { logs: (records: readonly LogRecord[]) => logs.push(...records), panicked };
    return { world: this.world({ ...entry, scope: instance }, reports), logs };
  }
}

/** A panic no call hears is the instance's state, which the call's result says. */
const panicked = (): void => undefined;
