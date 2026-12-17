/**
 * A type's `implements` clause (§8.2) prints on its head, after the type parameters, its condition
 * as any condition prints (which `and` the canonical form writes `&` is the checker's facts',
 * canonical-conditions.test.ts). Formatting it again changes nothing.
 */

import { describe, expect, it } from 'vitest';
import { formatText } from './format.ts';

describe('an implements clause', () => {
  it.each([
    [
      'struct Version implements Comparable & Stringable:\n  major: Int\n',
      'struct Version implements Comparable & Stringable { major: Int }\n',
    ],
    [
      'enum Level implements Stringable { Low, High }\n',
      'enum Level implements Stringable { Low, High }\n',
    ],
    [
      'shared struct Inbox<T> implements Sendable:\n  items: Array<T>\n',
      'shared struct Inbox<T> implements Sendable { items: Array<T> }\n',
    ],
    [
      'extern sendable struct Queue<T> implements Inert\n',
      'extern sendable struct Queue<T> implements Inert\n',
    ],
    [
      'struct Point implements { x: Int } & Stringable:\n  x: Int\n',
      'struct Point implements { x: Int } & Stringable { x: Int }\n',
    ],
  ])('prints %j on its head', (text, expected) => {
    expect(formatText(text)).toBe(expected);
    expect(formatText(expected)).toBe(expected);
  });

  it('leaves `implements` an ordinary name elsewhere', () => {
    const text = 'fn implements(implements: Int) -> Int: implements\n';
    expect(formatText(text)).toBe(text);
  });
});
