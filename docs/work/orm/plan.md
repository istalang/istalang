---
description: plan of the orm task — operators that record in the compiler, then the typed ORM example in a thin slice and three parallel phases; read before building or examining a phase
status: active
applies_to: compiler, examples/orm
last_updated: 2026-12-24
tags: [plan, orm]
---

# orm

A typed ORM in Istalang under `examples/orm`, its conditions written with Ista's own operators. Final
state: [design.md](design.md). What was tried: [research/](research/). Embedded languages are a
[draft](drafts/macros/plan.md), not part of this plan.

## Process

Six phases. P1a and P1b change the compiler, at once: P1a owns operators and assignments, P1b inference
and constants. P2 is a thin slice of the whole ORM down to one write that happens once, the riskiest part, so what
the layers ask of each other is known before they are filled. Then P3, P4 and P5 run together, each owning its folders:
P3 `expressions/` and `statements/`; P4 `running/`, `host/postgres/`, `host/sqlite/` and `shop/`; P5
`migrations/` and `host/migrate/`. The seam of `design.md` §6 and the dialect table (§4) are P2's; a change to either goes
through the lead, who tells the others.

Every phase gets a cold reviewer, then QA: P1 changes the language, P2 and P3's mistakes are wrong answers, P4 and P5 can lose
data. A merge review at the end, since phases run in parallel. Each phase writes its section of
`examples/orm/README.md`.

## P1a · Operators that record

`design.md` §8.1–8.2, from what `research/operators.md` shows, not its patch. Spec §10.2, §6.3 and §13.1 where they
change, the skill, the site's page on operators, `docs/reuse`.

- **Acceptance**, each a conformance case:
  - each of the nine, `in`, `not in`, a chain and `x.k += v` records, with the recording value on either side; operands
    are computed once, left first;
  - each is an error where written: a result a `Bool` fits; one declared for another module's type, or for a `T`;
    an operator the type doesn't declare, or not for that operand; a recorded value as an `if`'s condition;
  - after `x != none and c`, `c` reads `x` as optional where `c` records, and as present where it doesn't;
  - a keyed write serves its keys only, naming them in the error; a value of another type is an error at the value;
  - a type declaring none of them behaves as before: no existing test's expectation changes;
  - go to definition on a recorded operator reaches its function, as on `+`;
  - checking the std and the examples takes no measurably longer.

## P1b · Key lists and contexts in constants

`design.md` §8.3, with §8.1, §5.1 and §6.1 of the spec where they say otherwise.

- **Acceptance**, each a conformance case:
  - `f(users, ["id", "name"])` for `xs: Array<K>`, `K: keyof(R)`, gives `K` the `"id" | "name"`, in any
    argument order and by name; `["id", "nme"]` is an error at `"nme"`;
  - a constant calling a function with an optional context field, written or inferred, computes with
    `none`; one with a field `none` can't stand for is an error naming the field.

## P2 · One slice, end to end

`schema/`, fragments and the dialect table with both dialects, `expr` and its operators, `query` over one table, `insert`, the
seam, the SQLite driver, and `Database.first`, `all` and `run` by the once-only path.

- **Acceptance:**
  - the human's sketch (`design.md` §3's first query, and an insert) runs from ista code on a real SQLite file;
  - with a crash forced at every await (`startToEnd(…, { crashEveryAwait: true })` over `recordingStore`,
    `src/runtime/runtime.test-kit.ts`), a write happens once and the workflow gets its result;
  - every operator and null rule of §4 has its SQL and parameters tested in both dialects;
  - on SQLite, over generated rows and conditions, a query gives the rows that the same condition computed by Ista
    keeps, nulls included, whichever side the column stands on;
  - these don't compile, each a test: an unknown column, a value of the wrong type, `none` for a column never null, a
    condition as an `if`'s; a condition left on a line of its own is warned of; and each refusal of §2 is an error at the constant;
  - no parameter's value ever appears in a statement's text (property, hostile strings).

## P3 · Statements

The rest of `design.md` §3–4: joins, grouping, nested rows, `update`, `delete`, `onConflict`, the escape hatch.

- **Acceptance:**
  - every statement form has its SQL and parameters tested in both dialects, and runs on SQLite;
  - aliases: a table joined to itself, a constant join used twice in one query, and a query three deep
    reading the outermost row, through `expr` and through a plain lambda, each read the row they name;
  - `one` and `many` give back every column type equal to what was stored: `Bool`, an `Int` past 2^53, a `Decimal`, a `Time`;
  - these don't compile: a column neither grouped nor aggregated, an insert missing a field or giving a generated one, an
    `update` writing a generated column, an `update` or `delete` without `where`;
  - `set` writes in an `if`, twice, and after reading what it wrote as §3 says;
  - checking a module of 60 tables of 15 columns with a query each takes under five times a one-line module (the
    prototype: 4.2 s to 1.1 s).

## P4 · Running

The rest of `design.md` §5–6: `transaction`, `Tx`, errors, the Postgres driver, `forgetDone`, and `shop/`, an app with one
durable workflow. Until P3 merges, the shop uses what P2 gives.

- **Acceptance**, on SQLite and on a real Postgres server alike:
  - every column type reads back equal to what was written: ints past 2^53, decimals, times, optionals, enums, hostile strings;
  - with a crash forced at every await, and at each step between beginning a write's job and its result
    committing into the instance, each transaction happens exactly once and the workflow gets its result;
  - two runs of one job at once do the work once, both giving the same result, in one process and in two;
  - a connection lost during commit, both before and after the database committed, ends with one write;
  - an `Err`, a panic and a cancelled job each leave the database unchanged and the connection free;
  - the shop's workflow runs under `ista run --host` on SQLite, by a command in the README.

## P5 · Migrations

`design.md` §7. On SQLite; on Postgres once P4's driver is merged, before this phase is done.

- **Acceptance**, on both:
  - for generated pairs of schemas, migrating A to B gives the database that creating B does, as the
    database describes itself, and rows keep every column both have;
  - rebuilding a table others refer to, with rows, `on delete cascade` included, keeps every row of both;
  - each refusal of §7 is tested: a required column with no default, an edited file, losing data without the flag;
  - a file that fails halfway leaves the database as it was, foreign keys on, and running `apply` again finishes;
  - two `apply`s at once run each file once; a `@Was` left in place changes nothing the second time.

## Risks

- **The right side of a recorded `and`** is checked before its type is known, yet may read no fact its left teaches. If that
  costs much, P1a brings it back: refusing the narrowed read there is the fallback.
- **Once-only writes** can lose or repeat data: P2's and P4's reviews go deepest there.
- **Null rules** differ from plain SQL on purpose; the property against Ista's own conditions holds them.
- **Postgres in tests** is `embedded-postgres`, so an install is enough, and runs nightly and in P4's and P5's QA, not in
  `verify`.
