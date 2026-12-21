/**
 * The laws of a value's fields, items and keys over the algebra's universe (proposal 21, Rule 6):
 * a field of a meet is the meet of its parts' fields; a difference keeping its form has its left
 * side's fields, items and keys; and a key is one exactly where the field it names has a type.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { checkedApart, parameterTypesOf } from '../../../check.test-kit.ts';
import { differenceOf, isTestable, meetOf, meetOfAll, unionOf } from '../../algebra/index.ts';
import { laidOutElementsOf } from '../../algebra/layout.ts';
import { universe } from '../../algebra/universe.test-kit.ts';
import { typeKeys } from '../../identity/type-keys/index.ts';
import { typeText } from '../../text/type-text.ts';
import { membersOf, type Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import { errorType, intType, stringType } from '../../type/primitives.ts';
import { tupleType } from '../../type/tuples.ts';
import { isKeyWithin, withoutKeys } from './struct-keys.ts';

const { rules, types } = universe();
const type = fc.constantFrom(...types);
const testable = fc.constantFrom(...types.filter(isTestable));
const name = fc.constantFrom('x', 'y', 'v', 'n', 'put');

/** `type`'s identity, or `-` for none. */
const keyOf = (each: Type | undefined) => (each === undefined ? '-' : typeKeys.typeKey(each));
const fieldOf = (of: Type, field: string) => rules.fieldType(of, literalType(field));
const itemsOf = (of: Type) => laidOutElementsOf(of, rules)?.map(keyOf);

describe("a value's fields through its parts", () => {
  it("retains each open owner's exclusions when a meet contributes two key domains", () => {
    const program = stdProgramOf({
      'main.ista': 'fn both<S: { x: Int }, T: { y: String }>(s: S, t: T, v: S & T): ()',
    });
    const checker = checkedApart(program);
    const [left, right, both] = parameterTypesOf(checker, program, 'both') as [Type, Type, Type];
    const remaining = (owner: Type) =>
      withoutKeys(checker.typeRules, checker.typeRules.keysOf(owner) ?? errorType, ['x', 'y']);
    const domain = remaining(both);
    expect(membersOf(domain).map(keyOf)).toEqual(
      [left, right].map((owner) => keyOf(remaining(owner))),
    );
    expect(isKeyWithin(checker, remaining(left), domain)).toBe(true);
    expect(isKeyWithin(checker, remaining(right), domain)).toBe(true);
    expect(isKeyWithin(checker, remaining(left), remaining(right))).toBe(false);
  });

  it("are a meet's parts' fields, met", () => {
    fc.assert(
      fc.property(type, type, name, (a, b, field) => {
        const met = meetOf(a, b, rules);
        fc.pre(met.kind === 'meet');
        const found = [fieldOf(a, field), fieldOf(b, field)].filter((each) => each !== undefined);
        const expected = found.length === 0 ? undefined : meetOfAll(found, rules);
        expect(keyOf(fieldOf(met, field)), typeText(met)).toBe(keyOf(expected));
      }),
      { numRuns: 300 },
    );
  });

  it("are a difference's left side's, where it keeps its form", () => {
    fc.assert(
      fc.property(type, testable, name, (a, p, field) => {
        const left = differenceOf(a, p, rules);
        fc.pre(left.kind === 'difference');
        const shown = typeText(left);
        expect(keyOf(fieldOf(left, field)), shown).toBe(keyOf(fieldOf(a, field)));
        expect(keyOf(rules.keysOf(left)), shown).toBe(keyOf(rules.keysOf(a)));
        expect(itemsOf(left), shown).toEqual(itemsOf(a));
      }),
      { numRuns: 300 },
    );
  });

  it('read a difference that reduces as what it reduces to (the control)', () => {
    const pair = tupleType([intType, intType]);
    const a = unionOf([pair, stringType], rules);
    expect(itemsOf(a)).toBeUndefined();
    expect(itemsOf(differenceOf(a, stringType, rules))).toEqual([keyOf(intType), keyOf(intType)]);
  });

  it('name a key exactly where the field it names has a type', () => {
    fc.assert(
      fc.property(type, name, (of, field) => {
        const keys = rules.keysOf(of);
        const isKey = keys !== undefined && rules.isKeyOf(literalType(field), of);
        expect(isKey, typeText(of)).toBe(fieldOf(of, field) !== undefined);
      }),
      { numRuns: 300 },
    );
  });
});
