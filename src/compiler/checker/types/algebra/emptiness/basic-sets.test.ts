/**
 * Compare primitive clauses with direct membership over all their atoms' subsets. The witness
 * list includes every singleton in the corpus and the first free value of every cofinite case.
 * Float separates the two observations: it has values, but no literal type naming one.
 */

import { describe, expect, it } from 'vitest';
import { noAnswer, yesAnswer } from '../../type/answers.ts';
import type { LiteralType, LiteralValue, PrimitiveType, Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import {
  boolType,
  floatType,
  intType,
  noneType,
  stringType,
  unitType,
} from '../../type/primitives.ts';
import { noProgramRules } from '../../type/type-rules.test-kit.ts';
import { sampleIn } from '../patterns/samples.ts';
import { emptyTogether } from '../questions.ts';

function subsets<T>(items: readonly T[]): T[][] {
  const sets: T[][] = [[]];
  for (const item of items) {
    sets.push(...sets.map((set) => [...set, item]));
  }
  return sets;
}

function holds(atom: LiteralType | PrimitiveType, value: LiteralValue): boolean {
  return atom.kind === 'primitive' || atom.value === value;
}

function observation(positive: readonly Type[], negative: readonly Type[]) {
  return [emptyTogether(positive, negative, noProgramRules), sampleIn(positive, negative)];
}

describe('values left by a primitive clause', () => {
  it.each([
    {
      base: intType,
      literals: [-9n, -1n, 0n, 1n, 2n, 14n],
      witnesses: [0n, 1n, 2n, 3n, 14n, -1n, -9n],
    },
    { base: stringType, literals: ['', 'a', 'b', 'z'], witnesses: ['', 'a', 'b', 'c', 'z'] },
    { base: boolType, literals: [true, false], witnesses: [true, false] },
  ])(
    'selects the first admitted witness for every $base.name clause',
    ({ base, literals, witnesses }) => {
      const sets = subsets([base, ...literals.map(literalType)]);
      for (const positive of sets.slice(1)) {
        const expected = sets.map((negative) => {
          const witness = witnesses.find(
            (value) =>
              positive.every((atom) => holds(atom, value)) &&
              !negative.some((atom) => holds(atom, value)),
          );
          return witness === undefined ? [yesAnswer, undefined] : [noAnswer, literalType(witness)];
        });
        expect(sets.map((negative) => observation(positive, negative))).toEqual(expected);
      }
    },
  );

  it.each([noneType, unitType, floatType])('can exclude the whole $name base', (base) => {
    expect(observation([base], [])).toEqual([noAnswer, base === floatType ? undefined : base]);
    expect(observation([base], [base])).toEqual([yesAnswer, undefined]);
  });

  it('keeps a repeated, very large negative literal regardless of atom order', () => {
    const value = literalType(-(10n ** 100n));
    const other = literalType(10n ** 100n);
    for (const positive of [
      [value, intType, value],
      [intType, value, value],
    ]) {
      expect(observation(positive, [other, other])).toEqual([noAnswer, value]);
      expect(observation(positive, [other, value])).toEqual([yesAnswer, undefined]);
    }
  });

  it('continues past the last single-letter String witness', () => {
    const excluded = ['', ...'abcdefghijklmnopqrstuvwxyz'].map(literalType);
    expect(observation([stringType], excluded)).toEqual([noAnswer, literalType('aa')]);
    expect(observation([stringType], [...excluded, literalType('aa')])).toEqual([
      noAnswer,
      literalType('ab'),
    ]);
  });
});
