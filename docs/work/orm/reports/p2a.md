---
status: done
---
PHASE p2a — done

SHIPPED: tables read off structs in constants; `createTables`; `insert` with `onConflict`; both dialects' SQL; the host seam and the SQLite
driver; `Tx`; `Database.run`, `all`, `first` and `transaction`, each write happening once; the shop's schema; README.

DEVIATED (each agreed by hana):
- `Schema.of([users, teams])`, not `[users.info, …]`: a field of a constant is no compile-time value.
- `@DefaultValue{fn(): 0}`, not `{0}`: a value typed by itself was read as none when of an unexpected type.
- `Statement.columns` and `ResultColumn.optional` dropped, nothing reading them. `DbError` is in `sql/errors.ista`; `Table` and `Column` are in
  `schema/annotations.ista`.
- `Connection` has no `rollback`: `release` does it. A session begins once.
- A database error the driver doesn't know is `unavailable`, or `uncertain` in a commit, never `invalid`: a write goes on trying.
- A required reference to the table's own generated key is refused.
- A circle of references is closed on Postgres by a late foreign key, not by a column added later.

PLAN IMPACT:
- P2b, P3: the one function that runs SQL and reads rows is `Tx.perform(sql, columns)` (`running/transactions.ista`), which also fails the
  transaction for a refusal. `chosenOf` and `resultOf` (`statements/writes.ista`) choose a table's columns; `Part.Chosen` is what a chosen value
  needs, `Part.Refused` what a statement can't say.
- P2b: a method comes with its type only from the type's own module, so `db.all(query)` in `running/queries.ista` must be imported by name.
- P2b: generic code meeting `T - None` where `T` is `Json` has no codec: encode as `T`.
- P4a: the Postgres SQL is tested as text here. By hand, on a real one: every `create`, the late references, a default of each type, and times to
  both ends of their range. Start with a rerun after a commit. `once.test.ts` and `values.test.ts` take a driver. Unknown errors default as
  above, but only those the library raises: a `TypeError` must fail loudly.
- P1b, P4b: the externs are keyed `/pkg/…` as the library sees them; `databaseExterns({ main: driver })` reads no `DATABASE_URL` yet.
- P5: tables are created whole, in any order; there is no step that adds a column to close a circle. `tableSql(table, before, dialect)` gives
  the statements of one: the table, its indexes, and on Postgres the references of `before` that waited for it. A reference still waiting when
  a list of creates ends must be refused there; `Schema.of` refuses it here. An index's name is `indexName`'s, cut and told apart by a hash past
  Postgres's 63 bytes. `librarySchema` is `_orm_done`'s.

DEFERRED: none
DEBT FILED: one, a compiler crash, fixed on feat/orm and ticked

QA (vurake, last):
p2a re-QA of 9f3be67f3a: approve. 500 random circular schemas (4273 references) create on SQLite and real Postgres with zero errors and no foreign key lost; examples/orm 57/57, tsc + biome clean. For you, non-blocking: design.md §7 "Order of tables" still says a table is created after those it refers to, closing columns added by AddColumn, one function ordering for createTables and generate. That function is gone, so update §7 (P5a builds on it) or decisions.md.

REVIEW (ribe, last):
REVIEW: phase p2a, recheck of 9f3be67f3a. VERDICT: approve. One mechanism now: tables are created whole, a reference that comes too early waits only on Postgres, and the walk that exploded is gone. 355 lines out, 76 in. I read tableSql, _isEarly, _waitingFor and _requiredCircle and found no hole. Before merging: (1) QA ran its circular schemas on a real Postgres against the code before this commit, so have it rerun them; our tests only read the Postgres SQL as text. (2) design.md section 7 "Order of tables" must say the same on feat/orm before P5a starts. Nit: the test names throughAnAddedColumn and creation-order.test.ts still describe the old design. Ran: examples/orm 57/57 vitest, 22/22 .ista (existing dist). Not run: typecheck, lint, full verify, Postgres. As before, a second witness: decide for yourself.

RISK:
- While SQLite waits for another process's lock, up to 5 s, the whole event loop waits, `node:sqlite` being synchronous.
- `_orm_done` grows until P3's `forgetDone`.
- P2b may rename `sql/creation-order.test.ts` and its `throughAnAddedColumn`, named for an order that is gone.
- The full `verify` wasn't run: typecheck, lint, cohesion, knip, the example's tests and `other-examples.slow` were.
