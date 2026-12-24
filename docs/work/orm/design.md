---
description: final state of the ORM example — schema structs, query/join/insert/update/delete values, SQL rendering, once-only durable writes, adapters and migrations; read before building or examining any phase of the orm task
status: active
applies_to: examples/orm
last_updated: 2026-12-24
tags: [orm, sql, durable, examples]
---

# orm: design

> On hold: queries become SQL templates ([macros.md](macros.md)); rewritten once that is merged (plan.md).


A typed ORM written in Istalang, for durable workflows, over SQLite and Postgres. It lives in
`examples/orm` for now (D1), so nothing in the toolchain or another example depends on it.
What today's language does and refuses, with the prototypes: `research/language-probes.md`.

## 1. Layout

```
examples/orm/
  README.md
  library/        the Istalang package `/lib/orm`
    schema/       annotations, column types, tableOf, Schema
    sql/          SQL fragments, dialects, rendering
    expressions/  Expr, conditions, aggregates, assignments, the escape hatch
    statements/   sources (table, query, join), query, insert, update, delete
    running/      Database, Tx, once-only writes, errors
    migrations/   comparing two schemas, SQL of a change
  shop/           a small app using it: its schema and one durable workflow
  host/           TypeScript: the externs over a driver, sqlite/, postgres/, migrate (a command)
```

## 2. Schema

A table is a plain struct, its rows' type. `tableOf` reads the struct when the constant is computed,
so a bad schema is a compile error at the constant.

```ista
@Named{"users"}
struct User:
  @PrimaryKey
  id: Int

  @Unique
  email: String

  age: Int?

  @References{fn(): target<Team, "id">()}
  teamId: Int

const users = tableOf<User>().generated("id")
const schema = Schema.of([users.info, teams.info])
```

- **Annotations:** `@Named{"…"}` (table or column; else the type's or field's own name),
  `@PrimaryKey`, `@Unique`, `@References`, `@Indexes{[Index{fields: ["a", "b"], unique: false}]}` on
  the struct, `@Default{"sql"}` and `@Was{"old_name"}` (both read by migrations, §7).
- **`Table<R, G>`:** `R` the row, `G: keyof(R)` the columns the database fills. `.generated(…)` gives
  `G`; an `Int` is an identity column, a `Time` the time of insertion, any other type is refused.
- **`info`** is a table without its type parameters, plain data: name, columns (field, name, type,
  optional, generated, default, former name), primary key, unique sets, indexes, references.
- **Column types** come from field types by a type `match`: `Bool`, `Int`, `Float`, `Decimal`,
  `String` (literal unions too), `Time`, and everything else encodable as JSON. No trait to declare.
- **Refused when computed:** no primary key, two columns of one name, an index naming no field, a
  reference whose type differs from its target's or whose table isn't in the `Schema`, and
  `@JsonName`/`@JsonSkip` on a row's field, since rows are read by field name.

## 3. Statements are values

`query`, `join`, `insert`, `update` and `delete` describe; nothing runs until a `Database` or a `Tx`
is given one (§5). Each holds only SQL fragments and parameters, so it is sendable and may be a
constant.

```ista
query(
  pick: ["id", "name"]                       # or columns: fn u: struct{who: u.name}
  from: users
  where: fn u: eq(u.id, 3) | gt(u.age, 30)
  orderBy: fn u: [desc(u.age)]
  limit: 20
)
query(
  columns: fn(by, u): struct{team: by.team, people: count(), oldest: greatest(u.age)}
  from: users
  groupBy: fn u: struct{team: u.teamId}
  having: fn(by, u): gt(count(), 5)
)
join(
  users
  accounts
  on: fn(u, a): eq(u.id, a.id)
  columns: fn(u, a): struct{name: u.name, plan: a.plan}
)
insert(into: users, row: struct{email: "a@x", age: none, teamId: 1})     # or rows: […]
update(users, set: fn u: [to(u.age, 31), to(u.visits, plus(u.visits.now, 1))], where: fn u: eq(u.id, 3))
delete(from: users, where: fn u: eq(u.id, 3))
```

- **One `Source<R>`:** a table, a query and a join are each a source of rows of `R`; `from`, `join`,
  `exists`, `one`, `many` and `oneOf` take what they need of it. A row's columns are read as fields,
  `u.age` being an `Expr<Int?>`, through a keyed `op_index`.
- **`query`:** only `from` is required. With neither `pick` nor `columns` it gives `R`. Also `offset`
  and `distinct`. With `groupBy`, `columns` is required and its second parameter gives `Each<T>`,
  which only an aggregate takes, so a column neither grouped nor aggregated doesn't compile.
- **`join`, `leftJoin`:** their `columns` name the result's, so a join reads as a table does. In
  `leftJoin`'s `columns` the right side's are optional. A join adds no subquery, but for the right
  side of a `leftJoin` that is itself a join, wrapped so that what it computes is null when unmatched.
- **Nested rows:** `one(query)` is an `R?`, `many(query)` an `Array<R>`, correlated by reading the
  outer row. `one` of several rows takes the first by the query's order.
- **Writes** share `query`'s words. `insert` takes every field but the generated ones
  (`Omit<R, G>`), and `onConflict`: `Fail` (the default), `Skip`, or `Replace(on: […])`. `update`'s
  `set` gives `Target<T>`s, assigned by `to`; `.now` is the column's value before the update.
  `update` and `delete` require `where`; `where: everything` says all rows.
- **Not in v1:** right and full joins, window functions, unions of queries, chained builders.

## 4. Conditions and SQL

- **Conditions** are `Expr<Bool>`: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `oneOf` (an array or a query
  of one column `value`), `includes`, `startsWith`, `exists`, with `&`, `|` and `~`. `Bool` columns
  are conditions. The first parameter is `self`, so `u.id.eq(3)` compiles too; docs show `eq(u.id, 3)`.
- **They mean what Ista's operators mean,** whatever SQL does with null: `eq(a, none)` is `is null`;
  `eq`/`ne` are null-safe where a side may be null, and plain `=`/`<>` where neither may; an ordering
  with a null is false; `~x` is true where `x` is null; a condition chosen as a column is never null;
  `oneOf` of an empty array is false.
- **Escape hatch:** `` sql`lower(${u.name}) = ${text}` `` is a fragment, its values columns or
  parameters; `.typed<T>()` makes it an `Expr<T>`, unchecked.
- **A fragment** is a list of parts: text, a parameter (JSON and its column type) or a table alias. No
  value ever becomes text, and names are quoted.
- **Aliases** are numbered, never named by the user: an alias is its query's depth and its place among
  that query's sources. A query gives its callbacks its depth as a context (`using{ depth: Int? }`),
  so one built inside a callback is one deeper; one built elsewhere starts at 0. Putting a source
  into another shifts the aliases it declared, never those it reads from outside.
- **Dialects:** `SQLite` and `Postgres`, one table of what differs. A statement is rendered when run,
  to `Statement { text, parameters, columns }`, each parameter and column with its type. Equal
  parameters share a placeholder, so a grouped expression repeated in `columns` is one expression to
  Postgres.
- **Decimals** are text in SQLite, exact. Ordering, arithmetic and aggregates over them there are an
  error when rendered, never a wrong answer.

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
- **From ista code:** `all` (every row), `first`, `count` for a query; `run` (rows changed), `all`,
  `first` (the changed rows) for a write; `transaction` for several. Each is a job.
- **In a transaction,** `Tx` has the same functions, live. `Tx.open(db)` gives live code one;
  `commit()` ends it, and releasing one not committed rolls it back, a panic or a cancelled job
  included. An `Err` from the block rolls back.
- **Once only.** A job runs at least once, so every write from ista code goes through one path:
  1. a key is drawn from `random` in the segment, so it is the same whenever the job runs again;
  2. the transaction first inserts the key into `_orm_done`. If it is there, the saved result is the
     answer and the work doesn't run. A second run at the same time waits on that insert;
  3. the work runs, its result is saved beside the key, and both commit together.
- **A lost connection** may hide whether a commit happened, so the job tries again with the same key,
  waiting longer each time, until it knows. A program wanting a limit races it in a `select`. A
  serialization failure is tried again the same way. Other errors are the caller's.
- **`DbError`:** `Constraint(kind, name)`, `Invalid(message)` (the database refused the statement),
  `Unsupported(message)` (the dialect can't say it), `Shape(message)` (a row that doesn't decode).
- **`forgetDone(before)`** deletes old keys. Nothing deletes them by itself: one deleted while its job
  may still run would let the write happen twice.

## 6. Host

Four live externs, `begin`, `execute`, `commit` and `dispose`, over a `Driver` seam that each database
implements: open a transaction, run a text with parameters, end it, name an error. Turning values to
and from the driver's, by column type, is per database too. `node:sqlite` and `pg`. The adapter knows
nothing of tables or queries.

## 7. Migrations

- **`changes(from: Schema, to: Schema)`** is a pure Ista function giving a list of typed changes, and
  `sqlOf(changes, dialect)` their SQL. SQLite rebuilds a table for what `alter table` can't do.
- **The command** `migrate generate` reads the `Schema` constant from the build (`--const`), compares
  it with the saved `schema.json` and writes `<n>_<name>.sql` and the new `schema.json`.
  `migrate apply` runs the files not yet in `_orm_migrations`, one at a time under a lock, and refuses
  when an applied file was edited.
- **Nothing is guessed.** A rename is said with `@Was`; without it, it is a drop and an add. A new
  required column needs `@Default`, or `generate` refuses. A file that loses data says so at its top,
  and `apply` runs it only with `--lose-data`.

## 8. Compiler fixes it needs

- **Key lists:** an array literal given for an `Array<K>`, `K: keyof(R)`, gives `K` its literals, as a
  rest parameter's arguments do. `pick`, `Replace(on:)` and `Index` over keys use it.
- **Contexts in constants:** a top-level `const` may call a function whose context's every field may be
  `none`, each being `none` there. A query built as a constant needs it.
- **Keys of a key set:** a key looped from `keyof(Pick<R, K>)` or `keyof(Omit<R, K>)` stands for one
  member of `keyof(R)`, so it is taken where `K in keyof(R)` is asked. §8.1 says so already.
- **Type arguments after any postfix operand:** `make().typed<Int>()` is a call, as `s.typed<Int>()`
  is. The escape hatch uses it.

## Decisions (human, 2026-12-24)

- **D1** `examples/orm` for now, rather than `packages/` or std. hosted-app doesn't move onto it: an
  example may import nothing of another.
- **D2** One call with named arguments, rather than a chained builder, columns declared as values,
  or SQL text as the main way.
- **D3** Annotated structs as the schema.
- **D4** `eq(u.id, 3) | gt(u.age, 30)` for conditions.
- **D5** A join is a source given to `from`, and names its own columns. Rejected: pairs,
  `fn((u, a))`, which nest at the third table.
- **D6** Writes follow the same style as queries.

Lead's defaults, open to the human: SQLite and Postgres both in v1; the alias numbering, null rules
and once-only protocol above.
