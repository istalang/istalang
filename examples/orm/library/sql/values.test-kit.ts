/**
 * What a column keeps (design.md §4): every type's values read back from a real database, any driver's, as
 * they were given, and those no database keeps are refused.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodeJson, encodeJson } from '../../../../src/definition/formats/codec.ts';
import type { Driver } from '../host/driver.ts';
import { created, programOf, startsOn } from '../library.test-kit.ts';

export const program = programOf(`
from '/std/decimal' import Decimal
from '/std/json' import Json
from '/std/time' import Time
from './schema/annotations' import DefaultValue, PrimaryKey, References, target
from './schema/table' import generated, Schema, tableOf
from './sql/creation' import createTables
from './running/externs' import execute
from './sql/dialects' import Dialect
from './sql/rendering' import rendered, Statement
from './sql/fragments' import sqlText
from './expressions/expr' import expr
from './statements/insert' import Conflict, insert
from './statements/nested' import many, one
from './statements/query' import query
from './statements/writes' import writeOf
from './running/database' import db
from './sql/errors' import DbError
from './running/transactions' import Tx

enum Mood { Fine, Off(why: String, since: Time) }
struct Home { city: String, floors: Array<Int>, spans: Array<Float>, note: String? }
struct Row:
  @PrimaryKey
  id: Int
  flag: Bool
  count: Int
  ratio: Float
  price: Decimal
  name: String
  state: "draft" | "live"
  at: Time
  mood: Mood
  home: Home
  any: Json
  maybeFlag: Bool?
  maybeCount: Int?
  maybeRatio: Float?
  maybePrice: Decimal?
  maybeName: String?
  maybeAt: Time?
  maybeHome: Home?

const rows = tableOf<Row>().generated("id")
type New = Omit<Row, "id">

struct Defaulted:
  @PrimaryKey
  id: Int

  @DefaultValue{fn(): true}
  flag: Bool

  @DefaultValue{fn(): -9_223_372_036_854_775_808}
  count: Int

  @DefaultValue{fn(): -1e300}
  ratio: Float

  @DefaultValue{fn(): -0.10 as Decimal}
  price: Decimal

  @DefaultValue{fn(): "it's \\\\n \\"quoted\\" ?1"}
  name: String

  @DefaultValue{fn(): Time{value: -1}}
  at: Time

  @DefaultValue{fn(): Home{city: "'", floors: [1], spans: [0.5, 1e300], note: none}}
  home: Home

const defaulted = tableOf<Defaulted>()

struct User:
  @PrimaryKey
  id: Int

  @References{fn(): target<Team, "id">()}
  teamId: Int

  @References{fn(): target<User, "id">()}
  bossId: Int?

struct Team:
  @PrimaryKey
  id: Int

  @References{fn(): target<User, "id">()}
  ownerId: Int?

const users = tableOf<User>()
const teams = tableOf<Team>()
${created}
live async fn create() -> Result<Unit, DbError>:
  const tx = (await _created(Schema.of([rows, defaulted, users, teams])))?
  await tx.commit()

live async fn defaults() -> Result<Array<Defaulted>, DbError>:
  const tx = (await Tx.open(db))?
  const onlyId = sqlText("insert into defaulted (id) values (1)")
  await tx.all(writeOf<Defaulted>(defaulted.info, onlyId))

live async fn inACircle(owner: Int) -> Result<Unit, DbError>:
  const tx = (await Tx.open(db))?
  (await tx.run(insert(into: teams, row: struct{id: 1, ownerId: none})))?
  (await tx.run(insert(into: users, row: struct{id: 1, teamId: 1, bossId: none})))?
  (await tx.run(insert(into: users, row: struct{id: 2, teamId: 1, bossId: 1})))?
  const owned = struct{id: 1, ownerId: owner}
  (await tx.run(insert(into: teams, row: owned, onConflict: Conflict.Replace(["id"]))))?
  Ok(())

live async fn kept(row: New) -> Result<Row?, DbError>:
  const tx = (await Tx.open(db))?
  await tx.first(insert(into: rows, row: row))

live async fn nested(row: New) -> Result<{ one: Row?, many: Array<Row>, again: Array<{ inner: Array<Row> }> }?, DbError>:
  const tx = (await Tx.open(db))?
  _ = (await tx.run(insert(into: rows, rows: [row])))?
  const same = query(from: rows)
  const twice = many(query(columns: expr { struct{inner: many(same)} }, from: rows))
  await tx.first(query(columns: expr { struct{one: one(same), many: many(same), again: twice} }, from: rows))

live async fn keptFloat(kind: String, row: New) -> Result<Row?, DbError>:
  const zero = 0.0
  const ratio = if kind == "NaN": zero / zero elif kind == "Infinity": 1.0 / zero else: -1.0 / zero
  const tx = (await Tx.open(db))?
  await tx.first(insert(into: rows, row: struct{...row, ratio}))

live async fn text(row: New, dialect: Dialect) -> Result<String, DbError>:
  const Statement{text} = rendered(insert(into: rows, row: row).sql, dialect)?
  Ok(text)
`);

/** Strings that would do something were they ever read as SQL, or as another type. */
const hostile = [
  "'; drop table row; --",
  '"',
  "''",
  '\\',
  '?1',
  '$1',
  '%_',
  'null',
  '\\u0000',
  '\n\r\t',
  '🙂é\u200d',
  '',
  ' 1 ',
  '1e3',
];
// `fc.string` with no unit draws no half of a pair; U+0000 is refused, below.
const strings = fc.oneof(
  fc.constantFrom(...hostile),
  fc.string({ unit: 'binary' }).filter((text) => !text.includes('\u0000')),
);
const ints = fc.oneof(
  fc.constantFrom(2n ** 63n - 1n, -(2n ** 63n), 0n, 2n ** 53n + 1n),
  fc.bigInt(-(2n ** 63n), 2n ** 63n - 1n),
);
// -0 is 0 to a database, and equal to it.
const floats = fc.double({ noNaN: true, noDefaultInfinity: true }).map((each) => each + 0);
const decimals = fc
  .tuple(fc.bigInt(-(10n ** 40n), 10n ** 40n), fc.integer({ min: 0, max: 30 }))
  .map(([units, scale]) => decimalText(units, scale));
/** The earliest and the latest time there is. */
export const firstTime = -8.64e15;
const lastTime = 8.64e15;
const timesSince = (earliest: number) =>
  fc
    .date({ noInvalidDate: true, min: new Date(earliest), max: new Date(lastTime) })
    .map((date) => date.toISOString());
const homes = fc.record({
  city: strings,
  floors: fc.array(ints, { maxLength: 3 }),
  // A database that keeps JSON as its own type rewrites each number's text; a typed float reads back all the same.
  spans: fc.array(floats, { maxLength: 3 }),
  note: fc.option(strings),
});
/** Rows whose times are no earlier than `earliest`. */
export const rowsSince = (earliest: number) => {
  const times = timesSince(earliest);
  return fc.record({
    flag: fc.boolean(),
    count: ints,
    ratio: floats,
    price: decimals,
    name: strings,
    state: fc.constantFrom('draft', 'live'),
    at: times,
    mood: fc.oneof(
      fc.constant({ _type: 'Fine' }),
      fc.record({ _type: fc.constant('Off'), why: strings, since: times }),
    ),
    home: homes,
    any: fc.oneof(
      fc.constantFrom(null, true, false),
      ints,
      strings,
      fc.array(strings, { maxLength: 3 }),
      fc.dictionary(strings, fc.oneof(strings, ints, fc.constant(null)), {
        maxKeys: 3,
        noNullPrototype: true,
      }),
    ),
    maybeFlag: fc.option(fc.boolean()),
    maybeCount: fc.option(ints),
    maybeRatio: fc.option(floats),
    maybePrice: fc.option(decimals),
    maybeName: fc.option(strings),
    maybeAt: fc.option(times),
    maybeHome: fc.option(homes),
  });
};
export type Row = ReturnType<typeof rowsSince> extends fc.Arbitrary<infer Drawn> ? Drawn : never;

const zerosAtEnd = /0+$/u;

/** `units` at `scale` as a Decimal writes itself: no zeros at the end, and no `-0`. */
function decimalText(units: bigint, scale: number): string {
  const digits = String(units < 0n ? -units : units).padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale).replace(zerosAtEnd, '');
  return `${units < 0n ? '-' : ''}${whole}${fraction === '' ? '' : `.${fraction}`}`;
}

export const plain: Row = {
  flag: true,
  count: 1n,
  ratio: 1.5,
  price: '2.5',
  name: 'a',
  state: 'draft',
  at: '2026-01-01T00:00:00.000Z',
  mood: { _type: 'Fine' },
  home: { city: 'b', floors: [], spans: [], note: null },
  any: null,
  maybeFlag: null,
  maybeCount: null,
  maybeRatio: null,
  maybePrice: null,
  maybeName: null,
  maybeAt: null,
  maybeHome: null,
};

/** A database whose values are tested. */
interface ValuesOf {
  readonly name: string;
  readonly made: () => Driver | Promise<Driver>;
  /** The earliest time it keeps, in milliseconds. */
  readonly earliest: number;
}

/** Declares the tests of the values kept by the database `made` gives. */
export function testValues({ name, made, earliest }: ValuesOf): void {
  const start = startsOn(program, made);

  describe(`a row inserted on ${name}`, () => {
    it('reads back equal, whatever its values', async () => {
      await fc.assert(
        fc.asyncProperty(rowsSince(earliest), async (row) => {
          const given = (await start('kept', row)) as { value: { id: unknown } };
          const { id, ...rest } = given.value;
          expect(rest).toEqual(decodeJson(encodeJson(row)));
        }),
      );
    });

    it('reads back equal as a nested row, alone, in a list and deeper', async () => {
      await fc.assert(
        fc.asyncProperty(rowsSince(earliest), async (row) => {
          const { value } = (await start('nested', row)) as {
            readonly value: {
              readonly one: { readonly id: unknown };
              readonly many: readonly unknown[];
              readonly again: readonly unknown[];
            };
          };
          const { id, ...rest } = value.one;
          expect(rest).toEqual(decodeJson(encodeJson(row)));
          expect(value.many).toEqual([value.one]);
          expect(value.again).toEqual([{ inner: [value.one] }]);
        }),
      );
    });

    it.each([
      { of: 'an Int past 64 bits', row: { ...plain, count: 2n ** 63n } },
      { of: 'an Int below them', row: { ...plain, maybeCount: -(2n ** 63n) - 1n } },
      { of: 'U+0000', row: { ...plain, name: 'a\u0000b' } },
      { of: 'a lone surrogate', row: { ...plain, maybeName: 'a\ud800b' } },
      { of: 'U+0000 inside JSON', row: { ...plain, home: { ...plain.home, city: '\u0000' } } },
      { of: "a lone surrogate in a JSON object's key", row: { ...plain, any: { '\udfff': 1n } } },
    ])('is refused for $of', async ({ row }) => {
      expect(await start('kept', row)).toMatchObject({ _type: 'Err', error: { _type: 'Invalid' } });
    });

    it.each(['NaN', 'Infinity', '-Infinity'])('is refused for %s', async (kind) => {
      expect(await start('keptFloat', kind, plain)).toMatchObject({
        _type: 'Err',
        error: { _type: 'Invalid' },
      });
    });
  });

  describe(`a table on ${name}`, () => {
    it('gives a row added without its columns the default of every type', async () => {
      expect(await start('defaults')).toEqual({
        _type: 'Ok',
        value: [
          {
            id: 1,
            flag: true,
            count: -(2n ** 63n),
            ratio: decodeJson('-1e300'),
            price: '-0.1',
            name: 'it\'s \\n "quoted" ?1',
            at: '1969-12-31T23:59:59.999Z',
            home: { city: "'", floors: [1], spans: decodeJson('[0.5,1e300]'), note: null },
          },
        ],
      });
    });

    it('refers to another referring to it, and to itself, each reference held', async () => {
      expect(await start('inACircle', 2n)).toEqual({ _type: 'Ok', value: null });
      expect(await start('inACircle', 9n)).toMatchObject({
        _type: 'Err',
        error: { _type: 'Constraint', kind: 'foreignKey' },
      });
    });
  });
}
