import { describe, expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

// The proposal's stress lines (25B, "Stress examples") as the proposal writes them, over the real
// std (`Inbox`, `Slot`, `time`), not the stand-ins copies.test.ts declares. Each line's verdict is
// normative: "fine" reports no copy demand, "error" reports the one named, at the span named.

const demandCodes = new Set<number>([
  checkerDiagnostics.extraHolder.code,
  checkerDiagnostics.uncausedCopy.code,
  checkerDiagnostics.keptTwice.code,
]);
const { extraHolder, keptTwice, unneededClone } = checkerDiagnostics;

/** The demands (and `unneeded` warnings) `body` reports, as `[code, span text]`. */
function verdictOf(body: string) {
  const { codes, spanTexts } = reported(`${prelude}${body}\n`);
  return codes.flatMap((code, at) =>
    demandCodes.has(code) || code === unneededClone.code ? [[code, spanTexts[at]] as const] : [],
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

describe('the stress lines', () => {
  it('S3: the second push of one value into one holder, then an element opened', () => {
    expect(
      verdictOf(`fn f(l: Line):
  const o = Order{id: 1}
  let seen: Array<Order> = []
  seen.push(o)
  seen.push(o)
  seen[0].lines.push(l)`),
    ).toEqual([[keptTwice.code, 'o']]);
  });

  it("S3's push of a value its caller holds is a second holder of it, once pushed", () => {
    expect(
      verdictOf(`fn f(o: Order, l: Line):
  let seen: Array<Order> = []
  seen.push(o)
  seen[0].lines.push(l)`),
    ).toEqual([[extraHolder.code, 'o']]);
  });

  it('S5: a value kept by a call, then opened', () => {
    expect(
      verdictOf(`fn f(slot: Slot<Order>, l: Line):
  let order = Order{id: 1}
  _ = slot.put(order)
  order.lines.push(l)`),
    ).toEqual([[extraHolder.code, 'order']]);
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
    ).toEqual([[extraHolder.code, 'inbox.pending()']]);
  });

  it('S9: a loop over handle state across a wait writes clone on the sequence', () => {
    expect(
      verdictOf(`ista async fn f(state: State):
  for o in state->orders: _ = await ship(o)`),
    ).toEqual([[extraHolder.code, 'state->orders']]);
  });

  it('a for over a map the loop deletes from asks for clone (rule 2 table)', () => {
    expect(
      verdictOf(`fn f(m: &Map<Int, Int>):
  for (k, v) in m: m.delete(k)`).map(([code]) => code),
    ).toEqual([extraHolder.code]);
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
    ).toEqual([extraHolder.code]);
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
      [unneededClone.code, 'clone(xs)'],
      [extraHolder.code, 'a'],
    ]);
  });

  it('a clone of a handle warns outside generic code, never inside it', () => {
    expect(
      verdictOf(`fn g(h: Outbox) -> Outbox:
  const y = clone(h)
  y`),
    ).toEqual([[unneededClone.code, 'clone(h)']]);
    expect(
      verdictOf(`fn g<T>(x: T) -> T:
  const y = clone(x)
  y`),
    ).toEqual([]);
  });

  it('a generic body counts a type parameter as holding an unbounded node', () => {
    expect(verdictOf('fn g<T>(x: T) -> (T, T): (x, x)').map(([code]) => code)).toEqual([
      keptTwice.code,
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
