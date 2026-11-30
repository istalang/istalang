/**
 * Proposal 21's relations rows (phase 4a): unions merge by inclusion through variance (Rule 4), one
 * join taken over all its types at once (Rule 5), widening by variance (Rule 11), and the relations
 * that fitting and inference ask of the algebra.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf, hoverCodeAt, runMain, spelledTypeOf } from '../written-types.test-kit.ts';

describe('a union merges members below another (Rule 4)', () => {
  it('through a covariant argument, a function order and trait implication', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'trait A:\n  fn a(self: Self) -> Int',
      'trait B:\n  fn b(self: Self) -> Int',
    ];
    expect(spelledTypeOf('Box<"s"> | Box<String>', declarations)).toBe('Box<String>');
    expect(spelledTypeOf('(sendable fn() -> Int) | (fn() -> Int)', declarations)).toBe(
      'fn() -> Int',
    );
    expect(spelledTypeOf('any(A & B) | any(A)', declarations)).toBe('any(A)');
  });

  it("merges a struct's keys not known yet into String (B129)", () => {
    expect(codesOf('fn f<S is struct {}>(k: String | keyof(S)) -> String: k')).toEqual([]);
  });
});

describe('one join (Rule 5)', () => {
  it('is the least wrapped of types converting into each other, in either order (B125)', () => {
    for (const branches of ['x else: y', 'y else: x']) {
      expect(
        codesOf(
          'fn f(c: Bool, x: Int, y: (Int,)) -> Int:',
          `  const v = if c: ${branches}`,
          '  v + 1',
        ),
      ).toEqual([]);
    }
  });

  it('joins the two sides of ?? (B132)', async () => {
    expect(codesOf('fn f(x: "a"?) -> String: x ?? "b"')).toEqual([]);
    expect(await runMain('String', 'f(none) + f("a")', ['fn f(x: "a"?) -> String: x ?? "b"'])).toBe(
      'ba',
    );
  });
});

describe('an invariant position', () => {
  it('admits no Never in place of another type (B123)', () => {
    expect(
      codesOf(
        'struct Cell<T> { read: fn() -> T, write: fn(T) -> Unit }',
        'fn take(c: Cell<Int>) -> Int: 0',
        'fn f(c: Cell<Never>) -> Int: take(c)',
      ),
    ).toEqual([checkerDiagnostics.noMatchingOverload.code]);
    // The row as written: a handle's argument is invariant too.
    expect(codesOf('ista fn widen(s: Slot<Never>) -> Slot<Int>: s')).toEqual([
      checkerDiagnostics.typeMismatch.code,
    ]);
  });

  it('relates multiple open value members in their written order', () => {
    const declared = 'fn test<A, B>(x: (A, Int) | (String, B)) -> Int: 0';
    expect(codesOf(declared, 'fn call(x: (Bool, Int) | (String, Int)) -> Int: test(x)')).toEqual(
      [],
    );
    expect(codesOf(declared, 'fn call(x: (String, Int) | (Bool, Int)) -> Int: test(x)')).toEqual([
      checkerDiagnostics.cannotInfer.code,
    ]);
  });

  it('asks for the type arguments where several pairings of the members could hold (B148)', () => {
    const records = 'fn pair<A, B>(s: Shared<{ x: A } | { y: B }>) -> Int: 0';
    const head = 'fn f(s: Shared<{ x: Int } | { y: Bool }>) -> Int: ';
    expect(codesOf(records, `${head}pair(s)`)).toEqual([checkerDiagnostics.cannotInfer.code]);
    expect(codesOf(records, `${head}pair<Int, Bool>(s)`)).toEqual([]);
    const boxes = [
      'shared struct Box<T> { v: T }',
      'fn first<A, B>(s: Shared<Box<A> | Box<B>>) -> Array<A>: []',
    ];
    const call = 'fn g(s: Shared<Box<Int> | Box<String>>): _ = first(s)';
    expect(codesOf(...boxes, call)).toEqual([checkerDiagnostics.cannotInfer.code]);
    // No pairing at all is a mismatch, not a call short of its type arguments.
    const none = 'fn h(s: Shared<Box<Int> | Array<String>>): _ = first(s)';
    expect(codesOf(...boxes, none)).toEqual([checkerDiagnostics.typeMismatch.code]);
    // Found elsewhere, the type arguments are judged against the union then, either way round.
    const settled = 'fn settled<A, B>(s: Shared<Box<A> | Box<B>>, a: A, b: B): ()';
    const settling = (args: string) =>
      codesOf(...boxes, settled, `fn k(s: Shared<Box<Int> | Box<String>>): settled(s, ${args})`);
    expect([settling('1, "x"'), settling('"x", 1')]).toEqual([[], []]);
    expect(settling('1, true')).toEqual([checkerDiagnostics.typeMismatch.code]);
  });

  it('preserves the diagnosed order of repeated-trait witness candidates (B191)', () => {
    const trait = 'trait Conv<T> { fn conv(self: Self) -> T }';
    const pick = 'fn pick<X>(v: Shared<any(Conv<(X, Bool)>) & any(Conv<(Int, Int)>)>) -> Int: 0';
    const check = (first: string, second: string) =>
      codesOf(
        trait,
        pick,
        `fn f(v: Shared<any(Conv<${first}>) & any(Conv<${second}>)>) -> Int: pick(v)`,
      );
    expect(check('(Int, Int)', '(String, Bool)')).toEqual([checkerDiagnostics.cannotInfer.code]);
    expect(check('(String, Bool)', '(Int, Int)')).toEqual([]);
  });

  it('matches union members as a set, in any order (B126)', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'fn take<A, B>(s: Shared<Box<A> | Array<B>>) -> Int: 0',
    ];
    for (const written of ['Box<String> | Array<Int>', 'Array<Int> | Box<String>']) {
      expect(codesOf(...declarations, `fn f(s: Shared<${written}>) -> Int: take(s)`)).toEqual([]);
    }
    const tuples = 'fn pair<A, B>(s: Shared<(A, Int) | (String, B)>) -> Int: 0';
    for (const written of ['(Bool, Int) | (String, Float)', '(String, Float) | (Bool, Int)']) {
      expect(codesOf(tuples, `fn f(s: Shared<${written}>) -> Int: pair(s)`)).toEqual([]);
    }
  });

  it('pairs members one of which could equal either declared member, in any order (B126)', () => {
    // `(String, Int)` could equal `(A, Int)` or `(String, B)`, `(Bool, Int)` only `(A, Int)`: one
    // pairing fits, whichever member is written first.
    const tuples = 'fn pair<A, B>(s: Shared<(A, Int) | (String, B)>) -> Int: 0';
    for (const written of ['(Bool, Int) | (String, Int)', '(String, Int) | (Bool, Int)']) {
      expect(codesOf(tuples, `fn f(s: Shared<${written}>) -> Int: pair(s)`)).toEqual([]);
    }
  });

  it('infers one result for one union type, whatever order its members are written in (Rule 4)', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'fn first<A, B>(s: Shared<Box<A> | Box<B>>) -> Array<A>: []',
    ];
    const inferred = ['Box<Int> | Box<String>', 'Box<String> | Box<Int>'].map((written) =>
      hoverCodeAt(
        ...declarations,
        `fn f(s: Shared<${written}>):`,
        '  const ‸a = first(s)',
        '  _ = a',
      ),
    );
    expect(inferred[0]).toEqual(inferred[1]);
  });
});

describe('widening (Rule 11)', () => {
  it("keeps a parameter's sendability (B128)", () => {
    expect(
      codesOf(
        'fn f(k: sendable fn() -> Int) -> Int: k()',
        'fn g(plain: fn() -> Int) -> Int:',
        '  let h = f',
        '  h = f',
        '  h(plain)',
      ),
    ).toEqual([checkerDiagnostics.typeMismatch.code]);
  });

  it('widens a literal type in a covariant part, under let and in a join', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'fn f(c: Bool, xs0: Array<"a">, ys0: Array<"b">, b0: Box<"a">, t0: ("a", Int)):',
    ];
    for (const [initializer, widened] of [
      ['xs0', 'Array<String>'],
      ['b0', 'Box<String>'],
      ['t0', '(String, Int)'],
    ]) {
      expect(
        hoverCodeAt(...declarations, `  let ‸w = ${initializer}`, `  w = ${initializer}`),
      ).toEqual([`(variable) w: ${widened}`]);
    }
    expect(codesOf(...declarations, '  const j = if c: xs0 else: ys0', '  _ = j')).toEqual([]);
  });
});

describe('a mapped type', () => {
  it('is one type whatever the order of its named fields (B127)', () => {
    expect(
      codesOf(
        'fn f<S is struct {}>(x: { b: Int, a: Int, [K in keyof(S)]: S[K] }) -> { a: Int, b: Int, [K in keyof(S)]: S[K] }: x',
      ),
    ).toEqual([]);
  });
});

/*
 * QA (phase 4a): the rows above run as programs, lowering included, so a merge, a join or a
 * relation the checker accepts is also laid out and converted as it decided.
 */

describe('the relations rows, run', () => {
  it('runs a merged covariant union, rebuilding a member below the other (Rule 4)', async () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'fn lit(a: Box<"s"> | Box<String>) -> String: a.v',
      'fn show(x: Box<Int> | Box<Int | String>) -> String:',
      '  match x.v:',
      '    case Int as i: "i" + i.toString()',
      '    case String as s: s',
    ];
    expect(
      await mainGives(
        'String',
        [
          'const s: Box<"s"> = Box{v: "s"}',
          'const one: Box<Int> = Box{v: 1}',
          'lit(s) + lit(Box{v: "t"}) + show(one) + show(Box<Int | String>{v: "q"})',
        ].join('\n'),
        declarations.join('\n'),
      ),
    ).toBe('sti1q');
  });

  it('runs a merged function union and a merged any union (Rule 4, B135)', async () => {
    const declarations = [
      'trait A:\n  fn a(self: Self) -> Int',
      'trait B:\n  fn b(self: Self) -> Int',
      'struct X { n: Int }',
      'fn a(self: X) -> Int: self.n',
      'fn b(self: X) -> Int: 2',
      'struct Y { n: Int }',
      'fn a(self: Y) -> Int: self.n * 10',
      'fn use(x: any(A & B) | any(A)) -> Int: x.a()',
      'fn call(f: (sendable fn() -> Int) | (fn() -> Int)) -> Int: f()',
      'fn hundred() -> Int: 100',
    ];
    expect(
      await mainGives(
        'Int',
        [
          'let k = 1000',
          'k = k + 1',
          'use(X{n: 1}) + use(Y{n: 3}) + call(hundred) + call(fn(): k)',
        ].join('\n'),
        declarations.join('\n'),
      ),
    ).toBe(31 + 100 + 1001);
  });

  it("runs a struct's keys merged into String (B129) and union members matched as a set (B126)", async () => {
    const declarations = [
      'struct P { x: Int, yy: Int }',
      'fn take(s: String) -> String: s',
      'fn names<S is struct>(s: S) -> String:',
      '  let out = ""',
      '  for K in keyof(S):',
      '    const u: String | keyof(S) = K',
      '    out = out + take(u)',
      '  out',
      'struct Box<T> { v: T }',
      'fn take<A, B>(s: Shared<Box<A> | Array<B>>) -> String:',
      '  match s->value:',
      '    case Box<A> as b: "box"',
      '    case Array<B> as a: "arr" + a.length().toString()',
    ];
    expect(
      await mainGives(
        'String',
        [
          'const one = new Shared<Array<Int> | Box<String>>{value: [1, 2]}',
          'const two = new Shared<Box<String> | Array<Int>>{value: Box{v: "x"}}',
          'names(P{x: 1, yy: 2}) + take(one) + take(two)',
        ].join('\n'),
        declarations.join('\n'),
      ),
    ).toBe('xyyarr2box');
  });

  it('runs a recursive union whose members merge once it is closed (design 2.3)', async () => {
    const declarations = [
      'type L = (Int, L) | (Int?, L) | None',
      'fn len(l: L) -> Int:',
      '  match l:',
      '    case (n, rest): 1 + len(rest)',
      '    case None: 0',
    ];
    expect(
      await mainGives(
        'Int',
        'const l: L = (1, (none, (3, none)))\nlen(l)',
        declarations.join('\n'),
      ),
    ).toBe(3);
  });

  it('runs a generic union that merges once instantiated, its member converted (§4.2 Collapse)', async () => {
    // At `T = Int`, `Box<T> | Box<Int?>` is `Box<Int?>`: the body's `Box<T>` must reach the caller
    // as a `Box<Int?>`, its `v` an optional, not the `Box<Int>` laid out as it was.
    const declarations = [
      'struct Box<T> { v: T }',
      'fn wrap<T>(x: Box<T>) -> Box<T> | Box<Int?>: x',
      'fn each<T>(xs: Array<T>) -> Array<T> | Array<Int?>: xs',
    ];
    expect(
      await mainGives(
        'Int',
        '(wrap<Int>(Box{v: 4}).v ?? -1) + (each<Int>([20])[0] ?? -1)',
        declarations.join('\n'),
      ),
    ).toBe(24);
  });

  it('runs a generic union that merges once instantiated, its member entered by a conversion', async () => {
    // The body puts `x` into `(T,)` by tupling it and `p` into `{ x: T }` as its shape; at `T = Int`
    // each member merges into the `Int?` one, so the value must reach the caller laid out as that.
    const declarations = [
      'struct Box<T> { v: T }',
      'struct P<T> { x: T }',
      'fn tupled<T>(x: T) -> (T,) | (Int?,): x',
      'fn shaped<T>(p: P<T>) -> { x: T } | { x: Int? }: p',
      'fn boxed<T>(x: Box<T>) -> (Box<T>,) | (Box<Int?>,): x',
      'fn listed<T>(p: P<T>) -> Array<{ x: T } | { x: Int? }>: [p]',
    ];
    expect(
      await mainGives(
        'Int',
        [
          '(tupled<Int>(1).0 ?? -1) + (shaped<Int>(P{x: 20}).x ?? -1)',
          ' + (boxed<Int>(Box{v: 300}).0.v ?? -1) + (listed<Int>(P{x: 4000})[0].x ?? -1)',
        ].join(''),
        declarations.join('\n'),
      ),
    ).toBe(4321);
  });
});

describe('the one join (Rule 5), its type', () => {
  // The branches give `a: Int`, `b: (Int,)` and `c: ((Int,),)` in the order written; each run
  // picks every branch once, so the digits name the branches in that order.
  it.each([
    ['a', 'b', 'c', '123'],
    ['c', 'a', 'b', '312'],
    ['b', 'c', 'a', '231'],
  ])(
    'is the least wrapped type the others convert into: %s, %s, %s',
    async (first, second, third, digits) => {
      const declarations = [
        'fn pick(i: Int, a: Int, b: (Int,), c: ((Int,),)) -> Int:',
        `  const v = match i:\n    case 0: ${first}\n    case 1: ${second}\n    case _: ${third}`,
        '  v.0',
      ];
      expect(
        hoverCodeAt(...declarations.map((line) => line.replace('const v', 'const ‸v'))),
      ).toEqual(['(variable) v: (Int,)']);
      expect(
        await runMain(
          'String',
          '[0, 1, 2].map(fn(i: Int) -> String: pick(i, 1, (2,), ((3,),)).toString()).join("")',
          declarations,
        ),
      ).toBe(digits);
    },
  );

  it('joins ordered positions by their order: simple and ista to ista, live and ista to none', () => {
    const functions = ['fn s() -> Int: 1', 'ista fn i() -> Int: 2', 'live fn l() -> Int: 3'];
    for (const branches of ['s else: i', 'i else: s']) {
      expect(
        hoverCodeAt(
          ...functions,
          'ista fn pick(c: Bool) -> Int:',
          `  const ‸f = if c: ${branches}`,
          '  f()',
        ),
      ).toEqual(['(variable) f: sendable ista fn() -> Int']);
    }
    expect(
      codesOf(...functions, 'ista fn pick(c: Bool) -> Int:', '  const f = if c: l else: i', '  0'),
    ).toContain(checkerDiagnostics.branchTypes.code);
  });
});

// A tuple of a union where the union of its tuples is expected needs a conversion of its own,
// which phase 6 adds with its row (docs/work/done/type-algebra/plan.md).
describe('two forms of one set (Rule 4, note 3)', () => {
  it('accepts the other way round', () => {
    expect(codesOf('fn give(t: (Int, String) | (Int, Bool)) -> (Int, String | Bool): t')).toEqual(
      [],
    );
  });
});

describe('Future<Never> (Rule 14.6) and invariance (B123)', () => {
  it('lets a future of Never stand for any future of its kind, and no other future widen', () => {
    expect(codesOf('live fn f(x: Future<Never, "live">) -> Future<Int, "live">: x')).toEqual([]);
    expect(spelledTypeOf('Future<Never, "live"> | Future<Int, "live">')).toBe(
      'Future<Int, "live">',
    );
    expect(codesOf('live fn f(x: Future<Int, "live">) -> Future<Int?, "live">: x')).toEqual([
      checkerDiagnostics.typeMismatch.code,
    ]);
  });

  it('admits no function giving Never for one giving another type at an invariant position', () => {
    expect(codesOf('fn f(s: Shared<fn() -> Never>) -> Shared<fn() -> Int>: s')).toEqual([
      checkerDiagnostics.typeMismatch.code,
    ]);
  });
});
