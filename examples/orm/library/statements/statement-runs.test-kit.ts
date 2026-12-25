/**
 * Joins, groups, nested rows, updates and deletes run on a real database, any driver's: that each reads the
 * row it names, which their pinned SQL (join.test.ista and the others) can't show by itself.
 */

import { describe, expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { created, programOf, startsOn } from '../library.test-kit.ts';

const program = programOf(`
from '/std/decimal' import Decimal
from '/std/runtime' import * as runtime
from '/std/time' import Time
from './expressions/aggregates' import average, count, greatest, least, sum
from './expressions/expr' import expr
from './expressions/raw' import sql
from './schema/annotations' import Column, PrimaryKey
from './schema/table' import generated, Schema, tableOf
from './sql/creation' import createTables
from './sql/errors' import DbError
from './running/database' import db
from './running/done' import librarySchema
from './running/externs' import execute
from './running/forget-done' import forgetDone
from './running/transactions' import Tx
from './statements/insert' import insert
from './statements/join' import join, leftJoin
from './statements/nested' import many, one, oneOf
from './statements/query' import asc, desc, exists, query
from './statements/update' import delete, update

struct User:
  @PrimaryKey
  id: Int
  @Column{"mail"}
  email: String
  age: Int?
  teamId: Int
  visits: Int
struct Order { @PrimaryKey id: Int, userId: Int, total: Int, weight: Float, at: Time }
struct Count { @PrimaryKey id: Int, seen: Int, note: String?, sure: Bool }

const users = tableOf<User>().generated("id")
const orders = tableOf<Order>()
const counts = tableOf<Count>()
${created}
live async fn create() -> Result<Unit, DbError>:
  const tx = (await _created(Schema.of([users, orders, counts]), librarySchema))?
  _ = (await tx.run(insert(into: users, rows: [
    struct{email: "ada", age: 36, teamId: 1, visits: 1}, struct{email: "bo", age: none, teamId: 1, visits: 2}
    struct{email: "cy", age: 28, teamId: 2, visits: 3}
  ])))?
  const order = fn(id: Int, userId: Int, total: Int): struct{id, userId, total, weight: 0.5, at: Time{value: id}}
  _ = (await tx.run(insert(into: orders, rows: [order(1, 1, 5), order(2, 1, 50), order(3, 3, 7), order(4, 3, 7)])))?
  await tx.commit()

const paid = join(
  users
  orders
  on: expr fn(u, o): u.id == o.userId
  columns: expr fn(u, o): struct{who: u.email, team: u.teamId, user: u.id, total: o.total, large: o.total > 5, always: sql\`1 = 1\`.typed<Bool>()}
)

# --- joins

live async fn teammates() -> Result<Array<{ a: String, b: String }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(from: join(
    users
    users
    on: expr fn(a, b): a.teamId == b.teamId and a.id < b.id
    columns: expr fn(a, b): struct{a: a.email, b: b.email}
  )))

live async fn unpaid() -> Result<Array<{ who: String, total: Int?, always: Bool? }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    from: leftJoin(
      users
      paid
      on: expr fn(u, p): u.id == p.user and p.large
      columns: expr fn(u, p): struct{who: u.email, total: p.total, always: p.always}
    )
    orderBy: expr { [asc(it.who), asc(it.total)] }
  ))

# Pairs of orders of one user, by one constant join given twice.
live async fn pairs() -> Result<Array<{ who: String, a: Int, b: Int }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    from: join(paid, paid, on: expr fn(a, b): a.user == b.user and a.total < b.total, columns: expr fn(a, b): struct{who: a.who, a: a.total, b: b.total})
  ))

# Users in whose own team someone paid the most they themselves did, by a join of joins inside.
live async fn correlated() -> Result<Array<String>, DbError>:
  const tx = (await Tx.open(db))?
  const rows = (await tx.all(query(
    pick: ["email"]
    from: users
    where: expr fn outside: exists(query(
      from: join(
        users
        join(paid, paid, on: expr fn(a, b): a.user == b.user and a.total <= b.total, columns: expr fn(a, b): struct{user: a.user, team: b.team, total: b.total})
        on: expr fn(u, p): u.id == p.user
        columns: expr fn(u, p): struct{team: p.team, total: p.total, user: u.id}
      )
      where: expr { it.team == outside.teamId and it.total > 10 and it.user != outside.id }
    ))
    orderBy: expr { [asc(it.id)] }
  )))?
  Ok(rows.map { it.email })

# --- groups

live async fn spent() -> Result<Array<{ who: String, n: Int, all: Int, mean: Float, most: Int, least: Int }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    from: paid
    groupBy: expr { struct{who: it.who} }
    having: expr fn(by, p): sum(p.total) > 5
    columns: expr fn(by, p): struct{who: by.who, n: count(), all: sum(p.total), mean: average(p.total), most: greatest(p.total), least: least(p.total)}
    orderBy: expr fn(by, p): [desc(sum(p.total))]
  ))

live async fn aged() -> Result<Array<{ old: Bool, n: Int, known: Int, mean: Float?, weight: Float }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    from: leftJoin(users, orders, on: expr fn(u, o): u.id == o.userId, columns: expr fn(u, o): struct{age: u.age, weight: sql\`coalesce(\${o.weight}, 0)\`.typed<Float>()})
    groupBy: expr { struct{old: it.age > 30} }
    columns: expr fn(by, u): struct{old: by.old, n: count(), known: count(u.age), mean: average(u.age), weight: sum(u.weight)}
    orderBy: expr fn(by, u): [asc(by.old)]
  ))

live async fn grouped(least: Int) -> Result<Array<{ n: Int }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(from: users, where: expr { it.id > least }, groupBy: expr { struct{} }, columns: expr fn(by, u): struct{n: count()}))

# --- nested rows

type Ordered = { who: String, orders: Array<{ id: Int, at: Time }>, last: { id: Int, total: Int }?, top: Int? }
live async fn nested() -> Result<Array<Ordered>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    from: users
    columns: expr fn u: struct{
      who: u.email
      orders: many(query(pick: ["id", "at"], from: orders, where: expr { it.userId == u.id }, orderBy: expr { [desc(it.id)] }))
      last: one(query(pick: ["id", "total"], from: orders, where: expr { it.userId == u.id }, orderBy: expr { [desc(it.at)] }))
      top: oneOf(query(pick: ["total"], from: orders, where: expr { it.userId == u.id }, orderBy: expr { [desc(it.total)] }))
    }
    orderBy: expr { [asc(it.id)] }
  ))

# Read two queries out, from inside a nested row of a nested row.
live async fn deeper() -> Result<Array<{ teammates: Array<{ who: String, shared: Array<{ id: Int }> }> }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    from: users
    where: expr { it.id == 2 }
    columns: expr fn u: struct{teammates: many(query(
      from: users
      where: expr { it.teamId == u.teamId }
      orderBy: expr { [asc(it.id)] }
      columns: expr fn m: struct{who: m.email, shared: many(query(pick: ["id"], from: orders, where: expr { it.userId == m.id and m.teamId == u.teamId }, orderBy: expr { [asc(it.id)] }))}
    ))}
  ))

# A group's computed key, read by a query inside what the group gives, and inside its \`having\`.
live async fn byKey() -> Result<Array<{ next: Int, members: Array<{ email: String }> }>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(
    from: users
    groupBy: expr { struct{next: it.teamId + 1} }
    having: expr fn(by, u): exists(query(from: orders, where: expr { it.userId == by.next }))
    columns: expr fn(by, u): struct{next: by.next, members: many(query(pick: ["email"], from: users, where: expr { it.teamId + 1 == by.next }, orderBy: expr { [asc(it.id)] }))}
  ))

# --- writes

live async fn changed(clear: Bool) -> Result<Array<Count>, DbError>:
  const tx = (await Tx.open(db))?
  _ = (await tx.run(insert(into: counts, rows: [struct{id: 1, seen: 1, note: "a", sure: false}, struct{id: 2, seen: 5, note: "b", sure: false}])))?
  await tx.all(update(
    counts
    set: expr {
      it.seen += 1
      it.seen += 1
      it.sure = it.seen > 5
      if clear: it.note = none
    }
    where: expr { it.id >= 1 }
  ))

live async fn deleted() -> Result<(Array<Int>, Int), DbError>:
  const tx = (await Tx.open(db))?
  const gone = (await tx.all(delete(from: orders, where: expr fn o: o.total in query(pick: ["total"], from: orders, where: expr { it.id == 3 }))))?
  const rest = (await tx.run(delete(from: orders, where: expr { true })))?
  let ids = gone.map { it.id }
  ids.sort()
  Ok((ids, rest))

ista async fn _changedOnce() -> Result<Int, DbError>:
  _ = (await db.run(insert(into: counts, row: struct{id: 9, seen: 0, note: none, sure: true})))?
  await db.run(update(counts, set: expr { it.seen += 1 }, where: expr { it.id == 9 }))
live async fn changedOnce() -> Result<Int, DbError>: await runtime.run(runtime.id()) _changedOnce()

ista async fn _forgotten(before: Time) -> Result<Int, DbError>: await forgetDone(db, before)
live async fn forgotten(before: Time) -> Result<Int, DbError>: await runtime.run(runtime.id()) _forgotten(before)
`);

const ok = (value: unknown) => ({ _type: 'Ok', value });
const at = (milliseconds: number) => new Date(milliseconds).toISOString();

/** Declares the tests of every statement but plain queries and inserts, on the database `made` gives. */
export function testStatements(name: string, made: () => Driver | Promise<Driver>): void {
  const start = startsOn(program, made);

  describe(`a join on ${name}`, () => {
    it('joins a table to itself', async () => {
      expect(await start('teammates')).toEqual(ok([{ a: 'ada', b: 'bo' }]));
    });

    it('gives none for what an unmatched join computes', async () => {
      expect(await start('unpaid')).toEqual(
        ok([
          { who: 'ada', total: 50, always: true },
          { who: 'bo', total: null, always: null },
          { who: 'cy', total: 7, always: true },
          { who: 'cy', total: 7, always: true },
        ]),
      );
    });

    it('reads each of two sides that are one constant', async () => {
      expect(await start('pairs')).toEqual(ok([{ who: 'ada', a: 5, b: 50 }]));
    });

    it('of joins, in a query, reads the row outside', async () => {
      expect(await start('correlated')).toEqual(ok(['bo']));
    });
  });

  describe(`a grouped query on ${name}`, () => {
    it('computes each aggregate of a group, those `having` keeps', async () => {
      expect(await start('spent')).toEqual(
        ok([
          { who: 'ada', n: 2, all: 55, mean: 27.5, most: 50, least: 5 },
          { who: 'cy', n: 2, all: 14, mean: 7, most: 7, least: 7 },
        ]),
      );
    });

    it('groups an unknown with what is false, and leaves none out of an aggregate', async () => {
      expect(await start('aged')).toEqual(
        ok([
          { old: false, n: 3, known: 2, mean: 28, weight: 1 },
          { old: true, n: 2, known: 2, mean: 36, weight: 1 },
        ]),
      );
    });

    it('of every row is one group, and of no row none', async () => {
      expect(await start('grouped', 0n)).toEqual(ok([{ n: 3 }]));
      expect(await start('grouped', 9n)).toEqual(ok([]));
    });
  });

  it(`gives nested rows on ${name}, in their order`, async () => {
    expect(await start('nested')).toEqual(
      ok([
        {
          who: 'ada',
          orders: [
            { id: 2, at: at(2) },
            { id: 1, at: at(1) },
          ],
          last: { id: 2, total: 50 },
          top: 50,
        },
        { who: 'bo', orders: [], last: null, top: null },
        {
          who: 'cy',
          orders: [
            { id: 4, at: at(4) },
            { id: 3, at: at(3) },
          ],
          last: { id: 4, total: 7 },
          top: 7,
        },
      ]),
    );
  });

  it(`reads rows outside from nested rows of nested rows on ${name}`, async () => {
    expect(await start('deeper')).toEqual(
      ok([
        {
          teammates: [
            { who: 'ada', shared: [{ id: 1 }, { id: 2 }] },
            { who: 'bo', shared: [] },
          ],
        },
      ]),
    );
  });

  it(`reads a group's computed key from queries inside it on ${name}`, async () => {
    expect(await start('byKey')).toEqual(ok([{ next: 3, members: [{ email: 'cy' }] }]));
  });

  describe(`a write on ${name}`, () => {
    it('updates by what it wrote above, and in an if', async () => {
      const seen = [
        { id: 1, seen: 3, sure: false },
        { id: 2, seen: 7, sure: true },
      ];
      expect(await start('changed', true)).toEqual(ok(seen.map((row) => ({ ...row, note: null }))));
      expect(await start('changed', false)).toEqual(
        ok(seen.map((row, index) => ({ ...row, note: ['a', 'b'][index] }))),
      );
    });

    it('deletes the rows it says, and all', async () => {
      expect(await start('deleted')).toEqual(ok([[3, 4], 2]));
    });

    it('updates once from ista code, whose key is forgotten when said', async () => {
      expect(await start('changedOnce')).toEqual(ok(1));
      expect(await start('forgotten', at(0))).toEqual(ok(0));
      // The two writes above, the one that forgot nothing, and its own, this being after any time.
      expect(await start('forgotten', at(8.64e15))).toEqual(ok(4));
    });
  });
}
