/**
 * What a value of a meet or a difference holds (proposal 21, Rule 6; phases.md's kind-table row): a
 * value of `A & B` has both types, so the guarantees of either side, and a value of `A - P` has
 * `A`'s. Each fold over a type's kinds is asked of meetsTraitAt whose sides differ in what they guarantee,
 * in both orders of their parts, and the walk over what a value holds, which must-use, lifetimes
 * and the data kind read, reaches either side and what it holds (B141). A difference crosses as
 * JSON as its left side does.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { parameterTypesOf } from '../../check.test-kit.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { meetsTraitAt } from '../../resolution/conformance/witnesses/root-goals.ts';
import { heldType } from '../../rules/disposal/must-use.ts';
import { jsonTraits } from '../../surface/declared/json-form.ts';
import { ProgramChecker } from '../../wiring/program/program-checker.ts';
import { differenceOf, meetOf } from '../algebra/index.ts';
import { typeText } from '../text/type-text.ts';
import type { Type } from '../type/index.ts';
import { literalType } from '../type/literals.ts';
import { intType, noneType } from '../type/primitives.ts';
import { tupleType } from '../type/tuples.ts';
import { knownTraitsOf } from './conditions/known.ts';
import { wellKnownConstraint } from './constraints/index.ts';
import { isDisposable } from './derived/disposable.ts';
import { isSendable } from './derived/sendability.ts';

const program = stdProgramOf({
  'main.ista': [
    'trait Show:',
    '  fn show(self: Self) -> String',
    'fn show(self: Int) -> String: "int"',
    'fn sides<A, Z is Sendable, B, Y is Disposable>(a: A, z: Z, b: B, y: Y): ()',
    'shared struct Lease { n: Int }',
    'live fn dispose(self: Lease): ()',
    'live fn leased(lease: Lease): ()',
    'extern live struct Session',
    'fn held(session: Session, result: Result<Int, String>): ()',
    'type Chain = (Lease, Chain?)',
    'fn chained(chain: Chain): ()',
  ].join('\n'),
});
const checker = new ProgramChecker(program);
/** The types of the parameters of the function `name`. */
const parametersOf = (name: string) => parameterTypesOf(checker, program, name);
const [plain, sendable, kept, disposable] = parametersOf('sides') as [Type, Type, Type, Type];
const [lease] = parametersOf('leased') as [Type];
const [session, result] = parametersOf('held') as [Type, Type];
const [chain] = parametersOf('chained') as [Type];
const { typeRules: rules } = checker;

describe('a meet', () => {
  it('is sendable where either side is', () => {
    expect(isSendable(checker, sendable)).toBe(true);
    expect(isSendable(checker, meetOf(plain, sendable, rules))).toBe(true);
    expect(isSendable(checker, meetOf(sendable, plain, rules))).toBe(true);
  });

  it('is disposable where either side is', () => {
    expect(isDisposable(checker, disposable)).toBe(true);
    expect(isDisposable(checker, meetOf(kept, disposable, rules))).toBe(true);
    expect(isDisposable(checker, meetOf(disposable, kept, rules))).toBe(true);
  });

  it('reads a recursive part as itself, not unfolded: it meets nothing and is no handle', () => {
    const held = meetOf(kept, chain, rules);
    expect([chain.kind, held.kind]).toEqual(['recursive', 'meet']);
    expect(knownTraitsOf(checker, held)).toEqual([]);
    expect(isDisposable(checker, held)).toBe(false);
  });

  it('holds what either side holds: a disposable inside one is found', () => {
    const holding = tupleType([lease, intType]);
    const found = (type: Type) => {
      const held = heldType(checker, type, (part) => isDisposable(checker, part));
      return held && typeText(held);
    };
    expect(found(holding)).toBe('Lease');
    expect(found(meetOf(plain, holding, rules))).toBe('Lease');
  });

  it("holds either side itself: a side's own kind and must-use count (B141)", () => {
    expect(checker.valueKindsOf(session).map(typeText)).toEqual(['"live"']);
    expect(checker.valueKindsOf(meetOf(session, plain, rules)).map(typeText)).toEqual(['"live"']);
    expect(checker.valueKindsOf(meetOf(plain, session, rules)).map(typeText)).toEqual(['"live"']);
    const isResult = (part: Type) => part === result;
    expect(heldType(checker, meetOf(plain, result, rules), isResult)).toBe(result);
  });
});

describe('a difference', () => {
  it('holds what its left side holds', () => {
    expect(isSendable(checker, differenceOf(sendable, noneType, rules))).toBe(true);
    expect(isDisposable(checker, differenceOf(disposable, noneType, rules))).toBe(true);
  });

  it('crosses as JSON as its left side does, both ways', () => {
    const nonzero = differenceOf(intType, literalType(0n), rules);
    expect(checker.json.formOf(nonzero)).toEqual({ kind: 'difference', type: nonzero });
    for (const trait of Object.values(jsonTraits)) {
      expect(meetsTraitAt(searchSite(checker), nonzero, wellKnownConstraint(checker, trait))).toBe(
        true,
      );
    }
  });
});
