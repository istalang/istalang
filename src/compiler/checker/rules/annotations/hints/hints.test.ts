/**
 * Diagnostic hints (§5.5): a declaration's `@OnEmpty`, `@OnUnmet` and `@MustUse` word the
 * diagnostics about it, keeping their codes and spans, the compiler's own message a related
 * location at the declaration; a placeholder naming nothing is refused where the hint is written.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';
import { worded } from './hints.test-kit.ts';
import { rendered, unknownPlaceholder } from './templates.ts';

/** Text with no brace in it. */
const braceless = /^[^{}]*$/u;

const strings = [
  '@OnEmpty{"wants a String, given {T}"}',
  'type Strings<T> = match T:',
  '  case String: T',
];

describe('@OnEmpty on a type alias', () => {
  it('words a value meeting the `Never` a use gave, the default message at the alias', () => {
    expect(
      worded([...strings, 'fn takes(x: Strings<Int>): ()', 'fn f(): takes(1)'].join('\n')),
    ).toEqual([
      {
        code: 5001,
        at: '1',
        message: 'wants a String, given Int',
        related: ['Strings: Expected Strings<Int>, found Int.'],
      },
    ]);
  });

  it('words a call no overload takes since an argument holds one, with no failure of its lambdas', () => {
    const source = [
      ...strings,
      'struct Caught<E> { handler: fn(E) -> Int }',
      'fn catching<E>(handler: fn(E) -> Int) -> Caught<E>: Caught{handler}',
      'struct Tried<R> { row: fn(R) -> R }',
      'fn attempt<W>(w: W) -> Tried<Strings<W>>: Tried{row: fn(r): r}',
      'fn go(t: Tried<"a">, c: fn() -> Caught<Int>): ()',
      'fn go(t: Tried<"b">, c: fn() -> Caught<Bool>): ()',
      'fn f(): go(attempt(5), fn(): catching(fn(e): 0))',
    ].join('\n');
    expect(worded(source).map(({ code, message }) => ({ code, message }))).toEqual([
      { code: 5002, message: 'wants a String, given Int' },
    ]);
  });

  it('words a `Never` a use gave through another alias’s body or a type match’s case', () => {
    for (const [declared, used] of [
      ['type Mine = Strings<Int>', 'Mine'],
      ['type Wrap<T> = Strings<T>', 'Wrap<Int>'],
      ['type Outer<T> = match T:\n  case Int: Strings<T>', 'Outer<Int>'],
    ]) {
      const source = [...strings, declared, `fn takes(x: ${used}): ()`, 'fn f(): takes(1)'];
      expect(worded(source.join('\n')).map(({ message }) => message)).toEqual([
        'wants a String, given Int',
      ]);
    }
  });

  it('words nothing about a `Never` no hinted alias gave', () => {
    const { codes } = reported('fn takes(x: Result<Int, Never>): ()\nfn f(): takes(Err(1))');
    const words = worded('fn takes(x: Result<Int, Never>): ()\nfn f(): takes(Err(1))');
    expect(codes).toContain(5001);
    expect(words.every(({ related }) => related.length === 0)).toBe(true);
  });

  it('stands only on a type alias', () => {
    expect(reported('@OnEmpty{"x"}\nstruct S').codes).toEqual([5903]);
  });
});

describe('@OnUnmet on a trait', () => {
  it('words a type not meeting it, `{Self}` the type, its note and the default message related', () => {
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
});

describe('@MustUse on a struct or an enum', () => {
  it('makes its values must-use, worded by its message, and `_ =` discards one', () => {
    const source = [
      '@MustUse{"redeem the Ticket<{T}>"}',
      'struct Ticket<T> { value: T }',
      '@MustUse{}',
      'enum Flag { Up, Down }',
      'fn ticket() -> Ticket<Int>: Ticket{value: 1}',
      'fn flag() -> Flag: Flag.Up',
      'fn f():',
      '  ticket()',
      '  flag()',
      '  _ = ticket()',
      '  _ = flag()',
    ].join('\n');
    expect(worded(source).map(({ code, at, message }) => ({ code, at, message }))).toEqual([
      { code: 5025, at: 'ticket()', message: 'redeem the Ticket<Int>' },
      {
        code: 5025,
        at: 'flag()',
        message: "A Flag must be used: keep it in a variable, or discard it explicitly with '_ ='.",
      },
    ]);
  });

  it('keeps a Result must-use and `_ =`-discardable, and a future undiscardable', () => {
    expect(reported('fn f(r: Result<Int, String>): { r; () }')).toEqual({
      codes: [5025],
      spanTexts: ['r'],
    });
    expect(reported('fn f(r: Result<Int, String>): _ = r').codes).toEqual([]);
    expect(reported('ista fn f(x: Future<Int, "ista">): _ = x')).toEqual({
      codes: [5025],
      spanTexts: ['_'],
    });
  });

  it('stands only on a struct or an enum declaration', () => {
    expect(reported('@MustUse{}\ntrait T { fn t(self: Self) -> Int }').codes).toEqual([5903]);
  });
});

describe('a hint’s placeholders', () => {
  it('are refused where the hint is written when they name no type parameter', () => {
    expect(reported('@MustUse{"{X}"}\nstruct Wrong<T> { v: T }')).toEqual({
      codes: [5918],
      spanTexts: ['@MustUse{"{X}"}'],
    });
    expect(reported('@Warn{"{T}"}\nfn w<T>(x: T): ()').codes).toEqual([5918]);
    expect(reported('@MustUse{"oops {T"}\nstruct Open<T> { v: T }').codes).toEqual([5918]);
    expect(
      reported('@OnUnmet{message: "{Self} {{ok}"}\ntrait T { fn t(self: Self) -> Int }').codes,
    ).toEqual([]);
  });

  it('write braces in `@Warn`’s message too', () => {
    const source = '@Warn{"write {{a}} instead"}\nfn old(): ()\nfn f(): old()';
    expect(worded(source).map(({ code, message }) => ({ code, message }))).toEqual([
      { code: 5915, message: 'write {a} instead' },
    ]);
  });

  it('render each name as given and `{{` as a brace, whatever the text around them', () => {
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
