/**
 * What the strings natives spend (§14, *Budgets*): one walking a whole string spends at least its
 * UTF-16 units, before it walks them, so a step over budget panics before the work.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Value } from '../../definition/values/values.ts';
import type { FullNativeContext, Native } from '../../runtime/natives/index.ts';
import { stdNatives } from '../natives.ts';

/** The natives walking their first argument whole, each with the rest of its arguments. */
const walking: readonly (readonly [string, readonly Value[]])[] = [
  ['/std/strings.length(String)', []],
  ['/std/strings.includes(String, String)', ['\u0000']],
  ['/std/strings.indexOf(String, String, Int)', ['\u0000', 0n]],
  ['/std/strings.trim(String)', []],
  ['/std/strings.trimStart(String)', []],
  ['/std/strings.trimEnd(String)', []],
  ['/std/strings.toUpperCase(String)', []],
  ['/std/strings.toLowerCase(String)', []],
  ['/std/strings.graphemes(String)', []],
  ['/std/regex.escape(String)', []],
];

/** What `key`'s native spends called with `s` first, then `rest`. */
function spentBy(key: string, s: string, rest: readonly Value[]): number {
  let spent = 0;
  const spend = (units: number) => {
    spent += units;
  };
  const context = { spend } as unknown as FullNativeContext;
  (stdNatives[key] as Native)([s, ...rest], context);
  return spent;
}

describe('a strings native walking a string', () => {
  it.each(walking)('%s spends at least its UTF-16 units', (key, rest) => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (s) => {
        expect(spentBy(key, s, rest)).toBeGreaterThanOrEqual(s.length);
      }),
      { numRuns: 50 },
    );
  });

  it('spends, searching from an offset, only what it searched', () => {
    const text = 'a'.repeat(100);
    expect(spentBy('/std/strings._find(String, String, Int)', text, ['a', 90n])).toBe(1);
    expect(spentBy('/std/strings._find(String, String, Int)', text, ['b', 90n])).toBe(10);
  });
});
