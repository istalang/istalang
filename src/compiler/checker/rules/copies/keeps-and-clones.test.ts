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
