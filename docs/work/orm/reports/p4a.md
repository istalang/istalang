---
status: done
---
PHASE p4a — done

SHIPPED: `postgresDriver('postgres://…', { connections, timeout })` over `pg`; every guarantee of P2a tested on SQLite by day and on a real
Postgres 18.7 (`embedded-postgres`) in `*.nightly.test.ts`, which neither project of `vitest.config.ts` runs unless `ISTA_NIGHTLY=1`.

DEVIATED: none

PLAN IMPACT:
- P4b: a test over any database is a function of a `*.test-kit.ts` taking a driver: `testDriver` (`host/driver.test-kit.ts`), `testWrites`,
  `testValues`, `testInserts`. Add there, and it runs on both. `runtimeOver(driver)` (`library.test-kit.ts`) is a runtime over one;
  `(await postgresServer()).newDriver()` a driver of a new database, closed with its test; the server can be stopped and started.
- P4b: what a driver throws, and that an unknown error is a connection lost, is `host/failures.ts`; a driver gives only what its codes mean.
- P4b, P2b: never assume an id: Postgres counts one for a transaction rolled back.
- P4b: `Constraint`'s `name` is the database's own: `users_email_key` on Postgres, `users.email` on SQLite.
- P5a: an error about the statement, `drop table` of one others refer to included, is `Invalid` on Postgres. A connection is reset
  (`rollback`, `discard all`) as it is let go of, so an advisory lock of a session's ends with it.
- By hand: `ISTA_NIGHTLY=1 npx vitest run --project quick examples/orm`, about 25 s.

DEFERRED: none
DEBT FILED: none; the merge marks committed in debts.md are out.

QA (tuzale): p4a QA: pass (approve recorded). No violations. ISTA_NIGHTLY=1 vitest quick examples/orm: 142 green, SQLite+Postgres; without it
no nightly file is listed. I added tests, commit 36a4c2f84a: floats inside JSON, inserts of no rows, all creation orders on Postgres.

REVIEW (nazego, second round): VERDICT: approve. All three QUALITY and all four CORRECTNESS findings are fixed: one contract test for both drivers
(`host/driver.test-kit.ts`), one failure policy (`host/failures.ts`), one test setup (`runtimeOver`, `newDriver`). The statement errors are
`invalid`, three of them tested on the real server. 57014 staying a retry is well argued. `rollback` and `discard all` on release; search path,
advisory lock and a caller's own `begin` are tested. Nightly files left out of both projects; closing twice is tested on both databases.
Deleting the regex model loses little: `creation.test.ista` pins the text daily, and the nightly test creates the tables.
QUALITY, CORRECTNESS, debt: nothing left to report. ARCHITECTURE DOC: nothing here makes it untrue that I found.

RISK:
- A statement past the server's `statement_timeout` is tried again for ever in a once-only write, on purpose: the insert of its key may be what
  waited, for a run about to commit.
- Postgres keeps no time before 4714 BC; it is `Invalid`, where SQLite keeps it.
- `embedded-postgres` adds about 330 MB to an install of the examples.
- `verify` and the whole `test:nightly` were not run; build, typecheck, lint, knip, cohesion and the quick tests of `test/` and the examples were.
