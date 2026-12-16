/**
 * What the toolchain knows by name of tests (§18): the testing module's functions it calls or
 * checks, and how a test module's file is named.
 */

import { sourceExtension } from '../names/source-files.ts';

/**
 * The testing module's functions the toolchain calls or checks (§18): the runner's listing and
 * running of a suite's tests, `mock`, whose target must name a function, and `handle`, whose type
 * must be an extern type.
 */
export const testingFunctions = {
  list: '_list',
  run: '_run',
  mock: 'mock',
  handle: 'handle',
} as const;

/** What a test module's file name ends with (§18). */
export const testModuleSuffix = `.test${sourceExtension}`;

/** Whether the file at `path` holds a test module (§18), by its name. */
export function isTestModulePath(path: string): boolean {
  return path.endsWith(testModuleSuffix);
}
