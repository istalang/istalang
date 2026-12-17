/**
 * Pattern grammar (§11.3): every pattern form, every field test, a call pattern's arguments, `as`
 * on a field and on a whole pattern, and one diagnostic per malformed pattern.
 */

import { describe, expect, it } from 'vitest';
import { dumpClean, dumpOf, named, parseAs } from '../parse.test-kit.ts';

describe('pattern forms', () => {
  it.each([
    ['0', '(LiteralPattern 0)'],
    ['"cfo"', '(LiteralPattern "cfo")'],
    ['-1', '(LiteralPattern (Unary - 1))'],
    ['-2.5', '(LiteralPattern (Unary - 2.5))'],
    ['true', '(LiteralPattern true)'],
    ['none', '(LiteralPattern none)'],
    ['5d', '(LiteralPattern 432000000ms)'],
    ['_', '(WildcardPattern)'],
    ['Expired', '(NamePattern [Expired] [])'],
    ['Decision.Expired', '(NamePattern [Decision Expired] [])'],
    ['(a, _)', '(TuplePattern [(NamePattern [a] []) (WildcardPattern)])'],
    ['(a, _,)', '(TuplePattern [(NamePattern [a] []) (WildcardPattern)])'],
    ['()', '(TuplePattern [])'],
    ['(a)', '(ParenthesizedPattern (NamePattern [a] []))'],
    ['Expired as e', '(AsPattern (NamePattern [Expired] []) e)'],
    ['any(A & B)', '(AnyPattern (AnyType call [(NamedType [A] []) (NamedType [B] [])]))'],
    ['any', '(NamePattern [any] [])'],
    ['any(A) as v', '(AsPattern (AnyPattern (AnyType call [(NamedType [A] [])])) v)'],
  ])('parses %s', (text, tree) => {
    expect(dumpClean('pattern', text)).toBe(tree);
  });
});

describe('struct patterns', () => {
  it.each([
    ['Approved{by}', `(StructPattern ${named('Approved')} [(BindFieldPattern by _)] _)`],
    [
      'Rejected{reason as why}',
      `(StructPattern ${named('Rejected')} [(BindFieldPattern reason why)] _)`,
    ],
    [
      'Verdict{ok == false}',
      `(StructPattern ${named('Verdict')} [(CompareFieldPattern ok == false)] _)`,
    ],
    [
      'Order{amount > 1000}',
      `(StructPattern ${named('Order')} [(CompareFieldPattern amount > 1000)] _)`,
    ],
    [
      'Order{amount >= base * 2}',
      `(StructPattern ${named('Order')} [(CompareFieldPattern amount >= (Binary base * 2))] _)`,
    ],
    [
      'Some{value is Verdict{ok == false} as v}',
      `(StructPattern ${named('Some')} [(NestedFieldPattern value (AsPattern (StructPattern ${named('Verdict')} [(CompareFieldPattern ok == false)] _) v))] _)`,
    ],
    [
      'Verdict{ok == false} as v',
      `(AsPattern (StructPattern ${named('Verdict')} [(CompareFieldPattern ok == false)] _) v)`,
    ],
    ['struct{a, b}', '(StructPattern _ [(BindFieldPattern a _) (BindFieldPattern b _)] _)'],
    ['m.Pair{first,}', '(StructPattern (NamedType [m Pair] []) [(BindFieldPattern first _)] _)'],
    [
      'Pair{\n  first,\n  second\n}',
      `(StructPattern ${named('Pair')} [(BindFieldPattern first _) (BindFieldPattern second _)] _)`,
    ],
    ['Ok{}', `(StructPattern ${named('Ok')} [] _)`],
  ])('parses %j', (text, tree) => {
    expect(dumpClean('pattern', text)).toBe(tree);
  });
});

describe('call patterns (§11.3)', () => {
  const v = '(NamePattern [v] [])';

  it.each([
    ['Ok(v)', `(VariantCallPattern ${named('Ok')} [${v}])`],
    ['Expired()', `(VariantCallPattern ${named('Expired')} [])`],
    [
      'Rejected(by: "legal")',
      `(VariantCallPattern ${named('Rejected')} [(NamedPatternArgument by (LiteralPattern "legal"))])`,
    ],
    [
      'Group(title, ...)',
      `(VariantCallPattern ${named('Group')} [(NamePattern [title] []) (OtherFieldsPattern)])`,
    ],
    ['Group(v, ...kids)', `(VariantCallPattern ${named('Group')} [${v} (RestPattern kids)])`],
    [
      'Node.Group(_, ..._)',
      '(VariantCallPattern (NamedType [Node Group] []) [(WildcardPattern) (RestPattern (WildcardPattern))])',
    ],
    [
      'Ok(Some(v)) as o',
      `(AsPattern (VariantCallPattern ${named('Ok')} [(VariantCallPattern ${named('Some')} [${v}])]) o)`,
    ],
    ['Box<Int>(v)', `(VariantCallPattern (NamedType [Box] [${named('Int')}]) [${v}])`],
    [
      'Group(\n  v,\n  ...\n)',
      `(VariantCallPattern ${named('Group')} [${v} (OtherFieldsPattern)])`,
    ],
  ])('parses %j', (text, tree) => {
    expect(dumpClean('pattern', text)).toBe(tree);
  });
});

describe('patterns naming a generic type with its type arguments (§11.3)', () => {
  const settingsRegion = `[${named('Settings')} (LiteralType "region")]`;

  it.each([
    [
      'Entry<Settings, "region">{value}',
      `(StructPattern (NamedType [Entry] ${settingsRegion}) [(BindFieldPattern value _)] _)`,
    ],
    ['Entry<Settings, "region"> as e', `(AsPattern (NamePattern [Entry] ${settingsRegion}) e)`],
    ['m.Box<Int | None>', `(NamePattern [m Box] [(UnionType [${named('Int')} ${named('None')}])])`],
    [
      'Box<Int> | Box<String>',
      `(OrPattern [(NamePattern [Box] [${named('Int')}]) (NamePattern [Box] [${named('String')}])])`,
    ],
  ])('parses %j', (text, tree) => {
    expect(dumpClean('pattern', text)).toBe(tree);
  });

  it('leaves a `<` whose contents are no types to what holds the pattern', () => {
    expect(dumpClean('expression', 'x is P < y')).toBe('(Binary (Is x (NamePattern [P] [])) < y)');
    expect(parseAs('pattern', 'P < 1.5').rest).toBe(2);
  });

  it("reads them by an expression's rule: what can't go on with a comparison ends them", () => {
    expect(dumpClean('expression', 'x is P<A> == q')).toBe(
      `(Binary (Is x (NamePattern [P] [${named('A')}])) == q)`,
    );
    expect(dumpClean('expression', 'x is P < A > q')).toBe(
      '(ChainedComparison [(Is x (NamePattern [P] [])) A q] [< >])',
    );
  });

  it('keeps them around a name cut short inside, reporting the name alone', () => {
    const parsed = parseAs('pattern', 'Some<Int.>(x)');
    expect(dumpOf(parsed)).toBe(
      '(VariantCallPattern (NamedType [Some] [(NamedType [Int <missing name>] [])]) [(NamePattern [x] [])])',
    );
    expect(parsed.diagnostics.map(({ code }) => code)).toEqual([2001]);
  });

  it('end at the `in` of a loop, a token no expression starts with', () => {
    expect(dumpClean('statement', 'for P<A> | Q<B> in xs: 1')).toContain(
      `[(OrPattern [(NamePattern [P] [${named('A')}]) (NamePattern [Q] [${named('B')}])])] xs `,
    );
  });
});

describe('or, array and range patterns', () => {
  it.each([
    ['A | B as x', '(AsPattern (OrPattern [(NamePattern [A] []) (NamePattern [B] [])]) x)'],
    [
      '[first, ...rest, last]',
      '(ArrayPattern [(NamePattern [first] []) (RestPattern rest) (NamePattern [last] [])])',
    ],
    ['[..._]', '(ArrayPattern [(RestPattern (WildcardPattern))])'],
    ['1..=5', '(RangePattern (LiteralPattern 1) isInclusive (LiteralPattern 5))'],
    ['..5', '(RangePattern _ (LiteralPattern 5))'],
    ['5..', '(RangePattern (LiteralPattern 5) _)'],
    ['-3..=3', '(RangePattern (LiteralPattern (Unary - 3)) isInclusive (LiteralPattern 3))'],
  ])('parses %s', (text, tree) => {
    expect(dumpClean('pattern', text)).toBe(tree);
  });
});
