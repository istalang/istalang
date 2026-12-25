import { describe, expect, it } from 'vitest';
import { runtimeImport } from '../../../../../test/main-runs.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnoseModule } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { codes, demandsOf, none, orders } from './copies.test-kit.ts';

// The copy demands (proposal 25B, rule 2) on a value kept twice or sent to another instance,
// the copies a clone causes and the marks it carries, and a future given a place by `&`.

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

describe('a value kept twice in one holder through another', () => {
  const rows = (body: string) =>
    demandsOf(`fn f(row: Array<Int>) -> Array<Array<Int>>:\n${body.replaceAll(/^/gmu, '  ')}\n`);
  const nested = (body: string) =>
    demandsOf(
      `fn f(row: Array<Int>) -> Array<Array<Array<Int>>>:\n${body.replaceAll(/^/gmu, '  ')}\n`,
    );

  it('is an error where the holder was made of it, then keeps it', () => {
    expect(rows('let grid = [row]\ngrid.push(row)\ngrid')).toEqual({
      codes: [codes.twice],
      spanTexts: ['row'],
    });
  });

  it('is an error at the holder kept, which hands on what it keeps', () => {
    expect(nested('let grid = [[row]]\ngrid.push([row])\ngrid')).toEqual({
      codes: [codes.twice],
      spanTexts: ['[row]'],
    });
    expect(nested('let grid = [[row]]\nlet inner = [row]\ngrid.push(inner)\ngrid')).toEqual({
      codes: [codes.twice],
      spanTexts: ['inner'],
    });
    expect(
      demandsOf('fn f(xs: Array<Int>) -> Array<(Int, Array<Int>)>: [(1, xs), (2, xs)]').codes,
    ).toEqual([codes.twice]);
  });

  it('is an error where a call made the holder of it', () => {
    const wrap = 'fn wrap(r: Array<Int>) -> Array<Array<Int>>: [r]\n';
    expect(
      demandsOf(`${wrap}fn f(row: Array<Int>) -> Array<Array<Int>>:
  let grid = wrap(row)
  grid.push(row)
  grid`),
    ).toEqual({ codes: [codes.twice], spanTexts: ['row'] });
    expect(
      demandsOf(`${wrap}fn f(row: Array<Int>) -> Array<Array<Array<Int>>>:
  let grid = [wrap(row)]
  grid.push(wrap(row))
  grid`),
    ).toEqual({ codes: [codes.twice], spanTexts: ['wrap(row)'] });
  });

  it('is no error for a value made of what each pass of a field loop read', () => {
    const copied = (item: string) =>
      demandsOf(`fn id<T>(x: T) -> T: x
fn copy<T: { a: Array<Int>, b: String }>(s: T) -> { [F in keyof(T)]: T[F] }:
  struct{for k, v in ...s: [k]: ${item}}`);
    expect(copied('v')).toEqual(none);
    expect(copied('id(v)')).toEqual(none);
  });

  it('is no error for a collection spread beside another holding its items', () => {
    // A spread puts the items of its collection in, never the collection: \`[...xs]\` holds no \`xs\`.
    expect(
      demandsOf(`fn f(xs: Array<Int>) -> Array<Int>:
  let ys = [...xs]
  ys.push(4)
  [...xs, ...ys]`),
    ).toEqual(none);
    expect(
      demandsOf(`fn f(row: Array<Int>) -> Array<Array<Int>>:
  let grid = [row]
  let more = [...grid, [1]]
  more.push(row)
  more`).codes,
    ).toEqual([codes.twice]);
  });

  it('counts what a collection built of spreads holds, each once', () => {
    const spread = (body: string) =>
      demandsOf(`fn f(xs: Array<Int>, ys: Array<Int?>) -> Int: ${body}`);
    expect(spread('[...[xs], ...[ys]].length()')).toEqual(none);
    expect(spread('[...["a": xs], "b": ys].size()')).toEqual(none);
    expect(spread('[...[xs], ...[xs]].length()')).toEqual({
      codes: [codes.twice],
      spanTexts: ['[xs]'],
    });
  });

  it('is no error for what one branch of a choice gave, kept each pass of a loop', () => {
    expect(
      demandsOf(`struct M { key: Int, data: Array<Int> }
fn f(before: Array<M>, values: Array<Int>) -> Array<M>: [
  for i in 0..values.length(): {
    const k = values[i]
    match before.filter(fn m: m.key == k).at(0):
      case None: M{key: k, data: []}
      case kept: kept
  }
]`),
    ).toEqual(none);
  });

  it('is an error through a variable or a holder written twice, on any path', () => {
    const f = (body: string) =>
      demandsOf(
        `fn f(a: Array<Int>, c: Bool) -> Array<Array<Array<Int>>>:\n${body.replaceAll(/^/gmu, '  ')}\n`,
      ).codes;
    expect(
      f(
        'let row = a\nrow = [1]\nlet grid = [[row]]\nconst inner = [row]\nif c: grid.push(inner)\ngrid',
      ),
    ).toEqual([codes.twice]);
    expect(f('let grid = [[a]]\nlet inner = [a]\ninner = [a]\ngrid.push(inner)\ngrid')).toEqual([
      codes.twice,
    ]);
    expect(
      f('let grid = [[a]]\nlet inner = [a]\ninner = [[1]][0]\ngrid.push(inner)\ngrid'),
    ).toEqual([]);
  });

  it('is no error for one of two arguments a call gives back', () => {
    expect(
      demandsOf(`fn pick<T>(c: Bool, a: T, b: T) -> T: if c: a else: b
fn f(ys: Array<Int>) -> Array<Int>: pick(false, ys, ys)`),
    ).toEqual(none);
  });

  it('is an error where the holder kept holds it on one path only', () => {
    const f = (body: string) =>
      demandsOf(
        `fn f(a: Array<Int>, c: Bool) -> Array<Array<Array<Int>>>:\n${body.replaceAll(/^/gmu, '  ')}\n`,
      ).codes;
    const grid = 'let grid = [[a]]\n';
    expect(
      f(`${grid}const inner: Array<Array<Int>> = if c: [a] else: []\ngrid.push(inner)\ngrid`),
    ).toEqual([codes.twice]);
    expect(
      f(`${grid}let inner: Array<Array<Int>> = []\nif c: inner = [a]\ngrid.push(inner)\ngrid`),
    ).toEqual([codes.twice]);
    expect(
      f(`${grid}let inner: Array<Array<Int>> = []\nif c: inner.push(a)\ngrid.push(inner)\ngrid`),
    ).toEqual([codes.twice]);
  });

  it('asks for a clone of a variable kept each pass that held another value before the loop', () => {
    // Where the paths meet at the loop's top, `state` may still hold `before` (the banner).
    const stepped = (kept: string) =>
      demandsOf(`struct Step { before: Array<Int>, after: Array<Int> }
fn next(xs: Array<Int>) -> Array<Int>?: if xs.length() < 3: [...xs, 1] else: none
fn f(before: Array<Int>) -> Array<Step>:
  let steps: Array<Step> = []
  let state = before
  for _ in 0..3:
    match next(state):
      case None: return steps
      case after:
        steps.push(Step{before: ${kept}, after})
        state = after
  steps`).codes;
    expect(stepped('state')).toEqual([codes.twice]);
    expect(stepped('clone(state)')).toEqual([]);
  });

  it('is no error for a variable written again each pass, kept each pass', () => {
    expect(
      demandsOf(`fn next(xs: Array<Int>) -> Array<Int>: [xs.length()]
fn f(first: Array<Int>) -> Array<Array<Int>>:
  let batch: Array<Array<Int>> = []
  let current = clone(first)
  for _ in 0..3:
    batch.push(clone(current))
    current = next(current)
  batch`),
    ).toEqual(none);
  });

  it('is no error where a clone is kept, of it or of the holder keeping it', () => {
    expect(rows('let grid = [row]\ngrid.push(clone(row))\ngrid')).toEqual(none);
    expect(nested('let grid = [[row]]\nlet inner = [row]\ngrid.push(clone(inner))\ngrid')).toEqual(
      none,
    );
  });

  it('is no error for a holder made of the key of each pass of a field loop', () => {
    expect(
      demandsOf(`struct Cases<C> { cases: C }
fn f<C>(self: Cases<C>) -> Int:
  let ids: Array<(String, keyof(C))> = []
  for k, c in ...self.cases: ids.push(("id", k))
  ids.length()`),
    ).toEqual(none);
  });

  it('is no error for a handle kept, which names the state keeping the value', () => {
    expect(
      demandsOf(`shared struct Queue { items: Array<Array<Int>> = [] }
shared struct Watch { queue: Queue }
fn queued(self: Queue, esc message: Array<Int>) -> Int:
  self->items.push(message)
  self->items.length()
fn f(self: Queue, esc message: Array<Int>) -> Watch:
  const number = queued(self, message)
  new Watch{queue: self}`),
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

describe('a value kept twice in one holder by a function value', () => {
  it('counts what a function value nobody knows takes esc as kept in each place it is passed by &', () => {
    const twice = (second: string) =>
      demandsOf(`fn f(keep: fn(&Array<Array<Int>>, esc Array<Int>) -> Unit, esc row: Array<Int>) -> Array<Array<Int>>:
  let grid: Array<Array<Int>> = []
  keep(&grid, row)
  keep(&grid, ${second})
  grid`);
    expect(twice('row')).toEqual({ codes: [codes.twice], spanTexts: ['row'] });
    expect(twice('clone(row)')).toEqual(none);
  });

  it('is no keep where the function value takes the value plain', () => {
    expect(
      demandsOf(`fn f(read: fn(&Array<Array<Int>>, Array<Int>) -> Unit, row: Array<Int>) -> Array<Array<Int>>:
  let grid: Array<Array<Int>> = []
  read(&grid, row)
  read(&grid, row)
  grid`),
    ).toEqual(none);
  });
});

describe('a second holder a requirement gave', () => {
  it('is demanded at the requirement call, where the fix goes, not at the write as uncaused', () => {
    const found =
      demandsOf(`trait Wrapper { type Inner: Scoped, fn inner(self: Self) -> Self.Inner }
trait Scoped { fn scope(self: Self) -> Int }
fn innerScope<S: { [_]: Wrapper }, K in keyof(S)>(self: S, key: K) -> Int:
  self[key].inner().scope()`);
    expect(found).toEqual({ codes: [codes.extra], spanTexts: ['self[key].inner()'] });
  });
});
