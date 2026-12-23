/**
 * A run past its limit ends, though a worker loops for ever and never yields to a timer of its own,
 * and leaves no process behind; and so does the worker of one test that never yields (hang-watch.ts).
 */

import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { expect, it } from 'vitest';
import { killDescendants, overLimitCode } from './run-limits.ts';
import { whenTestDone } from './teardowns.ts';
import { longTestTimeout } from './timeouts.ts';

const vitest = resolve('node_modules/vitest/vitest.mjs');

/** Starts `node` with `args`, gone once the test is done. */
function started(args: readonly string[]): ChildProcess {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  whenTestDone(() => {
    child.kill('SIGKILL');
  });
  return child;
}

it('kills a run whose test never ends, naming its file', { timeout: longTestTimeout }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'run-limits-'));
  whenTestDone(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, 'vitest.config.ts'),
    `import { runLimitsPlugin } from ${JSON.stringify(resolve('test/run-limits.ts'))};
     export default { plugins: [runLimitsPlugin(10_000)], test: { globals: true } };`,
  );
  writeFileSync(join(root, 'endless.test.ts'), `it('never ends', () => { for (;;) {} });`);
  const run = started([vitest, 'run', '--root', root]);
  let errors = '';
  run.stderr?.on('data', (text) => {
    errors += text;
  });
  // `close` comes only once every process holding the run's output, its workers too, is gone.
  const [code] = await once(run, 'close');
  expect(errors).toContain('passed its limit of 10 s');
  expect(code).toBe(overLimitCode);
});

it('kills the worker of a test that never yields past its own limit, naming the test', {
  timeout: longTestTimeout,
}, async () => {
  const root = mkdtempSync(join(tmpdir(), 'hang-watch-'));
  whenTestDone(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, 'vitest.config.ts'),
    `export default { test: { globals: true, isolate: false, maxWorkers: 1, testTimeout: 1000, setupFiles: [${JSON.stringify(resolve('test/teardowns-setup.ts'))}] } };`,
  );
  writeFileSync(join(root, 'a.test.ts'), `it('never ends', () => { for (;;) {} });`);
  writeFileSync(
    join(root, 'b.test.ts'),
    `beforeEach(() => new Promise((done) => setTimeout(done, 6500)), 20_000);
     it('waits for a hook past its own limit', () => {});
     it('has no limit', () => new Promise((done) => setTimeout(done, 6500)), 0);`,
  );
  const run = started([vitest, 'run', '--root', root]);
  let errors = '';
  run.stderr?.on('data', (text) => {
    errors += text;
  });
  let output = '';
  run.stdout?.on('data', (text) => {
    output += text;
  });
  const [code] = await once(run, 'close');
  expect(errors).toContain('a.test.ts > never ends never yielded and passed its limit of 1 s');
  expect(output).toContain('2 passed');
  expect(code).toBe(1);
});

it('kills what a process started, at any depth, and not the process', async () => {
  const idle = 'setInterval(() => {}, 1000);';
  const child = `require('node:child_process').spawn(process.execPath, ['-e', "console.log(process.pid);${idle}"], { stdio: 'inherit' });${idle}`;
  const root = started([
    '-e',
    `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'inherit' }).on('exit', (_, signal) => console.log(signal));${idle}`,
  ]);
  const { pid, stdout } = root;
  if (pid === undefined || stdout === null) {
    throw new Error('node did not start');
  }
  const grandchild = Number(String((await once(stdout, 'data'))[0]));
  killDescendants(pid);
  expect(String((await once(stdout, 'data'))[0]).trim()).toBe('SIGKILL');
  await expect.poll(() => isAlive(grandchild)).toBe(false);
  expect(isAlive(pid)).toBe(true);
});

function isAlive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}
