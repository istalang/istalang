import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnoseModule } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

// The copy demands (proposal 25B, rule 2): the proposal's example, and the stress lines the demands
// decide (S1–S10, S13, S16–S19, S22–S24, S26, S27), each with its stated verdict.

const codes = {
  extra: checkerDiagnostics.extraHolder.code,
  uncaused: checkerDiagnostics.uncausedCopy.code,
  twice: checkerDiagnostics.keptTwice.code,
  unneeded: checkerDiagnostics.unneededClone.code,
  causes: checkerDiagnostics.cloneCausesCopy.code,
  paid: checkerDiagnostics.copyCausedByClone.code,
};

const demands = new Set([codes.extra, codes.uncaused, codes.twice]);

/** The demands `source` reports, by code and span text, marks and warnings left out. */
function demandsOf(source: string) {
  const { codes: found, spanTexts } = reported(source);
  const kept = found.flatMap((code, index) => (demands.has(code) ? [index] : []));
  return {
    codes: kept.map((index) => found[index]),
    spanTexts: kept.map((index) => spanTexts[index]),
  };
}

const none = { codes: [], spanTexts: [] };

const orders = `
struct Line { n: Int }
struct Order { id: Int, lines: Array<Line> = [] }
shared struct Slot { order: Order? = none }
fn put(self: Slot, esc order: Order): self->order = order
shared struct Cart { items: Array<Line> = [] }
shared struct State { cart: Cart = Cart{}, orders: Array<Order> = [] }
fn log(n: Int): ()
`;

describe('a second holder of a value a write copies', () => {
  it('is an error where it appears, the example', () => {
    expect(
      demandsOf(`fn f():
  let xs = [1, 2, 3]
  let ys = xs
  ys.push(4)
  xs.push(5)`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
  });

  it('is no error once the first lets go, or with a clone', () => {
    expect(
      demandsOf(`fn f() -> Array<Int>:
  let xs = [1, 2, 3]
  let ys = xs
  ys.push(4)
  ys`),
    ).toEqual(none);
    expect(
      demandsOf(`fn f() -> Array<Int>:
  let xs = [1, 2, 3]
  let zs = clone(xs)
  zs.push(6)
  xs`),
    ).toEqual(none);
  });

  it('kept by a call while the caller opens it (S5)', () => {
    expect(
      demandsOf(`${orders}fn f(slot: Slot, l: Line):
  let order = Order{id: 1}
  slot.put(order)
  order.lines.push(l)`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['order'] });
  });

  it('read through a handle and held across a wait (S7, S8)', () => {
    expect(
      demandsOf(`${orders}fn itemsOf(c: Cart) -> Array<Line>: c->items
ista async fn tick(): ()
ista async fn f(c: Cart):
  const items = c->items
  await tick()
  log(items.length())`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['c->items'] });
    expect(
      demandsOf(`${orders}fn itemsOf(c: Cart) -> Array<Line>: c->items
ista async fn tick(): ()
ista async fn f(c: Cart):
  const items = itemsOf(c)
  await tick()
  log(items.length())`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['itemsOf(c)'] });
  });

  it('is no error where nothing may open it meanwhile (S6, S27)', () => {
    expect(
      demandsOf(`${orders}fn f(c: Cart, rows: Array<Line>):
  const items = c->items
  const totals = rows.map(fn r: r.n)
  log(items.length() + totals.length())`),
    ).toEqual(none);
  });

  it('an element read out stays apart from the collection (S4)', () => {
    expect(
      demandsOf(`${orders}fn f(orders: Array<Order>, o: Order) -> Array<Order>:
  let all = clone(orders)
  const big = all.find(fn x: x.id > 1)
  all.push(o)
  log(big?.id ?? 0)
  all`),
    ).toEqual(none);
  });

  it('a result fresh at the top copies nothing (S17)', () => {
    expect(
      demandsOf(`${orders}fn f(users: Array<Order>, a: Order) -> Array<Order>:
  let active = users.filter(fn u: u.id > 0)
  active.push(a)
  active`),
    ).toEqual(none);
  });
});

describe('a holder lets go by rule 3', () => {
  it('a variable reaching a disposable holds its parts to its block end', () => {
    expect(
      demandsOf(`shared struct Res { n: Int = 0 }
ista fn dispose(self: Res): ()
struct Both { r: Res, xs: Array<Int> }
ista fn f(r: Res) -> Int:
  let a = Both{r: r, xs: [1]}
  let b = a.xs
  b.push(2)
  b.length()`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['a.xs'] });
  });

  it('one value kept by two holders is two holders', () => {
    expect(
      demandsOf(`fn f():
  const x = [1]
  let a = [[0]]
  let b = [[0]]
  a.push(x)
  b.push(x)
  a[1].push(5)
  _ = b.length()`).codes,
    ).not.toEqual([]);
  });
});

describe('the stress lines', () => {
  it('S1: a pair of a value and its clone is an uncaused copy, conservatively', () => {
    // The proposal's verdict is "fine". A summary relates the whole result to its inputs, not each
    // part, so the caller can't tell `.1` came from `clone` (docs/work/visible-copies/debts.md).
    expect(
      demandsOf(`fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))
fn f():
  let (a, b) = pair([1])
  a.push(2)
  _ = b`).codes,
    ).toEqual([codes.uncaused]);
  });

  it('S9: a loop over handle state across a wait', () => {
    expect(
      demandsOf(`${orders}ista async fn ship(o: Order): ()
ista async fn f(state: State):
  for o in state->orders: await ship(o)`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['state->orders'] });
    expect(
      demandsOf(`${orders}ista async fn ship(o: Order): ()
ista async fn f(state: State):
  for o in clone(state->orders): await ship(o)`),
    ).toEqual(none);
  });

  it('S10: a result the callee keeps holding, opened', () => {
    expect(
      demandsOf(`${orders}shared struct Box { all: Array<Order> = [] }
fn pending(self: Box) -> Array<Order>: self->all
fn f(box: Box, l: Line):
  let ps = pending(box)
  ps[0].lines.push(l)`).codes,
    ).toEqual([codes.extra]);
  });

  it('S13: a call writing a global input asks nothing', () => {
    expect(
      demandsOf(`${orders}transient let current: Cart = new Cart{}
fn now() -> Cart: current
fn clearCart(c: Cart): c->items = []
fn f(): clearCart(now())`),
    ).toEqual(none);
  });

  it('S16: a future holding what its call was given', () => {
    expect(
      demandsOf(`${orders}ista async fn render(rows: Array<Line>): ()
ista async fn f(r: Line):
  let rows = [r]
  const f = render(rows)
  rows.push(r)
  await f`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['rows'] });
  });

  it('S18: a result holding the parts of an input', () => {
    expect(
      demandsOf(`${orders}fn f(orders: Array<Order>, l: Line):
  let ls = orders.map(fn(o): o.lines)
  ls[0].push(l)
  log(orders.length())`).codes,
    ).toEqual([codes.extra]);
  });

  it('S19, S22, S26: callbacks and in-place writes ask nothing', () => {
    expect(
      demandsOf(`${orders}fn f(rows: Array<Line>) -> Array<Line>:
  rows.reduce([], fn(acc, r): { acc.push(r); acc })`).codes,
    ).toEqual([]);
    expect(
      demandsOf(`shared struct Node { edges: Array<Int> = [] }
fn f(n: Node): n->edges.sort()`),
    ).toEqual(none);
    expect(demandsOf('fn f(xs: &Array<Int>): xs.swapAt(0, 1)')).toEqual(none);
  });

  it('S24: a callback given handle state it may change', () => {
    expect(demandsOf(`${orders}fn each(c: Cart, f: fn(Array<Line>)): f(c->items)`)).toEqual({
      codes: [codes.extra],
      spanTexts: ['c->items'],
    });
  });

  it('S23: a callback neither keeping nor opening what it is given', () => {
    expect(
      demandsOf(`fn fold<T, A>(xs: Array<T>, mut acc: A, f: fn(A, T)) -> A:
  const first = acc
  f(acc, xs[0])
  first`),
    ).toEqual(none);
  });
});

describe('a value kept twice', () => {
  it('in one holder is an error at the second keep (S2, S3)', () => {
    expect(
      demandsOf(`${orders}fn f(o: Order) -> Array<Order>:
  let batch: Array<Order> = []
  batch.push(o)
  batch.push(o)
  batch`).codes,
    ).toEqual([codes.twice]);
    expect(demandsOf('fn f(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, xs)').codes).toEqual([
      codes.twice,
    ]);
    expect(
      demandsOf(`fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))
fn f():
  let (a, b) = pair([1])
  a.push(2)`),
    ).toEqual(none);
  });

  it('is no error for the item of each pass of a loop', () => {
    expect(
      demandsOf(`${orders}fn f(all: Array<Order>) -> Array<Order>:
  let out: Array<Order> = []
  for o in all: out.push(o)
  out`),
    ).toEqual(none);
  });
});

describe('a clone', () => {
  it('causing a copy is marked at the clone and at the write paying it', () => {
    const main = `fn f() -> Array<Int>:
  const xs = [1, 2, 3]
  let zs = clone(xs)
  zs.push(6)
  xs`;
    const { diagnostics } = diagnoseModule(stdProgramOf({ main }), idOf('main'));
    const marks = diagnostics.flatMap(({ code, span }) =>
      code === codes.causes || code === codes.paid
        ? [[code, main.slice(span.start, span.end)]]
        : [],
    );
    expect(marks).toEqual([
      [codes.causes, 'clone(xs)'],
      [codes.paid, 'zs.push(6)'],
    ]);
  });

  it('of a value at its last use is a warning', () => {
    expect(
      reported(`fn f() -> Array<Int>:
  const xs = [1]
  const ys = clone(xs)
  ys`).codes,
    ).toEqual([codes.unneeded]);
  });
});
