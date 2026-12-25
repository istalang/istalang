/** Queries run on a real database, any driver's, from ista code and in a transaction: what query.test.ista pins as text. */

import { describe, expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { created, programOf, startsOn } from '../library.test-kit.ts';

const program = programOf(`
from '/std/decimal' import Decimal
from '/std/runtime' import * as runtime
from '/std/time' import Time
from './expressions/expr' import expr, Expr
from './schema/annotations' import Column, PrimaryKey
from './schema/table' import Schema, tableOf
from './sql/creation' import createTables
from './running/externs' import execute
from './statements/insert' import insert
from './statements/query' import asc, desc, exists, Query, query
from './running/database' import db
from './sql/errors' import DbError
from './running/transactions' import Tx

struct Home { city: String, floors: Array<Int> }
struct User:
  @PrimaryKey
  id: Int
  @Column{"mail"}
  email: String
  age: Int?
  teamId: Int
  since: Time
  paid: Decimal
  isAdmin: Bool
  weight: Float
  home: Home
struct Order { @PrimaryKey id: Int, userId: Int, total: Int }
struct Item { @PrimaryKey id: Int, orderId: Int, price: Int }

const users = tableOf<User>()
const orders = tableOf<Order>()
const items = tableOf<Item>()
${created}
live async fn create() -> Result<Unit, DbError>:
  const tx = (await _created(Schema.of([users, orders, items])))?
  const user = fn(id: Int, email: String, age: Int?, teamId: Int): struct{
    id, email, age, teamId, since: Time{value: id}, paid: Decimal(id) + 1.10, isAdmin: id == 1, weight: 0.5, home: Home{city: email, floors: [id]}
  }
  _ = (await tx.run(insert(into: users, rows: [
    user(1, "ada@x", 36, 1), user(2, "bo@x", none, 1), user(3, "cy@y", 28, 2), user(4, "di@y", 36, 2)
  ])))?
  _ = (await tx.run(insert(into: orders, rows: [
    struct{id: 1, userId: 1, total: 5}, struct{id: 2, userId: 1, total: 50}, struct{id: 3, userId: 3, total: 50}
  ])))?
  _ = (await tx.run(insert(into: items, rows: [
    struct{id: 1, orderId: 1, price: 36}, struct{id: 2, orderId: 2, price: 7}, struct{id: 3, orderId: 3, price: 28}
  ])))?
  await tx.commit()

# --- from ista code

ista async fn _first() -> Result<Array<{ id: Int, email: String }>, DbError>:
  await db.all(query(
    pick: ["id", "email"]
    from: users
    where: expr { it.id == 3 or it.age > 30 }
    orderBy: expr { [desc(it.age), desc(it.id)] }
    limit: 20
  ))
live async fn first() -> Result<Array<{ id: Int, email: String }>, DbError>:
  await runtime.run(runtime.id()) _first()

ista async fn _ofTeam(team: Int?) -> Result<(Int, String?), DbError>:
  const chosen = query(from: users, where: expr { team == none or it.teamId == team }, orderBy: expr { [desc(it.id)] })
  const many = (await db.count(chosen))?
  const last = (await db.first(chosen))?
  Ok((many, last?.email))
live async fn ofTeam(team: Int?) -> Result<(Int, String?), DbError>: await runtime.run(runtime.id()) _ofTeam(team)

ista async fn _untaken() -> Result<Array<User>, DbError>: await db.all(query(from: users, limit: -1))
live async fn untaken() -> Result<Array<User>, DbError>: await runtime.run(runtime.id()) _untaken()

# --- each reading the row it names

live async fn _ids(asked: Query<{ id: Int }>) -> Result<Array<Int>, DbError>:
  const tx = (await Tx.open(db))?
  const rows = (await tx.all(query(from: asked, orderBy: expr { [asc(it.id)] })))?
  Ok(rows.map { it.id })

live async fn threeDeep() -> Result<Array<Int>, DbError>:
  # Users with an order holding an item priced at their own age.
  await _ids(query(
    pick: ["id"]
    from: users
    where: expr fn u: exists(query(
      from: orders
      where: expr fn o: o.userId == u.id and exists(query(
        from: items
        where: expr fn i: i.orderId == o.id and i.price == u.age
      ))
    ))
  ))

live async fn mapped(totals: Array<Int>) -> Result<Array<Int>, DbError>:
  # Users with an order of every total.
  await _ids(query(
    pick: ["id"]
    from: users
    where: expr fn u: {
      let every: Expr<Bool> | Bool = true
      for each in totals.map(fn total: exists(query(from: orders, where: expr fn o: o.userId == u.id and o.total == total))):
        every = every and each
      every
    }
  ))

const large = query(pick: ["userId"], from: orders, where: expr { it.total > 10 })
live async fn twice() -> Result<Array<Int>, DbError>:
  # Users with a large order whose team's number is one of such a user too.
  await _ids(query(pick: ["id"], from: users, where: expr { it.id in large and it.teamId in large }))

# --- what rows hold

live async fn whole() -> Result<User?, DbError>:
  const tx = (await Tx.open(db))?
  await tx.first(query(from: query(from: users), where: expr { it.email.startsWith("ada") }))

live async fn computed() -> Result<Array<{ next: Int?, odd: Int, label: String, isOld: Bool, since: Time }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    columns: expr { struct{next: it.age, odd: 2 * it.id - 1, label: "<" + it.email + ">", isOld: it.age > 30, since: it.since} }
    from: users
    orderBy: expr { [asc(it.age), asc(it.id)] }
    limit: 2
    offset: 1
  ))

live async fn overflowing() -> Result<Array<{ past: Float }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(columns: expr { struct{past: it.weight * 1e300 * 1e300} }, from: users))

live async fn distinct() -> Result<Array<{ age: Int?, team: Int }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    columns: expr { struct{age: it.age, team: it.teamId * 0} }
    from: users
    orderBy: expr { [desc(it.age)] }
    distinct: true
  ))
`);

const ok = (value: unknown) => ({ _type: 'Ok', value });

/** Declares the tests of queries on the database `made` gives. */
export function testQueries(name: string, made: () => Driver | Promise<Driver>): void {
  const start = startsOn(program, made);

  describe(`a query on ${name}`, () => {
    it('gives ista code its rows', async () => {
      expect(await start('first')).toEqual(
        ok([
          { id: 4, email: 'di@y' },
          { id: 1, email: 'ada@x' },
          { id: 3, email: 'cy@y' },
        ]),
      );
    });

    it('is counted, and gives its first row, whether its filter is there or absent', async () => {
      expect(await start('ofTeam', 1n)).toEqual(ok([2, 'bo@x']));
      expect(await start('ofTeam', null)).toEqual(ok([4, 'di@y']));
      expect(await start('ofTeam', 9n)).toEqual(ok([0, null]));
    });

    it('that no dialect says is an error at once', async () => {
      expect(await start('untaken')).toMatchObject({
        _type: 'Err',
        error: { _type: 'Unsupported' },
      });
    });

    it('reads the row it names, three queries deep', async () => {
      expect(await start('threeDeep')).toEqual(ok([1, 3]));
    });

    it('reads the row it names in one a function given to `map` makes', async () => {
      expect(await start('mapped', [5n, 50n])).toEqual(ok([1]));
      expect(await start('mapped', [50n])).toEqual(ok([1, 3]));
      expect(await start('mapped', [])).toEqual(ok([1, 2, 3, 4]));
    });

    it('reads the row it names in a constant used twice', async () => {
      expect(await start('twice')).toEqual(ok([1]));
    });

    it('gives a row whole, through another query', async () => {
      expect(await start('whole')).toEqual(
        ok({
          id: 1,
          email: 'ada@x',
          age: 36,
          teamId: 1,
          since: '1970-01-01T00:00:00.001Z',
          paid: '2.1',
          isAdmin: true,
          weight: 0.5,
          home: { city: 'ada@x', floors: [1] },
        }),
      );
    });

    it('gives what it computes, a page of it', async () => {
      expect(await start('computed')).toEqual(
        ok([
          { next: 28, odd: 5, label: '<cy@y>', isOld: false, since: '1970-01-01T00:00:00.003Z' },
          { next: 36, odd: 1, label: '<ada@x>', isOld: true, since: '1970-01-01T00:00:00.001Z' },
        ]),
      );
    });

    it('is refused where it gives a number past the largest', async () => {
      expect(await start('overflowing')).toMatchObject({
        _type: 'Err',
        error: { _type: 'Invalid' },
      });
    });

    it('gives each distinct row once, sorted', async () => {
      expect(await start('distinct')).toEqual(
        ok([
          { age: 36, team: 0 },
          { age: 28, team: 0 },
          { age: null, team: 0 },
        ]),
      );
    });
  });
}
