/**
 * A loop's head joins what holds before it with what its turns bring back (proposal 19, Rule 2):
 * a turn keeping what is known of a `let` keeps it known through the loop, and one widening it
 * widens it where each turn starts, alike for `while`, `for`, field loops, nested loops and
 * `continue`; the body's checks settle over unions and generic types, and only the settled check
 * reports.
 */

import { describe, expect, it } from 'vitest';
import {
  codes,
  decidedCondition,
  gives,
  operatorTypes,
  typeMismatch,
} from './narrowing.test-kit.ts';

describe("a loop's head joins what its turns bring back", () => {
  it.each([
    [
      'a for loop keeping the let narrowed',
      'fn f() -> Int:\n  let x: Int? = 0\n  for i in [1, 2]:\n    x += i\n  x',
      [],
    ],
    [
      'a for loop widening it',
      'fn f() -> Int:\n  let x: Int? = 0\n  for i in [1, 2]:\n    const y = x + i\n    x = none\n  0',
      [operatorTypes],
    ],
    [
      'a while loop keeping it',
      'fn f(c: Bool) -> Int:\n  let x: Int? = 0\n  while c:\n    x = x + 1\n  x',
      [],
    ],
    [
      'a while loop widening it',
      'fn f(c: Bool) -> Int:\n  let x: Int? = 0\n  while c:\n    const y = x + 1\n    x = none\n  0',
      [operatorTypes],
    ],
    [
      'a field loop keeping it',
      'struct P:\n  a: Int\n  b: Int\nfn f(p: P) -> Int:\n  let x: Int? = 0\n  for _, v in ...p:\n    x += v\n  x',
      [],
    ],
    [
      'a field loop widening it',
      'struct P:\n  a: Int\n  b: Int\nfn f(p: P) -> Int:\n  let x: Int? = 0\n  for _, v in ...p:\n    const y = x + v\n    x = none\n  0',
      [operatorTypes],
    ],
    [
      'a continue keeping it',
      'fn f(c: Bool) -> Int:\n  let x: Int? = 0\n  while c:\n    x = x + 1\n    if c: continue\n    x = 2\n  x',
      [],
    ],
    [
      'a continue widening it',
      'fn f(c: Bool) -> Int:\n  let x: Int? = 0\n  while c:\n    x = x + 1\n    if c:\n      x = none\n      continue\n    x = 2\n  0',
      [operatorTypes],
    ],
    [
      'a labelled continue widening it for the outer loop',
      'fn f() -> Int:\n  let x: Int? = 0\n  outer: for a in [1, 2]:\n    const y = x + a\n    for b in [1]:\n      x = none\n      continue outer\n  0',
      [operatorTypes],
    ],
    [
      'nested loops keeping it',
      'fn f(c: Bool) -> Int:\n  let x: Int? = 0\n  while c:\n    for i in [1]:\n      x = x + i\n  x',
      [],
    ],
    [
      'an outer loop widening what the inner one reads',
      'fn f(c: Bool) -> Int:\n  let x: Int? = 0\n  while c:\n    for i in [1]:\n      x = x + i\n    x = none\n  0',
      [operatorTypes],
    ],
    [
      'a union widened one member per check',
      'fn f(c: Bool) -> Int:\n  let x: Int | String | Bool = 0\n  while c:\n    if x is Int: x = "a"\n    elif x is String: x = true\n    else: x = 0\n  0',
      [],
    ],
    [
      'a generic let kept',
      'fn f<T>(v: T, w: T, c: Bool) -> Array<T>:\n  let x: Array<T>? = [v]\n  while c:\n    x = [w]\n  x',
      [],
    ],
    [
      'a generic let widened',
      'fn f<T>(v: T, c: Bool) -> Array<T>:\n  let x: Array<T>? = [v]\n  while c:\n    x = none\n  x',
      [typeMismatch],
    ],
  ])('%s', (_, source, expected) => {
    expect(codes(source)).toEqual(expected);
  });

  it('reports only what the settled check found', () => {
    // Assuming `x` an `Int` at the head, the first check finds `x != none` decided.
    const source =
      'fn f(c: Bool) -> Int:\n  let x: Int? = 0\n  while c:\n    if x != none: x = x + 1\n    x = none\n  0';
    expect(codes(source)).not.toContain(decidedCondition);
    expect(codes(source)).toEqual([]);
  });

  it('settles a chain longer than its head may widen, that loop alone forgetting what it changes', async () => {
    const steps = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const arms = steps
      .slice(0, -1)
      .map(
        (step, index) =>
          `    ${index === 0 ? 'if' : 'elif'} x == "${step}": x = "${steps[index + 1]}"`,
      );
    const declarations = [
      `type Stage = ${steps.map((step) => `"${step}"`).join(' | ')}`,
      'fn f(n: Int) -> String:',
      '  let x: Stage = "a"',
      '  let y: Int? = 0',
      '  for j in [1]:',
      '    y += j',
      '  let i = 0',
      '  while i < n:',
      ...arms,
      '    i += y',
      '  x',
      '',
    ].join('\n');
    expect(codes(declarations)).toEqual([]);
    expect(await gives('f(6)', declarations)).toBe('g');
  });

  it.each([
    ['keeps what a head widened five times knows', 5, [decidedCondition]],
    ['forgets what a head widened six times knows', 6, []],
  ])('%s', (_, widenings, expected) => {
    const steps = Array.from({ length: widenings + 1 }, (_step, index) => `S${index}`);
    const arms = steps
      .slice(0, -1)
      .map(
        (step, index) => `    ${index === 0 ? 'if' : 'elif'} x is ${step}: x = ${steps[index + 1]}`,
      );
    const source = [
      'enum Stage:',
      ...[...steps, 'Z'].map((step) => `  ${step}`),
      'fn f(c: Bool) -> Int:',
      '  let x = Stage.S0',
      '  while c:',
      ...arms,
      '  if x is Z: return 1',
      '  0',
    ].join('\n');
    expect(codes(source)).toEqual(expected);
  });

  it('runs as checked', async () => {
    const declarations = 'fn f() -> Int:\n  let x: Int? = 0\n  for i in [1, 2]:\n    x += i\n  x';
    expect(await gives('`${f()}`', declarations)).toBe('3');
  });
});
