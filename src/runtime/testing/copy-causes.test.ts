/**
 * A test build checks the copies' causes (proposal 25B, rule 3): a test whose write copies an array
 * or a map another holder shares passes where `clone` made that holder, called or as a function
 * value, and fails where the same program's shares carry no cause. That program is a Definition no
 * compiler writes, since the checker demands each `clone` (rule 2): the unmarked copy is the shared
 * program with its causes taken out.
 */

import { describe, expect, it } from 'vitest';
import {
  definitionOf,
  outcomesOf,
  programRunning,
  testDefinitionOf,
  testModule,
} from '../../../test/main-runs.test-kit.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { reportsOfDefinition } from './testing.test-kit.ts';

/** The tests of a module whose one test runs `body`, each line of it indented as a statement. */
function sharing(body: string): Definition {
  const indented = body
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
  return testDefinitionOf(
    testModule(`
struct Box { xs: Array<Int> }
struct Pouch { cell: Shared<Array<Int>> }

fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))

ista async fn written():
${indented}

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
    ['an array', 'const xs = [1]\nlet ys = clone(xs)\nys.push(2)\nassertEq(xs, [1])'],
    [
      'an array, as a function value',
      'const cloning: fn(Array<Int>) -> Array<Int> = clone\nconst xs = [1]\nlet ys = cloning(xs)\nys.push(2)\nassertEq(xs, [1])',
    ],
    [
      'an array, written through the original',
      'let xs = [1]\nconst ys = clone(xs)\nxs.push(2)\nassertEq(ys, [1])',
    ],
    [
      'an array twice',
      'const xs = [1]\nlet ys = clone(xs)\nlet zs = clone(xs)\nys.push(2)\nzs.push(3)\nassertEq(xs, [1])',
    ],
    [
      'an array beside another holder, written through the clone',
      'const xs = [1]\nconst a = xs\nlet b = clone(xs)\nb.push(2)\nassertEq(xs.length() + a.length(), 2)',
    ],
    [
      'a clone of an array',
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
      'an array a loop runs over, writing the original',
      'let xs = [1]\nfor x in clone(xs): xs.push(x)\nassertEq(xs, [1, 1])',
    ],
    [
      'an array a loop leaves early, writing the original',
      'let xs = [1, 2]\nfor x in clone(xs):\n  xs.push(x)\n  break\nassertEq(xs, [1, 2, 1])',
    ],
    [
      'an array a loop awaits in, writing the original',
      'let xs = [1]\nfor x in clone(xs):\n  await time.delay(10ms)\n  xs.push(x)\nassertEq(xs, [1, 1])',
    ],
    [
      'an array across an await',
      'const xs = [1]\nlet ys = clone(xs)\nawait time.delay(10ms)\nys.push(2)\nassertEq(xs, [1])',
    ],
    [
      'an array a call gives back beside its source',
      'const xs = [1]\nlet (a, b) = pair(xs)\nb.push(2)\nassertEq(a.length() + xs.length(), 2)',
    ],
    [
      'an array inside a tuple',
      'const s = ([1], 0)\nlet t = clone(s)\nt.0.push(2)\nassertEq(s.0, [1])',
    ],
    [
      'a map of arrays, writing one inside',
      'const m = ["a": [1]]\nlet n = clone(m)\nn["a"].push(2)\nassertEq(m["a"], [1])',
    ],
  ])('passes a write copying a `clone` of %s, and fails it with no cause', async (_, body) => {
    const definition = sharing(body);
    expect(await outcomeOf(definition)).toBe('copies › written: passed');
    expect(await outcomeOf(withoutCauses(definition))).toContain(
      'copies › written: failed: A write copied',
    );
  });
});

describe("a test build's `clone`", () => {
  it('shares what a handle points at, as a production build does', async () => {
    const definition = sharing(
      'const cell = new Shared<Array<Int>>{value: []}\nconst o = Pouch{cell}\nconst p = clone(o)\np.cell->value.push(1)\nassertEq(o.cell->value, [1])',
    );
    expect(await outcomeOf(definition)).toBe('copies › written: passed');
  });

  it('copies at once, so a `clone` across a commit reads back as two arrays', async () => {
    const definition = testDefinitionOf(
      testModule(`
ista async fn scenario() -> Int:
  const xs = [1]
  let ys = clone(xs)
  await time.delay(10ms)
  ys.push(2)
  xs.length() + ys.length()

ista async fn readBack():
  assertEq(await testing.spawnCrashingEveryAwait(scenario).result(), Ok(3))

@Suite{"copies"}
fn suite() -> Array<Test>: [test("read back", readBack)]
`),
    );
    const [outcome] = outcomesOf(await reportsOfDefinition(definition));
    expect(outcome).toBe('copies › read back: passed');
  });
});

describe('a place passed by `&`', () => {
  // A temporary passed by `&` moves into a cell for its call (lowering/flow/places): a copy there
  // would leave its register a second holder no `clone` made, so the callee's write would fail.
  const stock = testDefinitionOf(
    testModule(`
struct Stock { counts: Map<String, Int> }
fn op_index(self: Stock, product: String) -> Int: self.counts.get(product) ?? 0
fn op_setIndex(self: &Stock, product: String, count: Int): self.counts[product] = count
fn Stock.default() -> Stock: Stock{counts: [:]}

struct Shelf { rows: Array<Array<Int>> }
fn Shelf.empty() -> Shelf: Shelf{rows: [[]]}
fn grown(xs: &Array<Int>): xs.push(1)

fn built():
  let stock: Stock = ["lamp": 4, "desk": 2]
  stock["lamp"] -= 1
  assertEq(stock["lamp"] + stock["desk"], 5)

fn partOfATemporary():
  assertEq(Shelf.empty().rows[0].length(), 0)

@Suite{"places"}
fn suite() -> Array<Test>: [test("built", built), test("part", partOfATemporary)]
`),
  );

  it('writes a temporary in place: a map literal building a type of the program', async () => {
    expect(outcomesOf(await reportsOfDefinition(stock))).toEqual([
      'places › built: passed',
      'places › part: passed',
    ]);
  });

  it('moves the temporary into its cell, no copy of it before', () => {
    const instructions = stock.functions.flatMap((entry) =>
      entry.kind === 'code' && entry.name.endsWith('.built') ? entry.instructions : [],
    );
    // Each key's `op_setIndex` takes the temporary by `&`: its register goes into the cell and
    // is loaded back out of it, where a copy would put another register in.
    const movedBack = instructions.filter(
      (cell) =>
        cell.kind === 'newCell' &&
        instructions.some(
          (each) =>
            each.kind === 'load' &&
            each.dst === cell.value &&
            each.place.root.register === cell.dst,
        ),
    );
    expect(movedBack).toHaveLength(2);
  });
  it('copies no temporary into a cell, in a build that runs no tests either', () => {
    // The copy made a second holder in every build; only a test build said so (§7.2).
    const program = definitionOf(
      programRunning(
        'Int',
        'const stock: Stock = ["lamp": 4, "desk": 2]\nstock["lamp"] + stock["desk"]',
        `struct Stock { counts: Map<String, Int> }
fn op_index(self: Stock, product: String) -> Int: self.counts.get(product) ?? 0
fn op_setIndex(self: &Stock, product: String, count: Int): self.counts[product] = count
fn Stock.default() -> Stock: Stock{counts: [:]}`,
      ),
    );
    // The function holding the literal, by the cells it makes for the two entries.
    const [instructions = []] = program.functions.flatMap((entry) =>
      entry.kind === 'code' && entry.instructions.some((each) => each.kind === 'newCell')
        ? [entry.instructions]
        : [],
    );
    const copied = new Set(
      instructions.flatMap((each) => (each.kind === 'copy' ? [each.dst] : [])),
    );
    const cells = instructions.filter((each) => each.kind === 'newCell');
    expect(cells).toHaveLength(2);
    expect(cells.filter((cell) => copied.has(cell.value))).toEqual([]);
  });
});
