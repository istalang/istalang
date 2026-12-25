---
status: done
---
PHASE p4b — done

SHIPPED: a write from ista code happens exactly once and gives its result however it is interrupted, on SQLite and on Postgres: its connection
lost or the database down at every step, before it and after; the same write run twice at once, in one process and in two; its process killed
(`SIGKILL`) at every step and every commit of its workflow. An `Err`, a panic and a write no longer waited for write nothing and give their
connection back. `Tx.open` in live code gives each `DbError` as itself. `shop/main.ista`, a durable purchase, by `ista run` with `DATABASE_URL`
alone. README: errors, the shop.

DEVIATED (agreed by hana):
- A live run that panics gives back what it has of its host (spec §12, §17.2; `src/runtime`): the host values it holds are released, what it
  still awaits is cancelled, a value it accepted but hadn't taken is told unused through `onCancel`. A panic disposed nothing before, so a job
  that panicked kept its connection for good. A persistent instance still stays frozen.
- `environment.ts` was taken from P5a as it was.

PLAN IMPACT:
- P5b: the shop's `main` must call `requireMigrated` first. Run before its tables exist, it now keeps `Err(Invalid(… migrate apply))` as the
  purchase's result in `saved`, and fails for good. Test it as run, migrate, run, on one store (`test/examples/orm-shop.slow.test.ts`).
- P3, P5b: tests of running share `running/users.test-kit.ts`; `host/unreliable.test-kit.ts` interrupts any step (`interrupt`, `once`);
  `newDrivers()` of SQLite's and Postgres's kits gives a driver a process; `startOf(program, name)` a start's key.
- An extern making a host value takes its resolver, and registers `onCancel` once the value is made: `connect` in `host/database.ts`.
- SQLite waits for another process's writer by asking again, so the event loop goes on.

DEFERRED: none
DEBT FILED: two, both paid.

QA (zinina), verbatim, before the merge of P5a: "QA p4b: PASS (verdict approve). No violations. examples/orm nightly (SQLite+Postgres) and shop
slow test pass; 4 concurrent shop processes on each DB wrote exactly 4 orders. Added 2 tests (several writes under crashEveryAwait; write
cancelled while queued): every-step/once test-kits, 2 commits". After it: approve recorded on the merged branch.

REVIEW (zukuma), verbatim, last: "VERDICT: approve. Both sides of each conflict are kept, and the shop's test makes its tables as a user does. No
debt of my findings is left open. [Integration] The shop's `main` doesn't call `requireMigrated` […] The plan gives this to P5b, so it blocks
nothing here. [Optional] `orm-migrate.slow.test.ts` (P5a's) and `orm-shop.slow.test.ts` each find the shop and run the built `ista` in it their
own way […] an async variant beside `istaProcessWith` would serve both."
Its earlier findings, all fixed, each with a test failing without its fix: a connection still opening as a run panics leaked; a SQLite turn let
go of just as it came blocked every later writer; a host's failure to release hid the panic.

RISK:
- `runtime`'s change reaches every host extern that gives a host value: `onCancel` may now follow a `tryResolve` that gave true.
- `ista run migrate` takes about 9 s, nearly all compiling (decisions.md, the cost of constants).
- The whole slow tier and `verify` weren't run; build, typecheck, lint, knip, cohesion, citations, the quick suite, the ORM's nightly tests and
  the slow tests of the ORM and the examples were, on the merged branch.
