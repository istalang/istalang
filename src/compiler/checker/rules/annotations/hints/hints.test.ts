/**
 * Diagnostic hints (§5.5, §4.6, §16): a declaration's `@OnEmpty`, `@OnUnmet` and `@MustUse` word
 * the diagnostics about it, keeping their codes and spans, the compiler's own message and the note
 * related locations at the declaration, across modules and edits; `@MustUse` also makes a type's
 * values must-use, whatever its text; a placeholder naming nothing is refused where it is written.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf, ownModules } from '../../../../program/program.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkedRevision } from '../../../revisions.test-kit.ts';
import type { ProgramChecker } from '../../../wiring/program/program-checker.ts';
import { worded } from './hints.test-kit.ts';
import { rendered, unknownPlaceholder } from './templates.ts';

/** Text with no brace in it. */
const braceless = /^[^{}]*$/u;

/** `type Strings<T>`, `Never` for any `T` but a String, with `hint`'s text. */
const strings = (hint = 'wants a String, given {T}') => [
  `@OnEmpty{"${hint}"}`,
  'type Strings<T> = match T:',
  '  case String: T',
];

/** Just what each diagnostic says, with where it stands. */
const saying = (diagnostics: ReturnType<typeof worded>) =>
  diagnostics.map(({ code, at, message }) => ({ code, at, message }));

describe('@OnEmpty', () => {
  it('words a value meeting the `Never` a use gave, the default message at the alias', () => {
    const source = [...strings(), 'fn takes(x: Strings<Int>): ()', 'fn f(): takes(1)'];
    expect(worded(source.join('\n'))).toEqual([
      {
        code: 5001,
        at: '1',
        message: 'wants a String, given Int',
        related: ['Strings: Expected Strings<Int>, found Int.'],
      },
    ]);
  });

  it.each([
    ['a field', ['struct H { data: Strings<Int> }', 'fn f() -> H: H{data: "a"}'], '"a"'],
    ['a return type', ['fn f() -> Strings<Int>: 1'], '1'],
    ['a local’s annotation', ['fn f():', '  const x: Strings<Int> = 1', '  _ = x'], '1'],
    ['an element of an array', ['fn t(x: Array<Strings<Int>>): ()', 'fn f(): t([1])'], '[1]'],
    ['an item of a tuple', ['fn t(x: (Strings<Int>, Int)): ()', 'fn f(): t((1, 2))'], '(1, 2)'],
    ['a type argument written', ['fn t<W>(x: Strings<W>): ()', 'fn f(): t<Int>(1)'], '1'],
    ['a type argument inferred', ['fn t<W>(w: W, x: Strings<W>): ()', 'fn f(): t(1, 1)'], '1'],
    [
      'another alias’s body',
      ['type Mine = Strings<Int>', 'fn t(x: Mine): ()', 'fn f(): t(1)'],
      '1',
    ],
    [
      'a generic alias’s body',
      ['type Wrap<T> = Strings<T>', 'fn t(x: Wrap<Int>): ()', 'fn f(): t(1)'],
      '1',
    ],
    [
      'a type match’s case',
      [
        'type Outer<T> = match T:',
        '  case Int: Strings<T>',
        'fn t(x: Outer<Int>): ()',
        'fn f(): t(1)',
      ],
      '1',
    ],
  ])('words 5001 where the use stands in %s', (_name, body, at) => {
    expect(saying(worded([...strings(), ...body].join('\n')))).toEqual([
      { code: 5001, at, message: 'wants a String, given Int' },
    ]);
  });

  it.each([
    ['an alias with no hint', ['type Strings<T> = match T:', '  case String: T'], 'Strings<Int>'],
    ['a `Never` no alias gave', [], 'Result<Int, Never>'],
  ])('keeps the default message of %s', (_name, declarations, type) => {
    const source = [...declarations, `fn t(x: ${type}): ()`, 'fn f(): t(1)'].join('\n');
    expect(worded(source)).toEqual([
      { code: 5001, at: '1', message: `Expected ${type}, found Int.`, related: [] },
    ]);
  });

  it('words a call no overload takes since an argument holds one, with no failure of its lambdas', () => {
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

  it('words a use whose alias an importing module reads, and again after the hint is edited', () => {
    const main = ["import Strings from '/pkg/lib'", 'fn t(x: Strings<Int>): ()', 'fn f(): t(1)'];
    const files = (hint: string) => ({
      'main.ista': main.join('\n'),
      lib: strings(hint).join('\n'),
    });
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

describe('@OnUnmet', () => {
  it('words a type not meeting the trait, `{Self}` the type, its note and the default related', () => {
    const source = [
      '@OnUnmet{message: "{Self} can\'t be shown", note: "give {Self} a show"}',
      'trait Shows { fn show(self: Self) -> String }',
      'fn display<S is Shows>(x: S) -> String: x.show()',
      'fn f() -> String: display(5)',
    ].join('\n');
    expect(worded(source)).toEqual([
      {
        code: 5101,
        at: 'display(5)',
        message: "Int can't be shown",
        related: [
          'Shows: give Int a show',
          "Shows: Int doesn't satisfy Shows: it needs 'show' as Shows declares it.",
        ],
      },
    ]);
  });

  it('names the trait’s own type parameters beside `{Self}`', () => {
    const source = [
      '@OnUnmet{message: "{Self} / {T}", note: "n {T}"}',
      'trait Shows<T> { fn show(self: Self, t: T) -> String }',
      'fn d<S is Shows<Int>>(x: S) -> String: "a"',
      'fn f() -> String: d(5)',
    ].join('\n');
    const [found, ...others] = worded(source);
    expect(others).toEqual([]);
    expect(found?.message).toBe('Int / Int');
    expect(found?.related).toContain('Shows: n Int');
  });

  it('words the unmet constraint of the overload picked among overloads', () => {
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

describe('@MustUse', () => {
  const tk = ['@MustUse{"keep {T}"}', 'struct Tk<T> { v: T }', 'fn mk() -> Tk<Int>: Tk{v: 1}'];

  it.each([
    ['the value itself', 'fn g() -> Tk<Int>: mk()'],
    ['an optional', 'fn g() -> Tk<Int>?: none'],
    ['an array', 'fn g() -> Array<Tk<Int>>: []'],
    ['a tuple', 'fn g() -> (Tk<Int>, Int): (mk(), 1)'],
    ['a union', 'fn g() -> Tk<Int> | Int: 1'],
    ['a struct’s field', 'struct W { t: Tk<Int> }\nfn g() -> W: W{t: mk()}'],
  ])('reports a bare value holding one in %s, worded', (_name, declaration) => {
    const source = [...tk, declaration, 'fn f():', '  g()', '  ()'].join('\n');
    expect(saying(worded(source))).toEqual([{ code: 5025, at: 'g()', message: 'keep Int' }]);
  });

  it('reports a value of a generic enum declared with it, its type arguments worded', () => {
    const source = [
      '@MustUse{"enum {T}"}',
      'enum E<T> { A(v: T), B }',
      'fn f(): { E.B<String>(); () }',
    ];
    expect(saying(worded(source.join('\n')))).toEqual([
      { code: 5025, at: 'E.B<String>()', message: 'enum String' },
    ]);
  });

  it('keeps the default text with no message', () => {
    const source = ['@MustUse{}', 'enum Flag { Up, Down }', 'fn f(): { Flag.Up; () }'].join('\n');
    expect(saying(worded(source))).toEqual([
      {
        code: 5025,
        at: 'Flag.Up',
        message: "A Flag must be used: keep it in a variable, or discard it explicitly with '_ ='.",
      },
    ]);
  });

  it('makes its values must-use whatever its text, one naming nothing refused at the annotation', () => {
    const source = ['@MustUse{"{X}"}', 'struct S { v: Int }', 'fn f(): { S{v: 1}; () }'].join('\n');
    expect(reported(source)).toEqual({
      codes: [5918, 5025],
      spanTexts: ['@MustUse{"{X}"}', 'S{v: 1}'],
    });
  });

  it('accepts `_ =` for a value holding one', () => {
    const source = [...tk, 'fn g() -> Tk<Int>?: none', 'fn f():', '  _ = g()', '  _ = mk()'];
    expect(reported(source.join('\n')).codes).toEqual([]);
  });

  it.each([
    ['itself', 'Result<Int, String>'],
    ['an optional', 'Result<Int, String>?'],
    ['a union', 'Result<Int, String> | Int'],
    ['a struct’s field', 'W'],
    ['an alias of it', 'R'],
  ])(
    'keeps a bare Result, in %s, must-use with its default text, and `_ =` discarding it',
    (_n, type) => {
      const source = [
        'struct W { r: Result<Int, String> }',
        'type R = Result<Int, String>',
        `fn g(x: Int) -> ${type}: panic("no value")`,
        'fn f():',
        '  g(1)',
        '  _ = g(2)',
      ].join('\n');
      expect(worded(source).map(({ code, at, related }) => ({ code, at, related }))).toEqual([
        { code: 5025, at: 'g(1)', related: [] },
      ]);
    },
  );

  it('leaves a future undiscardable', () => {
    expect(reported('ista fn f(x: Future<Int, "ista">): _ = x')).toEqual({
      codes: [5025],
      spanTexts: ['_'],
    });
  });
});

describe('where a hint stands', () => {
  it.each([
    ['@OnEmpty on a struct', '@OnEmpty{"x"}\nstruct S'],
    ['@MustUse on a trait', '@MustUse{}\ntrait T { fn t(self: Self) -> Int }'],
    ['@MustUse on an extern struct', '@MustUse{}\nextern struct X'],
    ['@MustUse on a type alias', '@MustUse{}\ntype X = Int'],
    ['@MustUse on a function', '@MustUse{}\nfn x(): ()'],
  ])('refuses %s', (_name, source) => {
    expect(reported(source).codes).toEqual([5903]);
  });
});

describe('a hint’s placeholders', () => {
  it.each([
    ['@OnEmpty{"{Self}"}\ntype Strings<T> = match T:\n  case String: T', '@OnEmpty{"{Self}"}'],
    [
      '@OnUnmet{message: "m", note: "{Nope}"}\ntrait Shows { fn show(self: Self) -> String }',
      '@OnUnmet{message: "m", note: "{Nope}"}',
    ],
    ['@MustUse{"oops {T"}\nstruct Open<T> { v: T }', '@MustUse{"oops {T"}'],
    ['@Warn{"{T}"}\nfn w<T>(x: T): ()', '@Warn{"{T}"}'],
  ])('refuse one naming nothing, or unclosed, at the annotation: %s', (source, annotation) => {
    expect(reported(source)).toEqual({ codes: [5918], spanTexts: [annotation] });
  });

  it('read `{{` as a brace and a lone `}` as itself', () => {
    const source = [...strings('a {{ b } c {T}'), 'fn t(x: Strings<Int>): ()', 'fn f(): t(1)'];
    expect(saying(worded(source.join('\n')))).toEqual([
      { code: 5001, at: '1', message: 'a { b } c Int' },
    ]);
  });

  it('write braces in `@Warn`’s message too', () => {
    const source = '@Warn{"write {{a}} instead"}\nfn old(): ()\nfn f(): old()';
    expect(saying(worded(source))).toEqual([
      { code: 5915, at: 'old()', message: 'write {a} instead' },
    ]);
  });

  it('render each name as given and `{{`, `}}` as braces, whatever the text around them', () => {
    const text = fc.stringMatching(braceless);
    fc.assert(
      fc.property(text, text, (before, after) => {
        const template = `${before}{{${after}}}{T}`;
        expect(unknownPlaceholder(template, ['T'])).toBeUndefined();
        expect(rendered(template, (name) => `<${name}>`)).toBe(`${before}{${after}}<T>`);
      }),
    );
  });
});
