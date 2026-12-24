---
description: cold review of the plan built on operators that record, verbatim; read before changing aliases, SQL meaning, errors or the phases
status: archived
last_updated: 2026-12-25
tags: [review, orm]
---

REVIEW: plan (orm), 8371a9aece
VERDICT: changes required

A second witness, not an instruction: check each point and decide yourself. [ran] = I ran it (ista from main's dist at 0e09d76b74, node:sqlite, Postgres 14 with en_US). [read] = by reading only.
Most of my first review's findings are settled. I didn't re-argue D1-D7.

QUALITY - must fix before building
1. Step back - number aliases from the inside out, and drop the `depth` context (design §4 Aliases, §8.3 second gap, half of P1b).
   The context can be lost with no error. With §4's scheme, a helper passed as a value gives wrong SQL [ran]:
     fn reports(u): query(from: users, where: fn r: r.id == u.bossId)
     reports(u)              -> t1.id = t0.bossId    right
     [u].map(reports)[0]     -> t0.id = t0.bossId    wrong, unreported
   research/operators.md found the same silence in `expr`; naming the context there fixes only `expr`.
   Instead, a fragment carries the highest alias level declared inside it. `query` runs its callback once to read that level, then again with level + 1. An outer row is then always above everything inside it.
   I ran it for one nested query, a query three deep reading the outermost row, and the `.map` case, the first two as top-level constants. All correct, on today's compiler.
   What goes: the context, `expr`'s clause, "contexts in constants" (a language change), and shifting by depth. Shifting indexes when a join is flattened stays, which I didn't prototype.
   Price: a callback runs 2^n times at n levels of nesting (8 at three). They are inert and only build text.
   cost if unfixed: wrong rows with no error, plus a language feature whose only named user is this scheme.

2. Unquestioned serialization, riskiest part late - P2 waits for P1a and P1b, but most of it needs neither [read].
   Schema, dialects, fragments, `insert`, the seam, the SQLite driver and the once-only write use no recorded operator. The once-only write is still "checked, not run", and it can lose data.
   Cut P2: (a) those parts, starting now beside P1; (b) `expr`, its operators and `query`, after P1a and (a). P5 then needs only (a). This also shrinks P2, which today holds every operator and null rule in two dialects and isn't thin.

3. DRY - nobody owns `create table` before P5.
   P2, P3 and P4 all test on real tables, and P2's once-only write needs `_orm_done`, which only P5's migrations create. Each phase would write its own DDL.
   Put `create table` from `info` in P2(a). P5's `sqlOf` builds on it.
   Declare `_orm_done` and `_orm_migrations` as ordinary annotated structs, read and written with the library's own `insert`, `query` and `delete`. `forgetDone` is then one `delete`. P2 needs `onConflict: Skip` for that, now in P3.

4. Unspecified shared contract - what crosses the seam (§4 Dialects, §6). P3, P4 and P5 build on it at once.
   - `Cell` has no definition: list the crossing form per column type and dialect (an `Int` past 2^53, `Bool`, `Decimal`, `Time`, JSON), for parameters and for results.
   - `Statement`'s parameter and column types aren't written out, nor is a nested row's.
   - The dialect table is in `sql/`, which is Ista, but "both drivers read it", and they are TypeScript. Say how, or a second table appears there. Simplest: Ista converts both ways and a driver only passes cells.

CORRECTNESS OF THE DESIGN
5. "They mean what Ista's operators mean" fails beyond nulls. P2's property runs only on SQLite, so it can't see the Postgres cases.
   - Text order: 'a' < 'B' is true on Postgres under en_US, false under "C" [ran]. Ista orders by code point, as I understand it. Use `collate "C"`, or state the exception.
   - `/`: Ista's Int / Int is a Float (spec §3.4); both databases give 7/2 = 3 [ran].
   - `contains`, `startsWith`: SQLite's `like` ignores ASCII case [ran]. `%` and `_` in the value need care too.
   - JSON columns: Postgres `json` has no `=` [ran]. Say `jsonb`, or refuse `==` on them.
   - `Int` is unbounded in Ista, 64 bits in a column: name the error.
   - `orderBy` with nulls: SQLite puts them first, Postgres last [ran], so `first` and `limit` pick different rows. Fix one order.
   Run the property on Postgres too, in the nightly run.

6. A database that is down has no error (§5, §6). `DriverError` has no kind for a failed `connect`, and `DbError` has no connection variant. Read as `lost`, a wrong host name retries forever.
   Only a loss during commit is unknown. Consider retrying that alone, and giving the caller an `Unavailable` otherwise.
   Also say what live code's `Tx.commit()` returns when the connection is lost: it has no key to retry with.

7. `it.visits += 1` written twice adds 1, silently (§3: reads give the value before the update, the last write wins).
   Let `Patch`'s `op_index` return what was written, if anything. `set` then behaves as an ordinary assignment, for one lookup. Or make a second write an error.

SMALLER
8. Reduce - `op_notEqual` may not be needed. `!=` can be `not (a == b)`, as §8.1 already does for `not in`. Under §4's null rules, both give the same answer for equal, different, one null and both null, on SQLite and Postgres [ran]. That leaves eight functions, and `==` and `!=` can't disagree.
9. Question - `x != none and it.teamId == x` won't compile, since the right side reads no narrowing. It is a natural way to write an optional filter. Show the way to write it (an `if` giving `false`) in the error and the README. P1a should also say how it avoids checking nested right sides twice at each level.

PROCESS
Review and QA on every phase, plus a merge review, is right for this risk. P1a and P1b can run together; with finding 1, P1b is key lists only.

ARCHITECTURE DOC
I searched it for the examples rather than reading it whole. It names only FormBuilder and hosted-app as examples, so add orm when it lands. No plan phase says so.

ROOT CAUSES
- Scope is passed down through a context when it could be read from the value built. That one choice brought a language change, shifting, and the silent failure.
- The meaning of conditions was worked out for null, then stated for everything. Text, division, JSON and order weren't compared type by type.
- The slice follows the look of a query, so it waits for the compiler. The part that can lose data needs no compiler change and could go first.

Nothing filed as debt: all of this is cheapest to settle in the plan.
Prototypes: /private/tmp/claude-501/s/830236260560/scratchpad/alias/a.test.ista (inside out) and /private/tmp/claude-501/s/830236260560/scratchpad/alias/b.test.ista (the context losing depth). Their tests fail on purpose, to print the SQL.


