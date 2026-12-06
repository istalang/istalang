/**
 * Enumerating finite values checks the matrix independently; explicit witness and signature
 * examples also keep the user-visible spelling and the incremental dependency order stable.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { analyze, type CaseShape, reachingPast } from './exhaustiveness.ts';
import { preparedRows } from './prepared-rows.ts';
import {
  anyShape,
  guardShape,
  nothingShape,
  type Shape,
  type WitnessShape,
} from './shape-forms.ts';
import {
  type ConstructorKey,
  type ConstructorOf,
  lengthKey,
  type NamedKey,
  type Signature,
  sameConstructorKey,
} from './shape-keys.ts';

/**
 * Small types whose values can be listed: `Bool`, enums of such types, tuples of them, arrays of
 * `Bool`, and `Int`, which has no finite signature; its values are the literals cases use, plus one
 * no case names. An array's values are every array of each length below the one past which the
 * analysis takes arrays as one constructor, and every such long array's items it can see.
 */
type TestType =
  | { readonly kind: 'bool' }
  | { readonly kind: 'int' }
  | { readonly kind: 'enum'; readonly variants: readonly (readonly TestType[])[] }
  | { readonly kind: 'tuple'; readonly elements: readonly TestType[] }
  | { readonly kind: 'array' };

const bool: TestType = { kind: 'bool' };

const literals = ['0', '1', '2'];
const unnamedLiteral = 'other';

const signature: Signature<TestType> = (type) => {
  switch (type.kind) {
    case 'bool':
      return [
        { key: 'true', arguments: [] },
        { key: 'false', arguments: [] },
      ];
    case 'int':
      return;
    case 'enum':
      return type.variants.map(
        (fields, index): ConstructorOf<TestType> => ({
          key: `v${index}`,
          arguments: fields,
        }),
      );
    case 'tuple':
      return [{ key: 'tuple', arguments: type.elements }];
    case 'array':
      return { items: bool };
    default:
      return type;
  }
};

const typeArbitrary: fc.Arbitrary<TestType> = fc.letrec<{ type: TestType }>((tie) => ({
  type: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constant({ kind: 'bool' } as const),
    fc.constant({ kind: 'int' } as const),
    fc.record({
      kind: fc.constant('enum' as const),
      variants: fc.array(fc.array(tie('type'), { maxLength: 2 }), { minLength: 1, maxLength: 3 }),
    }),
    fc.record({
      kind: fc.constant('tuple' as const),
      elements: fc.array(tie('type'), { minLength: 1, maxLength: 2 }),
    }),
    fc.constant({ kind: 'array' } as const),
  ),
})).type;

/** Every value of `type`, as a shape with no `any` in it, arrays from `longer` items on as one. */
function valuesOf(type: TestType, longer: number): readonly WitnessShape[] {
  const signed = signature(type);
  if (signed === undefined) {
    return [...literals, unnamedLiteral].map((key) => constructedValue(key, []));
  }
  const constructors: readonly ConstructorOf<TestType, ConstructorKey>[] =
    'items' in signed
      ? [
          ...Array.from({ length: longer }, (_, length) => ({
            key: lengthKey(length),
            arguments: Array.from({ length }, () => signed.items),
          })),
          {
            key: lengthKey(longer, true),
            arguments: Array.from({ length: longer }, () => signed.items),
          },
        ]
      : signed;
  return constructors.flatMap(({ key, arguments: argumentTypes }) =>
    combinations(argumentTypes.map((each) => valuesOf(each, longer))).map((values) =>
      constructedValue(key, values),
    ),
  );
}

function combinations(
  lists: readonly (readonly WitnessShape[])[],
): readonly (readonly WitnessShape[])[] {
  return lists.reduce<readonly (readonly WitnessShape[])[]>(
    (done, list) => done.flatMap((prefix) => list.map((value) => [...prefix, value])),
    [[]],
  );
}

function constructedValue(key: ConstructorKey, values: readonly WitnessShape[]): WitnessShape {
  return { kind: 'constructor', key, arguments: values };
}

function constructed(key: NamedKey, values: readonly Shape[]): Shape {
  return { kind: 'constructor', key, arguments: values };
}

/** A random pattern for a value of `type`: anything, a constructor, an array, or alternatives. */
function patternOf(type: TestType): fc.Arbitrary<Shape> {
  const built = builtPatternOf(type);
  const alternatives = fc
    .array(built, { minLength: 2, maxLength: 3 })
    .map((each): Shape => ({ kind: 'or', alternatives: each }));
  return fc.oneof(
    { weight: 1, arbitrary: fc.constant(anyShape) },
    { weight: 1, arbitrary: fc.constant(guardShape) },
    { weight: 3, arbitrary: built },
    { weight: 1, arbitrary: alternatives },
  );
}

/** A random pattern naming how a value of `type` is built: a literal, a constructor or an array. */
function builtPatternOf(type: TestType): fc.Arbitrary<Shape> {
  const signed = signature(type);
  if (signed === undefined) {
    return fc.constantFrom(...literals).map((key) => constructed(key, []));
  }
  if ('items' in signed) {
    return arrayPatterns();
  }
  return fc
    .constantFrom(...signed)
    .chain(({ key, arguments: argumentTypes }) =>
      fc.tuple(...argumentTypes.map(patternOf)).map((values) => constructed(key, values)),
    );
}

/** A random array pattern over `Bool` items. */
function arrayPatterns(): fc.Arbitrary<Shape> {
  const items = fc.array(patternOf(bool), { maxLength: 2 });
  return fc.record({
    kind: fc.constant('array' as const),
    prefix: items,
    suffix: items,
    hasRest: fc.boolean(),
  });
}

/**
 * Whether `pattern` matches `value`, each guard in it passing as `guards` says: a value may reach
 * a case where its guards pass, and the case surely takes it where it matches with none passing.
 * An array value of `longer` items or more holds its first items, then its last ones, so an array
 * pattern reads its prefix from its start and its suffix from its end (exhaustiveness.ts).
 */
function matches(pattern: Shape | WitnessShape, value: WitnessShape, guards = false): boolean {
  switch (pattern.kind) {
    case 'any':
      return true;
    case 'other':
      return (
        value.kind === 'other' ||
        (value.kind === 'constructor' &&
          !pattern.listed.some((key) => sameConstructorKey(key, value.key)))
      );
    case 'or':
      return pattern.alternatives.some((alternative) => matches(alternative, value, guards));
    case 'array':
      return matchesArray(pattern, value, guards);
    case 'guard':
      return guards;
    case 'constructor':
      return (
        value.kind === 'constructor' &&
        sameConstructorKey(value.key, pattern.key) &&
        allMatch(pattern.arguments, value.arguments, guards)
      );
    default: {
      const unhandled: never = pattern;
      return unhandled;
    }
  }
}

function matchesArray(
  pattern: Extract<Shape, { kind: 'array' }>,
  value: WitnessShape,
  guards: boolean,
): boolean {
  if (value.kind !== 'constructor') {
    return false;
  }
  const items = value.arguments;
  const fixed = pattern.prefix.length + pattern.suffix.length;
  const fits = sameConstructorKey(value.key, lengthKey(items.length))
    ? items.length === fixed || (pattern.hasRest && items.length >= fixed)
    : pattern.hasRest;
  return (
    fits &&
    allMatch(pattern.prefix, items.slice(0, pattern.prefix.length), guards) &&
    allMatch(pattern.suffix, items.slice(items.length - pattern.suffix.length), guards)
  );
}

function allMatch(
  patterns: readonly (Shape | WitnessShape)[],
  values: readonly WitnessShape[],
  guards: boolean,
): boolean {
  return patterns.every((pattern, index) => {
    const value = values[index];
    return value !== undefined && matches(pattern, value, guards);
  });
}

const caseArbitrary = typeArbitrary.chain((type) =>
  fc.tuple(
    fc.constant(type),
    fc.array(fc.record({ shape: patternOf(type), guarded: fc.boolean() }), { maxLength: 5 }),
  ),
);

describe('analyze', () => {
  it("reads each type's constructors once per analysis, in the order reachability meets them", () => {
    const pair: TestType = { kind: 'tuple', elements: [bool, bool] };
    const yes = constructed('true', []);
    const no = constructed('false', []);
    const cases = [constructed('tuple', [anyShape, yes]), constructed('tuple', [yes, yes])].map(
      (shape) => ({ shape, guarded: false }),
    );
    const reads: string[] = [];
    const result = analyze<TestType>(
      (type) => {
        reads.push(type.kind);
        return signature(type);
      },
      pair,
      cases,
      () => nothingShape,
    );
    expect(result).toEqual({
      unreachable: [1],
      ruledOut: [],
      missing: [constructed('tuple', [no, no])],
    });
    expect(reads).toEqual(['tuple', 'bool']);
  });

  it('keeps constructors supplied by the outside space when choosing a witness', () => {
    const pair: TestType = { kind: 'tuple', elements: [bool, bool] };
    const yes = constructed('true', []);
    const no = constructed('false', []);
    const outside = constructed('tuple', [no, nothingShape]);
    expect(analyze(signature, pair, [], () => outside).missing).toEqual([
      constructed('tuple', [yes, anyShape]),
    ]);
    expect(analyze(signature, pair, [], () => nothingShape).missing).toEqual([anyShape]);
  });

  it('rejects a guard in the supplied outside space, including inside a product', () => {
    const pair: TestType = { kind: 'tuple', elements: [bool, bool] };
    expect(() =>
      analyze(signature, pair, [], () => constructed('tuple', [anyShape, guardShape])),
    ).toThrow();
  });

  it('reports the cases no value reaches, as enumerating every value finds them', () => {
    fc.assert(
      fc.property(caseArbitrary, ([type, cases]) => {
        const values = valuesOf(type, preparedRows(cases.map(({ shape }) => shape)).longer);
        const reached = (index: number, { shape }: CaseShape) =>
          values.some(
            (value) =>
              matches(shape, value, true) &&
              !cases
                .slice(0, index)
                .some((before) => !before.guarded && matches(before.shape, value)),
          );
        const expected = cases.flatMap((each, index) => (reached(index, each) ? [] : [index]));
        expect(analyze(signature, type, cases, () => nothingShape).unreachable).toEqual(expected);
      }),
    );
  });

  it('says of each probe whether a value of it reaches past the cases, as enumerating finds', () => {
    fc.assert(
      fc.property(caseArbitrary, ([type, cases]) => {
        const probes = cases.map(({ shape }) => shape);
        const values = valuesOf(type, preparedRows(probes).longer);
        const reaches = (probe: Shape) =>
          values.some(
            (value) =>
              matches(probe, value, true) &&
              !cases.some((each) => !each.guarded && matches(each.shape, value)),
          );
        expect(reachingPast(signature, type, cases, probes)).toEqual(probes.map(reaches));
      }),
    );
  });

  it('finds missing values exactly when some value matches no unguarded case', () => {
    fc.assert(
      fc.property(caseArbitrary, ([type, cases]) => {
        const covering = cases.filter(({ guarded }) => !guarded);
        const { longer } = preparedRows(cases.map(({ shape }) => shape));
        const unmatched = valuesOf(type, longer).filter(
          (value) => !covering.some(({ shape }) => matches(shape, value)),
        );
        const { missing } = analyze(signature, type, cases, () => nothingShape);
        expect(missing.length > 0).toBe(unmatched.length > 0);
        for (const witness of missing) {
          expect(unmatched.some((value) => matches(witness, value))).toBe(true);
        }
      }),
    );
  });

  it('names an unlisted variant rather than anything when an enum is incomplete', () => {
    const color: TestType = { kind: 'enum', variants: [[], [], []] };
    const cases = [{ shape: constructed('v0', []), guarded: false }];
    expect(analyze(signature, color, cases, () => nothingShape).missing).toEqual([
      constructed('v1', []),
    ]);
  });

  it('takes literals of a type without a finite signature as never covering it, missing another', () => {
    const int: TestType = { kind: 'int' };
    const cases = literals.map((key) => ({ shape: constructed(key, []), guarded: false }));
    expect(analyze(signature, int, cases, () => nothingShape).missing).toEqual([
      { kind: 'other', listed: literals },
    ]);
  });
});
