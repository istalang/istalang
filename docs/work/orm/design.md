---
description: final state of the ORM example — schema structs, query/join/insert/update/delete values, SQL rendering, once-only durable writes, adapters and migrations; read before building or examining any phase of the orm task
status: active
applies_to: examples/orm
last_updated: 2026-12-25
tags: [orm, sql, durable, examples]
---

# orm: design


A typed ORM written in Istalang, for durable workflows, over SQLite and Postgres. It lives in
`examples/orm` for now (D1), so nothing in the toolchain or another example depends on it.
What today's language does and refuses, with the prototypes: `research/language-probes.md`; the
operators' prototype: `research/operators.md`; the signatures below, compiled: `research/contracts.ista.txt`.

## 1. Layout

```
examples/orm/
  README.md
  library/        the Istalang package `/lib/orm`
    schema/       annotations, column types, tableOf, Schema
    sql/          SQL fragments, dialects, rendering, `DbError`
    expressions/  Expr, expr, its operators, aggregates, the escape hatch
    statements/   sources (table, query, join), query, insert, update (and its Patch), delete
    running/      Database, Tx, once-only writes
    migrations/   operations, state, their SQL, `migrate` and its commands
    host/         TypeScript, all of it: `database.ts` (the seam's externs), `environment.ts` (them over `DATABASE_URL`), sqlite/, postgres/, `files.ts` (list, write, print)
  shop/           a small app using it: its schema, `migrate.ista`, `migrations/` and one durable workflow
```

## 2. Schema

A table is a plain struct, its rows' type. `tableOf` reads the struct when the constant is computed,
so a bad schema is a compile error at the constant.

```ista
@Table{"users"}
struct User:
  @PrimaryKey
  id: Int

  @Unique
  @Column{"mail"}
  email: String

  age: Int?

  @References{fn(): target<Team, "id">()}
  teamId: Int                                  # the column team_id

const users = tableOf<User>().generated("id")
const schema = Schema.of([users, teams])
```

- **Names:** `@Table{"…"}` names a table and `@Column{"…"}` a column, as written. Without one it is the type's or
  the field's own name in snake case: `OrderLine` is `order_line`, `teamId` `team_id`, `userID` `user_id`. A program always
  says the field's name, `u.teamId`, in `pick`, `Index` and `@References` too; only SQL text and the escape hatch's own
  words see the column's. What is stored as JSON keeps its fields' names.
- **Annotations:** `@PrimaryKey`, `@Unique`, `@References`, `@Indexes{[Index{fields: ["a", "b"], unique: false}]}` on
  the struct, and `@DefaultValue{fn(): 0}`, for the rows a new column finds (§7): a function giving an Ista value, as
  `@References` holds one, so a value of any type is found, and one not of the field's own type refused: `[1]` for an `Array<Float>`, where
  `[1.0]` is taken; a `Json` field takes any; written per dialect as any
  value is (§4).
- **`TableOf<R, G>`,** what `tableOf` gives: `R` the row, `G: keyof(R)` the columns the database fills. `.generated(…)` gives
  `G`; an `Int` is an identity column, a `Time` the time of insertion, any other type is refused.
- **`info`** is a table without its type parameters, plain data: its `TableShape` (§7), what the database has by its own names,
  and each field's column.
- **Column types** come from field types by a type `match`: `Bool`, `Int`, `Float`, `Decimal`,
  `String` (literal unions too), `Time`, and everything else encodable as JSON. No trait to declare.
- **Refused when computed:** no primary key, a generated `Int` that isn't the whole of it, which SQLite can't have, two columns of one name, an index naming no field, a
  reference whose type differs from its target's or whose table isn't in the `Schema`, a required one to its own table's
  generated key, as no first row could go in (to a key the program gives, a row refers to itself), and
  `@JsonName`/`@JsonSkip` on a row's field, since rows are read by field name.

## 3. Statements are values

`query`, `join`, `insert`, `update` and `delete` describe; nothing runs until a `Database` or a `Tx`
is given one (§5). Each holds only SQL fragments and parameters, so it is sendable and may be a
constant.

```ista
query(
  pick: ["id", "name"]                       # or columns: expr { struct{who: it.name} }
  from: users
  where: expr { it.id == 3 or it.age > 30 }
  orderBy: expr { [desc(it.age)] }
  limit: 20
)
query(
  from: users
  groupBy: expr { struct{team: it.teamId} }
  having: expr fn(by, u): count() > 5
  columns: expr fn(by, u): struct{team: by.team, people: count(), oldest: greatest(u.age)}
)
join(
  users
  accounts
  on: expr fn(u, a): u.id == a.id
  columns: expr fn(u, a): struct{name: u.name, plan: a.plan}
)
insert(into: users, row: struct{email: "a@x", age: none, teamId: 1})     # or rows: […]
update(
  users
  set: expr {
    it.age = 31
    it.visits += 1
  }
  where: expr { it.id == 3 }
)
delete(from: users, where: expr { it.id == 3 })
```

- **`expr`** returns the lambda given it: it exists for `{ … }` and its `it` where an argument is named.
  `where: fn u: u.id == 3` is the same. One function serves every number of parameters, none by `&`.
- **One `Source<R>`:** a table, a query and a join are each a source of rows of `R`; `from`, `join`,
  `exists`, `in`, `one`, `many` and `oneOf` take what they need of it. A row's columns are read as
  fields, `u.age` being an `Expr<Int?>`, through a keyed `op_index`.
- **`query`:** only `from` is required. With neither `pick` nor `columns` it gives `R`. Also `offset`
  and `distinct`. With `groupBy`, `columns` is required and its second parameter gives `Each<T>`,
  which only an aggregate takes, so a column neither grouped nor aggregated doesn't compile.
  A computed key groups a query holding it as a column, so a query nested in a group can read it.
  A `groupBy` of no column makes one group of every row, and none of no row.
- **`join`, `leftJoin`:** their `columns` name the result's, so a join reads as a table does. In
  `leftJoin`'s `columns` the right side's are optional. A join adds no subquery, but for the right
  side of a `leftJoin` that is itself a join, wrapped so that what it computes is null when unmatched.
- **Nested rows:** `one(query)` is an `R?`, `many(query)` an `Array<R>`, correlated by reading the
  outer row. `one` of several rows takes the first by the query's order. They cross as JSON in one
  column, its parts written by their column types and read back by them: a `Bool` as `true`, an `Int`, a
  `Decimal` and a `Time` as text, so none loses digits. The renderer writes that JSON, per dialect.
- **`insert`** takes every field but the generated ones (`Omit<R, G>`), and `onConflict`: `Fail` (the
  default), `Skip`, or `Replace(on: […])`.
- **`update`'s `set`** is given a `Patch<R>`. `it.age = v`, `v` a value or an `Expr` of the column's type,
  records the write through a keyed `op_setIndex` (§8.2); a generated column is no key of it. It reads as
  code does: `it.visits` is what was written above, else the column, so `it.visits += 1` twice adds 2. Being
  code, it may write in an `if`; one that wrote nothing is an error when rendered. A value is taken only from what a
  database keeps as the column does: a `String`'s `Expr` into a `Json` column is refused when rendered.
- **`update` and `delete`** require `where`; `where: expr { true }` says all rows.
- **Not in v1:** right and full joins, window functions, unions of queries, chained builders.

## 4. Conditions and SQL

- **A condition** is an `Expr<Bool>`, made by `==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `not in`, `and`, `or`
  and `not` (§8.1), and by `startsWith`, `contains` and `exists`. `in` takes an array, or a query of one
  column. `Bool` columns are conditions. A column may stand on either side, and `18 < it.age < 65` chains.
  `where`, `on` and `having` also take a plain `Bool`, sent as a parameter.
- **Only what meets a column is SQL.** `min > 5` beside one is computed in Ista. So an optional filter is
  written as it reads, and gives no SQL when absent:
  `where: expr { team == none or it.teamId == team }`.
- **`Expr` is `@MustUse`,** so a condition left on a line of its own is warned of.
- **They mean what Ista's operators mean,** type by type, whatever the database does:

  | | Rule |
  | --- | --- |
  | none | `a == none` is `is null`; `a == b` is plain `=`, null-safe only where both may be null; an ordering with a null is false; `not x` is `x is not true`, or `not (x)` where `x` is never null, which an index can serve; a condition chosen as a column is `x is true` |
  | text | ordered by code point: a Postgres text column is made `collate "C"`, SQLite's order as it is; `startsWith` and `contains` match exactly, by `instr`/`strpos` and the like, never by `like`; one holding U+0000 or a lone surrogate, which a database refuses or changes, is refused when sent |
  | `Int` | 64 bits in a column: one past them is an error when sent or stored (SQLite's tables are `strict`). In arithmetic inside a statement Postgres refuses it and SQLite goes on as a float: said in the README, not guarded |
  | `Float` | NaN and infinities are refused when sent |
  | `Decimal` | exact text in SQLite, where ordering, arithmetic and aggregates over it are an error when rendered |
  | JSON | compared only with `none`; else an error when rendered |
  | sorting | `none` first ascending, last descending, in both |
  | `in` | false for an empty array |

- **Computed values:** `+`, `-` and `*` over numbers, with a value on either side, and `+` over text. No `/`:
  Ista's gives a `Float` and a database's an integer; the escape hatch says which is meant.
- **Escape hatch:** `` sql`lower(${u.name}) = ${text}` `` is a fragment, its values columns or
  parameters; `.typed<T>()` makes it an `Expr<T>`, unchecked.
- **A fragment** is a list of parts: text, a parameter (JSON and its column type) or a table alias. No
  value ever becomes text, and names are quoted.
- **Aliases** are numbered from the inside out, never named by the user. An alias is a level and a place among its
  statement's sources, and a fragment knows the highest level declared in it.
  - **One function** numbers every callback of every statement: it calls it once to learn the highest level inside, then
    again with one above it (or above its source's, if higher). A row read from outside is then always above everything
    inside, wherever the inner query was built.
  - **Each call starts anew:** `update`'s `set` gets a new `Patch` each time, so nothing is recorded twice.
  - **Flattening a join** makes its sources one statement's: every alias its two sides declare at their own levels is
    lifted to the join's, the right side's places following the left's, and what refers to them with it. So a constant
    join given twice declares each alias once.
  - A callback `n` queries deep runs `2^n` times; it is `inert` and only builds text.
  - Rejected: numbering from the outside by a context (`using{ depth }`), which a function passed as a value or a
    wrapper loses with no error, reading the wrong table.
- **Dialects:** `SQLite` and `Postgres`, one table in `sql/`, in Ista, of all that differs: quoting, column type
  names, identity, crossing forms, what `alter table` can do. Rendering and migrations read it; a driver
  reads none of it. Postgres is told each parameter's type (`$1::bigint`).
- **What crosses to the host,** converted by Ista both ways, so a driver only passes cells:

  ```ista
  struct Statement { text: String, parameters: Array<Json> }
  enum ColumnType { Boolean, Integer, Real, Decimal, Text, Time, Json, Other(name: String) }  # Other: one no field makes, read off a database
  struct ResultColumn { name: String, type: ResultType }  # Ista's own, for reading the rows back: never crosses
  enum ResultType { Value(type: ColumnType), Row(columns: Array<ResultColumn>), Rows(columns: Array<ResultColumn>) }
  ```

  A value crosses as the std's `Json`, a union of its own having no JSON form. A whole number comes back as an `Int`,
  so a `Real` column takes one.

  | Type | SQLite | Postgres | Inside a nested row |
  | --- | --- | --- | --- |
  | `Bool` | `integer`, 0 or 1 | `boolean` | `true` |
  | `Int` | `integer` | `bigint` | its digits, text |
  | `Float` | `real` | `double precision` | number |
  | `Decimal` | `text` | `numeric`, as text | text |
  | `String` | `text` | `text collate "C"` | text |
  | `Time` | `integer`, its milliseconds | `timestamptz`, as milliseconds | its digits, text |
  | JSON, `Row`, `Rows` | `text` | `jsonb`, as text | as itself |

## 5. Running

```ista
extern db: Database

ista async fn signUp(email: String) -> Result<User?, DbError>:
  await db.first(insert(into: users, row: struct{email, age: none, teamId: 1}))

ista async fn move(from: Int, to: Int) -> Result<Unit, DbError>:
  await db.transaction {
    (await it.run(update(…)))?
    (await it.run(update(…)))?
    Ok(())
  }
```

- **`Database`** is plain data, its name and dialect, given by the host.
- **One way to write:** `run`, `all` and `first` of a write are a `transaction` of that one statement, over
  `Tx`'s own functions. A read needs no transaction: it runs on a `Connection`, a session and its dialect, which a `Tx` holds too.
- **From ista code:** `all` (every row), `first`, `count` for a query; `run` (rows changed), `all`,
  `first` (the changed rows) for a write; `transaction` for several. Each is a job.
- **In a transaction,** `Tx` has the same functions, live. `Tx.open(db)` gives live code one;
  `commit()` ends it, and releasing one not committed rolls it back, a panic or a cancelled job
  included. An `Err` from the block rolls back.
- **A failed statement fails its transaction,** in both dialects: every later call and `commit` give its error, and it
  rolls back, even if the block ignored it. The session keeps that failure, in the externs of `database.ts`, one place for both
  drivers, so an `execute` of one's own can't pass it. SQLite alone would keep the rest, and Postgres drop it all and call that
  a commit. A conflict one expects is `onConflict: Skip`. Rejected: a savepoint per statement.
- **Once only.** A job runs at least once, so every write from ista code goes through one path:
  1. a key is drawn from `random` in the segment, so it is the same whenever the job runs again;
  2. the transaction first inserts the key into `_orm_done`. If it is there, the saved result is the
     answer and the work doesn't run. A second run at the same time waits on that insert;
     It is a table of the library's own `Schema`, written with its own `insert` and `onConflict: Skip`; where
     it is missing, the error says to run `migrate apply`. The result is saved by the same `insert` with
     `Replace(on: ["key"])`, and read by a query;
  3. the work runs, its result is saved beside the key, and both commit together.
- **A write from ista code never gives up on the database.** Whatever leaves it unknown or unreachable (`Unavailable`,
  `Busy`, `Uncertain`, a serialization failure) is tried again with the same key, waiting longer each time and
  logging each failure. An error there would be wrong: an earlier run of the job may have committed, and the caller,
  told it failed, would write again under a new key. To limit the wait, race it in a `select`; the write may then
  still have happened. What decides is the failure the transaction itself recorded, never what the block returned. Other
  errors are the caller's.
- **Under `ista run`** the host module reads the database from `DATABASE_URL`, `sqlite:` or `postgres:`, whose scheme picks
  the driver. A real app's host gives its own.
- **At start** the app's `main` calls `requireMigrated(db, migrations)` before it opens its runtime: an Ista function that connects once and
  asks whether every migration of the library and of the app is in `_orm_migrations`, so a wrong address or a missing migration stops the program rather than a write waiting on it. An
  instance with a write waiting stays saved and goes on at the next start. The host itself connects only when asked, so
  `migrate` starts with no database.
- **Reads, and live code,** get those errors at once. Live code has no key to try again with: `Tx.commit()` gives
  `Uncertain` where the connection is lost during it.
- **`DbError`:** `Constraint(kind, name)`, `Invalid(message)` (the database refused the statement),
  `Unsupported(message)` (the dialect can't say it), `Busy` (another
  process held SQLite past the driver's timeout), `Unavailable(message)`, `Uncertain(message)`, `Shape(message)` (a row that doesn't decode).
- **`forgetDone(before)`** is a `delete` of old keys. Nothing deletes them by itself: one deleted while its job
  may still run would let the write happen twice.

## 6. Host

Live externs over a `Driver`, which each database implements and `migrate` uses too. It knows nothing of
tables or queries.

```ts
interface Driver {
  readonly dialect: Dialect;
  connect(): Promise<Connection>;
  close(): Promise<void>;
}
interface Connection {
  /** Outside a transaction too, as SQLite's `pragma foreign_keys` needs. */
  execute(text: string, parameters: readonly Cell[]): Promise<{ rows: readonly Cell[][]; changed: number }>;
  begin(): Promise<void>;
  commit(): Promise<void>;
  /** Rolls back what isn't committed, then gives the connection back. */
  release(): Promise<void>;
}
```

- **A `Cell`** is null, a boolean, a bigint, a number or a string: a scalar `Json` (§4). A driver converts nothing.
- **A driver throws a `DriverError`** of one kind: `constraint`, `invalid`, `busy`, `unavailable` (no connection,
  or one lost before `commit`; any error of the database's library the driver doesn't know), `uncertain` (lost during `commit`, or unknown there) or `serialization`. An error of the driver's own code is none: it fails loudly. The externs make a
  `DbError` of it, or try again (§5).
- **SQLite** (`node:sqlite`) is synchronous, so two transactions of one process would block each other and
  fail. Its driver queues them per file: `begin` waits its turn, and the busy timeout is for other
  processes. Each caller has a connection of its own, in WAL mode, so a read never waits for a write.
- **In Ista** these are externs over a `Session`: `connect(db)`, `begin(session)`, `execute`, `commit`, and `dispose`, which rolls
  back what isn't committed. `begin` takes SQLite's write lock at once (`begin immediate`). A session begins once. It goes back to the
  driver as it came, foreign keys on.
- **Postgres** is `pg`, a pool of connections. Its driver takes a `COMMIT` answered `ROLLBACK` as an error.

## 7. Migrations

Django's model: a migration is a file of typed operations, and what the database should look like is what replaying them
gives. No schema is saved beside them, and one folder serves both databases. Tried: `research/migrations-as-values.ista.txt`.

```ista
# migrations/m0002_age.ista
const migration = Migration:
  name: "0002_age"
  after: ["0001_initial"]
  ops: [
    Op.AddColumn("users", TableColumn{column: ColumnInfo{name: "age", type: ColumnType.Integer, optional: true}})
    Op.RenameColumn("users", "email", "mail")
    Op.Run(live async fn tx: …)              # the program's own step
  ]
```

### Files and state

- **An operation** is one of `Op`'s: create, drop or rename a table; add, drop, rename or alter a column; add or drop an index;
  `Sql(sqlite: […], postgres: […])`; `Run(…)`, given the migration's `Tx`. It names tables and columns as the database does.
- **State** is the tables after some migrations: each a `TableShape`, columns with types, defaults, references, primary key,
  indexes. `stepped(state, op)` is one operation's effect on it, a function per operation. `Sql` and `Run` have none, so what they
  change of the tables' shape `check` reports. A program's `Schema` holds the same shapes, beside each field's column.
- **`sqlOf(op, before, dialect)`** writes one operation's SQL when it is applied. SQLite rebuilds a table for what `alter table`
  can't do, `before` saying what it has: the state after the migrations this database has, so of two merged branches a rebuilt table keeps
  the other's column.
- **Order** is by `after`, then by name between two that don't follow one another. A migration after no one known, a cycle, and two
  of one name are errors; so are two last ones, until merged.
- **Tables are created whole, in any order,** though they refer to each other (`users.team_id`, `teams.owner_id`). SQLite takes a
  reference to a table not there yet. Postgres gets each by `alter table … add constraint "users_team_id_fkey"`, as soon as its
  target is there, unique and of its type, and loses it when that ends: one rule for a table created or dropped, a type or an index changed.
  One still waiting when a list of creations or a migration ends is an error naming both tables. A circle of required columns is refused at the `Schema`, since
  no first row could go in. `createTables`, which tests use, and `generate` share this. A column's place in its table means nothing.
- **`migrations/all.ista`** imports every migration and lists them, since Ista reads no folder of modules. `generate` keeps it. A
  file in the folder it doesn't list is an error in every command naming it. Two branches adding a line each conflict there in git:
  both lines stay.
- **A migration never imports the program's schema,** which goes on changing: a `Run` declares the small struct it needs in its
  own file. `ista check` can't tell, so the docs say it.
- **An applied migration isn't edited.** Nothing records its text, as in Django; one whose shape was changed shows in `check`.

### The command

All of it is Ista. An app has one program, which imports its schema and its migrations, first `const migrations: Array<Migration> = []`:

```ista
# migrate.ista
from '/lib/orm/migrations/migrate' import migrate
from './migrations/all' import migrations
from './schema' import schema
live async fn main(args: Array<String>): await migrate(schema, migrations, args)
```

It is run as `ista run migrate -- generate` (§8.3). TypeScript gives it only the driver (§6) and three externs: list a folder,
write a module, print a line. Nothing reads a file: `all.ista` is written anew from the migrations the program has. What it refuses, or fails at, panics with the message, so the exit code says so.

- **`generate [--name x]`** opens no database, nor reads the extern `db`. It compares the state after every migration with the
  schema and writes the next file and `all.ista`. Ista writes the source in any layout, and `files.ts` lays it out with the
  toolchain's `istalang/formatter`, whose rules nothing else copies. With nothing to change it writes nothing.
  - **Nothing is guessed.** Names are all it compares, so a table or column gone while another is new may be a rename. It refuses,
    naming them, until each is said: `--rename users.team_id=squad_id`, `--rename users=people`, or `--drop users.team_id`. Anything
    dropped needs its `--drop`, so losing data is asked where the file is made and reviewed, not where it is applied.
  - A table's primary key can't change: no operation does it.
  - A new required column needs `@DefaultValue`, and a changed type must be one that loses nothing (`Bool` to `Int`, `Int` to `Decimal` or `String`, `Decimal` to `String`); for others it
    refuses, and says to write a `Run` between two migrations.
  - **`--check`** writes nothing, and fails where it would have written.
  - **`--merge`** writes an empty migration after two last ones. It refuses where both touch one table's same column, or both create,
    drop or rename one table.
- **`apply`** creates `_orm_migrations` where missing, then applies each migration not in it, in order, in a transaction of its own
  that takes the lock first (SQLite's `begin immediate`, Postgres's `pg_advisory_xact_lock`), looks again, and records it. The
  library's own tables, `_orm_done` now, come by migrations of its own, named `orm/…`, applied before the program's.
  - **Rebuilding a table in SQLite** with foreign keys on silently deletes the rows that refer to it by `on delete cascade`, and
    turning them off inside a transaction does nothing. So for a migration that rebuilds or drops one, and no other, `apply` turns them off before `begin`,
    runs `foreign_key_check` before the commit, and turns them on after. It refuses to rebuild a table holding a column, an index or a trigger no applied
    operation made (a `Sql`'s, a hand's), since the rebuilt one would lack it.
  - **`--baseline 0001_initial`** records that migration and those before it as applied, running nothing, where the database is what
    they give. It refuses with the differences `check` would list. The library's own are recorded only where its tables are there, as
    they should be; the next `apply` makes them where none is.
- **One comparison:** `differences(has, wants)` of two states, a `Schema` giving its own. `generate` makes operations of what it
  finds; `check` and `--baseline` print it.
- **`check`** reads the database's own tables (`describe`, by the dialect table) and lists what differs from the state after the
  migrations it applied, with the migrations still to apply. A difference fails it, and so does a migration the program doesn't have. A table no migration knows is listed and fails
  nothing. Defaults aren't compared, each database rewriting them its way. A text column not `collate "C"`, or a table not `strict`,
  is a warning saying which rule of §4 is lost, so an older database can be taken on.
- **`sql 0002_age --dialect postgres`** prints what `apply` would run, a `Run` as a comment.

Not in v1: undoing a migration, joining many into one.

## 8. What it needs of the language

### 8.1 Operators that record

A type of a module's own may give the operators below another meaning: building something, as an SQL
condition, rather than comparing.

| Operator | Function |
| --- | --- |
| `==`; `!=` is `not` of it | `op_equal` |
| `<`, `<=`, `>`, `>=` | `op_less`, `op_lessOrEqual`, `op_greater`, `op_greaterOrEqual` |
| `and`, `or`, `not` | `op_and`, `op_or`, `op_not` |

```ista
fn op_equal<T: Encodable>(self: Expr<T>, value: T) -> Expr<Bool>: …
fn op_equal<T>(self: Expr<T>, other: Expr<T?>) -> Expr<Bool>: …
```

- **Never a `Bool`.** Their result is a type no `Bool` fits: not `Bool`, `Bool | X`, nor a bare `T`. So a
  `==` giving a `Bool` always compares, and using a recorded one as a `Bool` is an error. A custom ordering
  stays `op_compare`.
- **Declared by the type's own module.** The first parameter is a struct or an enum that module declares,
  by value, so no other file changes what `==` means for it.
- **A recording type** is one with any of them. On it none of them keeps its built-in meaning: one it
  doesn't declare, or not for the other operand, is an error, never a comparison of fields.
- **A comparison's either side.** Where the left operand's type records, its functions decide. Else, where the
  right's does, the operator is flipped, as Python reflects one: `3 == c` is `c == 3`, `18 < c` is `c > 18`.
  Both operands are computed, left first.
- **`and`, `or`** go by their left side:
  - a `Bool` decides as it always does: `flag and c` is `false` or `c`, computing `c` only where `flag` holds, so
    `c` reads the facts `flag` teaches. Its type is `Bool | Expr<Bool>`;
  - a recorded value calls its function, `op_and(left, right)`, both computed, neither teaching a fact. The library
    says what its right side may be, a `Bool` too;
  - a value that may be either, as `(flag or c) and d` has, does as the one it is; what teaches `d` is what
    holds in both.
- **`not`** of a value that may be either does as the one it is, too.
- **Chains** are their links joined by `and`, as today, so they record.
- **`x in c`** gives what `includes(c, x)` does, a `Bool` or a recording type's value; `x not in c` is `not`
  of it.
- **Any other union holding a recording type** isn't one. `==` takes it only against `none`.
- **In generic code** `==` on a `T` compares, whatever `T` is: `xs.includes(e)` over recorded values compares
  their fields. It is in the spec, and not caught.
- **Not overloadable still:** `is`, `??`, `=`, `.`, patterns.

Rejected: an annotation on the type, which the result's type already says; operators redefined only
inside a lambda, `Int`'s too, which changes what ordinary code there means; mirrored overloads for the
right side, which clash, and one over `T | Expr<T>`, which can't infer `T` from two columns; flipping `flag or c`
into `c or flag`, which computes `c` where `flag` says it has no meaning, so `team == none or it.teamId == team`
couldn't read `team` as present
([research/operators.md](research/operators.md)).

### 8.2 Keyed writes

- `x.k = v`, where `x` has no field, getter or method `k`, is `x["k"] = v`, as reading `x.k` is `x["k"]`,
  through an `op_setIndex` whose key is a member parameter, `K in keyof(R)`. Overloads may give a key
  several types of value. A key it doesn't serve is an error listing those it does.
- `op_setIndex` may take its container by value, for one that holds a handle to what it changes; then `x`
  needs no `let`. By `&`, it is as today.
- `x.k += v` is `x.k = x.k + v`, as today.

### 8.3 Programs: arguments, and a host each

`ista run` gives a program the clock, timers, random, the log and its store; all else is an extern a host module
implements. A manifest says which, per program:

```ista
programs:
  "main": Program{main: "/pkg/main", hosts: ["/lib/orm/host/environment.ts"]}
  "migrate": Program{main: "/pkg/migrate", hosts: ["/lib/orm/host/environment.ts", "/lib/orm/host/files.ts"]}
  "report": Program{main: "/pkg/report"}     # no host: no database, no files
```

- **`programs`** becomes `Map<String, Program>`, `struct Program { main: String, hosts: Array<String> = [] }`: one shape,
  no bare path beside it.
- **A host module** is a file of the root package or of one it links by `Source.Path`, named by its path as an import names
  one, with its extension. One of a `Source.Git` package is an error saying so: vendoring takes, hashes and trusts only
  Istalang source (§13.2), and JavaScript there needs a design of its own. It keys its externs as its own package sees them (`/pkg/running/externs.execute(…)`), and `ista run`
  finds each extern by its key as that package spells it, parameter types of its own links included, not by adding a prefix. Two modules implementing one extern are an error.
- **Finding an extern's key** is a unit of the host's side, not of the command, exported as `istalang/runtime` is, so a real host
  implements a linked package's externs with that package's own module too.
- **Only what is listed is loaded,** and only by `ista run`: linking a package runs none of its JavaScript. A program that
  reaches an extern none of its hosts implements doesn't start, and the error names the extern. This bounds what the
  Ista code can call; the module itself is ordinary JavaScript, not sandboxed.
- **`--host <module>`** stands in for the list, as a test needs. A built program's host is chosen as today.
- **Arguments:** what follows `--` is given to `main`, which may take `args: Array<String>`; giving any to one that
  takes none is an error.

Rejected: a host for a whole package, which gives every program what one needs; a `/bin` root, since `programs` does it.

Key lists (`pick: ["id", "name"]`) and constants need nothing more: main infers them (`research/language-probes.md`).

## Decisions (human, 2026-12-24)

- **D1** `examples/orm` for now, rather than `packages/` or std. hosted-app doesn't move onto it: an
  example may import nothing of another.
- **D2** One call with named arguments, rather than a chained builder, columns declared as values,
  or SQL text as the main way.
- **D3** Annotated structs as the schema.
- **D4** Ista's own operators for conditions, in `expr { it.id == 3 or it.age > 30 }`, by letting a type
  record them (§8.1). Before it: `eq(u.id, 3) | gt(u.age, 30)`, and SQL text checked by a macro
  ([draft](drafts/macros/design.md)).
- **D5** A join is a source given to `from`, and names its own columns. Rejected: pairs,
  `fn((u, a))`, which nest at the third table.
- **D6** Writes follow the same style as queries.
- **D7** `==` and its kind can't return a `Bool`; no annotation marks a type that records.
- **D8** `flag or condition` stops at `flag`, so optional filters read as ordinary code (§8.1).
- **D9** A durable write keeps trying while the database is down, rather than return an error that may hide a commit (§5).
- **D10** `@Table` and `@Column` name what the database calls it; the default is snake case. No annotation for a former
  name: `--rename` says it once.
- **D11** The migration logic is Ista's, TypeScript only what Ista can't do. A program declares its own hosts.
- **D12** Django's model for migrations: typed operations replayed, SQL written when applied. Rejected: SQL files beside a saved
  `schema.json`, which can part from them, and need a folder per database.

Lead's defaults, open to the human: a plain `Bool` as a condition, rather than an `everything`; SQLite and
Postgres both in v1; the meaning of each type in SQL, no `/`, the alias numbering and the once-only protocol
above.
