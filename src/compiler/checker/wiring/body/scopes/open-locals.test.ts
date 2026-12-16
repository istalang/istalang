/**
 * What a local's uses deciding its type arguments (§7.1; proposal 21, Rules 2 and 3) say where they
 * disagree: a use no one type allows names the earlier use it disagrees with, a member missing names
 * the type the uses so far settle, and a choice made now is named as one. Which uses are accepted and
 * which are reported where is the conformance tree's
 * (`test/conformance/07-variables-and-references/01-variables/invalid-type-arguments-decided-by-use.ista`).
 * That no fact holds one once a body has settled them is settled-records.test.ts'.
 */

import { describe, expect, it } from 'vitest';
import { diagnosedMain, relatedReported, reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { inF } from './open-locals.test-kit.ts';

const { localUses, noMember } = checkerDiagnostics;

/** The messages reported for `text` as module `main.ista`. */
function messagesOf(text: string): readonly string[] {
  return diagnosedMain(text).diagnostics.map(({ message }) => message);
}

describe('a choice made now on an open local (Rule 2)', () => {
  it('names what a call chosen again after settling its arguments read them as', () => {
    const text = inF(['let xs = []', 'xs.push(1)', 'xs.push(none)', 'const k = xs[0] + 1', '0']);
    expect(messagesOf(text)).toEqual([expect.stringContaining("isn't defined for Int? and Int")]);
  });

  it.each([
    ['an array', inF(['let xs = []', 'xs.push(1)', 'const s = xs.nope()', '0']), 'Array<Int>'],
    ['a map', inF(['let m = [:]', 'm["a"] = 1', 'const s = m.nope()', '0']), 'Map<String, Int>'],
  ])(
    'names %s by what its uses so far settle it to, where it has no such member',
    (_case, text, settled) => {
      expect(messagesOf(text)).toEqual([
        expect.stringContaining(`${settled} has no field or method 'nope'`),
      ]);
    },
  );

  it('fixes the local where a member found by what its uses so far settle it to is chosen', () => {
    // `join` takes only an `Array<String>`: a later `none` widening it would break the choice made.
    const text = inF([
      'let xs = []',
      'xs.push("a")',
      'const s = xs.join(",")',
      'xs.push(none)',
      '0',
    ]);
    expect(reported(text)).toEqual({ codes: [localUses.code], spanTexts: ['xs.push(none)'] });
    expect(relatedReported(text)).toEqual([['xs.join(",")']]);
  });

  it('names a choice made now as one where it settled what a later use disagrees with', () => {
    const text = inF(['let xs = []', 'xs.push(1)', 'const n = xs[0] + 1', 'xs.push(none)', 'n']);
    expect(messagesOf(text)).toEqual([
      expect.stringContaining('where a choice made now settled it as Int'),
    ]);
  });

  it('keeps what looking up a member settled, naming it where a later use disagrees', () => {
    const text = inF(['let xs = []', 'xs.push(1)', 'const s = xs.nope()', 'xs.push(none)', '0']);
    expect(reported(text)).toEqual({
      codes: [noMember.code, localUses.code],
      spanTexts: ['nope', 'xs.push(none)'],
    });
    expect(relatedReported(text)).toEqual([[], ['xs.nope()']]);
  });
});

describe("an open local's uses, as written", () => {
  it.each([
    [
      'an upper bound refusing what the earlier gave',
      ['let xs = []', 'xs.push("a")', 'const m: Int? = xs[0]', '0'],
      ['xs[0]', 'xs.push("a")'],
    ],
    [
      'a choice made now fixing it',
      ['let xs = []', 'xs.push(1)', 'const n = xs[0] + 1', 'xs.push(none)', 'n'],
      ['xs.push(none)', 'xs[0] + 1'],
    ],
    [
      'a call taking it as no type the earlier allows',
      ['let xs = []', 'xs.push(1)', 'strings(xs)'],
      ['strings(xs)', 'xs.push(1)'],
    ],
    [
      'two places it is read into that no one type fits, nothing flowing in',
      ['const xs = []', 'ti(xs[0])', 'ts(xs[0])', '0'],
      ['ts(xs[0])', 'ti(xs[0])'],
    ],
    [
      'two places read into that settling takes no one type of, before a value flowing in',
      ['let xs = []', 'const a: Int? = xs[0]', 'const b: String? = xs[0]', 'xs.push(1)', '0'],
      ['xs[0]', 'xs[0]'],
    ],
    [
      'two places read into that settling takes no one type of, nothing flowing in',
      ['const xs = []', 'const a: Int? = xs[0]', 'const b: String? = xs[0]', 'xs.length()'],
      ['xs[0]', 'xs[0]'],
    ],
    [
      'a constrained type argument a call chose now',
      ['let xs = []', 'xs.push(1)', 'st(xs[0])', 'xs.push(none)', '0'],
      ['xs.push(none)', 'st(xs[0])'],
    ],
    [
      'the use leaving no one type, of three',
      ['let xs = []', 'xs.push(1)', 'xs.push("a")', 'xs.push(2)', '0'],
      ['xs.push("a")', 'xs.push(1)'],
    ],
    [
      'the use leaving no one type, before one joining the first',
      ['let xs = []', 'xs.push(1)', 'xs.push("a")', 'xs.push(none)', '0'],
      ['xs.push("a")', 'xs.push(1)'],
    ],
    [
      'the use leaving no one type, naming the earlier it disagrees with',
      ['let xs = []', 'xs.push(none)', 'xs.push(1)', 'const m: Int? = xs[0]', 'xs.push("a")', '0'],
      ['xs.push("a")', 'xs.push(1)'],
    ],
    [
      'a value refused by an upper bound read before it',
      ['let xs = []', 'const m: Int? = xs[0]', 'xs.push("a")', '0'],
      ['xs.push("a")', 'xs[0]'],
    ],
  ])('report a use the earlier ones refuse at it, naming the earlier: %s', (_case, body, uses) => {
    const prelude = [
      'fn strings(a: Array<String>) -> Int: 1',
      'fn st<T: Stringable>(y: T) -> Int: 1',
      'fn ti(x: Int) -> Int: 1',
      'fn ts(x: String) -> Int: 1',
      '',
    ].join('\n');
    const text = inF(body, prelude);
    const [later, earlier] = uses;
    expect(reported(text)).toEqual({ codes: [localUses.code], spanTexts: [later] });
    expect(relatedReported(text)).toEqual([[earlier]]);
  });
});
