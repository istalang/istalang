/** Running a rule forward: how often it runs a block, and what reaches each. */

import { describe, expect, it } from 'vitest';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import { runForward } from './solve.ts';

/** A loop whose body tests `arms` conditions in turn, each going back to the top where it holds. */
function loopOfArms(arms: number): FlowFunction {
  const top = 0;
  const testOf = (arm: number) => 1 + 2 * arm;
  const blocks = [
    { operations: [], exit: { kind: 'goto', to: testOf(0) } },
    ...Array.from({ length: arms }, (_, arm) => [
      {
        operations: [],
        exit: {
          kind: 'branch',
          to: [testOf(arm) + 1, arm + 1 < arms ? testOf(arm + 1) : top],
        },
      },
      { operations: [], exit: { kind: 'goto', to: top } },
    ]).flat(),
  ];
  return { blocks } as unknown as FlowFunction;
}

/** Runs `flow` gathering the blocks passed on the way to each; how often a block ran, and these. */
function passedThrough(flow: FlowFunction) {
  let runs = 0;
  const reaching = runForward<ReadonlySet<number>>(
    {
      ...flow,
      blocks: flow.blocks.map((block, index) => ({ ...block, operations: [index] })),
    } as unknown as FlowFunction,
    {
      join: (states) => new Set(states.flatMap((state) => [...state])),
      settled: (earlier, later) => earlier.size === later.size,
      operation: (operation, state) => {
        runs += 1;
        return new Set([...state, operation as unknown as number]);
      },
    },
    new Set(),
  );
  return { runs, reaching };
}

describe('runForward', () => {
  it('runs a loop of many branches a few times over, never once per branch closing it', () => {
    const flow = loopOfArms(40);
    const { runs, reaching } = passedThrough(flow);
    expect(reaching.map((state) => state?.size)).toEqual(flow.blocks.map(() => flow.blocks.length));
    expect(runs).toBeLessThanOrEqual(3 * flow.blocks.length);
  });
});
