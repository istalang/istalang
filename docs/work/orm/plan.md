---
description: plan of the orm task — process and phases for the typed ORM example (compiler fixes, statements, running, migrations); read before building or examining a phase
status: active
applies_to: examples/orm
last_updated: 2026-12-24
tags: [plan, orm]
---

# orm

A typed ORM in Istalang under `examples/orm`. Final state: [design.md](design.md). What the language
does today, with working prototypes: [research/language-probes.md](research/language-probes.md).

## Process

Four phases. P1 (compiler) and P2 (pure Ista) start together, sharing no file; P1 merges first, and P2
takes it in for `pick`, constants and `.typed<T>()`, which its last criteria need. P3 and P4 follow P2 together:
P3 owns `running/`, `host/` but `host/migrate/`, and `shop/`; P4 owns `migrations/` and
`host/migrate/`. Both write a database through the driver of `design.md` §6: P3 commits that seam and
the SQLite driver first, and P4 builds on the seam, its own tests of SQL text not waiting for it.

Every phase gets a cold reviewer. QA for all four: P1 changes the language, P2's mistakes are wrong
answers, P3 and P4 can lose data. Merge review at the end, since phases run in parallel. The plan is
reviewed first. Each phase writes its own section of `examples/orm/README.md`.

## P1 · Compiler fixes

`design.md` §8, with §8.1, §5.1 and §6.1 of the spec updated where they say otherwise.

- **Acceptance**, each a conformance case under its section:
  - `f(users, ["id", "name"])` for `xs: Array<K>`, `K: keyof(R)`, gives `K` the `"id" | "name"`, in any
    argument order and by name; `["id", "nme"]` is an error at `"nme"`;
  - a constant calling a function with an optional context field, written or inferred, computes with
    `none`; one with a field `none` can't stand for is an error naming the field;
  - `for F in keyof(Pick<R, K>)` and over `Omit<R, K>`: `F` is taken for `K in keyof(R)`; a key of
    another struct is refused;
  - `make().typed<Int>()`, `xs[0].typed<Int>()` and `` tag`x`.typed<Int>() `` are calls; every comparison
    the spec lists as one still is; `ista fmt` keeps both.

## P2 · Schema and statements

`design.md` §2–4: `schema/`, `sql/`, `expressions/`, `statements/`. Pure Istalang.

- **Acceptance:**
  - every statement form of §3 and condition of §4 has its SQL and parameters tested in both dialects;
  - these don't compile, each a test: an unknown column, a value of the wrong type, a column neither
    grouped nor aggregated, an insert missing a field or giving a generated one, an `update` or `delete`
    without `where`; and each refusal of §2 is an error at the constant;
  - aliases: a table joined to itself, a constant join used twice in one query, and a query three deep
    reading the outermost row each read the row they name;
  - on a real SQLite, over generated rows and conditions, a query gives the rows that the same
    condition written in Ista keeps, nulls included;
  - no parameter's value ever appears in a statement's text (property, hostile strings);
  - checking a module of 60 tables of 15 columns, one query each, stays under twice an equal module of
    the prototype.

## P3 · Running

`design.md` §5–6: `running/`, the externs, both drivers, and `shop/`, an app with one durable workflow.

- **Acceptance**, on SQLite and on a real Postgres server alike:
  - every column type, nested rows included, reads back equal to what was written: ints past 2^53,
    decimals, times, optionals, enums, hostile strings;
  - with a crash forced at every await, and at each step between beginning a write's job and its result
    committing into the instance, each write happens exactly once and the workflow gets its result;
  - two runs of one job at once do the work once, both giving the same result;
  - a connection lost during commit, both before and after the database committed, ends with one write;
  - an `Err`, a panic and a cancelled job each leave the database unchanged and the connection free;
  - the shop's workflow runs under `ista run --host` on SQLite, by a command in the README.

## P4 · Migrations

`design.md` §7: `migrations/`, `host/migrate/`.

- **Acceptance**, on SQLite and on a real Postgres server alike:
  - for generated pairs of schemas, migrating A to B gives the database that creating B does, as the
    database describes itself, and rows keep every column both have;
  - each refusal of §7 is tested: a required column with no default, an edited file, losing data
    without the flag;
  - a file that fails halfway leaves the database as it was, and running `apply` again finishes;
  - two `apply`s at once run each file once.

## Risks

- **Once-only writes** are the part that can lose or repeat data: P3's review goes deepest there.
- **Null rules** (§4) differ from plain SQL on purpose. The property against Ista's own conditions is
  what holds them.
- **Postgres in tests** needs a server. P3 picks how it starts (`embedded-postgres` or the machine's
  own) and says so; its tests fail, never skip, where none is found, and sit in the slow tier.
