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

import type { HostBinding } from '../binding.ts';
import type { HostExterns } from '../boundary/host-natives.ts';
import { DurableWorld } from '../durable-world.ts';
import type { WorldProgram } from '../instances/resident.ts';
import { LiveSeeds } from '../live-runs/live-seeds.ts';

/** A runtime's binding: a host binding but for the externs, which each host entry gives. */
export type RuntimeBinding = Omit<HostBinding, 'externs'>;

/** How one host entry's world differs from the runtime's binding. */
export interface Entry {
  readonly externs?: HostExterns | undefined;
  /** The one instance an activation runs (../durable-world.ts `WorldOptions.scope`). */
  readonly scope?: string;
  /** What it binds besides: an activation's own store, reports and budget (activation.ts). */
  readonly binding?: Partial<Pick<HostBinding, 'store' | 'reports' | 'budget'>>;
}

export class Hosting {
  readonly binding: RuntimeBinding;
  /** The program a snapshot names by its identity. */
  readonly bind: (hash: string) => WorldProgram;
  readonly #liveSeeds = new LiveSeeds();

  constructor(binding: RuntimeBinding, bind: (hash: string) => WorldProgram) {
    this.binding = binding;
    this.bind = bind;
  }

  /** The world of one host entry, bound as `entry` says. */
  world({ externs, scope, binding }: Entry = {}): DurableWorld {
    return new DurableWorld(
      { ...this.binding, ...binding, ...(externs === undefined ? {} : { externs }) },
      this.bind,
      { liveSeeds: this.#liveSeeds, ...(scope === undefined ? {} : { scope }) },
    );
  }
}
