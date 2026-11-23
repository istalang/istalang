/**
 * A type `match` case whose pattern is a tuple, shape, nominal, function or `any` type matches only
 * a type of the same head, slot by slot in written order (§8.1, spec 04-types/06-type-aliases.md).
 * The head decides first: a tuple pattern never matches a shape of the same arity, a nominal one
 * never another declaration's instance, and a function one needs the same passing and arity. Each
 * row says whether the case `case <pattern>: A` matches a subject, else it falls to
 * `case _`. The program reads the reduced type back as an `Int`, which only the first case gives.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf } from '../written-types.test-kit.ts';

const declarations = [
  'struct Box<T> { v: T }',
  'struct Cell<T> { v: T }',
  'trait Show { fn show(self: Self) -> String }',
  'trait Conv<T> { fn conv(self: Self) -> T }',
];

/** Reading the matched result as Int reports a mismatch exactly when the case falls through to String. */
function resultCodes(pattern: string, subject: string): readonly number[] {
  return codesOf(
    ...declarations,
    'type Pick<D> = match D:',
    `  case ${pattern}: ${pattern.includes('infer A') ? 'A' : 'Int'}`,
    '  case _: String',
    `fn read(x: Pick<${subject}>) -> Int: x`,
  );
}

describe('a type case matching structurally', () => {
  it.each([
    ['tuple slots in order', '(infer A, Bool)', '(Int, Bool)', true],
    ['a tuple of another second slot', '(infer A, Bool)', '(Int, String)', false],
    ['a tuple of another arity', '(infer A, Bool)', '(Int, Bool, Bool)', false],
    ['a shape of the arity of a tuple pattern', '(infer A, Bool)', '{ x: Int, y: Bool }', false],
    ['shape fields by name', '{ x: infer A, y: Bool }', '{ x: Int, y: Bool }', true],
    ['a shape of another field name', '{ x: infer A, y: Bool }', '{ x: Int, z: Bool }', false],
    ['a shape of fewer fields', '{ x: infer A, y: Bool }', '{ x: Int }', false],
    ['a tuple of the arity of a shape pattern', '{ x: infer A, y: Bool }', '(Int, Bool)', false],
    ['one declaration instance', 'Box<infer A>', 'Box<Int>', true],
    ['another declaration of one arity', 'Box<infer A>', 'Cell<Int>', false],
    ['function parameters and result', 'fn(infer A) -> Bool', 'fn(Int) -> Bool', true],
    ['a function of another result', 'fn(infer A) -> Bool', 'fn(Int) -> Int', false],
    ['a function of another arity', 'fn(infer A) -> Bool', 'fn(Int, Int) -> Bool', false],
    ['a function of another passing', 'fn(infer A) -> Bool', 'fn(&Int) -> Bool', false],
    ['an any of the same traits', 'any(Conv<Int> & Show)', 'any(Conv<Int> & Show)', true],
    ['an any of other traits', 'any(Conv<Int> & Show)', 'any(Conv<Int>)', false],
    ['an any of another trait', 'any(Conv<Int>)', 'any(Show)', false],
  ])('matches %s', (_, pattern, subject, matches) => {
    expect(resultCodes(pattern, subject)).toEqual(
      matches ? [] : [checkerDiagnostics.typeMismatch.code],
    );
  });
});
