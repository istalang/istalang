/**
 * What `match` reports for the selector forms of §11.3 against unions, enums, tuples and arrays:
 * the missing-value witnesses (5400), the cases no value reaches (5401, 5422) and the patterns that
 * select several members (5418). Each program is the smallest that shows one rule, so a change to
 * how a head is resolved, narrowed or turned into matrix rows fails the row of the rule it breaks.
 *
 * Witnesses are the one place a test reads a message: they are the missing values themselves, and
 * their order and spelling are what a user acts on.
 */

import { describe, expect, it } from 'vitest';
import { textOf } from '../../../../foundation/text/span.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkedAfterStd, diagnosedAt } from '../../../compile.test-kit.ts';
import { lines } from '../../../parser/parse.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

/** Each diagnostic of `text`: its code, the source under its span, and its witnesses if any. */
function observed(text: string): readonly string[] {
  const program = stdProgramOf({ 'main.ista': text });
  checkedAfterStd(program);
  const { source, diagnostics } = diagnosedAt(program, 'main.ista');
  return diagnostics.map((diagnostic) => {
    const { code, span } = diagnostic;
    const witnesses = checkerDiagnostics.nonExhaustiveMatch.argumentsOf(diagnostic)?.[0];
    return `${code} ${textOf(source, span)}${witnesses === undefined ? '' : ` missing ${witnesses}`}`;
  });
}

const cases: readonly {
  readonly rule: string;
  readonly program: string;
  readonly gives: readonly string[];
}[] = [
  {
    rule: 'a guarded case leaves its member to a later case; an unnamed member is the witness',
    program: lines(
      'enum E { A, B(n: Int) }',
      'fn f(x: E | Int | String) -> Int:',
      '  match x:',
      '    case A: 1',
      '    case B(n) if n > 1: 2',
      '    case Int: 3',
    ),
    gives: ['5400 x missing String'],
  },
  {
    rule: 'a case an earlier case repeats is unreachable, whatever follows it',
    program: lines(
      'enum E { A, B }',
      'fn f(x: E) -> Int:',
      '  match x:',
      '    case A: 1',
      '    case B: 2',
      '    case A: 3',
      '    case _: 4',
    ),
    gives: ['5401 A', '5401 _'],
  },
  {
    rule: 'a guarded tuple case covers nothing, so the value it names is missing',
    program: lines(
      'fn f(x: (Bool, Bool)) -> Int:',
      '  match x:',
      '    case (true, _) if false: 1',
      '    case (false, true): 2',
      '    case (_, false): 3',
    ),
    gives: ['5400 x missing (true, true)'],
  },
  {
    rule: 'arrays with open tails are missing by length, then by the items past the longest prefix',
    program: lines(
      'fn f(x: Array<Bool>) -> Int:',
      '  match x:',
      '    case []: 0',
      '    case [true, ...r]: 1',
      '    case [_, false, ...r]: 2',
    ),
    gives: ['5400 x missing [false], [false, true], [false, true, _, ..._]'],
  },
  {
    rule: 'a variant two member enums share is qualified, not chosen',
    program: lines(
      'enum First { Shared, OnlyFirst }',
      'enum Second { Shared, OnlySecond }',
      'fn f(x: First | Second) -> Int:',
      '  match x:',
      '    case Shared: 1',
      '    case OnlyFirst: 2',
      '    case OnlySecond: 3',
    ),
    gives: ['5418 Shared'],
  },
  {
    rule: 'a generic type several members instantiate is given its type arguments',
    program: lines(
      'struct Box<T> { value: T }',
      'fn f(x: Box<Int> | Box<String>) -> Int:',
      '  match x:',
      '    case Box{value}: 1',
      '    case Box<Int>{value}: 2',
    ),
    gives: ['5418 Box{value}'],
  },
  {
    rule: 'nested variants of a recursive subject are missing as their own constructors',
    program: lines(
      'enum L { Nil, Cons(head: Bool, tail: L) }',
      'fn f(x: L) -> Int:',
      '  match x:',
      '    case Nil: 0',
      '    case Cons(true, Nil): 1',
      '    case Cons(false, Cons(_, _)): 2',
    ),
    gives: ['5400 x missing Cons(head: true, tail: Cons(…)), Cons(head: false, tail: Nil)'],
  },
  {
    rule: 'a literal in an optional leaves the value no case names, and none names the literal 0',
    program: lines(
      'fn f(x: Int | None) -> Int:',
      '  match x:',
      '    case None: 0',
      '    case 1: 1',
      '    case 2 | 3: 2',
    ),
    gives: ['5400 x missing 0'],
  },
  {
    rule: 'a literal outside a union of literals reaches no value; a base type pattern covers the rest',
    program: lines(
      'fn f(x: "a" | "b" | "c") -> Int:',
      '  match x:',
      '    case "a": 1',
      '    case "b": 2',
      '    case "d": 3',
      '    case String: 4',
    ),
    gives: ['5422 "d"'],
  },
  {
    rule: 'a Float literal may match a Float but covers no Float, so Float is missing',
    program: lines(
      'fn f(x: Int | Float) -> Int:',
      '  match x:',
      '    case 1.5: 1',
      '    case Int: 2',
    ),
    gives: ['5400 x missing Float'],
  },
  {
    rule: 'an enum with one variant is covered by that variant beside the other member',
    program: lines(
      'enum Only { One(n: Int) }',
      'fn f(x: Only | Int) -> Int:',
      '  match x:',
      '    case One(n): n',
      '    case Int as m: m',
    ),
    gives: [],
  },
  {
    rule: 'type patterns on an any value leave the values no pattern names',
    program: lines(
      'fn f(x: any(Stringable)) -> Int:',
      '  match x:',
      '    case 1: 1',
      '    case "s": 2',
      '    case Int: 3',
      '    case Float: 4',
      '    case Bool: 5',
    ),
    gives: ['5400 x missing _'],
  },
  {
    rule: 'tuple patterns select the tuple members by size; arrays select the array member',
    program: lines(
      'fn f(x: (Int, Int) | (Int, Int, Int) | Array<Int>) -> Int:',
      '  match x:',
      '    case (a, b): 1',
      '    case (a, b, c): 2',
      '    case [first, ...rest]: 3',
    ),
    gives: ['5400 x missing []'],
  },
  {
    rule: 'a pair of optionals is matched as a tuple, each missing combination a witness',
    program: lines(
      'fn f(x: Int?, y: Bool?) -> Int:',
      '  match (x, y):',
      '    case (None, None): 0',
      '    case (Int as n, true): n',
      '    case (_, false): 1',
    ),
    gives: ['5400 (x, y) missing (Int, None), (None, true)'],
  },
  {
    rule: 'a literal type outside a union of integer literals reaches no value and leaves one missing',
    program: lines(
      'fn f(x: 1 | 2 | 3) -> Int:',
      '  match x:',
      '    case 1: 1',
      '    case 2: 2',
      '    case 4: 3',
    ),
    gives: ['5400 x missing 3', '5422 4'],
  },
];

describe('match selectors', () => {
  it.each(cases)('$rule', ({ program, gives }) => {
    expect(observed(program)).toEqual(gives);
  });
});
