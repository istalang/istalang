/**
 * The CLI's tests run `ista` in-process, or as a process of its own, on real projects on disk
 * (project/project.test-kit.ts), so tests exercise the file system the way users will.
 */

import { spawnSync } from 'node:child_process';
import process, { env } from 'node:process';
import { PassThrough, Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { distRoot } from '../../test/built-modules.test-kit.ts';
import { longTestTimeout } from '../../test/timeouts.ts';
import { runCli } from './cli.ts';
import type { CliEnvironment } from './command.ts';

/** The built `ista` executable, which only the slow project builds (test/built-modules.test-kit.ts). */
export function builtCli(): string {
  return fileURLToPath(new URL('cli/main.js', distRoot()));
}

/** What one `ista` run produced. */
export interface Run {
  /** Its exit code; null for a process a signal ended, such as one past its time limit. */
  readonly code: number | null;
  readonly out: string;
  readonly err: string;
}

/**
 * Runs `ista` with `args` in `cwd`, in-process. What it runs is held to the static lifetimes by
 * the ownership verifier, which validates every Definition it compiles.
 */
export function ista(cwd: string, ...args: string[]): Promise<Run> {
  // The package manager's tests reach their repositories on disk at any depth.
  return istaWith({ localRepositories: true }, cwd, ...args);
}

/** Runs `ista` as `ista` does, with the environment's package-manager trust as `options` say. */
export async function istaWith(
  options: Pick<CliEnvironment, 'localRepositories' | 'snapshot'>,
  cwd: string,
  ...args: string[]
): Promise<Run> {
  let out = '';
  let err = '';
  const code = await runCli(args, {
    cwd,
    write: (text) => {
      out += text;
    },
    writeError: (text) => {
      err += text;
    },
    // A test's process always has work left, so its host's promises are never given up on.
    idle: new Promise(() => undefined),
    stdio: { input: Readable.from([]), output: new PassThrough() },
    ...options,
  });
  return { code, out, err };
}

/**
 * Runs the built `ista` executable with `args` in `cwd`, as a process of its own: what only a real
 * process shows, such as its exit code once nothing is left to run. `env` adds to the environment
 * it inherits.
 */
export function istaProcess(cwd: string, ...args: string[]): Run {
  return istaProcessWith({}, cwd, ...args);
}

/** Runs the built `ista` as `istaProcess` does, with `env` added to its environment. */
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
