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
import { type Substitution, substitute, substituteConstraint } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { rootImplying } from '../traits/conditions/implying.ts';
import { knownOf } from '../traits/conditions/known.ts';
import type { Condition, ConditionPart } from '../type/conditions/conditions.ts';
import type { OpenKey, TraitBound, Type } from '../type/index.ts';
import { floatType, intType, noneType, stringType } from '../type/primitives.ts';
import {
  conditionOf,
  conditionOfConjunction,
  eitherOf,
  shapeOf,
  substituteCondition,
} from './condition/index.ts';
import { implies, recordImplying } from './implication.ts';

const program = stdProgramOf({
  'main.ista': [
    'trait Named:',
    '  fn name(self: Self) -> String',
    'trait Sized:',
    '  fn size(self: Self) -> Int',
    'struct P { x: Int, y: Int }',
    'fn name(self: P) -> String: "p"',
    'fn traits<A is Named, B is Sized>(a: A, b: B): ()',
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
  knownOf(checker, parameter).alternatives.flatMap(({ traits }) => traits),
);
const [parameterA] = parameters as [Type];
const [keyOfA] = openKeysIn(parameterA) as [OpenKey];
const [point] = parameterTypesOf(checker, program, 'subjects') as [Type];
const exactInt = conditionOf([{ kind: 'exactly', type: intType }], rules);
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
const traitParts = (bounds: readonly TraitBound[]): readonly ConditionPart[] =>
  bounds.map((bound) => ({ kind: 'trait', bound }));

/** A conjunction's parts: relations to types, traits, and a shape. */
const conjunctionParts$: fc.Arbitrary<readonly ConditionPart[]> = fc
  .record({
    exactly: optional(fc.constantFrom(intType, stringType, noneType, point)),
    memberOf: optional(fc.constant(intOrString)),
    within: optional(fc.constant(optionalInt)),
    traits: traits$,
    shape: optional(fc.constantFrom(...shapes)),
  })
  .map(({ traits, shape, ...types }): readonly ConditionPart[] => [
    ...typeParts(types),
    ...traitParts(traits),
    ...(shape === undefined ? [] : [{ kind: 'shape' as const, shape }]),
  ]);

/** A conjunction's parts over the type parameter `A`: its exact type, or a union naming it. */
const openParts$: fc.Arbitrary<readonly ConditionPart[]> = fc
  .record({
    exactly: optional(fc.constantFrom(parameterA, intType)),
    memberOf: optional(fc.constantFrom(unionOf([parameterA, noneType], rules), intOrString)),
    within: optional(fc.constant(unionOf([parameterA, noneType], rules))),
    traits: traits$,
  })
  .map(({ traits, ...types }) => [...typeParts(types), ...traitParts(traits)]);

function typeParts(types: {
  readonly exactly?: Type | undefined;
  readonly memberOf?: Type | undefined;
  readonly within?: Type | undefined;
}): readonly ConditionPart[] {
  return (['exactly', 'memberOf', 'within'] as const).flatMap((kind) => {
    const type = types[kind];
    return type === undefined ? [] : [{ kind, type }];
  });
}

/** The condition met by meeting one of `each`, each built from its parts. */
function eitherOfParts(each: readonly (readonly ConditionPart[])[]): Condition {
  return eitherOf(
    each.map((parts) => conditionOf(parts, rules)),
    rules,
  );
}

/** `part` with `substitution` applied to the type or bound in it. */
function substitutedPart(part: ConditionPart, substitution: Substitution): ConditionPart {
  if (part.kind === 'trait') {
    return { kind: 'trait', bound: substituteConstraint(part.bound, substitution, rules) };
  }
  return 'type' in part ? { ...part, type: substitute(part.type, substitution, rules) } : part;
}

const alternativesOf = (parts: fc.Arbitrary<readonly ConditionPart[]>) =>
  fc.array(parts, { minLength: 1, maxLength: 3 });
const condition$: fc.Arbitrary<Condition> = alternativesOf(conjunctionParts$).map(eitherOfParts);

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
        const asked = conditionOf([{ kind: 'exactly', type: pattern }], rules);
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
          condition.alternatives.map((each) => conditionOfConjunction(each, rules)),
          rules,
        );
        expect(rebuilt.key).toBe(condition.key);
      }),
    );
  });

  it('substitutes a condition as the constructor builds its parts substituted', () => {
    fc.assert(
      fc.property(alternativesOf(openParts$), subject$, (each, argument) => {
        const substitution: Substitution = new Map([[keyOfA, argument]]);
        const substituted = substituteCondition(eitherOfParts(each), substitution, rules);
        const built = eitherOfParts(
          each.map((parts) => parts.map((part) => substitutedPart(part, substitution))),
        );
        expect(substituted.key).toBe(built.key);
      }),
    );
  });
});
