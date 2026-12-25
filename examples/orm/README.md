---
description: the ORM example — tables declared as structs, typed queries, joins and writes, writes from durable code that happen once, and migrations; how to use it, how its host is given, and what it promises and doesn't — read before using or changing examples/orm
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

## Starting

A new package beside `library/` links it by its folder, and lists a program for the app and one for its migrations (`package.ista`):

```ista fragment
from '/std/package' import Package, Program, Source

const package = Package:
  name: "github.com/you/app"
  version: "0.1.0"
  ista: "^0.1"
  license: "UNLICENSED"
  links:
    "/lib/orm": Source.Path(dir: "../library")
  programs:
    "main": Program:
      main: "/pkg/main"
      hosts: ["/lib/orm/host/environment.ts"]
    "migrate": Program:
      main: "/pkg/migrate"
      hosts: ["/lib/orm/host/environment.ts", "/lib/orm/host/files.ts"]
```

1. `ista vendor`, once and whenever `links` change: it writes `package-lock.ista`.
2. The schema (`schema.ista`, "Tables" below), `migrate.ista` as the shop's, and `migrations/all.ista` with
   `const migrations: Array<Migration> = []`. Each program listed needs its module, so write a `main.ista` too, however short.
3. `ista run migrate -- generate`, then `apply` ("Migrations" below).

What each module gives, under `/lib/orm/`:

| Module | Names |
| --- | --- |
| `schema/table` | `tableOf`, `Schema` |
| `schema/annotations` | `Table`, `Column`, `PrimaryKey`, `Unique`, `References`, `target`, `Indexes`, `Index`, `DefaultValue` |
| `expressions/expr`, `expressions/aggregates`, `expressions/raw` | `expr`; `count`, `sum`, `average`, `greatest`, `least`; `sql` |
| `statements/query`, `statements/join`, `statements/nested` | `query`, `exists`, `asc`, `desc`; `join`, `leftJoin`; `one`, `many`, `oneOf` |
| `statements/insert`, `statements/update` | `insert`, `Conflict`; `update` and `delete` |
| `running/database`, `running/transactions`, `running/forget-done` | `db`, the app's `Database`; `Tx`; `forgetDone` |
| `sql/errors` | `DbError` |
| `migrations/migrate`, `migrations/applied` | `migrate`; `requireMigrated` |
| `migrations/operations` | `Migration`, `Op`, which a generated migration imports itself |
| `sql/creation`, `running/done` | `createTables`; `librarySchema`, for tests |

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
- **`generated`** names what the database fills: an `Int` key it counts, a `Time` of insertion. An insert leaves them out, and gives
  every other field, one optional or with a `@DefaultValue` too: adding `nick: String?` makes each `insert` say `nick: none`.
- **A column's type** follows its field's: `Bool`, `Int`, `Float`, `Decimal`, `String` and unions of texts, `Time`; every other
  type that has a JSON form is kept as JSON. `T?` may be null.
- **A table that can't be is a compile error** at its constant: no key, a reference to a table the schema lacks, a default that is
  no value of its field. Two tables may refer to each other as long as one of the two columns is optional.
- **Creating them** is a migration's work (below). `createTables(schema, dialect)` gives the statements at once, for tests,
  which need those of `librarySchema` too.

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

### Joins, groups and nested rows

```ista fragment
const placed = join(customers, orders, on: expr fn(c, o): c.id == o.customerId, columns: expr fn(c, o): struct{who: c.email, state: o.state, at: o.placedAt})

const busiest = query(
  from: placed
  groupBy: expr { struct{who: it.who} }
  having: expr fn(by, each): count() > 5
  columns: expr fn(by, each): struct{who: by.who, orders: count(), last: greatest(each.at)}
  orderBy: expr fn(by, each): [desc(count())]
)

const withLines = query(
  from: orders
  columns: expr fn o: struct{
    id: o.id
    lines: many(query(from: orderLines, where: expr { it.orderId == o.id }))
  }
)
```

- **A join is a source like a table,** its `columns` naming what its rows have, so it is queried, joined and kept in a constant as
  one is. It adds no query of its own. In a `leftJoin`, the columns of the right side are optional.
- **A group** gives what its rows share, `by.who`, and aggregates: `count()`, `count(each.x)`, `sum`, `average`, `greatest` and
  `least`, all leaving `none` out. A column neither shared nor given to one doesn't compile. `groupBy: expr { struct{} }` makes one
  group of every row; there is no group without a row, so of an empty table it gives none.
- **Nested rows:** `one(query)` is an `R?`, `many(query)` an `Array<R>`, `oneOf(query)` the value of a query of one column. Each may read the
  row outside, and nests as deep as you like. They are read, never compared or written.
- **SQL by hand,** for what the library doesn't say: `` sql`lower(${c.email}) = ${text}`.typed<Bool>() ``. Columns and values are still
  parts of their own, so no value is read as SQL, but nothing checks the type you say.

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

```ista fragment
const sold = update(products, set: expr { it.inStock -= 1 }, where: expr { it.id == 3 and it.inStock > 0 })
const gone = delete(from: orders, where: expr { it.state == "cancelled" })
```

- **`set` is code:** it may write in an `if`, and `it.inStock` is what was written above it, else the column, so `-= 1` twice takes 2.
  A generated column can't be written.
- **`where` is required.** `where: expr { true }` says every row.

A statement is a value: nothing runs until a database or a transaction is given it. `run` gives how many rows it changed,
`all` and `first` the rows. `onConflict` says what becomes of a row already there: `Fail`, `Skip` or `Replace(on: […])`.

**Each write from durable code happens once,** whatever crashes when. Its transaction also inserts a key drawn before it began
into `_orm_done`, so a run after a crash finds the key and gives the saved result. For that:

- **It goes on trying while the database can't be reached,** logging a warning each time and waiting up to a minute between two. An
  error would hide that the write may have happened. A damaged or read-only file counts too, so watch for that warning. Race it in a `select` to stop waiting; it may still have happened.
- **A statement that fails fails its transaction,** even if the block ignores the error: a conflict you expect is
  `onConflict: Skip`.
- **The block may run more than once,** though what it writes lasts once: call nothing outside the database in it.
- **What it gives must have a JSON form,** and is kept in `_orm_done` until deleted: `await forgetDone(db, before)`
  (`running/forget-done`) deletes the keys of the writes done before a time. Leave as long as a workflow may stay unfinished,
  since a write whose key is gone, run again, happens again.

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

## Migrations

A migration is a file of operations, and what the tables should be is what replaying them all gives; `migrations/all.ista` lists
them. One folder serves both databases, each operation's SQL being written as it is applied. The shop's `migrate.ista` is all an app
needs for the command, its hosts listed in `package.ista`, and `const migrations: Array<Migration> = []` in `all.ista` to begin with:

```sh
ista run migrate -- generate                          # writes what the schema has and the migrations lack; no database needed
export DATABASE_URL=sqlite:shop.db                    # or postgres://…
ista run migrate -- apply                             # gives the database each migration it lacks
ista run migrate -- check                             # is the database what its migrations say?
ista run migrate -- sql 0001_initial --dialect postgres     # what apply would run; no database needed
```

A refusal or a failure exits with 1, saying why.

### Making one

Change the structs, run `generate`, and read what it wrote (`migrations/m0002_add_customers_nick.ista`):

```ista fragment
const migration = Migration:
  name: "0002_add_customers_nick"
  after: ["0001_initial"]
  ops: [
    Op.AddColumn("customers", TableColumn{column: ColumnInfo{name: "nick", type: ColumnType.Text, optional: true}})
  ]
```

- **`--name words`** names it.
- **Nothing is guessed.** What is gone from the schema may be renamed or dropped, so `generate` refuses, listing it all, until each is
  told, by the names the migrations have: `--rename customers.email=mail`, `--rename customers=people`, `--drop products.price`.
  Said together, names may change hands: `--rename t.a=b --rename t.b=a` swaps them.
- **What would lose values, or leave rows with none, is refused:** a new required column needs a `@DefaultValue`, and so does one made
  required. A type may only widen: `Bool` to `Int`, `Int` to `Decimal` or `String`, `Decimal` to `String`. For more, add a column, fill it
  in a `Run`, and drop the old one. A table's primary key stays what it is.
- **`--check`** writes nothing, and fails where it would write: for CI.
- **`--merge`,** after two branches each added one, writes a migration with no operations after both. It refuses where they change the
  same column, or create, drop or rename the same table, or can't be applied in both orders. In `all.ista`, both lines stay.

A step of your own goes in the same list, or in a migration written by hand:

```ista fragment
    Op.Sql(sqlite: ["…"], postgres: ["…"])
    Op.Run(live async fn tx: …)              # in the migration's transaction
```

- **Names are the database's,** `customer_id`, and a migration imports nothing of the app's schema, which goes on changing: a `Run`
  declares the structs it needs. One already applied isn't edited.
- At a migration's end every reference must be to a table there.

### Applying them

- **`apply`** goes in the order of `after` and then of names, each migration in a transaction of its own: one that fails leaves nothing
  of it. Two running at once apply each once.
- **After two branches,** a database may have been given the later migration first. `apply` then refuses the earlier one, with nothing of
  it done, where it doesn't fit the tables it finds or would leave a reference to nothing: `0002_a can't end so: users.team refers to
  teams.code, …`, where `0003_b` renamed that column. If no database has `0002_a` yet, name `0003_b` in its `after` and write
  `teams.slug`. If one has, those databases took them in two orders, and no edit suits both: bring one round by hand. `--merge` refuses
  such a pair before it gets there.
- **At its start,** an app's `main` calls `requireMigrated(db, migrations)`, which stops it for a database it can't reach or one
  lacking a migration, rather than leave a write waiting for it.
- **On SQLite** changing a column rebuilds its table: a copy takes its place. `apply` refuses, naming it, where the table has what no
  operation of the migrations applied made, since that would be lost: a column added by a `Sql` or by another branch's migration, an
  index or a trigger. Drop a view over the table first. A migration that rebuilds or drops a table runs with foreign keys off, so
  nothing cascades in it, and all of them are checked before it is committed; any other runs with them on.

### A database changed by hand, or made by other means

- **`check`** compares the database's own tables with what the migrations it was given say, and fails for a difference, saying each. It
  also says which migrations are left, and names tables no migration knows, neither of which fails it. Defaults aren't compared.
- **`apply --baseline 0001_initial`** takes a database that has those tables already: it records that migration and those before it as
  applied, and runs nothing, a `Sql` or `Run` of theirs either. Anything different is refused, as `check` says it.
- **Both warn** of what the database keeps weaker than a migration would make it: a text not `collate "C"` on Postgres is ordered by its
  language, and a table not `strict` on SQLite holds a value of any type in any column.

## What is kept

A value reads back equal to what was given (`-0.0` as `0.0`). One a database would refuse or change is `DbError.Invalid` instead: an `Int` past 64 bits, a
float that is no number, a text holding U+0000 or half of a surrogate pair; on Postgres a time before its calendar, 4714 BC, too. A float inside JSON that is whole reads back as an
`Int`, as in all JSON.

## The host

`databaseExterns({ main: sqliteDriver(path) })` (`library/host/`) gives the library's externs, `main` being its `extern db`; any
other name is a database the program declares by an extern of its own.

- **Under `ista run`,** a program's `hosts` list `/lib/orm/host/environment.ts`, which reads `DATABASE_URL`: `sqlite:shop.db`, a
  path from where it runs, `sqlite:///data/shop.db`, or `postgres://…`. `migrate` lists `/lib/orm/host/files.ts` too.
- **SQLite:** a program makes one driver per file: writers of one process take turns in it. One waits 5 s (`timeout`) for a writer of
  another process, then gets `Busy`.
- **Postgres:** `postgresDriver('postgres://…')`, a pool of 10 connections (`connections`), each held for one transaction, so one
  opened inside another takes a second. A caller waits 10 s (`timeout`) for one, then gets `Unavailable`.
- **`Constraint`'s `name`** is the database's own: for a repeated email, `users_email_key` on Postgres and `users.email` on SQLite.

## The shop

`shop/main.ista` is a durable purchase: it prices what is wanted, waits for the payment, and writes the order once. In `shop/`:

```sh
DATABASE_URL=sqlite:shop.db ista run migrate -- apply
DATABASE_URL=sqlite:shop.db ista run --store saved
```

Stop it while it waits and run it again: it goes on where it was, and the order is there once.

## Speed of checking

A table or a query kept in a constant is computed as the program is checked, which is what makes a wrong table a compile error, and
costs about a tenth of a second each. `npm run orm:check-speed` in `examples/` times 60 tables with a query each.

## Testing

A test of what a database does is written once, over any driver (`*.test-kit.ts`), and runs on SQLite in the quick tier and on a
real Postgres in `*.nightly.test.ts`, which only a night's run takes: `ISTA_NIGHTLY=1 npx vitest run --project quick examples/orm`.
