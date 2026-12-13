/**
 * A snapshot keeps the sharing of counted nodes (proposal 25B, rule 3; format.ts): a node two
 * holders share before a commit is one node after the instance is read back, so a write copies it
 * as it would have, and a node one holder keeps comes back as its own.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../../../compiler/compile.test-kit.ts';
import { lines } from '../../../../compiler/parser/parse.test-kit.ts';
import { isComposite } from '../../../../definition/values/values.ts';
import { startToEnd, testRuntime } from '../../../runtime.test-kit.ts';
import { snapshotFormat } from './format.ts';

/** A spawned instance `p/1` waiting on a timer with `held` holding an array, then pushing to `ys`. */
function waitingWith(held: string) {
  return compiledEncoded(
    lines(
      "import * as runtime from '/std/runtime'",
      "import * as time from '/std/time'",
      'ista async fn child() -> Array<Int>:',
      '  const xs = [1, 2, 3]',
      `  let ys = ${held}`,
      '  await time.delay(10ms)',
      '  ys.push(4)',
      '  [...xs, ...ys]',
      'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> Int:',
      '  _ = spawn child()',
      '  0',
    ),
  );
}

/**
 * How `p/1` ends once read back by a fresh runtime, and how many nodes its writes copied; both
 * runtimes check copies' causes as a test build does where `checked` says so.
 */
async function readBack(held: string, checked = false) {
  const checks = { copiesEveryWrite: false, checksCopyCauses: checked };
  const first = testRuntime({ writes: checks });
  await startToEnd(first, waitingWith(held), { instance: 'p' });
  const snapshot = snapshotFormat.read(first.store.readSnapshot('p/1') ?? '');
  let copies = 0;
  const second = testRuntime({
    store: first.store,
    clock: first.clock,
    writes: {
      ...checks,
      copied: () => {
        copies += 1;
      },
    },
  });
  second.clock.set(10n);
  const { state } = await second.runtime.wake('p/1');
  const arrays = snapshot.objects.flatMap((object) =>
    object.kind === 'node' && isComposite(object.value) && object.value.kind === 'array'
      ? [object.value]
      : [],
  );
  const clones = snapshot.objects.flatMap((object) =>
    object.kind === 'node' && object.clones !== undefined ? [object.clones] : [],
  );
  return { state, arrays, copies, clones };
}

describe('a snapshot', () => {
  it('keeps a node two holders share as one node, which a write after reading back copies', async () => {
    const { state, arrays, copies } = await readBack('clone(xs)');
    expect(arrays).toEqual([{ kind: 'array', elements: [1n, 2n, 3n] }]);
    expect(state).toMatchObject({ kind: 'finished' });
    expect(copies).toBe(1);
  });

  it('writes a node one holder keeps in place, and reading back changes it in place', async () => {
    const { state, arrays, copies } = await readBack('[...xs]');
    expect(arrays).toEqual([]);
    expect(state).toMatchObject({ kind: 'finished' });
    expect(copies).toBe(0);
  });

  it("keeps a test build's record of a holder `clone` made, so the write it causes after reading back passes", async () => {
    const { state, clones, copies } = await readBack('clone(xs)', true);
    expect(clones).toEqual([1]);
    expect(state).toMatchObject({ kind: 'finished' });
    expect(copies).toBe(1);
  });
});
