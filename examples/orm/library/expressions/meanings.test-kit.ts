/**
 * Queries run on a real database, any driver's. What a condition means is Ista's (design.md §4), so it
 * is held to Ista itself: for rows, conditions and orders drawn at random, the database keeps the rows,
 * and sorts them, as the same condition and order computed in Ista do.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { startsOn } from '../library.test-kit.ts';
import { program } from './meanings-program.test-kit.ts';

/** The kinds of columns there are, and values of each, few, so that rows meet conditions often. */
const kinds = {
  count: [0n, 1n, -1n, 2n ** 63n - 1n],
  ratio: [0, 0.5, -1.5, 1e300],
  // As text, "10" comes before "9".
  price: ['0', '9', '10', '-1.5'],
  // `%` and `_` mean themselves, and case counts. None is of U+E000 to U+FFFF, which Ista, by UTF-16, puts after an
  // emoji, and a database, by code point, before.
  name: ['', 'a', 'A', 'ab', 'a%', '%', '_', 'é', '🙂'],
  at: ['1969-12-31T23:59:59.999Z', '1970-01-01T00:00:00.000Z', '2026-01-01T00:00:00.001Z'],
} as const;
type Kind = keyof typeof kinds;

const kindNames = Object.keys(kinds) as Kind[];
const drawn = (kind: Kind) => fc.constantFrom<unknown>(...kinds[kind]);
const maybe = (kind: Kind) => `maybe${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
const fieldOf = (kind: Kind) => fc.constantFrom(kind, maybe(kind));

const items = fc
  .array(
    fc.record({
      flag: fc.boolean(),
      maybeFlag: fc.option(fc.boolean()),
      note: fc.option(fc.constant([1n])),
      ...Object.fromEntries(
        kindNames.flatMap((kind) => [
          [kind, drawn(kind)],
          [maybe(kind), fc.option(drawn(kind))],
        ]),
      ),
    }),
    { maxLength: 8 },
  )
  .map((rows) => rows.map((row, index) => ({ ...row, id: BigInt(index + 1) })));

const variant = <Fields extends Record<string, fc.Arbitrary<unknown>>>(
  _type: string,
  fields: Fields,
) => fc.record({ _type: fc.constant(_type), ...fields });

/** Conditions and orders over the kinds, ordering those of `ordered` alone. */
function asked(ordered: readonly Kind[]) {
  const equalities = ['==', '!='];
  const operatorsOf = (kind: Kind) =>
    fc.constantFrom(...equalities, ...(ordered.includes(kind) ? ['<', '<=', '>', '>='] : []));
  const ofKind = fc.constantFrom(...kindNames).chain((kind) => {
    const named = { kind: fc.constant(kind) };
    return fc.oneof(
      variant('Compares', {
        ...named,
        left: fieldOf(kind),
        operator: operatorsOf(kind),
        right: fieldOf(kind),
      }),
      variant('Meets', {
        ...named,
        field: fieldOf(kind),
        operator: operatorsOf(kind),
        value: drawn(kind),
        isFirst: fc.boolean(),
      }),
      variant('Meets', {
        ...named,
        field: fc.constant(maybe(kind)),
        operator: fc.constantFrom(...equalities),
        value: fc.constant(null),
        isFirst: fc.constant(false),
      }),
      variant('Among', {
        ...named,
        field: fieldOf(kind),
        values: fc.array(fc.option(drawn(kind)), { maxLength: 3 }),
      }),
      variant('AmongRows', { ...named, field: fieldOf(kind), rows: fieldOf(kind) }),
    );
  });
  const { condition } = fc.letrec((tie) => ({
    condition: fc.oneof(
      { depthSize: 'small', withCrossShrink: true },
      { weight: 6, arbitrary: ofKind },
      { weight: 1, arbitrary: variant('Flag', {}) },
      { weight: 1, arbitrary: variant('Flags', {}) },
      { weight: 1, arbitrary: variant('Unnoted', {}) },
      { weight: 1, arbitrary: variant('MaybeFlag', { value: fc.option(fc.boolean()) }) },
      { weight: 1, arbitrary: variant('Constant', { value: fc.boolean() }) },
      { weight: 1, arbitrary: variant('Begins', { text: drawn('name') }) },
      { weight: 1, arbitrary: variant('Holds', { text: drawn('name') }) },
      {
        weight: 1,
        arbitrary: variant('Within', { field: fieldOf('name'), isStart: fc.boolean() }),
      },
      {
        weight: 1,
        arbitrary: variant('FlagAmong', {
          field: fc.constantFrom('flag', 'maybeFlag'),
          values: fc.array(fc.option(fc.boolean()), { maxLength: 3 }),
        }),
      },
      {
        weight: 1,
        // Small factors: a `Float` past its range is Infinity in Ista and an error in Postgres.
        arbitrary: variant('Scaled', {
          factor: fc.constantFrom(0, 0.5, -1.5),
          bound: drawn('ratio'),
        }),
      },
      {
        weight: 1,
        arbitrary: variant('Suffixed', { suffix: drawn('name'), text: drawn('name') }),
      },
      { weight: 2, arbitrary: variant('Not', { condition: tie('condition') }) },
      { weight: 3, arbitrary: variant('Is', { condition: tie('condition'), value: fc.boolean() }) },
      { weight: 3, arbitrary: variant('And', { left: tie('condition'), right: tie('condition') }) },
      { weight: 3, arbitrary: variant('Or', { left: tie('condition'), right: tie('condition') }) },
    ),
  }));
  const by = fc
    .constantFrom(...ordered)
    .chain((kind) =>
      fc.record({ kind: fc.constant(kind), field: fieldOf(kind), isDescending: fc.boolean() }),
    );
  return fc.array(fc.record({ condition, by: fc.array(by, { maxLength: 2 }) }), {
    minLength: 1,
    maxLength: 6,
    size: 'max',
  });
}

/** A database whose conditions are tested. */
interface MeaningsOf {
  readonly name: string;
  readonly made: () => Driver | Promise<Driver>;
  /** Whether it orders decimals: SQLite keeps them as text. */
  readonly ordersDecimals: boolean;
}

/** What a run of `found` gives. */
interface Found {
  readonly asked: readonly unknown[];
  readonly computed: readonly unknown[];
  readonly count: unknown;
  readonly first: unknown;
  readonly read: readonly unknown[];
  readonly held: readonly unknown[];
}

/** Declares the tests of conditions on the database `made` gives. */
export function testMeanings({ name, made, ordersDecimals }: MeaningsOf): void {
  const start = startsOn(program, made);

  describe(`a condition on ${name}`, () => {
    it('gives the rows Ista keeps by the same condition, in the order Ista puts them', async () => {
      const ordered = kindNames.filter((kind) => ordersDecimals || kind !== 'price');
      await fc.assert(
        fc.asyncProperty(items, asked(ordered), async (rows, all) => {
          const { value } = (await start('found', rows, all)) as { value: readonly Found[] };
          for (const { asked: given, computed, count, first, read, held } of value) {
            expect(read).toEqual(held);
            expect(given).toEqual(computed);
            expect(count).toBe(computed.length);
            expect(first).toBe(computed[0] ?? null);
          }
        }),
        { numRuns: 250 },
      );
    });
  });
}
