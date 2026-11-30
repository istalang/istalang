/**
 * Collecting JavaScript's garbage from a test, to see what a `FinalizationRegistry` is told.
 *
 * One collection is a sample, not a proof: something may still hold a value for a moment, such as
 * an optimizing compile in flight, so a test collects until what it waits for happens, a bounded
 * number of times, as Node's own tests do. A leak still fails: nothing it holds is ever let go.
 */

import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

setFlagsFromString('--expose_gc');
/** A full collection of JavaScript's heap, which runs what a `FinalizationRegistry` was told. */
const collectGarbage = runInNewContext('gc') as () => void;

/** Collects JavaScript's garbage, up to `times` times, while `going` says so. */
export async function collectWhile(going: () => boolean, times: number): Promise<void> {
  for (let attempt = 0; going() && attempt < times; attempt += 1) {
    collectGarbage();
    // biome-ignore lint/performance/noAwaitInLoops: each collection waits for the registry's callbacks.
    await new Promise((resolve) => setImmediate(resolve));
  }
}
