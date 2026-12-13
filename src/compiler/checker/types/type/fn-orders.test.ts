/**
 * A function's mark and sendability where a variable stands for its slot: a function given or
 * expected where one stands bounds it, a mark as a covariant type within `Persistence` (proposal
 * 23, Rules 2, 6), sendability by its order; its bounds join and settle by the ordinary rules, an
 * upper bound alone choosing as any variable's does; a callee's own mark settles at most to its
 * caller's, a mark decided above that left to the call rule; and a function type ending in a pack
 * fits alike.
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const logged = `
fn logged<...A, R, M: Persistence, S: Captures>(esc f: Fn<A, R, M, S>) -> Fn<A, R, M, S>:
  fn(...args: A) -> R: f(...args)
fn area(width: Int, height: Int) -> Int: width * height
`;

describe("a slot variable, by its slot's order", () => {
  it('joins sendable and plain functions to plain, and takes sendable from sendable ones alone', () => {
    expect(
      reported(`
fn both<S: Captures>(esc f: Fn<(Int,), Int, Never, S>, g: Fn<(Int,), Int, Never, S>) -> Fn<(Int,), Int, Never, S>: f
fn inc(x: Int) -> Int: x + 1
fn main():
  let n = 1
  n += 1
  const plain: fn(Int) -> Int = both(inc, fn(x: Int) -> Int: x + n)
  const sendable: sendable fn(Int) -> Int = both(inc, inc)
  _ = (plain, sendable)
`),
    ).toEqual(reportedNothing);
  });

  it("binds nothing from a lambda whose body isn't checked yet", () => {
    expect(
      reported(`${logged}
fn main():
  let n = 1
  n += 1
  const plain: fn(Int) -> Int = logged(fn(x: Int): x + n)
  _ = plain
`),
    ).toEqual(reportedNothing);
  });

  it('fits a sendable function where a pack function of any sendability is expected', () => {
    expect(
      reported(`
fn call<...A, R>(f: fn(...A) -> R, ...args: A) -> R: f(...args)
fn main() -> Int:
  const g: sendable fn(Int, Int) -> Int = fn(a: Int, b: Int) -> Int: a + b
  call(g, 3, 4)
`),
    ).toEqual(reportedNothing);
  });

  it('fits a simple function where a live pack function is expected', () => {
    expect(
      reported(`
live fn call<...A, R>(f: live fn(...A) -> R, ...args: A) -> R: f(...args)
live fn main() -> Int:
  const g: fn(Int, Int) -> Int = fn(a: Int, b: Int) -> Int: a + b
  call(g, 3, 4)
`),
    ).toEqual(reportedNothing);
  });

  it("gives a lambda passed to a mark-generic call its code's mark, which fixes the call's", () => {
    expect(
      reported(`${logged}
ista fn step(x: Int) -> Int: x
ista fn main() -> Array<Int>:
  const wrapped = logged(fn(x: Int) -> Int: step(x))
  [1].map(fn(x): step(x)).map(wrapped)
`),
    ).toEqual(reportedNothing);
  });
});

describe('a mark or sendability variable, bounded by what its slot is given', () => {
  it('settles to the least its bounds allow, a simple argument giving a simple result', () => {
    expect(
      reported(`
fn logged1<M: Persistence, S: Captures>(esc f: Fn<(Int,), Int, M, S>) -> Fn<(Int,), Int, M, S>: f
struct Envelope<M: Persistence, S: Captures> { f: Fn<(), Int, M, S> }
fn inc(x: Int) -> Int: x + 1
live fn ping(x: Int) -> Int: x
ista fn main():
  const kept = logged1(inc)
  const checkKept: Fn<(Int,), Int, Never, Never> = kept
  const deferred = onExit(fn(): ())
  const checkDeferred: Deferred<Never> = deferred
  const h = Envelope{f: fn() -> Int: 1}
  const checkH: Envelope<Never, Never> = h
  const checked = (checkKept, checkDeferred, checkH, logged1(ping))
`),
    ).toEqual(reportedNothing);
  });

  it('joins lower bounds by the order, and takes an upper bound where no lower one is', () => {
    expect(
      reported(`
fn choose<M: Persistence, S: Captures>(
  first: Bool,
  esc a: Fn<(Int,), Int, M, S>,
  esc b: Fn<(Int,), Int, M, S>,
) -> Fn<(Int,), Int, M, S>:
  if first: a else: b
fn wrapConsumer<S: Captures>(
  esc take: Fn<(Fn<(), Int, Never, S>,), Int>,
) -> Fn<(Fn<(), Int, Never, S>,), Int>:
  fn(f: Fn<(), Int, Never, S>) -> Int: take(f)
fn inc(x: Int) -> Int: x + 1
live fn liveInc(x: Int) -> Int: x + 1
live fn main(takesPlain: Fn<(Fn<(), Int, Never, Captures>,), Int>):
  let n = 1
  n += 1
  const c1 = choose(true, inc, fn(x: Int) -> Int: x + n)
  const checkC1: Fn<(Int,), Int, Never, Captures> = c1
  const c2 = choose(false, inc, liveInc)
  const checkC2: Fn<(Int,), Int, Live, Never> = c2
  const consumer = wrapConsumer(takesPlain)
  _ = (checkC1, checkC2, consumer(fn() -> Int: n))
`),
    ).toEqual(reportedNothing);
  });

  it('refuses lower bounds of both kinds, which the order joins to nothing', () => {
    expect(
      reported(`${logged}
fn choose<M: Persistence>(first: Bool, esc a: Fn<(), Int, M>, esc b: Fn<(), Int, M>) -> Fn<(), Int, M>:
  if first: a else: b
live fn l() -> Int: 1
ista fn i() -> Int: 2
fn main(): _ = choose(true, l, i)
`).codes,
    ).not.toEqual([]);
  });

  it("fits a mark-generic call's result where a function of a kind is expected", () => {
    expect(
      reported(`
fn logged2<R, M: Persistence, S: Captures>(esc f: Fn<(Int, Int), R, M, S>) -> Fn<(Int, Int), R, M, S>: f
fn area(width: Int, height: Int) -> Int: width * height
live fn takesLive(f: live fn(Int, Int) -> Int) -> Int: f(1, 2)
live fn main() -> Int: takesLive(logged2(area))
`),
    ).toEqual(reportedNothing);
    expect(
      reported(`
M fn loggedHead<M: Persistence, S: Captures>(esc f: Fn<(Int,), Int, M, S>) -> Fn<(Int,), Int, M, S>: f
fn inc(x: Int) -> Int: x + 1
ista fn main():
  const kept: ista fn(Int) -> Int = loggedHead(inc)
  _ = kept
`),
    ).toEqual(reportedNothing);
  });

  it('refuses a call of one of the two kinds where a simple function is expected, as a misfit', () => {
    expect(
      reported(`
fn needsSimple(f: fn() -> Int): ()
K fn make<K in Persistence>() -> Fn<(), Int, K>: panic("none")
ista fn main(): needsSimple(make())
`).codes,
    ).toEqual([checkerDiagnostics.typeMismatch.code]);
    expect(
      reported(`
fn pick(f: fn() -> Int) -> Int: 1
fn pick(f: ista fn() -> Int) -> String: ""
K fn make<K in Persistence>() -> Fn<(), Int, K>: panic("none")
ista fn main() -> String: pick(make())
`),
    ).toEqual(reportedNothing);
  });

  it('settles a sendability variable bounded only above by plain to plain, what takes it (B62)', () => {
    expect(
      reported(`
fn wrapConsumer<S: Captures>(
  esc take: Fn<(Fn<(), Int, Never, S>,), Int>,
) -> Shared<Fn<(Fn<(), Int, Never, S>,), Int>>:
  new Shared{value: take}
fn main(takesPlain: Fn<(Fn<(), Int, Never, Captures>,), Int>):
  const c = wrapConsumer(takesPlain)
  const check: Shared<Fn<(Fn<(), Int, Never, Captures>,), Int>> = c
  _ = check
`),
    ).toEqual(reportedNothing);
  });
});

describe("a callee's mark, bounded by its caller's", () => {
  it.each(['holder', 'make'])(
    'infers the same invariant result mark for %s in annotations and arguments',
    (factory) => {
      const prefix = 'M fn make<M: Persistence>() -> Holder<M>: holder<M>()';
      const source = `${prefix}
ista fn take(value: Holder<Ista>): ()
ista fn returned() -> Holder<Ista>: ${factory}()
ista fn local():
  const kept: Holder<Ista> = ${factory}()
  take(kept)
  take(${factory}())`;
      expect(reported(source)).toEqual(reportedNothing);
      expect(
        reported(`${prefix}\nista fn bad() -> Holder<Ista>: ${factory}<Never>()`).codes,
      ).toEqual([checkerDiagnostics.typeMismatch.code]);
    },
  );

  it('honors an invariant mark destination that can accept a simple callback', () => {
    const source = `M fn wrap<M: Persistence>(source: Fn<(), Unit, M>) -> Holder<M>: holder<M>()
fn noop(): ()
ista fn widened() -> Holder<Ista>: wrap(noop)`;
    expect(reported(source)).toEqual(reportedNothing);
  });

  it('keeps a mark fixed by an invariant argument when the result annotation disagrees', () => {
    const source = `M fn reuse<M: Persistence>(h: Holder<M>) -> Holder<M>: h
ista fn bad(h: Holder<Never>) -> Holder<Ista>: reuse(h)`;
    expect(reported(source).codes).toEqual([checkerDiagnostics.typeMismatch.code]);
  });

  it('solves an undecided mark to the least at or below the caller, a caller K to K', () => {
    expect(
      reported(`
import * as time from '/std/time'
M fn nothing<M: Persistence>() -> Fn<(), Int, M>: fn() -> Int: 1
ista async fn later() -> Int:
  const f = nothing()
  const checkF: Fn<(), Int, Never> = f
  await time.delay(1s)
  f()
K async fn waits<K in Persistence>() -> Int:
  await time.delay(1s)
  1
`),
    ).toEqual(reportedNothing);
  });

  it('leaves a decided mark above the bound to the call rule, which names the call', () => {
    const { codes } = reported(`
K async fn retry<K in Persistence, T>(f: Fn<(), Future<T, K>, K>, times: Int) -> T: await f()
live async fn fetch() -> Int: 1
ista fn main(): _ = retry(fetch, 3)
`);
    expect(codes).toContain(checkerDiagnostics.kindsMeet.code);
  });
});
