/**
 * Whether this run is a night's (`npm run test:nightly`), which spends what a day's saves: every
 * random case of a property (test/random-runs.ts), in a run of a longer limit (test/timeouts.ts).
 */

import process from 'node:process';

export const isNightly = process.env.ISTA_NIGHTLY === '1';
