/**
 * The run's timers (`time.at`, §15.2): a future each, settling at an instant in milliseconds since the
 * Unix epoch. Timers due at one instant settle together; one nothing holds any more, such as a
 * `select` branch's that lost (§16), no longer keeps the run waiting: it never comes due, and its run
 * no longer keeps it, so a snapshot's timers, which say when to wake the instance, are only the ones
 * still waited on.
 */

import { holdersOf } from '../../../definition/values/builders.ts';
import type { Future } from '../objects/future.ts';

export interface Timer {
  readonly at: bigint;
  readonly future: Future;
}

export class Timers {
  #pending: Timer[] = [];

  add(timer: Timer): void {
    this.#pending.push(timer);
  }

  /** When the earliest timer still waited on comes due; undefined with none. */
  next(): bigint | undefined {
    let earliest: bigint | undefined;
    for (const { at } of this.#waitedOn()) {
      if (earliest === undefined || at < earliest) {
        earliest = at;
      }
    }
    return earliest;
  }

  /** Takes out the timers due at `at` that haven't settled; their futures. */
  takeDue(at: bigint): Future[] {
    const due = this.#pending.filter((timer) => timer.at === at && !timer.future.settled);
    this.#pending = this.#pending.filter((timer) => !due.includes(timer));
    return due.map(({ future }) => future);
  }

  /** The timers still waited on, which are all a snapshot keeps. */
  persisted(): readonly Timer[] {
    return this.#waitedOn();
  }

  restore(timers: readonly Timer[]): void {
    this.#pending = [...timers];
  }

  #waitedOn(): Timer[] {
    return this.#pending.filter(({ future }) => !future.settled && holdersOf(future) > 0);
  }
}
