import { describe, expect, it } from 'vitest';
import { copiesOf, stdCopiesOf } from './copies.test-kit.ts';

// The `nodes` grain's summaries (proposal 25B, rule 5): what holds what, over every value that may
// hold a node, with what a function opens and writes, and how its callbacks are substituted.

describe("the std's summaries, as the proposal's worked example states them", () => {
  it.each([
    ['map', 'Array', ['calls f with #0 reachedBy self', 'result reaches f()']],
    ['filter', 'Array', ['calls keep with #0 reachedBy self', 'result shares self']],
    ['find', 'Array', ['calls test with #0 reachedBy self', 'result reachedBy self']],
    [
      'reduce',
      'Array',
      [
        'calls f with #0 aliases f()',
        'calls f with #0 aliases initial',
        'calls f with #1 reachedBy self',
        'result aliases f()',
        'result aliases initial',
      ],
    ],
    [
      'sort',
      'Array',
      [
        'calls T: Comparable<T> #0 with #0 reachedBy self',
        'calls T: Comparable<T> #0 with #1 reachedBy self',
        'reassigns self',
      ],
    ],
    ['create', 'Inbox', []],
    ['push', 'Array', ['keeps item in self', 'opens self Array<T>', 'reassigns self']],
    [
      'op_setIndex',
      'Map',
      ['keeps key in self', 'keeps value in self', 'opens self Map<K, V>', 'reassigns self'],
    ],
  ] as const)('pins %s on %s', (name, receiver, lines) => {
    expect(stdCopiesOf(name, receiver)).toEqual(lines);
  });

  it('pins send, keeping its message in its inbox, opening its queue and writing through it alone', () => {
    expect(stdCopiesOf('send', 'Inbox')).toEqual([
      'keeps message in self',
      'opens self/behind.queued Array<Queued>',
      'writes self Future<Unit, Ista>',
      'writes self Inbox<T>',
      'writes self Slot<T>',
      'writes self/behind Future<Unit, Ista>',
      'writes self/behind Slot<T>',
      'writes self/behind.queued Future<Unit, Ista>',
      'writes self/behind.queued/item Future<Unit, Ista>',
      'writes self/behind.slot Slot<T>',
    ]);
  });
});

describe('a callback, substituted at each call', () => {
  const orders = `
struct Line { n: Int }
struct Order { lines: Array<Line>, total: Int }
fn linesOf(o: Order) -> Array<Line>: o.lines
`;

  it("relates a result the lambda reads out of an element to the array's elements", () => {
    const main = `${orders}fn lines(orders: Array<Order>) -> Array<Array<Line>>: orders.map(fn(o): o.lines)`;
    expect(copiesOf(main, 'lines')).toEqual(['result shares orders']);
  });

  it('gives a fresh result where the lambda gives one', () => {
    const main = `${orders}fn totals(orders: Array<Order>) -> Array<Int>: orders.map(fn(o): o.total)`;
    expect(copiesOf(main, 'totals')).toEqual([]);
  });

  it('substitutes a function named as a value as a lambda', () => {
    const main = `${orders}fn lines(orders: Array<Order>) -> Array<Array<Line>>: orders.map(linesOf)`;
    expect(copiesOf(main, 'lines')).toEqual(['result shares orders']);
  });

  it('lets a callback change a place the callee reads after it, as the caller code may', () => {
    // The shape of cyclic-programs' `staleRef`: the callback may reassign the place given by `&`.
    const main = `fn grab(f: fn() -> Int, place: &Array<Int>, esc other: Array<Int>) -> Array<Int>:
  _ = f()
  place`;
    expect(copiesOf(main, 'grab')).toContain('result aliases other');
  });

  it('names a callback it was given as its own invocation, for its own callers', () => {
    const main = `${orders}fn each(orders: Array<Order>, f: fn(Order) -> Array<Line>) -> Array<Array<Line>>: orders.map(f)`;
    expect(copiesOf(main, 'each')).toEqual([
      'calls f with #0 reachedBy orders',
      'result reaches f()',
    ]);
  });
});

describe('a witness, substituted per instantiation', () => {
  const graph = `shared struct Info { seen: Int = 0 }
shared struct Node { edges: Array<Node> = [], info: Info = new Info{}, weight: Int = 0 }
fn sortEdges(n: Node): n->edges.sort()
`;

  it("writes through sort's self alone where the element type's compare only reads", () => {
    const main = `${graph}fn op_compare(left: Node, right: Node) -> Int: left->weight - right->weight`;
    expect(copiesOf(main, 'sortEdges')).toEqual(['writes n Node']);
  });

  it('writes what the elements reach where their compare writes through its arguments', () => {
    const main = `${graph}fn op_compare(left: Node, right: Node) -> Int:
  left->info->seen = 1
  left->weight - right->weight`;
    expect(copiesOf(main, 'sortEdges')).toEqual(['writes n Info', 'writes n Node']);
  });

  const keyed = `trait Keyed { fn key(self: Self) -> Array<Int> }
struct Row { ids: Array<Int> }
fn key(self: Row) -> Array<Int>: self.ids
struct Made { n: Int }
fn key(self: Made) -> Array<Int>: [self.n]
fn keyOf<T: Keyed>(x: T) -> Array<Int>: x.key()
`;

  it("relates a generic call's result to the argument its witness returns a part of", () => {
    const main = `${keyed}fn rowKey(r: Row) -> Array<Int>: keyOf(r)`;
    expect(copiesOf(main, 'keyOf')).toEqual([
      'calls T: Keyed #0 with #0 aliases x',
      'result aliases T: Keyed #0()',
    ]);
    expect(copiesOf(main, 'rowKey')).toEqual(['result aliases r']);
  });

  it('gives a fresh result where the witness returns a fresh value', () => {
    const main = `${keyed}fn madeKey(m: Made) -> Array<Int>: keyOf(m)`;
    expect(copiesOf(main, 'madeKey')).toEqual([]);
  });

  it('passes a witness for its own type parameter on as its own, for its own callers', () => {
    const main = `${keyed}fn passOn<U: Keyed>(u: U) -> Array<Int>: keyOf(u)
fn rowKey(r: Row) -> Array<Int>: passOn(r)`;
    expect(copiesOf(main, 'passOn')).toEqual([
      'calls U: Keyed #0 with #0 aliases u',
      'result aliases U: Keyed #0()',
    ]);
    expect(copiesOf(main, 'rowKey')).toEqual(['result aliases r']);
  });

  it('closes the witnesses a dispatched generic member calls by that member', () => {
    const main = `${keyed}struct Wrap<T> { inner: T }
fn key<T: Keyed>(self: Wrap<T>) -> Array<Int>: self.inner.key()
fn viaUnion(x: Row | Wrap<Row>) -> Array<Int>: x.key()
fn viaMade(x: Made | Wrap<Made>) -> Array<Int>: x.key()
`;
    expect(copiesOf(main, 'viaUnion')).toEqual(['result aliases x']);
    expect(copiesOf(main, 'viaMade')).toEqual([]);
  });

  it("keeps each call's instantiation apart where one body calls a generic with two types", () => {
    const main = `${keyed}fn both(r: Row, m: Made) -> Array<Int>:
  let fresh = keyOf(m)
  let part = keyOf(r)
  fresh.push(1)
  part
`;
    expect(copiesOf(main, 'both')).toEqual(['result aliases r']);
  });

  it('closes a generic that calls itself or its sibling over the same witness', () => {
    const main = `${keyed}fn again<T: Keyed>(x: T, n: Int) -> Array<Int>:
  if n == 0: x.key() else: other(x, n - 1)
fn other<T: Keyed>(x: T, n: Int) -> Array<Int>: again(x, n)
fn top(r: Row) -> Array<Int>: again(r, 3)
fn topMade(m: Made) -> Array<Int>: again(m, 3)
`;
    expect(copiesOf(main, 'top')).toEqual(['result aliases r']);
    expect(copiesOf(main, 'topMade')).toEqual([]);
  });

  it("relates a witness's writes and kept arguments to the generic call's arguments", () => {
    const main = `trait Link { fn link(self: Self, other: Self) }
shared struct C { next: Array<C> = [] }
fn link(self: C, other: C): self->next.push(other)
fn linkIt<T: Link>(x: T, y: T): x.link(y)
fn top(a: C, b: C): linkIt(a, b)
`;
    expect(copiesOf(main, 'top')).toEqual(['keeps b in a', 'writes a C']);
  });

  it("closes a witness called inside a closure of the generic body, as the body's own", () => {
    const main = `${keyed}fn gen<T: Keyed>(x: T) -> Array<Int>:
  let f = fn(): x.key()
  f()
fn top(r: Row) -> Array<Int>: gen(r)
fn topMade(m: Made) -> Array<Int>: gen(m)
`;
    expect(copiesOf(main, 'top')).toEqual(['result aliases r']);
    expect(copiesOf(main, 'topMade')).toEqual([]);
  });
});

describe('a value moved out of what held it', () => {
  it("is given moved by a slot's take and an inbox's receive", () => {
    expect(stdCopiesOf('take', 'Slot')).toContain('gives movedFrom self');
    expect(stdCopiesOf('receive', 'Inbox')).toContain('gives movedFrom self');
  });

  it('is not what an inbox gives as its pending messages, which it queues again', () => {
    expect(stdCopiesOf('pending', 'Inbox').filter((line) => line.includes('movedFrom'))).toEqual(
      [],
    );
  });

  const box = `
struct Order { lines: Array<Int> }
shared struct Box { items: Array<Order> = [] }
`;

  it('moves where a handle field holding it is replaced, with no wait between', () => {
    const main = `${box}fn takeFirst(b: Box) -> Order:
  const first = b->items[0]
  b->items = []
  first`;
    expect(copiesOf(main, 'takeFirst')).toEqual(['result movedFrom b', 'writes b Box']);
  });

  it('stays held where the field is replaced by what still holds it, or after a wait', () => {
    const main = `${box}fn kept(b: Box) -> Order:
  const first = b->items[0]
  b->items = [first]
  first
ista async fn later(b: Box, other: Future<Unit, Ista>) -> Order:
  const first = clone(b->items[0])
  await other
  b->items = []
  first`;
    expect(copiesOf(main, 'kept')).toEqual(['result reachedBy b, of its state', 'writes b Box']);
    expect(copiesOf(main, 'later')).toContain('gives shares b');
  });

  it('stays moved through the functions returning it', () => {
    const main = `${box}fn last(xs: &Array<Order>) -> Order?: xs.pop()`;
    expect(copiesOf(main, 'last')).toEqual([
      'opens xs Array<Order>',
      'reassigns xs',
      'result movedFrom xs',
    ]);
  });
});

describe('what a function opens and writes', () => {
  const types = `
struct Owner { name: String }
shared struct Account { owner: Owner }
struct Order { account: Account, lines: Array<Int> }
`;

  it('opens a mut parameter it changes, and writes no handle for it', () => {
    const main = `${types}fn grown(mut xs: Array<Int>) -> Array<Int>: { xs.push(1); xs }`;
    expect(copiesOf(main, 'grown')).toEqual(['opens xs Array<Int>', 'result aliases xs']);
  });

  it("writes a handle's state reached from a parameter, opening nothing", () => {
    const main = `${types}fn rename(o: Order): o.account->owner = Owner{name: "x"}`;
    expect(copiesOf(main, 'rename')).toEqual(['writes o Account', 'writes o.account Account']);
  });

  it("opens a handle's state it changes in place at the path naming it alone", () => {
    const main = `${types}shared struct Rows { items: Array<Int> }
fn grow(rows: Rows): rows->items.push(1)`;
    expect(copiesOf(main, 'grow')).toEqual([
      'opens rows/behind.items Array<Int>',
      'writes rows Rows',
    ]);
  });

  it('gives a fresh node where a native declares an unbounded result', () => {
    const main = `${types}fn tail(orders: Array<Order>) -> Array<Order>: orders.slice(1)`;
    expect(copiesOf(main, 'tail')).toEqual(['result shares orders']);
  });

  it("writes what a getter's result reaches through the argument it was read from", () => {
    const main = `${types}fn accountOf(o: Order) -> Account: o.account
fn clear(o: Order): accountOf(o)->owner = Owner{name: ""}`;
    expect(copiesOf(main, 'clear').filter((line) => line.startsWith('writes'))).toContain(
      'writes o Account',
    );
  });

  it('opens, keeps and writes nothing of what it gives a host extern, whose result is fresh', () => {
    const main = `extern fn store(rows: Array<Array<Int>>) -> Array<Array<Int>>
fn stored(rows: Array<Array<Int>>) -> Array<Array<Int>>: store(rows)`;
    expect(copiesOf(main, 'stored')).toEqual([]);
  });
});

describe('what a function keeps of its parameters, whatever part of them it reads', () => {
  const archive = `shared struct Archive { all: Array<Array<Int>> = [], one: Array<Int> = [] }
struct Holder { rows: Array<Int> }
`;

  it('keeps a whole parameter in a handle it is stored into (the baseline)', () => {
    const main = `${archive}fn store(esc rows: Array<Array<Int>>, into: Archive): into->all = rows`;
    expect(copiesOf(main, 'store')).toContain('keeps rows in into');
  });

  it.each([
    ['pushed', 'into->all.push(rows[0])'],
    ['assigned', 'into->one = rows[0]'],
    ['stored in a literal', 'into->all = [rows[0]]'],
    ['pushed from a loop', 'for row in rows: into->all.push(row)'],
  ])('keeps the parameter an element of it is %s into a handle', (_how, statement) => {
    // A part of `rows` is kept, below its own node: `inside`.
    const main = `${archive}fn store(esc rows: Array<Array<Int>>, into: Archive): ${statement}`;
    expect(copiesOf(main, 'store')).toContain('keeps rows in into inside');
  });

  it('keeps the field of a parameter that is only its parts, pushed into a handle, not the whole', () => {
    // `Holder` is no node itself: keeping `h.rows` keeps none of its other parts.
    const main = `${archive}fn store(esc h: Holder, into: Archive): into->one = h.rows`;
    expect(copiesOf(main, 'store')).toContain('keeps h.rows in into');
    expect(copiesOf(main, 'store')).not.toContain('keeps h in into');
  });

  it('keeps none of the other parts of a struct whose handle part a call keeps', () => {
    // `read` keeps `self.dep`, which `self`, a struct of handles, is said kept for too; `f` checks
    // with a plain `self` only if that keeps neither `self` whole nor `self.node`, read after.
    const main = `shared struct Dep { refresh: inert fn() -> Bool }
struct View { reader: Dep? }
fn track(d: Dep):
  transient let view: View? = none
  view = View{reader: d}
  _ = d->refresh()
struct Comp<T> { dep: Dep, cell: Shared<T> }
fn read<T>(self: Comp<T>) -> T: { track(self.dep); self.cell->value }
trait Node { fn seen(self: Self) -> Int }
struct Hidden<N: Node> { node: N, any: Comp<Bool> }
fn f<N: Node>(self: Hidden<N>) -> Int: if self.any.read(): self.node.seen() else: 0`;
    expect(copiesOf(main, 'f')).not.toContain('keeps self.node in view');
  });

  it("keeps none of the other parts of a struct whose handle part the body's own write keeps", () => {
    // The body writes `self.any.dep`, a part of a struct of handles, where `track` above did.
    const main = `shared struct Dep { refresh: inert fn() -> Bool }
struct View { reader: Dep? }
struct Comp<T> { dep: Dep, cell: Shared<T> }
trait Node { fn seen(self: Self) -> Int }
struct Hidden<N: Node> { node: N, any: Comp<Bool> }
fn f<N: Node>(self: Hidden<N>) -> Int:
  transient let view: View? = none
  view = View{reader: self.any.dep}
  _ = self.any.dep->refresh()
  self.node.seen()`;
    expect(copiesOf(main, 'f')).not.toContain('keeps self.node in view');
  });

  it('keeps the whole parameter a value made of it and of one of its parts holds', () => {
    const main = `shared struct Dep { refresh: inert fn() -> Bool }
struct Comp<T> { dep: Dep, cell: Shared<T> }
struct Both { whole: Comp<Bool>?, dep: Dep? }
fn f(esc self: Comp<Bool>):
  transient let both: Both? = none
  both = Both{whole: self, dep: self.dep}`;
    expect(copiesOf(main, 'f')).toContain('keeps self in both');
  });

  it('relates each part of a tuple or struct it makes and returns apart (S1)', () => {
    const main = `struct P { l: Array<Int>, r: Array<Int> }
fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))
fn made(xs: Array<Int>) -> P: P{l: clone(xs), r: xs}`;
    expect(copiesOf(main, 'pair')).toEqual([
      'result aliases xs',
      'result#0 aliases xs',
      'result#1 shares xs',
    ]);
    expect(copiesOf(main, 'made')).toEqual([
      'result aliases xs',
      'result.l shares xs',
      'result.r aliases xs',
    ]);
  });

  it('relates each part as any return may give it: one of a value whose parts are unknown, as the whole', () => {
    // `twice`'s result is no value `pick` made: its parts relate as the whole does.
    const main = `fn twice(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))
fn pick(xs: Array<Int>, f: Bool) -> (Array<Int>, Array<Int>):
  if f: (xs, clone(xs)) else: twice(xs)`;
    expect(copiesOf(main, 'pick')).toEqual([
      'result aliases xs',
      'result#0 aliases xs',
      'result#1 aliases xs',
    ]);
  });

  it("keeps a value pushed into a `&` parameter's place, in that parameter", () => {
    const main = 'fn add(xs: &Array<Array<Int>>, esc row: Array<Int>): xs.push(row)';
    expect(copiesOf(main, 'add')).toContain('keeps row in xs');
  });
});

describe('a result read out of state (proposal 25B, rule 2)', () => {
  const held = `struct Order { lines: Array<Int> }
shared struct Box { order: Order }
struct Wrapped { box: Box, rows: Array<Array<Int>> }
`;

  it('is said of a value read behind a handle the input is, or holds as a part', () => {
    const main = `${held}fn ofBox(b: Box) -> Order: b->order
fn ofWrapped(w: Wrapped) -> Order: w.box->order`;
    expect(copiesOf(main, 'ofBox')).toEqual(['result reachedBy b, of its state']);
    expect(copiesOf(main, 'ofWrapped')).toEqual(['result reachedBy w, of its state']);
  });

  it('is not said of an item the input holds itself, whatever handles it holds beside', () => {
    const main = `${held}fn rowOf(w: Wrapped) -> Array<Int>: w.rows[0]
fn boxOf(w: Wrapped) -> Box: w.box`;
    expect(copiesOf(main, 'rowOf')).toEqual(['result reachedBy w']);
    expect(copiesOf(main, 'boxOf')).toEqual(['result aliases w']);
  });

  it('is said of what a witness the call names read out of state', () => {
    const main = `${held}trait Reads { fn read(self: Self) -> Order }
fn read(self: Box) -> Order: self->order
fn through<N: Reads>(n: N) -> Order: n.read()
fn caller(b: Box) -> Order: through(b)`;
    expect(copiesOf(main, 'caller')).toEqual(['result reachedBy b, of its state']);
  });

  it('is said of what a closure called here got by calling a function it captured', () => {
    const main = `${held}fn caller(b: Box) -> Order:
  const read = fn(): b->order
  const run = fn(): read()
  run()`;
    expect(copiesOf(main, 'caller')).toEqual(['result reachedBy b, of its state']);
  });

  it('is said through the callers returning it, and through a closure calling what it captured', () => {
    const main = `${held}fn ofBox(b: Box) -> Order: b->order
fn outer(w: Wrapped) -> Order: ofBox(w.box)
fn nested<T>(body: fn() -> T) -> T:
  const run = fn(): body()
  run()
fn throughAClosure(b: Box) -> Order: nested(fn(): b->order)`;
    expect(copiesOf(main, 'outer')).toEqual(['result reachedBy w, of its state']);
    expect(copiesOf(main, 'throughAClosure')).toEqual(['result reachedBy b, of its state']);
  });

  it('is said of what a witness only an instantiation names gives, given what may reach a handle', () => {
    // No body here names the witness, nor would a generic caller's: each field's `read` is its
    // type's own, chosen where `S` is known.
    const main = `${held}trait Reads { fn read(self: Self) -> Order }
struct Group<S: { [_]: Reads }>:
  fields: S
  type Data = match S:
    case _: { [F in keyof(S)]: Order }
fn first<S: { [_]: Reads }, K in keyof(S)>(self: Group<S>, key: K) -> Order: self.fields[key].read()
fn outer<S: { [_]: Reads }, K in keyof(S)>(self: Group<S>, key: K) -> Order: self.first(key)`;
    expect(copiesOf(main, 'first')).toContain('result reachedBy self, of its state');
    expect(copiesOf(main, 'outer')).toContain('result reachedBy self, of its state');
  });

  it('is not said of what a requirement on an `any` gives, whatever value is there', () => {
    const main = `${held}trait Reads { fn read(self: Self) -> Order }
fn ofAny(n: any Reads) -> Order: n.read()`;
    expect(copiesOf(main, 'ofAny')).toEqual(['result reachedBy n']);
  });
});
