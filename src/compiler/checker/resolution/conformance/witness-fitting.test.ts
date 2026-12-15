/**
 * A witness meets a requirement as a function value fits its type (proposal 22, Rule 1; §6.4): its
 * parameters contravariant, its result covariant, a future's value followed, each nested position
 * by its composed variance, the closest of several taken. What it takes and gives is converted
 * where the two are laid out apart, through a type parameter and through an `any` value alike.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const notConforming = [checkerDiagnostics.notConforming.code];

const sources = [
  'trait Source:',
  '  fn items(self: Self) -> Array<Int?>',
  '  fn get first(self: Self) -> Int?',
  '  fn get all(self: Self) -> Array<Int?>',
  '',
  'struct Stored:',
  '  first: Int',
  '  all: Array<Int>',
  '',
  'fn items(self: Stored) -> Array<Int>: self.all',
  '',
  'struct Made:',
  '  n: Int',
  '',
  'fn items(self: Made) -> Array<Int>: [self.n, self.n]',
  'fn get first(self: Made) -> Int: self.n',
  'fn get all(self: Made) -> Array<Int>: [self.n]',
  '',
  'fn count(xs: Array<Int?>) -> Int: xs.map(fn x: x ?? 0).reduce(0, fn(a, b): a + b)',
  '',
  'fn total<S: Source>(s: S) -> Int: count(s.items()) + (s.first ?? 0) + count(s.all)',
  '',
  'fn anyTotal(s: any(Source)) -> Int: count(s.items()) + (s.first ?? 0) + count(s.all)',
].join('\n');

const sink = [
  'trait Sink:\n  fn put(self: Self, x: Int) -> Int',
  'fn putGeneric<T: Sink>(t: T, x: Int) -> Int: t.put(x)',
  'fn putAny(t: any(Sink), x: Int) -> Int: t.put(x)',
].join('\n\n');

describe('a witness meets a requirement as a function value fits its type (proposal 22, Rule 1)', () => {
  it('converts a witness giving Array<Int> where Array<Int?> is required, generic and through any', async () => {
    const body = [
      'const stored = Stored{first: 1, all: [2, 3]}',
      'const made = Made{n: 4}',
      '[total(stored), anyTotal(stored), total(made), anyTotal(made)]',
    ].join('\n');
    expect(await mainGives('Array<Int>', body, sources)).toEqual([11, 11, 16, 16]);
  });

  it('takes a literal field and a literal result where their base is required', async () => {
    const declarations = [
      'trait Priced:\n  fn get price(self: Self) -> Int\n  fn cost(self: Self) -> Int',
      'struct P:\n  price: 1',
      'fn cost(self: P) -> 1: 1',
      'fn sum<T: Priced>(t: T) -> Int: t.price + t.cost()',
      'fn sumAny(t: any(Priced)) -> Int: t.price + t.cost()',
    ].join('\n\n');
    expect(
      await mainGives('Array<Int>', '[sum(P{price: 1}), sumAny(P{price: 1})]', declarations),
    ).toEqual([2, 2]);
  });

  it('converts what a call passes into a witness taking a wider parameter', async () => {
    const declarations = [
      sink,
      'struct P:\n  base: Int',
      'fn put(self: P, x: Int?) -> Int: self.base + (x ?? 100)',
    ].join('\n\n');
    expect(
      await mainGives(
        'Array<Int>',
        '[putGeneric(P{base: 1}, 2), putAny(P{base: 1}, 3)]',
        declarations,
      ),
    ).toEqual([3, 4]);
  });

  it('takes the closest of several witnesses fitting', async () => {
    const declarations = [
      sink,
      'struct P:\n  base: Int',
      'fn put(self: P, x: Int?) -> Int: 0',
      'fn put(self: P, x: Int) -> Int: self.base + x',
    ].join('\n\n');
    expect(
      await mainGives(
        'Array<Int>',
        '[putGeneric(P{base: 1}, 2), putAny(P{base: 1}, 3)]',
        declarations,
      ),
    ).toEqual([3, 4]);
  });

  it('takes a parameter contravariantly whatever type it is given, the type itself included', async () => {
    const declarations = [
      'trait Mix<T>:\n  fn mix(self: Self, other: T) -> Int',
      'struct P:\n  n: Int',
      'struct Q:\n  n: Int',
      'fn mix(self: P, other: Q?) -> Int: self.n + (other?.n ?? 10)',
      'fn mix(self: P, other: P?) -> Int: self.n + (other?.n ?? 20)',
      'fn mixed<T, U: Mix<T>>(u: U, t: T) -> Int: u.mix(t)',
    ].join('\n\n');
    expect(
      await mainGives(
        'Array<Int>',
        '[mixed(P{n: 1}, Q{n: 2}), mixed(P{n: 1}, P{n: 3})]',
        declarations,
      ),
    ).toEqual([3, 4]);
  });

  it("takes the type itself contravariantly but in the owner's parameter, receiver or first", async () => {
    const declarations = [
      'trait Joins:\n  fn join(self: Self, other: Self) -> Self',
      'struct P:\n  n: Int',
      'fn join(self: P, other: P?) -> P: P{n: self.n + (other?.n ?? 10)}',
      'fn op_add(left: P, right: P?) -> P: P{n: left.n + (right?.n ?? 20)}',
      'fn joined<T: Joins>(a: T, b: T) -> T: a.join(b)',
      'fn added<T: Addable>(a: T, b: T) -> T: a + b',
    ].join('\n\n');
    expect(
      await mainGives(
        'Array<Int>',
        '[joined(P{n: 1}, P{n: 2}).n, added(P{n: 1}, P{n: 3}).n]',
        declarations,
      ),
    ).toEqual([3, 4]);
  });

  it('takes a rest parameter contravariantly, as any parameter but a &', async () => {
    const declarations = [
      'trait Summed:\n  fn summed(self: Self, ...xs: Array<Int>) -> Int',
      'struct P:\n  n: Int',
      'fn summed(self: P, ...xs: Array<Int?>) -> Int: xs.reduce(self.n, fn(a, x): a + (x ?? 0))',
      'fn total<T: Summed>(t: T) -> Int: t.summed(1, 2)',
      'fn spread<T: Summed>(t: T, xs: Array<Int>) -> Int: t.summed(...xs)',
    ].join('\n\n');
    expect(
      await mainGives('Array<Int>', '[total(P{n: 10}), spread(P{n: 10}, [3, 4])]', declarations),
    ).toEqual([13, 17]);
  });

  it('converts the items and the spread of a rest parameter a witness takes laid out wider', async () => {
    const declarations = [
      'trait Summed:\n  fn summed(self: Self, ...xs: Array<Int>) -> String',
      'struct P:\n  n: Int',
      'fn summed(self: P, ...xs: Array<Int | String>) -> String: xs.map(fn x: if x == 1: "one" else: "other").join(",")',
      'fn items<T: Summed>(t: T) -> String: t.summed(1, 2)',
      'fn spread<T: Summed>(t: T, xs: Array<Int>) -> String: t.summed(...xs)',
      'fn both<T: Summed>(t: T, xs: Array<Int>) -> String: t.summed(1, ...xs, 1)',
      'fn itemsAny(t: any(Summed)) -> String: t.summed(1, 2)',
      'fn spreadAny(t: any(Summed), xs: Array<Int>) -> String: t.summed(...xs)',
    ].join('\n\n');
    const body =
      '[items(P{n: 1}), spread(P{n: 1}, [1, 3]), both(P{n: 1}, [3]), itemsAny(P{n: 1}), spreadAny(P{n: 1}, [1, 1])]';
    expect(await mainGives('Array<String>', body, declarations)).toEqual([
      'one,other',
      'one,other',
      'one,other,one',
      'one,other',
      'one,one',
    ]);
  });

  it("refuses a witness taking the owner's parameter wider, the first where no receiver is", () => {
    const program = [
      'struct P:\n  n: Int',
      'fn op_add(left: P?, right: P) -> P: right',
      'fn added<T: Addable>(a: T, b: T) -> T: a + b',
      'fn subject():\n  _ = added(P{n: 1}, P{n: 2})',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual(notConforming);
  });

  it("takes a rest parameter and a second `Self` slot contravariantly, only the owner's being exact", async () => {
    const declarations = [
      'trait Gather:\n  fn gather(self: Self, ...xs: Array<Int>) -> Int',
      'trait Merge:\n  fn merge(self: Self, other: Self, ...more: Array<Self>) -> Int',
      'struct P:\n  n: Int',
      'fn gather(self: P, ...xs: Array<Int?>) -> Int: self.n + xs.length()',
      'fn merge(self: P, other: P?, ...more: Array<P?>) -> Int: self.n + (other?.n ?? 0) + more.length()',
      'fn gathered<T: Gather>(t: T) -> Int: t.gather(1, 2)',
      'fn merged<T: Merge>(t: T) -> Int: t.merge(t, t, t)',
    ].join('\n\n');
    expect(
      await mainGives('Array<Int>', '[gathered(P{n: 5}), merged(P{n: 5})]', declarations),
    ).toEqual([7, 12]);
  });

  it('makes `T?` meet a trait by a witness declared for it, never `T`: the owner is the type itself', () => {
    const program = [
      'trait Described:\n  fn describe(self: Self) -> Int',
      'fn describe<T>(self: T?) -> Int: 1',
      'fn describeGeneric<X: Described>(x: X) -> Int: x.describe()',
    ].join('\n\n');
    expect(reported(`${program}\nfn subject(v: Int?):\n  _ = describeGeneric(v)\n`).codes).toEqual(
      [],
    );
    expect(reported(`${program}\nfn subject():\n  _ = describeGeneric(5)\n`).codes).toEqual(
      notConforming,
    );
  });

  it('keeps two witnesses neither closer ambiguous, as two for a slot beside the owner', () => {
    const program = [
      'trait Sink:\n  fn put(self: Self, x: Int) -> Int',
      'struct P:\n  base: Int',
      'fn put(self: P, x: Int?) -> Int: 1',
      'fn put(self: P, x: Int | String) -> Int: 2',
      'fn putGeneric<T: Sink>(t: T) -> Int: t.put(1)',
      'fn subject():\n  _ = putGeneric(P{base: 1})',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual(notConforming);
  });

  it('takes a & owner exactly', () => {
    const program = [
      'trait Bump:\n  fn bump(self: &Self, by: Self) -> Int',
      'struct P:\n  n: Int',
      'fn bump(self: &P?, by: P) -> Int: 1',
      'fn bumpGeneric<T: Bump>(t: &T, by: T) -> Int: t.bump(by)',
      'fn subject():\n  let a = P{n: 1}\n  _ = bumpGeneric(&a, P{n: 2})',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual(notConforming);
  });

  it('composes variance in a nested position: a parameter of a function parameter is covariant', async () => {
    const declarations = [
      'trait Each:\n  fn each(self: Self, f: fn(Int?) -> Int) -> Int',
      'struct W:\n  n: Int',
      'fn each(self: W, f: fn(Int) -> Int) -> Int: f(self.n)',
      'fn eachGeneric<T: Each>(t: T) -> Int: t.each(fn x: (x ?? 0) + 1)',
      'fn eachAny(t: any(Each)) -> Int: t.each(fn x: (x ?? 0) + 2)',
    ].join('\n\n');
    expect(
      await mainGives('Array<Int>', '[eachGeneric(W{n: 1}), eachAny(W{n: 1})]', declarations),
    ).toEqual([2, 3]);
  });

  it("follows a future's value, and takes a plain function where an async one is required", async () => {
    const declarations = [
      'trait Feed:\n  ista async fn next(self: Self) -> Int?',
      'struct Later:\n  n: Int',
      'ista async fn next(self: Later) -> Int: self.n',
      'struct Now:\n  n: Int',
      'fn next(self: Now) -> Int: self.n',
      'ista async fn pull<T: Feed>(t: T) -> Int: (await t.next()) ?? 0',
      'ista async fn pullAny(t: any(Feed)) -> Int: (await t.next()) ?? 0',
    ].join('\n\n');
    const body =
      '[await pull(Later{n: 1}), await pullAny(Later{n: 2}), await pull(Now{n: 3}), await pullAny(Now{n: 4})]';
    expect(await mainGives('Array<Int>', body, declarations)).toEqual([1, 2, 3, 4]);
  });

  it('converts a declared struct where an anonymous struct type is required', async () => {
    const declarations = [
      'struct Named:\n  x: Int',
      'trait Gives:\n  fn give(self: Self) -> struct { x: Int }',
      'struct P:\n  n: Int',
      'fn give(self: P) -> Named: Named{x: self.n}',
      'fn use<T: Gives>(t: T) -> Int: t.give().x',
      'fn useAny(t: any(Gives)) -> Int: t.give().x',
    ].join('\n\n');
    expect(await mainGives('Array<Int>', '[use(P{n: 1}), useAny(P{n: 2})]', declarations)).toEqual([
      1, 2,
    ]);
  });

  it("converts an equivalent result laid out apart, a witness's and a stored field's", async () => {
    const pairs = '(Int, Bool) | (String, Bool)';
    const declarations = [
      `trait Pairs:\n  fn pair(self: Self) -> ${pairs}\n  fn get held(self: Self) -> ${pairs}`,
      'struct Box:\n  held: (Int | String, Bool)',
      'fn pair(self: Box) -> (Int | String, Bool): self.held',
      `fn shown(p: ${pairs}) -> String: if p == ("x", true): "x" else: "other"`,
      'fn via<T: Pairs>(t: T) -> Array<String>: [shown(t.pair()), shown(t.held)]',
    ].join('\n\n');
    expect(await mainGives('Array<String>', 'via(Box{held: ("x", true)})', declarations)).toEqual([
      'x',
      'x',
    ]);
  });

  it('refuses a result outside the required one', () => {
    const program = [
      'trait Priced:\n  fn get price(self: Self) -> Int\n  fn cost(self: Self) -> Int',
      'struct Wide:\n  price: Int?',
      'fn cost(self: Wide) -> Int?: 1',
      'fn sum<T: Priced>(t: T) -> Int: t.price + t.cost()',
      'fn subject():\n  _ = sum(Wide{price: 1})',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual(notConforming);
  });

  it('refuses a witness taking a narrower parameter', () => {
    const program = [
      'trait Sink:\n  fn put(self: Self, x: Int?) -> Int',
      'struct P:\n  base: Int',
      'fn put(self: P, x: Int) -> Int: x',
      'fn putGeneric<T: Sink>(t: T) -> Int: t.put(1)',
      'fn subject():\n  _ = putGeneric(P{base: 1})',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual(notConforming);
  });

  it('takes a & parameter exactly', () => {
    const program = [
      'trait Sink:\n  fn put(self: Self, x: &Int) -> Int',
      'struct P:\n  base: Int',
      'fn put(self: P, x: &Int?) -> Int: 1',
      'fn putGeneric<T: Sink>(t: T) -> Int:\n  let x = 1\n  t.put(&x)',
      'fn subject():\n  _ = putGeneric(P{base: 1})',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual(notConforming);
  });

  it('refuses a nested position against its composed variance', () => {
    const program = [
      'trait Each:\n  fn each(self: Self, f: fn(Int) -> Int) -> Int',
      'struct W:\n  n: Int',
      'fn each(self: W, f: fn(Int?) -> Int) -> Int: f(self.n)',
      'fn eachGeneric<T: Each>(t: T) -> Int: t.each(fn x: x)',
      'fn subject():\n  _ = eachGeneric(W{n: 1})',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual(notConforming);
  });

  it('takes a result no value has into any required one, as it takes Never', () => {
    const program = [
      'struct Void:\n  never: Never',
      'trait Shown:\n  fn shown(self: Self) -> any(Stringable)',
      'struct Stuck:\n  void: Void',
      'fn shown(self: Stuck) -> Void: self.void',
      'fn show<T: Shown>(t: T) -> any(Stringable): t.shown()',
      'fn held(v: Void) -> any(Stringable): v',
    ].join('\n\n');
    expect(reported(`${program}\n`).codes).toEqual([]);
  });
});

describe("a generic witness's type parameters, inferred from the required result too (§6.4, §8.1)", () => {
  // `Box` holds a handle of its parameter, so it is invariant in it: only `T` as `String?` gives the
  // required `Box<String?>`, though the parameter alone bounds `T` by `String`.
  const boxes = [
    'struct G { n: Int = 0 }',
    'trait Node:',
    '  type Seen: Inert',
    '  fn Self.make(g: G, data: Self.Seen?) -> Self',
    'struct Box<T: Inert>:',
    '  w: Shared<T?>',
    '  type Seen = T?',
    'fn Box.make<T: Inert>(g: G, data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}',
    'fn need<N: Node>(n: N) -> Int: 1',
  ].join('\n');

  it('meets a requirement for an optional instantiation', () => {
    expect(reported(`${boxes}\nfn f(b: Box<String?>) -> Int: need(b)`).codes).toEqual([]);
  });

  it('meets it for a required one alike', () => {
    expect(reported(`${boxes}\nfn f(b: Box<String>) -> Int: need(b)`).codes).toEqual([]);
  });
});
