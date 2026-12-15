/**
 * Budgets (§14, *Budgets*): a step over its fuel panics where its code stands, at the same point on
 * every run and every retry, and a panicked segment commits nothing; loops, recursion and natives'
 * walks all spend; a snapshot over its cap panics the commit; and a program within its budget
 * behaves as it does with none.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import { overBudget } from '../run/executions/fuel.ts';
import { startToEnd, testRuntime } from '../runtime.test-kit.ts';
import type { Budget } from './binding.ts';
import { snapshotFormat } from './instances/snapshot/format.ts';

/** `main` calling `bump`, then `spin`, in the context "c": `spin` changes the count, then loops on. */
const spinning = compiledEncoded(
  lines(
    "import * as runtime from '/std/runtime'",
    'ista const count = new Shared<Int>{value: 0}',
    'ista fn bump() -> Int:',
    '  count->value += 1',
    '  count->value',
    'ista fn spin() -> Int:',
    '  count->value += 100',
    '  let n = 0',
    '  while n >= 0:',
    '    n += 1',
    '  n',
    'live async fn main() -> Int:',
    '  const rt = await runtime.Runtime.open(runtime.hostStore())',
    '  _ = await rt.call("c") bump()',
    '  match await rt.call("c") spin():',
    '    case Ok(v): v',
    '    case Err(_): -1',
  ),
);

/**
 * `work` counting to `loops` in a loop, summing to `depth` by recursion, and measuring a string of
 * `text` code points, which the native walks.
 */
const working = compiledEncoded(
  lines(
    "import * as strings from '/std/strings'",
    'fn sum(n: Int) -> Int:',
    '  if n == 0: 0 else: n + sum(n - 1)',
    'live async fn work(loops: Int, depth: Int, text: Int) -> Int:',
    '  let counted = 0',
    '  while counted < loops:',
    '    counted += 1',
    '  counted + sum(depth) + strings.repeat("x", text).length()',
    'live async fn main(): return',
  ),
);

/** What `working` does: loops, recursion depth, text length. */
type Work = readonly [loops: number, depth: number, text: number];

/** How `working` ends doing `work` under `budget`. */
async function ended(work: Work, budget?: Budget) {
  return await startToEnd(testRuntime(budget === undefined ? {} : { budget }), working, {
    function: '/pkg/main.work(Int, Int, Int)',
    arguments: [...work],
  });
}

describe('a budget', () => {
  it("panics a context's segment where its loop stands, commits nothing of it, and panics alike on retry", async () => {
    const test = testRuntime({ budget: { fuel: 10_000 } });
    await test.runtime.deploy(spinning).start('main', {});
    const panicked = test.runtime.inspect('c').state;
    expect(panicked).toMatchObject({ kind: 'panicked', message: overBudget });
    const [before, after] = test.store.commits.slice(-2).map((text) => snapshotFormat.read(text));
    expect({ ...after, status: before?.status }).toEqual(before);
    const retried = await test.runtime.retry('c');
    expect(retried.state).toEqual(panicked);
  });

  it('panics a live run over its fuel, which finishes without one', async () => {
    expect(await ended([10_000, 0, 0])).toMatchObject({ kind: 'finished' });
    expect(await ended([10_000, 0, 0], { fuel: 1000 })).toMatchObject({
      kind: 'panicked',
      message: overBudget,
      trace: expect.stringContaining('/pkg/main:6:'),
    });
  });

  it('charges recursion per call and a native per element it walks', async () => {
    expect(await ended([0, 500, 0], { fuel: 1000 })).toMatchObject({ kind: 'finished' });
    expect(await ended([0, 2000, 0], { fuel: 1000 })).toMatchObject({
      kind: 'panicked',
      message: overBudget,
      trace: expect.stringContaining('/pkg/main.sum'),
    });
    expect(await ended([0, 0, 100_000], { fuel: 50_000 })).toMatchObject({
      kind: 'panicked',
      message: overBudget,
    });
    expect(await ended([0, 0, 100_000], { fuel: 200_000 })).toMatchObject({ kind: 'finished' });
  });

  it('leaves a program within it behaving as with none, and one that fits a budget fits any larger', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(
          fc.integer({ min: 0, max: 300 }),
          fc.integer({ min: 0, max: 200 }),
          fc.integer({ min: 0, max: 2000 }),
        ),
        fc.integer({ min: 1, max: 4000 }),
        async (work, fuel) => {
          const unbounded = await ended(work);
          const bounded = await ended(work, { fuel });
          const doubled = await ended(work, { fuel: fuel * 2 });
          const fits = bounded.kind !== 'panicked';
          expect(fits ? bounded : unbounded).toEqual(unbounded);
          expect(fits ? doubled : unbounded).toEqual(unbounded);
          expect(fits || bounded.message === overBudget).toBe(true);
        },
      ),
      { numRuns: 25 },
    );
  });

  it("panics a segment whose snapshot is past the budget's bytes at its commit", async () => {
    const filling = compiledEncoded(
      lines(
        "import * as runtime from '/std/runtime'",
        'ista const items = new Shared<Array<Int>>{value: []}',
        'ista async fn fill(n: Int) -> Int:',
        '  for i in 0..n: items->value.push(i)',
        '  await runtime.commit()',
        '  items->value.length()',
        'live async fn fillIn(key: String, n: Int) -> Int:',
        '  const rt = await runtime.Runtime.open(runtime.hostStore())',
        '  match await rt.call(key) fill(n):',
        '    case Ok(v): v',
        '    case Err(_): -1',
        'live async fn main(): return',
      ),
    );
    const fillIn = '/pkg/main.fillIn(String, Int)';
    const capped = testRuntime({ budget: { snapshotBytes: 4000 } });
    const program = capped.runtime.deploy(filling);
    expect(await program.start('small', { function: fillIn, arguments: ['a', 10] })).toMatchObject({
      state: { kind: 'finished', outcome: 10n },
    });
    await program.start('large', { function: fillIn, arguments: ['b', 1000] });
    expect(capped.runtime.inspect('a').state.kind).not.toBe('panicked');
    expect(capped.runtime.inspect('b').state).toMatchObject({
      kind: 'panicked',
      message: expect.stringContaining("larger than the 4000 the host's budget allows"),
    });
  });
});
