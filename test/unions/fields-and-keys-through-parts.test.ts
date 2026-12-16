/**
 * What completion and hover offer through a meet's or a difference's parts (proposal 21, Rule 6;
 * §4.2, §5.2, §8.1). Its keys, the type a key names and whether a part may be written are
 * conformance tests (test/conformance/04-types/02-unions/).
 */

import { describe, expect, it } from 'vitest';
import { completionNamesAt, hoverCodeAt } from '../written-types.test-kit.ts';

describe('what completion offers through the parts (bug 2)', () => {
  it("offers the field of a meet's shape part inside a difference", () => {
    expect(completionNamesAt('fn f<T>(x: ({ a: Int } & T) - None) -> Int: x.‸')).toContain('a');
  });

  it("offers a tuple difference's items", () => {
    const names = completionNamesAt('fn f(t: (Int, Int) - (0, 0)) -> Int: t.‸');
    expect(names).toEqual(expect.arrayContaining(['0', '1']));
  });

  it("offers the fields of a meet's shape part", () => {
    expect(completionNamesAt('fn f<T>(x: { a: Int? } & T) -> Int?: x.‸')).toContain('a');
  });

  it('shows on hover no condition of a meet, which no source binds', () => {
    const shows = [
      'trait Shows:',
      '  fn show(self: Self) -> String',
      'fn show(self: Int) -> String: "i"',
    ];
    const code = hoverCodeAt(...shows, 'fn f<T: Shows>(x: T & Int) -> Int: x‸');
    expect(code).toEqual(['(variable) x: T & Int']);
  });

  it('offers the fields every member of a union names, which read per member, and no other (§4.2)', () => {
    const lines = [
      'struct A { a: Int, onlyA: Int }',
      'struct B { a: Int }',
      'fn f(x: A | B) -> Int: x.‸',
    ];
    const names = completionNamesAt(...lines);
    expect(names).toContain('a');
    expect(names).not.toContain('onlyA');
  });
});
