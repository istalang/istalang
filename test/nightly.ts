/**
 * Whether this run is a night's (`npm run test:nightly`), which spends what a day's saves: every
 * random case of a property (test/random-runs.ts), and the tests needing a server of their own
 * (`*.nightly.test.ts`, vitest.config.ts), in a run of a longer limit (test/timeouts.ts).
 */

import process from 'node:process';

/** One in how many of a property's random cases a day's run draws. */
export const dailyOneIn = 5;

export const isNightly = process.env.ISTA_NIGHTLY === '1';
