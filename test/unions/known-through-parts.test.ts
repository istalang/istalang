/**
 * What a meet or a difference is known to meet (proposal 21, Rule 6): a value of `A & B` is a value
 * of each part and one of `A - P` a value of `A`, so a type parameter's constraints, struct ones
 * included, still say what a narrowed value holds: a field read, a method called, a completion.
 */

import { describe, expect, it } from 'vitest';
import { codesOf, completionNamesAt, runMain } from '../written-types.test-kit.ts';

const titled = [
  'struct Named { title: String }',
  'trait Titled:',
  '  title: String',
  'fn shout(self: Named) -> String: self.title',
];

describe("a value of a parameter's difference, as the parameter's constraints know it", () => {
  it('reads a field its struct constraint names after `case none` (merge review must-fix 1)', async () => {
    const declarations = [
      ...titled,
      'fn titleOf<T is struct { title: String }>(x: T?) -> String:',
      '  match x:',
      '    case none: "none"',
      '    case v: v.title',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    expect(
      await runMain('String', 'titleOf(Named { title: "a" }) + titleOf<Named>(none)', declarations),
    ).toBe('anone');
  });

  it('reads a field a trait of its constraints requires, and calls through one', async () => {
    const declarations = [
      ...titled,
      'trait Shouts:',
      '  fn shout(self: Self) -> String',
      'fn titleOf<T is Titled & Shouts>(x: T?) -> String:',
      '  match x:',
      '    case none: "none"',
      '    case v: v.title + v.shout()',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('String', 'titleOf(Named { title: "a" })', declarations)).toBe('aa');
  });

  it('offers the fields its constraints name as completions', () => {
    expect(
      completionNamesAt(
        'fn titleOf<T is struct { title: String }>(x: T?) -> String:',
        '  match x:',
        '    case none: "none"',
        '    case v: v.‸',
      ),
    ).toContain('title');
  });
});

describe("a value of a meet, as each part's constraints know it", () => {
  const marked = [
    'struct Named { title: String }',
    'struct Plain { title: String }',
    'trait Marked:',
    '  fn mark(self: Self) -> Int',
    'fn mark(self: Named) -> Int: 1',
  ];
  const titleOf = (read: readonly string[]) => [
    ...marked,
    'fn titleOf<T is struct { title: String }>(x: T) -> String:',
    '  match x:',
    '    case any(Marked) as m:',
    ...read.map((line) => `      ${line}`),
    '    case _: "plain"',
  ];
  const calls = 'titleOf(Named { title: "a" }) + titleOf(Plain { title: "b" })';

  // Merge review R2-1: the read's own type, not a fit into an expected one, reaches lowering.
  it.each([
    ['an untyped local', ['const t = m.title', 't + "x"']],
    ['a `+`', ['m.title + "x"']],
    ['a template', ['`${m.title}x`']],
  ])('reads a field the struct constraint of a part names, into %s', async (_, read) => {
    expect(codesOf(...titleOf(read))).toEqual([]);
    expect(await runMain('String', calls, titleOf(read))).toBe('axplain');
  });
});
