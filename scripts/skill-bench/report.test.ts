/**
 * What a report may tell whoever edits the skill: the rates of every task, but no error met and no reason
 * for failing of a held-out one (docs/work/language-docs/design.md § Benchmark).
 */

import { describe, expect, it } from 'vitest';
import { reportOf } from './report.ts';
import type { Attempt } from './run.ts';

/** An answer to `task` the compiler refused with `message`, then, `repaired`, one that passed or not. */
function attempt(task: string, message: string, outcome: Attempt['outcome']): Attempt {
  return {
    model: 'maker/model',
    setup: 'none',
    task,
    sample: 1,
    samplesAsked: 1,
    setupTokens: 0,
    setupHash: 'setup',
    taskHash: `hash-${task}`,
    at: '2027-01-04T09:00:00.000Z',
    outcome,
    rounds: [{ reply: '', errors: [{ code: 4000, message }], feedback: 'Again.' }],
    repairs: 1,
    reads: [],
    reasons: outcome === 'passed' ? [] : [`why ${task} failed`],
    inputTokens: 1,
    outputTokens: 1,
    cost: 0,
  };
}

describe('reportOf', () => {
  const report = reportOf(
    [
      attempt('deadline', 'met on a tuning task', 'failed'),
      attempt('fan-out', 'met on a held-out task', 'failed'),
      attempt('json-intake', 'met before passing', 'passed'),
    ],
    0,
  );

  it('tells the errors and failures of tuning tasks alone', () => {
    expect(report).toContain('met on a tuning task');
    expect(report).toContain('why deadline failed');
    expect(report).not.toContain('held-out task');
    expect(report).not.toContain('why fan-out failed');
  });

  it('gives the rate of each set of tasks apart, as a result quoted says them', () => {
    expect(report).toContain('| Model and setup | tuning | held out |');
    expect(report).toContain('| maker/model · none | 1/2 (50 %) | 0/1 (0 %) |');
  });

  it('counts held-out tasks in the rates, and a repaired pass not as a first try', () => {
    expect(report).toContain('| maker/model · none | 3 | 0 % | 33 % |');
    expect(report).toContain('| fan-out | held out | 0/1 |');
  });
});
