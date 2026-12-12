/**
 * Widening (proposal 21, Rule 11): a literal type to its base and a sendable function type to the
 * plain one, at each part as its variance allows, as far as the value's origin reaches.
 */

import { describe, expect, it } from 'vitest';
import { differenceOf, optionalOf, unionOf } from '../algebra/index.ts';
import { fittingApart } from '../fitting/fit/fit.test-kit.ts';
import { typeText } from '../text/type-text.ts';
import { simpleKind } from '../type/functions/code-kinds.ts';
import { sendableSend } from '../type/functions/function-qualifiers.ts';
import { functionType } from '../type/functions/function-types.ts';
import { byReference, type Passing, plainValue } from '../type/functions/passing.ts';
import type { Type } from '../type/index.ts';
import { literalType } from '../type/literals.ts';
import { intType } from '../type/primitives.ts';
import { tupleType } from '../type/tuples.ts';
import { type WideningOrigin, widened } from './widening.ts';

const rules = fittingApart;
const tag = unionOf([literalType('a'), literalType('b')], rules);

/** A sendable function taking a value of `parameter`, passed as `passing`, giving `result`. */
function sendableFn(parameter: Type, result: Type, passing: Passing = plainValue): Type {
  return functionType({
    send: sendableSend,
    mark: simpleKind,
    parameters: [{ type: parameter, passing }],
    result,
  });
}

function widenedText(type: Type, origin: WideningOrigin): string {
  return typeText(widened(type, origin, rules));
}

describe('widened', () => {
  it('widens a literal type to its base, the whole and at a covariant part', () => {
    expect(widenedText(literalType('a'), 'kept')).toBe('String');
    expect(widenedText(tupleType([literalType('a'), intType]), 'kept')).toBe('(String, Int)');
  });

  it('makes a function plain, its result widened and its parameter never (B128)', () => {
    const fn = sendableFn(literalType('a'), literalType('b'));
    expect(widenedText(fn, 'kept')).toBe('fn("a") -> String');
    expect(widenedText(fn, 'built')).toBe('fn("a") -> String');
  });

  it('keeps a tag in a value kept as it is, and widens it in a joined one', () => {
    expect(widened(tag, 'kept', rules)).toBe(tag);
    expect(widenedText(tag, 'joined')).toBe('String');
    const optionalTag = optionalOf(literalType('a'), rules);
    expect(widened(optionalTag, 'kept', rules)).toBe(optionalTag);
    expect(widenedText(optionalTag, 'joined')).toBe('String?');
  });

  it('keeps an expected type’s literal types, making only its functions plain', () => {
    expect(widened(literalType('a'), 'expected', rules)).toEqual(literalType('a'));
    expect(widenedText(sendableFn(intType, literalType('b')), 'expected')).toBe('fn(Int) -> "b"');
  });

  it('widens an invariant part only in a value built from literals', () => {
    const takesRef = sendableFn(literalType('a'), intType, byReference);
    expect(widenedText(takesRef, 'joined')).toBe('fn(&"a") -> Int');
    expect(widenedText(takesRef, 'built')).toBe('fn(&String) -> Int');
  });

  it("widens a difference's left side, keeping what it takes out", () => {
    const zeros = differenceOf(
      tupleType([intType, intType]),
      tupleType([literalType(0n), literalType(0n)]),
      rules,
    );
    expect(widenedText(zeros, 'kept')).toBe('(Int, Int) - (0, 0)');
    const tagged = differenceOf(
      tupleType([literalType('a'), intType]),
      tupleType([literalType('a'), literalType(0n)]),
      rules,
    );
    expect(widenedText(tagged, 'kept')).toBe('(String, Int) - ("a", 0)');
  });

  it('leaves a type with nothing to widen as it is spelled', () => {
    const pair = tupleType([intType, intType]);
    expect(widened(pair, 'built', rules)).toBe(pair);
  });
});
