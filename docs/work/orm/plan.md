---
description: plan of the orm task — operators that record in the compiler beside a write that happens once, then the typed ORM example's queries, statements, running and migrations; read before building or examining a phase
status: active
applies_to: compiler, examples/orm
last_updated: 2026-12-25
tags: [plan, orm]
---

# orm

A typed ORM in Istalang under `examples/orm`, its conditions written with Ista's own operators. Final
state: [design.md](design.md). What was tried: [research/](research/). Embedded languages are a
[draft](drafts/macros/plan.md), not part of this plan.

## Process

Nine phases. Three start at once: P1 changes the compiler, P1b `ista run` and the manifest, and P2a builds the riskiest part, a write that happens once,
which needs neither. P2b then adds conditions and queries, after P1 and P2a, while P4a adds Postgres.
P5a follows P4a and P1b,
P3 and P4b follow P2b, and P5b follows P5a.

Folders: P2b and then P3 own `expressions/` and `statements/`; P4a `library/host/postgres/`; P4b
`running/`, both drivers and `shop/`; P5a and then P5b `migrations/` and
`library/host/files.ts`. The seam of `design.md` §6, the dialect table and the crossing forms (§4)
are P2a's, and so is the one function of `Tx` that runs a `Statement` and reads its rows, over which every other is a
line or two: P2b adds a query's in a file of its own, `running/queries.ista`. A change to any goes through the lead,
who tells the others.

Every phase gets a cold reviewer, then QA: P1 changes the language, P2b and P3's mistakes are wrong answers, P2a, P4 and P5 can lose
data. A merge review at the end, since phases run in parallel. Each phase writes its section of
`examples/orm/README.md`, and P2a makes the `shop/` package with its schema, to which P4b and P5a add a program each.

## P1 · Operators that record

`design.md` §8.1–8.2, from what `research/operators.md` shows, not its patch. Spec §10.2, §6.3 and §13.1 where they
change, the skill, the site's page on operators, `docs/reuse`.

- **Acceptance**, each a conformance case:
  - each function of §8.1, `!=`, `in`, `not in`, a chain and `x.k += v` records, a comparison with the recording value on
    either side; operands are computed once, left first;
  - `flag and c`, `flag or c`, `c and flag`, `(flag or c) and d`, `c and (flag or d)` and `not (flag or c)` give what §8.1 says for each value of
    `flag`, `c` not computed where `flag` decides; in `x == none or c`, `c` reads `x` as present, and in `(x == none or c) and d`, `d` doesn't;
  - each is an error where written: a result a `Bool` fits; one declared for another module's type, or for a `T`;
    an operator the type doesn't declare, or not for that operand; a recorded value, or a `Bool | Expr<Bool>`, as an `if`'s condition;
  - a keyed write serves its keys only, naming them in the error; a value of another type is an error at the value;
  - `["id", "nme"]` given for an `Array<K>`, `K: keyof(R)`, is an error at `"nme"`, not over the call;
  - a type declaring none of them behaves as before: no existing test's expectation changes;
  - no operand is checked twice for its operator's sake; checking the std and the examples takes no measurably longer;
  - go to definition on a recorded operator reaches its function, as on `+`.

## P1b · Programs with arguments and hosts

`design.md` §8.3: `/std/package`'s `Program`, `ista run`, `main`'s `args`. Spec §13.2, §17.1 and §17.3, `docs/arch`, the skill, the site.

- **Acceptance:**
  - `ista run migrate -- a --b=c` gives `main` those texts as written; a `main` taking none given any is an error;
  - a program gets the externs of its own hosts, a linked package's too, with a parameter type of its own, of a package it links and of a symlinked one; another program of the same
    manifest reaching one it doesn't list doesn't start, naming the extern;
  - no file of a linked package's JavaScript is loaded for a program not listing it, nor by `check`, `build`, `test` or the editor;
  - each is an error at its place in the manifest: a host path naming no file, one in no linked package, one in a package linked from Git, two hosts implementing one extern;
  - a host built with `createRuntime` implements a linked package's externs by that package's own module, with no key rewritten by hand;
  - `--host` replaces the list; every manifest in the repo is moved to `Program`.

## P2a · A write that happens once

`schema/`, fragments, the dialect table and crossing forms with both dialects, `createTables`, `insert` with `onConflict`, the
seam, the SQLite driver, `Tx` and `transaction` with the once-only path and a failed statement's rule, and a write's `run`, `all` and
`first` over them. `docs/arch/architecture.md` names the example.

- **Acceptance:**
  - with a crash forced at every await (`startToEnd(…, { crashEveryAwait: true })` over `recordingStore`,
    `src/runtime/runtime.test-kit.ts`), on a real SQLite file, an insert happens once and the workflow gets its result;
  - committed, crashed before the result is known, run again while the database is unreachable, which then comes back: one
    row, and the workflow gets its result; an
    instance with a write waiting goes on at the next start;
  - a block of two inserts whose second fails, ignoring the error, by `Tx` or by `execute` itself, stores neither and gives that error;
  - two runs of one job at once insert once, and two unrelated transactions of one process both succeed;
  - every column type, inserted and returned, reads back equal: the ints at both ends of 64 bits, decimals, times, optionals,
    enums, structs, hostile strings; an `Int` past 64 bits, a NaN, U+0000 and a lone surrogate are the errors of §4;
  - default names are §2's snake case, acronyms and digits included, and `@Table` and `@Column` win over them;
  - a circle of required references is refused; tables referring to each other otherwise, and to themselves, are created in any order in both dialects (run on SQLite here, on Postgres in P4a);
  - a `@DefaultValue` of every column type is written for both dialects, and one of another type is refused;
  - each refusal of §2, two fields coming to one column's name included, is an error at the constant; an insert missing a field or giving a generated one doesn't compile;
  - no parameter's value ever appears in a statement's text (property, hostile strings).

## P2b · Conditions and queries

`expr`, `Expr` and its operators, `query` over one source, `exists`, `in`, and `first`, `all` and `count` of a query.

- **Acceptance:**
  - `design.md` §3's first query and §4's optional filter run from ista code on SQLite;
  - every operator and every row of §4's table of meanings has its SQL and parameters tested in both dialects;
  - over generated rows and conditions of every column type, nulls, mixed case, `%` and `_` included, a query gives the rows that the same
    condition computed by Ista keeps, whichever side the column stands on, in the same order when sorted: on SQLite here, on Postgres in P4b;
  - a query three deep reading the outermost row, one built by a function passed to `map`, and a constant used twice
    each read the table they name;
  - these don't compile, each a test: an unknown column, a value of the wrong type, `none` for a column never null, a
    condition as an `if`'s; a condition left on a line of its own is warned of.

## P3 · Statements

The rest of `design.md` §3–4: joins, grouping, nested rows, `update`, `delete`, the escape hatch, and `forgetDone`
in a file of its own, `running/forget-done.ista`. Flattening a join, never prototyped, comes first.

- **Acceptance:**
  - every statement form has its SQL and parameters tested in both dialects, and runs on SQLite;
  - a table joined to itself, a join of joins inside a correlated query, and a constant join used twice in one query each read
    the row they name;
  - `one` and `many` give back every column type equal to what was stored;
  - these don't compile: a column neither grouped nor aggregated, an `update` writing a generated column, an `update` or
    `delete` without `where`;
  - `set` writes in an `if`, and `it.visits += 1` twice adds 2;
  - checking a module of 60 tables of 15 columns with a query each takes under five times a one-line module (the
    prototype: 4.2 s to 1.1 s), the constants' own running apart (decisions.md).

## P4a · Postgres

The Postgres driver, and the test tier it needs: `embedded-postgres`, so an install is enough, in `*.nightly.test.ts` files that
`vitest.config.ts` leaves out of both projects unless `isNightly` (`test/nightly.ts`), so `verify` runs none. P4b, P5a, P5b and their QA run them by hand.

- **Acceptance:** P2a's criteria hold on Postgres; `npm run verify` starts no Postgres, and `test:nightly` does.

## P4b · Running

What P2a's path must stand, and the rest of `design.md` §5: live `Tx.open`, every error, two processes, and `shop/`, an app with one
durable workflow. It runs beside P3, so its tests and the shop write with `insert`.

- **Acceptance**, on SQLite and on Postgres alike:
  - with a crash forced at every await, and at each step between beginning a write's job and its result
    committing into the instance, each transaction happens exactly once and the workflow gets its result, in one process and in two;
  - a connection lost during commit, both before and after the database committed, and a database down for a while at any
    step, end with one write and its result; a read then gives `Unavailable` at once;
  - an `Err`, a panic and a cancelled job each leave the database unchanged and the connection free;
  - P2b's property against Ista's own conditions holds on Postgres;
  - with only `DATABASE_URL` set, and `createTable` having made its tables, the shop's workflow runs by `ista run` on SQLite.

## P5a · Applying migrations

First, one `m0001` with two tables referring to each other, a default and an identity, run on both databases by hand.

`design.md` §7 but `generate`, `check` and `--baseline`: `Op`, state, `sqlOf`, `describe`, `apply`, `sql`, `requireMigrated`, the `migrate` program and the
library's own migrations. Migrations are written by hand here.

- **Acceptance**, on SQLite and on Postgres alike:
  - for generated states and lists of operations, applying them gives the database that `stepped` says, as `describe` reads it, and
    that creating the last state at once gives; rows keep every value of a column still there;
  - every operation's SQL is pinned by a test in both dialects, and `sql` prints what `apply` runs;
  - rebuilding a table others refer to, with rows, `on delete cascade` included, keeps every row of both;
  - a migration failing halfway, in a `Run` too, leaves the database as it was, foreign keys on, and `apply` again finishes;
  - two `apply`s at once apply each once; `apply` works on an empty database;
  - `requireMigrated` passes after it, and stops the program for a wrong address, and for a migration of the app or the library not applied;
  - each error of §7's order and `all.ista` is tested; a refusal and a failure exit with 1.

## P5b · Making migrations

`design.md` §7's `generate` with `--name`, `--rename`, `--drop`, `--check` and `--merge`, `check`, and `apply --baseline`. In the shop, its
migrations are made by it.

- **Acceptance:**
  - the shop's `main` calls `requireMigrated`: its workflow runs after `ista run migrate -- apply`, and it stops before it;
  - for generated pairs of schemas, tables referring in circles included, what `generate` writes compiles, `ista fmt` leaves it alone, and replaying it gives the second schema's
    shapes; `generate` again writes nothing and `--check` passes;
  - it runs with no `DATABASE_URL`; the first run starts from an empty list;
  - each refusal is tested: a possible rename not said, a drop not said, a required column with no default, a type that would lose
    data, two last migrations; a rename, a chain of two and a swap by `--rename` keep every value;
  - `--merge` of two branches gives the same state whichever is applied first, and refuses each conflict §7 names;
  - on both databases, `check` finds a column, an index, a key, a type and an optional changed by hand, and nothing on one only migrated;
  - `--baseline` takes a database made by other means with the same shapes, warning of collation and `strict`, and refuses any other;
  - `generate --check` passes on the library's own tables and its `orm/…` migrations;
  - no TypeScript of P5 does more than read, write or list files, and lay out an `.ista` one with `istalang/formatter`.

## Risks

- **`(flag or c) and d`**, a left side that may be either, is proven only as code written by hand, not in the checker. If it costs
  much, P1 brings it back.
- **Once-only writes** can lose or repeat data: P2a's and P4b's reviews go deepest there.
- **The README's commands,** `migrate` then the shop, are tried whole by the merge review's QA, since P4b and P5a each build one.
- **An old migration's SQL** may change with the library, being written when applied: P5a's pinned tests make that a choice.
- **Conditions' meanings** differ from plain SQL on purpose; the property against Ista's own conditions holds them.
