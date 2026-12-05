/**
 * A type `match`'s cases told of as a whole (proposal 22, Rule 7): `case exactly U` of a union is an
 * error, and a case every type meeting it an earlier case takes is unreachable, a warning, except
 * where a type parameter may make two cases one in a single instantiation.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from '../conditions.test-kit.ts';

const { exactlyUnionCase, unreachableTypeCase } = checkerDiagnostics;

/** Codes for `type M<T, U> = match T:` with `cases`. */
function caseCodes(...cases: readonly string[]): readonly number[] {
  return codesOf(`type M<T, U> = match T:\n${cases.map((each) => `  ${each}`).join('\n')}`);
}

describe('a case of exactly a union', () => {
  it('is refused, a union subject being matched member by member', () => {
    expect(caseCodes('case exactly Int | String: 1', 'case _: 2')).toEqual([exactlyUnionCase.code]);
    expect(caseCodes('case exactly Int: 1', 'case _: 2')).toEqual([]);
  });
});

describe('an unreachable case', () => {
  it.each([
    ['a narrower type after its argument’s wider one', ['case Box<String>: 1', 'case Box<"a">: 2']],
    ['a member after the union holding it', ['case Int?: 1', 'case None: 2']],
  ])('is warned of: %s', (_, cases) => {
    expect(caseCodes(...cases, 'case _: 3')).toEqual([unreachableTypeCase.code]);
  });

  it('is warned of after the default', () => {
    expect(caseCodes('case _: 1', 'case Int: 2')).toEqual([unreachableTypeCase.code]);
  });

  it.each([
    ['a wider type after a narrower one', ['case Box<"a">: 1', 'case Box<String>: 2']],
    ['a case a type parameter may collapse into another', ['case U: 1', 'case Int: 2']],
    ['a case after one binding a variable', ['case Box<infer V>: 1', 'case Box<"a">: 2']],
  ])('is not warned of: %s', (_, cases) => {
    expect(caseCodes(...cases, 'case _: 3')).toEqual([]);
  });
});
