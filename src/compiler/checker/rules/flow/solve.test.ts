/** Running a rule forward: how often it runs a block, and what reaches each. */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { FlowBlock, FlowFunction } from '../../surface/flow/flow-ir.ts';
import { subjectFlow } from './build/flow.test-kit.ts';
import { runForward, runRecorded } from './solve.ts';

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

/** `flow`, each block's one operation its own number. */
function numbered(flow: FlowFunction): FlowFunction {
  return {
    ...flow,
    blocks: flow.blocks.map((block, index) => ({ ...block, operations: [index] })),
  } as unknown as FlowFunction;
}

/** Runs `flow` gathering the blocks passed on the way to each; how often a block ran, and these. */
function passedThrough(flow: FlowFunction) {
  let runs = 0;
  const reaching = runForward<ReadonlySet<number>>(
    numbered(flow),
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

/**
 * How `flow` was recorded: how often a block ran before recording began, and, by block, how many
 * blocks reached each time it was recorded.
 */
function recordedRuns(subject: FlowFunction) {
  const flow = numbered(subject);
  const recorded = new Map<FlowBlock, number[]>();
  let recording = false;
  let unrecorded = 0;
  runRecorded<ReadonlySet<number>>(
    flow,
    {
      join: (states) => new Set(states.flatMap((state) => [...state])),
      settled: (earlier, later) => earlier.size === later.size,
      operation: (operation, state) => new Set([...state, operation as unknown as number]),
      enter: (state) => {
        unrecorded += 1;
        return state;
      },
    },
    {
      entry: new Set(),
      begin: () => {
        recording = true;
      },
      record: (block, state) => {
        if (recording) {
          recorded.set(block, [...(recorded.get(block) ?? []), state.size]);
        }
        return new Set([...state, flow.blocks.indexOf(block)]);
      },
    },
  );
  return { unrecorded, sizes: flow.blocks.map((block) => recorded.get(block) ?? []) };
}

/** Graphs of up to nine blocks, each going to one or two of them, numbered anyhow, or returning. */
const flows = fc
  .array(fc.option(fc.tuple(fc.nat(8), fc.nat(8)), { nil: undefined }), {
    minLength: 9,
    maxLength: 9,
  })
  .map(
    (exits) =>
      ({
        blocks: exits.map((to) => ({
          operations: [],
          exit: to === undefined ? { kind: 'return', value: undefined } : { kind: 'branch', to },
        })),
      }) as unknown as FlowFunction,
  );

describe('runRecorded', () => {
  it('records each block reached once, from its settled state, never a block no path reaches', () => {
    fc.assert(
      fc.property(flows, (flow) => {
        const { sizes } = recordedRuns(flow);
        const { reaching } = passedThrough(flow);
        expect(sizes).toEqual(reaching.map((state) => (state === undefined ? [] : [state.size])));
      }),
    );
  });

  it('records a function that branches on its one run, however the builder numbers its blocks', () => {
    const flow = subjectFlow(
      'if n > 1: n + 1 else if n > 0: n + 2 else: n\n  let m = if n > 3: 1 else: 2\n  m',
    );
    const { unrecorded, sizes } = recordedRuns(flow);
    expect(flow.blocks.length).toBeGreaterThan(3);
    expect(sizes.filter(({ length }) => length === 1).length).toBeGreaterThan(3);
    expect(unrecorded).toBe(0);
  });

  it('runs a loop to its fixed point before it records', () => {
    const flow = loopOfArms(3);
    const { unrecorded, sizes } = recordedRuns(flow);
    expect(unrecorded).toBeGreaterThanOrEqual(flow.blocks.length);
    expect(sizes.map(({ length }) => length)).toEqual(flow.blocks.map(() => 1));
  });
});
