/**
 * What a value of a meet or a difference holds (proposal 21, Rule 6; phases.md's kind-table row):
 * a value of `A & B` has both types, so the guarantees of either side, and a value of `A - P` has
 * `A`'s. Each fold over a type's kinds is asked of meets whose sides differ in what they guarantee,
 * in both orders of their parts, and the walk over what a value holds, which must-use, lifetimes and
 * the data kind read, reaches what either side holds. A difference's JSON form waits for phase 5
 * (phases.md).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/index.ts';
import { ProgramChecker } from '../../wiring/program/program-checker.ts';
import { differenceOf, meetOf } from '../algebra/index.ts';
import { heldType } from '../properties/held.ts';
import { typeText } from '../text/type-text.ts';
import type { Type } from '../type/index.ts';
import { intType, noneType, tupleType } from '../type/primitives.ts';
import { isDisposable } from './disposable.ts';
import { isSendable } from './sendability.ts';

const program = stdProgramOf({
  'main.ista': [
    'trait Show:',
    '  fn show(self: Self) -> String',
    'fn show(self: Int) -> String: "int"',
    'fn sides<A, Z is Sendable, B, Y is Disposable>(a: A, z: Z, b: B, y: Y): ()',
    'shared struct Lease { n: Int }',
    'live fn dispose(self: Lease): ()',
    'live fn leased(lease: Lease): ()',
  ].join('\n'),
});
const checker = new ProgramChecker(program);
/** The types of the parameters of the function `name`. */
const parametersOf = (name: string) =>
  checker
    .parametersOf(
      program.modules
        .get(idOf('main.ista'))
        ?.tree.root.items.find(
          (item): item is FunctionDeclaration =>
            item.kind === 'FunctionDeclaration' && item.name.text === name,
        ) as FunctionDeclaration,
    )
    .map((parameter) => parameter.type);
const [plain, sendable, kept, disposable] = parametersOf('sides') as [Type, Type, Type, Type];
const [lease] = parametersOf('leased') as [Type];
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

  it('holds what either side holds: a disposable inside one is found', () => {
    const holding = tupleType([lease, intType]);
    const found = (type: Type) => {
      const held = heldType(checker, type, (part) => isDisposable(checker, part));
      return held && typeText(held);
    };
    expect(found(holding)).toBe('Lease');
    expect(found(meetOf(plain, holding, rules))).toBe('Lease');
  });
});

describe('a difference', () => {
  it('holds what its left side holds', () => {
    expect(isSendable(checker, differenceOf(sendable, noneType, rules))).toBe(true);
    expect(isDisposable(checker, differenceOf(disposable, noneType, rules))).toBe(true);
  });
});
