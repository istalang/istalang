/**
 * Runs a share of each property's random cases by day, and all of them by night (test/nightly.ts):
 * random programs are the largest part of quick's time, and each day's runs draw new ones.
 *
 * A test states its property's whole `numRuns`; the share is taken here, once, by what `fast-check`
 * resolves to in a test. Rejected: a helper around each `numRuns`, which a new test forgets and
 * which misses the properties giving none; `configureGlobal`, which a property's own `numRuns`
 * overrides.
 */

import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vitest/config';
import { isNightly } from './nightly.ts';

/** One in how many of a property's cases a day's run draws. */
const dailyOneIn = 5;

/** How many of a property's `whole` runs this run makes, one at least. */
export function runsOf(whole: number, nightly = isNightly): number {
  return nightly ? whole : Math.ceil(whole / dailyOneIn);
}

/** Gives a test importing `fast-check` the one drawing its share (fast-check.ts). */
export function randomRunsPlugin(): Plugin {
  // Found here, not as the module loads: a test in a browser's environment loads it by no file URL.
  const sharedFastCheck = fileURLToPath(new URL('fast-check.ts', import.meta.url));
  return {
    name: 'random-runs',
    enforce: 'pre',
    resolveId: (source, importer) =>
      source === 'fast-check' && importer !== sharedFastCheck ? sharedFastCheck : null,
  };
}
