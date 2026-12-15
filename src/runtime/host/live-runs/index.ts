/**
 * The live runs a host's starts are running (§17.3): the program each runs and its options. None is
 * ever persisted, so its name tells nothing of which start it is: its random source is told apart
 * from every other by the count of the runtime's starts before it (live-seeds.ts).
 */

import type { Run } from '../../run/run.ts';
import type { CallingProgram } from '../instances/resident.ts';

export class LiveRuns {
  readonly #running = new Map<Run, CallingProgram>();

  /** Has `run` run the program and options `start` says, until it ends. */
  began(run: Run, start: CallingProgram): void {
    this.#running.set(run, start);
  }

  /** Lets go of `run`, which ended. */
  ended(run: Run): void {
    this.#running.delete(run);
  }

  /** How `run` started, while it runs; undefined for any other run. */
  of(run: Run): CallingProgram | undefined {
    return this.#running.get(run);
  }

  /** The live runs running now, in the order they started. */
  get runs(): readonly Run[] {
    return [...this.#running.keys()];
  }
}
