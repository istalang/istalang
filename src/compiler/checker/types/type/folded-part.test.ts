/**
 * What a value of a meet or a difference holds (proposal 21, Rule 6; phases.md's kind-table row):
 * a value of `A & B` has both types, so the guarantees of either side, and a value of `A - P` has
 * `A`'s. Each fold over a type's kinds is asked of meets whose sides differ in what they guarantee,
 * in both orders of their parts. A difference's JSON form waits for phase 5 (phases.md).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/index.ts';
import { ProgramChecker } from '../../wiring/program/program-checker.ts';
import { differenceOf, meetOf } from '../algebra/index.ts';
import { isDisposable } from '../traits/disposable.ts';
import { isSendable } from '../traits/sendability.ts';
import type { Type } from './index.ts';
import { noneType } from './primitives.ts';

const program = stdProgramOf({
  'main.ista': [
    'trait Show:',
    '  fn show(self: Self) -> String',
    'fn show(self: Int) -> String: "int"',
    'fn sides<A, Z is Sendable, B, Y is Disposable>(a: A, z: Z, b: B, y: Y): ()',
  ].join('\n'),
});
const checker = new ProgramChecker(program);
const sides = program.modules
  .get(idOf('main.ista'))
  ?.tree.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'sides',
  );
const [plain, sendable, kept, disposable] = checker
  .parametersOf(sides as FunctionDeclaration)
  .map((parameter) => parameter.type) as [Type, Type, Type, Type];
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
});

describe('a difference', () => {
  it('holds what its left side holds', () => {
    expect(isSendable(checker, differenceOf(sendable, noneType, rules))).toBe(true);
    expect(isDisposable(checker, differenceOf(disposable, noneType, rules))).toBe(true);
  });
});
