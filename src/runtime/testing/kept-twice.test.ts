/**
 * A value kept twice and the test build agree (§7.2): a holder keeping one value twice shares one
 * node with itself, so the write through it that follows copies with no `clone` written, which a
 * test build fails. The checker asks for the `clone` at the second keep (5232) whatever made the
 * holder and whatever keeps into it; with the `clone` written, the same program runs its write.
 * Each case is both programs, so a holder the checker stops counting shows here as the pair
 * disagreeing, not as a panic in somebody's test.
 */

import { describe, expect, it } from 'vitest';
import { outcomesOf, testDefinitionOf, testModule } from '../../../test/main-runs.test-kit.ts';
import { reportsOfDefinition } from './testing.test-kit.ts';

const declarations = `
struct Two { a: Array<Int>, b: Array<Int> }
struct Bag { items: Array<Array<Int>> }
struct S { xs: Array<Int> }
shared struct Kept { rows: Array<Array<Int>> = [], last: Array<Int> = [] }
fn wrap(r: Array<Int>) -> Array<Array<Int>>: [r]
fn firstOf(rows: Array<Array<Int>>) -> Array<Int>: rows[0]
fn addTo(g: &Array<Array<Int>>, esc x: Array<Int>): g.push(x)
fn runKeep(keep: fn(&Array<Array<Int>>, esc Array<Int>) -> Unit, g: &Array<Array<Int>>, esc x: Array<Int>):
  keep(&g, x)
fn runIt(run: fn() -> Unit): run()
`;

/** The second keep refused (5232), and any of the copy demands (5230, 5231, 5232). */
const keptTwice = /error 5232/u;
const anyDemand = /error 523[012]/u;

/** A test's outcome where its write copied with no `clone` written. */
const copied = /^kept › twice: failed: A write copied an array another holder shares/u;

/** A test module whose one test runs `body`, each line of it a statement. */
function running(body: string): string {
  const indented = body.replaceAll(/^/gmu, '  ');
  return testModule(`${declarations}
fn written():
${indented}

@Suite{"kept"}
fn suite() -> Array<Test>: [test("twice", written)]
`);
}

/** A body keeping `row` in one holder, then `second`, then writing through the holder. */
type Keeping = (second: string) => string;

/** A body keeping a part, then the part as `second` writes it, then writing through the holder. */
type KeepingPart = (second: (part: string) => string) => string;

/** By what made the holder or keeps into it: `row` kept once, then `second` kept beside it. */
const holders: readonly (readonly [string, Keeping])[] = [
  ["a call's result", (second) => `let grid = wrap(row)\ngrid.push(${second})\ngrid[0].push(1)`],
  ['a literal, then a call', (second) => `let grid = [row]\ngrid.push(${second})\ngrid[0].push(1)`],
  [
    'a variable given another holder',
    (second) => `const made = [row]\nlet grid = made\ngrid.push(${second})\ngrid[0].push(1)`,
  ],
  [
    'a struct, in two of its fields',
    (second) => `let two = Two{a: row, b: []}\ntwo.b = ${second}\ntwo.a.push(1)`,
  ],
  ['a tuple', (second) => `let pair = (row, [1])\npair.1 = ${second}\npair.0.push(1)`],
  ['a map', (second) => `let rows = ["a": row]\nrows["b"] = ${second}\nrows["a"].push(1)`],
  [
    'a spread of the holder',
    (second) => `let grid = [row]\ngrid = [...grid, ${second}]\ngrid[0].push(1)`,
  ],
  [
    'a function keeping in a place passed by &',
    (second) => `let grid = [row]\naddTo(&grid, ${second})\ngrid[0].push(1)`,
  ],
  [
    "a list in a struct's field",
    (second) => `let bag = Bag{items: [row]}\nbag.items.push(${second})\nbag.items[0].push(1)`,
  ],
  [
    'an element of the holder',
    (second) => `let grid = [[row]]\ngrid[0].push(${second})\ngrid[0][0].push(1)`,
  ],
  [
    'a holder kept in the holder',
    (second) => `const inner = [row]\nlet grid = [inner, [${second}]]\ngrid[0][0].push(1)`,
  ],
  [
    'a struct kept in the holder',
    (second) =>
      `const s = S{xs: row}\nlet grid = [s]\ngrid.push(S{xs: ${second}})\ngrid[0].xs.push(1)`,
  ],
  [
    "a handle's state, inside a value and beside it",
    (second) =>
      `const kept = new Kept{}\nkept->rows = [row]\nkept->last = ${second}\nkept->last.push(1)`,
  ],
];

describe('one value kept twice in one holder, written through after', () => {
  it.each(holders)('is refused at the second keep: %s', (_, keeping) => {
    expect(() => testDefinitionOf(running(`const row = [0]\n${keeping('row')}`))).toThrow(
      keptTwice,
    );
  });

  it.each(holders)(
    'runs in a test build once the second keep is a clone: %s',
    async (_, keeping) => {
      const built = testDefinitionOf(running(`const row = [0]\n${keeping('clone(row)')}`));
      expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['kept › twice: passed']);
    },
  );
});

/** By the part kept: read out of its variable once, then `second` kept beside it. */
const parts: readonly (readonly [string, KeepingPart])[] = [
  [
    'a field',
    (second) =>
      `const s = S{xs: [0]}\nlet grid = [s.xs]\ngrid.push(${second('s.xs')})\ngrid[0].push(1)`,
  ],
  [
    'a field, in one literal',
    (second) => `const s = S{xs: [0]}\nlet grid = [s.xs, ${second('s.xs')}]\ngrid[0].push(1)`,
  ],
  [
    'an element',
    (second) =>
      `const rows = [[0]]\nlet grid = [rows[0]]\ngrid.push(${second('rows[0]')})\ngrid[0].push(1)`,
  ],
  [
    "a tuple's part",
    (second) =>
      `const t = ([0], 1)\nlet grid = [t.0]\ngrid.push(${second('t.0')})\ngrid[0].push(1)`,
  ],
  [
    'an element of the holder itself',
    (second) => `let grid = [[0]]\ngrid.push(${second('grid[0]')})\ngrid[0].push(1)`,
  ],
  [
    'a value and a part of it',
    (second) => `const s = S{xs: [0]}\nlet both = (s, ${second('s.xs')})\nboth.1.push(1)`,
  ],
  [
    'a part and its value',
    (second) => `const s = S{xs: [0]}\nlet both = (s.xs, ${second('s')})\nboth.0.push(1)`,
  ],
  [
    'a field of the holder, in another of its fields',
    (second) => `let two = Two{a: [0], b: []}\ntwo.b = ${second('two.a')}\ntwo.a.push(1)`,
  ],
  [
    'a part a variable was given',
    (second) =>
      `const s = S{xs: [0]}\nconst xs = s.xs\nlet grid = [xs]\ngrid.push(${second('s.xs')})\ngrid[0].push(1)`,
  ],
  [
    'what a function read out of its argument',
    (second) =>
      `const rows = [[0]]\nlet grid = [firstOf(rows)]\ngrid.push(${second('rows[0]')})\ngrid[0].push(1)`,
  ],
  [
    'an element by one variable key',
    (second) =>
      `const rows = [[0]]\nconst i = 0\nlet grid = [rows[i]]\ngrid.push(${second('rows[i]')})\ngrid[0].push(1)`,
  ],
];

/** Parts that are apart, or no longer what was kept: one holder keeps both with no `clone`. */
const apart: readonly (readonly [string, string])[] = [
  ['two fields', 'let two = Two{a: [0], b: [1]}\nlet grid = [two.a, two.b]\ngrid[0].push(1)'],
  [
    'two elements at constant keys',
    'const rows = [[0], [1]]\nlet grid = [rows[0], rows[1]]\ngrid[0].push(1)',
  ],
  ["a tuple's two parts", 'const t = ([0], [1])\nlet grid = [t.0, t.1]\ngrid[0].push(1)'],
  [
    'an element each pass of a loop',
    'const rows = [[0], [1]]\nlet grid: Array<Array<Int>> = []\nfor i in 0..2: grid.push(rows[i])\ngrid[0].push(1)',
  ],
  [
    'a field written between its keeps',
    'let s = S{xs: [0]}\nlet grid = [s.xs]\ns.xs = [5]\ngrid.push(s.xs)\ngrid[0].push(1)',
  ],
  [
    'a part written back where it lies',
    'let two = Two{a: [0], b: [1]}\ntwo.a = two.a\ntwo.a.push(1)',
  ],
];

describe('a part of a value kept twice in one holder, written through after', () => {
  const kept = (text: string) => text;
  const cloned = (text: string) => `clone(${text})`;

  it.each(parts)('is refused at the second keep: %s', (_, keeping) => {
    expect(() => testDefinitionOf(running(keeping(kept)))).toThrow(keptTwice);
  });

  it.each(parts)('runs in a test build once the second keep is a clone: %s', async (_, keeping) => {
    const built = testDefinitionOf(running(keeping(cloned)));
    expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['kept › twice: passed']);
  });

  it.each(apart)('is no second keep, and runs its write: %s', async (_, body) => {
    const built = testDefinitionOf(running(body));
    expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['kept › twice: passed']);
  });
});

/** By the function value making the second keep of `row`, which `second` writes. */
const byFunctionValues: readonly (readonly [string, Keeping])[] = [
  [
    'a closure taking the holder by &',
    (second) =>
      `const keep = fn(g: &Array<Array<Int>>, esc r: Array<Int>): g.push(r)\nlet grid = [row]\nkeep(&grid, ${second})\ngrid[0].push(1)`,
  ],
  [
    'a closure keeping in a variable it captured',
    (second) =>
      `let grid = [row]\nconst keep = fn(esc r: Array<Int>): grid.push(r)\nkeep(${second})\ngrid[0].push(1)`,
  ],
  [
    'a local function taking the holder by &',
    (second) =>
      `fn keep(g: &Array<Array<Int>>, esc r: Array<Int>): g.push(r)\nlet grid = [row]\nkeep(&grid, ${second})\ngrid[0].push(1)`,
  ],
  [
    'a function value nobody knows, taking the holder by & and the value esc',
    (second) => `let grid = [row]\nrunKeep(addTo, &grid, ${second})\ngrid[0].push(1)`,
  ],
];

describe('a value kept twice in one holder by a function value, written through after', () => {
  it.each(byFunctionValues)('is refused at the second keep: %s', (_, keeping) => {
    expect(() => testDefinitionOf(running(`const row = [0]\n${keeping('row')}`))).toThrow(
      anyDemand,
    );
  });

  it.each(byFunctionValues)(
    'runs in a test build once the second keep is a clone: %s',
    async (_, keeping) => {
      const built = testDefinitionOf(running(`const row = [0]\n${keeping('clone(row)')}`));
      expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['kept › twice: passed']);
    },
  );
});

/** By the loop or the closure making the second keep: `second` writes the value it keeps. */
const byLoopsAndCaptures: readonly (readonly [string, KeepingPart])[] = [
  [
    "a loop's element beside the element by its key",
    (second) =>
      `const rows = [[0]]\nlet grid = [rows[0]]\nfor r in rows: grid.push(${second('r')})\ngrid[0].push(1)`,
  ],
  [
    "a loop's element, in two loops over one collection",
    (second) =>
      `const rows = [[0]]\nlet grid: Array<Array<Int>> = []\nfor r in rows: grid.push(r)\nfor r in rows: grid.push(${second('r')})\ngrid[0].push(1)`,
  ],
  [
    "a map's value in a loop beside the value by its key",
    (second) =>
      `const m = ["k": [0]]\nlet grid = [m["k"]]\nfor (_, v) in m: grid.push(${second('v')})\ngrid[0].push(1)`,
  ],
  [
    'a closure keeping a value it captured in a holder it captured',
    (second) =>
      `const row = [0]\nlet grid = [row]\nconst keep = fn(): grid.push(${second('row')})\nkeep()\ngrid[0].push(1)`,
  ],
  [
    'a closure keeping a value it captured, taking the holder by &',
    (second) =>
      `const row = [0]\nlet grid = [row]\nconst keep = fn(g: &Array<Array<Int>>): g.push(${second('row')})\nkeep(&grid)\ngrid[0].push(1)`,
  ],
  [
    'a local function keeping a value it captured, taking the holder by &',
    (second) =>
      `const row = [0]\nlet grid = [row]\nfn keep(g: &Array<Array<Int>>): g.push(${second('row')})\nkeep(&grid)\ngrid[0].push(1)`,
  ],
];

describe("a loop's item or a captured value kept twice in one holder, written through after", () => {
  const kept = (text: string) => text;
  const cloned = (text: string) => `clone(${text})`;

  it.each(byLoopsAndCaptures)('is refused at the second keep: %s', (_, keeping) => {
    expect(() => testDefinitionOf(running(keeping(kept)))).toThrow(keptTwice);
  });

  it.each(byLoopsAndCaptures)(
    'runs in a test build once the second keep is a clone: %s',
    async (_, keeping) => {
      const built = testDefinitionOf(running(keeping(cloned)));
      expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['kept › twice: passed']);
    },
  );
});

/**
 * Second keeps the rule still misses: each checks clean and fails its write in a test build. The
 * first is tracker B929; the rest are todo-backlog P11's QA recheck, no row yet. `second` writes
 * the value the loop or the closure keeps.
 */
const missed: readonly (readonly [string, KeepingPart])[] = [
  [
    "a loop's element beside the collection spread",
    (second) =>
      `const rows = [[0]]\nlet grid = [...rows]\nfor r in rows: grid.push(${second('r')})\ngrid[0].push(1)`,
  ],
  [
    "a loop's element, the loop run again by a loop around it",
    (second) =>
      `const rows = [[0]]\nlet grid: Array<Array<Int>> = []\nfor _ in 0..2: {\n  for r in rows: grid.push(${second('r')})\n}\ngrid[0].push(1)`,
  ],
  [
    "a loop's element, the loop over a call's result holding the collection",
    (second) =>
      `const rows = [[0]]\nlet grid = [rows[0]]\nfor r in wrap(rows[0]): grid.push(${second('r')})\ngrid[0].push(1)`,
  ],
  [
    'a closure keeping what it captured, given to a call that runs it',
    (second) =>
      `const row = [0]\nlet grid = [row]\nrunIt(fn(): grid.push(${second('row')}))\ngrid[0].push(1)`,
  ],
  [
    'a closure keeping what it captured, called by another closure',
    (second) =>
      `const row = [0]\nlet grid = [row]\nconst keep = fn(): grid.push(${second('row')})\nconst outer = fn(): keep()\nouter()\ngrid[0].push(1)`,
  ],
  [
    "a closure keeping what it captured in a handle's state",
    (second) =>
      `const row = [0]\nconst kept = new Kept{rows: [row]}\nconst keep = fn(): kept->rows.push(${second('row')})\nkeep()\nkept->rows[0].push(1)`,
  ],
];

describe('a second keep the rule misses, written through after', () => {
  const kept = (text: string) => text;
  const cloned = (text: string) => `clone(${text})`;

  it.fails.each(missed)('is refused at the second keep: %s', (_, keeping) => {
    expect(() => testDefinitionOf(running(keeping(kept)))).toThrow(anyDemand);
  });

  it.each(missed)('fails its write in a test build, no clone written: %s', async (_, keeping) => {
    const built = testDefinitionOf(running(keeping(kept)));
    expect(outcomesOf(await reportsOfDefinition(built))).toEqual([expect.stringMatching(copied)]);
  });

  it.each(missed)(
    'runs in a test build once the second keep is a clone: %s',
    async (_, keeping) => {
      const built = testDefinitionOf(running(keeping(cloned)));
      expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['kept › twice: passed']);
    },
  );
});
