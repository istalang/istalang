---
status: done
---
PHASE p2b — done

SHIPPED: `query` over a table or another query (`pick`, `columns` or whole rows; `where`, `orderBy`, `limit`, `offset`, `distinct`), with
conditions in Ista's own operators, `in`, `exists`, `startsWith`, `contains`, `+ - *`; `all`, `first` and `count` of a query on a `Database`
and a `Tx`. A condition keeps the rows Ista itself keeps, held by a property over generated rows and conditions, on SQLite and on Postgres.

DEVIATED (each agreed by hana):
- Text is ordered by code point, as §4 says and both databases do; Ista orders by UTF-16. They differ only for an emoji against U+E000–U+FFFF.
- `not x` is written `not (x)` where x is never null, so Postgres serves `x != none` by an index.
- A read runs on a `Connection` (`running/connections.ista`), not on a `Tx`; a write's saved result is read by a `query`, not a fragment.
- P4b's part of this: the property already runs on Postgres (`expressions/meanings.nightly.test.ts`).

PLAN IMPACT:
- P3, layout: `expressions/expr.ista` has `Expr` and its operators; `Expr.nulls` says what a null means (`Impossible`, `MeanNone`, `MeanFalse`),
  and `self.value()` is the SQL to read it as a value. `statements/sources.ista` has `Source`, `Row`, and `numbered`, the one function that
  gives aliases their levels. `statements/chosen.ista` has `Chosen`, what any statement gives back, with `crossing` (its SQL) and `heldBy` (its
  result columns): `update`, `delete`, joins and nested rows go through it.
- P3: `Row._index` and `Part.Alias(level, index)` are there for a join's sources; `query` always declares index 0. A new source is a `Source<R>`.
- P3: `distinct` wraps the distinct rows in a query of their own, so it takes a grouped query as it is. `weighed(type)` marks an ordering or
  arithmetic, an error where the dialect has none for the type: aggregates need it.
- P3: what is a method of `Row` hides a column of its name, so `fieldOf(row, field)` is none.
- P3: a call's functions are found through every argument's type, so `running/queries.ista` is exported by `statements/query.ista`, and
  `db.all(query)` needs no import. The same works for a new statement kind.
- P3, P4b: a literal `[]` on the right of a recorded operator has no type: `it.age in []` is an error, an empty array of a known type isn't.
- P4b, P3: `library.test-kit.ts` has `startsOn(program, made)`, `created` (the text of a program's `_created(schema)`), and
  `sql/said.test.ista` what a fragment says in a dialect.
- P4b, P5a: a row holding an infinite number is `Invalid`, for every driver (`host/database.ts`).
- P5a: nothing here matches `ColumnType` whole, so `Other(name)` breaks nothing.

DEFERRED: none
DEBT FILED: none

QA (sevame), verbatim, last: p2b recheck: pass (approve) at 32da302a47. The overflow read is now Err(Invalid), README matches, the property-kit split
is clean. Ran: examples/orm 112/112, Postgres query-runs + meanings nightly pass, biome, typecheck, cohesion. Nothing open.
Before it, its one finding, fixed: reading an infinite number computed by SQLite panicked instead of giving an `Err`.

REVIEW (muhize), verbatim, last: p2b re-examined at 32da302a47: approve. Refusing an infinite cell in database.ts is the right place: one rule for
every driver, where a Json could not carry it. The kit is split and its literal is whole again. The quick tests of examples/orm, tsc of the
examples, cohesion, biome lint and depcruise pass here; I did not run the Postgres nightly tests or ista test on this commit.
Not blocking:
- The quick run warned of two slow tests, over a third of their 20 s limit: the property in meanings.test.ts (7.4 s) and the first case of
  query-refusals.test.ts (8.2 s, which includes the first check of the library). Other work on this machine may have slowed them, so measure
  on a quiet one, then slice or speed up if it stays.
- design.md §5 step 2 (line 239) still says "read by a fragment".

RISK:
- The two slow tests above, on a busy machine.
- An `in` over a very long array sends a parameter each, and a database takes a limited number (65,535 on Postgres).
- An optional filter that is absent gives `where ?1`, a true parameter: right rows, and pinned, though not "no SQL" to the letter.
- The full `verify` and the slow tier weren't run; typecheck, lint, knip, cohesion and the quick tests of the examples and `test/` were.
