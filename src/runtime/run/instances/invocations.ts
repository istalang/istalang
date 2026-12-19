/**
 * Calls into an instance (§17.1): each an invocation of a closure, answered with what its call gave or
 * how the instance ended first.
 *
 * - The **root** invocation is an instance's spawned call: its end is the instance's, which a
 *   snapshot keeps, so it never waits on the instance's end besides.
 * - Any other waits on the instance's end until its call returns, then stops waiting: a context's
 *   panic answers every call still running in it, and no call that already returned.
 * - **Holding.** A call's result is held by its invocation until answered: the root's answer lets
 *   go of it as the instance finishes; any other's is let go of here, once told, its answer having
 *   taken what it needs (a context's copies the value out, §17.1). Not in the answer itself, since an
 *   invocation outlives the run it started in when a segment runs again. A call still running as
 *   the instance ends is let go of then, so only what else holds it keeps it going.
 */

import type { InstanceReference } from '../../../definition/tables/instance-reference.ts';
import type { Value } from '../../../definition/values/values.ts';
import type { Lifetimes } from '../holders/lifetimes/index.ts';
import type { Future } from '../objects/future.ts';
import type { Run } from '../run.ts';
import type { Instance, InvocationEnd } from './instances.ts';

/**
 * An invocation's answer: told how the call into the instance ended. Its caller hears the
 * instance's panic (`hears`), but for the loop serving jobs, whose instance's panic stays the
 * host's to hear (§17.3), and the root's, whose end is the instance's own.
 */
export interface Invocation {
  readonly answer: (end: InvocationEnd) => void;
  readonly root: boolean;
  readonly hears: () => boolean;
  /**
   * Whether its caller's own code waits on its call's future now, which a take it gave decides by
   * (§15.4); always, without: a call from another instance's code following an answer
   * (held-calls/across.ts) waits only once that code waits on its follower.
   */
  readonly waited?: () => boolean;
  /**
   * Tells it the run read back from a snapshot that runs its call now, and the call's future there,
   * as the run attaches it: a held call's answer follows on in that run (held-calls/).
   */
  readonly readBack?: (run: Run, future: Future) => void;
  /** Tells it its instance committed while its call runs: what a run read back resumes it from. */
  readonly committed?: () => void;
  /** A host's call (§17.3), which outlives the runtime making it: what a snapshot keeps of it. */
  readonly host?: HostCallInto;
}

/**
 * What a snapshot keeps of a host's call into an instance, so whichever runtime holds the instance
 * as it ends reports its answer: the host's id of the call, and the codec writing its outcome.
 */
export interface HostCallInto {
  readonly call: string;
  readonly encoder: InstanceReference;
}

/** An invocation still running, by the future of the call it started, as a snapshot keeps it. */
export interface RunningInvocation {
  readonly future: Future;
  readonly invocation: Invocation;
}

export class Invocations {
  readonly #instance: Instance;
  readonly #lifetimes: Lifetimes;
  readonly #running = new Map<Future, Invocation>();

  constructor(instance: Instance, lifetimes: Lifetimes) {
    this.#instance = instance;
    this.#lifetimes = lifetimes;
  }

  /** Has `invocation` hear the instance's end until its call returns. */
  waitOnEnd(invocation: Invocation): void {
    const { endWatchers } = this.#instance;
    if (!(invocation.root || endWatchers.includes(invocation))) {
      endWatchers.push(invocation);
    }
  }

  /** Answers `invocation` as `future`, its call's, settles, or as the instance ends first. */
  attach(future: Future, invocation: Invocation): void {
    this.waitOnEnd(invocation);
    const returned = (value: Value) => {
      this.#running.delete(future);
      this.answer(invocation, value, future as unknown as Value);
    };
    if (future.settled) {
      returned(future.value);
    } else {
      this.#running.set(future, invocation);
      future.listeners.push(returned);
    }
  }

  /**
   * Tells `invocation` its call returned `value`, which `holder` holds, no longer waiting on the
   * instance's end; then lets go of `holder`, unless the root's answer finishes the instance with it.
   */
  answer(invocation: Invocation, value: Value, holder: Value = value): void {
    const { endWatchers } = this.#instance;
    const at = endWatchers.indexOf(invocation);
    if (at >= 0) {
      endWatchers.splice(at, 1);
    }
    invocation.answer({ kind: 'returned', value, holder });
    if (!invocation.root) {
      this.#lifetimes.letGo(holder);
    }
  }

  /**
   * Withdraws `invocation`, if it still runs: it stops waiting on the instance's end and its call
   * is let go of, stopping unless something else holds it, never answered. A job loop's calls are,
   * as their loop stops (runtime.ista `_serveInstance`).
   */
  withdraw(invocation: Invocation): void {
    for (const [future, running] of this.#running) {
      if (running === invocation) {
        this.#running.delete(future);
        const { endWatchers } = this.#instance;
        endWatchers.splice(endWatchers.indexOf(invocation), 1);
        this.#lifetimes.letGo(future as unknown as Value);
        return;
      }
    }
  }

  /** Whether an invocation's caller waits on `future` now, the future of the call it runs. */
  follows(future: Future): boolean {
    const invocation = this.#running.get(future);
    return invocation !== undefined && (invocation.waited?.() ?? true);
  }

  /**
   * Hands over the call of every invocation still running, as the instance ends, for the run to
   * let go of: the end answers each (`endWatchers`).
   */
  takeRunning(): readonly Value[] {
    const running = [...this.#running.keys()];
    this.#running.clear();
    return running as unknown as Value[];
  }

  persisted(): RunningInvocation[] {
    return [...this.#running].map(([future, invocation]) => ({ future, invocation }));
  }
}
