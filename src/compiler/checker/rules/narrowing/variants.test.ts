/**
 * What sets of variants mean (variants.ts): undefined allows any; two facts meet in what both
 * allow, routes join in what any allows, and one variant left is the one proved.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { joinVariants, meetVariants, provenVariantOf } from './variants.ts';

const names = fc.constantFrom('A', 'B', 'C', 'D');
const variants = fc.option(
  fc.uniqueArray(names).map((each) => new Set(each)),
  {
    nil: undefined,
  },
);
const allows = (set: ReadonlySet<string> | undefined, name: string) => set?.has(name) ?? true;

describe('variants', () => {
  it('meet in what both allow', () => {
    fc.assert(
      fc.property(variants, variants, names, (first, second, name) => {
        expect(allows(meetVariants(first, second), name)).toBe(
          allows(first, name) && allows(second, name),
        );
      }),
    );
  });

  it('join in what any allows', () => {
    fc.assert(
      fc.property(fc.array(variants, { minLength: 1 }), names, (each, name) => {
        expect(allows(joinVariants(each), name)).toBe(each.some((set) => allows(set, name)));
      }),
    );
  });

  it('prove the one left, and none of several or of any', () => {
    expect(provenVariantOf(new Set(['A']))).toBe('A');
    expect(provenVariantOf(new Set(['A', 'B']))).toBeUndefined();
    expect(provenVariantOf(undefined)).toBeUndefined();
  });
});
