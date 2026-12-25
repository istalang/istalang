/**
 * The live runs a host's starts are running (§17.3): the program each runs and its options. None is
 * ever persisted, so its name tells nothing of which start it is: its random source is told apart
 * from every other by the count of the runtime's starts before it (live-seeds.ts). A live run's
 * step is its stretch between two waits (§14, *Budgets*): its fuel is refilled as the world drives
 * it after it had nothing ready, never as a drive a host cut short goes on.
 */

import { releaseResources } from '../../run/holders/disposal.ts';
import type { Run } from '../../run/run.ts';
import type { CallingProgram } from '../instances/resident.ts';

export class LiveRuns {
  readonly #running = new Map<Run, CallingProgram>();

  /** Has `run` run the program and options `start` says, until it ends. */
  began(run: Run, start: CallingProgram): void {
    this.#running.set(run, start);
  }

  /** Lets go of `run`, which ended, releasing the host values a panic left it (§12). */
  ended(run: Run): void {
    try {
      releaseResources(run);
    } finally {
      this.#running.delete(run);
    }
  }

  /** How `run` started, while it runs; undefined for any other run. */
  of(run: Run): CallingProgram | undefined {
    return this.#running.get(run);
  }

  /** The live runs running now, in the order they started. */
  get runs(): readonly Run[] {
    return [...this.#running.keys()];
  }

  /**
   * Drives each run until it has nothing ready or `done` says the host's run is done; whether any ran
   * anything.
   */
  drive(done: () => boolean): boolean {
    let busy = false;
    for (const run of this.runs) {
      refilledAfterWaiting(run);
      busy = run.takeArrivals(done) || busy;
      busy = run.drain(done) || busy;
    }
    return busy;
  }

  /** Fires each run's timers due by `now`. */
  fireDue(now: bigint): void {
    for (const run of this.runs) {
      refilledAfterWaiting(run);
      run.fireDue(now);
    }
  }
}

/** Starts `run`'s next step where it waited, having nothing ready: its fuel whole again. */
function refilledAfterWaiting(run: Run): void {
  if (run.queue.empty) {
    run.fuel.refill();
  }
}
