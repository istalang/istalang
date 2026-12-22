/**
 * A run on scripted models: what stops it leaves no attempt half graded, what stands is not asked again, and
 * its report counts each attempt once.
 */

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { runsFolder } from './grading/grading.ts';
import type { Model } from './models/model.ts';
import { reportOf } from './report.ts';
import { attemptsKept, type RunPlan, runBenchmark } from './run.ts';
import { taskNamed } from './tasks.ts';

const label = 'run-test';
const remove = () => rmSync(join(runsFolder, 'results', label), { recursive: true, force: true });
beforeAll(remove);
afterAll(remove);

const solution = taskNamed('json-intake').solution.get('orders.ista') ?? '';
const solving = (asked: { times: number }): Model => ({
  id: 'maker/solving',
  reply: () => {
    asked.times += 1;
    const text = `FILE: orders.ista\n\`\`\`ista\n${solution}\`\`\``;
    return Promise.resolve({
      text,
      cutOff: false,
      inputTokens: 1,
      outputTokens: 1,
      cost: undefined,
    });
  },
});
const failing: Model = { id: 'failing', reply: () => Promise.reject(new Error('No network.')) };

const plan = (models: readonly Model[]): RunPlan => ({
  label,
  models,
  setups: ['none'],
  tasks: ['json-intake'],
  samples: 3,
  width: 3,
});

it('ends every attempt under way before a failure ends it, then asks only for what is missing', {
  timeout: longTestTimeout,
}, async () => {
  const asked = { times: 0 };
  await expect(runBenchmark(plan([solving(asked), failing]), () => undefined)).rejects.toThrow(
    'No network.',
  );
  expect(attemptsKept(label).map(({ outcome }) => outcome)).toEqual(['passed', 'passed', 'passed']);
  await runBenchmark(plan([solving(asked)]), () => undefined);
  expect(asked.times).toBe(3);
  expect(reportOf(attemptsKept(label), 0)).toContain(
    '| maker/solving · none | 3 | 100 % | 100 % |',
  );
});
