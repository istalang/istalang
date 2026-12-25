---
description: process and phases of the todo-backlog task (the open issues of TODO.md, batched by scope) — read to know what each phase must make true
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [todo-backlog, plan]
---

# todo-backlog: plan

Issues, their ids and the state each phase leaves: `design.md`. Evidence: `research/`.

## Process

Thirteen phases, batched by the code they touch, each in its own worktree, forked from this lead, with no cap on how many run at once. Reason: the batches share almost no files, so they parallelize, and
each is small enough for one fork to carry to its end.

- **Order.** Every phase starts as soon as what it needs has merged: P1, P2, P4, P5, P6, P7, P8
  and P9 at once; P3 after P1; P12 after P2; P11 after P1 and P3; P10 last and alone.
- **Examiners.** A reviewer on every phase. QA on every phase but P3 (L1 structural; L2 and L3
  held by its own property and depth tests), P8 (no spec behaviour; its proof is `verify` passing)
  and P10 (a rename; its proof is `verify` and `npm run site`).
- **Heavy tests, least often.** A fork runs only the test files its diff can affect: never the
  slow tier, never the whole quick suite, and it doesn't wait on one. P8 alone measures the
  suites, queued (`herd queue`). The lead runs `verify` twice: once when the first eight phases
  have merged, once before the merge review, and sends failures back to the phase that made them.
- **Close.** A merge review of the whole branch, mandatory since phases ran in parallel.
- **Tracker.** A phase reproduces its tracker rows before fixing them (they were read, not
  re-run) and deletes each row it closes.
- **Decisions.** D1-D5 of `design.md` are decided (2026-12-25); nothing waits on the human.

A phase is accepted when each of its issues has a test that was red before its fix and is green
after, the sentence under "Then" in `design.md` is true, and its lines are gone from `TODO.md`
and the tracker.

## P1 · Copy rule

K1 (a variable's whole value; parts are P11's K7), K2, K3. Accepted when the three research programs (`checker-bugs` 95 and 92, `other-bugs` 102)
are conformance cases under spec 7.2: K1 gives 5232, K3 checks clean, K2's program passes
`ista test`; and a Definition test shows no `copy` for a temporary passed by `&`.

## P2 · Endless instantiation

E1, E2. Accepted when `const x = endless(1)` gives 5111 with no overflow, the two-module program
gives 5111 under `check`, and a test holds `check` and build to the same verdict over the
expansion cases.

## P12 · Endless instantiation through any

E3, after P2. Accepted when the tracker row's program gives 5111 under `check` and under a build,
as a constant too, with no overflow; P2's check-and-build agreement test covers calls through
`any`; and the row is deleted.

## P3 · Lifetimes analysis

L1, L2, L3 with L4, in that order, L2 as its own commit. Accepted when `sourcesOf` and `traceOf` no longer
exist, a property test gives the same reach state under shuffled node numbering, chains of 5,000
functions (plain and `&` parameters) check without overflow and in time linear in the chain, and the lifetimes rule's line count falls (the
iterative walks are new units of `foundation/structures`, which grows).

## P4 · Resolution and messages

C1-C6. Accepted when each research program is a conformance case: C1, C2 and C3 check clean (C3
for `Int` and `Float`); C4's message names no word that 5185 would refuse; C5's three messages
say what to write, or the program compiles; C6's names the disagreeing members.

## P5 · Tools at their edges

T1-T9. Accepted when: T1's and T9's programs format, two sampled properties (a comment printed wherever it stands;
formatting twice gives the same text) are green with every case found pinned as an example, and
`fmt` is idempotent on every corpus file as written (T1, T9; an exhaustive sweep of comment
positions keeps finding old layout families, filed as a tracker row for a task of its own); `fmt --check`
on every `src/stdlib/**/*.ista` is clean and names real paths (T2); a slow test shows `ista run`
exiting within a second of its result while a longer timer is pending (T3); `start` with
`function: undefined` is refused as unknown (T4); `unmockedDispose` asserts `Ok` (T5); a
documentation example with a constant call checks (T6); `skill-std.ts` and `std-pages.ts` hold no
owner or operator logic of their own (T7); the report prints both rates (T8).

## P6 · Persisted identity

S1-S4. Accepted when the `it.fails` in `fingerprints.test.ts` is a plain `it`,
`withoutFingerprints` is gone, a two-build test takes a snapshot holding a `_keeping<Int>` closure
after the new build drops `_keeping<String>`, the Definition format moved once (S2 by a dictionary for every class of several members, with
`sharing` and the several-members rule deleted; the release-size limits move with the
measurement), and B923's program runs. S4 was stale (fixed by 362169ba16): its tracker row is
deleted.

## P7 · Hosting

H1-H7. Accepted when the three hand-written loops are gone in
favour of `istalang/host`; the shop starts with an untakeable order present and lists it; a
payment to a terminated order says it has ended; the six "built `ista`" copies are one kit; and,
for H4, no program or page holds the `ista const running` idiom.

## P8 · Test tiers

V3 first, then V1, V2, V4 from a measurement on main written to `research/test-tiers.md`.
Accepted when verify in a worktree fails on a change only that worktree holds (FormBuilder and
biome's typed rules included), a killed worker fails the run (a test forces one), and
`npm run verify` passes in one go, twice, hosted-app's tests inside their limits.

## P9 · If without else

G1 and G2 as D1 and D2 decided. Accepted when the spec states that an `if` without `else` in
statement position drops its body's value, the conformance cases hold it (value position still
5006), and 5180 names reading the fields first when only fields are read.

## P10 · The name

N1, N2, after every other phase has merged. Accepted when `rg -i istalang` finds only the domain
`istalang.com` and history under `docs/work/done/`, the package installs and builds as `ista`,
and `verify` passes.

## P11 · Copies through closures and handles

K4-K8, after P1 and P3. Accepted when the seven `it.fails` of `kept-twice.test.ts` are plain `it`s, the three `invalid-copies-*` conformance files of the
tracker rows report 5230, FormBuilder's `Form.validate` gets no false 5180, std and the examples
check and pass their tests with the `clone`s the rule asks for, and `separation-messages.test.ts`
holds.

## P13 · Debts

After every other phase and the merge review. Pays what the task made and files the rest
(`debts.md`, all sections): a guard in lowering that reports an endless instantiation the graph
missed instead of overflowing; P12's four structure debts; `Reading` declared once; `hosting` and
`turn` each naming one thing; the kept-twice banner and `design.md` K4-K8 saying what B928-B930
leave open; the `--reporter` debt fixed if a sound hook exists, else filed. Every other open
debt, the merge review's two root-cause debts and its question on hosted-app's `host.arm`
included, becomes a row of `docs/work/tracker.md`. Accepted when `debts.md` has no open line, each
ticked one naming its commit or its tracker row, and a program the expansion graph is made to miss
(a test seam) gives a diagnostic from lowering, not a stack overflow.
