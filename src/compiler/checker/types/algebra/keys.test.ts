/**
 * The listing order (keys.ts `byKey`) is the same in every run: two type parameters of one name at
 * one offset in two headers (overloads of `f`) are told apart by their segments' spellings, never
 * by the identity numbers, which follow which was keyed first (B142).
 */

import { describe, expect, it } from 'vitest';
import { lines, parseText } from '../../../parser/parse.test-kit.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { typeKeys } from '../identity/type-keys/index.ts';
import { parameterType, type TypeParameterType } from '../type/index.ts';
import { byKey } from './keys.ts';

const overloads = lines('fn f<T>(a: T) -> T: a', 'fn f<T>(a: T, b: Int) -> T: a');

/** The type parameter of each function of `overloads`, parsed afresh. */
function parameters(): readonly [TypeParameterType, TypeParameterType] {
  const [first, second] = parseText(overloads).root.items.map((item) => {
    const [binder] =
      item.kind === 'FunctionDeclaration' ? typeParametersOf(item.typeParameters) : [];
    if (binder === undefined) {
      throw new Error('A function of the overloads has no type parameter.');
    }
    return parameterType(binder);
  });
  if (first === undefined || second === undefined) {
    throw new Error('The overloads are two functions.');
  }
  return [first, second];
}

describe('the listing order', () => {
  it('orders two type parameters alike, whichever was keyed first', () => {
    const [first, second] = parameters();
    typeKeys.typeKey(first);
    typeKeys.typeKey(second);
    const [laterFirst, laterSecond] = parameters();
    typeKeys.typeKey(laterSecond);
    typeKeys.typeKey(laterFirst);
    expect(Math.sign(byKey(laterFirst, laterSecond))).toBe(Math.sign(byKey(first, second)));
  });
});
