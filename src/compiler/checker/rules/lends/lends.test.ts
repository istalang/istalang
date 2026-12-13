import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

/** `body`, the statements of a function among `declarations`, as a module. */
function module(declarations: string, body: string): string {
  const indented = body
    .trim()
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
  return `${declarations.trim()}\n\nfn subject():\n${indented}\n`;
}

const swapping = `
struct Point { x: Int, y: Int }

fn swap(first: &Int, second: &Int):
  const kept = first
  first = second
  second = kept
`;

const codes = {
  overlap: checkerDiagnostics.placesOverlap.code,
  alias: checkerDiagnostics.handlesMayAlias.code,
  async: checkerDiagnostics.lentToAsync.code,
  throughAsync: checkerDiagnostics.lentThroughAsync.code,
  closure: checkerDiagnostics.lentPlaceWritten.code,
  written: checkerDiagnostics.lentRootWritten.code,
  toFunction: checkerDiagnostics.lentToFunction.code,
  noPlace: checkerDiagnostics.elementNoPlace.code,
};

describe('the places a call is passed by &', () => {
  it('may not overlap by path: one variable twice, or two elements of one container', () => {
    expect(reported(module(swapping, 'let a = 1\nswap(&a, &a)'))).toEqual({
      codes: [codes.overlap],
      spanTexts: ['a'],
    });
    expect(reported(module(swapping, 'let xs = [1, 2]\nswap(&xs[0], &xs[1])'))).toEqual({
      codes: [codes.overlap],
      spanTexts: ['xs[1]'],
    });
  });

  it('may be parts of one element that its path tells apart, or of two containers', () => {
    const body =
      'let points = [Point{x: 1, y: 2}]\nlet ys = [3]\nswap(&points[0].x, &points[0].y)\nswap(&points[0].x, &ys[0])';
    expect(reported(module(swapping, body))).toEqual(reportedNothing);
  });

  it('may not reach through two handles that may be one (S12)', () => {
    const declarations = `
struct Cart { n: Int }
shared struct User { cart: Cart }
fn both(a: &Cart, b: &Cart): a.n += b.n
`;
    const body =
      'const u = new User{cart: Cart{n: 1}}\nconst w = new User{cart: Cart{n: 2}}\nboth(&u->cart, &w->cart)';
    expect(reported(module(declarations, body))).toEqual({
      codes: [codes.alias],
      spanTexts: ['w->cart'],
    });
  });
});

describe('a place lent to a call', () => {
  it('is never lent to an async call, nor to a & parameter a sync callee passes on to one', () => {
    const text = `
ista async fn later(x: &Int): x += 1

ista fn starting(x: &Int):
  const started = later(&x)
  drop started

ista fn subject():
  let xs = [10]
  starting(&xs[0])
  let x = 1
  starting(&x)
  const direct = later(&xs[0])
  drop direct
`;
    expect(reported(text)).toEqual({
      codes: [codes.throughAsync, codes.async],
      spanTexts: ['xs[0]', 'xs[0]'],
    });
  });

  it('may not be written meanwhile by a closure the call is given, but may be read by one', () => {
    const declarations = `
fn setThenPeek(value: &Int, peek: fn() -> Int) -> Int:
  value = 5
  peek()
`;
    const reading =
      'let m = ["a": 1]\nconst peek = fn() -> Int: m["a"]\n_ = setThenPeek(&m["a"], peek)';
    expect(reported(module(declarations, reading))).toEqual(reportedNothing);
    const writing =
      'let m = ["a": 1]\nconst peek = fn() -> Int: { m = [:]; 0 }\n_ = setThenPeek(&m["a"], peek)';
    expect(reported(module(declarations, writing))).toEqual({
      codes: [codes.closure],
      spanTexts: ['m["a"]'],
    });
    const adding =
      'let m = ["a": 1]\nconst peek = fn() -> Int: { m["b"] = 2; 0 }\n_ = setThenPeek(&m["a"], peek)';
    expect(reported(module(declarations, adding))).toEqual({
      codes: [codes.closure],
      spanTexts: ['m["a"]'],
    });
  });

  it('may not be written through a handle that may hold it (S11)', () => {
    const declarations = `
struct Cart { n: Int }
shared struct State { cart: Cart }
fn reset(self: &Cart, state: State): state->cart = Cart{n: 0}
`;
    const body = 'const state = new State{cart: Cart{n: 1}}\nstate->cart.reset(state)';
    expect(reported(module(declarations, body))).toEqual({
      codes: [codes.written],
      spanTexts: ['state->cart'],
    });
  });

  it('may not be lent on to a function the caller passes, where that function writes it (S15)', () => {
    const declarations = `
fn updateAt(m: &Map<String, Array<Int>>, key: String, f: fn(&Array<Int>)): f(&m[key])
`;
    const writing = 'let m = ["a": [0]]\nupdateAt(&m, "a", fn(v): { m = [:]; v.push(1) })';
    expect(reported(module(declarations, writing))).toEqual({
      codes: [codes.toFunction],
      spanTexts: ['m'],
    });
    const pushing = 'let m = ["a": [0]]\nupdateAt(&m, "a", fn(v): v.push(1))';
    expect(reported(module(declarations, pushing))).toEqual(reportedNothing);
  });
});

describe('a closure given to a call that lends a place behind a handle', () => {
  const declarations = `
struct Cart { items: Array<Int>, n: Int }
shared struct User { cart: Cart }
fn viaClosure(x: &Int, f: fn()): f()
fn viaClosureOf(x: &Int, user: User, f: fn(User)): f(user)
`;
  const resetting = 'u->cart = Cart{items: [], n: 0}';

  it('may not write, through a handle it captures, the handle the place is behind', () => {
    const body = `const u = new User{cart: Cart{n: 1, items: [1]}}\nviaClosure(&u->cart.items[0], fn(): { ${resetting}; })`;
    expect(reported(module(declarations, body))).toEqual({
      codes: [codes.closure],
      spanTexts: ['u->cart.items[0]'],
    });
  });

  it('may not write it through a handle passed on to the closure', () => {
    const body =
      'const u = new User{cart: Cart{n: 1, items: [1]}}\nviaClosureOf(&u->cart.items[0], u, fn(v): { v->cart = Cart{items: [], n: 0}; })';
    expect(reported(module(declarations, body))).toEqual({
      codes: [codes.closure],
      spanTexts: ['u->cart.items[0]'],
    });
  });

  it('may read through the handle', () => {
    const body =
      'const u = new User{cart: Cart{n: 1, items: [1]}}\nviaClosure(&u->cart.items[0], fn(): { _ = u->cart.n; })';
    expect(reported(module(declarations, body))).toEqual(reportedNothing);
  });
});

describe('an element of a container other than an Array or a Map', () => {
  const grid = `
struct Row { x: Int, items: Array<Int> }
struct Grid { rows: Array<Row> }
fn op_index(self: Grid, key: Int) -> Row: self.rows[key]
fn op_setIndex(self: &Grid, key: Int, esc value: Row): self.rows[key] = value
fn bump(x: &Int): x += 1
`;

  it('is no place to pass by & or to open an unbounded node through', () => {
    const body = 'const g = Grid{rows: [Row{x: 1, items: [1]}]}\nbump(&g[0].x)\ng[0].items[0] = 2';
    expect(reported(module(grid, body))).toEqual({
      codes: [codes.noPlace, codes.noPlace],
      spanTexts: ['g[0]', 'g[0]'],
    });
  });

  it('is written back whole where an assignment opens nothing through it', () => {
    const body =
      'let g = Grid{rows: [Row{x: 1, items: [1]}]}\ng[0].x = 2\ng[0] = Row{x: 3, items: []}';
    expect(reported(module(grid, body))).toEqual(reportedNothing);
  });

  it("is no place for a type parameter's, whatever its instantiation", () => {
    const declarations = `
fn bump(x: &Int): x += 1
fn bumpFirst<C: Indexable<Int, Int> & IndexAssignable<Int, Int>>(c: &C): bump(&c[0])
`;
    expect(reported(module(declarations, 'let xs = [1]\nbumpFirst(&xs)'))).toEqual({
      codes: [codes.noPlace],
      spanTexts: ['c[0]'],
    });
  });

  it('is no place for a slice of an Array', () => {
    const declarations = 'fn clear(xs: &Array<Int>): xs = []';
    const body = 'const xs = [1, 2, 3]\nclear(&xs[0..2])';
    expect(reported(module(declarations, body))).toEqual({
      codes: [codes.noPlace],
      spanTexts: ['xs[0..2]'],
    });
  });
});
