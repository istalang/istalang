import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { codes, demandsOf, none } from './copies.test-kit.ts';

// Who holds a node, as the `nodes` grain finds it and `rules/copies/` takes it (plan P4e): each
// case is one of the flow patterns copies used to narrow by itself (a loop's cursor, a handle's
// state, a value made here, a part read out, a clone and its partners, what one variable was kept
// in alike, a closure's captures), now settled by the grain's provenance, with its verdict.

const extra = (...spanTexts: string[]) => ({ codes: spanTexts.map(() => codes.extra), spanTexts });

const handle = 'shared struct H { items: Array<Int> = [] }\n';
const box = 'struct B { a: Array<Int> }\n';

describe('a loop cursor holds what it iterates', () => {
  it('while the loop runs, so a write to the iterated value inside is a demand', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let ys = [1, 2]
  for y in ys: ys.push(y)
  ys.length()`),
    ).toEqual(extra('ys'));
  });

  it('no more once the loop is over', () => {
    expect(
      demandsOf(`fn log(n: Int): ()
fn f() -> Int:
  let ys = [1, 2]
  for y in ys: log(y)
  ys.push(3)
  ys.length()`),
    ).toEqual(none);
  });

  it('of another value, a clone written inside, is no holder of the written one', () => {
    expect(
      demandsOf(`fn f(xs: Array<Int>) -> Int:
  let ys = clone(xs)
  for y in xs: ys.push(y)
  ys.length()`),
    ).toEqual(none);
  });

  it('over a handle’s state holds that state, written through the handle inside', () => {
    expect(
      demandsOf(`${handle}fn f(h: H) -> Int:
  for y in h->items: h->items.push(y)
  0`),
    ).toEqual(extra('h->items'));
  });
});

describe('a handle’s state', () => {
  it('read into a variable holds it, which a write through the handle copies', () => {
    expect(
      demandsOf(`${handle}fn f(h: H) -> Int:
  const before = h->items
  h->items.push(1)
  before.length()`),
    ).toEqual(extra('h->items'));
  });

  it('read as a clone leaves the write its only holder', () => {
    expect(
      demandsOf(`${handle}fn f(h: H) -> Int:
  const before = clone(h->items)
  h->items.push(1)
  before.length()`),
    ).toEqual(none);
  });

  it('given a value kept in it holds it: the writer of the kept value is a demand', () => {
    expect(
      demandsOf(`${handle}fn f(h: H) -> Int:
  let xs = [1]
  h->items = xs
  xs.push(2)
  0`),
    ).toEqual(extra('xs'));
  });

  it('given a value by a call keeping it (`esc`) is the same', () => {
    expect(
      demandsOf(`${handle}fn put(self: H, esc xs: Array<Int>): self->items = xs
fn f(h: H) -> Int:
  let xs = [1]
  h.put(xs)
  xs.push(2)
  0`),
    ).toEqual(extra('xs'));
  });
});

describe('a value made here', () => {
  it('that never escaped has no other holder, a call only reading it included', () => {
    expect(
      demandsOf(`${handle}fn peek(self: H, xs: Array<Int>) -> Int: xs.length()
fn f(h: H) -> Int:
  let xs = [1]
  const n = h.peek(xs)
  xs.push(2)
  n`),
    ).toEqual(none);
  });

  it('put in a tuple is held by it', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [1]
  const t = (xs, 2)
  xs.push(3)
  t.0.length()`),
    ).toEqual(extra('xs'));
  });

  it('read back out of its owner, a part is held by the owner while it lives', () => {
    expect(
      demandsOf(`${box}fn f() -> Int:
  let b = B{a: [1]}
  let a = b.a
  a.push(1)
  b.a.length()`),
    ).toEqual(extra('b.a'));
  });
});

describe('a part read out of a holder alive on', () => {
  it('is held by it, and by the value read from', () => {
    expect(
      demandsOf(`${box}fn f(b: B) -> Int:
  let a = b.a
  a.push(1)
  0`),
    ).toEqual(extra('b.a'));
  });

  it('is no more held by what it was moved out of', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [[1], [2]]
  let last = xs.pop() ?? []
  last.push(3)
  last.length() + xs.length()`),
    ).toEqual(none);
  });

  it('of a global is held by the global alone, which a clone stands apart from', () => {
    expect(
      demandsOf(`const grid: Array<Array<Int>> = [[1], [2]]
fn f() -> Int:
  let g = clone(grid)
  g[0].push(5)
  g[0].length() + grid[0].length()`),
    ).toEqual(none);
  });
});

describe('a clone and its partners', () => {
  it('a part made by clone is no holder of what it was cloned from', () => {
    expect(
      demandsOf(`struct B { a: Array<Int>, b: Array<Int> }
fn f(xs: Array<Int>) -> Int:
  let b = B{a: clone(xs), b: []}
  b.a.push(1)
  xs.length() + b.a.length()`),
    ).toEqual(none);
  });

  it('written through the clone, beside a plain holder of its source, copies with a cause', () => {
    expect(
      demandsOf(`fn f() -> Int:
  const xs = [1]
  const a = xs
  let b = clone(xs)
  b.push(2)
  xs.length() + a.length() + b.length()`),
    ).toEqual(none);
  });

  it('written through the source, beside a plain holder of it, copies with none', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [1]
  const a = xs
  const b = clone(xs)
  xs.push(2)
  xs.length() + a.length() + b.length()`),
    ).toEqual(extra('xs'));
  });

  // A test build shares no cause between a clone's result and a plain copy of it: the write copies
  // for that second holder with no `clone` between them ("A write copied an array another holder
  // shares, no `clone` making either").
  it("a clone's result, shared plain by a second variable, is a holder a write through the clone copies for", () => {
    expect(
      demandsOf(`fn f() -> Int:
  const xs = [1]
  let b = clone(xs)
  let d = b
  b.push(2)
  xs.length() + d.length() + b.length()`),
    ).toEqual(extra('b'));
  });

  it("a global's clone, shared plain by a second variable, is such a holder as well", () => {
    expect(
      demandsOf(`const grid: Array<Array<Int>> = [[1], [2]]
fn f() -> Int:
  let g = clone(grid)
  let h = g
  g.push([7])
  h.length() + grid[0].length()`),
    ).toEqual(extra('g'));
  });

  it('a part a clone was written into, written through, copies with that clone as its cause', () => {
    expect(
      demandsOf(`struct R { rows: Array<Array<Int>> }
fn f(base: Array<Array<Int>>) -> Int:
  let v = R{rows: []}
  v.rows = clone(base)
  v.rows[0].push(1)
  v.rows.length() + base.length()`),
    ).toEqual(none);
  });

  it('items a call gives out of a clone, and the source’s own, copy with that clone as cause', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [[1], [2], [3]]
  let ys = clone(xs)[1..]
  ys[0].push(4)
  xs[2].push(5)
  ys.length() + xs.length()`),
    ).toEqual(none);
  });

  it("a part read out of a clone's result by a plain variable is a holder a write to the part copies for", () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [[1], [2]]
  let g = clone(xs)
  let h = g[0]
  g[0].push(5)
  h.length() + xs[0].length()`).codes,
    ).toEqual([codes.extra]);
  });

  it('a source that then plainly keeps a part of its clone holds it as any holder does', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let base = [[1], [2]]
  const x = clone(base)
  base.push(x[0])
  x[0].push(1)
  base.length() + x.length()`).codes,
    ).toEqual([codes.extra]);
  });

  it('items a clone gave, kept in arrays made here, leave those arrays nodes of their own', () => {
    const { codes: found } = reported(`fn f(xs: Array<Array<Int>>) -> Int:
  let long: Array<Array<Int>> = []
  let short: Array<Array<Int>> = []
  for each in clone(xs):
    if each.length() > 1: long.push(each)
    else: short.push(each)
  long.length() + short.length()`);
    expect(found.filter((code) => code === codes.causes || code === codes.paid)).toEqual([]);
  });

  it('a sibling part made of the source itself stays apart from the cloned one', () => {
    expect(
      demandsOf(`struct B { a: Array<Int>, b: Array<Int> }
fn f(xs: Array<Int>) -> Int:
  let b = B{a: clone(xs), b: xs}
  b.a.push(1)
  b.b.length()`),
    ).toEqual(none);
  });
});

describe('one value kept in two holders alike', () => {
  it('is held by each, the writer of the value a demand', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [1]
  let a: Array<Array<Int>> = []
  let b: Array<Array<Int>> = []
  a.push(xs)
  b.push(xs)
  xs.push(3)
  a.length()`),
    ).toEqual(extra('xs'));
  });
});

describe('a closure', () => {
  it('captures its variable’s storage, no second holder of its value', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [1]
  const g = fn() -> Int: xs.length()
  xs.push(2)
  g()`),
    ).toEqual(none);
  });

  it('holds what a second variable captured by it holds', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [1]
  let a = xs
  const g = fn() -> Int: a.length()
  xs.push(2)
  g()`),
    ).toEqual(extra('xs'));
  });
});

describe('a read of a variable at a name reaching a disposable', () => {
  const lease = 'shared struct L { n: Int }\nfn dispose(self: L): ()\n';

  it('holds its value to its statement’s end, so a write into it there copies', () => {
    expect(demandsOf(`${lease}fn poke(row: &Array<L>): row[1] = row[0]`)).toEqual(extra('row'));
  });

  it('lets go at its own statement’s end, before a later one writes it', () => {
    expect(
      demandsOf(`${lease}fn poke(row: &Array<L>):
  const first = row[0]
  row[1] = first`),
    ).toEqual(none);
  });
});
