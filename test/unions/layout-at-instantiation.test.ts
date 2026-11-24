/**
 * A generic body's fits at instances that reshape its types (proposal 21 plan, phase 8): the body
 * records what goes where in its own types, and each instance fits its own types again, keeping the
 * union member the generic check chose (§8.1, a body is checked once). Each case reaches a reshaping
 * instance through another construct than a function's result, which `relations.test.ts` and
 * `written-operators.test.ts` cover: `(T,) | (Int?,)` at `T = Int` merges `(Int,)` into `(Int?,)`
 * (Rule 4), and `T - None` at `T = Int?` is laid out as `Int` (Rule 6). A wrong layout shows as a
 * crash or as a value read as `none`, so every case reads the value back.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

/** A reshaping instance reached through one construct: its declarations, `_main`'s body, its result. */
interface Reached {
  readonly through: string;
  readonly declarations: readonly string[];
  readonly body: string;
  readonly gives: number;
}

const merged = '(T,) | (Int?,)';

const constructs: readonly Reached[] = [
  {
    through: 'an assignment',
    declarations: [`fn f<T>(x: T) -> ${merged}:`, `  let r: ${merged} = (none,)`, '  r = x', '  r'],
    body: 'f<Int>(7).0 ?? -1',
    gives: 7,
  },
  {
    through: 'a destructuring assignment',
    declarations: [
      `fn f<T>(x: T) -> ${merged}:`,
      `  let a: ${merged} = (none,)`,
      `  let b: ${merged} = (none,)`,
      '  (a, b) = (x, x)',
      '  b',
    ],
    body: 'f<Int>(4).0 ?? -1',
    gives: 4,
  },
  {
    through: "a field's write through a reference",
    declarations: [`struct H<T> { h: ${merged} }`, 'fn set<T>(s: &H<T>, x: T): s.h = x'],
    body: 'let s = H<Int>{h: (none,)}\nset(&s, 8)\ns.h.0 ?? -1',
    gives: 8,
  },
  {
    through: "a call's argument",
    declarations: [
      `fn f<T>(x: T) -> Array<${merged}>:`,
      `  let out: Array<${merged}> = []`,
      '  out.push(x)',
      '  out',
    ],
    body: 'f<Int>(41)[0].0 ?? -1',
    gives: 41,
  },
  {
    through: "a struct's field and an enum's payload",
    declarations: [
      `struct S<T> { v: ${merged} }`,
      'enum E<T>:',
      `  A(v: ${merged})`,
      'fn s<T>(x: T) -> S<T>: S<T>{v: x}',
      'fn e<T>(x: T) -> E<T>: E.A(v: x)',
      'fn payload(e: E<Int>) -> Int:',
      '  match e:',
      '    case A(v): v.0 ?? -1',
    ],
    body: '(s<Int>(9).v.0 ?? -1) + payload(e<Int>(30))',
    gives: 39,
  },
  {
    through: "a propagated error (?) and a difference's",
    declarations: [
      `fn p<T>(r: Result<Int, (T,)>) -> Result<Int, ${merged}>: Ok(r? + 1)`,
      'fn q<T>(r: Result<Int, T - None>) -> Result<Int, T>: Ok(r? + 1)',
      'fn err<E>(r: Result<Int, E>) -> E:',
      '  match r:',
      '    case Err(e): e',
      '    case Ok(_): panic("ok")',
    ],
    body: '(err(p<Int>(Err((7,)))).0 ?? -1) + (err(q<Int?>(Err(20))) ?? -1)',
    gives: 27,
  },
  {
    // On the type-algebra base each read `none`: the chain's result kept the generic layout.
    through: 'an optional chain',
    declarations: [
      'struct Box<T> { v: T }',
      `fn c<T>(b: Box<(T,)>?) -> (${merged})?: b?.v`,
      'fn d<T>(b: Box<Box<T>>?) -> (Box<T> | Box<Int?>)?: b?.v',
    ],
    body: '((c<Int>(Box{v: (5,)}) ?? (none,)).0 ?? -1) + (d<Int>(Box{v: Box{v: 60}})?.v ?? -100)',
    gives: 65,
  },
  {
    through: 'a spread, a comprehension, an if and ??',
    declarations: [
      'fn spread<T>(xs: Array<T - None>) -> Array<T>: [...xs, ...xs]',
      'fn each<T>(xs: Array<T - None>) -> Array<T>: [for x in xs: x]',
      'fn pick<T>(c: Bool, x: T - None, y: T) -> T: if c: x else: y',
      'fn either<T>(x: T?, y: T - None) -> T: x ?? y',
    ],
    body: [
      '(spread<Int?>([1, 2])[3] ?? -1) + (each<Int?>([10])[0] ?? -1)',
      ' + (pick<Int?>(true, 100, none) ?? -1) + (either<Int?>(none, 1000) ?? -1)',
    ].join(''),
    gives: 1112,
  },
  {
    through: "a generic call inside a generic body, and a function's result",
    declarations: [
      'fn inner<U>(x: U) -> (U,) | (Int?,): x',
      `fn outer<T>(x: T) -> ${merged}: inner<T>(x)`,
      'fn made<T>(g: fn() -> T - None) -> fn() -> T: g',
      'fn five() -> Int: 5',
    ],
    body: '(outer<Int>(8).0 ?? -1) + (made<Int?>(five)() ?? -1)',
    gives: 13,
  },
];

describe("a generic body's fit at an instance that reshapes its types (plan phase 8)", () => {
  it.each(constructs)('runs a value reaching it through $through', async (reached) => {
    expect(await mainGives('Int', reached.body, reached.declarations.join('\n'))).toBe(
      reached.gives,
    );
  });

  it('keeps the member of a union the generic check chose, which the instance would choose apart', async () => {
    // At `T = Int`, `x` fits `Int` as its own type, but the body put it into `(T,)` by tupling, and
    // at `T = P` the body's `p` went into the shape, though `P` is now a member of its own.
    const declarations = [
      'struct P { x: Int }',
      'fn tupled<T>(x: T) -> (T,) | Int: x',
      'fn shaped<T>(p: P) -> T | { x: Int }: p',
      'fn which(v: (Int,) | Int) -> Int:',
      '  match v:',
      '    case (n,): n + 100',
      '    case _: 1',
      'fn kind(v: P | { x: Int }) -> Int:',
      '  match v:',
      '    case P: 1',
      '    case _: 2',
    ].join('\n');
    expect(
      await mainGives('Int', 'which(tupled<Int>(5)) * 10 + kind(shaped<P>(P{x: 1}))', declarations),
    ).toBe(1052);
  });

  it("runs a struct parameter's field put where its entries' union is expected, laid out per instance (B139)", async () => {
    const declarations = [
      'struct R { a: Int, b: String }',
      'fn get<S is struct { a: Int, b: String }, K in "a" | "b">(x: S[K]) -> Int | String: x',
      'fn text(v: Int | String) -> String:',
      '  match v:',
      '    case Int as n: n.toString()',
      '    case String as s: s',
    ];
    expect(
      await mainGives(
        'String',
        'text(get<R, "a">(4)) + text(get<R, "b">("q"))',
        declarations.join('\n'),
      ),
    ).toBe('4q');
  });

  it('releases a disposable an instance converts in two steps once, when its holder goes', async () => {
    // At `T = Deferred`, `x` goes into `(T,)` by tupling, then into the optional, and `(T,)` merges
    // into the wider `(Deferred?,)`: each step copies, and only the last value holds the deferred.
    const declarations = [
      'struct Box<T> { v: T }',
      'fn wrap<T>(x: T) -> (T,)?: x',
      'fn merge<T>(x: T) -> (T,) | (Deferred<"simple">?,): x',
      'fn boxed<T>(x: Box<T>) -> Box<T> | Box<Deferred<"simple">?>: x',
      'fn note(log: Shared<String>, s: String): log->value = log->value + s',
    ].join('\n');
    const body = [
      'const log = new Shared{value: ""}',
      'const wrapped = wrap(onExit(fn(): note(log, "w")))',
      'const merged = merge<Deferred<"simple">>(onExit(fn(): note(log, "m")))',
      'const box = boxed<Deferred<"simple">>(Box{v: onExit(fn(): note(log, "b"))})',
      'note(log, "1")',
      'drop wrapped',
      'note(log, "2")',
      'drop merged',
      'note(log, "3")',
      'drop box',
      'log->value',
    ].join('\n');
    expect(await mainGives('String', body, declarations)).toBe('1w2m3b');
  });

  // Concrete code refuses `Int` where `(Int?,)` is expected (a conversion takes a value once), and
  // `T - None` at `T = Int?` is that `Int`: whether the body is refused or the instance runs is the
  // spec's to say, but the compiler must not crash on it (phase 8 QA, round 2).
  it("refuses or runs a difference tupled into its left side's tuple at an instance taking none out, never crashing", async () => {
    const declarations = [
      'fn tupled<T>(x: T - None) -> (T,): x',
      'fn either<T>(x: T - None) -> (T,) | String: x',
      'fn first(v: (Int?,) | String) -> Int:',
      '  match v:',
      '    case (n,): n ?? -1',
      '    case _: -2',
    ];
    const body = '(tupled<Int?>(3).0 ?? -1) + first(either<Int?>(40))';
    const refused = codesOf(...declarations, 'fn use() -> Int:', `  ${body}`).length > 0;
    const outcome = refused ? 'refused' : await mainGives('Int', body, declarations.join('\n'));
    expect(['refused', 43]).toContain(outcome);
  });

  it("runs a struct parameter's keys and an associated type, each laid out per instance", async () => {
    const declarations = [
      'struct P { x: Int, yy: Int }',
      'fn names<S is struct>(s: S) -> String:',
      '  let out = ""',
      '  for K in keyof(S):',
      '    const k: String = K',
      '    out = out + k',
      '  out',
      'trait Node:',
      '  type Data',
      'struct Opt:',
      '  type Data = Int?',
      'fn kept<T is Node>(d: T.Data) -> T.Data?: d',
      'fn read(v: Int?) -> String: (v ?? -1).toString()',
    ];
    const body = 'names(P{x: 1, yy: 2}) + read(kept<Opt>(5)) + read(kept<Opt>(none))';
    expect(await mainGives('String', body, declarations.join('\n'))).toBe('xyy5-1');
  });

  it('runs a mapped type and a type match put into a union an instance reshapes, each laid out per instance', async () => {
    const declarations = [
      'struct P { x: Int }',
      'type Copy<S is struct> = { [K in keyof(S)]: S[K] }',
      'fn merged<S is struct>(m: Copy<S>) -> Copy<S> | { x: Int? }: m',
      'type Opt<T> = match T:',
      '  case Int: Int?',
      '  case _: String',
      'fn kept<T>(v: Opt<T>) -> Opt<T>?: v',
      'fn read(v: Int?) -> String: (v ?? -1).toString()',
    ];
    const body = [
      'read(merged<P>(struct{x: 3}).x)',
      'read(kept<Int>(4))',
      'read(kept<Int>(none))',
      '(kept<Bool>("s") ?? "-")',
    ].join(' + ');
    expect(await mainGives('String', body, declarations.join('\n'))).toBe('34-1s');
  });

  it("refuses a type match where only its cases' union is expected, its bound not known yet (B139)", () => {
    const declarations = [
      'type Opt<T> = match T:',
      '  case Int: Int?',
      '  case _: String',
      'fn widened<T>(v: Opt<T>) -> Int? | String: v',
    ];
    expect(codesOf(...declarations)).toEqual([5001]);
  });

  // `keyof(S)` is below `String`, so below `any(Stringable)`, which only its instance converts into:
  // it fits by inclusion only while `layoutDecided` counts it undecided (parts/type-parts.ts).
  it("puts a struct parameter's keys into an any type their bound meets, converted per instance", async () => {
    const declarations = [
      'struct R { a: Int, bb: Int }',
      'fn shown<S is struct>(k: keyof(S)) -> any(Stringable): k',
    ];
    expect(await mainGives('String', 'shown<R>("bb").toString()', declarations.join('\n'))).toBe(
      'bb',
    );
  });
});
