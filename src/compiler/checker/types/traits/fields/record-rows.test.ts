/**
 * The record row's contract across its consumers (§5.2, §8.1), frozen from the phase-2 baseline
 * (type-algebra `ce74b76a`): a concrete struct's lookups and key sets agree with its fields in every
 * exclusion, an open row's key domains include each other only by their exclusions, and the 5134
 * verdicts of a struct constraint on a part, a meet and a type parameter keep their wording.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../../compile.test-kit.ts';
import { checkedApart, parameterTypesOf } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { unionOf } from '../../algebra/index.ts';
import { universe } from '../../algebra/universe.test-kit.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { shapeText } from '../../text/condition-text.ts';
import { typeText } from '../../text/type-text.ts';
import { membersOf, type Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import { errorType, neverType } from '../../type/primitives.ts';
import { knownShapeOf } from '../conditions/known.ts';
import { isSimpleKindBound } from '../derived/data-kind.ts';
import { isKeyWithin } from './struct-keys.ts';

const world = universe();
const { checker, rules, types } = world;
const extraNames = ['x', 'y', 'v', 'n', 'put', 'absent'];

describe('an open mapped record', () => {
  it.each([
    ['S[K]', 'Int', 'String', 'struct { x: Int, z: Bool, [_]: String }'],
    [
      '(K, S[K])',
      '("x", Int)',
      'M<S>[keyof(S) - ("x" | "z")]',
      'struct { x: ("x", Int), z: Bool }',
    ],
  ])('projects named and remaining keys for %s', (value, named, remaining, constraint) => {
    const p = stdProgramOf({
      'main.ista': [
        `type M<S is struct> = { z: Bool, [K in keyof(S)]: ${value} }`,
        'fn probe<S is struct { x: Int, [_]: String }>(m: M<S>): ()',
      ].join('\n'),
    });
    const checked = checkedApart(p);
    const [m] = parameterTypesOf(checked, p, 'probe') as [Type];
    const keys = checked.typeRules.keysOf(m, []) ?? errorType;
    expect(
      membersOf(keys).map((key) => {
        const field = checked.typeRules.fieldType(m, key);
        return field && typeText(field);
      }),
    ).toEqual(['Bool', named, remaining]);
    const shape = knownShapeOf(checked, m);
    expect(shape && shapeText(shape, (bound) => isSimpleKindBound(checked, bound))).toBe(
      constraint,
    );
  });
});

describe('a concrete record row', () => {
  const records = types.filter(
    (each) => (each.kind === 'nominal' || each.kind === 'anonymous') && checker.fieldsOf(each),
  );

  it('looks every name up as its field, and none else', () => {
    expect(records.length).toBeGreaterThan(10);
    for (const record of records) {
      const fields = checker.fieldsOf(record) ?? [];
      for (const name of new Set([...fields.map((field) => field.name), ...extraNames])) {
        const found = rules.fieldType(record, literalType(name));
        const field = fields.find((each) => each.name === name);
        expect(
          found === undefined ? undefined : typeText(found),
          `${typeText(record)}.${name}`,
        ).toBe(field === undefined ? undefined : typeText(field.type));
      }
    }
  });

  it('keeps the keys no exclusion names, for no, each and every exclusion', () => {
    for (const record of records) {
      const names = [
        ...new Set([...(checker.fieldsOf(record) ?? []).map((f) => f.name), ...extraNames]),
      ];
      for (const without of [[], ...names.map((name) => [name]), names]) {
        const expected = unionOf(
          (checker.fieldsOf(record) ?? [])
            .filter((field) => !without.includes(field.name))
            .map((field) => literalType(field.name)),
          rules,
        );
        const keys = rules.keysOf(record, without) ?? errorType;
        expect(
          sameNormalForm(keys, expected),
          `keyof(${typeText(record)}) without ${without.join(',')}`,
        ).toBe(true);
      }
    }
  });

  it('has no key at all once every field is excluded', () => {
    const pixel = types.find((each) => typeText(each) === 'Pixel') as Type;
    expect(rules.keysOf(pixel, ['x', 'y'])).toEqual(neverType);
  });
});

describe('an open record row', () => {
  const program = stdProgramOf({ 'main.ista': 'fn shaped<S is struct { x: Int }>(s: S): ()' });
  const open = checkedApart(program);
  const [s] = parameterTypesOf(open, program, 'shaped') as [Type];
  const withouts = [[], ['x'], ['y'], ['x', 'y'], ['z', 'x'], ['x', 'y', 'z']];
  const domains = withouts.map((without) => open.typeRules.keysOf(s, without) ?? errorType);

  it('keeps its constraint names before the keys beyond them, minus the exclusions', () => {
    expect(domains.map(typeText)).toEqual([
      '"x" | keyof(S) - "x"',
      'keyof(S) - "x"',
      '"x" | keyof(S) - ("x" | "y")',
      'keyof(S) - ("x" | "y")',
      'keyof(S) - ("x" | "z")',
      'keyof(S) - ("x" | "y" | "z")',
    ]);
  });

  it('lies within another domain only where that one excludes no more', () => {
    // Row `i`, column `j`: whether domain `i` lies within domain `j` by `isKeyWithin`.
    const within = [
      [1, 0, 0, 0, 0, 0],
      [1, 1, 0, 0, 0, 0],
      [1, 0, 1, 0, 0, 0],
      [1, 1, 1, 1, 0, 0],
      [1, 1, 0, 0, 1, 0],
      [1, 1, 1, 1, 1, 1],
    ].map((row) => row.map(Boolean));
    expect(domains.map((low) => domains.map((high) => isKeyWithin(open, low, high)))).toEqual(
      within,
    );
  });
});

/** The first 5134 message the program `lines` reports, or none. */
function shortfall(...lines: readonly string[]): string | undefined {
  const program = stdProgramOf({ 'main.ista': [...lines, 'fn main() -> Int: 0'].join('\n') });
  return diagnosedAt(program, 'main.ista').diagnostics.find(
    (each) => each.code === checkerDiagnostics.unmetStructConstraint.code,
  )?.message;
}

describe('a struct constraint a row does not meet', () => {
  const needs = [
    'trait Show:',
    '  fn show(self: Self) -> String',
    'fn needOthers<T is struct { [_]: Int }>(t: T): ()',
    'fn needX<T is struct { x: Int }>(t: T): ()',
    'fn needY<T is struct { y: Int }>(t: T): ()',
  ];

  it.each([
    [
      'a concrete struct missing a named field',
      ['struct Z {}', 'fn f(z: Z): needX(z)'],
      "Z has no field 'x', so Z doesn't meet struct { x: Int } (§8.1).",
    ],
    [
      'a concrete struct whose other field is off',
      ['struct P { a: Int, b: String }', 'fn f(p: P): needOthers(p)'],
      "Field 'b: String' isn't Int, so P doesn't meet struct { [_]: Int } (§8.1).",
    ],
    [
      'a parameter lacking a field',
      ['fn f<S is struct { x: Int }>(s: S): needY(s)'],
      "S has no field 'y', so S doesn't meet struct { y: Int } (§8.1).",
    ],
    [
      'a parameter whose other fields are unconstrained',
      ['fn f<S is struct { x: Int }>(s: S): needOthers(s)'],
      "S's other fields aren't known to be Int, so S doesn't meet struct { [_]: Int } (§8.1).",
    ],
    [
      'a meet where only one part names the field',
      ['fn f<S is struct { x: Int }, T is struct { y: Int }>(s: S & T): needX(s)'],
      "S & T has no field 'x' every part names, so S & T doesn't meet struct { x: Int } (§8.1).",
    ],
    [
      'a meet whose parts leave the other fields open',
      ['fn f<S is struct { x: Int }, T is struct { y: Int }>(s: S & T): needOthers(s)'],
      "S & T's other fields aren't known to be Int, so S & T doesn't meet struct { [_]: Int } (§8.1).",
    ],
    [
      'a type with no struct bound',
      ['fn f<S>(s: S): needX(s)'],
      "S is no struct type, so S doesn't meet struct { x: Int } (§8.1).",
    ],
  ])('says it of %s', (_, lines, message) => {
    expect(shortfall(...needs, ...lines)).toBe(message);
  });

  it('is met through a named field a part fixes, or an others entry that implies it', () => {
    expect(
      shortfall(
        ...needs,
        'fn a<S is struct { x: Int }>(s: S): needX(s)',
        'fn b<S is struct { x: Int, [_]: Int }>(s: S): needOthers(s)',
      ),
    ).toBeUndefined();
  });
});
