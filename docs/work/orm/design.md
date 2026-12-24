---
description: final state of the ORM example — schema structs, query/join/insert/update/delete values, SQL rendering, once-only durable writes, adapters and migrations; read before building or examining any phase of the orm task
status: active
applies_to: examples/orm
last_updated: 2026-12-24
tags: [orm, sql, durable, examples]
---

# orm: design


A typed ORM written in Istalang, for durable workflows, over SQLite and Postgres. It lives in
`examples/orm` for now (D1), so nothing in the toolchain or another example depends on it.
What today's language does and refuses, with the prototypes: `research/language-probes.md`; the
operators' prototype: `research/operators.md`.

## 1. Layout

```
examples/orm/
  README.md
  library/        the Istalang package `/lib/orm`
    schema/       annotations, column types, tableOf, Schema
    sql/          SQL fragments, dialects, rendering
    expressions/  Expr, expr, its operators, aggregates, Patch, the escape hatch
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
  `where: fn u: u.id == 3` is the same. It is this library's, since it names the context below; one
  function serves every number of parameters, no parameter by `&`.
- **One `Source<R>`:** a table, a query and a join are each a source of rows of `R`; `from`, `join`,
  `exists`, `in`, `one`, `many` and `oneOf` take what they need of it. A row's columns are read as
  fields, `u.age` being an `Expr<Int?>`, through a keyed `op_index`.
- **`query`:** only `from` is required. With neither `pick` nor `columns` it gives `R`. Also `offset`
  and `distinct`. With `groupBy`, `columns` is required and its second parameter gives `Each<T>`,
  which only an aggregate takes, so a column neither grouped nor aggregated doesn't compile.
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
  records the write through a keyed `op_setIndex` (§8.2); a generated column is no key of it. Reading
  `it.visits` is always the value before the update, whatever was written above. A column written twice
  keeps the last. Being code, it may write in an `if`; one that wrote nothing is an error when rendered.
- **`update` and `delete`** require `where`; `where: expr { true }` says all rows.
- **Not in v1:** right and full joins, window functions, unions of queries, chained builders.

## 4. Conditions and SQL

- **A condition** is an `Expr<Bool>`, made by `==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `not in`, `and`, `or`
  and `not` (§8.1), and by `startsWith`, `contains` and `exists`. `in` takes an array, or a query of one
  column. `Bool` columns are conditions. A column may stand on either side, and `18 < it.age < 65` chains.
  `where`, `on` and `having` also take a plain `Bool`, sent as a parameter.
- **Only what meets a column is SQL.** `min > 5` beside one is computed in Ista, and its value sent.
- **`Expr` is `@MustUse`,** so a condition left on a line of its own is warned of.
- **They mean what Ista's operators mean,** whatever SQL does with null, written so an index still serves
  the common case:
  - `a == none` is `is null`; `a == b` is plain `=`, and null-safe only where both may be null;
  - `a != b` is null-safe where either may be null; an ordering with a null is false;
  - `not x` is `x is not true`, and a condition chosen as a column is `x is true`;
  - `in` of an empty array is false.
- **Computed values:** `+`, `-`, `*`, `/` over numbers, with a value on either side, and `+` over text.
- **Escape hatch:** `` sql`lower(${u.name}) = ${text}` `` is a fragment, its values columns or
  parameters; `.typed<T>()` makes it an `Expr<T>`, unchecked.
- **A fragment** is a list of parts: text, a parameter (JSON and its column type) or a table alias. No
  value ever becomes text, and names are quoted.
- **Aliases** are numbered, never named by the user: an alias is its query's depth and its place among
  that query's sources. A query gives its callbacks its depth as a context (`using{ depth: Int }`), which
  `expr` passes on, so one built inside a callback is one deeper; one built elsewhere starts at 0. Putting
  a source into another shifts the aliases it declared, never those it reads from outside.
- **Dialects:** `SQLite` and `Postgres`, one table in `sql/` of all that differs: quoting, column type
  names, identity, how a value crosses, what `alter table` can do. Rendering, both drivers and migrations
  read it. A statement is rendered when run, to `Statement { text, parameters, columns }`, each
  parameter and column with its type, a nested row's inside its own. Equal parameters share a placeholder,
  so a grouped expression repeated in `columns` is one expression to Postgres.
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
- **One way to write:** `run`, `all` and `first` of a write are a `transaction` of that one statement, over
  `Tx`'s own functions.
- **From ista code:** `all` (every row), `first`, `count` for a query; `run` (rows changed), `all`,
  `first` (the changed rows) for a write; `transaction` for several. Each is a job.
- **In a transaction,** `Tx` has the same functions, live. `Tx.open(db)` gives live code one;
  `commit()` ends it, and releasing one not committed rolls it back, a panic or a cancelled job
  included. An `Err` from the block rolls back.
- **Once only.** A job runs at least once, so every write from ista code goes through one path:
  1. a key is drawn from `random` in the segment, so it is the same whenever the job runs again;
  2. the transaction first inserts the key into `_orm_done`. If it is there, the saved result is the
     answer and the work doesn't run. A second run at the same time waits on that insert;
     Migrations create it (§7); where it is missing, the error says to run `migrate apply`;
  3. the work runs, its result is saved beside the key, and both commit together.
- **A lost connection** may hide whether a commit happened, so the job tries again with the same key,
  waiting longer each time, until it knows. A program wanting a limit races it in a `select`. A
  serialization failure is tried again the same way. Other errors are the caller's.
- **`DbError`:** `Constraint(kind, name)`, `Invalid(message)` (the database refused the statement),
  `Unsupported(message)` (the dialect can't say it), `Busy` (another
  process held SQLite past the driver's timeout), `Shape(message)` (a row that doesn't decode).
- **`forgetDone(before)`** deletes old keys. Nothing deletes them by itself: one deleted while its job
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
  rollback(): Promise<void>;
  release(): Promise<void>;
}
```

- **A `Cell`** is what the dialect table says a column type crosses as; a driver converts nothing else.
- **A driver throws a `DriverError`** of one kind: `constraint`, `invalid`, `busy`, `lost` (whether a commit
  happened is unknown) or `serialization`. The externs make a `DbError` of it, or try again (§5).
- **SQLite** (`node:sqlite`) is synchronous, so two transactions of one process would block each other and
  fail. Its driver queues them per file: `begin` waits its turn, and the busy timeout is for other
  processes. Reads outside a transaction use a second connection, in WAL mode.
- **Postgres** is `pg`, a pool of connections.

## 7. Migrations

- **`changes(from: Schema, to: Schema)`** is a pure Ista function giving a list of typed changes, and
  `sqlOf(changes, dialect)` their SQL.
- **`migrate generate`** reads the `Schema` constant from the build (`--const`), and runs a small Ista
  program of the library, through `istalang/live`, that compares it with the saved `schema.json` and
  gives the SQL. It writes `<n>_<name>.sql` and the new `schema.json`.
- **`migrate apply`** creates `_orm_done` and `_orm_migrations` where missing, then runs each file not yet
  in `_orm_migrations` in a transaction of its own that first takes the lock (SQLite's `begin
  immediate`, Postgres's `pg_advisory_xact_lock`) and looks again. It refuses when an applied file was
  edited. A schema's comparison never sees an `_orm_` table.
- **SQLite rebuilds a table** for what `alter table` can't do. With foreign keys on, dropping the old table
  silently deletes the rows that refer to it by `on delete cascade`, and turning them off inside a
  transaction does nothing. So such a file says so at its top, and `apply` turns them off before `begin`,
  runs `foreign_key_check` before the commit, and turns them on after.
- **Nothing is guessed.** A rename is said with `@Was`; without it, it is a drop and an add. `@Was` counts
  only while the saved schema has the old name and not the new, so it may stay. A new required column
  needs `@Default`, or `generate` refuses. A file that loses data says so at its top, and `apply` runs it
  only with `--lose-data`.

## 8. What it needs of the language

### 8.1 Operators that record

A type of a module's own may give the operators below another meaning: building something, as an SQL
condition, rather than comparing.

| Operator | Function |
| --- | --- |
| `==`, `!=` | `op_equal`, `op_notEqual` |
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
- **A recording type** is one with any of them. On it none of the nine keeps its built-in meaning: one it
  doesn't declare, or not for the other operand, is an error, never a comparison of fields.
- **Either side.** Where the left operand's type records, its functions decide. Else, where the right's
  does, the operator is flipped, as Python reflects one: `3 == c` is `c == 3`, `18 < c` is `c > 18`,
  `flag or c` is `c or flag`. Both operands are computed, left first, always: there is nothing to
  short-circuit on. So the right operand of a recorded `and` or `or` reads no fact its left would teach.
- **Chains** are their links joined by `and`, as today, so they record.
- **`x in c`** gives what `includes(c, x)` does, a `Bool` or a recording type's value; `x not in c` is `not`
  of it.
- **A union holding a recording type** isn't one. `==` takes it only against `none`.
- **In generic code** `==` on a `T` compares, whatever `T` is: `xs.includes(e)` over recorded values compares
  their fields. It is in the spec, and not caught.
- **Not overloadable still:** `is`, `??`, `=`, `.`, patterns.

Rejected: an annotation on the type, which the result's type already says; operators redefined only
inside a lambda, `Int`'s too, which changes what ordinary code there means; mirrored overloads for the
right side, which clash, and one over `T | Expr<T>`, which can't infer `T` from two columns
([research/operators.md](research/operators.md)).

### 8.2 Keyed writes

- `x.k = v`, where `x` has no field, getter or method `k`, is `x["k"] = v`, as reading `x.k` is `x["k"]`,
  through an `op_setIndex` whose key is a member parameter, `K in keyof(R)`. Overloads may give a key
  several types of value. A key it doesn't serve is an error listing those it does.
- `op_setIndex` may take its container by value, for one that holds a handle to what it changes; then `x`
  needs no `let`. By `&`, it is as today.
- `x.k += v` is `x.k = x.k + v`, as today.

### 8.3 Two gaps

- **Key lists:** an array literal given for an `Array<K>`, `K: keyof(R)`, gives `K` its literals, as a
  rest parameter's arguments do. `pick`, `Replace(on:)` and `Index` over keys use it.
- **Contexts in constants:** a top-level `const` may call a function whose context's every field may be
  `none`, each being `none` there. A query built as a constant needs it.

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

Lead's defaults, open to the human: a plain `Bool` as a condition, rather than an `everything`; SQLite and Postgres both in v1; the alias numbering, null rules
and once-only protocol above.
