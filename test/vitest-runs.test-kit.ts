/**
 * A vitest run of a project written for one test, as a process: what the run-wide guards
 * (run-limits.ts, hang-watch.ts, unfinished-reporter.ts) do shows only in a whole run's code and output.
 */

import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import process from 'node:process';
import { removedProject, writtenProject } from '../src/project/project.test-kit.ts';
import { whenTestDone } from './teardowns.ts';

const vitest = resolve('node_modules/vitest/vitest.mjs');

/** Starts `node` with `args`, gone once the test is done. */
export function startedNode(args: readonly string[]): ChildProcess {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  whenTestDone(() => {
    child.kill('SIGKILL');
  });
  return child;
}

export interface EndedRun {
  readonly code: number | null;
  readonly output: string;
  readonly errors: string;
}

/** Runs vitest over `files`, its config among them, to its end. */
export async function vitestRunOf(files: Readonly<Record<string, string>>): Promise<EndedRun> {
  const root = writtenProject(files);
  whenTestDone(() => removedProject(root));
  const run = startedNode([vitest, 'run', '--root', root]);
  let output = '';
  run.stdout?.on('data', (text) => {
    output += text;
  });
  let errors = '';
  run.stderr?.on('data', (text) => {
    errors += text;
  });
  // `close` comes only once every process holding the run's output, its workers too, is gone.
  const [code] = (await once(run, 'close')) as [number | null];
  return { code, output, errors };
}
