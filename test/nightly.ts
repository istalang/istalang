/**
 * Whether this run is a night's (`npm run test:nightly`), which spends what a day's saves: every
 * random case of a property (test/random-runs.ts), and each program checked from nothing, where a
 * day's takes over what is checked already of the std (`checkedStd`,
 * src/compiler/binder/bind.test-kit.ts). A saving that hides a failure shows here.
 */

import process from 'node:process';

export const isNightly = process.env.ISTA_NIGHTLY === '1';
