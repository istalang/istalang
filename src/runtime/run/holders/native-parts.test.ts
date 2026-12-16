/**
 * What natives give back of their arguments (proposal 25B, rule 3; K5): a part of an array, a
 * map's entry or value, a popped or removed element, and what a std fn made
 * of them. Each case changes such a result, and what it came from, and must show what value
 * semantics gives (§7.2) in every way it must (`valueSemanticsWays`, test/golden/pipeline/). A
 * pattern's rest is a conformance suite's (07-variables-and-references/02-value-semantics-and-
 * handles/rest-clones.test.ista).
 */

import { describe, expect, it } from 'vitest';
import { valueSemanticsWays } from '../../../../test/golden/pipeline/index.ts';
import { liveMain, programGives } from '../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../test/timeouts.ts';

/** A case: the `ista` function body returning an `Array<Int>`, and what it must give. */
const cases: readonly { readonly name: string; readonly body: string; readonly gives: number[] }[] =
  [
    {
      name: 'an element read and changed, then its array',
      body: `
  let xs = [[1], [2]]
  let first = clone(xs[0])
  first.push(5)
  xs[0].push(6)
  [...first, -1, ...xs[0], -1, ...xs[1]]`,
      gives: [1, 5, -1, 1, 6, -1, 2],
    },
    {
      name: 'a slice of arrays',
      body: `
  let xs = [[1], [2], [3]]
  let ys = clone(xs)[1..]
  ys[0].push(4)
  xs[2].push(5)
  [...ys[0], -1, ...ys[1], -1, ...xs[1], -1, ...xs[2]]`,
      gives: [2, 4, -1, 3, -1, 2, -1, 3, 5],
    },
    {
      name: 'a popped element changed while the array stays',
      body: `
  let xs = [[1], [2]]
  const ys = clone(xs)
  let last = xs.pop() ?? []
  last.push(3)
  [...last, -1, ...xs[0], -1, ...ys[0], -1, ...ys[1], -1, xs.length(), ys.length()]`,
      gives: [2, 3, -1, 1, -1, 1, -1, 2, -1, 1, 2],
    },
    {
      name: 'a map value read, changed, and its map',
      body: `
  let m: Map<Int, Array<Int>> = [:]
  m[1] = [1]
  let v = clone(m[1])
  v.push(2)
  m[1].push(3)
  [...v, -1, ...m[1]]`,
      gives: [1, 2, -1, 1, 3],
    },
    {
      name: 'map entries read in a loop, each changed',
      body: `
  let m: Map<Int, Array<Int>> = [:]
  m[1] = [1]
  m[2] = [2]
  let out: Array<Int> = []
  for k, v in m:
    let w = clone(v)
    w.push(k * 10)
    out.push(w.length())
  [...out, -1, ...m[1], -1, ...m[2]]`,
      gives: [2, 2, -1, 1, -1, 2],
    },
    {
      name: 'an element replaced while another holder keeps it',
      body: `
  let xs = [[1], [2], [3]]
  let keep = clone(xs[1])
  xs[0] = [7]
  keep.push(8)
  xs[0].push(9)
  [...keep, -1, ...xs[0], -1, ...xs[1], -1, ...xs[2]]`,
      gives: [2, 8, -1, 7, 9, -1, 2, -1, 3],
    },
    {
      name: 'a deleted map entry held elsewhere',
      body: `
  let m: Map<Int, Array<Int>> = [:]
  m[1] = [1]
  let held = clone(m[1])
  m.delete(1)
  held.push(2)
  [...held, -1, m.size()]`,
      gives: [1, 2, -1, 0],
    },
    {
      name: 'an array flattened, then its rows changed',
      body: `
  let rows = [[1], [2]]
  let all = clone(rows.flat())
  rows[0].push(3)
  all.push(4)
  [...all, -1, ...rows[0], -1, ...rows[1]]`,
      gives: [1, 2, 4, -1, 1, 3, -1, 2],
    },
    {
      name: 'an array sorted while another holder keeps it',
      body: `
  let xs = [3, 1, 2]
  const ys = clone(xs)
  xs.sort()
  [...xs, -1, ...ys]`,
      gives: [1, 2, 3, -1, 3, 1, 2],
    },
    {
      name: 'a key array changed after it keys a map',
      body: `
  let key = [1]
  let m: Map<Array<Int>, Int> = [:]
  m[clone(key)] = 5
  key.push(2)
  [m.get([1]) ?? -3, ...key, m.size()]`,
      gives: [5, 1, 2, 1],
    },
    {
      name: 'a literal built again on each pass of a loop',
      body: `
  let out: Array<Int> = []
  for i in 0..3:
    let xs = [1, 2]
    xs.push(i)
    out.push(xs.length())
  out`,
      gives: [3, 3, 3],
    },
    {
      name: 'a nested constant taken and changed at depth',
      body: `
  let g = clone(grid)
  g[0].push(5)
  let h = clone(grid)
  h[1][0] = 9
  [...g[0], -1, ...grid[0], -1, ...h[1], -1, ...grid[1]]`,
      gives: [1, 5, -1, 1, -1, 9, -1, 2],
    },
    {
      name: 'a default argument literal changed by its callee',
      body: `
  [bumped(), bumped()]`,
      gives: [2, 2],
    },
    {
      name: 'a constant lent by & and then read again',
      body: `
  let p = clone(grid[0])
  grow(&p)
  let q = clone(grid[0])
  grow(&q)
  [...p, -1, ...q, -1, ...grid[0]]`,
      gives: [1, 7, -1, 1, 7, -1, 1],
    },
  ];

/** `body` with a commit between its statements, so every value in it crosses a snapshot. */
function committing(body: string): string {
  const rows = body.split('\n');
  return rows
    .flatMap((row, at) => {
      const top = row.startsWith('  ') && !row.startsWith('   ') && row.trim() !== '';
      const nextTop =
        (rows[at + 1] ?? '').startsWith('  ') && !(rows[at + 1] ?? '').startsWith('   ');
      return top && nextTop ? [row, '  await runtime.commit()'] : [row];
    })
    .join('\n');
}

const text = `import * as runtime from '/std/runtime'

const grid: Array<Array<Int>> = [[1], [2]]

fn bumped(xs: Array<Int> = [1]) -> Int:
  let ys = clone(xs)
  ys.push(2)
  ys.length()

fn grow(xs: &Array<Int>): xs.push(7)

${cases.map(({ body }, at) => `fn case${at}() -> Array<Int>:${body}\n`).join('\n')}
${cases.map(({ body }, at) => `ista async fn committed${at}() -> Array<Int>:${committing(body)}\n`).join('\n')}
${liveMain('Array<Array<Int>>')}

ista async fn _main() -> Array<Array<Int>>:
  [${cases.map((_, at) => `case${at}()`).join(', ')}, ${cases.map((_, at) => `await committed${at}()`).join(', ')}]
`;

/**
 * The ways value semantics must hold in, counts audited without checking each copy for its `clone`:
 * a part a native gives back loses the clone its sharer came from (B903).
 */
const ways = {
  ...valueSemanticsWays,
  counted: { observing: { holderTestMode: { audits: true } } },
  crashingEveryAwait: {
    start: { crashEveryAwait: true },
    observing: { holderTestMode: { audits: true } },
  },
};

describe('what natives give back of their arguments', () => {
  for (const [name, way] of Object.entries(ways)) {
    it(`reads as value semantics say, run ${name}`, { timeout: longTestTimeout }, async () => {
      expect(await programGives(text, {}, way)).toEqual(
        [...cases, ...cases].map(({ gives }) => gives),
      );
    });
  }
});
