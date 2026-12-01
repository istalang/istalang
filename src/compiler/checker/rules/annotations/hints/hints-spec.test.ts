/**
 * Diagnostic hints (§5.5, §4.6, §16) end to end through the checker, one behavior per test, over
 * what hints.test.ts leaves: a hint across modules and across edits, a `Never` met in each position
 * a value is expected, a call no overload takes, `@MustUse` on every shape of value that holds one,
 * and the placeholders of every text a hint carries.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf, ownModules } from '../../../../program/program.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkedRevision } from '../../../revisions.test-kit.ts';
import type { ProgramChecker } from '../../../wiring/program/program-checker.ts';
import { worded } from './hints.test-kit.ts';

const strings = (hint: string) => [
  `@OnEmpty{"${hint}"}`,
  'type Strings<T> = match T:',
  '  case String: T',
];

/** Just what each diagnostic says, with where it stands. */
const saying = (diagnostics: ReturnType<typeof worded>) =>
  diagnostics.map(({ code, at, message }) => ({ code, at, message }));

describe('@OnEmpty, where a value meets the `Never` of a use', () => {
  it.each([
    ['a field', ['struct H { data: Strings<Int> }', 'fn f() -> H: H{data: "a"}'], '"a"'],
    ['a return type', ['fn f() -> Strings<Int>: 1'], '1'],
    ['a local’s annotation', ['fn f():', '  const x: Strings<Int> = 1', '  _ = x'], '1'],
    ['an element of an array', ['fn t(x: Array<Strings<Int>>): ()', 'fn f(): t([1])'], '[1]'],
    ['an item of a tuple', ['fn t(x: (Strings<Int>, Int)): ()', 'fn f(): t((1, 2))'], '(1, 2)'],
    [
      'a type argument written at the call',
      ['fn t<W>(x: Strings<W>): ()', 'fn f(): t<Int>(1)'],
      '1',
    ],
    ['a type argument inferred', ['fn t<W>(w: W, x: Strings<W>): ()', 'fn f(): t(1, 1)'], '1'],
  ])('words 5001 for %s', (_name, body, at) => {
    expect(saying(worded([...strings('wants a String, given {T}'), ...body].join('\n')))).toEqual([
      { code: 5001, at, message: 'wants a String, given Int' },
    ]);
  });

  it('keeps the default message, unworded, when the alias carries no hint', () => {
    const found = worded(
      [
        'type Strings<T> = match T:',
        '  case String: T',
        'fn t(x: Strings<Int>): ()',
        'fn f(): t(1)',
      ].join('\n'),
    );
    expect(found).toEqual([
      { code: 5001, at: '1', message: 'Expected Strings<Int>, found Int.', related: [] },
    ]);
  });

  it('words a use whose alias an importing module reads, and again after the hint is edited', () => {
    const main = [
      "import Strings from '/pkg/lib'",
      'fn t(x: Strings<Int>): ()',
      'fn f(): t(1)',
    ].join('\n');
    const files = (hint: string) => ({ 'main.ista': main, lib: strings(hint).join('\n') });
    const messagesOf = (checker: ProgramChecker) =>
      checker.diagnosticsOf(idOf('main.ista')).map((each) => each.message);

    const first = stdProgramOf(files('first {T}'));
    const firstChecker = checkedRevision(first, ownModules);
    expect(messagesOf(firstChecker)).toEqual(['first Int']);

    const edited = stdProgramOf(files('second {T}'), first);
    const revised = checkedRevision(edited, ownModules, { previous: firstChecker, revision: 1 });
    expect(messagesOf(revised)).toEqual(['second Int']);
  });
});

describe('@OnEmpty, on a call no overload takes', () => {
  it('words a call an argument’s `Never` keeps from every overload, and reports none of its lambdas', () => {
    const source = [
      ...strings('no {T}'),
      'struct Row<R> { row: fn(R) -> R }',
      'fn row<W>(w: W) -> Row<Strings<W>>: Row{row: fn(r): r}',
      'fn go<E>(r: Row<"a">, h: fn(E) -> Int): ()',
      'fn go<E>(r: Row<"b">, h: fn(E) -> Int): ()',
      'fn f(): go(row(5), fn(e): e.nothing())',
    ].join('\n');
    expect(saying(worded(source))).toEqual([
      { code: 5002, at: 'go(row(5), fn(e): e.nothing())', message: 'no Int' },
    ]);
  });
});

describe('a call no overload takes', () => {
  it.each([
    ['a literal argument', 'go("x", fn(e): 0)'],
    ['a lambda using its parameter', 'go("x", fn(e): e.foo())'],
  ])('reports 5002 alone, and no 5100 for its lambda, with %s', (_name, call) => {
    const source = [
      'fn go<E>(a: Int, g: fn(E) -> Int): ()',
      'fn go<E>(a: Bool, g: fn(E) -> Int): ()',
      `fn f(): ${call}`,
    ].join('\n');
    expect(reported(source).codes).toEqual([5002]);
  });

  it('reports 5002 for a call nested in a lambda of another such call', () => {
    const source = [
      'fn go<E>(a: Int, g: fn(E) -> Int): ()',
      'fn go<E>(a: Bool, g: fn(E) -> Int): ()',
      'fn f(): go("x", fn(e): { const x = go("y", fn(z): 0); 0 })',
    ].join('\n');
    expect(reported(source).codes).toEqual([5002, 5002]);
  });

  it('still reports 5100 for a lambda whose call an overload does take', () => {
    const source = [
      'fn go<E>(a: Int, g: fn(E) -> Int): ()',
      'fn go<E>(a: Bool, g: fn(E) -> Int): ()',
      'fn f(): go(1, fn(e): 0)',
    ].join('\n');
    expect(reported(source).codes).toEqual([5100]);
  });
});

describe('@OnUnmet', () => {
  it('names the trait’s own type parameters beside {Self}, in its message and its note', () => {
    const source = [
      '@OnUnmet{message: "{Self} / {T}", note: "n {T}"}',
      'trait Shows<T> { fn show(self: Self, t: T) -> String }',
      'fn d<S is Shows<Int>>(x: S) -> String: "a"',
      'fn f() -> String: d(5)',
    ].join('\n');
    const [found, ...others] = worded(source);
    expect(others).toEqual([]);
    expect(found?.code).toBe(5101);
    expect(found?.message).toBe('Int / Int');
    expect(found?.related).toContain('Shows: n Int');
  });

  it('words the unmet constraint of the overload that was picked, among overloads', () => {
    const source = [
      '@OnUnmet{message: "{Self} lacks it"}',
      'trait Shows { fn show(self: Self) -> String }',
      'fn d<S is Shows>(x: S) -> String: x.show()',
      'fn d(x: Bool, y: Int) -> String: ""',
      'fn f() -> String: d(5)',
    ].join('\n');
    expect(saying(worded(source))).toEqual([{ code: 5101, at: 'd(5)', message: 'Int lacks it' }]);
  });

  it('takes no single-string short form, its message and note being two fields', () => {
    expect(reported('@OnUnmet{"x"}\ntrait T { fn t(self: Self) -> Int }').codes).toEqual([5204]);
  });
});

describe('@MustUse, over what holds a value of the type', () => {
  const tk = ['@MustUse{"keep {T}"}', 'struct Tk<T> { v: T }', 'fn mk() -> Tk<Int>: Tk{v: 1}'];

  it.each([
    ['an optional', 'fn g() -> Tk<Int>?: none', 'g()'],
    ['an array', 'fn g() -> Array<Tk<Int>>: []', 'g()'],
    ['a tuple', 'fn g() -> (Tk<Int>, Int): (mk(), 1)', 'g()'],
    ['a union', 'fn g() -> Tk<Int> | Int: 1', 'g()'],
    ['a struct’s field', 'struct W { t: Tk<Int> }\nfn g() -> W: W{t: mk()}', 'g()'],
  ])('reports a bare %s of it, worded', (_name, declaration, call) => {
    const source = [...tk, declaration, 'fn f():', `  ${call}`, '  ()'].join('\n');
    expect(saying(worded(source))).toEqual([{ code: 5025, at: call, message: 'keep Int' }]);
  });

  it('reports a value of a generic enum declared with it, its type arguments worded', () => {
    const source = [
      '@MustUse{"enum {T}"}',
      'enum E<T> { A(v: T), B }',
      'fn mk() -> E<String>: E.B',
      'fn f():',
      '  mk()',
      '  ()',
    ].join('\n');
    expect(saying(worded(source))).toEqual([{ code: 5025, at: 'mk()', message: 'enum String' }]);
  });

  it('accepts `_ =` for each of them, as for a Result', () => {
    const source = [
      ...tk,
      'fn g() -> Tk<Int>?: none',
      'fn f():',
      '  _ = g()',
      '  _ = mk()',
      '  ()',
    ].join('\n');
    expect(reported(source).codes).toEqual([]);
  });

  it.each([
    ['an optional', 'Result<Int, String>?'],
    ['a union', 'Result<Int, String> | Int'],
    ['a struct’s field', 'W'],
    ['an alias of it', 'R'],
  ])('keeps a bare Result, %s, must-use, its own default text', (_name, type) => {
    const source = [
      'struct W { r: Result<Int, String> }',
      'type R = Result<Int, String>',
      `fn g(x: Int) -> ${type}: panic("no value")`,
      'fn f():',
      '  g(1)',
      '  ()',
    ].join('\n');
    expect(worded(source).map(({ code, at, related }) => ({ code, at, related }))).toEqual([
      { code: 5025, at: 'g(1)', related: [] },
    ]);
  });

  it('is refused on an extern struct, a type alias and a function', () => {
    expect(reported('@MustUse{}\nextern struct X').codes).toEqual([5903]);
    expect(reported('@MustUse{}\ntype X = Int').codes).toEqual([5903]);
    expect(reported('@MustUse{}\nfn x(): ()').codes).toEqual([5903]);
  });
});

describe('a hint’s placeholders, in every text it carries', () => {
  it.each([
    ['@OnEmpty{"{Self}"}\ntype Strings<T> = match T:\n  case String: T', '@OnEmpty{"{Self}"}'],
    [
      '@OnUnmet{message: "m", note: "{Nope}"}\ntrait Shows { fn show(self: Self) -> String }',
      '@OnUnmet{message: "m", note: "{Nope}"}',
    ],
    ['@MustUse{"keep {Nope}"}\nstruct Tk<T> { v: T }', '@MustUse{"keep {Nope}"}'],
    ['@Warn{"{T}"}\nfn w<T>(x: T): ()', '@Warn{"{T}"}'],
  ])('refuse one naming nothing, at the annotation: %s', (source, annotation) => {
    expect(reported(source)).toEqual({ codes: [5918], spanTexts: [annotation] });
  });

  it('read `{{` as a brace and a lone `}` as itself', () => {
    const source = [...strings('a {{ b } c {T}'), 'fn t(x: Strings<Int>): ()', 'fn f(): t(1)'].join(
      '\n',
    );
    expect(saying(worded(source))).toEqual([{ code: 5001, at: '1', message: 'a { b } c Int' }]);
  });
});
