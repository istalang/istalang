/**
 * What is printed of a trait extending others names the trait as written, never the parts it adds
 * (§8.2, §8.3): an `any` type over it prints as `any(Name)`, whatever its own requirements are, a
 * trait adding none (`trait Job extends Sendable`) included, and beside another trait it stays.
 */

import { describe, expect, it } from 'vitest';
import { diagnosedMain } from '../../../../check.test-kit.ts';

const declarations = [
  'trait Plain { fn plain(self: Self) -> Int }',
  'trait Other { fn other(self: Self) -> Int }',
  'trait Shown extends Stringable { fn label(self: Self) -> Int }',
  'trait Bare extends Stringable',
  'trait Both extends Bare & Plain',
];

/** What `main` reports of `item` where an `Int` is expected, the type `item` is declared as. */
function printed(type: string): string | undefined {
  const { diagnostics } = diagnosedMain([...declarations, `fn f(item: ${type}) -> Int: item`]);
  return diagnostics.map(({ message }) => message).find((each) => each.startsWith('Expected Int'));
}

describe('an any type over a trait extending others', () => {
  it.each([
    ['any(Shown)', 'any(Shown)'],
    ['any(Bare)', 'any(Bare)'],
    ['any(Both)', 'any(Both)'],
    ['any(Bare & Stringable)', 'any(Bare)'],
    ['any(Both & Bare)', 'any(Both)'],
  ])('prints %s as %s', (type, text) => {
    expect(printed(type)).toBe(`Expected Int, found ${text}.`);
  });

  it.each([
    ['any(Bare & Other)', ['Bare', 'Other']],
    ['any(Both & Other)', ['Both', 'Other']],
    ['any(Shown & Other)', ['Shown', 'Other']],
  ])('prints %s with each trait it names', (type, names) => {
    const message = printed(type) ?? '';
    const found = message.slice('Expected Int, found any('.length, -').'.length);
    expect(found.split(' & ').toSorted()).toEqual(names.toSorted());
  });
});
