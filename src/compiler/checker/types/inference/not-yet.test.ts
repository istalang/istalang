/**
 * What depends on a variable not settled yet answers "not yet" (Rule 2), never a guessed yes: a
 * value holding one into a union several members of which take it, a type computed from one, one
 * written as an associated type, which inference never looks through, a type equal to a meet or a
 * difference over one, and a value into an `any` type several instantiations of whose trait relate
 * to it. It gives nothing now and is fitted again once the variables settle. A value into a meet
 * over one is decided now, part by part, the variable's part bounding it.
 */

import { describe, expect, it } from 'vitest';
import type { TraitDeclaration, TypeParameter } from '../../../syntax/declarations/index.ts';
import { anyOf, differenceOf, meetOf, unionOf } from '../algebra/index.ts';
import type { Fitting } from '../fitting/fit/index.ts';
import { UnfoldingPairs } from '../identity/unfolding-pairs.ts';
import { noAnswer, pendingAnswer, yesAnswer } from '../type/answers.ts';
import type { AssociatedOfType } from '../type/computed-types.ts';
import {
  type Constraint,
  type OpenKey,
  type Type,
  variableOf,
  variableType,
} from '../type/index.ts';
import { intType, stringType, tupleType } from '../type/primitives.ts';
import { noProgramRules } from '../type/type-rules.test-kit.ts';
import { equalTypes } from './equal.ts';
import { convertsIntoAny, type Relating, relatedAsIs } from './relate.ts';

/** A type parameter placed at the start of a module, as building a meet over it keys it by place. */
const standing = {
  kind: 'TypeParameter',
  name: { text: 'T' },
  span: { segment: { kind: 'module' }, from: 0 },
} as unknown as TypeParameter;
const unknown = variableOf({ of: 'parameter', standing, site: { kind: 'unsited' } });
const open = variableType(unknown);

/** `Data` of `of`, as computed while `of` is not known. */
const associated = (of: Type): AssociatedOfType => ({ kind: 'associated', of, name: 'Data' });

/** Written as `Data` of `of`, an associated type inference never looks through. */
const writtenAssociated = (of: Type): Type => ({
  ...intType,
  alias: { kind: 'associated', of, name: 'Data' },
});

/** A system where every bound agrees, so only how a relation is decided shows. */
const agreeing: Relating = {
  fitting: noProgramRules as unknown as Fitting,
  unfolding: new UnfoldingPairs(),
  isUnknown: (key) => key === unknown,
  bindLower: () => true,
  bindUpper: () => true,
  bindBetween: () => true,
  equal: () => true,
  constrain: () => true,
  trial: (probe) => probe(),
  meetError: () => undefined,
  noteNever: () => undefined,
};

describe('a relation depending on a variable', () => {
  it.each([
    [
      'into a union two members of which take it',
      unionOf([tupleType([intType]), tupleType([stringType])], noProgramRules),
      tupleType([open]),
    ],
    ['against a type computed from it', associated(open), intType],
    ['against one written as an associated type', writtenAssociated(stringType), intType],
  ])('is not yet decided %s', (_case, expected, found) => {
    expect(relatedAsIs(expected, found, agreeing)).toBe(pendingAnswer);
  });

  it.each([
    ['computed from it', associated(open)],
    ['that is a meet over it', meetOf(open, intType, noProgramRules)],
    ['that is a difference over it', differenceOf(open, stringType, noProgramRules)],
    ['written as an associated type', writtenAssociated(stringType)],
  ])('is not yet equal to a type %s', (_case, declared) => {
    const equating = {
      fitting: noProgramRules,
      unfolding: new UnfoldingPairs(),
      isUnknown: agreeing.isUnknown,
      bind: () => true,
      meetError: () => undefined,
    };
    expect(equalTypes(declared, intType, equating)).toBe(pendingAnswer);
  });
});

describe('a value into a meet over a variable', () => {
  /** A relating noting each lower bound it gives a variable in `lower`, a part fitted as related. */
  const noting = (lower: Type[]): Relating => {
    const relating: Relating = {
      ...agreeing,
      bindLower: (_key: OpenKey, type: Type) => lower.push(type) > 0,
      constrain: (found, expected) => relatedAsIs(expected, found, relating) === yesAnswer,
    };
    return relating;
  };

  it('bounds the variable by the value, its other part taking it', () => {
    const lower: Type[] = [];
    const meet = meetOf(open, intType, noProgramRules);
    expect(relatedAsIs(meet, intType, noting(lower))).toBe(yesAnswer);
    expect(lower).toEqual([intType]);
  });

  it('is no where its part known now refuses the value, bounding nothing', () => {
    const lower: Type[] = [];
    const meet = meetOf(open, stringType, noProgramRules);
    expect(relatedAsIs(meet, intType, noting(lower))).toBe(noAnswer);
    expect(lower).toEqual([]);
  });
});

describe('a value converted into an `any` type holding a variable', () => {
  const trait = { kind: 'TraitDeclaration', name: { text: 'Conv' } } as unknown as TraitDeclaration;
  const conv = (argument: Type): Constraint => ({ trait, arguments: [argument] });

  it('is not yet decided where several instantiations of its trait relate', () => {
    // `Int` meets both `Conv<Int>` and `Conv<String>`: which one `any(Conv<T>)` takes waits for `T`.
    const fitting = {
      ...noProgramRules,
      proposedInstantiations: () => [
        { self: intType, constraint: conv(intType) },
        { self: intType, constraint: conv(stringType) },
      ],
    } as unknown as Fitting;
    const target = anyOf([conv(open)], noProgramRules);
    expect(convertsIntoAny(target, intType, { ...agreeing, fitting })).toBe(pendingAnswer);
  });
});
