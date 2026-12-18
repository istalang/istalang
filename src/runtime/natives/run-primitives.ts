/**
 * The run's own primitives as natives reach them (ir-first design, decision 6): what the prelude's
 * futures, resolvers and waits, written in Istalang, stand on, given to its natives as one
 * capability (`WithRun`), which every backend implements (run/run-primitives.ts). A file of its
 * own beside run-capabilities.ts, the other capabilities', since with these that one would pass ten
 * exports (tsm.json, cohesion).
 */

import type { Value } from '../../definition/values/values.ts';

/** The run's own primitives; a future and a call are given and taken as their handles. */
export interface RunPrimitives {
  readonly settled: (future: Value) => boolean;
  readonly valueOf: (future: Value) => Value;
  /** The prelude's record of what waits on `future`, once something came to; none before. */
  readonly waitersOf: (future: Value) => Value | undefined;
  /**
   * Whether the run itself waits on `future` (an invocation it answers): a context's call, or a
   * caller following what a function another instance holds answers while its code waits on that.
   */
  readonly followed: (future: Value) => boolean;
  /**
   * Hears that something of the run came to wait on `future`, `taken` asking whether that still
   * takes what it gives (prelude `_cameToWait`).
   */
  readonly cameToWait: (future: Value, taken: Value) => void;
  readonly wait: (future: Value, waiting: Waiting) => void;
  /** Settles each of `futures` with `value`, together. */
  readonly settleAll: (futures: readonly Value[], value: Value) => void;
  readonly pendingFuture: () => Value;
  readonly settle: (future: Value, value: Value) => void;
  readonly later: (callback: Value) => void;
  readonly unpark: (call: Value, position: Value) => void;
  readonly awaiting: (call: Value, holding: Value) => void;
  readonly waitEnded: (call: Value) => void;
  readonly stayRunning: (call: Value) => void;
}

/**
 * What waits on a pending future (prelude.ista `_Waiters`), with the closures the run calls as it
 * settles, with its value, or as it is disposed first.
 */
export interface Waiting {
  readonly waiters: Value;
  readonly arrived: Value;
  readonly disposed: Value;
  /** What runs as something of the run comes to wait on the future (`_whenAwaited`). */
  readonly awaited: Value;
}

export interface WithRun {
  readonly run: RunPrimitives;
}
