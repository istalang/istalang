/**
 * A receiver written of literals chooses its method as its plain call does (§4.3, §6.2): a `self`
 * by value sees its literals, so the narrower overload wins either way.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

describe('a receiver written of literals', () => {
  it.each([
    ['(self: Int) -> Int: 1', '(self: Int - 0) -> String: ""', '1'],
    ['(self: String) -> Int: 1', '(self: "a") -> String: ""', '"a"'],
    ['(self: (Int,)) -> Int: 1', '(self: Int - 0) -> String: ""', '(1,)'],
  ])('beside %s and %s chooses as its plain call: %s', (wider, narrower, receiver) => {
    const text = [
      `fn m${wider}`,
      `fn m${narrower}`,
      `fn received() -> String: ${receiver}.m()`,
      `fn called() -> String: m(${receiver})`,
    ].join('\n');
    expect(reported(text).codes).toEqual([]);
  });

  it.each([
    ['&Int', '1'],
    ['&(Int, Int)', '(1, 2)'],
  ])('is no place for a `self: %s`, a scalar or a tuple: %s', (self, receiver) => {
    const text = [`fn inc(self: ${self}) -> Int: 1`, `fn f() -> Int: ${receiver}.inc()`].join('\n');
    expect(reported(text).codes).toEqual([checkerDiagnostics.receiverNotPlace.code]);
  });
});
