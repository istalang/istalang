/**
 * What depends on a variable not settled yet answers "not yet" (Rule 2), never a guessed yes: a
 * value holding one into a union several members of which take it, a type computed from one, one
 * written as an associated type, which inference never looks through, a type equal to a meet or a
 * difference over one, and a value into an `any` type several instantiations of whose trait relate
 * to it, and a value into a meet or a difference over one, which only bounds the variable (§4.2).
 * It is fitted again once the variables settle.
 */

import { describe, expect, it } from 'vitest';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { handMadeSpan } from '../../../syntax/tree/tree.test-kit.ts';
import { anyOf, differenceOf, meetOf, unionOf } from '../algebra/index.ts';
import type { Fitting } from '../fitting/fit/index.ts';
import { UnfoldingPairs } from '../identity/unfolding-pairs.ts';
import { noAnswer, pendingAnswer } from '../type/answers.ts';
import type { AssociatedOfType } from '../type/computed/computed-types.ts';
import { type TraitBound, type Type, variableOf, variableType } from '../type/index.ts';
import { intType, stringType } from '../type/primitives.ts';
import { tupleType } from '../type/tuples.ts';
import { noProgramRules } from '../type/type-rules.test-kit.ts';
import { equalTypes } from './system/relating/equal.ts';
import { convertsIntoAny, type Relating, relatedAsIs } from './system/relating/relate.ts';

/** A type parameter placed at the start of a module, as building a meet over it keys it by place. */
const standing = {
  kind: 'TypeBinder',
  name: { text: 'T' },
  span: handMadeSpan(0),
} as unknown as TypeBinder;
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
    ['into a meet over it', meetOf(open, intType, noProgramRules), intType],
    ['into a difference over it', differenceOf(open, stringType, noProgramRules), intType],
  ])('is not yet decided %s', (_case, expected, found) => {
    expect(relatedAsIs(expected, found, agreeing)).toBe(pendingAnswer);
  });

  // §4.2: as a value given for the variable does, it bounds the variable below by its type.
  it.each([
    ['a meet', meetOf(open, intType, noProgramRules)],
    ['a difference', differenceOf(open, stringType, noProgramRules)],
  ])('bounds the variable below by a value given for %s over it', (_case, expected) => {
    const bounds: Type[] = [];
    const recording: Relating = {
      ...agreeing,
      bindLower: (_variable, type) => bounds.push(type) > 0,
    };
    relatedAsIs(expected, intType, recording);
    expect(bounds).toEqual([intType]);
  });

  // A computed type over no variable of the call reduces no further while it infers, as `S[K]`
  // over the enclosing body's parameters: whether it is the type expected is decided now.
  it('is decided against a type computed from none of its variables', () => {
    expect(relatedAsIs(tupleType([open]), associated(intType), agreeing)).toBe(noAnswer);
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

describe('a value converted into an `any` type holding a variable', () => {
  const trait = { kind: 'TraitDeclaration', name: { text: 'Conv' } } as unknown as TraitDeclaration;
  const conv = (argument: Type): TraitBound => ({ trait, arguments: [argument] });

  it('is not yet decided where several instantiations of its trait relate', () => {
    // `Int` meets both `Conv<Int>` and `Conv<String>`: which one `any(Conv<T>)` takes waits for
    // `T`.
    const fitting = {
      ...noProgramRules,
      proposedInstantiations: () => [
        { self: intType, traitBound: conv(intType) },
        { self: intType, traitBound: conv(stringType) },
      ],
    } as unknown as Fitting;
    const target = anyOf([conv(open)], noProgramRules);
    expect(convertsIntoAny(target, intType, { ...agreeing, fitting })).toBe(pendingAnswer);
  });
});
