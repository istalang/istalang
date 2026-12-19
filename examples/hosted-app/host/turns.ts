/**
 * The host's activations, one at a time, host-wide (host.ts): an activation of a parent runs what it
 * spawns, so two never race over one instance, and nothing needs a lease per instance.
 */

/** A queue of turns: each runs once the ones before it are done; a failure is reported, never thrown. */
export function turns(failed: (instance: string, message: string) => void) {
  let tail: Promise<void> = Promise.resolve();
  return {
    take: (instance: string, work: () => Promise<void>): Promise<void> => {
      tail = tail.then(work).catch((error: unknown) => failed(instance, String(error)));
      return tail;
    },
    /** Resolves once no turn runs or waits. */
    idle: async (): Promise<void> => {
      let seen: Promise<void>;
      do {
        seen = tail;
        // biome-ignore lint/performance/noAwaitInLoops: a turn may queue another while it runs.
        await seen;
      } while (seen !== tail);
    },
  };
}
