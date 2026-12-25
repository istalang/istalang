/**
 * What a runtime's worlds share (§17.3): its binding but for the externs, the programs it binds by
 * their identity, and the count of its live starts.
 *
 * - **A world per host entry.** Each call a host makes that runs code (a start, an activation, a
 *   retry or termination) runs in a world of its own over the shared store, bound to what that call
 *   gives (`HostEntry`): its externs, so a host binds each program's where it runs it, two releases
 *   of one app side by side included (§17.2), and its budget, over the runtime's field by field.
 *   Nothing of one call's world outlives it but what it committed. Which entry runs an instance
 *   when is the host's to serialize (an activation's lease).
 * - **Live seeds** are counted across every world (live-runs/live-seeds.ts), so two starts under
 *   one name draw apart whichever worlds run them.
 */

import type { LogRecord } from '../../instance-state.ts';
import { Refusal } from '../../refusal.ts';
import type { Budget, HostBinding, HostEntry } from '../binding.ts';
import { DurableWorld } from '../durable-world.ts';
import { LiveSeeds } from '../live-runs/live-seeds.ts';
import type { KnownPrograms } from '../programs/known-programs.ts';
import type { WorldProgram } from '../programs/program.ts';

/**
 * How a world differs from the runtime's binding beyond its entry's: the one instance it runs, with
 * what it spawns there (../durable-world.ts `WorldOptions.scope`), and what it binds instead of the
 * runtime's, an activation's own store and clock, an instance call's reports.
 */
interface WorldScope {
  /** The program the host runs, where it names one (../durable-world.ts `WorldOptions.running`). */
  readonly running?: WorldProgram | undefined;
  readonly scope?: string;
  readonly binding?: Partial<Pick<HostBinding, 'store' | 'clock' | 'reports'>>;
}

/** The world of a host call running one instance, and the log records it committed. */
export interface InstanceWorld {
  readonly world: DurableWorld;
  readonly logs: readonly LogRecord[];
}

export class EntryWorlds {
  readonly binding: HostBinding;
  readonly programs: KnownPrograms;
  readonly #liveSeeds = new LiveSeeds();

  constructor(binding: HostBinding, programs: KnownPrograms) {
    this.binding = { ...binding, budget: mergedBudget(binding.budget) };
    this.programs = programs;
  }

  /** The world of one host entry, bound as `entry` and `scope` say. */
  world(
    { externs, budget }: HostEntry = {},
    { scope, binding, running }: WorldScope = {},
  ): DurableWorld {
    const bound = {
      ...this.binding,
      ...binding,
      budget: mergedBudget(this.binding.budget, budget),
    };
    return new DurableWorld(bound, this.programs, {
      running,
      liveSeeds: this.#liveSeeds,
      externs,
      ...(scope === undefined ? {} : { scope }),
    });
  }

  /**
   * The world of a host call running the instance `instance` alone, with what it spawns there (an
   * activation, a retry, a termination), bound to `binding` instead of the runtime's, `running` the
   * program the host runs there, if it names one: the log
   * records it commits are the call's result, never the host's reports, as is how it panicked
   * (standing.ts `advancedOf`).
   */
  instanceWorld(
    instance: string,
    entry: HostEntry,
    binding: Partial<Pick<HostBinding, 'store' | 'clock'>> = {},
    running?: WorldProgram,
  ): InstanceWorld {
    const logs: LogRecord[] = [];
    const reports = { logs: (records: readonly LogRecord[]) => logs.push(...records), panicked };
    const world = this.world(entry, {
      scope: instance,
      running,
      binding: { ...binding, reports },
    });
    return { world, logs };
  }
}

/** A panic no call hears is the instance's state, which the call's result says. */
const panicked = (): void => undefined;

/** `budgets` merged field by field, a later one's field winning; refused unless each is valid. */
function mergedBudget(...budgets: readonly (Budget | undefined)[]): Budget {
  const merged: Budget = Object.assign({}, ...budgets);
  for (const [field, value] of Object.entries(merged)) {
    if (!(Number.isSafeInteger(value) && (value as number) >= 0)) {
      throw new Refusal(
        'unfitBudget',
        `A budget's ${field} must be a non-negative integer; it is ${String(value)}.`,
      );
    }
  }
  return merged;
}
