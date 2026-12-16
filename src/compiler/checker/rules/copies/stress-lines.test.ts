import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { codes, demandsOf, none, orders } from './copies.test-kit.ts';

// The proposal's stress lines (25B, "Stress examples") as the proposal writes them, over the real
// std (`Inbox`, `Slot`, `time`), then as the demands decide them over the stand-ins of
// copies.test-kit.ts. Each line's verdict is normative: "fine" reports no copy demand, "error"
// reports the one named, at the span named.

/** What a verdict reads: the demands, and `unneeded` warnings. */
const verdictCodes = new Set([codes.extra, codes.uncaused, codes.twice, codes.unneeded]);

/** The demands (and `unneeded` warnings) `body` reports, as `[code, span text]`. */
function verdictOf(body: string) {
  const { codes: found, spanTexts } = reported(`${prelude}${body}\n`);
  return found.flatMap((code, at) =>
    verdictCodes.has(code) ? [[code, spanTexts[at]] as const] : [],
  );
}

const prelude = `import * as time from '/std/time'
import Inbox from '/std/inbox'
struct Line { n: Int }
struct Order { id: Int, lines: Array<Line> = [] }
shared struct Cart { items: Array<Line> = [] }
shared struct State { cart: Cart = new Cart{}, orders: Array<Order> = [] }
shared struct Outbox { sent: Array<Int> = [] }
fn send(self: Outbox, m: Int): self->sent.push(m)
fn log(items: Array<Line>): ()
ista async fn tick() -> Int: 1
ista async fn ship(o: Order) -> Int: 1
ista async fn render(rows: Array<Line>) -> Int: 1
`;

describe('the stress lines over the std', () => {
  it('S3: the second push of one value into one holder, then an element opened', () => {
    expect(
      verdictOf(`fn f(l: Line):
  const o = Order{id: 1}
  let seen: Array<Order> = []
  seen.push(o)
  seen.push(o)
  seen[0].lines.push(l)`),
    ).toEqual([[codes.twice, 'o']]);
  });

  it("S3's push of a value its caller holds is a second holder of it, once pushed", () => {
    expect(
      verdictOf(`fn f(o: Order, l: Line):
  let seen: Array<Order> = []
  seen.push(o)
  seen[0].lines.push(l)`),
    ).toEqual([[codes.extra, 'o']]);
  });

  it('S5: a value kept by a call, then opened', () => {
    expect(
      verdictOf(`fn f(slot: Slot<Order>, l: Line):
  let order = Order{id: 1}
  _ = slot.put(order)
  order.lines.push(l)`),
    ).toEqual([[codes.extra, 'order']]);
    expect(
      verdictOf(`fn f(slot: Slot<Order>, l: Line):
  let order = Order{id: 1}
  _ = slot.put(clone(order))
  order.lines.push(l)`),
    ).toEqual([]);
  });

  it('S6: a read of a Cart held across a send that writes an Outbox only is fine', () => {
    expect(
      verdictOf(`fn f(cart: Cart, outbox: Outbox, m: Int):
  const items = cart->items
  outbox.send(m)
  log(items)`),
    ).toEqual([]);
  });

  it('S10: what an inbox keeps again is a second holder of what it hands out', () => {
    expect(
      verdictOf(`fn f(inbox: Inbox<Order>, l: Line):
  const ps = inbox.pending()
  ps[0].lines.push(l)`),
    ).toEqual([[codes.extra, 'inbox.pending()']]);
  });

  it('S9: a loop over handle state across a wait writes clone on the sequence', () => {
    expect(
      verdictOf(`ista async fn f(state: State):
  for o in state->orders: _ = await ship(o)`),
    ).toEqual([[codes.extra, 'state->orders']]);
  });

  it('a for over a map the loop deletes from asks for clone (rule 2 table)', () => {
    expect(
      verdictOf(`fn f(m: &Map<Int, Int>):
  for (k, v) in m: m.delete(k)`).map(([code]) => code),
    ).toEqual([codes.extra]);
    expect(
      verdictOf(`fn f(m: &Map<Int, Int>):
  for (k, v) in clone(m): m.delete(k)`),
    ).toEqual([]);
  });

  it('S16: a named future losing a select lives on, holding what its call was given', () => {
    expect(
      verdictOf(`ista async fn f(r: Line):
  let rows = [r]
  const f = render(rows)
  _ = await select:
    case f: 1
    case time.delay(1s): 2
  rows.push(r)`).map(([code]) => code),
    ).toEqual([codes.extra]);
  });

  it("a clone at its source's let-go counts for nothing: the next copy is an error", () => {
    // rule 2: `let a = clone(xs)` at xs's last use, then `let b = a; b.push(1); print(a)`
    expect(
      verdictOf(`fn f() -> Int:
  const xs = [1]
  const a = clone(xs)
  let b = a
  b.push(1)
  a.length()`),
    ).toEqual([
      [codes.unneeded, 'clone(xs)'],
      [codes.extra, 'a'],
    ]);
  });

  it('a clone of a handle warns outside generic code, never inside it', () => {
    expect(
      verdictOf(`fn g(h: Outbox) -> Outbox:
  const y = clone(h)
  y`),
    ).toEqual([[codes.unneeded, 'clone(h)']]);
    expect(
      verdictOf(`fn g<T>(x: T) -> T:
  const y = clone(x)
  y`),
    ).toEqual([]);
  });

  it('a generic body counts a type parameter as holding an unbounded node', () => {
    expect(verdictOf('fn g<T>(x: T) -> (T, T): (x, x)').map(([code]) => code)).toEqual([
      codes.twice,
    ]);
  });
});

describe('a second holder the flow makes without a call', () => {
  const struct = 'struct L { n: Int }\nstruct O { lines: Array<L> = [] }\n';
  const handle = 'shared struct H { items: Array<Int> = [], nested: Array<Array<Int>> = [] }\n';

  it.each([
    [
      'an element of a local array read into a variable then written',
      'fn f():\n  const rows = [[1], [2]]\n  let c = rows[0]\n  c.push(3)\n  _ = rows.length()',
    ],
    [
      'an element of a local array of structs read then opened',
      `${struct}fn f(l: L):\n  const orders = [O{}]\n  let o = orders[0]\n  o.lines.push(l)\n  _ = orders.length()`,
    ],
    [
      'the item of a loop over a local array, changed',
      'fn f():\n  const rows = [[1], [2]]\n  for r in rows:\n    let c = r\n    c.push(3)\n  _ = rows.length()',
    ],
    [
      'one value kept in two fields of a handle',
      `${handle}fn f():\n  const xs = [1]\n  const h = new H{}\n  h->items = xs\n  h->nested = [xs]\n  h->items.push(2)`,
    ],
    [
      'one value pushed twice into a handle field',
      `${handle}fn f():\n  const o = [1]\n  const h = new H{}\n  h->nested.push(o)\n  h->nested.push(o)\n  h->nested[0].push(2)`,
    ],
    [
      'a field of a local struct kept in handle state, then written',
      `${handle}struct W { items: Array<Int> = [] }\nfn f():\n  let w = W{items: [1]}\n  const h = new H{}\n  h->items = w.items\n  w.items.push(2)`,
    ],
  ])('%s is a demand', (_name, body) => {
    expect(verdictOf(body).map(([code]) => code)).not.toEqual([]);
  });
});

// S1–S10, S13, S16–S19, S22–S24, S26 and S27 over the stand-ins.
describe('the stress lines over the stand-ins', () => {
  it('S1: a pair of a value and its clone', () => {
    // The summary relates each part of the result apart: `.1` only shares with `xs`.
    expect(
      demandsOf(`fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))
fn f():
  let (a, b) = pair([1])
  a.push(2)
  _ = b`).codes,
    ).toEqual([]);
  });

  it.each([
    ['a pair of one value twice', '(xs, xs)', 'let (a, b) = pair([1])\n  a.push(2)\n  _ = b'],
    [
      'the whole pair, still held',
      '(xs, clone(xs))',
      'let r = pair([1])\n  let a = r.0\n  a.push(2)\n  _ = r.1',
    ],
    [
      'the whole pair, still holding its cloned part',
      '(xs, clone(xs))',
      'let r = pair([1])\n  let b = r.1\n  b.push(2)\n  _ = r.1',
    ],
  ])('S1, apart from %s: a second holder of the part written', (_case, made, body) => {
    expect(
      demandsOf(`fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): ${made}
fn f():
  ${body}`).codes.filter((code) => code === codes.extra || code === codes.uncaused),
    ).not.toEqual([]);
  });

  it('S1, apart from parts holding one value the callee made', () => {
    expect(
      demandsOf(`fn twoRoots() -> (Array<Array<Int>>, Array<Array<Int>>):
  const x = [1]
  let a = [[0]]
  let b = [[0]]
  a.push(x)
  b.push(x)
  (a, b)
fn f() -> Int:
  let (a, b) = twoRoots()
  b.push([2])
  a[1].push(5)
  b.length()`).codes.filter((code) => code === codes.extra || code === codes.uncaused),
    ).not.toEqual([]);
  });

  it('S1, apart from a witness alternative whose parts are unknown', () => {
    const witnesses = `trait Paired { fn pair(self: Self, xs: Array<Int>) -> (Array<Int>, Array<Int>) }
struct A { n: Int = 0 }
struct B { n: Int = 0 }
fn kept<T>(t: T) -> T: t
fn pair(self: A, xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))
fn pair(self: B, xs: Array<Int>) -> (Array<Int>, Array<Int>): kept((clone(xs), xs))
`;
    const written = (receiver: string) =>
      demandsOf(`${witnesses}fn f(u: ${receiver}, xs: Array<Int>) -> Int:
  let (a, b) = u.pair(xs)
  b.push(1)
  xs.length() + a.length()`).codes.filter(
        (code) => code === codes.extra || code === codes.uncaused,
      );
    expect(written('B')).not.toEqual([]);
    expect(written('A | B')).not.toEqual([]);
  });

  it('a read of state through a choice, held across code nobody sees, at the read', () => {
    expect(
      demandsOf(`${orders}shared struct Box { lines: Array<Line>? = none }
fn f(b: Box, key: inert fn(Int) -> Int) -> Int:
  const before = b->lines ?? []
  const k = key(1)
  before.length() + k`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['b->lines ?? []'] });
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
