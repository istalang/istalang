---
description: cold review of the first plan: named-argument queries, verbatim; read before changing what it settled
status: archived
last_updated: 2026-12-24
tags: [review, orm]
---

REVIEW: plan (orm)
VERDICT: changes required

A second witness, not an instruction: check each point yourself and decide. [ran] = I ran it (ista from main's dist; node:sqlite). [reasoned] = I didn't.

QUALITY - must fix before building
1. Simplify before adding (step back) - §8 fix 4, type arguments after any postfix operand, isn't needed.
   `typed<Int>(make())` and `` typed<Bool>(sql`lower(${3})`) `` check clean today [ran]. It is also the style §4 already picks: `self` first, docs show `eq(u.id, 3)`.
   Drop the fix, its spec change and its fmt/comparison criteria.
   cost if unfixed: a permanent change to how `<` parses, for one method spelling in an example.

2. Unspecified shared contract - the Driver seam (§6, P3/P4) is one sentence, and what it says can't carry P4.
   "Open a transaction, run, end it, name an error" has nothing outside a transaction, but SQLite's table rebuild needs `foreign_keys=off` BEFORE `begin`. Rebuilding a referenced table [ran]:
   - inside the transaction, with `on delete cascade`: succeeds and silently deletes every child row, also with `pragma foreign_keys=off` or `defer_foreign_keys=on` set inside;
   - with no action: fails in all three;
   - `foreign_keys=off` before `begin`: children kept, `foreign_key_check` empty.
   Write the seam's signatures in design.md now, including connection-level work around a transaction and the migration lock, with an owner and a path for changing it mid-flight. Add to P4's acceptance: rebuild a table others reference, with rows, cascade included.
   cost if unfixed: lost rows, or P4 reworking P3's seam at merge.

3. Unspecified shared contracts, smaller. Name an owner for each:
   - `_orm_done`: nothing says who creates it. P3's writes need it, P4's `apply` is the natural creator, and "the database that creating B does" must say whether it counts.
   - Dialect table: P2 owns `sql/`, but P4 needs DDL type names, identity, quoting and alter abilities, and P3 needs value conversion by the same column types. One table or three?
   - Nested rows: `one`/`many` cross as JSON inside one column, so the driver's per-column conversion never sees their parts. SQLite gives a nested Bool as 1 [ran]; a Postgres decimal or time has the same question [reasoned]. Rendering (P2) must fix the encoding, yet only P3's criteria test it. Specify it in §4, test it in P2.
   - `migrate generate`: `changes` and `sqlOf` are Ista, the command is TypeScript. Say which build and start runs them.

4. Unquestioned serialization, and the riskiest part last - P3 and P4 wait for all of P2.
   P4 needs only `Schema`/`info` and the dialect table; P3's protocol needs only `Statement { text, parameters, columns }`. Neither needs joins or grouping. The once-only write, the plan's own top risk, was "checked, not run" and first runs in the third stage.
   Cut P2 in two: (a) a skeleton: `schema/`, fragments, dialects, single-table `query` and `insert`, the seam, the SQLite driver, one once-only write run end to end; (b) the other statements. After (a), P2b, P3 and P4 run together.
   This also settles a DRY problem: P2 is "pure Istalang", yet its property needs a real SQLite, so today it would build a throwaway driver beside P3's.

CORRECTNESS OF THE DESIGN
5. Two SQLite writers in one process block each other - §5 "a second run waits on that insert".
   `node:sqlite` is synchronous. With A's transaction open, B's `begin immediate` held the event loop for the whole 2 s timeout, then failed "database is locked"; A's commit, due at 100 ms, ran only after [ran, two connections]. This is P3's "two runs at once" criterion.
   The simple answer: the SQLite driver queues transactions per database in the process and keeps the busy timeout for other processes only. Say so in §6.

6. Null rules cost more SQL than their meaning needs - §4 makes `eq` null-safe where EITHER side may be null.
   Plain `=` gives null there, which `where` and `on` already treat as false. Null-safe `=` is needed only where BOTH may be null. Put the rest in two places: `~x` as `x is not true`, a condition chosen as a column as `x is true` (SQLite accepts both [ran]). `ne` stays null-safe where either may be null.
   As I know Postgres, `is not distinct from` can't use an index or a hash join, so `eq(u.age, 3)` or a join on an optional foreign key would scan [reasoned; check with `explain`].

7. DRY - say that `Database.run/all/first` for a write is `transaction` with one statement, over `Tx`'s functions. §5 lists both sets as if separate.

8. `@Was` has no end - after its migration the annotation is still there while `from` no longer has the old name. State the rule: it applies only when `from` has the old name and lacks the new one.

PROCESS
- Sizing is right: review and QA on all four phases, and a merge review.
- P2's speed criterion compares with "an equal module of the prototype", which no file in the task holds. Check that module in or give a number.
- Postgres tests that "fail, never skip" in the slow tier put a server into every `npm run verify`. Prefer the nightly run, or make `embedded-postgres` the decision now so an install is enough.
- P3's crash criterion: `startToEnd(…, { crashEveryAwait: true })` and `recordingStore` (`src/runtime/runtime.test-kit.ts`) exist; `delegate.test.ts` uses both. Name them in the plan so P3 doesn't write another.

CHECKED, NO FINDING
- Drawing the key from `random` is right: a live run's extern calls carry no effect key (spec §17.3).
- No SQL or database code exists in src, test or examples to reuse.
- Fixes 1-3 of §8: not challenged. A rest parameter does work for key lists today [ran], if you want to drop fix 1 too, at the cost of the `pick: […]` spelling.

ARCHITECTURE DOC
Still accurate; nothing planned changes its layers. I searched it rather than reading it whole.

ROOT CAUSES
- The design is precise where a prototype ran (types, sources, aliases) and one sentence long where none did (driver, once-only, migrations). Findings 2, 3 and 5 all sit there. A thin end-to-end run would have shown them, hence 4.
- Phases follow layers (statements, running, migrations) rather than something that works end to end, so contracts between layers surface only at the hand-off.
- Finding 1: the compiler was bent to a spelling before trying the spelling the design already prefers.
