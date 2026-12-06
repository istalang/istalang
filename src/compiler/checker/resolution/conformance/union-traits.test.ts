/**
 * A union and the traits it meets (§8.2): through functions declared for it, or through its members
 * when every member meets an object-safe trait no rule derives; and a call on a union going
 * through the one visible trait it meets that requires the function, where no function takes the
 * union whole. A call on a known struct's field by a key not known yet goes through a visible trait
 * every field it may name meets, its witness the field's an instantiation names.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const { notConforming, noMember, severalTraits } = checkerDiagnostics;

const named = [
  'trait Named:',
  '  fn name(self: Self) -> String',
  'struct Email { to: String }',
  'struct Sms { number: String }',
  'struct Fax { line: Int }',
  'fn name(self: Email) -> String: self.to',
  'fn name(self: Sms) -> String: self.number',
  'fn needNamed<T: Named>(value: T) -> String: value.name()',
];

/** The codes reported for `lines` after `named`. */
function codesAfterNamed(...lines: readonly string[]): readonly number[] {
  return reported([...named, ...lines].join('\n')).codes;
}

/** The messages reported for `lines` after `named`. */
function messagesAfterNamed(...lines: readonly string[]): readonly string[] {
  const text = [...named, ...lines].join('\n');
  const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista');
  return diagnostics.map(({ message }) => message);
}

describe('a union meeting a trait through its members', () => {
  it('meets an object-safe trait exactly when every member meets it', () => {
    const members = fc.uniqueArray(fc.constantFrom('Email', 'Sms', 'Fax'), {
      minLength: 2,
      maxLength: 3,
    });
    fc.assert(
      fc.property(members, (chosen) => {
        const union = chosen.join(' | ');
        const codes = codesAfterNamed(`fn f(x: ${union}) -> String: needNamed(x)`);
        expect(codes).toEqual(chosen.includes('Fax') ? [notConforming.code] : []);
      }),
    );
  });

  it("meets a trait for a literal member through its base's function", () => {
    expect(codesAfterNamed('fn f(x: "draft" | Int) -> String: `${x}`')).toEqual([]);
  });

  it('names the member that falls short', () => {
    expect(messagesAfterNamed('fn f(x: Email | Fax) -> String: needNamed(x)')).toEqual([
      "Email | Fax doesn't satisfy Named: it needs its member Fax to satisfy Named too.",
    ]);
  });

  it("can't meet a trait that can't follow any, nor one whose codecs JSON derives", () => {
    expect(
      messagesAfterNamed(
        'fn zero<T: Default>() -> T: T.default()',
        'fn f() -> Int | String: zero<Int | String>()',
      ),
    ).toEqual([
      "Int | String doesn't satisfy Default: it needs 'default' declared for it, as Default can't be met through its members: 'default' is static.",
    ]);
    expect(
      codesAfterNamed(
        "import * as json from '/std/json'",
        'fn f(x: Int | String) -> String: json.stringify(x)',
      ),
    ).toEqual([notConforming.code]);
  });

  it('meets a trait through a function declared for it whole beside the trait', () => {
    expect(
      codesAfterNamed(
        'fn name(self: Fax | Int) -> String: "either"',
        'fn f(x: Fax | Int) -> String: needNamed(x)',
      ),
    ).toEqual([]);
  });

  it('meets none for a member through a function whose union names a type parameter', () => {
    const generic = 'fn name<T>(self: T?) -> String: "maybe"';
    expect(codesAfterNamed(generic, 'fn f(x: Fax?) -> String: needNamed(x)')).toEqual([]);
    expect(codesAfterNamed(generic, 'fn f() -> String: needNamed(none)')).toEqual([
      notConforming.code,
    ]);
  });
});

describe('a call on a union', () => {
  it('goes through the visible trait the union meets', () => {
    expect(codesAfterNamed('fn f(x: Email | Sms) -> String: x.name()')).toEqual([]);
    expect(codesAfterNamed('fn f(x: Email | Sms) -> String: `${x.name()}`')).toEqual([]);
  });

  it('finds nothing when no visible trait the union meets requires the function', () => {
    expect(codesAfterNamed('fn f(x: Email | Fax) -> String: x.name()')).toEqual([noMember.code]);
    const hidden = [
      'trait Hidden:',
      '  fn hidden(self: Self) -> Int',
      'fn hidden(self: Int) -> Int: 1',
      'fn hidden(self: Bool) -> Int: 2',
    ];
    const between = ["import Hidden from '/pkg/hidden.ista'", 'struct Thing {}'];
    const main = [
      "import Thing from '/pkg/between.ista'",
      'fn f(x: Int | Bool) -> Int: x.hidden()',
    ];
    const others = { 'hidden.ista': hidden.join('\n'), 'between.ista': between.join('\n') };
    expect(
      reported(main.join('\n'), others).codes,
      'a trait in a module the caller never imports is not visible',
    ).toEqual([noMember.code]);
  });

  it("sees an imported module's trait only when the import names it, or its namespace or every name", () => {
    const shows = [
      'trait Shows:',
      '  fn shows(self: Self) -> Int',
      'fn shows(self: Int) -> Int: 1',
      'fn shows(self: Bool) -> Int: 2',
      'fn helper() -> Int: 0',
    ];
    const codesImporting = (importLine: string, call: string) =>
      reported([importLine, `fn f(x: Int | Bool) -> Int: ${call}`].join('\n'), {
        'shows.ista': shows.join('\n'),
      }).codes;
    expect(codesImporting("import helper from '/pkg/shows.ista'", 'x.shows()')).toEqual([
      noMember.code,
    ]);
    expect(codesImporting("import Shows from '/pkg/shows.ista'", 'x.shows()')).toEqual([]);
    expect(codesImporting("import * as s from '/pkg/shows.ista'", 'x.shows()')).toEqual([]);
    expect(codesImporting("import * from '/pkg/shows.ista'", 'x.shows()')).toEqual([]);
  });

  it('sees both traits of one name two `*` imports bring, which makes the call ambiguous', () => {
    const shows = [
      'trait Shows:',
      '  fn shows(self: Self) -> Int',
      'fn shows(self: Int) -> Int: 1',
      'fn shows(self: Bool) -> Int: 2',
    ].join('\n');
    const main = [
      "import * from '/pkg/a.ista'",
      "import * from '/pkg/b.ista'",
      'fn f(x: Int | Bool) -> Int: x.shows()',
    ];
    expect(reported(main.join('\n'), { 'a.ista': shows, 'b.ista': shows }).codes).toEqual([
      severalTraits.code,
    ]);
  });

  it('reports several visible traits the union meets that require the function', () => {
    const main = [
      ...named,
      'trait Labelled:',
      '  fn name(self: Self) -> String',
      'fn f(x: Email | Sms) -> String: x.name()',
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': main }), 'main.ista');
    expect(diagnostics.map(({ code }) => code)).toEqual([severalTraits.code]);
    expect(diagnostics[0]?.message).toContain('Named, Labelled');
  });

  it('calls the function declared for the union beside its trait, though the caller sees none', () => {
    const shown = [
      'trait Shown:',
      '  fn shown(self: Self) -> String',
      'fn shown(self: Int | String) -> String: "whole"',
    ];
    const main = [
      "import Shown from '/pkg/shown.ista'",
      'fn f(x: Int | String) -> String: x.shown()',
    ];
    expect(reported(main.join('\n'), { 'shown.ista': shown.join('\n') }).codes).toEqual([]);
  });

  it('calls a function taking the union whole before any trait', () => {
    const main = [
      "import Email, Sms from '/pkg/named.ista'",
      'fn name(self: Email | Sms) -> String: "whole"',
      'fn f(x: Email | Sms) -> String: x.name()',
    ];
    expect(reported(main.join('\n'), { 'named.ista': named.join('\n') }).codes).toEqual([]);
  });
});

describe("a call on a known struct's field by a key not known yet", () => {
  const keyed = [
    'struct Both { e: Email, s: Sms }',
    'struct Odd { e: Email, f: Fax }',
    'fn label<K in keyof(Both)>(b: Both, k: K) -> String: b[k].name()',
  ];

  it('goes through a visible trait every field it may name meets', () => {
    expect(codesAfterNamed(...keyed)).toEqual([]);
  });

  it('finds nothing where a field it may name meets no such trait', () => {
    expect(
      codesAfterNamed(...keyed, 'fn odd<K in keyof(Odd)>(o: Odd, k: K) -> String: o[k].name()'),
    ).toEqual([noMember.code]);
  });

  describe('as a call on a union of the same types', () => {
    const onUnion = 'fn g(x: Email | Sms) -> String: x.name()';

    it('ranks below a function the receiver takes itself', async () => {
      const declarations = [...named, ...keyed, onUnion, 'fn name<T>(self: T) -> String: "any"'];
      const body =
        'const b = Both{e: Email{to: "ada@x"}, s: Sms{number: "555"}}\n`${label(b, "e")}|${g(b.e)}`';
      expect(await mainGives('String', body, declarations.join('\n'))).toBe('any|any');
    });

    it('reports several traits requiring the function', () => {
      const titled = ['trait Titled:', '  fn name(self: Self) -> String'];
      expect([codesAfterNamed(...keyed, ...titled), codesAfterNamed(...titled, onUnion)]).toEqual([
        [severalTraits.code],
        [severalTraits.code],
      ]);
    });
  });

  describe('through a trait with a parameter that has no default', () => {
    const sinks = [
      'trait Sink<T>:',
      '  fn put(self: Self, x: T) -> Int',
      'struct Ints { k: Int }',
      'struct Wide { k: Int }',
      'struct Texts { k: Int }',
      'fn put(self: Ints, x: Int) -> Int: x',
      'fn put(self: Wide, x: Int) -> Int: x + 1',
      'fn put(self: Texts, x: String) -> Int: 2',
      'struct Sinks { a: Ints, b: Wide }',
      'struct Mixed { a: Ints, t: Texts }',
    ];
    const putOne = (holder: string) =>
      `fn f<K in keyof(${holder})>(h: ${holder}, k: K) -> Int: h[k].put(1)`;

    it.each([
      ['Sinks', 'Ints | Wide', []],
      ['Mixed', 'Ints | Texts', [notConforming.code]],
    ])('infers it from the call, as a union %s does: %s', (holder, union, codes) => {
      expect(reported([...sinks, putOne(holder)].join('\n')).codes).toEqual(codes);
      expect(reported([...sinks, `fn g(h: ${union}) -> Int: h.put(1)`].join('\n')).codes).toEqual(
        codes,
      );
    });

    it('calls the function of the field each instantiation names', async () => {
      const body = 'const s = Sinks{a: Ints{k: 0}, b: Wide{k: 0}}\nf(s, "a") * 10 + f(s, "b")';
      expect(await mainGives('Int', body, [...sinks, putOne('Sinks')].join('\n'))).toBe(12);
    });
  });

  it('calls the function of the field each instantiation names', async () => {
    const body = [
      'const b = Both{e: Email{to: "ada@x"}, s: Sms{number: "555"}}',
      '`${label(b, "e")}|${label(b, "s")}`',
    ].join('\n');
    expect(await mainGives('String', body, [...named, ...keyed].join('\n'))).toBe('ada@x|555');
  });
});
