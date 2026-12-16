/**
 * A union and the traits it meets (§8.2): through functions declared for it, or through its members
 * when every member meets an object-safe trait no rule derives; and a call on a union going
 * through the one visible trait it meets that requires the function, where no function takes the
 * union whole. A call on a known struct's field by a key not known yet goes through a visible trait
 * every field it may name meets, its witness the field's an instantiation names.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { codesOf, reportedMessages } from '../../check.test-kit.ts';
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

describe('a union meeting a trait through its members', () => {
  it('meets an object-safe trait exactly when every member meets it', () => {
    const members = fc.uniqueArray(fc.constantFrom('Email', 'Sms', 'Fax'), {
      minLength: 2,
      maxLength: 3,
    });
    fc.assert(
      fc.property(members, (chosen) => {
        const union = chosen.join(' | ');
        const codes = codesOf([...named, `fn f(x: ${union}) -> String: needNamed(x)`]);
        expect(codes).toEqual(chosen.includes('Fax') ? [notConforming.code] : []);
      }),
    );
  });

  it('names the member that falls short', () => {
    expect(
      reportedMessages(...named, 'fn f(x: Email | Fax) -> String: needNamed(x)').messages,
    ).toEqual(["Email | Fax doesn't satisfy Named: it needs its member Fax to satisfy Named too."]);
  });

  it("says why it can't meet a trait whose requirement is static", () => {
    expect(
      reportedMessages(
        ...named,
        'fn zero<T: Default>() -> T: T.default()',
        'fn f() -> Int | String: zero<Int | String>()',
      ).messages,
    ).toEqual([
      "Int | String doesn't satisfy Default: it needs 'default' declared for it, as Default can't be met through its members: 'default' is static.",
    ]);
  });
});

describe('a call on a union', () => {
  it('reports several visible traits the union meets that require the function', () => {
    const { codes, messages } = reportedMessages(
      ...named,
      'trait Labelled:',
      '  fn name(self: Self) -> String',
      'fn f(x: Email | Sms) -> String: x.name()',
    );
    expect(codes).toEqual([severalTraits.code]);
    expect(messages[0]).toContain('Named, Labelled');
  });
});
