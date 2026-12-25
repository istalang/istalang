/**
 * Driving a host's world until what its driver waits for is done (§14, §15.2), the one loop every
 * driver runs: a host's start (entries/programs.ts) and a test's world (testing/test-world.ts).
 *
 * - What is ready runs first; then whatever else the driver makes progress with (`progressed`, a
 *   test's waits on its instances); then, while the host can still answer, whichever comes first of
 *   its answer and the next timer, else the clock moves to the next timer, and what is due fires.
 *   A timer the host's answer beat is called off, so it holds no process open.
 * - It stops once nothing is left that could wake the world, or once its next timer falls past the
 *   driver's `deadline`. A driver that `waitsForHost` waits for the host's answers past its deadline
 *   until none is pending: an activation's, whose jobs await the host (entries/activation.ts). A
 *   `signal` aborts any wait.
 */

import type { DurableWorld } from './durable-world.ts';

/** What a driver adds to the loop: progress of its own, and when it stops waiting on the clock. */
export interface Driving {
  /** Makes what progress the driver can besides the world's; whether it made any. */
  readonly progressed?: () => boolean;
  /** When the world must be done, in milliseconds since the Unix epoch. */
  readonly deadline?: bigint | undefined;
  /** Whether it waits for the host's answers past the deadline, until none is pending. */
  readonly waitsForHost?: boolean;
  /** What aborts its waits. */
  readonly signal?: AbortSignal | undefined;
}

/**
 * Why driving stopped: done, nothing left to wake the world, its next timer past the deadline, or
 * its signal aborted.
 */
export type Driven = 'done' | 'idle' | 'pastDeadline' | 'aborted';

/** Drives `world` until `done`, or until it can't be done as `driving` says. */
export async function runUntil(
  world: DurableWorld,
  done: () => boolean,
  { progressed = () => false, deadline, waitsForHost = false, signal }: Driving = {},
): Promise<Driven> {
  for (;;) {
    world.drain(done);
    if (done()) {
      return 'done';
    }
    if (!progressed()) {
      // biome-ignore lint/performance/noAwaitInLoops: each turn waits on what the last one left.
      const stopped = await waited(world, { deadline, waitsForHost, signal });
      if (stopped !== undefined) {
        return stopped;
      }
      world.fireDue(world.binding.clock.now(), done);
    }
  }
}

/**
 * Waits for what can wake `world` next: the host's answer or the next timer, whichever comes first,
 * while the host can still answer, else the next timer; why driving stops, if nothing can.
 */
async function waited(
  world: DurableWorld,
  { deadline, waitsForHost, signal }: Omit<Driving, 'progressed'>,
): Promise<Driven | undefined> {
  const { clock } = world.binding;
  const timer = world.nextTimer();
  const past = deadline !== undefined && timer !== undefined && timer > deadline;
  if (isAborted(signal)) {
    return 'aborted';
  }
  if (past && !(waitsForHost === true && world.awaitsHost)) {
    return 'pastDeadline';
  }
  const due = past ? undefined : timer;
  if (world.awaitsHost) {
    // Whichever wins, or fails, the wait on the clock is over: left standing, a far timer would keep its
    // process alive until it fires, long after the answer ended the run (clock.ts).
    const raced = new AbortController();
    try {
      await Promise.race([
        world.arrival(),
        ...(due === undefined ? [] : [clock.until(due, raced.signal)]),
        ...(signal === undefined ? [] : [aborting(signal)]),
      ]);
    } finally {
      raced.abort();
    }
  } else if (due === undefined) {
    return 'idle';
  } else {
    await clock.until(due);
  }
  return isAborted(signal) ? 'aborted' : undefined;
}

/** Whether `signal`, if any, has aborted: read anew each time, as it may abort while waiting. */
function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

/** A promise settling as `signal` aborts. */
function aborting(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
}
