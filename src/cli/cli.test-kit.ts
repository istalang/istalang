/**
 * The CLI's tests run `ista` in-process on real projects on disk (project/project.test-kit.ts), so
 * tests exercise the file system the way users will; the built one, as a process of its own, is
 * test/built-modules.test-kit.ts's.
 */

import { PassThrough, Readable } from 'node:stream';
import type { Run } from '../../test/built-modules.test-kit.ts';
import { runCli } from './cli.ts';
import type { CliEnvironment } from './command.ts';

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
