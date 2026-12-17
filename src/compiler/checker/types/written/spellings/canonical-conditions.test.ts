/**
 * Which conditions' `and` and `or` the canonical form writes as `&` and `|` (proposal 22, decision
 * 23): only where both read alike, so `ista fmt` never changes what a module means.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { formattingOf } from '../../../../compile.ts';
import { idOf } from '../../../../program/program.test-kit.ts';

/** How many conditions of `main` the canonical form joins with `&` and `|`. */
function joinedIn(main: string): number {
  return formattingOf(stdProgramOf({ main }), idOf('main')).conditions.joined.size;
}

describe('the canonical form of a condition', () => {
  it('joins bare alternatives with `|`', () => {
    expect(joinedIn('fn d<T: Int or String>(t: T): t\n')).toBe(1);
  });

  it("joins an `implements` clause's traits with `&`", () => {
    const main = ['struct V implements Comparable and Stringable { major: Int }', ''];
    expect(joinedIn(main.join('\n'))).toBe(1);
  });

  // `or` alternatives each bind the `infer` names, the first matching (§4.6, 5871); a union's
  // members holding variables bind them otherwise, so `|` would read another case.
  it.each([
    ['or', 'case Box<infer V> or Array<infer V>: V'],
    ['and', 'case Box<infer V> and Box<Int>: V'],
  ])('keeps `%s` between alternatives holding an `infer` variable', (_, written) => {
    const main = [
      'struct Box<T> { v: T }',
      'type P<C> = match C:',
      `  ${written}`,
      '  case _: Bool',
      '',
    ];
    expect(joinedIn(main.join('\n'))).toBe(0);
  });
});
