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
fn addTo(g: &Array<Array<Int>>, esc x: Array<Int>): g.push(x)
`;

/** The second keep refused (5232), and any of the copy demands (5230, 5231, 5232). */
const keptTwice = /error 5232/u;
const anyDemand = /error 523[012]/u;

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

/** By what made the holder or keeps into it: `row` kept once, then `second` kept beside it. */
const holders: readonly (readonly [string, Keeping])[] = [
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
  // A call's summary doesn't tell a result holding its argument (`[r]`) from one that is it, so
  // the `clone` that settles the write is the one given to the call (debts.md, D-P1-1).
  const wrapped = (first: string) =>
    `const row = [0]\nlet grid = wrap(${first})\ngrid.push(row)\ngrid[0].push(1)`;

  it("is refused at the second keep: a call's result", () => {
    expect(() => testDefinitionOf(running(wrapped('row')))).toThrow(keptTwice);
  });

  it("runs in a test build once the call is given a clone: a call's result", async () => {
    const built = testDefinitionOf(running(wrapped('clone(row)')));
    expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['kept › twice: passed']);
  });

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

describe('a part of a value kept twice in one holder', () => {
  // The value kept is no variable's whole value but a part read out of one: a field, an element,
  // a tuple's part, an element of the holder itself. Each checks clean today and fails its write
  // in a test build (todo-backlog P1's QA report): `it.fails` until the rule counts them.
  const parts: readonly (readonly [string, string])[] = [
    ['a field', 'const s = S{xs: [0]}\nlet grid = [s.xs]\ngrid.push(s.xs)\ngrid[0].push(1)'],
    ['a field, in one literal', 'const s = S{xs: [0]}\nlet grid = [s.xs, s.xs]\ngrid[0].push(1)'],
    ['an element', 'const rows = [[0]]\nlet grid = [rows[0]]\ngrid.push(rows[0])\ngrid[0].push(1)'],
    ["a tuple's part", 'const t = ([0], 1)\nlet grid = [t.0]\ngrid.push(t.0)\ngrid[0].push(1)'],
    ['an element of the holder itself', 'let grid = [[0]]\ngrid.push(grid[0])\ngrid[0].push(1)'],
    ['a value and a part of it', 'const s = S{xs: [0]}\nlet both = (s, s.xs)\nboth.1.push(1)'],
  ];

  it.fails.each(parts)('is refused at the second keep: %s', (_, body) => {
    expect(() => testDefinitionOf(running(body))).toThrow(anyDemand);
  });

  it.each(parts)('fails its write in a test build, no clone written: %s', async (_, body) => {
    const [outcome] = outcomesOf(await reportsOfDefinition(testDefinitionOf(running(body))));
    expect(outcome).toContain('A write copied an array another holder shares');
  });
});

describe('a value kept twice in one holder by a function value', () => {
  // The second keep is made by a call of a local function value taking the holder by \`&\`: clean
  // today, and its write fails in a test build (todo-backlog P1's QA report).
  const body =
    'const row = [0]\nconst keep = fn(g: &Array<Array<Int>>, esc r: Array<Int>): g.push(r)\nlet grid = [row]\nkeep(&grid, row)\ngrid[0].push(1)';

  it.fails('is refused at the second keep', () => {
    expect(() => testDefinitionOf(running(body))).toThrow(anyDemand);
  });

  it('fails its write in a test build, no clone written', async () => {
    const [outcome] = outcomesOf(await reportsOfDefinition(testDefinitionOf(running(body))));
    expect(outcome).toContain('A write copied an array another holder shares');
  });
});
