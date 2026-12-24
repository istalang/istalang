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

Seven phases. Three start at once: P1a and P1b change the compiler (P1a owns operators and assignments, P1b
inference), and P2a builds the riskiest part, a write that happens once, which needs neither. P2b then adds conditions and
queries. P4 and P5 need only P2a, P3 needs P2b. Each owns its folders: P2b and then P3 `expressions/` and `statements/`; P4 `running/`,
`host/postgres/`, `host/sqlite/` and `shop/`; P5 `migrations/` and `host/migrate/`. The seam of `design.md` §6, the
dialect table and the crossing forms (§4) are P2a's; a change to any goes through the lead, who tells the others.

Every phase gets a cold reviewer, then QA: P1 changes the language, P2b and P3's mistakes are wrong answers, P2a, P4 and P5 can lose
data. A merge review at the end, since phases run in parallel. Each phase writes its section of
`examples/orm/README.md`.

## P1a · Operators that record

`design.md` §8.1–8.2, from what `research/operators.md` shows, not its patch. Spec §10.2, §6.3 and §13.1 where they
change, the skill, the site's page on operators, `docs/reuse`.

- **Acceptance**, each a conformance case:
  - each function of §8.1, `!=`, `in`, `not in`, a chain and `x.k += v` records, a comparison with the recording value on
    either side; operands are computed once, left first;
  - `flag and c`, `flag or c`, `c and flag`, `(flag or c) and d` and `not (flag or c)` give what §8.1 says for each value of
    `flag`, `c` not computed where `flag` decides; in `x == none or c`, `c` reads `x` as present, and in `(x == none or c) and d`, `d` doesn't;
  - each is an error where written: a result a `Bool` fits; one declared for another module's type, or for a `T`;
    an operator the type doesn't declare, or not for that operand; a recorded value, or a `Bool | Expr<Bool>`, as an `if`'s condition;
  - a keyed write serves its keys only, naming them in the error; a value of another type is an error at the value;
  - a type declaring none of them behaves as before: no existing test's expectation changes;
  - no operand is checked twice for its operator's sake; checking the std and the examples takes no measurably longer;
  - go to definition on a recorded operator reaches its function, as on `+`.

## P1b · Key lists

`design.md` §8.3, with §8.1 of the spec where it says otherwise.

- **Acceptance**, each a conformance case:
  - `f(users, ["id", "name"])` for `xs: Array<K>`, `K: keyof(R)`, gives `K` the `"id" | "name"`, in any
    argument order and by name; `["id", "nme"]` is an error at `"nme"`;
  - an array of any other type is inferred as before.

## P2a · A write that happens once

`schema/`, fragments, the dialect table and crossing forms with both dialects, `createTable`, `insert` with `onConflict`, the
seam, the SQLite driver, and a write's `run`, `all` and `first` by the once-only path. `docs/arch/architecture.md` names the example.

- **Acceptance:**
  - with a crash forced at every await (`startToEnd(…, { crashEveryAwait: true })` over `recordingStore`,
    `src/runtime/runtime.test-kit.ts`), on a real SQLite file, an insert happens once and the workflow gets its result;
  - two runs of one job at once insert once, and two unrelated transactions of one process both succeed;
  - every column type, inserted and returned, reads back equal: the ints at both ends of 64 bits, decimals, times, optionals,
    enums, structs, hostile strings; an `Int` past 64 bits and a NaN are the errors of §4;
  - each refusal of §2 is an error at the constant; an insert missing a field or giving a generated one doesn't compile;
  - no parameter's value ever appears in a statement's text (property, hostile strings).

## P2b · Conditions and queries

`expr`, `Expr` and its operators, `query` over one source, `exists`, `in`, and `first`, `all` and `count` of a query.

- **Acceptance:**
  - `design.md` §3's first query and §4's optional filter run from ista code on SQLite;
  - every operator and every row of §4's table of meanings has its SQL and parameters tested in both dialects;
  - over generated rows and conditions of every column type, nulls, mixed case, `%` and `_` included, a query gives the rows that the same
    condition computed by Ista keeps, whichever side the column stands on, in the same order when sorted: on SQLite here, on Postgres
    from the same property once P4's driver is there;
  - a query three deep reading the outermost row, one built by a function passed to `map`, and a constant used twice
    each read the table they name;
  - these don't compile, each a test: an unknown column, a value of the wrong type, `none` for a column never null, a
    condition as an `if`'s; a condition left on a line of its own is warned of.

## P3 · Statements

The rest of `design.md` §3–4: joins, grouping, nested rows, `update`, `delete`, the escape hatch.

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

## P4 · Running

The rest of `design.md` §5–6: `transaction`, `Tx`, errors, the Postgres driver, `forgetDone`, and `shop/`, an app with one
durable workflow.

- **Acceptance**, on SQLite and on a real Postgres server alike:
  - P2a's criteria hold on Postgres;
  - with a crash forced at every await, and at each step between beginning a write's job and its result
    committing into the instance, each transaction happens exactly once and the workflow gets its result, in one process and in two;
  - a connection lost during commit, both before and after the database committed, ends with one write; one lost earlier, or
    never made, is `Unavailable` and not tried again;
  - an `Err`, a panic and a cancelled job each leave the database unchanged and the connection free;
  - once P2b is merged: its property holds on Postgres, and the shop's workflow runs under `ista run --host` on SQLite, by a
    command in the README.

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

- **`(flag or c) and d`**, a left side that may be either, is proven only as code written by hand, not in the checker. If it costs
  much, P1a brings it back.
- **Once-only writes** can lose or repeat data: P2a's and P4's reviews go deepest there.
- **Conditions' meanings** differ from plain SQL on purpose; the property against Ista's own conditions holds them.
- **Postgres in tests** is `embedded-postgres`, so an install is enough, and runs nightly and in P4's and P5's QA, not in
  `verify`.
