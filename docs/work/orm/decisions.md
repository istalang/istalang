---
description: decisions made on Arash's behalf while the orm task ran on autopilot; read to review them
status: active
applies_to: orm task
last_updated: 2026-12-25
tags: [decisions, orm]
---

# Decisions made on autopilot

From 2026-12-25. Arash approved the plan and asked for autopilot to the end, with every final test passing and no merge into `main`.

## A schema takes its tables, not their `info`

- **Question:** `Schema.of([users.info, teams.info])` can't be a constant: a field of a constant is no compile-time value.
- **Decided:** `Schema.of([users, teams])`, which takes any table by a small trait. Shorter to write, and it is a constant.
- **Alternatives:** a function called at each use; letting the compiler read a constant's field, more work than it's worth here.
- **Where:** `design.md` §2, P2a.

## A wrong item of a list is reported at the item, for every bound

- **Question:** P1's rule for `pick(user, ["id", "nme"])` could be for keys alone, or for every bound; the latter moves two existing tests' errors from the call to the item.
- **Decided:** every bound. `some(["draft", "nope"])` for a status is the same mistake as a wrong key.
- **Alternatives:** keys alone, which keeps the plan's "no existing test changes" whole at the price of two rules.
- **Where:** P1, two conformance markers.

## Narrowed generic values: an error in place of a compiler crash

- **Question:** P2a found a crash of `ista check`: generic code passing on what `case known:` leaves of a `T?`, with `T = Json`.
- **Decided:** fixed on the task branch, for every trait: the instantiation is an error (5157), with a way out, `json.stringify<T>(known)`. A constant's call with such a mistake no longer crashes either (5156 did too).
- **Alternatives:** running `T`'s own function for the narrowed type: instances are kept by their types alone, so two would share a key.
- **Where:** spec §8.2 "What a test leaves", `noted-checks/narrowed-traits.ts`.

## Two function types that shared a saved key get their own

- **Question:** `(fn() -> A) | B` and `fn() -> A | B` were spelled alike in an extern's saved key, so one could be taken for the other. Fixing it changes saved keys.
- **Decided:** fixed now, in P1b. Only keys whose types hold a function in a union, or an `any` in a meet, change; 0.1 has no released data to keep.
- **Alternatives:** leaving it, and reading keys wrongly for a linked package's hosts.
- **Where:** `src/definition/keys/extern-key.ts`.

## A default is written `@DefaultValue{fn(): 0}`

- **Question:** `@DefaultValue{0}` is found only when its type is one of those `tableOf` thinks to look for, so a wrong one, `[1]` on an `Array<Float>`, was silently no default.
- **Decided:** a function giving the value, as `@References{fn(): …}` already is. Any value is found, and a wrong one is an error.
- **Alternatives:** keeping `@DefaultValue{0}` with a guessed list of types, which misses mistakes; a JSON value, which loses types.
- **Where:** `design.md` §2, P2a.

## Smaller changes from P2a's review

- A statement no longer carries its result columns to the host, which never read them; `DbError` lives in `sql/`; each SQLite caller has its own connection. `design.md` §1, §4, §6.

## An unknown database error is retried, not given up on

- **Question:** what a driver makes of an error it doesn't know, such as a file gone read-only.
- **Decided:** "unavailable" (or "uncertain" during commit), so a once-only write keeps trying, as with a database that is down. A mistake of the driver's own code fails loudly.
- **Alternatives:** "invalid", which gives up on a write that may have been stored.
- **Where:** P2a, then P4a.

## A required column referring to its own table

- **Decided:** fine for a key the program gives, since a row can refer to itself; refused for a generated key, as no first row could go in.
- **Where:** `Schema.of`, P2a.

## Tables that refer to each other are created whole

- **Question:** for `users.team_id` and `teams.owner_id`, the plan held one optional column back and added it afterwards. It took 124 lines and got very slow with many circles.
- **Decided:** each table is created whole, in any order. Postgres adds the reference as soon as the table it names is there; SQLite needs nothing. A migration then just says "create users, create teams".
- **Alternatives:** keeping the ordering, with a faster walk.
- **Where:** `design.md` §7, P2a; P5a and P5b use the same.

## Tests install a real Postgres: 330 MB

- **Question:** the approved plan's `embedded-postgres` adds about 330 MB to `npm install` of the repo.
- **Decided:** kept as planned, so the nightly tests need nothing else installed. Yours to undo if installs matter more.
- **Alternatives:** a Postgres each machine installs itself, or one in Docker.
- **Where:** `examples/package.json`, P4a.

## Four details of applying migrations

- **Printing:** Ista has no `print`, so `migrate sql` and `apply` write their lines through a small host function. The alternative was `ista run`'s own output, JSON with every quote escaped.
- **References on Postgres** are added by name, `users_team_id_fkey`, as soon as both tables are there, by one rule for every operation. A rename keeps the name in step.
- **A column type no field makes,** such as `varchar` in a database changed by hand, is `Other("varchar")`, so `check` can say it.
- **SQL is written from what this database has,** so after two branches merge, rebuilding a table on SQLite keeps the other branch's column.
- **Where:** `design.md` §4, §7, P5a.

## `ista run` prints nothing for a program that gives nothing

- **Question:** a `main` returning `Unit` ended its output with a line `null`, so `ista run migrate -- sql … > file.sql` wrote it into the file.
- **Decided:** it prints nothing. A `none` still prints `null`.
- **Alternatives:** leaving `null`, which every such program's output ends with.
- **Where:** spec §17.3, `src/cli/commands/run.ts`.

## Order of emoji and rare characters: a question for you

- **Question:** Ista orders text by UTF-16 unit, a database by code point. They differ only between a character past U+FFFF (an emoji) and one of U+E000–U+FFFF: `"🙂" < "￮"` is true in Ista, false in both databases.
- **Decided:** queries follow the database, and the README says so. No SQL gives the other order with an index.
- **For you:** should Ista itself order by code point, as it already counts and indexes? It would be a language change, so nothing was done.
- **Where:** `design.md` §4, P2b.

## A live run that panics gives back what the host lent it (a language rule)

- **Question:** a panic disposes nothing, so that an operator can retry the instance. But nothing retries a live run, such as the job doing a transaction: its database connection stayed taken for good, and on SQLite every later write waited for ever.
- **Decided:** a live run that panics releases the host's values it holds (a connection, a file), newest first, by their own `dispose`. No Ista cleanup runs (`onExit`), and a persistent instance stays frozen, as before.
- **Alternatives:** disposing everything the run held, which needs unwinding a panicking call and broke an invariant when tried; a timeout in the driver, which only hides it.
- **Where:** spec §12, `src/runtime`, P4b.

## Many tables check slowly: a question for you

- **Question:** 60 tables with a query each check in 21 s; the plan's limit is about 5 s. Checking itself keeps it (4.6 s). The rest is running each constant, `tableOf` or `query`, in a small program of its own: 221 functions for a table of 15 fields, some 130 of them library code compiled again for each table, 75 made per field.
- **Decided:** P3 is held to the checking alone (3.6 s now, against 1.3 s for one line, kept by `examples/orm/check-speed.ts`), and trimmed what a table runs: on one busy machine, 36 s before and 19.6 s after.
- **For you:** constants could share the functions already compiled. It would help every program with constants, but it changes how the editor decides what to compute again after an edit, so I left it as a task of its own.
- **Where:** `src/compiler/lowering/synthesized/side-programs/`, P3.

## An update takes a value only of what its column keeps

- **Question:** `it.any = it.name`, a text into a `Json` column, compiles, since a text is JSON; stored raw, it would make the row unreadable.
- **Decided:** it is refused when the statement is written. Likewise a default must be of its field's own type.
- **Where:** `design.md` §2, §3, P3.

## Two old compiler flaws: a question for you

Both are on `main` too, and the ORM needs neither, so nothing was done. Repros in `debts.md`.

- **A lambda returning a lambda,** passed through a generic function that gives it back (`one(1, same fn(b): fn(n: Int): b * n)`), is refused with a wrong error. Passed directly, it works.
- **A list of many untyped lambdas checks slowly:** 50 take about a second, 100 six, 200 a minute. Writing each result type, `fn(x: Int) -> Int: …`, avoids it.
- **For you:** a task of their own each, or let be?

## A table's primary key can't be changed by a migration

- **Decided:** `generate` refuses it, saying so. SQLite rebuilds the table for it and Postgres must drop every reference to it first, so v1 leaves it to a hand-written `Sql`.
- **Where:** `design.md` §7, P5b.
