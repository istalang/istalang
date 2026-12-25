/**
 * Turns: work on one key runs one piece after another, in the order it was asked for, while work
 * on different keys runs side by side. A host takes turns over an instance's activations, since
 * the runtime doesn't check that only one runs (runtime/host/entries/activation.ts).
 *
 * A failed piece rejects for whoever asked for it and never holds up the next.
 */

export interface Turns {
  /** Runs `work` once the work asked for before it on `key` has ended; what it gives. */
  readonly take: <Result>(key: string, work: () => Promise<Result>) => Promise<Result>;
  /** Whether a piece runs or waits to. */
  readonly busy: () => boolean;
  /** Resolves once nothing runs or waits to. */
  readonly idle: () => Promise<void>;
}

export function turns(): Turns {
  const last = new Map<string, Promise<void>>();
  return {
    take: (key, work) => {
      const ran = (last.get(key) ?? Promise.resolve()).then(work);
      const done = ran.then(
        () => undefined,
        () => undefined,
      );
      last.set(key, done);
      done.then(() => last.get(key) === done && last.delete(key));
      return ran;
    },
    busy: () => last.size > 0,
    idle: async () => {
      while (last.size > 0) {
        // biome-ignore lint/performance/noAwaitInLoops: a piece of work may ask for another.
        await Promise.all(last.values());
      }
    },
  };
}
