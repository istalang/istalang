---
description: re-reviews of the plan built on operators that record, verbatim; read before changing the once-only path, the seam or aliases
status: archived
last_updated: 2026-12-25
tags: [review, orm]
---


# dize

RE-REVIEW: plan (orm), 4b526415f1..281bcf6c9e
VERDICT: changes required - three short edits to design.md, no restructuring

A second witness, not an instruction: check each point and decide yourself. [ran] = I ran it (ista from main's dist, node:sqlite, a throwaway Postgres); the rest is by reading.
Both earlier reviews' findings are settled in the text. The slicing is right: the once-only write goes first and needs no compiler change. I didn't re-argue D1-D8.

MUST FIX before P2a and P3 start
1. Contract that can't compile, and DRY - `Cell` (§4) is refused at an extern: "Bool | Int | Float | String doesn't satisfy Encodable … only as an optional or as literals" (5101, both directions) [ran].
   The std has this type: `Json`. The same extern over `Array<Json>` checks and ran both ways, 2^63-1 exact [ran]. Use `Json` and drop `Cell` on the Ista side.
   One rule to write beside it: a whole JavaScript number comes back as `Int` (3.0 arrived as `Int 3` [ran]), so reading a `Float` column must take an `Int`. `ColumnType` already tells you which.

2. A failed statement inside a transaction means two things (§5), and one loses data silently.
   Insert, insert a duplicate, ignore the error, commit [ran]:
   - SQLite: the other rows are committed;
   - Postgres: every later statement fails, and `COMMIT` answers `ROLLBACK` without an error. Nothing is stored.
   So a block that handles an `Err(Constraint)` and returns `Ok` commits on one database. On the other, a live `Tx.commit()` can report success for nothing.
   Simplest rule: once a statement fails, the transaction is failed in both dialects; later calls and `commit` give that error, and it rolls back. `onConflict: Skip` is the way to expect a conflict. The Postgres driver must also treat a `COMMIT` answered `ROLLBACK` as an error. Add it to P4's acceptance.
   Rejected alternative: a savepoint per statement, more code and round trips.

3. Aliases (§4) - the rule covers nesting, not flattening, and running callbacks twice has a trap.
   - A flattened join must renumber the places of its sources, and lift both sides to one level: a constant join used twice in one query would otherwise declare the same aliases twice. The previous design had a sentence on shifting; this one has none, and research says it "wasn't tried". P3 tests it, but P2a and P2b build the fragment it works on.
   - "calls its callbacks once … and again" also has to hold for `update`'s `set`, which records into a shared `Patch`. Run twice on one `Patch`, `it.visits += 1` adds 2. Say that each run gets a new `Patch`, or that `set` runs once.
   - Say that `update`, `delete`, `join`'s `on` and `having` use the same numbering, through one function, since each may hold an `exists`.

SMALLER
4. Hostile strings can't all round-trip, though P2a's criterion says so, on Postgres too through P4.
   A lone surrogate comes back from SQLite as U+FFFD with no error [ran]. Postgres text can't hold U+0000 (documented; I ran only a literal, which was refused).
   Refuse both when sent, in both dialects, as NaN is. One row in §4's table.
5. Phase dependencies the graph hides - P5 can't finish before P4's Postgres driver is merged, nor P4 before P2b, yet task.yaml says only `needs: [p2a]`. Say that P4 commits and merges its driver first, as its own step.
6. "Runs nightly, not in `verify`" needs a mechanism: `verify` runs every slow test, and `test:nightly` is the same set with ISTA_NIGHTLY=1. Name how Postgres tests are left out, and by which phase.

CHECKED, NO FINDING
- Seam: connection-level `execute` covers `foreign_keys` before `begin`; `migrate` reuses it.
- One dialect table in Ista, drivers that convert nothing, `_orm_done` as an ordinary table: these remove code.
- `op_notEqual` is gone, `!=` being `not` of `==`.
- `herd plan check` passes.

ARCHITECTURE DOC
Accurate; P2a is now charged with naming the example there.

ROOT CAUSES
- Contracts are written but not compiled. Finding 1 falls to a two-line `ista check`; do that for each signature in §4-§6 before forking.
- §4 compares the databases type by type, but §5 doesn't compare how they behave after a failure. Finding 2 is the same gap one section later.



# meti

RE-REVIEW: plan (orm), 8371a9aece..281bcf6c9e
VERDICT: changes required - three points block (1, 2, 3); each is an edit to the plan, not a redesign

A second witness, not an instruction: check each point and decide yourself. [ran] = I ran it on main's dist (0e09d76b74, which this branch contains) or node:sqlite. [read] = by reading only.

MY FIRST FINDINGS
All settled in the text. The new `flag or c` rule (D8) is better than my workaround, and your three-deep and `map` criteria hold the alias change. My finding 6 led you to point 2 below: I suggested giving `Unavailable` to the caller and missed the rerun.

MUST FIX
1. Reduce - most of P1b already exists [ran].
   `pick(users, ["id", "name"])`, `xs: Array<K>`, `K: keyof(R)`, infers `"id" | "name"`, by name and in any argument order, in a constant. The probe that refused it was on da6c657b8.
   `["id", "nme"]` is an error too, but over the whole call rather than at `"nme"`.
   Drop P1b and §8.3, or keep only that error's place, inside P1a. Recheck the other "Refused" lines in language-probes.md against main before a phase relies on one.
   It also matters for P2a: `Replace(on: […])` uses key lists, yet P2a doesn't wait for P1b.

2. Once only - "a connection never made changed nothing" is false for a job that runs again (§5) [read].
   The job commits in the database, the process dies before its result reaches the instance, and the job runs again while the database is down. It returns `Unavailable`, so the workflow believes nothing was written; calling again draws a new key and writes twice.
   `Busy` has the same hole, and so does a reconnect that fails after an `uncertain` commit in the same run.
   A job can't know it is a rerun, so choose one:
   a. a write from ista code keeps trying on `Unavailable` and `Busy` too, and a `select` limits it, as §5 already offers. The price: a wrong host name waits instead of failing, so report each failed try;
   b. return the error, but document it as "may have been written", and give the caller a way to try again with the same key.
   I'd take (a). Reads and live code can fail at once either way.
   P4's acceptance says "never made, is `Unavailable` and not tried again", which would test the hole in. Replace it with: committed, crashed, rerun while the database is down, then up: one write, and the workflow gets its result.

3. The seam doesn't compile (§4) [ran].
   `type Cell = None | Bool | Int | Float | String` in an extern is error 5101: a union has a JSON form only as an optional or as literals. P4 and P5 build on this at once.
   `Array<Json>` works, with no language change: my extern got null, boolean, bigint, number and string, and the 64-bit maximum came back exact. Use `Json` for a cell and let Ista convert by `ColumnType`.

SMALLER
4. Dependencies and owners.
   - P4 needs only P2a, but `forgetDone` is a `delete`, which is P3's, with a `where`, which is P2b's. Move it to P3, or gate it as the shop is.
   - P2a saves a result beside the key and reads it back, but `update` and `query` come later. Say how: `Replace` for the save and a fragment for the read, or the once-only path gets rewritten in P3.
   - P2b adds `first`, `all` and `count` of a query, which live in `running/`, P4's folder, at the same time. Name the owner and the function both build on.
5. `Int` "sent or computed, never a rounded number" isn't held by `strict` alone [ran]. Storing an overflow is refused, but in a condition SQLite turns `n + 1` at the 64-bit maximum into a float: `n + 1 = m + 2` came out true for n = m. Narrow the promise to values sent and stored, or give the check that holds it.
6. "Hostile strings" on Postgres: text and jsonb can't hold the NUL character, as I know it. Name its error in §4's text row, or P4 can't meet P2a's criterion.
7. P1a's acceptance has no `c and (flag or d)`, a union on the right. It is the usual shape of an optional filter beside another condition, and the spike's `two` has it. Add it as a case.

QUALITY OF THE REST
The cut into P2a and P2b is right, and P2a is now a real slice. `(flag or c) and d` is an honest risk with a stated way back.

ROOT CAUSES
- Facts were carried forward without being run again: the key-list probe is from an older main, and `Cell` was written but never compiled. A ten-line check of each contract in the design would catch this kind.
- The once-only reasoning follows one run of a job. The rule to test each error against is "what if an earlier run already committed?"

ARCHITECTURE DOC
Settled: P2a names the example there.


