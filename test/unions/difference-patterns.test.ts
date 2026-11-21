/**
 * Proposal 21's differences matched and taken apart (phase 6b, Rule 6, B158): a pattern takes a
 * difference apart as its left side, and exhaustiveness covers what its right side takes out
 * before any case, wherever the difference stands, so no case is asked for it and a case or an
 * `is` only it would reach is ruled out.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

describe('a difference matched and taken apart (Rule 6)', () => {
  it('is taken apart by a tuple or struct pattern as its left side (B158)', async () => {
    const pair = [
      'fn sum(d: (Int, Int) - (0, 0)) -> Int:',
      '  match d:',
      '    case (a, b): a + b',
      'fn spread(d: (Int, Int) - (0, 0)) -> Int:',
      '  const (a, b) = d',
      '  a * b',
      'fn both(x: Int) -> Int:',
      '  const two: 2 = 2',
      '  sum((x, two)) + spread((x, two))',
    ].join('\n');
    expect(await mainGives('Int', 'both(3)', pair)).toBe(11);
    expect(
      codesOf(
        'fn xOf<S is struct { x: Int }>(s: S - None) -> Int:',
        '  const struct{x} = s',
        '  x',
      ),
    ).toEqual([]);
  });

  it('needs no case for the values its right side takes out (B158, §11.4)', async () => {
    const declarations = [
      'fn f(d: (Bool, Bool) - (true, true)) -> Int:',
      '  match d:',
      '    case (false, _): 1',
      '    case (true, false): 2',
      'fn g(a: Bool) -> Int:',
      '  const no: false = false',
      '  f((a, no)) * 10 + f((no, a))',
    ].join('\n');
    expect(codesOf(declarations)).toEqual([]);
    expect(await mainGives('Int', 'g(true)', declarations)).toBe(21);
  });

  it.each([
    [
      'a tuple element',
      '((Bool, Bool) - (true, true), Int)',
      ['((false, _), _)', '((true, false), _)'],
    ],
    [
      'a union member',
      '((Bool, Bool) - (true, true)) | String',
      ['(false, _)', '(true, false)', 'String'],
    ],
    ['a struct field', 'H', ['H{d is (false, _)}', 'H{d is (true, false)}']],
    ['a variant payload', 'E', ['P((false, _))', 'P((true, false))', 'Q']],
    [
      'an array item',
      'Array<(Bool, Bool) - (true, true)>',
      ['[]', '[(false, _), ..._]', '[(true, false), ..._]'],
    ],
  ])('needs no case for what it takes out as %s (B158, §11.4)', (_, subject, patterns) => {
    const declarations = [
      'struct H { d: (Bool, Bool) - (true, true) }',
      'enum E { P(d: (Bool, Bool) - (true, true)), Q }',
      `fn f(d: ${subject}) -> Int:`,
      '  match d:',
      ...patterns.map((pattern) => `    case ${pattern}: 1`),
    ];
    expect(codesOf(...declarations)).toEqual([]);
  });

  it('covers a generic recursive type, and what a difference inside one takes out', () => {
    const node = ['struct Node<T> { v: T, next: Node<T>? }', 'fn f(x: Node<Int>) -> Int:'];
    expect(codesOf(...node, '  match x:', '    case Node{v}: v')).toEqual([]);
    const list = ['enum L<T> { Cons(h: T, t: L<T>), Nil }', 'fn f(x: L<Int>) -> Int:'];
    expect(codesOf(...list, '  match x:', '    case Cons(h, _): h', '    case Nil: 0')).toEqual([]);
    const held = [
      'enum K<T> { More(d: (Bool, Bool) - (true, true), t: K<T>), Done(v: T) }',
      'fn f(x: K<Int>) -> Int:',
      '  match x:',
      '    case More((false, _), _): 1',
      '    case More((true, false), _): 2',
      '    case Done(v): v',
    ];
    expect(codesOf(...held)).toEqual([]);
  });

  it('rules out a case only the values it takes out would reach (§11.3)', () => {
    const { heldNoValue } = checkerDiagnostics;
    for (const [subject, taken] of [
      ['(Bool, Bool) - (true, true)', '(true, true)'],
      ['(Int, Int) - (0, 0)', '(0, 0)'],
    ]) {
      const cases = ['  match d:', `    case ${taken}: 0`, '    case _: 1'];
      expect(codesOf(`fn f(d: ${subject}) -> Int:`, ...cases)).toEqual([heldNoValue.code]);
    }
  });

  it('decides `is` a pattern only the values it takes out would match always false (§11.1)', () => {
    const { decidedCondition } = checkerDiagnostics;
    for (const [subject, taken] of [
      ['(Bool, Bool) - (true, true)', '(true, true)'],
      ['(Int, Int) - (0, 0)', '(0, 0)'],
      ['((Bool, Bool) - (true, true), Int)', '((true, true), _)'],
    ]) {
      const text = `fn f(d: ${subject}) -> Bool: d is ${taken}`;
      const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista');
      const decided = diagnostics.map((each) => decidedCondition.argumentsOf(each)?.[0]);
      expect([subject, decided]).toEqual([subject, [false]]);
    }
  });
});
