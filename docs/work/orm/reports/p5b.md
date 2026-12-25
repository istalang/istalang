---
status: done
---
PHASE p5b — done

SHIPPED: `ista run migrate -- generate` with `--name`, `--rename`, `--drop`, `--check` and `--merge`; `-- check`; `-- apply --baseline NAME`.
The shop's migration is written by it, and its `main` calls `requireMigrated` first: run too early it stops and keeps nothing, and it sells once
migrated, on one store.

DEVIATED:
- The externs are three: list a folder, write a module (laid out by `istalang/formatter`), print. Nothing reads a file: `all.ista` is written anew
  from the migrations the program has. design.md §1 (`files.ts`) and §7 ("read a text file, write one, list a folder") still say reading; yours.
- A change of a table's primary key is refused, no operation making one: design.md §7 doesn't list it.
- `--baseline` records the library's own migrations only where its tables are there, as they should be; where none is, the next `apply` makes them,
  and one made otherwise is refused. design.md says "that migration and those before it".
- `check` also fails for a migration the database was given that the program doesn't have.

PLAN IMPACT:
- `differences(has, wants)` (`migrations/differences.ista`) is the one comparison; `isUnfilled` and `widens` (`schema/shapes.ista`) the one say on
  what a column may become, for `generate` and for replaying alike. `widens` now holds of a type and itself.
- `inWords` (`sql/errors.ista`) gives a result with its error in words. `migrations/tables.test.ista` has tables for tests.
- The random tables of P5a's property had a name of 65 bytes, refused since its rule of 63, so four cases in five tested little; it is 63 now, and
  the property still holds on both databases.

DEFERRED: none

DEBT FILED: one, a column type named in two places, paid once P3 was in.

QA (zorido), verbatim: p5b QA VERDICT: pass (verdict recorded). VIOLATIONS: none. E2E TESTS ADDED (commit 6af7f81efc): command.test-kit.ts: two
tables swapping names by --rename, over rows and references (SQLite + Postgres); generate.test-kit.ts: tables new in the second schema now refer to
each other (the property only had self-references among new ones). Ran: migrations command+generate tests incl. nightly (59 pass), slow orm-migrate +
orm-shop (12 pass). Throwaway probes, no failures: random independent schema pairs (SQLite 400, Postgres 150), table swap / case-only rename / reused
and dropped-target names over rows on both, default literals round-trip. UNCOVERED: full verify (lead's). ROOT CAUSES: none.

REVIEW (felove), verbatim, last: p5b at 6af7f81efc: approve. Tests only; the swap checks rows and the reference, and a new table referring to one not
made is still settled to no reference. Ran command.test.ts and generate.test.ts on SQLite (38 pass), not Postgres nightly. Nothing new from me.
Its first round, all fixed: the rules of a column, a migration's file name and "there is no migration" each written twice or more, test tables
declared again, a changed key swallowed; and a baseline that took a library table of another shape, after which `apply` could never work.
At the head, every phase merged in (e37546b250), both approve again: QA with examples/orm 416 passing on both databases and the slow orm-migrate and
orm-shop; the reviewer with the library's 114 Ista tests and the quick ones of migrations/.

RISK:
- What a `Sql` or `Run` of a merged branch touches is unknown to `--merge`; the README says what it compares.
- A baselined migration's `Sql` and `Run` never ran there; said in the README.
- The whole `verify` wasn't run; the last run, with every other phase merged in, was build, typecheck, lint, knip, cohesion, citations, the ORM on both
  databases, the quick suite, and the slow tests of `test/examples` and `src/cli`.

## Reopened: what the merge review found

SHIPPED:
- **One replay** (`migrations/replay.ista`): `stepsOf` gives each operation with the tables before and after it, `replayed` also refuses an end
  that can't be. Finding a state, planning an apply and trying a migration being made all read it.
- **An apply that would reach an impossible state is refused**, with nothing of it done: "0002_a can't end so: users.team refers to teams.code, ….
  This database was given 0003_b first, and 0002_a was written without it: if no database has 0002_a yet, name 0003_b in its after, and write its
  operations for the tables as they then are". The README says it under "Applying them". The review's case is a test on SQLite and Postgres
  (`edge-migrations.test-kit.ts`), which also does what the message says and applies; without the check it gave `Ok`.
- **`Tx` holds its `Connection`**; `connection()`, `perform` and `failed` of it are gone: `tx.connection.perform(…)`.
- **The stale comment** in `migrations/apply.ista`: the second's rest stays, for a driver told to wait for no time would be asked without one.

DEVIATED: none.

RISK: where some databases took `0002_a` first and others `0003_b`, no edit of the migrations suits both, and one kind is brought round by hand. The
README says so; `--merge` refuses such a pair before it gets there.

Checked: typecheck, lint, knip, cohesion, citations; the slow tests of `test/examples` (66); `examples/orm` with its nightly tests on SQLite and
Postgres (432); the library's own tests (114). Not run: the whole `verify`.

QA (zorido), verbatim: p5b recheck (HEAD 2058cc01ea): pass, verdict recorded. examples/orm incl nightly 418 pass, slow orm-migrate + orm-shop 12
pass. No violations.

REVIEW (felove), verbatim: p5b at 2058cc01ea: approve. One replay now serves stateAfter, planOf and generate, so apply refuses an end that cannot be,
as generate does; Tx holding its Connection removes three forwarders and no old use is left. I missed the two replay loops and the unchecked end in
planOf in my earlier rounds. Ran examples/orm/library quick vitest (254 pass, SQLite) and its ista tests (114 pass); the shop checks clean. Not run:
Postgres nightly, slow tier, verify.
