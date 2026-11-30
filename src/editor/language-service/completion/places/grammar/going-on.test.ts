/**
 * Completion after what is written offers the words that go on there: infix words after an
 * operand, a clause's words where its construct reads them, and, after a head a trailing lambda may
 * follow, the names starting a short form's call besides (§6.5).
 */

import { describe, expect, it } from 'vitest';
import { completionNamesAt } from '../../../../../../test/written-types.test-kit.ts';
import { keywords } from '../../../../../compiler/syntax/tokens/words/keywords.ts';

const infix = ['or', 'and', 'in', 'not', 'is', 'as'];

describe('completion offers the words that go on after what is written', () => {
  it.each([
    ['a header before its `:`', ['fn f(n: Bool):', '  if 1 ‸:', '    1']],
    ['a loop header before its `:`', ['fn f(n: Bool):', '  while 1 ‸:', '    1']],
    ["a match's subject before its `:`", ['fn f(n: Int):', '  match 1 ‸:', '    case _: 1']],
    ['a guard', ['fn f(n: Int, a: Bool):', '  match n:', '    case x if 1 ‸: 1']],
    [
      "a comprehension's condition",
      ['fn f(xs: Array<Int>):', '  const e = [for x in xs if 1 ‸: x]'],
    ],
    ["a comprehension's value", ['fn f(xs: Array<Int>):', '  const e = [for x in xs: 1 ‸]']],
    ["a template's value", ['fn f(n: Int):', '  const s = `id ${1 ‸}`']],
    ["a call's argument", ['fn plus(a: Int) -> Int: a', 'fn f(n: Int):', '  plus(1 ‸)']],
    ["a call's named argument", ['fn plus(a: Int) -> Int: a', 'fn f(n: Int):', '  plus(a: 1 ‸)']],
    ["a broken item's later word spelled `shared`", ['x( shared ‸']],
  ])('after an operand in %s', (_title, lines) => {
    expect(completionNamesAt(...lines)).toEqual(infix);
  });

  it.each([
    ['a header before its `:`', ['fn f(n: Bool):', '  if n ‸:', '    1']],
    ['a guard', ['fn f(n: Int, a: Bool):', '  match n:', '    case x if a ‸: 1']],
    ["a template's value", ['fn f(n: Int):', '  const s = `id ${n ‸}`']],
    ["a call's argument", ['fn f(n: Int):', '  plus(n ‸)']],
    ['a name that is no modifier', ['fn f(sendable: Int):', '  let x = sendable ‸', '  1']],
    ['a block, a name spelled `shared`', ['fn f(shared: Int) -> Int:', '  shared ‸', '  0']],
    ['a head written with arguments', ['fn f(n: Int):', '  _ = retry(times: 5) ‸']],
    ["a method's head", ['fn f(n: Int):', '  _ = n.submit ‸']],
    ['a head before its call already written', ['fn f(n: Int):', '  _ = retry(times: 5) pl‸us(1)']],
    ['a head before a call with no arguments', ['fn f(n: Int):', '  _ = retry(times: 5) ‸()']],
  ])("after a short form's head in %s, the names starting its call too (§6.5)", (_title, lines) => {
    const declared = [
      'fn plus(a: Int) -> Int: a',
      'fn retry(f: fn() -> Int, times: Int) -> Int: f()',
    ];
    const offered = completionNamesAt(...declared, ...lines);
    expect(offered).toEqual(expect.arrayContaining([...infix, 'plus', 'retry']));
    expect(offered.filter((name) => (keywords as readonly string[]).includes(name))).toEqual(infix);
  });

  it("offers nothing right against a short form's head, which a name would join", () => {
    expect(completionNamesAt('fn plus(a: Int) -> Int: a', 'fn f():', '  _ = plus(1)‸')).toEqual([]);
  });

  it.each([
    ['`not` after an operand', ['fn f(n: Int):', '  let x = n not ‸', '  1'], ['in']],
    ['`sendable` in a type', ['type F = sendable ‸'], ['fn', 'live', 'ista', 'async']],
    ["`sendable` in a parameter's type", ['fn f(cb: sendable ‸'], ['fn', 'live', 'ista', 'async']],
    ['`shared` below an annotation', ['@Ann', 'shared ‸'], ['struct']],
    ['`sendable` with `fn` begun', ['type F = sendable fn‸'], ['fn', 'live', 'ista', 'async']],
    [
      '`sendable` with `async` begun',
      ['type F = sendable async‸'],
      ['fn', 'live', 'ista', 'async'],
    ],
    ["a comprehension's target", ['fn f(xs: Array<Int>):', '  const e = [for x ‸]'], ['in']],
    ['`extern sendable`', ['extern sendable ‸'], ['struct']],
    ['`extern shared`', ['extern shared ‸'], ['struct']],
    ['`extern live`', ['extern live ‸'], ['fn', 'async', 'struct']],
    ['`extern ista`', ['extern ista ‸'], ['fn', 'async']],
    ['`ista` starting a top-level item', ['ista ‸'], ['fn', 'async', 'const']],
    ['`live` in a type', ['type F = live ‸'], ['fn', 'async']],
    ['`ista` in a top-level type', ['type F = ista ‸'], ['fn', 'async']],
    ['`sendable ista` in a top-level type', ['type F = sendable ista ‸'], ['fn', 'async']],
    ['`sendable ista` in a return type', ['fn f() -> sendable ista ‸'], ['fn', 'async']],
    ['`ista` in a type argument', ['type F = Array<ista ‸>'], ['fn', 'async']],
    ['`sendable` in a tuple type', ['type F = (sendable ‸)'], ['fn', 'live', 'ista', 'async']],
    ['`ista` in a struct type field', ['type F = { cb: ista ‸ }'], ['fn', 'async']],
    ['`ista` in a function type parameter', ['type F = fn(ista ‸)'], ['fn', 'async']],
    ['`async` in a type', ['type F = async ‸'], ['fn']],
    ["`async` in a parameter's type", ['fn f(cb: async ‸'], ['fn']],
    ['`async` in a type argument', ['type F = Array<async ‸>'], ['fn']],
    ['`async` in a body', ['fn f():', '  const g = async ‸', '  1'], ['fn']],
    ['`ista` starting a lambda', ['fn f():', '  const g = ista ‸', '  1'], ['fn', 'async']],
    ['`live` starting an argument', ['fn f():', '  f(live ‸)', '  1'], ['fn', 'async']],
    ['`ista` in a trait', ['trait T:', '  ista ‸'], ['fn', 'async']],
    [
      'a range',
      ['fn f():', '  let r = 0..10 ‸', '  1'],
      ['or', 'and', 'in', 'not', 'is', 'as', 'by'],
    ],
    [
      'a range with its step',
      ['fn f():', '  let r = 0..10 by 2 ‸', '  1'],
      ['or', 'and', 'in', 'not', 'is', 'as'],
    ],
  ])('after %s', (_title, lines, words) => {
    expect(completionNamesAt(...lines)).toEqual(words);
  });
});
