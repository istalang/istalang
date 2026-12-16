import { describe, expect, it } from 'vitest';
import { runtimeImport } from '../../../../../test/main-runs.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnoseModule } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { codes, demandsOf, none } from './copies.test-kit.ts';

// The copy demands (proposal 25B, rule 2): the proposal's example, and the stress lines the demands
// decide (S1–S10, S13, S16–S19, S22–S24, S26, S27), each with its stated verdict.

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

  it.each([
    ['a field', 'c->items', 'grow'],
    ['a field of a field', 'c->inner.items', 'grow'],
    ['a field, through a call of a call', 'c->items', 'growing'],
  ])('read out of handle state a call changes in place: %s', (_, read, call) => {
    const grow = `struct Inner { items: Array<Int> = [] }
shared struct Box { items: Array<Int> = [], inner: Inner = Inner{} }
fn grow(c: Box):
  c->items.push(1)
  c->inner.items.push(1)
fn growing(c: Box): grow(c)
`;
    expect(
      demandsOf(`${grow}fn f(c: Box) -> Int:
  const items = ${read}
  ${call}(c)
  items.length()`),
    ).toEqual({ codes: [codes.extra], spanTexts: [read] });
    expect(
      demandsOf(`${grow}fn f(c: Box) -> Int:
  const items = clone(${read})
  ${call}(c)
  items.length()`),
    ).toEqual(none);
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

  it('is none of what state holds for an array made here, read again past a loop', () => {
    expect(
      demandsOf(`struct Node { n: Int, children: Array<Node> = [] }
shared struct Group { nodes: Array<Node> = [] }
const pool = Group{}
fn draw(tick: fn() -> Int) -> Node:
  let nodes: Array<Node> = []
  for i in 0..2: {
    const got = pool->nodes
    for node in got: nodes.push(node)
    _ = tick()
  }
  Node{n: 1, children: nodes}`),
    ).toEqual(none);
  });

  it('is none of what a weak reference gives for an array made here', () => {
    expect(
      demandsOf(`shared struct Job { n: Int }
fn dispose(self: Job): ()
fn f(weak: WeakRef<Job>, items: Array<Int>) -> Array<Int>:
  let kept: Array<Int> = []
  for i in items:
    if weak.deref() is Job as job: kept.push(i + job.n)
  kept`),
    ).toEqual(none);
  });

  it('is none of what state holds for an array made here a closure captured, past a call', () => {
    expect(
      demandsOf(`struct Node { n: Int, children: Array<Node> = [] }
shared struct Group { nodes: Array<Node> = [] }
const pool = Group{}
fn draw(tick: fn() -> Int) -> Node:
  let nodes: Array<Node> = []
  const f = fn() -> Int: nodes.length()
  for i in 0..2: {
    const got = pool->nodes
    for node in got: nodes.push(node)
    _ = tick()
  }
  Node{n: f(), children: nodes}`),
    ).toEqual(none);
  });
});

describe('a lent element a callee reassigns', () => {
  it('opens what holds it, as a write there does', () => {
    expect(
      demandsOf(`fn set(x: &Int): x = 5
fn f() -> Int:
  let xs = [1, 2]
  const ys = xs
  set(&xs[0])
  ys[0] + xs[0]`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
  });

  it("is no write into a container where it is a captured variable's cell", () => {
    expect(
      demandsOf(`struct Acc { items: Array<Int>, seen: Map<String, Int> }
fn f(next: fn() -> Int) -> Int:
  let acc = Acc{items: [], seen: [:]}
  const adder = fn(n: Int): { acc.items.push(n); acc.seen[String(n)] = next() }
  adder(1)
  acc.items.length()`),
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

  it('two collections one variable is kept in hold an item alike, never each other', () => {
    expect(
      demandsOf(`struct Line { n: Int, tags: Array<Int> = [] }
fn split(xs: Array<Line>, mut left: Array<Line>, mut right: Array<Line>, k: Int):
  for each in clone(xs):
    if each.n == k: left.push(each)
    else: right.push(each)`),
    ).toEqual(none);
  });

  it('a held read reaching a disposable holds its old value to its release', () => {
    expect(
      demandsOf(`shared struct Lease { name: String }
ista fn dispose(self: Lease): ()
ista fn size(xs: Array<Lease>, n: Int) -> Int: n
fn grown<T>(xs: &Array<T>, esc x: T) -> Int:
  xs.push(x)
  xs.length()
ista fn f() -> Int:
  let xs = [new Lease{name: "a"}]
  let ys = xs
  const n = size(xs, { xs = []; 0 }) + grown(&ys, new Lease{name: "b"})
  n`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
  });

  it('a closure holds what it captured while it lives, a captured cell its own variable', () => {
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [1]
  let a = xs
  const g = fn() -> Int: a.length()
  xs.push(1)
  g()`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
    expect(
      demandsOf(`fn f() -> Int:
  let xs = [1]
  fn g() -> Int:
    xs.push(2)
    10
  xs.push(g())
  xs.length()`),
    ).toEqual(none);
  });
});

describe('the stress lines', () => {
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

describe('a value sent to another instance', () => {
  const sending = `${runtimeImport}
ista async fn echo(xs: Array<Int>) -> Array<Int>: xs
`;

  it('is a copy the send makes, so its sender writes it after with no clone (§17.1)', () => {
    expect(
      demandsOf(`${sending}ista async fn f() -> Array<Int>:
  let xs = [1]
  const sent = xs
  const spawned = spawn echo(sent)
  const isolated = runtime.isolate echo(sent)
  xs.push(2)
  xs`),
    ).toEqual(none);
  });

  it('is still held where a function keeps the function it sends later', () => {
    expect(
      demandsOf(`${sending}ista async fn later(esc f: sendable ista async fn() -> Array<Int>) -> Instance<Array<Int>>:
  await runtime.commit()
  spawn(f)
ista async fn f() -> Array<Int>:
  let xs = [1]
  const sent = xs
  const pending = later(fn(): echo(sent))
  xs.push(2)
  xs`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
  });
});

/** The marks of the copies `main`'s clones cause, by code and span text. */
function cloneMarksOf(main: string) {
  const { diagnostics } = diagnoseModule(stdProgramOf({ main }), idOf('main'));
  return diagnostics.flatMap(({ code, span }) =>
    code === codes.causes || code === codes.paid ? [[code, main.slice(span.start, span.end)]] : [],
  );
}

describe('a clone', () => {
  it('causing a copy is marked at the clone and at the write paying it', () => {
    expect(
      cloneMarksOf(`fn f() -> Array<Int>:
  const xs = [1, 2, 3]
  let zs = clone(xs)
  zs.push(6)
  xs`),
    ).toEqual([
      [codes.causes, 'clone(xs)'],
      [codes.paid, 'zs.push(6)'],
    ]);
  });

  it('written into its own source causes the copy of the source', () => {
    expect(
      cloneMarksOf(`fn f() -> Array<Int>:
  let xs = [1, 2, 3]
  xs[1..2] = clone(xs)
  xs`),
    ).toEqual([
      [codes.paid, 'xs[1..2]'],
      [codes.causes, 'clone(xs)'],
    ]);
  });

  it('of a value at its last use, handing its node on, leaves an earlier holder its demand', () => {
    expect(
      demandsOf(`fn f() -> Array<Int>:
  const xs = [1]
  const a = xs
  let b = clone(xs)
  b.push(2)
  a`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
  });

  it('written later into a parameter leaves what the parameter was given uncloned', () => {
    expect(
      demandsOf(`fn f(mut xs: Array<Int>, ys: Array<Int>) -> Array<Int>:
  let t = xs
  xs.push(1)
  xs = clone(ys)
  t.push(xs.length())
  t`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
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

const signatures = `
struct S { n: Int }
ista async fn tick(): ()
ista async fn one() -> S: S{n: 1}
ista async fn later(sigs: &Array<S>):
  await tick()
  sigs.push(S{n: 1})
`;

describe('a future given a place by `&`', () => {
  it('holds its storage, no second holder of its value', () => {
    expect(
      demandsOf(`${signatures}ista async fn collect(sigs: &Array<S>): sigs.push(S{n: 1})
ista async fn f() -> Array<S>:
  let sigs: Array<S> = []
  const a = collect(&sigs)
  const b = collect(&sigs)
  await a
  await b
  sigs`),
    ).toEqual(none);
  });

  it('holds its value where its frame holds a copy at a wait', () => {
    expect(
      demandsOf(`${signatures}ista async fn count(sigs: &Array<S>) -> Int:
  const t = sigs
  await tick()
  t.length()
ista async fn f() -> Array<S>:
  let sigs: Array<S> = []
  const a = count(&sigs)
  sigs.push(S{n: 1})
  await a
  sigs`),
    ).toEqual({ codes: [codes.uncaused], spanTexts: ['sigs.push(S{n: 1})'] });
  });

  it('opens it where its caller waits until awaited, past holders made since the call', () => {
    expect(
      demandsOf(`${signatures}ista async fn f() -> Int:
  let sigs: Array<S> = []
  const a = later(&sigs)
  const t = sigs
  await a
  t.length()`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['sigs'] });
  });

  it('opens nothing past a drop of the future, which ends its frame', () => {
    expect(
      demandsOf(`${signatures}ista async fn f() -> Int:
  let sigs: Array<S> = []
  const a = later(&sigs)
  drop a
  const t = sigs
  await tick()
  t.length()`),
    ).toEqual(none);
  });

  it('is related to state by no wait of its callee, which its caller sees itself', () => {
    expect(
      demandsOf(`${signatures}ista async fn collect(sigs: &Array<S>): sigs.push(await one())
ista async fn f() -> Array<S>:
  let sigs: Array<S> = []
  const a = collect(&sigs)
  const b = collect(&sigs)
  await a
  await b
  sigs`),
    ).toEqual(none);
  });
});

describe("a second holder's report", () => {
  /** The messages of the second holders `main` is reported with. */
  const extraMessages = (main: string) =>
    diagnoseModule(stdProgramOf({ main }), idOf('main'))
      .diagnostics.filter(({ code }) => code === codes.extra)
      .map(({ message }) => message);

  it('names the variable still holding the value a write copies', () => {
    const main = 'fn f():\n  let xs = [1, 2, 3]\n  let ys = xs\n  ys.push(4)\n  xs.push(5)';
    expect(extraMessages(main)).toEqual([
      "This is a second holder of a value that a call it runs copies while 'xs' still holds it: write clone(…) around it, so a clone causes the copy (§7.2).",
    ]);
  });

  it('names state code running meanwhile opens, once where several hold after it', () => {
    const main = `${orders}ista async fn tick(): ()
ista async fn f(c: Cart):
  const items = c->items
  const again = items
  await tick()
  log(items.length() + again.length())`;
    const messages = extraMessages(main);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('while state behind a handle still holds it');
  });
});
