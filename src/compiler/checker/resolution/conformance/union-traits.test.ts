/**
 * A union and the traits it meets (§8.2): through functions declared for it, or through its members
 * when every member meets an object-safe trait no rule derives; and a call on a union going
 * through the one visible trait it meets that requires the function, where no function takes the
 * union whole. A call on a known struct's field by a key not known yet goes through a visible trait
 * every field it may name meets, its witness the field's an instantiation names.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const { notConforming, severalTraits } = checkerDiagnostics;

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
});

describe('a call on a union', () => {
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
});
