/**
 * A run whose worker dies fails naming every file it left, the ones queued behind the dead worker
 * too, and a run stopped on purpose is left to say so itself.
 */

import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { longTestTimeout } from './timeouts.ts';
import { vitestRunOf } from './vitest-runs.test-kit.ts';

/** A config reporting as the suite's does, of `workers` workers with heaps small enough to fill at once. */
function config(workers: number, more = ''): string {
  return `import { UnfinishedReporter } from ${JSON.stringify(resolve('test/unfinished-reporter.ts'))};
    export default { test: { globals: true, isolate: false, maxWorkers: ${workers}, ${more} execArgv: ['--max-old-space-size=64'],
      reporters: ['default', new UnfinishedReporter()] } };`;
}

const fillsTheHeap = `it('runs out of heap', () => { const kept = []; for (;;) { kept.push(new Array(1e5).fill(0)); } });`;
const passes = `it('passes', () => {});`;

/** The report as the run's last lines, naming the dead worker's file and the two it never reached. */
const allThreeLast =
  /3 test files never finished.*a\.test\.ts\n.*b\.test\.ts\n.*c\.test\.ts\n\(test\/unfinished-reporter\.ts\)\s*$/su;

it('fails a run whose worker ran out of heap, naming its file and the files behind it', {
  timeout: longTestTimeout,
}, async () => {
  const { code, errors } = await vitestRunOf({
    'vitest.config.ts': config(1),
    'a.test.ts': fillsTheHeap,
    'b.test.ts': passes,
    'c.test.ts': passes,
  });
  expect(errors).toMatch(allThreeLast);
  expect(code).toBe(1);
});

it("names only the dead worker's file where another worker ran the rest", {
  timeout: longTestTimeout,
}, async () => {
  const { code, output, errors } = await vitestRunOf({
    'vitest.config.ts': config(2),
    'a.test.ts': fillsTheHeap,
    'b.test.ts': passes,
  });
  expect(errors).toContain('1 test file never finished');
  expect(errors).not.toContain('b.test.ts\n');
  expect(output).toContain('1 passed');
  expect(code).toBe(1);
});

it('leaves a run that stopped at its first failure alone', {
  timeout: longTestTimeout,
}, async () => {
  const { code, errors } = await vitestRunOf({
    'vitest.config.ts': config(1, 'bail: 1,'),
    'a.test.ts': `it('fails', () => { throw new Error('no'); });`,
    'b.test.ts': passes,
  });
  expect(errors).not.toContain('never finished');
  expect(code).toBe(1);
});
