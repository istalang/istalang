/**
 * Type parameters written at one offset of different segments are listed in one order in every run
 * (B142): whichever of them a run keyed first, the identity numbers that follow never decide.
 * Shapes covered: two functions (`fn f<T>`, `fn g<T>`), two overloads of one name, the members of
 * two traits, and the same header text in two traits' members.
 */

import { describe, expect, it } from 'vitest';
import { lines, parseText } from '../../../parser/parse.test-kit.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import { typeKeys } from '../identity/type-keys/index.ts';
import { parameterType, type Type } from '../type/index.ts';
import { byKey } from './keys.ts';

const programs: Record<string, string> = {
  'two functions': lines('fn f<T>(a: T) -> T: a', 'fn g<T>(a: T) -> T: a'),
  'two overloads of one name': lines('fn f<T>(a: T) -> T: a', 'fn f<T>(a: T, b: Int) -> T: a'),
  'two functions with one header after another': lines(
    'fn f<T>(a: T) -> T: a',
    '',
    'fn g<T>(a: T) -> T: a',
    '',
    'fn h<T>(a: T) -> T: a',
  ),
  'the members of two traits': lines(
    'trait A {',
    '  fn m<T>(self: Self, a: T) -> T',
    '}',
    'trait B {',
    '  fn m<T>(self: Self, a: T) -> T',
    '}',
  ),
};

/** The type parameter of every generic header of `text`, parsed afresh, in text order. */
function parametersOf(text: string): readonly Type[] {
  const tree = parseText(text);
  return nodesUnder(tree, tree.root)
    .filter((node): node is TypeBinder => node.kind === 'TypeBinder')
    .map(parameterType);
}

describe.each(Object.entries(programs))('type parameters of %s', (_, text) => {
  it('are ordered alike, whichever was keyed first', () => {
    const forward = parametersOf(text);
    for (const type of forward) {
      typeKeys.typeKey(type);
    }
    const backward = parametersOf(text);
    for (const type of [...backward].reverse()) {
      typeKeys.typeKey(type);
    }
    expect(forward.length).toBeGreaterThan(1);
    for (const [at, first] of forward.entries()) {
      for (const [other, second] of forward.entries()) {
        const later = [backward[at], backward[other]] as const;
        expect(Math.sign(byKey(later[0] as Type, later[1] as Type))).toBe(
          Math.sign(byKey(first, second)),
        );
      }
    }
  });
});
