/**
 * A run past its limit ends, though a worker loops for ever and never yields to a timer of its own,
 * and leaves no process behind; and so does the worker of one test that never yields (hang-watch.ts).
 */

import { once } from 'node:events';
import { resolve } from 'node:path';
import process from 'node:process';
import { expect, it } from 'vitest';
import { killDescendants, overLimitCode } from './run-limits.ts';
import { longTestTimeout } from './timeouts.ts';
import { startedNode, vitestRunOf } from './vitest-runs.test-kit.ts';

it('kills a run whose test never ends, naming its file', { timeout: longTestTimeout }, async () => {
  const { code, errors } = await vitestRunOf({
    'vitest.config.ts': `import { runLimitsPlugin } from ${JSON.stringify(resolve('test/run-limits.ts'))};
     export default { plugins: [runLimitsPlugin(10_000)], test: { globals: true } };`,
    'endless.test.ts': `it('never ends', () => { for (;;) {} });`,
  });
  expect(errors).toContain('passed its limit of 10 s');
  expect(code).toBe(overLimitCode);
});

it('kills the worker of a test that never yields past its own limit, naming the test', {
  timeout: longTestTimeout,
}, async () => {
  const { code, output, errors } = await vitestRunOf({
    'vitest.config.ts': `export default { test: { globals: true, isolate: false, maxWorkers: 1, testTimeout: 1000, setupFiles: [${JSON.stringify(resolve('test/teardowns-setup.ts'))}] } };`,
    'a.test.ts': `it('never ends', () => { for (;;) {} });`,
    'b.test.ts': `beforeEach(() => new Promise((done) => setTimeout(done, 6500)), 20_000);
     it('waits for a hook past its own limit', () => {});
     it('has no limit', () => new Promise((done) => setTimeout(done, 6500)), 0);`,
  });
  expect(errors).toContain('a.test.ts > never ends never yielded and passed its limit of 1 s');
  expect(output).toContain('2 passed');
  expect(code).toBe(1);
});

it('kills what a process started, at any depth, and not the process', async () => {
  const idle = 'setInterval(() => {}, 1000);';
  const child = `require('node:child_process').spawn(process.execPath, ['-e', "console.log(process.pid);${idle}"], { stdio: 'inherit' });${idle}`;
  const root = startedNode([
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
