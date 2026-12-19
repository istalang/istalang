/**
 * One run at a time over a runtime: an activation's externs record into state its end reads, so two
 * activations interleaving would mix what each recorded. The server runs every call through one; a
 * tab runs every feed to its copies through one, so a push fed while an edit's feed awaits waits
 * its turn instead of interleaving.
 */

/** Runs each function it is given once the one before has settled, failed or not. */
export function serially(): <T>(run: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (run) => {
    const next = last.then(run, run);
    last = next.catch(() => undefined);
    return next;
  };
}
