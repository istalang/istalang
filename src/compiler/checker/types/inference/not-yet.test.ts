/**
 * What depends on a variable not settled yet answers "not yet" (Rule 2), never a guessed yes: a
 * value holding one into a union several members of which take it, a type computed from one, and
 * one written as an associated type, which inference never looks through. It gives nothing now and
 * is fitted again once the variables settle.
 */

import { describe, expect, it } from 'vitest';
import type { TypeParameter } from '../../../syntax/declarations/index.ts';
import { unionOf } from '../algebra/index.ts';
import type { Fitting } from '../fitting/fit/index.ts';
import { UnfoldingPairs } from '../identity/unfolding-pairs.ts';
import { pendingAnswer } from '../type/answers.ts';
import type { AssociatedOfType } from '../type/computed-types.ts';
import { type Type, variableOf, variableType } from '../type/index.ts';
import { intType, stringType, tupleType } from '../type/primitives.ts';
import { noProgramRules } from '../type/type-rules.test-kit.ts';
import { equalTypes } from './equal.ts';
import { type Relating, relatedAsIs } from './relate.ts';

const standing = { kind: 'TypeParameter', name: { text: 'T' } } as unknown as TypeParameter;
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
