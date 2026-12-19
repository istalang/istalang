/**
 * Work run one piece at a time, in order: an executor's activations, a browser's posts. A failure is
 * reported and the next piece runs still; whether any is left to run is observable (`Busy`), which
 * is how the tests wait until nothing is.
 */

/** A sequence whose failures `failed` hears. */
export function inSequence(failed: (name: string, error: unknown) => void) {
  let last = Promise.resolve();
  let waiting = 0;
  return {
    run: (name: string, work: () => Promise<void>): Promise<void> => {
      waiting += 1;
      last = last
        .then(work)
        .catch((error: unknown) => failed(name, error))
        .finally(() => {
          waiting -= 1;
        });
      return last;
    },
    /** Whether a piece runs or waits to. */
    busy: () => waiting > 0,
    /** Resolves once nothing runs or waits to. */
    idle: async (): Promise<void> => {
      for (let seen = last; ; seen = last) {
        // biome-ignore lint/performance/noAwaitInLoops: a piece of work may queue another.
        await seen;
        if (seen === last) {
          return;
        }
      }
    },
  };
}

/** What may have work left: an executor, a sequence, a side of the host. */
export interface Busy {
  /** Resolves once nothing runs or waits to. */
  readonly idle: () => Promise<void>;
  /** Whether something runs or waits to. */
  readonly busy: () => boolean;
}
