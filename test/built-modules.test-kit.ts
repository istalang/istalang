/**
 * The build's modules (`dist/`), for a test running the build as users run it and a benchmark
 * timing the code that ships: Node loads them itself (vitest.config.ts), not vitest's module
 * runner, whose export getters cost a call across modules more than the call.
 *
 * Only the slow project builds the package before its tests run (scripts/build-before-tests.ts), so
 * asking for the build anywhere else fails, naming the tier the test belongs to, rather than
 * running whatever an earlier build left behind.
 *
 * The built `ista` runs as a process of its own from here too, for every test that runs it: the
 * toolchain's, the site's programs' and the examples'.
 */

import { spawnSync } from 'node:child_process';
import process, { env } from 'node:process';
import { fileURLToPath } from 'node:url';
import { inject } from 'vitest';
import { longTestTimeout } from './timeouts.ts';

// Declared with its reader, which the site's and the examples' tests import too; the slow
// project's setup provides it (scripts/build-before-tests.ts).
declare module 'vitest' {
  export interface ProvidedContext {
    /** Whether the package was built before this project's tests run. */
    readonly built: boolean;
  }
}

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

/** The built `ista` executable. */
export function builtCli(): string {
  return fileURLToPath(new URL('cli/main.js', distRoot()));
}

/** What one run of a process produced: the built `ista`'s, or a whole vitest's (vitest-runs.test-kit.ts). */
export interface Run {
  /** Its exit code; null for a process a signal ended, such as one past its time limit. */
  readonly code: number | null;
  readonly out: string;
  readonly err: string;
}

/**
 * Runs the built `ista` executable with `args` in `cwd`, as a process of its own: what only a real
 * process shows, such as its exit code once nothing is left to run.
 */
export function istaProcess(cwd: string, ...args: string[]): Run {
  return istaProcessWith({}, cwd, ...args);
}

/** Runs the built `ista` as `istaProcess` does, with `added` added to its environment. */
export function istaProcessWith(
  added: Readonly<Record<string, string>>,
  cwd: string,
  ...args: string[]
): Run {
  const run = spawnSync(process.execPath, [builtCli(), ...args], {
    cwd,
    env: { ...env, ...added },
    encoding: 'utf8',
    timeout: longTestTimeout,
  });
  return { code: run.status, out: run.stdout, err: run.stderr };
}
