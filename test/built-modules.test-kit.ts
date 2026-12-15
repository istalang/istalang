/**
 * The build's modules (`dist/`), for a test running the build as users run it and a benchmark
 * timing the code that ships: Node loads them itself (vitest.config.ts), not vitest's module
 * runner, whose export getters cost a call across modules more than the call.
 *
 * Only the slow project builds the package before its tests run (scripts/build-before-tests.ts), so
 * asking for the build anywhere else fails, naming the tier the test belongs to, rather than
 * running whatever an earlier build left behind.
 */

import { inject } from 'vitest';

/** The build's folder, `dist/`, which the slow project's setup built (the banner). */
export function distRoot(): URL {
  if (!inject('built')) {
    throw new Error(
      'This test runs the build, which only the slow project builds: name its file *.slow.test.ts.',
    );
  }
  return new URL('../dist/', import.meta.url);
}

/** The built module at `path` under `dist/`, typed as its source. */
export async function built<Module>(path: string): Promise<Module> {
  return (await import(new URL(path, distRoot()).href)) as Module;
}
