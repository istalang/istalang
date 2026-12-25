import { describe, expect, it } from 'vitest';
import { codes, demandsOf, none } from './copies.test-kit.ts';

// A value kept in state is a second holder beside the variable it came from (proposal 25B, rule
// 2): writing what state holds copies it, and the demand stands where the value went in.

const declarations = `shared struct Hold { items: Array<Int> = [] }
shared struct Defaults { items: Array<Int> = [], more: Array<Int> = [] }
struct Pair { a: Array<Int> = [], b: Array<Int> = [] }
shared struct State { pair: Pair }
fn bump(x: &Int): x += 1
fn grow(xs: &Array<Int>): xs.push(1)
shared struct Rows { rows: Array<Array<Int>> = [] }
fn keepAndRun(h: Hold, esc xs: Array<Int>, then: fn()): { h->items = xs; then() }
const shared = [1]
`;

/** The demands of `body`, a `fn f() -> Int`'s, below the declarations. */
function demandsIn(body: string) {
  return demandsOf(`${declarations}fn f() -> Int:\n${body.replaceAll(/^/gmu, '  ')}\n`);
}

const atXs = { codes: [codes.extra], spanTexts: ['xs'] };

describe('a value kept in state while its variable lives on', () => {
  it('is a second holder where a write puts it there', () => {
    expect(
      demandsIn('let xs = [1]\nconst h = new Hold{}\nh->items = xs\nh->items.push(2)\nxs.length()'),
    ).toEqual(atXs);
  });

  it('is a second holder where a handle is made of it, by a literal or its defaults', () => {
    expect(
      demandsIn('let xs = [1]\nconst h = new Hold{items: xs}\nh->items.push(2)\nxs.length()'),
    ).toEqual(atXs);
    expect(
      demandsIn('let xs = [1]\nconst h = new Defaults{items: xs}\nh->items.push(2)\nxs.length()'),
    ).toEqual(atXs);
  });

  it('is opened by a write of an element, or a lend of the field or an element', () => {
    for (const write of ['h->items[0] = 2', 'grow(&h->items)', 'bump(&h->items[0])']) {
      expect(
        demandsIn(`let xs = [1]\nconst h = new Hold{items: xs}\n${write}\nxs.length()`),
      ).toEqual(atXs);
    }
  });

  it('is opened through a part of a field, the demand at the value made', () => {
    expect(
      demandsIn(
        'let p = Pair{a: [1]}\nconst s = new State{pair: p}\nbump(&s->pair.a[0])\np.a.length()',
      ),
    ).toEqual({ codes: [codes.extra], spanTexts: ['p'] });
  });

  it('is no second holder once the variable lets go, or through a clone', () => {
    expect(
      demandsIn('let xs = [1]\nconst h = new Hold{items: xs}\nh->items.push(2)\nh->items.length()'),
    ).toEqual(none);
    expect(
      demandsIn(
        'let xs = [1]\nconst h = new Hold{items: clone(xs)}\nh->items.push(2)\nxs.length()',
      ),
    ).toEqual(none);
  });

  it('is a second holder through a value made of it, the demand at the part', () => {
    expect(
      demandsIn(
        'let xs = [1]\nconst h = new Rows{}\nh->rows = [xs]\nh->rows[0].push(2)\nxs.length()',
      ),
    ).toEqual(atXs);
  });

  it('is no second holder where it names state itself, a global', () => {
    expect(
      demandsIn('const h = new Hold{items: shared}\nh->items.push(2)\nshared.length()'),
    ).toEqual(none);
  });

  it('is no second holder where a temporary is handed to the callee keeping it', () => {
    expect(
      demandsIn('const h = new Hold{}\nkeepAndRun(h, [1], fn(): ())\nh->items.length()'),
    ).toEqual(none);
  });

  it('is demanded of a generic value written into two handles, at its first write', () => {
    // Cloning it there leaves the second write its last use, which moves it; the second write is
    // also the second keep in state, through the optional it is converted into, as it is where the
    // field holds a plain \`T\`.
    expect(
      demandsOf(`shared struct Lease { n: Int }
fn dispose(self: Lease): ()
shared struct Box<T> { value: T? = none }
fn link<T>(x: Box<T>, y: Box<T>, esc v: T):
  y->value = v
  x->value = v`),
    ).toEqual({ codes: [codes.extra, codes.twice], spanTexts: ['v', 'v'] });
    expect(
      demandsOf(`shared struct Box { value: Array<Int>? = none }
fn link(x: Box, y: Box, esc v: Array<Int>):
  y->value = v
  x->value = v`),
    ).toEqual({ codes: [codes.twice], spanTexts: ['v'] });
  });
});

describe('a value holding no node, read out of state', () => {
  const reading = (at: string) => `shared struct Bought { best: Array<Int> = [], at: Int = -1 }
struct Ran { best: Array<Int>, at: Int }
ista async fn buy(bought: Bought): bought->at = 3
ista async fn ran() -> Ran:
  const bought = new Bought{}
  const buying = buy(bought)
  Ran{best: clone(bought->best), at: ${at}}
`;

  it('shares nothing with it, nor does a value made with it inside', () => {
    expect(demandsOf(reading('bought->at'))).toEqual(none);
    expect(demandsOf(reading('1'))).toEqual(none);
  });

  // What is read is typed \`type\`, \`from\` a field of state or a part of one, into a value made
  // beside a clone of a list of that state.
  const typed = (type: string, initial: string, from = 'bought->at') =>
    demandsOf(`enum Mode { On, Off }
struct Point { x: Int, y: Int }
struct Mixed { n: Int, xs: Array<Int> }
shared struct Bought { at: ${type} = ${initial}, mixed: Mixed = Mixed{n: 0, xs: []}, nums: Array<Int> = [1] }
struct Ran { nums: Array<Int>, at: ${type} }
ista async fn buy(bought: Bought): bought->nums = [3]
ista async fn ran() -> Ran:
  const bought = new Bought{}
  const buying = buy(bought)
  Ran{nums: clone(bought->nums), at: ${from}}
`);

  it.each([
    ['Bool', 'false'],
    ['String', '""'],
    ['Float', '0.0'],
    ['Mode', 'Mode.On'],
    ['Point', 'Point{x: 0, y: 0}'],
    ['(Int, Bool)', '(0, true)'],
    ['Int?', 'none'],
  ])('shares nothing with it whatever its type, one that never copies: %s', (type, initial) => {
    expect(typed(type, initial)).toEqual(none);
  });

  it.each(['bought->mixed.n', 'bought->nums[0]', 'bought->nums.length()'])(
    'shares nothing with it read out of a part that holds one: %s',
    (from) => {
      expect(typed('Int', '0', from)).toEqual(none);
    },
  );

  it.each([
    ['Array<Int>', '[]'],
    ['Mixed', 'Mixed{n: 0, xs: []}'],
    ['Int | Array<Int>', '0'],
    ['(Int, Array<Int>)', '(0, [])'],
  ])('is a holder beside state where its type may hold one: %s', (type, initial) => {
    expect(typed(type, initial).codes).toEqual([codes.extra]);
  });

  it('leaves a value holding one a holder beside state', () => {
    expect(
      demandsOf(reading('bought->at').replace('clone(bought->best)', 'bought->best')).codes,
    ).toEqual([codes.extra]);
  });
});
