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

Eight phases. Three start at once: P1 changes the compiler, P1b `ista run` and the manifest, and P2a builds the riskiest part, a write that happens once,
which needs neither. P2b then adds conditions and queries, after P1 and P2a, while P4a adds Postgres.
P3, P4b and P5 then run together.

Folders: P2b and then P3 own `expressions/` and `statements/`; P4a `library/host/postgres/`; P4b
`running/`, both drivers and `shop/`; P5 `migrations/` and `library/host/files.ts`. The seam of `design.md` §6, the dialect table and the crossing forms (§4)
are P2a's, and so is the one function of `Tx` that runs a `Statement` and reads its rows, over which every other is a
line or two: P2b adds a query's in a file of its own, `running/queries.ista`. A change to any goes through the lead,
who tells the others.

Every phase gets a cold reviewer, then QA: P1 changes the language, P2b and P3's mistakes are wrong answers, P2a, P4 and P5 can lose
data. A merge review at the end, since phases run in parallel. Each phase writes its section of
`examples/orm/README.md`, and P2a makes the `shop/` package with its schema, to which P4b and P5 add a program each.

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
  - `--host` replaces the list; every manifest in the repo is moved to `Program`.

## P2a · A write that happens once

`schema/`, fragments, the dialect table and crossing forms with both dialects, `createTable`, `insert` with `onConflict`, the
seam, the SQLite driver, and a write's `run`, `all` and `first` by the once-only path. `docs/arch/architecture.md` names the example.

- **Acceptance:**
  - with a crash forced at every await (`startToEnd(…, { crashEveryAwait: true })` over `recordingStore`,
    `src/runtime/runtime.test-kit.ts`), on a real SQLite file, an insert happens once and the workflow gets its result;
  - committed, crashed before the result is known, run again while the database is unreachable, which then comes back: one
    row, and the workflow gets its result; `requireMigrated` stops the program for a wrong address or a missing `_orm_done`, and an
    instance with a write waiting goes on at the next start;
  - two runs of one job at once insert once, and two unrelated transactions of one process both succeed;
  - every column type, inserted and returned, reads back equal: the ints at both ends of 64 bits, decimals, times, optionals,
    enums, structs, hostile strings; an `Int` past 64 bits, a NaN, U+0000 and a lone surrogate are the errors of §4;
  - default names are §2's snake case, acronyms and digits included, and `@Table` and `@Column` win over them;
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
    prototype: 4.2 s to 1.1 s).

## P4a · Postgres

The Postgres driver, and the test tier it needs: `embedded-postgres`, so an install is enough, in `*.nightly.test.ts` files that
`vitest.config.ts` includes only where `isNightly` (`test/nightly.ts`), so `verify` runs none. P4b, P5 and their QA run them by hand.

- **Acceptance:** P2a's criteria hold on Postgres; `npm run verify` starts no Postgres, and `test:nightly` does.

## P4b · Running

The rest of `design.md` §5–6: `transaction`, `Tx`, errors, and `shop/`, an app with one durable workflow. It
runs beside P3, so its tests and the shop write with `insert`.

- **Acceptance**, on SQLite and on Postgres alike:
  - with a crash forced at every await, and at each step between beginning a write's job and its result
    committing into the instance, each transaction happens exactly once and the workflow gets its result, in one process and in two;
  - a connection lost during commit, both before and after the database committed, and a database down for a while at any
    step, end with one write and its result; a read then gives `Unavailable` at once;
  - a block ignoring a failed statement's error, and going on, leaves the database unchanged and gets that error;
  - an `Err`, a panic and a cancelled job each leave the database unchanged and the connection free;
  - P2b's property against Ista's own conditions holds on Postgres;
  - with only `DATABASE_URL` set, and `createTable` having made its tables, the shop's workflow runs by `ista run` on SQLite.

## P5 · Migrations

`design.md` §7.

- **Acceptance**, on SQLite and on Postgres alike:
  - `ista run migrate -- generate` and `-- apply` work in the shop; `generate` runs with no `DATABASE_URL`, `apply` on an
    empty database; each refusal and failure exits with 1; no TypeScript of this phase does more than read, write or list files;
  - for generated pairs of schemas, migrating A to B gives the database that creating B does, as the
    database describes itself, and rows keep every column both have;
  - rebuilding a table others refer to, with rows, `on delete cascade` included, keeps every row of both;
  - each refusal of §7 is tested: a required column with no default, an edited file, losing data without the flag;
  - a file that fails halfway leaves the database as it was, foreign keys on, and running `apply` again finishes;
  - two `apply`s at once run each file once;
  - a changed `@Column` or `@Table`, and `--rename`, keep every row's values; a field renamed under the same `@Column` changes nothing;
    one renamed with its column is reported by `generate`, and `apply` refuses its file without `--lose-data`;
  - a field taking another's old column, and two swapping theirs, are refused until `--rename` says each, then keep their values, for
    tables alike; `apply` refuses a database of another dialect.

## Risks

- **`(flag or c) and d`**, a left side that may be either, is proven only as code written by hand, not in the checker. If it costs
  much, P1 brings it back.
- **Once-only writes** can lose or repeat data: P2a's and P4b's reviews go deepest there.
- **The README's commands,** `migrate` then the shop, are tried whole by the merge review's QA, since P4b and P5 each build one.
- **Conditions' meanings** differ from plain SQL on purpose; the property against Ista's own conditions holds them.
