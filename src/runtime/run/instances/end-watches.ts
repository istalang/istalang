/**
 * Waits on other instances' ends (§17.1): a future settling with how the instance it watches ends,
 * which the world tells the run as a turn on that future (world.ts), so it lands in whichever run of
 * the instance goes on. A snapshot keeps each watch still pending; a run read back from it takes
 * them over, asking the world again only where no run it replaces asked already (durable-world.ts).
 */

import type { Value } from '../../../definition/values/values.ts';
import { Future } from '../objects/future.ts';
import { type InstanceEnd, instanceEnding } from './instances.ts';

/** A watch still pending, as a snapshot keeps it. */
export interface PendingWatch {
  readonly future: Future;
  readonly instance: string;
}

/** What watches need of their run. */
export interface EndWatchesSeams {
  /** Asks the world to tell the run how a watch's instance ends. */
  readonly ask: (watch: PendingWatch) => void;
  /** Settles a watch's future with a value from outside the run. */
  readonly settle: (future: Future, value: Value) => void;
  readonly newId: () => number;
}

export class EndWatches {
  readonly #pending = new Map<Future, string>();
  readonly #seams: EndWatchesSeams;

  constructor(seams: EndWatchesSeams) {
    this.#seams = seams;
  }

  /** A future settling with how the instance `name` ends (§17.1); a snapshot keeps the watch. */
  ended(name: string): Future {
    const future = new Future(this.#seams.newId());
    this.#pending.set(future, name);
    this.#seams.ask({ future, instance: name });
    return future;
  }

  /** Keeps `watches`, a snapshot's, pending without asking the world: `askAgain` asks. */
  restore(watches: readonly PendingWatch[]): void {
    for (const { future, instance } of watches) {
      this.#pending.set(future, instance);
    }
  }

  /** Asks the world again for every watch pending, as a run read back fresh does. */
  askAgain(): void {
    for (const [future, instance] of this.#pending) {
      this.#seams.ask({ future, instance });
    }
  }

  /** Settles `future`, a watch, with how the instance it watched ended. */
  told(future: Future, end: InstanceEnd): void {
    this.#pending.delete(future);
    this.#seams.settle(future, instanceEnding(end));
  }

  persisted(): PendingWatch[] {
    return [...this.#pending].map(([future, instance]) => ({ future, instance }));
  }
}
