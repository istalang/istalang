/**
 * A test build checks the copies' causes (proposal 25B, rule 3): a test whose write copies an array
 * another holder shares passes where `clone`, called or as a function value, made that holder, and
 * fails where the same program's share carries no cause, a Definition no compiler writes, since the
 * checker demands the `clone` (rule 2). Over source, a hand-written copy's write fails and the same
 * copy `clone` made passes, for arrays, maps, structs and nested arrays.
 */

import { describe, expect, it } from 'vitest';
import type { Definition } from '../../definition/tables/index.ts';
import {
  outcomesOf,
  reportsOf,
  reportsOfDefinition,
  testDefinitionOf,
  testModule,
} from './testing.test-kit.ts';

/** A test sharing an array, as `share` shares it, then writing through the second holder. */
function shared(share: string): Definition {
  return testDefinitionOf(
    testModule(`
fn written():
  const cloning: fn(Array<Int>) -> Array<Int> = clone
  let xs = [1, 2, 3]
  let ys = ${share}
  ys.push(4)
  assertEq(xs, [1, 2, 3])

@Suite{"copies"}
fn suite() -> Array<Test>: [test("written", written)]
`),
  );
}

/** `definition` with no share recorded as `clone`'s: each made a holder like any other. */
function withoutCauses(definition: Definition): Definition {
  const functions = definition.functions.map((entry) =>
    entry.kind === 'code'
      ? {
          ...entry,
          instructions: entry.instructions.map((each) =>
            each.kind === 'copy' ? { kind: each.kind, dst: each.dst, src: each.src } : each,
          ),
        }
      : entry,
  );
  return { ...definition, functions };
}

/** How the one test of `definition` goes. */
async function outcomeOf(definition: Definition): Promise<string> {
  const [outcome] = outcomesOf(await reportsOfDefinition(definition));
  return outcome ?? '';
}

describe('a test build', () => {
  it.each([
    ['called', 'clone(xs)'],
    ['called as a function value', 'cloning(xs)'],
  ])('passes a write copying an array `clone`, %s, shared', async (_, share) => {
    const definition = shared(share);
    expect(await outcomeOf(definition)).toBe('copies › written: passed');
    expect(await outcomeOf(withoutCauses(definition))).toContain(
      'copies › written: failed: A write copied an array another holder shares',
    );
  });
});

/** How the one test `body` makes goes, run as a test build runs it. */
async function sourceOutcome(body: string): Promise<string> {
  const indented = body
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
  const [outcome] = outcomesOf(
    await reportsOf(
      testModule(`
struct Box { xs: Array<Int> }

ista async fn written():
${indented}

@Suite{"copies"}
fn suite() -> Array<Test>: [test("written", written)]
`),
    ),
  );
  return outcome ?? '';
}

describe('a test build, over source', () => {
  const failure = 'copies › written: failed: A write copied';

  it.each([
    [
      'an array shared by a hand-written copy',
      'const xs = [1]\nlet ys = xs\nys.push(2)\nassertEq(xs, [1])',
    ],
    [
      'an array a hand-written copy shares, written through the original',
      'let xs = [1]\nconst ys = xs\nxs.push(2)\nassertEq(ys, [1])',
    ],
    [
      'a map shared by a hand-written copy',
      'const m = ["a": 1]\nlet n = m\nn["b"] = 2\nassertEq(m.size(), 1)',
    ],
    [
      'an array inside a hand-written copy of an array',
      'const xs = [[1]]\nlet ys = xs\nys[0].push(2)\nassertEq(xs, [[1]])',
    ],
    [
      'an array field of a hand-written copy of a struct',
      'const o = Box{xs: [1]}\nlet p = o\np.xs.push(2)\nassertEq(o.xs, [1])',
    ],
    [
      'an array a hand-written copy shares past a `clone` of it',
      'const xs = [1]\nlet ys = clone(xs)\nlet zs = xs\nys.push(2)\nzs.push(3)\nassertEq(xs, [1])',
    ],
    [
      'an array passed on to a function copying it by hand',
      'const xs = [1]\nlet ys = [xs, xs]\nys[0].push(2)',
    ],
  ])('fails a write copying %s', async (_, body) => {
    expect(await sourceOutcome(body)).toContain(failure);
  });

  it.each([
    ['an array', 'const xs = [1]\nlet ys = clone(xs)\nys.push(2)\nassertEq(xs, [1])'],
    [
      'an array, written through the original',
      'let xs = [1]\nconst ys = clone(xs)\nxs.push(2)\nassertEq(ys, [1])',
    ],
    [
      'an array twice',
      'const xs = [1]\nlet ys = clone(xs)\nlet zs = clone(xs)\nys.push(2)\nzs.push(3)\nassertEq(xs, [1])',
    ],
    [
      'a clone of a clone',
      'const xs = [1]\nconst ys = clone(xs)\nlet zs = clone(ys)\nzs.push(2)\nassertEq(ys, [1])',
    ],
    ['a map', 'const m = ["a": 1]\nlet n = clone(m)\nn["b"] = 2\nassertEq(m.size(), 1)'],
    [
      'a struct, writing an array it holds',
      'const o = Box{xs: [1]}\nlet p = clone(o)\np.xs.push(2)\nassertEq(o.xs, [1])',
    ],
    [
      'an array of arrays, writing one inside',
      'const xs = [[1], [2]]\nlet ys = clone(xs)\nys[0].push(3)\nassertEq(xs[0], [1])',
    ],
    [
      'an array across an await',
      'const xs = [1]\nlet ys = clone(xs)\nawait time.delay(10ms)\nys.push(2)\nassertEq(xs, [1])',
    ],
  ])('passes a write copying a `clone` of %s', async (_, body) => {
    expect(await sourceOutcome(body)).toBe('copies › written: passed');
  });
});
