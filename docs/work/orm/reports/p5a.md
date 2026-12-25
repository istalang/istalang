---
status: done
---
PHASE p5a — done

SHIPPED: `ista run migrate -- apply` and `-- sql NAME --dialect …`; `Op`, `State`, `stepped`; each operation's SQL in both dialects; `describe`;
`requireMigrated`; the library's own migration `orm/0001_done`; the shop's `migrate` program with a hand-written `m0001_initial`; the host
modules `environment.ts` (`DATABASE_URL`) and `files.ts`.

DEVIATED (1–4 agreed by hana):
1. A fourth extern, `print`: Ista has none, and `ista run` prints an outcome as JSON.
2. On Postgres every reference is a named constraint, added once its target is there, unique and of its type, and dropped when that ends;
   `sql/creation.ista` does it too. SQLite says it with its column.
3. `ColumnType.Other(name)`: a type no field makes, as `describe` finds one.
4. A migration's SQL is written from the tables the applied migrations give, not all before it in order.
5. From the review: before SQLite rebuilds a table, `apply` refuses where the table has a column, an index or a trigger that no applied
   operation made. Foreign keys are off only where a migration rebuilds or drops a table.
6. A column's type may only widen (`widens`, `schema/shapes.ista`): Bool to Int, Int to Decimal or String, Decimal to String.
7. A name longer than Postgres's 63 bytes, and an optional key, are refused, in a schema too (`schema/soundness.ista`).
8. In `src/`: a check no longer crashes over a program that lost a module (`structures/memo/entries`, `GoneRead`).

PLAN IMPACT:
- P5b: `migrate(schema, …)` doesn't read `schema` yet; that is `generate`'s. `asFound(state, dialect)` is a state as `describe` gives it back:
  compare those for `check` and `--baseline`. Two states for `generate` need no such step.
- P5b: a possible change of type is `widens`; what a table can't be is `unsound`, and tables together `clashing`; a reference that can't hold,
  `unheld`. `Err` texts hold no final period: `migrate.ista` adds it.
- P5b: a file is `migrations/m<name>.ista`, its migration named `<name>`; `_requireListed` checks `all.ista` by that. `filesIn` is the one file
  extern so far.
- P5b: a text column without `collate "C"` is `Other("text")` on Postgres. `describe` leaves out references over several columns, partial
  indexes and indexes over expressions, and doesn't say `strict`.
- P4b: `host/environment.ts` reads `DATABASE_URL`; list it for the shop's program, and call `requireMigrated` once P5b says so.
- P3, P4b: `Connection.open(db)` and `Tx.begun(on)` are how a connection and its transaction are made. `on.all(query)` reads on a connection.
- All: a driver's `execute` takes one statement a text, and refuses two on both databases.

DEFERRED: `generate`, `check` and `--baseline`, to P5b.

DEBT FILED: one, a slower check, paid on feat/orm.

QA (ruzuno): p5a QA VERDICT: pass (56d17db668). examples/orm 251/251 with nightly, tsc + biome clean. I added one assertion (statement
between two comments is refused) in library/host/driver.test-kit.ts, uncommitted: please commit it. First round: 4 violations (two statements in one
text half run on SQLite, a trigger in another case lost, a key of negative numbers counted, a text default read as a moment), "all 4 violations fixed;
SQLite apply now waits too".

REVIEW (ravuse, last): p5a recheck of 56d17db668: approve. Both notes are fixed. The comment match is linear now: 5000 block comments before a
second statement take 0.2 ms, and it is still refused. The SQLite driver and migrations quick tests pass (48). My queued second run of the ORM
tests at f2045ad6d1, SQLite and Postgres, passed too (251). Not run: verify, lint, ista check, the slow tier.

RISK:
- `apply` waits for ever for a transaction that never ends, logging a warning each time on SQLite; on Postgres it says nothing.
- While SQLite's driver waits for a lock, up to 5 s, the whole process does.
- A table dropped and made again while rows refer to it: Postgres refuses at the creation, SQLite at the migration's end.
- The whole `verify` wasn't run: build, typecheck, lint, cohesion, knip, citations, the quick suite (13,435) and the slow tests of `test/examples`
  and `src/cli` were, before the last two small changes.
