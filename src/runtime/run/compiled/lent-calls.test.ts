/**
 * Lends through compiled code (proposal 25B, rule 7; K6), on programs the real compiler builds:
 * lowering's `lend`/`endLend`, the verifier, codegen and the run's checks together. Each case
 * counts the nodes its writes copied, since writing in place is what a lend promises and nothing
 * in a program's outcome shows it.
 *
 * - A write the checker can't see goes through a trait's requirement, which the lend rule leaves
 *   to the run's end check (checker/rules/lends/).
 * - Unwinding is a termination's: a `dispose` lending an element to a call that panics, its panic
 *   passed over (§12), must end the lend, or the containers it holds, and the leases in them, are
 *   never let go of.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import { startToEnd, type TestRuntime, testRuntime } from '../../runtime.test-kit.ts';
import { lentPlaceChanged } from '../holders/lifetimes/lends.ts';

const running = [
  "import * as runtime from '/std/runtime'",
  'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
];

/** A runtime counting the nodes its writes copy. */
function counting(): { test: TestRuntime; copied: () => number } {
  let copied = 0;
  const test = testRuntime({
    holderTestMode: {
      copied: () => {
        copied += 1;
      },
    },
  });
  return { test, copied: () => copied };
}

/** How `_main`, written as `body`, ends, and the nodes its writes copied. */
async function ran(...body: string[]) {
  const { test, copied } = counting();
  const state = await startToEnd(test, compiledEncoded(lines(...running, ...body)));
  return { state, copied: copied() };
}

const finished = (outcome: string) => ({ kind: 'finished', outcome });

describe('an element lent to a call', () => {
  it("is written in place, an array's or a map's", async () => {
    expect(
      await ran(
        'fn grow(row: &Array<Int>): row.push(9)',
        'ista async fn _main() -> Int:',
        '  let rows = [[1], [2], [3]]',
        '  grow(&rows[1])',
        '  let named = ["a": [1]]',
        '  grow(&named["a"])',
        '  const grown = named["a"]',
        '  rows[1].length() * 10 + grown.length()',
      ),
    ).toEqual({ state: finished('22'), copied: 0 });
  });

  it('is written in a copy where another holder shares its container, which keeps its own', async () => {
    const { state, copied } = await ran(
      'fn grow(row: &Array<Int>): row.push(9)',
      'ista async fn _main() -> Int:',
      '  let rows = [[1], [2], [3]]',
      '  const kept = clone(rows)',
      '  grow(&rows[1])',
      '  rows[1].length() * 10 + kept[1].length()',
    );
    expect(state).toEqual(finished('21'));
    expect(copied).toBeGreaterThan(0);
  });

  it('lends its own element on, which is written in place too', async () => {
    expect(
      await ran(
        'fn grow(row: &Array<Int>): row.push(9)',
        'fn growFirst(rows: &Array<Array<Int>>): grow(&rows[0])',
        'ista async fn _main() -> Int:',
        '  let table = [[[1]], [[2]]]',
        '  growFirst(&table[1])',
        '  table[1][0].length()',
      ),
    ).toEqual({ state: finished('2'), copied: 0 });
  });

  it.each([
    [
      'an index no element stands at',
      '&rows[7]',
      'Index 7 is out of range for an array of length 3.',
    ],
    ['a key the map holds no entry for', '&named["z"]', 'The map holds no such key.'],
  ])('panics on %s, as indexing does', async (_, place, message) => {
    const { state } = await ran(
      'fn grow(row: &Array<Int>): row.push(9)',
      'ista async fn _main() -> Int:',
      '  let rows = [[1], [2], [3]]',
      '  let named = ["a": [1]]',
      `  grow(${place})`,
      '  rows.length() + named.size()',
    );
    expect(state).toMatchObject({ kind: 'panicked', message });
  });

  it("panics where a write the checker can't see replaces what it holds", async () => {
    const { state } = await ran(
      'shared struct Store { rows: Array<Array<Int>> }',
      'trait Acts { fn act(self: Self) }',
      'struct Replacer { store: Store }',
      'fn act(self: Replacer): self.store->rows = [[5]]',
      'fn grow<A: Acts>(row: &Array<Int>, acting: A):',
      '  acting.act()',
      '  row = clone(row)',
      '  row.push(1)',
      'ista async fn _main() -> Int:',
      '  const store = new Store{rows: [[1], [2]]}',
      '  grow(&store->rows[0], Replacer{store: store})',
      '  store->rows.length()',
    );
    expect(state).toMatchObject({ kind: 'panicked', message: lentPlaceChanged });
  });
});

describe('a lend a termination unwinds', () => {
  it('lets go of what it held, so the leases inside are released', async () => {
    const released: unknown[] = [];
    const test = testRuntime({
      externs: {
        '/pkg/main.open(String)': (name: string) => ({ id: name }),
        '/pkg/main.release(/pkg/main.Lease)': (lease: unknown) => {
          released.push(lease);
          return null;
        },
      },
    });
    const program = compiledEncoded(
      lines(
        "import * as runtime from '/std/runtime'",
        "import * as time from '/std/time'",
        'extern shared struct Lease',
        'extern fn open(name: String) -> Lease',
        'extern fn release(lease: Lease)',
        'fn dispose(self: Lease): release(self)',
        'shared struct Pack { rows: Array<Array<Lease>> }',
        'fn poke(row: &Array<Lease>):',
        '  const first = row[0]',
        '  row[99] = first',
        'fn dispose(self: Pack): poke(&self->rows[0])',
        'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
        'ista async fn _main() -> Int:',
        '  const pack = new Pack{rows: [[open("a")]]}',
        '  await time.delay(1s)',
        '  pack->rows.length()',
      ),
    );
    await startToEnd(test, program);
    expect((await test.runtime.terminate('test')).state).toMatchObject({ kind: 'terminated' });
    expect(released).toEqual([{ id: 'a' }]);
  });
});
