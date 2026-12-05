/**
 * Completion where a type or a condition is written (proposal 22): a condition's relation words
 * where one may start, traits where a condition or an operand of `any` or `extends` stands, and
 * plain types inside a parameter's type.
 */

import { expect, it } from 'vitest';
import { completionNamesAt } from '../../../../../test/written-types.test-kit.ts';

it("completion offers traits and a condition's words in a bound's type arguments (proposal 22, Rule 3)", () => {
  const offers = completionNamesAt(
    'trait Shape:',
    '  fn area(self: Self) -> Float',
    'fn g<T: Array<‸',
  );
  expect(offers).toEqual(expect.arrayContaining(['Int', 'Array', 'Shape', 'within', 'exactly']));
});

it.each([
  ["after a binder's name", 'fn g<T ‸'],
  ["after a binder's colon", 'fn g<T: ‸'],
  ["in a bound's type argument, a word begun", 'fn g<T: Array<wi‸'],
])("completion offers a condition's relation words %s (proposal 22, Rule 7)", (_title, line) => {
  expect(completionNamesAt('trait Shape:', '  fn area(self: Self) -> Float', line)).toEqual(
    expect.arrayContaining(['within', 'exactly', 'extends']),
  );
});

it("completion offers a binder's relation words after its name, never an expression's", () => {
  const offers = completionNamesAt('fn g<T ‸');
  expect(offers).toEqual(expect.arrayContaining(['in', 'within', 'exactly', 'extends']));
  for (const word of ['or', 'and', 'not', 'is', 'as']) {
    expect(offers).not.toContain(word);
  }
});

it("completion offers types, not traits or a condition's words, in a parameter type's arguments", () => {
  const offers = completionNamesAt(
    'trait Shape:',
    '  fn area(self: Self) -> Float',
    'fn g(a: Array<‸',
  );
  expect(offers).toEqual(expect.arrayContaining(['Int', 'Array']));
  expect(offers).not.toEqual(expect.arrayContaining(['Shape']));
  expect(offers).not.toContain('within');
});

it.each([
  ['after `any(`', 'fn f(p: any(‸'],
  ["in an `any(…)`'s meet", 'fn f(p: any(Named & ‸'],
  ['after `extends`', 'fn f<T: extends ‸'],
])('completion offers traits, shapes and struct types %s (proposal 22, Rule 1)', (_title, line) => {
  const offers = completionNamesAt(
    'trait Named:',
    '  fn name(self: Self) -> String',
    'shape Sized { size: Int }',
    'struct Point { x: Int }',
    line,
  );
  expect(offers).toEqual(expect.arrayContaining(['Named', 'Sized', 'Point']));
});
