/** Running a rule forward: how often it runs a block, and what reaches each. */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { FlowBlock, FlowFunction } from '../../surface/flow/flow-ir.ts';
import { leadsOn, runForward, runInOrder } from './solve.ts';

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

/** Flows of blocks leading on, each to one or two later ones, by how far; the last returns. */
const loopless = fc
  .array(fc.tuple(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 4 })), { maxLength: 8 })
  .map((steps): FlowFunction => {
    const last = steps.length;
    const blocks = steps.map(([near, far], block) => ({
      operations: [],
      exit: { kind: 'branch', to: [Math.min(block + near, last), Math.min(block + far, last)] },
    }));
    return {
      blocks: [...blocks, { operations: [], exit: { kind: 'return', value: undefined } }],
    } as unknown as FlowFunction;
  });

describe('runInOrder', () => {
  it('runs each block reached once, from what reaches it settled', () => {
    fc.assert(
      fc.property(loopless, (flow) => {
        const reached = new Map<FlowBlock, ReadonlySet<number>>();
        const join = (states: readonly ReadonlySet<number>[]) =>
          new Set(states.flatMap((state) => [...state]));
        const run = (block: FlowBlock, state: ReadonlySet<number>) => {
          expect(reached.has(block)).toBe(false);
          reached.set(block, state);
          return new Set([...state, flow.blocks.indexOf(block)]);
        };
        expect(leadsOn(flow)).toBe(true);
        runInOrder<ReadonlySet<number>>(flow, { join }, { entry: new Set(), run });
        expect(flow.blocks.map((block) => reached.get(block))).toEqual(
          passedThrough(flow).reaching,
        );
      }),
    );
  });

  it('is for no flow that loops', () => {
    expect(leadsOn(loopOfArms(2))).toBe(false);
  });
});
