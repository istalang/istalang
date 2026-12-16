---
status: done
---
PHASE p4a — done

SHIPPED: design §4's run-level dimensions, full, in `test/conformance/combinations/`.
- `holding.ts` is the one home of the dimensions:
  - **Value kinds:** every built-in and user kind, 31 in all: primitives, `None`, `Time`, `Duration`, `Range`, literal, union, optional, tuple, anonymous, struct, nested, generic, variant, `Result`, closure, trait object, disposable, handle, `Shared`, `WeakRef`, `Slot`, `Future`, `Inbox`, `Instance`.
  - **What each kind states:** its §6.1 `words` (none / `esc` / both), whether it is `optional`, and whether it is `ista` (only ista code makes or reads it).
  - **Holders:** one table of where a value is held (local, reassigned, field, element, map value, captured, destructured).
  - **Events:** await, commit, cancel, dispose, panic and crash. Each event carries its own `persisted`.
  - **Helpers:** the shared helper declarations.
- **Holders grid:** kind × position × mark × event, where the positions are every holder plus the parameter words (plain, `mut`, `esc`, `mut esc`, `&`), a destructured parameter and a returned value. Every pair runs in quick and every triple in slow. Two constraints: a worded position needs a kind whose type takes its words, and an ista-only kind is held in ista code only.
- **New grids, one per bug-history pattern:**
  - **`exits`** (P1, ownership timing): every holder × function end / `break` / `continue` / `return` out of a loop / match arm × a wait or none.
  - **`defaults`** (P8): field and parameter sites × four forms × four hosts × given or omitted. Sites and hosts are handler tables.
  - **`schedules`** (P3): a call holding a disposable, ended awaited, dropped, or winning or losing a `select` × the holder × start shape × mark. §16's deterministic disposal is the oracle.
- **Persistence (P10):** crash events and `persisted` runs; the commit and crash events run through every grid.
- **Contexts:** live code, across an await, a `select` case, a `Result` arm, and one context per holder.
- **Dense programs:** they draw their constructs from the contexts, each body as a block expression, so every construct is spelled once.
- **Tests:** quick combinations 1,216; full combinations plus the ch06 and ch15 slices 7,107, all passing.

DEVIATED: none.

PLAN IMPACT:
- **One table per dimension:** a new kind, holder or event goes into `holding.ts`, and a new construct into `templates/holders.ts` (which dense picks up). The reuse index (`docs/reuse/testing.md`) says so.
- **Words and ista-only:** what §6.1 words a type takes, and whether only ista code makes or reads a kind, are data on the kind. A grid asks the kind, never guesses.

DEFERRED: none.

DEBT FILED: none.

BUGS FILED:
- **B900** (medium): an async call winning a `select` releases a disposable argument only when the function holding the `select` returns.
  - **Where:** `15-concurrency/04-select/winner-argument-disposal.ista`, and three marks in grid `schedules`.
  - **Depends on spec question Qp4a-1:** §15.4 says "the winner's holdings move to the block enclosing the `select`". The recommended reading, (a), keeps a call's arguments out of those holdings, which makes B900 a bug. Reading (b) would make it no bug.
- **B901** (low): the 5230 check refuses, in an unmarked function, a still-read `any(Named)` passed to a function that keeps it in a new shared struct; an `ista async fn` accepts the same body.
  - **Where:** `06-functions/01-function-declarations/invalid-kept-trait-objects.ista`.
  - **Workaround:** grid `holders` passes a clone at its `mut esc` parameter.
- **No duplicate of a P3 bug.**

QA: VERDICT: pass (recorded `approve`).

I ran the combination tests at `5c0f89bfe`: 7 files, 6862 tests, all passing across quick and slow, including `dense.sweep`.

Each earlier finding is resolved:
1. **Missing built-in kinds.** `None`, `Time`, `Range`, `Slot`, `Future`, `Inbox` and `Instance` are now kinds in `holding.ts`.
2. **Parameter words.** The holders grid now has `mutEscParameter` and `destructuredParameter`.
3. **Word constraint.** Kinds now carry their own `words`, and a position needs every one of its words in the kind's list. The old "has a `write`" proxy is gone.
4. **B900 ambiguity.** It is logged as Qp4a-1 in `spec-questions.md`, with the marks noted as following the answer. B901 is filed too.

No new tests from me.

REVIEW: p4a recheck (6817c3057 plus merges): APPROVE. The merges 5c0f89bfe and b60c2b112 change nothing in combinations/ (other phases were reviewed by their own reviewers). 6817c3057: the new kinds follow the data-on-kind pattern (`ista`, `words`, `optional`); mutEsc and destructured parameters reuse `written`/`copyShows`, which also deduplicates the old mut and reference branches; the B901 workaround clone carries its reason inline and is filed with a conformance file; Qp4a-1 correctly makes B900 depend on the spec answer. Nit, take it or leave it: the rule "an ista-only kind needs ista code" is a constraint in holders but a filter on dimension values in defaults. Both are correct, but it is one rule in two shapes; a defaults constraint on (kind, host) would match. This is a second opinion; check it yourself.

(Its first pass asked for seven changes, all fixed in f21644188: one holder table; dense through contexts; §6.1 words on kinds; handler tables for shapes and hosts; members built with their word; `persisted` on the event; no duplicate helpers.)

RISK:
- **Quick-tier cost:** before P4b's merge, P4a took quick combinations from about 12 s to about 40 s of CPU. Now, P4b's sets included, they are 1,216 tests and 27 s of wall time. The cause is the acceptance's "every pair in quick" over larger grids, with panic and persisted cells running alone. P4c owns slow-tier cost; quick may want the same look.
- **Name clashes:** six names are declared differently in two generator files (`Keeper`, `applied`, `Crate`, `Meter`, `Pin`, `Named`). Combined modules are built per generation and no generation holds both spellings, so nothing breaks today. They break only if a future generation mixes those sets (the p4b debt line).
- **Over-refusals:** in dense programs, 5230 refuses a value read back out of a handle and then held, even after the handle's block ended. The conservative design means this; the context takes a clone.
