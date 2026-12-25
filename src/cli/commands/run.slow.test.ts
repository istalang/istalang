/**
 * `ista run` with a store, as the built executable runs it: a context killed while it waits is
 * resumed by a later run of the program on that store, in a process of its own.
 */

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { builtCli } from '../../../test/built-modules.test-kit.ts';
import { programRunning } from '../../../test/main-runs.test-kit.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

/** A program that logs and then waits: its run writes the record once that segment committed. */
const waitingProgram = programRunning(
  undefined,
  [
    'const start = time.now()',
    'log.info("waiting")',
    'await time.delay(300ms)',
    'time.now().value - start.value >= 300',
  ].join('\n'),
  "from '/std/log' import * as log",
  "from '/std/time' import * as time",
);

const runLine = /^ista: run (?<name>\S+)$/mu;
const committedLog = /^\{.*"message":"waiting".*\}$/mu;

/**
 * What `child` wrote to its error stream by the time it wrote a line matching `line`; rejects if
 * it exits first. However long a loaded machine takes to start it, only the test's own time limit
 * gives up on it.
 */
function errorStreamUntil(child: ChildProcessWithoutNullStreams, line: RegExp): Promise<string> {
  return new Promise((written, failed) => {
    let err = '';
    child.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString();
      if (line.test(err)) {
        written(err);
      }
    });
    child.on('exit', () => failed(new Error(`ista exited before writing ${line}:\n${err}`)));
  });
}

describe('ista run with a store', () => {
  it('resumes a context killed while it waits once the program runs again on the store', async () => {
    const root = project({ 'main.ista': waitingProgram });
    const child = spawn(process.execPath, [builtCli(), 'run', '--store', 'store', 'main.ista'], {
      cwd: root,
    });
    const exited = new Promise((done) => child.on('exit', done));
    // A context writes a log record once its segment committed, so the store holds it by then.
    const err = await errorStreamUntil(child, committedLog);
    const name = runLine.exec(err)?.groups?.name ?? '';
    const stored = join(root, 'store', 'instances', `${name}.json`);
    expect(readFileSync(stored, 'utf8')).toContain('"kind":"execution"');
    child.kill();
    await exited;
    const again = await ista(root, 'run', '--store', 'store', 'main.ista');
    expect(again.code).toBe(0);
    expect(again.out).toBe('true\n');
    // The killed run's context went on where it committed, and gave its call's answer to nobody.
    const resumed = readFileSync(stored, 'utf8');
    expect(resumed).not.toContain('"kind":"execution"');
    expect(resumed).not.toContain('"kind":"answer"');
  });

  it('is a usage error to give the --resume it no longer has', async () => {
    const args = ['main.ista', '--store', 's', '--resume', 'x'];
    const run = await ista(project({ 'main.ista': waitingProgram }), 'run', ...args);
    expect(run.code).toBe(2);
    expect(run.out).toBe('');
  });
});
