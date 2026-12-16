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
import { programEnding, programRunning } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { startToEnd, testRuntime } from '../../runtime.test-kit.ts';
import { lentPlaceChanged } from '../holders/lifetimes/lends.ts';

/**
 * How `_main` ends, its `body` written unindented beside `declarations`, run counting the nodes its
 * writes copy, and that count.
 */
async function ran(body: string, ...declarations: string[]) {
  let copied = 0;
  const holderTestMode = {
    copied: () => {
      copied += 1;
    },
  };
  const ending = await programEnding(
    programRunning('Int', body, ...declarations),
    {},
    {
      observing: { holderTestMode },
    },
  );
  return { ending, copied };
}

describe('an element lent to a call', () => {
  it("is written in place, an array's or a map's", async () => {
    expect(
      await ran(
        [
          'let rows = [[1], [2], [3]]',
          'grow(&rows[1])',
          'let named = ["a": [1]]',
          'grow(&named["a"])',
          'const grown = named["a"]',
          'rows[1].length() * 10 + grown.length()',
        ].join('\n'),
        'fn grow(row: &Array<Int>): row.push(9)',
      ),
    ).toEqual({ ending: { outcome: '22' }, copied: 0 });
  });

  it('is written in a copy where another holder shares its container, which keeps its own', async () => {
    const { ending, copied } = await ran(
      [
        'let rows = [[1], [2], [3]]',
        'const kept = clone(rows)',
        'grow(&rows[1])',
        'rows[1].length() * 10 + kept[1].length()',
      ].join('\n'),
      'fn grow(row: &Array<Int>): row.push(9)',
    );
    expect(ending).toEqual({ outcome: '21' });
    expect(copied).toBeGreaterThan(0);
  });

  it('lends its own element on, which is written in place too', async () => {
    expect(
      await ran(
        ['let table = [[[1]], [[2]]]', 'growFirst(&table[1])', 'table[1][0].length()'].join('\n'),
        'fn grow(row: &Array<Int>): row.push(9)',
        'fn growFirst(rows: &Array<Array<Int>>): grow(&rows[0])',
      ),
    ).toEqual({ ending: { outcome: '2' }, copied: 0 });
  });

  it.each([
    [
      'an index no element stands at',
      '&rows[7]',
      'Index 7 is out of range for an array of length 3.',
    ],
    ['a key the map holds no entry for', '&named["z"]', 'The map holds no such key.'],
  ])('panics on %s, as indexing does', async (_, place, message) => {
    const { ending } = await ran(
      [
        'let rows = [[1], [2], [3]]',
        'let named = ["a": [1]]',
        `grow(${place})`,
        'rows.length() + named.size()',
      ].join('\n'),
      'fn grow(row: &Array<Int>): row.push(9)',
    );
    expect(ending).toMatchObject({ panic: message });
  });

  it("panics where a write the checker can't see replaces what it holds", async () => {
    const { ending } = await ran(
      [
        'const store = new Store{rows: [[1], [2]]}',
        'grow(&store->rows[0], Replacer{store: store})',
        'store->rows.length()',
      ].join('\n'),
      'shared struct Store { rows: Array<Array<Int>> }',
      'trait Acts { fn act(self: Self) }',
      'struct Replacer { store: Store }',
      'fn act(self: Replacer): self.store->rows = [[5]]',
      'fn grow<A: Acts>(row: &Array<Int>, acting: A):',
      '  acting.act()',
      '  row = clone(row)',
      '  row.push(1)',
    );
    expect(ending).toMatchObject({ panic: lentPlaceChanged });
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
      programRunning(
        'Int',
        [
          'const pack = new Pack{rows: [[open("a")]]}',
          'await time.delay(1s)',
          'pack->rows.length()',
        ].join('\n'),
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
      ),
    );
    await startToEnd(test, program);
    expect((await test.runtime.terminate('test')).state).toMatchObject({ kind: 'terminated' });
    expect(released).toEqual([{ id: 'a' }]);
  });
});
