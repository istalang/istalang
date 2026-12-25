/**
 * What arrives in a run from outside it (§17.1): a host filling its extern's future, another
 * instance's answer or end, an answer of a function another instance holds (world.ts,
 * held-calls/). Each arrives as a turn of its own, run between the run's steps, never inside
 * one; whatever waits for the next arrival wakes as one comes.
 *
 * - **On its object.** A turn concerns one object of the run it lands in. A run replaced by one read
 *   back from its snapshot (a segment run again, §14) hands on what arrived and all that arrives
 *   after, which acts there on the object of the same id, if the read-back made one: a turn on an
 *   object its discarded segment made goes with that segment, whose run again asks for its own,
 *   since that run may give the id to another object.
 * - **In order.** Every run's arrivals are numbered as they come, so a world runs its runs in the
 *   order their turns arrived.
 * - **Host fillings.** A host filling is pending until filled, failed or cancelled (its future
 *   disposed first, or its run ended for good). A value filled waits for its turn, and is cancelled
 *   likewise until then, since nothing in the run holds it: the host hears that it goes unused.
 *   The run waits on the host only while one is pending. A host misusing one (filling it twice, an `onCancel` of its throwing) panics the run however it stands, even in the
 *   step that finishes it: the first misuse is thrown before any turn is taken.
 */

import { copied } from '../../../definition/values/replacing.ts';
import { Panic } from '../../natives/panic.ts';
import type { HostFilling } from '../../natives/run-capabilities.ts';
import type { Future } from '../objects/future.ts';
import type { RunObject } from '../objects/run-object.ts';
import type { Run } from '../run.ts';

/** A turn arriving from outside a run: what it does, on which object, and where it came in order. */
export interface Arrival {
  /** The object, in the run it arrived at; undefined once it moved on, its id naming it there. */
  readonly object: RunObject | undefined;
  readonly id: number;
  readonly turn: (run: Run, object: RunObject) => void;
  readonly order: number;
}

export class Arrivals {
  /** How many turns arrived at any run, which orders arrivals across runs. */
  static #arrived = 0;
  readonly #turns: Arrival[] = [];
  #wake: (() => void) | undefined;
  /** How many host fillings are still pending. */
  #hostWork = 0;
  /** What cancels each filling whose value the run hasn't taken, pending or arrived. */
  readonly #fillings = new Set<() => void>();
  /** The arrivals of the run its instance goes on in, once a segment run again replaced this one. */
  #successor: Arrivals | undefined;
  /** The objects a snapshot read back made, by id, which a turn handed on acts on. */
  #restored: ReadonlyMap<number, RunObject> = new Map();
  /** The first misuse of a host filling, which panics the run. */
  #misuse: Panic | undefined;

  /** Readies `turn` on `object`, and wakes what waits for an arrival. */
  arrive<Target extends RunObject>(object: Target, turn: (run: Run, object: Target) => void): void {
    this.#queue({
      object,
      id: object.object,
      turn: turn as Arrival['turn'],
      order: Arrivals.#arrived,
    });
    Arrivals.#arrived += 1;
  }

  #queue(arrival: Arrival): void {
    const successor = this.#successor;
    if (successor !== undefined) {
      if (successor.#restored.has(arrival.id)) {
        successor.#queue({ ...arrival, object: undefined });
      }
      return;
    }
    this.#turns.push(arrival);
    this.#wakeWaiter();
  }

  /** Wakes what waits for the next arrival. */
  #wakeWaiter(): void {
    const wake = this.#wake;
    this.#wake = undefined;
    wake?.();
  }

  /**
   * Hands on to `next`, read back already, what arrived and hasn't run, and all that arrives from
   * now on, on the objects it read back.
   */
  succeededBy(next: Arrivals): void {
    this.#successor = next;
    for (const arrival of this.#turns.splice(0)) {
      this.#queue(arrival);
    }
  }

  /** Knows the objects a snapshot read back made, by id (host/instances/snapshot/restore.ts). */
  restoredObjects(objects: ReadonlyMap<number, RunObject>): void {
    this.#restored = objects;
  }

  /** The object of id `id` a snapshot read back made, if it made one. */
  readBack(id: number): RunObject | undefined {
    return this.#restored.get(id);
  }

  /**
   * The object `arrival` acts on: its own, or the one of its id a snapshot read back made; none
   * for an object the run made again, whose maker gives it its own.
   */
  objectOf(arrival: Arrival): RunObject | undefined {
    return arrival.object ?? this.readBack(arrival.id);
  }

  /** The turn that arrived first, taken out; a host's first misuse thrown before anything. */
  next(): Arrival | undefined {
    this.raiseMisuse();
    return this.#turns.shift();
  }

  get empty(): boolean {
    return this.#turns.length === 0;
  }

  /** Where the oldest turn waiting arrived among every run's; undefined with none waiting. */
  get first(): number | undefined {
    return this.#turns[0]?.order;
  }

  /** Settles once something arrives, at once if something has, a misuse included. */
  arrival(): Promise<void> {
    return this.#turns.length > 0 || this.#misuse !== undefined
      ? Promise.resolve()
      : new Promise((resolve) => {
          this.#wake = resolve;
        });
  }

  /** Throws the first misuse of a host filling, if one came. */
  raiseMisuse(): void {
    if (this.#misuse !== undefined) {
      throw this.#misuse;
    }
  }

  /** Whether a host still owes the run something it waits on. */
  get awaitsHost(): boolean {
    return this.#hostWork > 0;
  }

  /** Cancels every host filling whose value it hasn't taken, the run taking nothing more of its host. */
  cancelFillings(): void {
    for (const cancel of [...this.#fillings]) {
      cancel();
    }
  }

  /**
   * How a host fills `future`, an extern's pending future of the run `owner` arriving there, the
   * extern called where `site` was made: each fill a turn settling it, in whichever run of the
   * instance it lands in, with a copy of its value.
   */
  filling(owner: Run, future: Future, site: Error): HostFilling {
    let state: 'pending' | 'resolved' | 'cancelled' = 'pending';
    const cancels: (() => void)[] = [];
    this.#hostWork += 1;
    const misused = (panic: Panic) => {
      this.#misuse ??= traced(panic, site);
      this.#wakeWaiter();
    };
    const cancelling = (callback: () => void) => {
      try {
        callback();
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        misused(new Panic(`A host's onCancel threw: ${why}`, { cause: error }));
      }
    };
    /** Whether a value arrived that the run hasn't taken: until it does, nothing in the run holds it. */
    let isArriving = false;
    const cancel = () => {
      if (state === 'pending' || isArriving) {
        this.#hostWork -= state === 'pending' ? 1 : 0;
        state = 'cancelled';
        this.#fillings.delete(cancel);
        for (const callback of cancels.splice(0)) {
          cancelling(callback);
        }
      }
    };
    this.#fillings.add(cancel);
    future.cancels.push(cancel);
    const settle = (turn: (run: Run, filled: Future) => void) => {
      state = 'resolved';
      this.arrive(future, (run, filled) => {
        isArriving = false;
        this.#fillings.delete(cancel);
        this.#hostWork -= run === owner ? 1 : 0;
        turn(run, filled);
      });
    };
    return {
      fill: (value) => {
        if (state !== 'pending') {
          return false;
        }
        isArriving = true;
        settle((run, filled) => {
          if (state !== 'cancelled') {
            run.settleArrived(filled, copied(value));
          }
        });
        return true;
      },
      fail: (panic) => {
        if (state === 'pending') {
          settle(() => {
            throw traced(panic, site);
          });
        }
      },
      misused,
      onCancel: (callback) => {
        if (state === 'cancelled') {
          cancelling(callback);
        } else {
          cancels.push(callback);
        }
      },
      state: () => state,
    };
  }
}

/** `panic` with the trace of where the extern was called, `site`. */
const traced = (panic: Panic, site: Error) => new Panic(panic.message, { cause: site });
