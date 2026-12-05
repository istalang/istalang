/**
 * A condition in a message reads as a source writes it (proposal 22, decision 32): a struct type
 * standing where a condition does, a trait's argument, a shape's entry or a bare operand, takes
 * `struct`, since bare braces there are a shape; one a keyword's operand holds is a type's, and
 * takes none.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { lines } from '../../../parser/parse.test-kit.ts';

/** The messages checking `source` as `main.ista` reports. */
function messagesOf(...source: readonly string[]): readonly string[] {
  const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': lines(...source) }), 'main.ista');
  return diagnostics.map(({ message }) => message);
}

describe('a condition in a message', () => {
  it('writes a bare struct type with `struct`, and the type a keyword takes without', () => {
    expect(messagesOf('fn f<T: struct { a: Int }>(t: T) -> Int: 0', 'fn g() -> Int: f(1)')).toEqual(
      ["Isn't within { a: Int }, so Int doesn't meet struct { a: Int } (§8.1)."],
    );
  });

  it("writes a trait's struct type argument with `struct`", () => {
    const [message] = messagesOf(
      'trait Holds<T> { fn held(self: Self) -> T }',
      'fn f<S: Holds<struct { a: Int }> or None>(s: S) -> Int: 0',
      'fn g() -> Int: f(1)',
    );
    expect(message).toContain("doesn't meet Holds<struct { a: Int }> or None");
  });

  it("writes a struct type in a shape's entry with `struct`", () => {
    const [message] = messagesOf(
      'fn f<S: { a: struct { b: Int } }>(s: S) -> Int: 0',
      'fn g() -> Int: f(1)',
    );
    expect(message).toContain("doesn't meet { a: struct { b: Int } }");
  });
});
