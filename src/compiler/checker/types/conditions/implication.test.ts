/**
 * The condition model's laws (docs/work/type-conditions/phases.md, phase 2), over conditions
 * generated from a fixed pool of relations, traits and shapes:
 *
 * - normal form and implication agree: two conditions imply each other from their records alone
 *   (the constructor's judge) exactly when they have one key, so the constructor leaves no two
 *   spellings the record tells are one meaning; what only witnesses tell apart, as `exactly P &
 *   Named` and `exactly P` where `P` meets `Named`, is the checker's;
 * - what the record implies, the checker implies too;
 * - meeting is monotone under implication: a type meeting a condition meets every condition it
 *   implies;
 * - the constructor's output is its own normal form: rebuilding a condition from its parts gives it
 *   back;
 * - substitution builds through the constructor: substituting a type parameter in a condition gives
 *   the condition built from its parts substituted;
 * - `exactly` has one meaning: on types holding no variable, the judge's relation is identity.
 *
 * The pool pairs exact types with traits and shapes, `P` meeting `Named` and both shapes, so the
 * checker's implication judges by witnesses and fields where the constructor's can't.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { parameterTypesOf } from '../../check.test-kit.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { silentAsking } from '../../resolution/conformance/conformance.ts';
import { meets } from '../../resolution/meets/index.ts';
import { ProgramChecker } from '../../wiring/program/program-checker.ts';
import { unionOf } from '../algebra/index.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { type Substitution, substitute, substituteTraitBound } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { rootImplying } from '../traits/conditions/implying.ts';
import { knownOf } from '../traits/conditions/known.ts';
import type { Condition, Relations } from '../type/conditions/conditions.ts';
import type { OpenKey, Type } from '../type/index.ts';
import { floatType, intType, noneType, stringType } from '../type/primitives.ts';
import { conditionOf, eitherOf, shapeOf, substituteCondition } from './condition/index.ts';
import { implies, recordImplying } from './implication.ts';
import { distributedOf } from './reading/distributed.ts';

const program = stdProgramOf({
  'main.ista': [
    'trait Named:',
    '  fn name(self: Self) -> String',
    'trait Sized:',
    '  fn size(self: Self) -> Int',
    'struct P { x: Int, y: Int }',
    'fn name(self: P) -> String: "p"',
    'fn traits<A: Named, B: Sized>(a: A, b: B): ()',
    'fn subjects(p: P): ()',
  ].join('\n'),
});
const checker = new ProgramChecker(program);
const rules = checker.typeRules;
const asking = silentAsking(searchSite(checker));
const implying = rootImplying(checker);
const byRecord = recordImplying(rules);

const parameters = parameterTypesOf(checker, program, 'traits');
const [named, sized] = parameters.flatMap((parameter) =>
  distributedOf(knownOf(checker, parameter)).flatMap(({ traits }) => traits),
);
const [parameterA] = parameters as [Type];
const [keyOfA] = openKeysIn(parameterA) as [OpenKey];
const [point] = parameterTypesOf(checker, program, 'subjects') as [Type];
const exactInt = conditionOf([{ exactly: intType }], rules);
const intOrString = unionOf([intType, stringType], rules);
const optionalInt = unionOf([intType, noneType], rules);
const shapes = [
  shapeOf([{ field: 'x', condition: exactInt }], undefined, rules),
  shapeOf(
    [
      { field: 'x', condition: exactInt },
      { field: 'y', condition: exactInt },
    ],
    undefined,
    rules,
  ),
];

const optional = <Part>(part: fc.Arbitrary<Part>) => fc.option(part, { nil: undefined });
const traits$ = fc.subarray(named === undefined || sized === undefined ? [] : [named, sized]);

/** One alternative's relations: to types, traits, and a shape. */
const relations$: fc.Arbitrary<Relations> = fc.record({
  exactly: optional(fc.constantFrom(intType, stringType, noneType, point)),
  memberOf: optional(fc.constant(intOrString)),
  within: optional(fc.constant(optionalInt)),
  traits: traits$,
  shape: optional(fc.constantFrom(...shapes)),
});

/** One alternative's relations over the type parameter `A`: its exact type, or a union naming it. */
const openRelations$: fc.Arbitrary<Relations> = fc.record({
  exactly: optional(fc.constantFrom(parameterA, intType)),
  memberOf: optional(fc.constantFrom(unionOf([parameterA, noneType], rules), intOrString)),
  within: optional(fc.constant(unionOf([parameterA, noneType], rules))),
  traits: traits$,
});

/** The condition met by meeting one of `each`. */
function eitherOfRelations(each: readonly Relations[]): Condition {
  return eitherOf(
    each.map((relations) => conditionOf([relations], rules)),
    rules,
  );
}

/** `relations` with `substitution` applied to each type and bound in them. */
function substitutedRelations(relations: Relations, substitution: Substitution): Relations {
  const changed = (type: Type | undefined) => type && substitute(type, substitution, rules);
  return {
    exactly: changed(relations.exactly),
    memberOf: changed(relations.memberOf),
    within: changed(relations.within),
    traits: (relations.traits ?? []).map((bound) =>
      substituteTraitBound(bound, substitution, rules),
    ),
  };
}

/** An open exact type's alternative another implies, which `A` as `Int` joins with `Int`'s. */
const alternativesJoinedBySubstitution: Relations[] = [
  { exactly: parameterA, traits: named === undefined ? [] : [named] },
  { exactly: intType, traits: sized === undefined ? [] : [sized] },
  { traits: named === undefined ? [] : [named] },
];
const alternativesOf = (relations: fc.Arbitrary<Relations>) =>
  fc.array(relations, { minLength: 1, maxLength: 3 });
const condition$: fc.Arbitrary<Condition> = alternativesOf(relations$).map(eitherOfRelations);

const subject$ = fc.constantFrom<Type>(
  intType,
  stringType,
  noneType,
  floatType,
  point,
  optionalInt,
);

describe('the condition model', () => {
  it('pool holds both traits', () => {
    expect([named, sized].every((each) => each !== undefined)).toBe(true);
  });

  it('gives two conditions implying each other by their records one key', () => {
    fc.assert(
      fc.property(condition$, condition$, (first, second) => {
        const both = implies(first, second, byRecord) && implies(second, first, byRecord);
        expect(both).toBe(first.key === second.key);
      }),
    );
  });

  it('implies, by witnesses, what the records imply', () => {
    fc.assert(
      fc.property(condition$, condition$, (given, needed) => {
        expect(!implies(given, needed, byRecord) || implies(given, needed, implying)).toBe(true);
      }),
    );
  });

  it('relates exactly as identity does, on types holding no variable', () => {
    const known$ = fc.oneof(
      subject$,
      fc.constantFrom(intOrString, unionOf([point, noneType], rules)),
    );
    fc.assert(
      fc.property(known$, known$, (pattern, subject) => {
        const asked = conditionOf([{ exactly: pattern }], rules);
        expect(meets(subject, asked, asking).kind === 'yes').toBe(sameNormalForm(pattern, subject));
      }),
    );
  });

  it('has a type meeting a condition meet every condition it implies', () => {
    fc.assert(
      fc.property(subject$, condition$, condition$, (subject, given, needed) => {
        const meetsCondition = (condition: Condition) =>
          meets(subject, condition, asking).kind === 'yes';
        const premise = implies(given, needed, implying) && meetsCondition(given);
        expect(!premise || meetsCondition(needed)).toBe(true);
      }),
    );
  });

  it('rebuilds a condition from its parts as itself', () => {
    fc.assert(
      fc.property(condition$, (condition) => {
        const rebuilt = eitherOf(
          condition.alternatives.map((each) => conditionOf([each], rules)),
          rules,
        );
        expect(rebuilt.key).toBe(condition.key);
      }),
    );
  });

  it('substitutes a condition as the constructor builds its parts substituted', () => {
    fc.assert(
      fc.property(alternativesOf(openRelations$), subject$, (each, argument) => {
        const substitution: Substitution = new Map([[keyOfA, argument]]);
        const substituted = substituteCondition(eitherOfRelations(each), substitution, rules);
        const built = eitherOfRelations(
          each.map((relations) => substitutedRelations(relations, substitution)),
        );
        expect(substituted.key).toBe(built.key);
      }),
      { examples: [[alternativesJoinedBySubstitution, intType]] },
    );
  });
});
