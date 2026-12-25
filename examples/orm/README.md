---
description: the ORM example — tables declared as structs, typed queries and inserts, and writes from durable code that happen once; how to use it, how its host is given, and what it promises and doesn't — read before using or changing examples/orm
owner: tech-lead
status: active
applies_to: examples/orm
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [examples, orm, sql, durable]
---

# orm

A typed ORM written in Istalang, over SQLite and Postgres, for durable workflows. `library/` is the package, linked as `/lib/orm`;
`shop/` is a small app using it. Every condition, table and statement is Istalang, and so are both dialects' SQL; `library/host/`
is the only TypeScript, a driver passing text and cells.

## Tables

A table is a struct, its rows' type, and annotations say the rest (`shop/schema.ista`):

```ista fragment
@Table{"customers"}
struct Customer:
  @PrimaryKey
  id: Int

  @Unique
  email: String

  since: Time

const customers = tableOf<Customer>().generated("id", "since")
const schema = Schema.of([customers, products, orders, orderLines])
```

- **Names** are the type's and the fields' in snake case, `customerId` being `customer_id`; `@Table` and `@Column` give others.
- **`generated`** names what the database fills: an `Int` key it counts, a `Time` of insertion. An insert leaves them out.
- **A column's type** follows its field's: `Bool`, `Int`, `Float`, `Decimal`, `String` and unions of texts, `Time`; every other
  type that has a JSON form is kept as JSON. `T?` may be null.
- **A table that can't be is a compile error** at its constant: no key, a reference to a table the schema lacks, a default that is
  no value of its field. Two tables may refer to each other as long as one of the two columns is optional.
- **Creating them:** `createTables(schema, dialect)` gives the statements, for tests. An empty database needs those of
  `librarySchema` too.

## Querying

```ista fragment
const recent = query(
  pick: ["id", "state"]                       # or columns: expr { struct{who: it.customerId} }; neither gives the whole row
  from: orders
  where: expr { it.state == "paid" and it.id > 100 }
  orderBy: expr { [desc(it.placedAt)] }
  limit: 20
)

ista async fn paid() -> Result<Array<{ id: Int, state: OrderState }>, DbError>: await db.all(recent)
```

A query is a value, which `all`, `first` and `count` of a `Database` or a `Tx` run. It can be a constant, be read `from` by another
query, or stand in a condition. A read is never retried: the database being away is an error at once.

- **Conditions are Ista's own operators** over the columns of `it`: `==`, `<`, `and`, `or`, `not`, `in`, a chain `18 < it.age < 65`,
  and `it.email.startsWith("a")`, `.contains("@")`. They mean what they mean in Ista: `it.age != 3` holds of no age, `it.age < 3`
  doesn't, `==` tells upper case from lower. A column no value can be `none` in isn't compared with `none`.
- **What meets no column runs in Ista,** so an optional filter reads as it should, and compares no column when absent:
  `where: expr { customer == none or it.customerId == customer }`.
- **`expr`** only lets `{ … }` stand where an argument is named. With two rows in sight, name them:
  `exists(query(from: orders, where: expr fn o: o.customerId == it.id))`.
- **`x in xs`** takes an array, or a query of one column.
- **Computed:** `+`, `-` and `*` over numbers, `+` over texts. No `/`: it gives a `Float` in Ista and a whole number in a database.
- **Sorting** by `asc` puts `none` first, `desc` last.

Where a database can't follow Ista:

- **A `Decimal` on SQLite** is text, so ordering or computing one is `DbError.Unsupported`; `==` and `in` work.
- **A column kept as JSON** is compared only with `none`, and never sorted by or made distinct.
- **An `Int` that a statement computes past 64 bits** is an error on Postgres and a rounded number on SQLite; a `Float` past the
  largest is an error on Postgres, and on SQLite one only where a row gives it: a condition there takes it as infinite.
- **Text is ordered by code point,** and by Ista in UTF-16, which puts an emoji before a character of U+E000 to U+FFFF.

## Writing

```ista fragment
extern db: Database        # given by the host; the library declares one for the app's database

ista async fn signUp(email: String) -> Result<Customer?, DbError>:
  await db.first(insert(into: customers, row: struct{email}))

ista async fn restock(esc names: Array<String>) -> Result<Unit, DbError>:
  await db.transaction {
    for name in names: (await it.run(insert(into: products, row: struct{name, price: 1, inStock: 10}, onConflict: Conflict.Replace(["name"]))))?
    Ok(())
  }
```

A statement is a value: nothing runs until a database or a transaction is given it. `run` gives how many rows it changed,
`all` and `first` the rows. `onConflict` says what becomes of a row already there: `Fail`, `Skip` or `Replace(on: […])`.

**Each write from durable code happens once,** whatever crashes when. Its transaction also inserts a key drawn before it began
into `_orm_done`, so a run after a crash finds the key and gives the saved result. For that:

- **It goes on trying while the database can't be reached,** logging a warning each time and waiting up to a minute between two. An
  error would hide that the write may have happened. A damaged or read-only file counts too, so watch for that warning. Race it in a `select` to stop waiting; it may still have happened.
- **A statement that fails fails its transaction,** even if the block ignores the error: a conflict you expect is
  `onConflict: Skip`.
- **The block may run more than once,** though what it writes lasts once: call nothing outside the database in it.
- **What it gives must have a JSON form,** and is kept in `_orm_done` until deleted.

Live code opens a transaction itself, `const tx = (await Tx.open(db))?`, and ends it by `commit()`; let go of, it is rolled back. It
has no key to try again with, so an error is an error: after `Uncertain`, it may have committed.

An `Err`, a panic, or a write no longer waited for (a `select` that chose another case) writes nothing, unless it had committed by
then, and gives its connection back.

## Errors

| `DbError` | What happened | From durable code |
| --- | --- | --- |
| `Constraint(kind, name)` | a row breaks a rule of its table | given at once |
| `Invalid(message)` | the database refused the statement, or a value no column keeps | given at once |
| `Unsupported(message)` | the dialect can't say it | given at once |
| `Shape(message)` | a row that is no value of its type | given at once |
| `Busy` | another transaction was in the way for too long | a write is tried again, a read gives it |
| `Unavailable(message)` | no connection, or one lost before the commit | a write is tried again, a read gives it |
| `Uncertain(message)` | the connection was lost during the commit | the write is tried again, and finds whether it happened |

## What is kept

A value reads back equal to what was given (`-0.0` as `0.0`). One a database would refuse or change is `DbError.Invalid` instead: an `Int` past 64 bits, a
float that is no number, a text holding U+0000 or half of a surrogate pair; on Postgres a time before its calendar, 4714 BC, too. A float inside JSON that is whole reads back as an
`Int`, as in all JSON.

## The host

`databaseExterns({ main: sqliteDriver(path) })` (`library/host/`) gives the library's externs, `main` being its `extern db`; any
other name is a database the program declares by an extern of its own.

- **SQLite:** a program makes one driver per file: writers of one process take turns in it. One waits 5 s (`timeout`) for a writer of
  another process, then gets `Busy`.
- **Under `ista run`,** a program's `hosts` list `/lib/orm/host/environment.ts`, which reads `DATABASE_URL`: `sqlite:shop.db`, a path from
  where it runs, `sqlite:///data/shop.db`, or `postgres://…`.
- **Postgres:** `postgresDriver('postgres://…')`, a pool of 10 connections (`connections`), each held for one transaction, so one
  opened inside another takes a second. A caller waits 10 s (`timeout`) for one, then gets `Unavailable`.
- **`Constraint`'s `name`** is the database's own: for a repeated email, `users_email_key` on Postgres and `users.email` on SQLite.

## The shop

`shop/main.ista` is a durable purchase: it prices what is wanted, waits for the payment, and writes the order once. With its tables
made, in `shop/`:

```sh
DATABASE_URL=sqlite:shop.db ista run --store saved
```

Stop it while it waits and run it again: it goes on where it was, and the order is there once.

## Testing

A test of what a database does is written once, over any driver (`*.test-kit.ts`), and runs on SQLite in the quick tier and on a
real Postgres in `*.nightly.test.ts`, which only a night's run takes: `ISTA_NIGHTLY=1 npx vitest run --project quick examples/orm`.
