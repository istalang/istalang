import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnoseModule } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { relatedReported } from '../../check.test-kit.ts';
import { codes, demandsOf, none, orders } from './copies.test-kit.ts';

// The copy demands (proposal 25B, rule 2) on second holders: the proposal's example, a lent
// element a callee reassigns, a holder letting go by rule 3, and how a second holder is reported.
// The stress lines over these stand-ins are in stress-lines.test.ts; keeps, sends and clones in
// keeps-and-clones.test.ts.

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

  it('says which write copies by where the writes stand, never by the order they were analysed', () => {
    const source = `fn f(c: Bool) -> Int:
  let xs = [1, 2, 3]
  let ys = xs
  if c:
    ys.push(4)
  ys.push(5)
  xs.length()`;
    expect(demandsOf(source)).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
    expect(relatedReported(source)).toEqual([[], ['ys.push(4)']]);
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
