/**
 * The calls of functions other instances hold that a run's futures follow (across.ts `HeldCall`), by
 * the future following each: its code coming to wait on one is heard here, whether it waits is told
 * to their holders as the run has run what it had ready, and a run read back in its stead takes
 * them over. Kept by the run, never in its snapshot: a run read back from the store in another world
 * follows nothing, as a host's call made by a runtime gone answers no one (host-answers.ts).
 */

import type { Value } from '../../../../definition/values/values.ts';
import { Future } from '../../objects/future.ts';
import type { RunObject } from '../../objects/run-object.ts';
import type { Run } from '../../run.ts';
import type { HeldCall } from './across.ts';

/** The held calls a run's futures follow, by the future following each (the banner). */
export class HeldCalls {
  readonly #following = new Map<Future, HeldCall>();
  /** Those its code came to wait on, whose holders it tells whether it waits. */
  readonly #watched = new Map<Future, HeldCall>();

  /** Has `future` follow `call`'s answer. */
  following(future: Future, call: HeldCall): void {
    this.#following.set(future, call);
    if (call.watched) {
      this.#watched.set(future, call);
    }
  }

  /**
   * Hears that something came to wait on `future`, `taken` asking whether that still takes what it
   * gives, if it follows a call (`HeldCall.cameToWait`).
   */
  cameToWait(future: Future, taken: Value | undefined): void {
    const call = this.#following.get(future);
    if (call !== undefined) {
      call.cameToWait(taken);
      this.#watched.set(future, call);
    }
  }

  /**
   * Tells each holder whether the run waits on what follows its answer, where that changed
   * (`HeldCall.tellWaits`), as the run has run what it had ready; forgets the calls done.
   */
  tellWaits(run: Run): void {
    for (const [future, call] of this.#watched) {
      if (call.done) {
        this.#watched.delete(future);
        this.#following.delete(future);
      } else {
        call.tellWaits(run, future);
      }
    }
  }

  /**
   * Hands each call followed here to `next`, a run of the same instance read back in this one's
   * stead, on the future it read back of the same id while that is pending; the call of a future it
   * didn't, which a discarded segment made, is let go of, as that segment's run again calls again.
   */
  succeededBy(next: Run, readBack: (id: number) => RunObject | undefined): void {
    for (const [future, call] of this.#following) {
      const kept = readBack(future.object);
      if (!(kept instanceof Future)) {
        call.release();
      } else if (!(kept.settled || call.done)) {
        call.followIn(next, kept);
      }
    }
    this.#following.clear();
    this.#watched.clear();
  }
}
