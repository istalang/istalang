/**
 * A function names each of its type parameters (stated-type-parameters.ts, §8.1): in its
 * signature or its body, defaults and annotations, a transient variable using them all; one named
 * only where it is declared, its constraints included, is refused there.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const unstated = checkerDiagnostics.unstatedTypeParameter.code;

describe("a function's type parameter", () => {
  it('is refused where declared when only its own declaration names it', () => {
    const source = [
      'fn describe<T, U>(self: Array<T>) -> String: "x"',
      'fn probe<T is Stringable>() -> Int: 1',
      'fn bound<S, T is struct { s: S }>(t: T) -> Int: 1',
    ];
    expect(reported(source.join('\n'))).toEqual({
      codes: [unstated, unstated, unstated],
      spanTexts: ['U', 'T', 'S'],
    });
  });

  it('is named by its signature, its mark, its body or its defaults, and used by a transient', () => {
    const source = [
      'fn result<T>() -> T?: none',
      'K fn marked<K in Mark>(x: Int) -> Int: x',
      'fn shown<T is Default & Stringable>() -> String: T.default().toString()',
      'fn defaulted<T>(n: Int = { const t: T? = none; 1 }) -> Int: n',
      'fn counted<T>() -> Int:',
      '  transient let count = 0',
      '  count += 1',
      '  count',
    ];
    expect(reported(source.join('\n'))).toEqual({ codes: [], spanTexts: [] });
  });
});
