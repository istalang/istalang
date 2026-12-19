/**
 * Function types ending in a pack (§8.1): substituting a tuple for the pack flattens it into
 * parameters by value, and matching a pack against a function type takes the parameters past the
 * declared ones as their tuple.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { handMadeSpan } from '../../../syntax/tree/tree.test-kit.ts';
import { matchFunctionParts, pairedParts } from '../fitting/fit/paired-parts.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { substitute } from '../parts/substitution.ts';
import { simpleMark } from './functions/code-marks.ts';
import { sendableSend } from './functions/function-qualifiers.ts';
import { functionType } from './functions/function-types.ts';
import { byReference, plainValue } from './functions/passing.ts';
import type { FunctionType, Type } from './index.ts';
import { boolType, intType, stringType, unitType } from './primitives.ts';
import { tupleType } from './tuples.ts';
import { noProgramRules } from './type-rules.test-kit.ts';

const span = handMadeSpan(0);

/** A pack type parameter, `...A`. */
const packDeclaration: TypeBinder = {
  kind: 'TypeBinder',
  span,
  variance: undefined,
  isPack: true,
  name: { kind: 'Identifier', span, text: 'A' },
  condition: undefined,
  defaultType: undefined,
  isImplicit: false,
};
const pack = { kind: 'parameter', declaration: packDeclaration } as const;

/** `fn(...fixed, ...A) -> Unit`. */
function packed(fixed: readonly Type[]): FunctionType {
  return functionType({
    send: sendableSend,
    mark: simpleMark,
    parameters: fixed.map((type) => ({ type, passing: plainValue })),
    pack,
    result: unitType,
  });
}

/** `fn(...parameters) -> Unit`, every parameter by value. */
function plain(parameters: readonly Type[]): FunctionType {
  return functionType({ ...packed(parameters), pack: undefined });
}

const lists = fc.array(fc.constantFrom(intType, stringType, boolType, unitType), { maxLength: 4 });

describe('a function type ending in a pack', () => {
  it('flattens the tuple substituted for it into parameters', () => {
    fc.assert(
      fc.property(lists, lists, (fixed, elements) => {
        const substituted = substitute(
          packed(fixed),
          new Map([[packDeclaration, tupleType(elements)]]),
          noProgramRules,
        );
        expect(sameNormalForm(substituted, plain([...fixed, ...elements]))).toBe(true);
      }),
    );
  });

  it('takes the parameters past its fixed ones as their tuple', () => {
    fc.assert(
      fc.property(lists, lists, (fixed, rest) => {
        const found: Type[] = [];
        const parts = (declared: Type, given: Type) => {
          if (declared === pack) {
            found.push(given);
            return true;
          }
          return sameNormalForm(declared, given);
        };
        expect(
          matchFunctionParts(
            packed(fixed),
            plain([...fixed, ...rest]),
            ({ first, second }) => parts(first, second),
            'bindPack',
          ),
        ).toBe('aligned');
        expect(found).toEqual([tupleType(rest)]);
      }),
    );
  });

  it('exposes the role and order of fixed function positions, including qualifiers', () => {
    const base = packed([intType]);
    const first = functionType({ ...base, parameters: [{ type: intType, passing: byReference }] });
    const fixed = pairedParts(first, first);
    expect(fixed?.map(({ role, variance }) => [role, variance.kind])).toEqual([
      ['reference', 'same'],
      ['pack', 'contravariant'],
      ['result', 'covariant'],
      ['mark', 'covariant'],
      ['send', 'covariant'],
    ]);
    const order: string[] = [];
    expect(
      matchFunctionParts(
        first,
        first,
        ({ role }) => {
          order.push(role);
          return true;
        },
        'bindPack',
      ),
    ).toBe('aligned');
    expect(order).toEqual(['mark', 'send', 'reference', 'pack', 'result']);
    expect(pairedParts(packed([]), plain([intType]))).toBeUndefined();
  });

  it('is no plain function type, nor one with more fixed parameters', () => {
    expect(sameNormalForm(packed([]), plain([]))).toBe(false);
    expect(sameNormalForm(packed([]), packed([intType]))).toBe(false);
    expect(sameNormalForm(packed([intType]), packed([intType]))).toBe(true);
  });
});
