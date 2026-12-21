/**
 * A constant's call is lowered while its program is still checked (orm-foundations design §2): an
 * evaluator lowering the closed instance it is asked for, with everything it reaches, while the
 * constant calling it is computing, lowers it whole, a callee declared beside the constant and
 * generic included, its reach reading other constants and their lambdas.
 */

import { describe, expect, it } from 'vitest';
import { checkedWithEvaluator } from '../checker/constructs/declarations/constants/constant-calls.test-kit.ts';
import { lowerInstance } from './lower.ts';

/** The names of the functions lowering `main`'s constants' calls gave, and what checking reported. */
function loweredWhileChecking(main: string) {
  const keys: string[][] = [];
  const { codes, asked } = checkedWithEvaluator(main, (_, instance, checker) => {
    keys.push(lowerInstance(checker, instance).functions.map(({ name }) => name));
    return { form: { kind: 'array', elements: [] } };
  });
  return { codes, asked: asked.map(({ name }) => name), keys };
}

describe('lowering a constant call while checking', () => {
  it('lowers a generic callee declared beside the constant', () => {
    const { codes, asked, keys } = loweredWhileChecking(
      ['const rules = rulesOf<Int>()', 'fn rulesOf<T>() -> Array<T>: []'].join('\n'),
    );
    expect([codes, asked]).toEqual([[], ['rulesOf']]);
    expect(keys.flat().some((key) => key.includes('rulesOf'))).toBe(true);
  });

  it("lowers what the callee reaches: its callees, constants and their lambdas", () => {
    const { codes, keys } = loweredWhileChecking(
      [
        'const offset = 2',
        'const scale = fn(n: Int) -> Int: n * 3',
        'fn shifted(n: Int) -> Int: scale(n) + offset',
        'fn table<T>(item: T) -> Array<T>:',
        '  let _ = shifted(1)',
        '  return [item]',
        'const rows = table("a")',
        'fn reads() -> Array<String>: rows',
      ].join('\n'),
    );
    expect(codes).toEqual([]);
    expect(['table', 'shifted'].every((name) => keys.flat().some((key) => key.includes(name)))).toBe(
      true,
    );
  });
});
